/*
 * Lets the pictures in a post be viewed large. Click or tap one to open it over the page,
 * then again to zoom in, so that game text can be read on a small screen.
 */
(function () {
    var images = Array.prototype.filter.call(
        document.querySelectorAll('[itemprop="articleBody"] img'),
        /* a picture which is a link should still follow it */
        function (image) { return !image.closest('a'); });
    if (!images.length || !window.HTMLDialogElement) return;

    var viewer = document.createElement('dialog');
    viewer.className = 'image-viewer';
    viewer.setAttribute('aria-label', 'Picture viewer');
    viewer.innerHTML =
        '<div class="image-viewer__stage"><img alt=""></div>' +
        '<button type="button" class="image-viewer__close" aria-label="Close" autofocus><i class="fas fa-xmark" aria-hidden="true"></i></button>' +
        '<button type="button" class="image-viewer__previous" aria-label="Previous picture"><i class="fas fa-chevron-left" aria-hidden="true"></i></button>' +
        '<button type="button" class="image-viewer__next" aria-label="Next picture"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>';
    document.body.appendChild(viewer);

    var stage = viewer.querySelector('.image-viewer__stage');
    var large = stage.querySelector('img');
    var current = 0;
    var zoomed = false;
    var scrolledTo = 0;
    var pressedAt = null;
    var swiped = false;

    /* the width at which the whole picture fits the screen, or zoomed in: at least twice that */
    function resize() {
        if (!large.naturalWidth) return;
        var fit = Math.min(stage.clientWidth,
            stage.clientHeight * large.naturalWidth / large.naturalHeight);
        large.style.width = (zoomed ? Math.max(fit * 2, Math.min(large.naturalWidth, 960)) : fit) + 'px';
        viewer.classList.toggle('is-zoomed', zoomed);
    }

    function show(index) {
        current = (index + images.length) % images.length;
        zoomed = false;
        large.removeAttribute('style');
        large.src = images[current].currentSrc || images[current].src;
        large.alt = images[current].alt;
        resize();
    }

    function open(index) {
        scrolledTo = window.scrollY;
        viewer.showModal();
        show(index);
    }

    /* zooms in on the point which was clicked */
    function toggleZoom(event) {
        var box = large.getBoundingClientRect();
        var x = (event.clientX - box.left) / box.width;
        var y = (event.clientY - box.top) / box.height;
        zoomed = !zoomed;
        resize();
        stage.scrollLeft = x * large.offsetWidth - stage.clientWidth / 2;
        stage.scrollTop = y * large.offsetHeight - stage.clientHeight / 2;
    }

    large.addEventListener('load', resize);
    window.addEventListener('resize', function () { if (viewer.open) resize(); });

    stage.addEventListener('pointerdown', function (event) {
        pressedAt = { x: event.clientX, y: event.clientY };
        swiped = false;
    });
    /* a sideways swipe changes picture, unless it is needed to look around a zoomed one */
    stage.addEventListener('pointerup', function (event) {
        if (!pressedAt || zoomed || images.length < 2) return;
        var across = event.clientX - pressedAt.x;
        if (Math.abs(across) > 50 && Math.abs(across) > Math.abs(event.clientY - pressedAt.y)) {
            swiped = true;
            show(current + (across < 0 ? 1 : -1));
        }
    });
    stage.addEventListener('click', function (event) {
        if (swiped) { swiped = false; return; }
        if (event.target === large) toggleZoom(event);
        else viewer.close();
    });

    viewer.querySelector('.image-viewer__close').addEventListener('click', function () { viewer.close(); });
    viewer.querySelector('.image-viewer__previous').addEventListener('click', function () { show(current - 1); });
    viewer.querySelector('.image-viewer__next').addEventListener('click', function () { show(current + 1); });
    viewer.addEventListener('keydown', function (event) {
        if (zoomed || images.length < 2) return; /* the arrows look around a zoomed picture */
        if (event.key === 'ArrowLeft') show(current - 1);
        if (event.key === 'ArrowRight') show(current + 1);
    });
    /* the page behind can still be scrolled by the wheel, so put it back */
    viewer.addEventListener('close', function () {
        window.scrollTo({ top: scrolledTo, behavior: 'instant' });
        images[current].focus({ preventScroll: true });
    });

    if (images.length < 2) viewer.classList.add('is-single');

    images.forEach(function (image, index) {
        image.classList.add('image-viewer-source');
        image.tabIndex = 0;
        image.setAttribute('role', 'button');
        image.setAttribute('aria-label', 'Enlarge picture' + (image.alt ? ': ' + image.alt : ''));
        image.addEventListener('click', function () { open(index); });
        image.addEventListener('keydown', function (event) {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            open(index);
        });
    });
})();
