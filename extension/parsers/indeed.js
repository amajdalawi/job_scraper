// The job list was checked on a real page. TODO: the open job and company
// pages were written without one; see README.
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

  // Indeed mixes in invisible copies of cards with ids that aren't the real
  // job's. Nobody browsing sees them, so they aren't jobs to save.
  const isShown = (link) => !link.closest('[aria-hidden="true"]');

  function parseCards(doc, url) {
    return [...doc.querySelectorAll("a[data-jk]")].filter(isShown).map((link) => {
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
    // The first job opens by itself, without its id in the address; the list
    // marks it as pressed.
    const selected = doc.querySelector('a[data-jk][aria-pressed="true"]')?.getAttribute("data-jk");
    const id = standalone ? url.searchParams.get("jk") : selected || url.searchParams.get("vjk");
    if (!id) return [];

    const ld = standalone ? JS.jsonld.jobPosting(doc) : {};
    const companyLink = doc.querySelector('[data-testid="inlineHeader-companyName"] a[href*="/cmp/"]');
    const company = companyFrom(companyLink?.getAttribute("href"), url);
    const companyName = line(companyLink) || firstLine(doc, ['[data-testid="inlineHeader-companyName"]']) || ld.companyName;

    // In search, the selection can change before the pane does. Only trust the
    // pane if its title and company match the selected card.
    if (!standalone) {
      const card = cards.find((c) => c?.id === id);
      if (!card || card.title !== title || (companyName && card.companyName !== companyName)) return [];
    }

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
