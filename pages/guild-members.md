---
layout: page
title: Guild Members
permalink: /guild-members/
search: false
---

<div class="warning-obsolete">
  <h2>⚠️ This page is obsolete!</h2>
  <p>Visit Aisling Exchange for better data: <a href="https://aislingexchange.com/guilds">https://aislingexchange.com/guilds</a></p>
</div>

<h1>Guild Members</h1>

Here are some guild leaders, council, and members that I've seen. Mostly based on Aislings I've seen in 2025.

<a href="/assets/json/guilds-2025.json">Raw File</a>

<!-- DataTables CSS -->
<link rel="stylesheet" href="https://cdn.datatables.net/3.1.8/css/dataTables.dataTables.min.css">


<table id="guildMemberTable" class="display" style="width:100%">
  <thead>
    <tr>
      <th>Guild</th>
      <th>Leader</th>
      <th>Council</th>
      <th>Members</th>
    </tr>
  </thead>
  <tbody>
    {% for guild in site.data.guilds-2025 %}
    <tr>
      <td>{{ guild[0] }}</td>
      <td>{% if guild[1].Leader %}{{ guild[1].Leader | join: ", " }}{% endif %}</td>
      <td>{% if guild[1].Council %}{{ guild[1].Council | join: ", " }}{% endif %}</td>
      <td>{% if guild[1].Member %}{{ guild[1].Member | join: ", " }}{% endif %}</td>
    </tr>
    {% endfor %}
  </tbody>
</table>

<!-- DataTables JS -->
<script src="https://cdn.datatables.net/3.1.8/js/dataTables.min.js"></script>
<script src="/assets/js/table-highlight.js"></script>

<script>
  highlightSearch(new DataTable('#guildMemberTable', {
    pageLength: 100,
    scrollX: true,
    language: { lengthMenu: 'Show _MENU_ entries' },
    order: [[0, 'asc']],
    /* Clicking a column header switches between ascending and descending only */
    columnDefs: [{ targets: '_all', orderSequence: ['asc', 'desc'] }],
  }));
</script>
