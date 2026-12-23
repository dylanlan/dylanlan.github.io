// Highlights what was typed into a DataTables search box.
// Usage: highlightSearch(new DataTable('#id', {...}))
function highlightSearch(table) {
  table.on('draw', () => {
    const body = table.table().body();

    // Remove the previous highlights, rejoining the text they split up
    body.querySelectorAll('mark').forEach((mark) => {
      const cell = mark.parentNode;
      mark.replaceWith(mark.textContent);
      cell.normalize();
    });

    // Split the search the way DataTables does: words, or "quoted phrases"
    const terms = (table.search().match(/"[^"]*"|[^\s"]+/g) || [])
      .map((term) => term.replace(/"/g, ''))
      .filter(Boolean)
      // longest first, so a short word doesn't cut a longer one in two
      .sort((a, b) => b.length - a.length)
      .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!terms.length) return;

    const pattern = new RegExp(`(${terms.join('|')})`, 'gi');
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    textNodes.forEach((node) => {
      // With one capture group, split() puts the matches at the odd positions
      const parts = node.textContent.split(pattern);
      if (parts.length === 1) return;

      node.replaceWith(...parts.map((part, i) => {
        if (i % 2 === 0) return part;
        const mark = document.createElement('mark');
        mark.textContent = part;
        return mark;
      }));
    });
  });
}
