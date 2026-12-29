const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JS, page } = require("./helpers");

const parse = (html, url = "https://www.linkedin.com/jobs/search-results/?currentJobId=111111") => {
  const u = new URL(url);
  const parser = JS.parsers.find((p) => p.matches(u));
  return parser ? parser.parse(page(html), u) : [];
};

// Cut down from a real search page (December 2026), attributes unchanged.
const card = (id, title, place, extras = "") => `
  <div componentkey="job-card-component-ref-${id}">
    <figure aria-hidden="true"><img alt=""></figure>
    <p><span></span><span aria-hidden="true">${title}<span> </span><span aria-hidden="true"><svg></svg></span></span></p>
    <div><p>ACME GmbH</p></div><p>${place}</p>${extras}
    <p><span>Posted 6 days ago</span><span aria-hidden="true">6 days ago</span></p><p> · </p><p>Be an early applicant</p>
    <button aria-label="Dismiss ${title} job"></button>
  </div>`;
const pane = (id, slotId = id) => `
  <div data-sdui-screen="com.linkedin.sdui.flagshipnav.jobs.SemanticJobDetails">
    <a href="https://www.linkedin.com/company/acme/life/" aria-label="Company, ACME GmbH."><p><span role="link">ACME GmbH</span></p></a>
    <p><a href="https://www.linkedin.com/jobs/view/${id}/?trackingId=x">Ingenieur (m/w/d)</a></p>
    <p><span>Kassel, Hesse, Germany</span><span> </span>·<span> </span><span>2 weeks ago</span><span> </span>·<span> </span><span>9 people clicked apply</span></p>
    <a href="#"><svg></svg><span>Hybrid</span></a><a href="#"><span>Full-time</span></a>
    <h2>About the job</h2>
    <span data-testid="expandable-text-box"><p>Wir bauen.</p><strong>Profil<br></strong><ul><li>Studium</li><li>Deutsch</li></ul><button>… more</button></span>
    <div componentkey="JobDetails_AboutTheCompany_${slotId}">
      <p><span>ACME GmbH</span></p><p><span>7,348 followers</span></p>
      <p><span>Construction</span></p><p><span> • </span></p><p><span>201-500 employees</span></p><p><span> • </span></p><p><span>120 on LinkedIn</span></p>
      <p><span data-testid="expandable-text-box">We build things.</span></p>
    </div>
  </div>`;

test("reads a search card", () => {
  const [job] = parse(card("111111", "Planer (w/m/d)", "Kassel (Hybrid)", "<p><span>50K EUR/yr - 65K EUR/yr</span></p>"));
  assert.equal(job.id, "111111");
  assert.equal(job.title, "Planer (w/m/d)");
  assert.equal(job.companyName, "ACME GmbH");
  assert.equal(job.location, "Kassel");
  assert.equal(job.workplaceType, "Hybrid");
  assert.equal(job.salary, "50K EUR/yr - 65K EUR/yr");
  assert.equal(job.postedText, "6 days ago");
  assert.match(job.postedDate, /^\d{4}-\d\d-\d\d$/);
  assert.equal(job.detail, "card");
});

test("reads the open job, its description and its company", () => {
  const [job, company] = parse(pane("222222"));
  assert.equal(job.id, "222222", "id comes from the pane, not the address bar");
  assert.equal(job.location, "Kassel, Hesse, Germany");
  assert.equal(job.workplaceType, "Hybrid");
  assert.equal(job.employmentType, "Full-time");
  assert.equal(job.postedText, "2 weeks ago");
  assert.equal(job.description, "Wir bauen.\nProfil\n- Studium\n- Deutsch");
  assert.equal(job.companyId, "acme");
  assert.equal(job.detail, "full");
  assert.equal(company.name, "ACME GmbH");
  assert.equal(company.industry, "Construction");
  assert.equal(company.size, "201-500 employees");
  assert.equal(company.followers, "7,348 followers");
  assert.equal(company.description, "We build things.");
});

test("skips a pane that is halfway through switching jobs", () => {
  assert.deepEqual(parse(pane("222222", "333333")), []);
});

test("ignores the feed", () => {
  assert.deepEqual(parse(pane("222222"), "https://www.linkedin.com/feed/"), []);
});

// Runs only on a machine that has a saved page (tests/private is git-ignored).
const saved = path.join(__dirname, "private", "linkedin-search.html");
test("reads every job on a saved real page", { skip: !fs.existsSync(saved) }, () => {
  const html = fs.readFileSync(saved, "utf8");
  const records = parse(html);
  const cards = records.filter((r) => r.type === "job" && r.detail === "card");
  assert.equal(cards.length, html.match(/componentkey="job-card-component-ref-/g).length);
  for (const c of cards) assert.ok(c.title && c.companyName && c.location && c.workplaceType, JSON.stringify(c));
  const full = records.find((r) => r.type === "job" && r.detail === "full");
  assert.ok(full.description.length > 1000);
});
