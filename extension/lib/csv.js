(function (root) {
  const JS = (root.JobScraper ||= {});

  function cell(value) {
    let s = String(value ?? "");
    // Page text starting like a formula must not run in Excel.
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  // The leading BOM makes Excel read accents correctly.
  JS.toCsv = (rows, columns) =>
    "\uFEFF" + [columns, ...rows.map((r) => columns.map((c) => r[c]))].map((r) => r.map(cell).join(",")).join("\r\n");
})(globalThis);
