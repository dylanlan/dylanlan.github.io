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


<style>
  /* the names' column is only as wide as they need, leaving the rest to the marks */
  #legendMarkTable tr > :first-child {
    width: 1%;
    white-space: nowrap;
  }

  .legend-marks-scroll {
    overflow-x: auto;
  }

  /* phones: smaller, tighter names leave more room for the marks */
  @media (max-width: 600px) {
    /* and so does less space around the card holding the table */
    .main-container .container,
    .main-container .col-10 {
      width: 100%;
      margin-left: 0;
      margin-right: 0;
      padding-left: 4px;
      padding-right: 4px;
    }

    .main-container .row {
      margin-left: 0;
      margin-right: 0;
    }

    .main-container .card {
      margin-left: 0 !important;
      margin-right: 0 !important;
      padding: 8px !important;
    }

    .main-container .card-body {
      padding: 0;
    }

    #legendMarkTable tr > :first-child {
      padding-left: 2px;
      padding-right: 4px;
      font-size: 0.85rem;
    }
  }
</style>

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
    /* leave the column widths to the style above */
    autoWidth: false,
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

  /* let the table scroll sideways by itself, without the search box and page buttons */
  const table = document.getElementById('legendMarkTable');
  const scroller = document.createElement('div');
  scroller.className = 'legend-marks-scroll';
  table.replaceWith(scroller);
  scroller.append(table);
</script>
