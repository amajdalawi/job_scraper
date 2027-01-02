const { createStore, toCsv, catalog, records, places } = globalThis.JobScraper;
const store = createStore(browser.storage.local);
const $ = (id) => document.getElementById(id);
const SITES = { linkedin: "LinkedIn", indeed: "Indeed", xing: "Xing" };
const PAGE = 200;

let data = { jobs: [], companies: [] };
let view = "jobs";
let shown = []; // the current filtered list
let limit = PAGE;
let openKey = "";

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
// Addresses come from web pages, so only make links of ordinary ones.
const link = (href, text) => /^https?:\/\//i.test(href) ? el("a", { href, textContent: text, target: "_blank", rel: "noreferrer" }) : "";
const form = () => $(`${view}-filters`);
const filters = () => Object.fromEntries(new FormData(form()));

function setOptions(formId, name, all, options) {
  const select = $(formId).elements[name];
  const chosen = select.value;
  select.replaceChildren(new Option(all, ""), ...options.map(([value, text]) => new Option(text, value)));
  select.value = options.some(([value]) => value === chosen) ? chosen : "";
}

function fillFilters() {
  const values = (list, field) => catalog.distinct(list.map((r) => r[field])).sort().map((v) => [v, v]);
  const sites = Object.entries(SITES);
  const hiring = catalog.filterCompanies(data.companies.filter((c) => c.jobCount), { sort: "name" });
  setOptions("jobs-filters", "source", "All sites", sites);
  const countries = [...values(data.jobs, "country"), [catalog.UNKNOWN, "Unknown country"]];
  setOptions("jobs-filters", "country", "All countries", countries);
  setOptions("companies-filters", "country", "All countries", countries);
  setOptions("jobs-filters", "workplace", "Any workplace", values(data.jobs, "workplaceType"));
  setOptions("jobs-filters", "employment", "Any employment type", values(data.jobs, "employmentType"));
  setOptions("jobs-filters", "company", "All companies", hiring.map((c) => [c.key, `${c.name} (${c.jobCount})`]));
  setOptions("companies-filters", "source", "All sites", sites);
  setOptions("companies-filters", "industry", "Any industry", values(data.companies, "industry"));
}

const joined = (parts) => parts.filter(Boolean).join(" · ");

function jobRow(job) {
  const button = el("button", { type: "button" },
    el("strong", { textContent: job.title }),
    el("span", { textContent: joined([job.companyName, places.placeOf(job), job.workplaceType]) }),
    el("span", { textContent: joined([SITES[job.source], job.postedDate && `posted ${job.postedDate}`, job.description && "description saved"]) }));
  button.setAttribute("aria-pressed", job.key === openKey);
  button.addEventListener("click", () => {
    openKey = job.key;
    for (const b of $("jobs").querySelectorAll("button")) b.setAttribute("aria-pressed", b === button);
    renderJob();
    if (matchMedia("(max-width: 760px)").matches) $("job").scrollIntoView();
  });
  return el("li", {}, button);
}

function renderJob() {
  const job = shown.find((j) => j.key === openKey);
  if (!job) {
    $("job").replaceChildren(shown.length ? el("p", { className: "meta", textContent: "Pick a job to read it here." }) : "");
    return;
  }
  $("job").replaceChildren(
    el("h2", { textContent: job.title }),
    el("p", {}, job.companyName, job.companyUrl && " · ", link(job.companyUrl, "Company page"), " · ", link(job.url, `Open on ${SITES[job.source]}`)),
    el("p", { className: "meta", textContent: joined([
      places.placeOf(job) + (job.countryFrom === "city" ? " (country worked out from the city name)" : ""),
      job.workplaceType, job.employmentType, job.salary,
      job.postedDate && `posted ${job.postedDate}`, `saved ${job.firstSeen.slice(0, 10)}`,
    ]) }),
    el("div", { className: "description", textContent: job.description || "No description yet. Open this job on the site to save it." }));
}

