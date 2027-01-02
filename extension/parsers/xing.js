// The job list was checked on a real page, and job pages on a real page as seen
// without logging in. Company pages are not read.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const { squash, line, firstLine } = JS.dom;
  const { isSalary, isWorkplace } = JS.fields;
  const { makeRecord, nameId } = JS.records;

  const source = "xing";
  const PARTNER = "ad:"; // starts the id of a job that is not hosted on Xing

  // /jobs/bremen-informatiker-devops-156341238 -> 156341238
  const jobId = (url) => (isXing(url) && /^\/jobs\/(?:[^/]*-)?(\d{5,})\/?$/.exec(url.pathname)?.[1]) || "";
  const isXing = (url) => /(^|\.)xing\.com$/.test(url.hostname);
  const jobUrl = (url) => url.origin + url.pathname;

  function parseAddress(href, base) {
    try { return new URL(href, base); } catch { return null; }
  }

  // "Berlin + 2 more" -> "Berlin". The counter is there even when it says 0.
  function cityOf(el) {
    return squash([...(el?.childNodes || [])].filter((n) => n.nodeName !== "B").map((n) => n.textContent).join(""));
  }

  function parseCard(card, pageUrl) {
    const link = parseAddress(card.querySelector("a[href]")?.getAttribute("href"), pageUrl);
    const heading = card.querySelector('[data-testid="job-teaser-list-title"]');
    if (!link || !heading) return null;
    const title = line(heading);
    const companyName = line(heading.nextElementSibling);
    const location = cityOf(heading.nextElementSibling?.nextElementSibling?.querySelector("p"));

    // Most ads lead to another site through a long tracking link and show no id
    // at all, so they are identified by what they say.
    const ownId = jobId(link);
    const id = ownId || (companyName && PARTNER + [companyName, title, location.split(",")[0]].map(nameId).join("|"));

    // The badges under the location. "External job ad" sits above the title.
    const badges = [...card.querySelectorAll('[class*="job-teaser-facts"] [data-xds="Marker"]')].map(line);
    const workplace = (s) => isWorkplace(s) || /^full remote$/i.test(s);
    const time = card.querySelector("time[datetime]");
    return makeRecord("job", {
      source, id, url: ownId ? jobUrl(link) : link.href,
      title, companyName, location,
      workplaceType: badges.find(workplace)?.replace(/^full /i, ""),
      salary: badges.find(isSalary),
      employmentType: badges.find((s) => !isSalary(s) && !workplace(s)),
      postedText: line(time),
      postedDate: time?.getAttribute("datetime").slice(0, 10),
    });
  }

  const countryName = (code) => {
    try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code); } catch { return ""; }
  };

  function parseJobPage(doc, url, id) {
    // The embedded data can belong to a job that was open before this one.
    const embedded = JS.jsonld.jobPosting(doc);
    const address = parseAddress(embedded.url, url);
    const ld = address && jobId(address) === id ? embedded : {};

    const title = firstLine(doc, ['[data-testid="job-details-title"] h1']) || ld.title;
    const companyName = firstLine(doc, ['[data-testid="job-details-company-info-name"]']) || ld.companyName;
    const cities = (ld.location || "").split("; ").map((s) => s.split(",")[0]).filter(Boolean);

    const box = doc.querySelector('[data-testid="company-card"]');
    const about = box && line(box.querySelector("h2")) === companyName ? box : null;
    const slug = /^\/pages\/([^/?#]+)/.exec(about?.querySelector('a[href^="/pages/"]')?.getAttribute("href") || "")?.[1];
    const companyUrl = slug && `${url.origin}/pages/${slug}`;
    const facts = [...(about?.querySelectorAll('p[data-xds="BodyCopy"]') || [])].map(line);

    return [
      makeRecord("job", {
        source, id, url: jobUrl(url), title, companyName, companyId: slug, companyUrl,
        location: [...cities, cities.length && countryName(ld.country)].filter(Boolean).join(", "),
        salary: ld.salary,
        // FULL_TIME -> Full-time, as in the job list
        employmentType: (ld.employmentType || "").toLowerCase().replace(/_/g, "-").replace(/^./, (c) => c.toUpperCase()),
        postedDate: (ld.postedAt || "").slice(0, 10),
        description: ld.description,
        detail: ld.description ? "full" : "card",
      }),
      about && makeRecord("company", {
        source, id: slug, url: companyUrl, name: companyName,
        industry: facts.find((s) => !/\d/.test(s)),
        size: facts.find((s) => /\d/.test(s)),
        headquarters: firstLine(about, ['[data-testid="company-card-location"]']),
      }),
    ];
  }

  (JS.parsers ||= []).push({
    source,
    matches: isXing,
    parse(doc, url) {
      const id = jobId(url);
      const found = id ? parseJobPage(doc, url, id)
        : [...doc.querySelectorAll('article[data-testid="job-search-result"]')].map((card) => parseCard(card, url));
      return found.filter(Boolean);
    },
  });
})(globalThis);
