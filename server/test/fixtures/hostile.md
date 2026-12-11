# Hostile input

<script>window.__xss = 1;</script>

<img src="x" onerror="window.__xss = 2">

[javascript link](javascript:window.__xss=3)

<iframe src="https://example.com"></iframe>

<a href="javascript:alert(1)">click</a>

<svg onload="window.__xss=4"></svg>

<style>body { background: red }</style>

Normal paragraph stays readable.