function companyRow(c) {
  let name = c.name;
  if (c.jobCount) {
    name = el("button", { type: "button", textContent: c.name, title: "Show this company's jobs" });
    name.addEventListener("click", () => showCompany(c.key));
  }
  const where = c.locations.slice(0, 3).join("; ") + (c.locations.length > 3 ? ` +${c.locations.length - 3} more` : "");
  const pages = [...c.links.map((l) => link(l.url, SITES[l.source])), link(c.website, "Website")];
  return el("tr", {}, ...[[name], [String(c.jobCount)], [where], [c.industry], [c.size], pages].map((cell) => el("td", {}, ...cell)));
}

function showCompany(key) {
  $("jobs-filters").reset();
  $("jobs-filters").elements.company.value = key;
  setView("jobs");
}

function render() {
  const jobs = view === "jobs";
  shown = jobs ? catalog.filterJobs(data.jobs, filters()) : catalog.filterCompanies(data.companies, filters());
  const total = data[view].length;
  $("jobs-total").textContent = data.jobs.length;
  $("companies-total").textContent = data.companies.length;
  $("count").textContent = !total ? "Nothing saved yet. Browse jobs on LinkedIn, Indeed or Xing and they will appear here."
    : shown.length === total ? `${total} ${view}` : `${shown.length} of ${total} ${view}`;
  $("export").disabled = !shown.length;
  $("more").hidden = shown.length <= limit;
  $(view).replaceChildren(...shown.slice(0, limit).map(jobs ? jobRow : companyRow));
  if (jobs) renderJob();
}

function setView(next) {
  view = next;
  limit = PAGE;
  for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-current", b.dataset.view === view);
  for (const v of ["jobs", "companies"]) $(`${v}-view`).hidden = $(`${v}-filters`).hidden = v !== view;
  render();
}

async function load() {
  data = catalog.build(await store.all());
  fillFilters();
  render();
}

function exportList() {
  const columns = view === "jobs"
    ? ["source", "id", "url", ...records.FIELDS.job, "firstSeen", "lastSeen"]
    : ["name", "jobCount", "countries", "locations", "industry", "size", "headquarters", "website", "sources", "pages", "description", "lastSeen"];
  const rows = view === "jobs" ? shown : shown.map((c) => ({
    ...c, countries: c.countries.join("; "), locations: c.locations.join("; "), sources: c.sources.join("; "), pages: c.links.map((l) => l.url).join("; "),
  }));
  const href = URL.createObjectURL(new Blob([toCsv(rows, columns)], { type: "text/csv" }));
  el("a", { href, download: `${view}-${new Date().toISOString().slice(0, 10)}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}

// The background script does the saving, so it can't clash with jobs being
// saved from other tabs.
async function importFile(file) {
  const notice = $("notice");
  notice.hidden = false;
  notice.textContent = `Importing ${file.name}…`;
  try {
    const list = JSON.parse(await file.text());
    if (!Array.isArray(list)) throw new Error("not a list");
    const n = await browser.runtime.sendMessage({ type: "import", records: list });
    notice.textContent = `Imported ${file.name}: ${n.added} added, ${n.updated} updated, ${n.unchanged} already here`
      + (n.skipped ? `, ${n.skipped} skipped because they weren't valid records.` : ".");
  } catch (e) {
    console.warn("[Job Scraper]", e);
    notice.textContent = `Couldn't import ${file.name}. Use a file made with "Export JSON" in the popup.`;
  }
}

for (const b of document.querySelectorAll("[data-view]")) b.addEventListener("click", () => setView(b.dataset.view));
for (const f of document.querySelectorAll(".filters")) {
  f.addEventListener("input", () => { limit = PAGE; render(); });
  f.addEventListener("submit", (e) => e.preventDefault());
}
$("reset").addEventListener("click", () => { form().reset(); limit = PAGE; render(); });
$("more").addEventListener("click", () => { limit += PAGE; render(); });
$("export").addEventListener("click", exportList);
$("import").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", async (e) => {
  const [file] = e.target.files;
  if (file) await importFile(file);
  e.target.value = ""; // so the same file can be chosen again
});

// Keep up with jobs saved in other tabs while this page is open.
let timer;
browser.storage.onChanged.addListener(() => { clearTimeout(timer); timer = setTimeout(load, 500); });

setView("jobs");
load();
