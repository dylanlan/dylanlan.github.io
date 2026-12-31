/*
 * A link to one picture in an album, such as from "A Random Memory" on the home page:
 * /memories/2024.html#picture=<file name>. Scrolls to that picture and opens it full screen,
 * so closing it leaves the reader there in the album.
 */
function openLinkedMemory(album) {
    var match = location.hash.match(/^#picture=(.+)$/);
    if (!album || !match) return;

    var file = decodeURIComponent(match[1]);
    var picture = Array.prototype.filter.call(album.querySelectorAll('img'), function (img) {
        return img.getAttribute('src').split('/').pop() === file;
    })[0];
    if (!picture) return;

    /* dropped first, so that closing the viewer doesn't put it back and a reload doesn't reopen it */
    history.replaceState(null, '', location.pathname + location.search);
    /* at once: the viewer notes where the page is as it opens, to go back there, so the
       site's smooth scrolling mustn't still be under way */
    picture.scrollIntoView({ block: 'center', behavior: 'instant' });
    picture.parentElement.click();
}
