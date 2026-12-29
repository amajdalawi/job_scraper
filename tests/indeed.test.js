// Cards follow a real page (December 2026). The open-job pane is from memory.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JS, page } = require("./helpers");

const parse = (html, url) => {
  const u = new URL(url);
  return JS.parsers.find((p) => p.matches(u)).parse(page(html), u);
};
const card = (id, title, { company = "ACME", place = "Berlin", link = "", outer = "" } = {}) => `
  <div class="cardOutline result job_${id}" ${outer}><div class="job_seen_beacon">
    <h3 class="jobTitle"><a id="job_${id}" data-jk="${id}" role="button" ${link}><span title="${title}">${title}</span></a></h3>
    <span data-testid="company-name">${company}</span><div data-testid="text-location">${place}</div><div aria-hidden="true"></div>
  </div></div>`;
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

test("splits workplace type from location", () => {
  const places = ["Hybrid work in 4040 Herstal", "Remote in Brussels", "Remote", "1000 Brussels"];
  const jobs = parse(places.map((place, i) => card(`a${i}`, "Dev", { place })).join(""), "https://be.indeed.com/jobs?q=x");
  assert.deepEqual(jobs.map((j) => [j.location, j.workplaceType]),
    [["4040 Herstal", "Hybrid"], ["Brussels", "Remote"], ["", "Remote"], ["1000 Brussels", ""]]);
});

test("ignores invisible copies of cards", () => {
  const jobs = parse(card("a1", "Dev") + card("zz", "Dev", { outer: 'aria-hidden="true"' }), "https://be.indeed.com/jobs?q=x");
  assert.deepEqual(jobs.map((j) => j.id), ["a1"]);
});

test("search page: finds the job that is open by default", () => {
  const html = card("a1", "Ops", { link: 'aria-pressed="true"' }) + card("b2", "Dev") + pane("Ops");
  const full = parse(html, "https://be.indeed.com/jobs?q=x").find((r) => r.detail === "full");
  assert.equal(full.id, "a1");
});

test("search page: same title at another company is not a match", () => {
  const html = card("a1", "Ops", { company: "Other", link: 'aria-pressed="true"' }) + pane("Ops");
  assert.ok(parse(html, "https://be.indeed.com/jobs?q=x").every((r) => r.detail === "card"));
});

// Runs only on a machine that has a saved page (tests/private is git-ignored).
const saved = path.join(__dirname, "private", "indeed-search.html");
test("reads every visible job on a saved real page", { skip: !fs.existsSync(saved) }, () => {
  const jobs = parse(fs.readFileSync(saved, "utf8"), "https://be.indeed.com/jobs?q=mainframe");
  assert.equal(jobs.length, 15);
  for (const j of jobs) assert.ok(j.title && j.companyName && j.location && !/ in /.test(j.location), JSON.stringify(j));
});
