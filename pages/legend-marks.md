---
layout: page
title: Legend Marks
permalink: /legend-marks/
---

<h1>Legend Marks</h1>

Here is a fun collection of most types of legend marks in-game!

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
    {%- comment %}
      The marks in all-mark-data.csv which have a screenshot ("example"), sorted by name, ignoring
      the "- " of a private mark. Each is put in a string starting with its name, to sort by.
    {% endcomment %}
    {%- capture end_of_field %}
{% endcapture %}
    {%- capture rows %}{% for mark in site.data.all-mark-data %}{% if mark.example and mark.example != "" %}
      {%- assign text = mark.text | replace: " <Aisling>'s", '' | replace: ' <Aisling>', '' | replace: ' <Name>', '' | replace: '<Aisling>', '' | replace: '<Name>', '' | replace: '<Skill> ', '' %}
      {%- assign name = text | replace_first: '- ', '' %}
      {{- name | downcase }}{{ end_of_field }}{{ name | escape }}{{ end_of_field }}{{ text | escape }}{{ end_of_field }}{{ mark.example }}{{ end_of_field }}{{ mark.aisling | downcase | escape }}~~~
    {%- endif %}{% endfor %}{% endcapture %}
    {%- assign sorted_rows = rows | split: '~~~' | sort %}
    {% for row in sorted_rows %}
    {%- assign mark = row | split: end_of_field %}
    <tr>
      <td>{{ mark[4] }}</td>
      <td style="display:none;">{{ mark[1] }}</td>
      <td><img class="legend-mark-img" src="{{ site.img_url }}/legend-marks/{{ mark[3] }}" alt="{{ mark[2] }}" style="height: 40px;" loading="lazy"></td>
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

<p class="mt-3"><a href="/assets/csv/all-mark-data.csv" download>Download raw data (CSV)</a></p>
