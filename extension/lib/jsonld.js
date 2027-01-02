// Reads schema.org JobPosting data, which some standalone job pages embed.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);

  function salaryText(base) {
    const v = base?.value;
    if (!v) return "";
    if (typeof v !== "object") return [v, base.currency].filter(Boolean).join(" ");
    const range = v.minValue && v.maxValue ? `${v.minValue}-${v.maxValue}` : v.value || v.minValue || v.maxValue;
    if (!range) return "";
    return [range, base.currency, v.unitText && `per ${v.unitText.toLowerCase()}`].filter(Boolean).join(" ");
  }

  function jobPosting(doc) {
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try { data = JSON.parse(script.textContent); } catch { continue; }
      const job = list(data).flatMap((d) => list(d?.["@graph"] || d))
        .find((d) => list(d?.["@type"]).includes("JobPosting"));
      if (!job) continue;
      return {
        url: job.url || "",
        title: JS.dom.squash(job.title),
        companyName: JS.dom.squash(job.hiringOrganization?.name),
        location: list(job.jobLocation).map((l) =>
          [l.address?.addressLocality, l.address?.addressRegion].filter(Boolean).join(", ")
        ).filter(Boolean).join("; "),
        country: list(job.jobLocation)[0]?.address?.addressCountry || "",
        salary: salaryText(job.baseSalary),
        employmentType: list(job.employmentType).join(", "),
        postedAt: job.datePosted || "",
        description: JS.dom.htmlToText(job.description),
      };
    }
    return {};
  }

  JS.jsonld = { jobPosting };
})(globalThis);
