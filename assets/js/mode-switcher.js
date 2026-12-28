/**
 * Page theme switching between *light* and *dark*. Loaded in the head, so the theme is set
 * before the page is drawn. The switch in the nav bar is on for light.
 */
document.documentElement.setAttribute('data-theme', localStorage.getItem('color-theme') || 'dark');

document.addEventListener('DOMContentLoaded', function () {
    var toggles = document.querySelectorAll('.theme-toggle');
    toggles.forEach(function (toggle) {
        toggle.checked = document.documentElement.getAttribute('data-theme') === 'light';
        toggle.addEventListener('change', function () {
            var theme = toggle.checked ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', theme);
            localStorage.setItem('color-theme', theme);
        });
    });
});
