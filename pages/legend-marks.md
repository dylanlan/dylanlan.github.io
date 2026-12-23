---
layout: page
title: Legend Marks
permalink: /legend-marks/
---

<h1>Legend Marks</h1>

Here is a fun collection of most types of legend marks in-game!

<a href="/assets/csv/legend-marks.csv">Raw File</a>

<!-- DataTables CSS -->
<link rel="stylesheet" href="https://cdn.datatables.net/1.13.11/css/jquery.dataTables.min.css">


<link rel="stylesheet" href="https://cdn.datatables.net/responsive/2.5.1/css/responsive.dataTables.min.css">
<script src="https://cdn.datatables.net/responsive/2.5.1/js/dataTables.responsive.min.js"></script>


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
      <td><img class="legend-mark-img" src="https://darkages-screenshot-archive.s3.us-east-1.amazonaws.com/legend-marks/{{ mark.image }}" alt="{{ mark.text }}" style="height: 40px;" loading="lazy"></td>
    </tr>
    {% endfor %}
  </tbody>
</table>

<!-- jQuery + DataTables JS -->
<script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
<script src="https://cdn.datatables.net/1.13.11/js/jquery.dataTables.min.js"></script>

<script>
  $(document).ready(function () {
    $('#legendMarkTable').DataTable({
        pageLength: 50,
        scrollX: true,
        responsive: true,
        order: [[2, 'desc']],
    });
  });
</script>
