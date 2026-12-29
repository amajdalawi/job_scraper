// The job list and the open job beside it were checked on real pages. TODO:
// company pages and standalone job pages were not; see README.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const { line, first, firstLine, blockText } = JS.dom;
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

  // The open job's own id, from its Apply link. Jobs without one return "".
  function paneId(doc) {
    for (const a of doc.querySelectorAll('[data-testid="primary-apply-action"] a[href]')) {
      const m = /(?:[?&]|%3F|%26)jk(?:=|%3D)([0-9a-f]{16})/i.exec(a.getAttribute("href"));
      if (m) return m[1];
    }
    return "";
  }

  function parseDetail(doc, url, cards) {
    const title = cleanTitle(firstLine(doc, [
      '[data-testid="vj-job-title"]', '[data-testid="vj-job-title-compact"]', '[data-testid="jobsearch-JobInfoHeader-title"]',
    ]));
    const standalone = url.pathname.startsWith("/viewjob");
    // Without an id in the pane, use the list's selection. The first job opens
    // by itself without its id in the address, but the list marks it as pressed.
    const selected = () => doc.querySelector('a[data-jk][aria-pressed="true"]')?.getAttribute("data-jk") || url.searchParams.get("vjk");
    const ownId = paneId(doc);
    const id = standalone ? url.searchParams.get("jk") : ownId || selected();
    if (!id) return [];

    const ld = standalone ? JS.jsonld.jobPosting(doc) : {};
    const card = cards.find((c) => c?.id === id);
    const companyLink = first(doc, [
      '[data-testid="company-info-metadata"] a[href*="/cmp/"]', '[data-testid="inlineHeader-companyName"] a[href*="/cmp/"]',
    ]);
    const company = companyFrom(companyLink?.getAttribute("href"), url);
    const shownCompany = line(companyLink) || firstLine(doc, ['[data-testid="inlineHeader-companyName"]']);

    // In search, the pane and the list can change at different moments. Skip
    // the pane if it disagrees with the job's card. A job missing from the list
    // is only trusted if the pane itself has the id.
    if (!standalone) {
      if (!title || (!card && !ownId)) return [];
      if (card && (card.title !== title || (shownCompany && card.companyName !== shownCompany))) return [];
    }

    const companyName = shownCompany || card?.companyName || ld.companyName;
    const labels = [...doc.querySelectorAll('[data-testid="structured-job-summary"] div[dir], #salaryInfoAndJobType span')].map(line);
    const description = blockText(first(doc, [".simple-job-description-html", "#jobDescriptionText"])) || ld.description;
    const where = splitLocation(
      line(companyLink?.closest('[data-testid="company-info-metadata"]') && companyLink.parentElement.nextElementSibling)
      || firstLine(doc, ['[data-testid="inlineHeader-companyLocation"]', '[data-testid="job-location"]']));

    return [
      makeRecord("job", {
        source, id, url: `${url.origin}/viewjob?jk=${id}`,
        title: title || ld.title, companyName, ...company,
        location: card?.location || where.location || ld.location,
        workplaceType: card?.workplaceType || where.workplaceType,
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
