// These pages are invented from memory of Indeed's markup, not real captures.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { JS, page } = require("./helpers");

const parse = (html, url) => {
  const u = new URL(url);
  return JS.parsers.find((p) => p.matches(u)).parse(page(html), u);
};
const card = (id, title) => `<div class="job_seen_beacon"><h2><a data-jk="${id}"><span>${title}</span></a></h2>
  <span data-testid="company-name">ACME</span><div data-testid="text-location">Berlin</div></div>`;
const pane = (title) => `<h2 data-testid="jobsearch-JobInfoHeader-title"><span>${title}<span> - job post</span></span></h2>
  <div data-testid="inlineHeader-companyName"><a href="https://de.indeed.com/cmp/Acme?x=1">ACME</a></div>
  <div id="salaryInfoAndJobType"><span>50.000 € pro Jahr</span></div><div id="jobDescriptionText"><p>Hallo</p></div>`;

test("search page: cards plus the selected job", () => {
  const r = parse(card("a1", "Dev") + card("b2", "Ops") + pane("Ops"), "https://de.indeed.com/jobs?q=x&vjk=b2");
  assert.deepEqual(r.map((x) => `${x.type}:${x.id}:${x.detail}`), ["job:a1:card", "job:b2:card", "job:b2:full", "company:Acme:card"]);
  assert.equal(r[2].description, "Hallo");
  assert.equal(r[2].salary, "50.000 € pro Jahr");
});

test("search page: ignores a pane still showing the previous job", () => {
  const r = parse(card("a1", "Dev") + card("b2", "Ops") + pane("Dev"), "https://de.indeed.com/jobs?vjk=b2");
  assert.ok(r.every((x) => x.detail === "card"));
});

test("job page: falls back to embedded job data", () => {
  const ld = { "@type": "JobPosting", title: "Dev", datePosted: "2026-12-01T00:00:00Z", description: "<p>Hi</p>", hiringOrganization: { name: "ACME" }, baseSalary: { currency: "EUR", value: { minValue: 1, maxValue: 2, unitText: "YEAR" } } };
  const [job] = parse(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`, "https://de.indeed.com/viewjob?jk=c3");
  assert.deepEqual([job.id, job.title, job.companyName, job.postedDate, job.salary, job.description, job.detail],
    ["c3", "Dev", "ACME", "2026-12-01", "1-2 EUR per year", "Hi", "full"]);
});
