/*
 * "A Random Memory" on the home page: shows one captioned album picture, linking to it in its album.
 * The list is memory-pictures.json. If it can't be had, the section is left out.
 */
(function () {
    var box = document.getElementById('random-memory');
    if (!box) return;

    fetch(box.getAttribute('data-pictures'))
        .then(function (response) {
            if (!response.ok) throw new Error(response.status);
            return response.json();
        })
        .then(function (list) {
            var pictures = list.filter(Boolean); /* the list ends with a null */
            if (!pictures.length) throw new Error('no pictures');
            var memory = pictures[Math.floor(Math.random() * pictures.length)];
            var image = box.querySelector('img');
            image.src = memory.image;
            image.alt = memory.title;
            /* the album opens at this picture (assets/js/memory-link.js) */
            var file = memory.image.split('/').pop();
            box.querySelector('a').href = memory.url + '#picture=' + encodeURIComponent(file);
            box.querySelector('.random-memory__caption').textContent = memory.title;
            box.querySelector('.random-memory__album').textContent = 'From ' + memory.album;
            /* the picture's alt says the same as the caption, so only one is read out */
            box.querySelector('.random-memory__caption').setAttribute('aria-hidden', 'true');
        })
        .catch(function () {
            box.hidden = true;
        });
})();
