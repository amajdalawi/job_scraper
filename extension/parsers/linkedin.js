// LinkedIn's class names are scrambled and change between releases. Only rely
// on componentkey / data-* attributes, link targets and text here.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const { line, blockText, squash } = JS.dom;
  const { isWorkplace, isEmployment, isSalary, isPosted, splitLocation, estimateDate } = JS.fields;
  const { makeRecord } = JS.records;

  const source = "linkedin";
  const CARD = "job-card-component-ref-";
  const ABOUT_COMPANY = "JobDetails_AboutTheCompany_";
  const jobUrl = (id) => `https://www.linkedin.com/jobs/view/${id}/`;
  const companyUrl = (slug) => `https://www.linkedin.com/company/${slug}/`;
  const jobIdIn = (s) => /\/jobs\/view\/(?:[^/?#]*-)?(\d+)/.exec(s || "")?.[1] || "";
  const companyIdIn = (s) => /\/company\/([^/?#]+)/.exec(s || "")?.[1] || "";
  const linesOf = (el) => [...el.querySelectorAll("p")].map(line).filter((t) => t && !/^[·•]$/.test(t));

  function posted(text) {
    const postedText = (text || "").replace(/^posted\s+/i, "");
    return { postedText, postedDate: estimateDate(postedText) };
  }

  // Search result card: <p>title <p>company <p>location, then optional extras.
  function parseCard(el) {
    const id = el.getAttribute("componentkey").slice(CARD.length);
    const [title, companyName, place = "", ...extras] = linesOf(el);
    if (!/^\d+$/.test(id) || !companyName) return null;
    return makeRecord("job", {
      source, id, url: jobUrl(id), title, companyName,
      ...splitLocation(place),
      salary: extras.find(isSalary),
      ...posted(extras.find(isPosted)),
    });
  }

  // "About the company" box inside a job: name, followers, industry • size • ...
  function parseCompanyBox(box, id, name) {
    if (!box || !id) return null;
    const about = box.querySelector('[data-testid="expandable-text-box"]');
    const lines = [...box.querySelectorAll("p")].filter((p) => !p.contains(about)).map(line).filter(Boolean);
    const bullet = lines.indexOf("•");
    const size = lines.find((t) => /^\d.*(employees|employés|beschäftigte|mitarbeiter)/i.test(t));
    const beforeBullet = bullet > 0 ? lines[bullet - 1] : "";
    return makeRecord("company", {
      source, id, url: companyUrl(id), name, size,
      industry: beforeBullet !== size ? beforeBullet : "",
      followers: lines.find((t) => /^\d.*(followers|abonnés|follower)/i.test(t)),
      description: blockText(about),
    });
  }

  // The open job: right-hand pane of a search, or a job's own page.
  function parseDetail(doc, url) {
    const pane = doc.querySelector('[data-sdui-screen*="JobDetails"]');
    if (!pane) return [];
    const titleLink = [...pane.querySelectorAll('a[href*="/jobs/view/"]')].find((a) => line(a));
    // The pane's own title link says which job it shows. The address bar can
    // already point at the next job while the old one is still displayed.
    const id = jobIdIn(titleLink?.getAttribute("href")) || jobIdIn(url.pathname);
    const title = line(titleLink) || squash(doc.title.split(" | ")[0]);
    if (!id) return [];

    // Sections carry the job id too. A different id means the pane is halfway
    // through switching jobs; skip it so descriptions never get mixed up.
    const slots = [...pane.querySelectorAll('[componentkey^="JobDetails"]')]
      .map((el) => /_(\d{6,})$/.exec(el.getAttribute("componentkey"))?.[1]).filter(Boolean);
    if (slots.some((slotId) => slotId !== id)) return [];

    const companyLink = [...pane.querySelectorAll('a[href*="/company/"]')].find((a) => line(a));
    const companyId = companyIdIn(companyLink?.getAttribute("href"));
    const companyName = line(companyLink);

    const paragraphs = [...pane.querySelectorAll("p")];
    const afterTitle = titleLink ? paragraphs.slice(paragraphs.findIndex((p) => p.contains(titleLink)) + 1) : paragraphs;
    const meta = afterTitle.map(line).find((t) => t.includes(" · ")) || "";
    const [place = "", ...rest] = meta.split("·").map(squash);

    const chips = [...pane.querySelectorAll("a, button")].map(line);
    const description = [...pane.querySelectorAll('[data-testid="expandable-text-box"]')]
      .find((el) => !el.closest('[componentkey^="JobDetails_"]'));
    const where = splitLocation(place);

    return [
      makeRecord("job", {
        source, id, url: jobUrl(id), title, companyName, companyId,
        companyUrl: companyId && companyUrl(companyId),
        location: where.location,
        workplaceType: where.workplaceType || chips.find(isWorkplace),
        employmentType: chips.find(isEmployment),
        salary: chips.find(isSalary),
        ...posted(rest.find(isPosted)),
        description: blockText(description),
        detail: description ? "full" : "card",
      }),
      companyId && (
        parseCompanyBox(pane.querySelector(`[componentkey="${ABOUT_COMPANY}${id}"]`), companyId, companyName) ||
        makeRecord("company", { source, id: companyId, url: companyUrl(companyId), name: companyName })
      ),
    ];
  }

  // Company "About" page, a <dl> of labels and values.
  // TODO: written without a real page to check against; see README.
  const COMPANY_LABELS = {
    website: /^(website|site web|webseite)$/i,
    industry: /^(industry|secteur|branche)$/i,
    size: /^(company size|taille de l.entreprise|unternehmensgröße|größe)$/i,
    headquarters: /^(headquarters|siège social|hauptsitz)$/i,
    founded: /^(founded|fondée en|gegründet)$/i,
    specialties: /^(specialties|spécialisations|spezialgebiete)$/i,
  };
  function parseCompanyPage(doc, url) {
    const id = companyIdIn(url.pathname);
    const name = line(doc.querySelector("main h1, h1"));
    if (!id || !name) return [];
    const values = {};
    for (const dt of doc.querySelectorAll("dl dt")) {
      const field = Object.keys(COMPANY_LABELS).find((f) => COMPANY_LABELS[f].test(line(dt)));
      if (field && dt.nextElementSibling?.tagName === "DD") values[field] = line(dt.nextElementSibling);
    }
    const detail = Object.keys(values).length ? "full" : "card";
    return [makeRecord("company", { source, id, url: companyUrl(id), name, detail, ...values })];
  }

  (JS.parsers ||= []).push({
    source,
    matches: (url) => /(^|\.)linkedin\.com$/.test(url.hostname) && /^\/(jobs|company)\//.test(url.pathname),
    parse(doc, url) {
      if (url.pathname.startsWith("/company/")) return parseCompanyPage(doc, url).filter(Boolean);
      const cards = [...doc.querySelectorAll(`[componentkey^="${CARD}"]`)].map(parseCard);
      return [...cards, ...parseDetail(doc, url)].filter(Boolean);
    },
  });
})(globalThis);
