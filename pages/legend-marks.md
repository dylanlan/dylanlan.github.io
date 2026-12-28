---
layout: page
title: Legend Marks
permalink: /legend-marks/
---

<h1>Legend Marks</h1>

Here is a fun collection of most types of legend marks in-game!

<a href="/assets/csv/legend-marks.csv">Raw File</a>

<!-- DataTables CSS -->
<link rel="stylesheet" href="https://cdn.datatables.net/3.1.8/css/dataTables.dataTables.min.css">


<table id="legendMarkTable" class="display" style="width:100%">
  <thead>
    <tr>
      <th>Aisling</th>
      <th style="display:none;">SearchText</th>
      <th>Mark</th>
    </tr>
  </thead>
  <tbody>
    {% for mark in site.data.legend-marks %}
    <tr>
      <td>{{ mark.aisling }}</td>
      <td style="display:none;">{{ mark.text | replace_first: '- ', '' }}</td>
      <td><img class="legend-mark-img" src="https://darkages-screenshot-archive.s3.us-east-1.amazonaws.com/dylanlan-projects/ninja-site/legend-marks/{{ mark.image }}" alt="{{ mark.text }}" style="height: 40px;" loading="lazy"></td>
    </tr>
    {% endfor %}
  </tbody>
</table>

<!-- DataTables JS -->
<script src="https://cdn.datatables.net/3.1.8/js/dataTables.min.js"></script>

<script>
  new DataTable('#legendMarkTable', {
    pageLength: 50,
    scrollX: true,
    language: { lengthMenu: 'Show _MENU_ entries' },
    /* no starting sort: show the marks in the order of the data file */
    order: [],
    /* Clicking a column header switches between ascending and descending only */
    columnDefs: [
      { targets: '_all', orderSequence: ['asc', 'desc'] },
      /* the text of each mark: searched, but not shown */
      { targets: 1, visible: false },
    ],
  });
</script>
