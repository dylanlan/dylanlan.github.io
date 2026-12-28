---
layout: page
title: Legend Mark Checklist
permalink: /legend-mark-checklist/
---

<div class="lmc-intro" markdown="1">

# Legend Mark Checklist

<details id="lmc-how" markdown="1" open>
<summary>How this works</summary>

Enter an Aisling name to see which legend marks they have, and which ones they can still get. Marks are loaded from Aisling Exchange, so private marks and recently acquired marks won't show up automatically. Click a mark for more details.

Planning a new character? Skip the name, and pick a class and optional subclass to see which marks you can get.

</details>

</div>

<link rel="stylesheet" href="/assets/css/legend-mark-checklist-v2.css">
<script src="https://cdn.jsdelivr.net/npm/papaparse@5/papaparse.min.js"></script>
<div id="lmc">
  <div class="lmc-panel">
    <div id="lmc-mode" class="planning" role="status">
      <i class="fa-solid fa-pen-ruler" aria-hidden="true"></i>
      <span class="lmc-grow"><b id="lmc-mode-name">Planning mode</b> <span class="lmc-muted" id="lmc-mode-text"></span></span>
      <button type="button" class="lmc-btn" id="lmc-back" hidden>Back to my plan</button>
    </div>
    <form id="lmc-form" class="lmc-row" autocomplete="off">
      <label class="lmc-label" for="lmc-name">Aisling:</label>
      <span class="lmc-clearable lmc-grow">
        <input id="lmc-name" type="text" list="lmc-recent" placeholder="Enter an Aisling name..." maxlength="12" spellcheck="false" autocapitalize="off">
        <button type="button" class="lmc-x" data-clear="lmc-name" aria-label="Clear the name" title="Clear the name"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </span>
      <datalist id="lmc-recent"></datalist>
      <button type="submit" class="lmc-btn primary" id="lmc-load">Load</button>
      <button type="button" class="lmc-btn" id="lmc-refresh" disabled title="Fetch the latest legend from the API">Refresh</button>
    </form>
    <div id="lmc-status" class="lmc-muted" role="status"></div>
    <div class="lmc-row" id="lmc-plan">
      <span class="lmc-field">
        <label class="lmc-label" for="lmc-class-override">Class:</label>
        <select id="lmc-class-override"></select>
      </span>
      <span class="lmc-field" id="lmc-subclass-field">
        <label class="lmc-label" id="lmc-subclass-label" for="lmc-subclass">Then subclass into:</label>
        <select id="lmc-subclass"></select>
      </span>
      <button type="button" class="lmc-btn" id="lmc-new">Plan a new character</button>
    </div>
    <div class="lmc-muted" id="lmc-plan-note"></div>
    <div id="lmc-warning" role="alert" hidden></div>
    <div id="lmc-player" hidden>
      <div class="lmc-row">
        <span class="lmc-player-name" id="lmc-player-name"></span>
        <span class="lmc-muted" id="lmc-player-meta"></span>
      </div>
      <div class="lmc-row">
        <span class="lmc-class" id="lmc-class"></span>
      </div>
      <div class="lmc-muted" id="lmc-class-note"></div>
    </div>
  </div>
  <div class="lmc-panel" id="lmc-news" hidden>
    <div class="lmc-row">
      <span class="lmc-grow"><i class="fa-solid fa-gift" aria-hidden="true"></i> <b id="lmc-news-title"></b></span>
      <button type="button" class="lmc-btn" id="lmc-news-done">Got it</button>
    </div>
    <ul id="lmc-news-list"></ul>
  </div>
  <div class="lmc-panel">
    <div class="lmc-progress-bar"><span id="lmc-bar" style="width: 0%"></span></div>
    <div class="lmc-stats">
      <div class="lmc-stat acquired"><b id="lmc-n-acquired">0</b>acquired</div>
      <div class="lmc-stat available" title="Counts one mark per exclusive group, since getting one locks out the rest"><b id="lmc-n-remaining">0</b>can still be acquired</div>
      <div class="lmc-stat" title="Locked out, for another class, or no longer obtainable"><b id="lmc-n-unavailable">0</b>unavailable</div>
      <div class="lmc-stat"><b id="lmc-n-percent">0%</b>complete</div>
      <div class="lmc-stat"><b id="lmc-n-slots">255</b><span id="lmc-slots-label">of 255 legend slots left</span>
        <span class="lmc-info" tabindex="0" aria-label="The game shows at most 255 legend marks. Past that, other marks get hidden at random. Every legend on the Aisling and every public mark you tick takes a slot, and % complete is measured against what fits. The progress numbers only count public marks." data-tip="The game shows at most 255 legend marks. Past that, other marks get hidden at random. Every legend on the Aisling and every public mark you tick takes a slot, and % complete is measured against what fits. The progress numbers only count public marks."><i class="fa-solid fa-circle-info" aria-hidden="true"></i></span>
      </div>
      <div class="lmc-stat" id="lmc-stat-ignored" title="Left out of the other numbers" hidden><b id="lmc-n-ignored">0</b>ignored</div>
    </div>
    <div id="lmc-wish" role="status" hidden></div>
  </div>
  <div class="lmc-panel">
    <div class="lmc-row">
      <span class="lmc-clearable lmc-grow">
        <input id="lmc-search" type="text" placeholder="Search marks, categories, groups..." aria-label="Search marks">
        <button type="button" class="lmc-x" data-clear="lmc-search" aria-label="Clear the search" title="Clear the search"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </span>
      <button type="button" class="lmc-btn" id="lmc-collapse">Collapse all</button>
      <button type="button" class="lmc-btn" id="lmc-copy" title="Copy the marks currently shown as text">Copy list</button>
    </div>
    <details id="lmc-filters">
      <summary>Filters <span class="lmc-muted" id="lmc-filter-summary"></span></summary>
      <div class="lmc-filter" role="group" aria-labelledby="lmc-f-status">
        <div class="lmc-filter-head">
          <span id="lmc-f-status">Status</span>
          <span class="lmc-info" tabindex="0" aria-label="Show marks by whether you have them or can still get them. The number is how many marks each button covers. Use the star button on a mark to add it to your wishlist, or the eye button to ignore it for every Aisling." data-tip="Show marks by whether you have them or can still get them. The number is how many marks each button covers. Use the star button on a mark to add it to your wishlist, or the eye button to ignore it for every Aisling."><i class="fa-solid fa-circle-info" aria-hidden="true"></i></span>
        </div>
        <div class="lmc-tabs" id="lmc-tabs"></div>
      </div>
      <div class="lmc-filter" role="group" aria-labelledby="lmc-f-visibility">
        <div class="lmc-filter-head">
          <span id="lmc-f-visibility">Visibility</span>
          <span class="lmc-info" tabindex="0" aria-label="Private marks aren't on the public legend, so they can't be detected and need ticking by hand. The progress numbers above only count public marks." data-tip="Private marks aren't on the public legend, so they can't be detected and need ticking by hand. The progress numbers above only count public marks."><i class="fa-solid fa-circle-info" aria-hidden="true"></i></span>
        </div>
        <div class="lmc-chips" id="lmc-visibility"></div>
      </div>
      <div class="lmc-filter" role="group" aria-labelledby="lmc-f-phase" id="lmc-phase-row" hidden>
        <div class="lmc-filter-head">
          <span id="lmc-f-phase">Subclass timing</span>
          <span class="lmc-info" tabindex="0" aria-label="For your planned subclass: show only the marks to get before subclassing, or only those you can get after it. All also includes marks you can get at any time." data-tip="For your planned subclass: show only the marks to get before subclassing, or only those you can get after it. All also includes marks you can get at any time."><i class="fa-solid fa-circle-info" aria-hidden="true"></i></span>
        </div>
        <div class="lmc-chips" id="lmc-phases"></div>
      </div>
      <div class="lmc-filter" role="group" aria-labelledby="lmc-f-category">
        <div class="lmc-filter-head">
          <span id="lmc-f-category">Category</span>
          <span class="lmc-info" tabindex="0" aria-label="Show one kind of mark. The numbers are how many you have out of how many you can have." data-tip="Show one kind of mark. The numbers are how many you have out of how many you can have."><i class="fa-solid fa-circle-info" aria-hidden="true"></i></span>
        </div>
        <div class="lmc-chips" id="lmc-chips"></div>
      </div>
      <div class="lmc-filter" role="group" aria-labelledby="lmc-f-guide">
        <div class="lmc-filter-head">
          <span id="lmc-f-guide">Guide</span>
          <span class="lmc-info" tabindex="0" aria-label="Show only marks with a guide link, or only those still without one." data-tip="Show only marks with a guide link, or only those still without one."><i class="fa-solid fa-circle-info" aria-hidden="true"></i></span>
        </div>
        <div class="lmc-chips" id="lmc-guides"></div>
      </div>
      <div class="lmc-filter" role="group" aria-labelledby="lmc-f-bulk">
        <div class="lmc-filter-head">
          <span id="lmc-f-bulk">Bulk ignore</span>
          <span class="lmc-info" tabindex="0" aria-label="Ignore a whole group at once: every orange or brown mark you don't have, or every one in the category picked above. You can Undo straight after, or bring them back from the Ignored filter." data-tip="Ignore a whole group at once: every orange or brown mark you don't have, or every one in the category picked above. You can Undo straight after, or bring them back from the Ignored filter."><i class="fa-solid fa-circle-info" aria-hidden="true"></i></span>
        </div>
        <div class="lmc-chips" id="lmc-bulk"></div>
      </div>
    </details>
  </div>
  <div class="lmc-panel lmc-row" id="lmc-ignored-bar" hidden>
    <span class="lmc-muted lmc-grow">Ignored marks are ignored for every Aisling, and left out of your progress.</span>
    <button type="button" class="lmc-btn" id="lmc-unignore-all">Stop ignoring all</button>
  </div>
  <div id="lmc-list" aria-live="polite"><div class="lmc-empty">Loading legend marks...</div></div>
  <div class="lmc-muted" style="text-align: center; padding: 10px;">Showing <b id="lmc-shown">0</b> marks</div>
  <details class="lmc-panel" id="lmc-data">
    <summary>Saved data</summary>
    <div class="lmc-row">
      <span class="lmc-muted lmc-grow">Ticked marks, wishlists, ignored marks and class plans are saved in this browser only.</span>
      <button type="button" class="lmc-btn" id="lmc-export" title="Download everything saved here as a file">Export backup</button>
      <button type="button" class="lmc-btn" id="lmc-import" title="Load a backup file">Import backup</button>
      <input type="file" id="lmc-import-file" accept=".json,application/json" hidden>
      <button type="button" class="lmc-btn danger" id="lmc-clear" disabled>Clear my ticked marks</button>
    </div>
  </details>
  <div id="lmc-unmatched" hidden>
    <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> <b id="lmc-unmatched-title"></b>
    <ul id="lmc-unmatched-list"></ul>
  </div>
  <div id="lmc-toast" role="status" hidden>
    <span id="lmc-toast-text"></span>
    <button type="button" class="lmc-btn" id="lmc-undo">Undo</button>
  </div>
  <dialog id="lmc-dialog" aria-labelledby="lmc-dialog-text">
    <form method="dialog">
      <p id="lmc-dialog-text"></p>
      <div class="lmc-row" id="lmc-dialog-buttons"></div>
    </form>
  </dialog>
  <div id="lmc-tip" role="tooltip"></div>
</div>

<p class="mt-3"><a href="/assets/csv/all-mark-data.csv" download>Download raw data (CSV)</a></p>

<script src="/assets/js/legend-mark-matcher.js"></script>
<script src="/assets/js/legend-mark-rules.js"></script>
<script src="/assets/js/legend-mark-storage.js"></script>
<script src="/assets/js/legend-mark-view.js"></script>
<script src="/assets/js/legend-mark-checklist-v2.js"></script>
