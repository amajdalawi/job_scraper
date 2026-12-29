// TODO: written without a real page to check against; see README.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const { line, firstLine, blockText } = JS.dom;
  const { isEmployment, isSalary, splitLocation } = JS.fields;
  const { makeRecord } = JS.records;

  const source = "indeed";
  const cleanTitle = (s) => s.replace(/\s*-\s*job post$/i, "");

  function companyFrom(href, url) {
    const id = /\/cmp\/([^/?#]+)/.exec(href || "")?.[1] || "";
    return id ? { companyId: id, companyUrl: `${url.origin}/cmp/${id}` } : {};
  }

  function parseCards(doc, url) {
    return [...doc.querySelectorAll("a[data-jk]")].map((link) => {
      const card = link.closest(".job_seen_beacon, .cardOutline, li") || link;
      const id = link.getAttribute("data-jk");
      const labels = [...card.querySelectorAll('[data-testid*="attribute_snippet"], [class*="salary"], .metadata')].map(line);
      return makeRecord("job", {
        source, id, url: `${url.origin}/viewjob?jk=${id}`,
        title: line(link),
        companyName: firstLine(card, ['[data-testid="company-name"]']),
        ...splitLocation(firstLine(card, ['[data-testid="text-location"]'])),
        salary: labels.find(isSalary),
        employmentType: labels.find(isEmployment),
      });
    });
  }

  function parseDetail(doc, url, cards) {
    const title = cleanTitle(firstLine(doc, ['[data-testid="jobsearch-JobInfoHeader-title"]', "h1.jobsearch-JobInfoHeader-title"]));
    const standalone = url.pathname.startsWith("/viewjob");
    const id = url.searchParams.get(standalone ? "jk" : "vjk");
    if (!id) return [];

    // In search, the address can change before the pane does. Only trust the
    // pane if its title matches the selected card.
    if (!standalone && cards.find((c) => c?.id === id)?.title !== title) return [];

    const ld = standalone ? JS.jsonld.jobPosting(doc) : {};
    const companyLink = doc.querySelector('[data-testid="inlineHeader-companyName"] a[href*="/cmp/"]');
    const company = companyFrom(companyLink?.getAttribute("href"), url);
    const companyName = line(companyLink) || firstLine(doc, ['[data-testid="inlineHeader-companyName"]']) || ld.companyName;
    const labels = [...doc.querySelectorAll("#salaryInfoAndJobType span")].map(line);
    const description = blockText(doc.querySelector("#jobDescriptionText")) || ld.description;
    const where = splitLocation(firstLine(doc, ['[data-testid="inlineHeader-companyLocation"]', '[data-testid="job-location"]']));

    return [
      makeRecord("job", {
        source, id, url: `${url.origin}/viewjob?jk=${id}`,
        title: title || ld.title, companyName, ...company,
        location: where.location || ld.location,
        workplaceType: where.workplaceType,
        salary: labels.find(isSalary) || ld.salary,
        employmentType: labels.find(isEmployment) || ld.employmentType,
        postedDate: (ld.postedAt || "").slice(0, 10),
        description,
        detail: description ? "full" : "card",
      }),
      company.companyId && makeRecord("company", { source, id: company.companyId, url: company.companyUrl, name: companyName }),
    ];
  }

  function parseCompanyPage(doc, url) {
    const { companyId: id, companyUrl } = companyFrom(url.pathname, url);
    const info = (key) => line(doc.querySelector(`[data-testid="companyInfo-${key}"]`));
    const values = {
      industry: info("industry"), size: info("employee"), founded: info("founded"),
      headquarters: info("headquartersLocation"), website: info("companyWebsite"),
    };
    return [makeRecord("company", {
      source, id, url: companyUrl,
      name: firstLine(doc, ['[itemprop="name"]']),
      detail: Object.values(values).some(Boolean) ? "full" : "card",
      ...values,
    })];
  }

  (JS.parsers ||= []).push({
    source,
    matches: (url) => /(^|\.)indeed\.com$/.test(url.hostname),
    parse(doc, url) {
      if (url.pathname.startsWith("/cmp/")) return parseCompanyPage(doc, url).filter(Boolean);
      const cards = parseCards(doc, url);
      return [...cards, ...parseDetail(doc, url, cards)].filter(Boolean);
    },
  });
})(globalThis);
