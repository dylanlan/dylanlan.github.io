/*
 * Floating buttons for pages that scroll: one goes back to the top, and on pages with
 * sections another opens a menu to jump between them.
 * Load it after header-anchors.js, which gives the headings their ids.
 */
(function () {
    /* Headers that aren't sections of a page, as in header-anchors.js */
    var SKIP = '.blog-post, .category-post, #profile-card, .post-meta, .visually-hidden, a, dialog';
    /* how far down the page before the buttons appear */
    var SHOW_AFTER = 300;

    function sections() {
        return Array.prototype.filter.call(
            document.querySelectorAll('.main-container :is(h2, h3, h4)'),
            /* offsetParent is null for headers which are hidden just now */
            function (header) { return header.id && header.offsetParent && !header.closest(SKIP); });
    }

    function title(header) {
        var copy = header.cloneNode(true);
        copy.querySelectorAll('.header-anchor, button, [role="tooltip"]').forEach(function (el) {
            el.remove();
        });
        return copy.textContent.trim();
    }

    function button(label, icon) {
        var el = document.createElement('button');
        el.type = 'button';
        el.title = label;
        el.setAttribute('aria-label', label);
        el.innerHTML = '<i class="fas ' + icon + '" aria-hidden="true"></i>';
        return el;
    }

    function init() {
        var nav = document.createElement('nav');
        nav.className = 'page-nav';
        nav.setAttribute('aria-label', 'Page');
        nav.hidden = true;

        var menu = document.createElement('ul');
        menu.id = 'page-nav-menu';
        menu.className = 'page-nav__menu';
        menu.hidden = true;

        var jump = button('Jump to a section', 'fa-list');
        jump.setAttribute('aria-controls', menu.id);
        jump.setAttribute('aria-expanded', 'false');
        var top = button('Back to top', 'fa-arrow-up');
        nav.append(menu, jump, top);
        document.body.appendChild(nav);

        function close() {
            menu.hidden = true;
            jump.setAttribute('aria-expanded', 'false');
        }

        /* built each time, as searching a page can hide or add sections */
        function open() {
            var headers = sections();
            var first = Math.min.apply(null, headers.map(function (h) { return +h.tagName[1]; }));
            menu.replaceChildren.apply(menu, headers.map(function (header) {
                var item = document.createElement('li');
                var link = document.createElement('a');
                link.href = '#' + header.id;
                link.textContent = title(header);
                if (+header.tagName[1] > first) link.className = 'page-nav__sub';
                link.addEventListener('click', close);
                item.appendChild(link);
                return item;
            }));
            menu.hidden = false;
            jump.setAttribute('aria-expanded', 'true');
        }

        jump.addEventListener('click', function () {
            if (menu.hidden) open(); else close();
        });
        top.addEventListener('click', function () {
            close();
            window.scrollTo({ top: 0 });
        });
        document.addEventListener('click', function (event) {
            if (!nav.contains(event.target)) close();
        });
        document.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape' || menu.hidden) return;
            close();
            jump.focus();
        });

        function update() {
            var show = window.scrollY > SHOW_AFTER;
            if (show === !nav.hidden) return;
            nav.hidden = !show;
            if (show) jump.hidden = sections().length < 2;
            else close();
        }

        window.addEventListener('scroll', update, { passive: true });
        update();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
