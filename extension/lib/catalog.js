// Turns saved records into the filterable lists shown on the library page.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const norm = JS.records.nameId;
  const { placeOf } = JS.places;

  const distinct = (values) => {
    const seen = new Map();
    for (const v of values) if (v && !seen.has(norm(v))) seen.set(norm(v), v);
    return [...seen.values()];
  };

  // Saved companies are per site; here a name found on both sites is one entry.
  function build(records) {
    const groups = new Map();
    const group = (name) => {
      const key = norm(name);
      if (!groups.has(key)) groups.set(key, { key, name, records: [], jobs: [] });
      return groups.get(key);
    };
    const jobs = records.filter((r) => r.type === "job");
    for (const r of records) if (r.type === "company") group(r.name).records.push(r);
    for (const j of jobs) if (j.companyName) group(j.companyName).jobs.push(j);

    const companies = [...groups.values()].map(({ key, name, records: own, jobs: posts }) => {
      const all = [...own, ...posts];
      const info = (field) => own.map((r) => r[field]).find(Boolean) || "";
      return {
        key, name,
        jobCount: posts.length,
        locations: distinct(posts.map(placeOf)),
        countries: distinct(posts.map((j) => j.country)),
        sources: distinct(all.map((r) => r.source)),
        links: own.filter((r) => r.url).map((r) => ({ source: r.source, url: r.url })),
        industry: info("industry"), size: info("size"), headquarters: info("headquarters"),
        website: info("website"), description: info("description"),
        lastSeen: all.map((r) => r.lastSeen).sort().at(-1),
      };
    });
    return { jobs, companies };
  }

  // Every word must appear somewhere in the given values.
  const hasWords = (search, values) => {
    const text = norm(values.flat().join(" "));
    return norm(search).split(" ").every((word) => text.includes(word));
  };
  const same = (wanted, value) => !wanted || norm(wanted) === norm(value);

  const UNKNOWN = "?";
  const inCountry = (wanted, countries) => !wanted || (wanted === UNKNOWN ? !countries.some(Boolean) : countries.includes(wanted));

  const byText = (field) => (a, b) => (a[field] || "").localeCompare(b[field] || "", undefined, { sensitivity: "base" });
  const newest = (field) => (a, b) => (b[field] || "").localeCompare(a[field] || "");
  const JOB_SORTS = { saved: newest("firstSeen"), posted: newest("postedDate"), title: byText("title"), company: byText("companyName") };
  const COMPANY_SORTS = { jobs: (a, b) => b.jobCount - a.jobCount || byText("name")(a, b), name: byText("name"), seen: newest("lastSeen") };

  const filterJobs = (jobs, f) => jobs.filter((j) =>
    same(f.source, j.source) && same(f.workplace, j.workplaceType) && same(f.employment, j.employmentType)
    && same(f.company, j.companyName) && inCountry(f.country, [j.country])
    && (!f.described || j.description)
    && hasWords(f.search, [j.title, j.companyName, placeOf(j), j.salary, j.description]),
  ).sort(JOB_SORTS[f.sort] || JOB_SORTS.saved);

  const filterCompanies = (companies, f) => companies.filter((c) =>
    (!f.source || c.sources.includes(f.source)) && same(f.industry, c.industry) && inCountry(f.country, c.countries)
    && hasWords(f.search, [c.name, c.industry, c.headquarters, c.locations, c.description]),
  ).sort(COMPANY_SORTS[f.sort] || COMPANY_SORTS.jobs);

  JS.catalog = { UNKNOWN, build, filterJobs, filterCompanies, distinct };
})(globalThis);
