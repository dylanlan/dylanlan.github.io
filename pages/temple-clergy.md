---
layout: page
title: Temple Clergy
permalink: /temple-clergy/
search: false
---

<div class="warning-obsolete">
  <h2>⚠️ This page is obsolete!</h2>
  <p>Visit Aisling Exchange for better data: <a href="https://aislingexchange.com/religion">https://aislingexchange.com/religion</a></p>
</div>

<h1>Temple Clergy</h1>

Here are various Temple Clergy that I've seen. Mostly based on Aislings I've seen in 2025

<a href="/assets/json/clergy-2025.json">Raw File</a>

<!-- DataTables CSS -->
<link rel="stylesheet" href="https://cdn.datatables.net/3.1.8/css/dataTables.dataTables.min.css">


<table id="templeClergyTable" class="display" style="width:100%">
  <thead>
    <tr>
      <th>Temple</th>
      <th>High Priest</th>
      <th>Minister</th>
      <th>Cleric</th>
      <th>Priest</th>
    </tr>
  </thead>
  <tbody>
    {% for temple in site.data.clergy-2025 %}
    <tr>
      <td>{{ temple[0] }}</td>
      <td>{% if temple[1]["High Priest"] %}{{ temple[1]["High Priest"] | join: ", " }}{% endif %}</td>
      <td>{% if temple[1].Minister %}{{ temple[1].Minister | join: ", " }}{% endif %}</td>
      <td>{% if temple[1].Cleric %}{{ temple[1].Cleric | join: ", " }}{% endif %}</td>
      <td>{% if temple[1].Priest %}{{ temple[1].Priest | join: ", " }}{% endif %}</td>
    </tr>
    {% endfor %}
  </tbody>
</table>

<!-- DataTables JS -->
<script src="https://cdn.datatables.net/3.1.8/js/dataTables.min.js"></script>
<script src="/assets/js/table-highlight.js"></script>

<script>
  highlightSearch(new DataTable('#templeClergyTable', {
    pageLength: 50,
    scrollX: true,
    language: { lengthMenu: 'Show _MENU_ entries' },
    order: [[0, 'asc']],
    /* Clicking a column header switches between ascending and descending only */
    columnDefs: [{ targets: '_all', orderSequence: ['asc', 'desc'] }],
  }));
</script>
