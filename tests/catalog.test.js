const { test } = require("node:test");
const assert = require("node:assert/strict");
const { JS } = require("./helpers");
const { build, filterJobs, filterCompanies } = JS.catalog;

const job = (id, companyName, more = {}) => ({ type: "job", source: "indeed", key: `job:${id}`, id, title: `Job ${id}`, companyName, firstSeen: `2026-12-0${id}`, lastSeen: `2026-12-0${id}`, ...more });
const company = (name, more = {}) => ({ type: "company", source: "linkedin", name, url: "", lastSeen: "2026-12-09", ...more });
const ids = (jobs) => jobs.map((j) => j.id).join("");

test("companies are merged across sites by name, most jobs first", () => {
  const { companies } = build([
    job(1, "KEYES", { location: "Ghent" }), job(2, "Keyes ", { location: "Ghent" }), job(3, "EY"),
    company("Keyes", { industry: "IT", url: "https://x/k" }), company("EY", { source: "indeed" }), company("Zed"),
  ]);
  assert.deepEqual(filterCompanies(companies, {}).map((c) => [c.name, c.jobCount, c.industry, c.locations.join(), c.sources.join()]),
    [["Keyes", 2, "IT", "Ghent", "linkedin,indeed"], ["EY", 1, "", "", "indeed"], ["Zed", 0, "", "", "linkedin"]]);
  assert.deepEqual(filterCompanies(companies, { search: "ghent" }).map((c) => c.name), ["Keyes"]);
});

test("job filters combine, newest first", () => {
  const { jobs, companies } = build([
    job(1, "KEYES", { workplaceType: "Hybrid", description: "We use COBOL and DB2" }),
    job(2, "KEYES", { workplaceType: "hybrid" }),
    job(3, "EY", { workplaceType: "Remote", employmentType: "Full-time", description: "cobol" }),
  ]);
  assert.equal(ids(filterJobs(jobs, {})), "321");
  assert.equal(ids(filterJobs(jobs, { search: "db2 keyes" })), "1");
  assert.equal(ids(filterJobs(jobs, { workplace: "Hybrid" })), "21");
  assert.equal(ids(filterJobs(jobs, { company: companies.find((c) => c.name === "KEYES").key })), "21");
  assert.equal(ids(filterJobs(jobs, { search: "cobol", described: "on", employment: "Full-time" })), "3");
  assert.equal(ids(filterJobs(jobs, { source: "linkedin" })), "");
});
