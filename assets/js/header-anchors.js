/**
 * Adds a link icon next to each content header. Clicking it puts `#<header>`
 * on the URL and copies the full link to the clipboard.
 */
(function () {
    // Headers that aren't sections of a page: blog listing cards, the profile
    // card, post subtitles and headers that are already inside a link.
    var SKIP = '.blog-post, .category-post, #profile-card, .post-meta, .visually-hidden, a';

    function headerText(header) {
        var copy = header.cloneNode(true);
        // Leave out tooltip buttons and their text
        copy.querySelectorAll('button, [role="tooltip"]').forEach(function (el) {
            el.remove();
        });
        return copy.textContent.trim();
    }

    function uniqueId(text) {
        var slug = text.toLowerCase()
            .replace(/[^\p{L}\p{N}\s_-]/gu, '')
            .trim()
            .replace(/\s+/g, '-') || 'section';
        var id = slug;
        for (var i = 1; document.getElementById(id); i++) {
            id = slug + '-' + i;
        }
        return id;
    }

    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
        }
        // Fallback for plain http, where the clipboard API isn't available
        var area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        var copied = document.execCommand('copy');
        area.remove();
        return copied ? Promise.resolve() : Promise.reject();
    }

    function showStatus(link, message) {
        var status = link.querySelector('.header-anchor-status');
        status.textContent = message;
        clearTimeout(link.statusTimer);
        link.statusTimer = setTimeout(function () {
            status.textContent = '';
        }, 1500);
    }

    var stopHolding = function () {};

    /*
     * Scrolls to part of the page and keeps it there while the pictures above load.
     * They have no height until then, so each one pushes everything below it down.
     */
    function jumpTo(target) {
        stopHolding();
        var waiting = Array.prototype.filter.call(document.images, function (image) {
            return !image.complete &&
                (image.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
        target.scrollIntoView();
        if (!waiting.length) return;

        /* the reader scrolling or clicking takes over */
        var takeOver = ['wheel', 'touchstart', 'mousedown', 'keydown'];
        function arrived(event) {
            var index = waiting.indexOf(event.target);
            if (index === -1) return;
            waiting.splice(index, 1);
            target.scrollIntoView();
            if (!waiting.length) stopHolding();
        }
        stopHolding = function () {
            document.removeEventListener('load', arrived, true);
            document.removeEventListener('error', arrived, true);
            takeOver.forEach(function (type) { window.removeEventListener(type, stopHolding); });
            waiting = [];
        };
        document.addEventListener('load', arrived, true);
        document.addEventListener('error', arrived, true);
        takeOver.forEach(function (type) {
            window.addEventListener(type, stopHolding, { passive: true });
        });
        /* fetch them all now, not only the ones which get scrolled past */
        waiting.forEach(function (image) { image.loading = 'eager'; });
    }

    /* links to another part of this page: contents lists and the jump menu */
    document.addEventListener('click', function (event) {
        var link = event.target.closest && event.target.closest('a[href^="#"]');
        if (!link || event.defaultPrevented || event.button !== 0 ||
            event.ctrlKey || event.metaKey || event.shiftKey) return;
        var target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
        /* after the browser has made its own jump */
        if (target) setTimeout(function () { jumpTo(target); });
    });

    function addAnchor(header) {
        var text = headerText(header);
        if (!text || header.closest(SKIP)) return;
        // Kramdown already gives markdown headers an id; raw HTML ones need one
        if (!header.id) header.id = uniqueId(text);

        var link = document.createElement('a');
        link.className = 'header-anchor';
        link.href = '#' + header.id;
        link.title = 'Copy link to this section';
        link.setAttribute('aria-label', 'Copy link to ' + text);
        link.innerHTML = '<i class="fas fa-link" aria-hidden="true"></i>' +
            '<span class="header-anchor-status" role="status"></span>';

        link.addEventListener('click', function (event) {
            // Let ctrl/cmd/shift-click open a new tab or window as usual
            if (event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            history.pushState(null, '', link.hash);
            jumpTo(header);
            copyText(link.href).then(
                function () { showStatus(link, 'Copied!'); },
                function () { showStatus(link, 'Copy failed'); }
            );
        });

        header.appendChild(link);
    }

    function init() {
        document.querySelectorAll('.main-container :is(h1, h2, h3, h4, h5, h6)')
            .forEach(addAnchor);

        // The browser looks for the #hash before the ids above exist, so jump
        // to it again now that they do
        if (location.hash) {
            var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
            if (target) jumpTo(target);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
