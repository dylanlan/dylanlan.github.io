---
layout: page
title: Legend Mark Checklist v2
permalink: /legend-mark-checklist-v2/
---

# Legend Mark Checklist <small>v2</small>

Enter an Aisling name to see which legend marks they have, and which ones they can still get. Marks are loaded from the public legend, so private marks (the ones starting with a "-") and very recent changes won't show up automatically; tick those yourself. Hover a mark for more details.

<link rel="stylesheet" href="/assets/css/legend-mark-checklist-v2.css">
<script src="https://cdn.jsdelivr.net/npm/papaparse@5/papaparse.min.js"></script>
<div id="lmc">
  <div class="lmc-panel">
    <form id="lmc-form" class="lmc-row" autocomplete="off">
      <label class="lmc-label" for="lmc-name">Aisling:</label>
      <input id="lmc-name" class="lmc-grow" type="text" list="lmc-recent" placeholder="Enter an Aisling name..." maxlength="12" spellcheck="false" autocapitalize="off">
      <datalist id="lmc-recent"></datalist>
      <button type="submit" class="lmc-btn primary" id="lmc-load">Load</button>
      <button type="button" class="lmc-btn" id="lmc-refresh" disabled title="Fetch the latest legend from the API">Refresh</button>
    </form>
    <div id="lmc-status" class="lmc-muted" role="status"></div>
    <div id="lmc-player" hidden>
      <div class="lmc-row">
        <span class="lmc-player-name" id="lmc-player-name"></span>
        <span class="lmc-muted" id="lmc-player-meta"></span>
      </div>
      <div class="lmc-row">
        <span class="lmc-class" id="lmc-class"></span>
        <span class="lmc-grow"></span>
        <label class="lmc-muted" for="lmc-class-override">Class:</label>
        <select id="lmc-class-override" title="Override the class detected from legend marks"></select>
      </div>
      <div class="lmc-muted" id="lmc-class-note"></div>
    </div>
  </div>
  <div class="lmc-panel">
    <div class="lmc-progress-bar"><span id="lmc-bar" style="width: 0%"></span></div>
    <div class="lmc-stats">
      <div class="lmc-stat acquired"><b id="lmc-n-acquired">0</b>acquired</div>
      <div class="lmc-stat available" title="Counts one mark per exclusive group, since getting one locks out the rest"><b id="lmc-n-remaining">0</b>can still be acquired</div>
      <div class="lmc-stat" title="Locked out, for another class, or no longer obtainable"><b id="lmc-n-unavailable">0</b>unavailable</div>
      <div class="lmc-stat"><b id="lmc-n-percent">0%</b>complete</div>
    </div>
  </div>
  <div class="lmc-panel">
    <div class="lmc-row">
      <input id="lmc-search" class="lmc-grow" type="text" placeholder="Search marks, categories, groups..." aria-label="Search marks">
      <button type="button" class="lmc-btn" id="lmc-collapse">Collapse all</button>
      <button type="button" class="lmc-btn" id="lmc-copy" title="Copy the marks currently shown as text">Copy list</button>
    </div>
    <div class="lmc-row"><div class="lmc-tabs" id="lmc-tabs" role="tablist"></div></div>
    <div class="lmc-row"><div class="lmc-chips" id="lmc-chips"></div></div>
  </div>
  <div id="lmc-list" aria-live="polite"><div class="lmc-empty">Loading legend marks...</div></div>
  <div class="lmc-muted" style="text-align: center; padding: 10px;">Showing <b id="lmc-shown">0</b> marks</div>
  <details class="lmc-panel" id="lmc-unmatched" hidden>
    <summary>Legends not in the mark database (<span id="lmc-unmatched-n">0</span>)</summary>
    <div class="lmc-muted">These legends are on the Aisling but didn't match any row in the mark data, so they're not counted above.</div>
    <ul id="lmc-unmatched-list"></ul>
  </details>
  <div class="lmc-panel lmc-row" id="lmc-footer">
    <span class="lmc-muted lmc-grow">Ticked marks are saved in this browser only.</span>
    <button type="button" class="lmc-btn danger" id="lmc-clear" disabled>Clear my ticked marks</button>
  </div>
  <div id="lmc-tip" role="tooltip"></div>
</div>
<script src="/assets/js/legend-mark-matcher.js"></script>
<script src="/assets/js/legend-mark-checklist-v2.js"></script>
