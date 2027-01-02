// Cards and the job page follow real pages (January 2027).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JS, page } = require("./helpers");

const SEARCH = "https://www.xing.com/jobs/search?keywords=devops";
const JOB = "https://www.xing.com/jobs/bremen-dev-156341238";
const parse = (html, url = SEARCH) => {
  const u = new URL(url);
  return JS.parsers.find((p) => p.matches(u)).parse(page(html), u);
};
const badge = (s) => `<span data-xds="Marker"><span>${s}</span></span>`;
const card = ({ href = "https://ads.example/t/abc", title = "Dev", company = "ACME", place = "Berlin", badges = ["Full-time", "€64,500 – €86,500"], more = 0 } = {}) => `
  <li><article data-testid="job-search-result"><a href="${href}"></a>
    ${badge("External job ad")}<div><h2 data-testid="job-teaser-list-title">${title}</h2><p>${company}</p><div><p>${place}<b>&nbsp;+ ${more} more</b></p></div></div>
    <div class="job-teaser-facts__X">${badges.map(badge).join("")}</div>
    <p><time datetime="2027-01-01T09:27:11Z"><span aria-hidden="true">22 hours ago</span><span>Posted 22 hours ago</span></time></p></article></li>`;

test("list: reads a partner ad", () => {
  const [job] = parse(card({ more: 2 }));
  assert.deepEqual([job.id, job.url, job.title, job.companyName, job.location, job.employmentType, job.salary, job.postedText, job.postedDate],
    ["ad:acme|dev|berlin", "https://ads.example/t/abc", "Dev", "ACME", "Berlin", "Full-time", "€64,500 – €86,500", "22 hours ago", "2027-01-01"]);
});

test("list: a partner ad keeps its id when its link changes, but not in another city", () => {
  const ids = parse(card() + card({ href: "https://ads.example/t/xyz" }) + card({ place: "Bonn" })).map((j) => j.id);
  assert.equal(ids[0], ids[1]);
  assert.notEqual(ids[0], ids[2]);
});

test("list: a job on Xing uses Xing's id", () => {
  const [job] = parse(card({ href: "/jobs/bremen-dev-156341238?ijt=x" }));
  assert.deepEqual([job.id, job.url], ["156341238", JOB]);
});

test("list: workplace badge is not an employment type", () => {
  const [job] = parse(card({ badges: ["Full Remote", "Part-time"] }));
  assert.deepEqual([job.workplaceType, job.employmentType, job.salary], ["Remote", "Part-time", ""]);
});

const posting = (url) => `<script type="application/ld+json">${JSON.stringify({
  "@type": "JobPosting", url, title: "Dev", description: "<p>Hallo</p>", datePosted: "2026-12-02T07:46:09Z", employmentType: "FULL_TIME",
  hiringOrganization: { name: "ACME" }, jobLocation: [{ address: { addressLocality: "Bremen", addressRegion: "Freie Hansestadt Bremen", addressCountry: "DE" } }],
})}</script><div data-testid="job-details-title"><h1>Dev</h1></div><p data-testid="job-details-company-info-name">ACME</p>`;

test("job page: adds the description to the job from the list", () => {
  const [job] = parse(posting(JOB), JOB);
  assert.deepEqual([job.id, job.detail, job.description, job.location, job.employmentType, job.postedDate],
    ["156341238", "full", "Hallo", "Bremen, Germany", "Full-time", "2026-12-02"]);
});

test("job page: ignores embedded data of another job", () => {
  const [job] = parse(posting("https://www.xing.com/jobs/bonn-ops-999999999"), JOB);
  assert.deepEqual([job.detail, job.description, job.title], ["card", "", "Dev"]);
});

test("xing records can be imported", () => {
  const [job] = parse(card());
  assert.equal(JS.records.fromExport({ ...job, firstSeen: "2027-01-01", lastSeen: "2027-01-01" }).id, job.id);
});

// Run only on a machine that has the saved pages (tests/private is git-ignored).
const saved = (name) => path.join(__dirname, "private", name);
test("reads every job on a saved real list", { skip: !fs.existsSync(saved("xing-search.html")) }, () => {
  const jobs = parse(fs.readFileSync(saved("xing-search.html"), "utf8"));
  assert.equal(jobs.length, 15);
  assert.equal(new Set(jobs.map((j) => j.id)).size, 15);
  for (const j of jobs) {
    assert.ok(j.title && j.companyName && j.location && !/more/.test(j.location), JSON.stringify(j));
    assert.equal(j.employmentType, "Full-time");
    assert.match(j.salary, /^€\d\d,\d00 – €\d\d,\d00$/);
  }
  assert.deepEqual(jobs.filter((j) => !j.postedDate).map((j) => j.id), ["156341238"]);
});

test("reads a saved real job page", { skip: !fs.existsSync(saved("xing-job.html")) }, () => {
  const html = fs.readFileSync(saved("xing-job.html"), "utf8").replace(/<style[\s\S]*?<\/style>/g, "");
  const [job, company, ...rest] = parse(html, "https://www.xing.com/jobs/bremen-informatiker-devops-156341238");
  assert.equal(rest.length, 0);
  assert.deepEqual([job.id, job.title, job.companyName, job.location, job.detail, job.companyId],
    ["156341238", "Informatiker - Devops (m/w/d)", "Rheinmetall Electronics GmbH", "Bremen, Germany", "full", "rheinmetallgroup"]);
  assert.ok(job.description.length > 1000);
  assert.deepEqual([company.industry, company.size, company.headquarters],
    ["Metallindustrie und -verarbeitung", "10.001 oder mehr Mitarbeitende", "Düsseldorf, Deutschland"]);
});
