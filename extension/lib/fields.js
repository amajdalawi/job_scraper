// Turns the short labels on job pages into fields.
(function (root) {
  const JS = (root.JobScraper ||= {});

  const WORKPLACE = /^(on-?site|hybrid|remote|vor ort|sur site|hybride|à distance|télétravail)$/i;
  const EMPLOYMENT = /^(full-time|part-time|contract|temporary|internship|volunteer|permanent|vollzeit|teilzeit|praktikum|temps plein|temps partiel|cdi|cdd|stage|alternance)$/i;

  const isWorkplace = (s) => WORKPLACE.test(s);
  const isEmployment = (s) => EMPLOYMENT.test(s);
  const isSalary = (s) => /\d/.test(s) && /[€$£]|\b(EUR|USD|GBP|CHF|CAD|AUD)\b/.test(s) && s.length < 80;
  const isPosted = (s) => /\bago$|^(posted|reposted|il y a|vor) .*\d/i.test(s);

  // LinkedIn: "Kassel (Hybrid)", Indeed: "Hybrid work in Kassel"
  // -> { location: "Kassel", workplaceType: "Hybrid" }
  function splitLocation(s) {
    const indeed = /^(hybrid|remote)(?: work)?(?: in (.+))?$/i.exec(s);
    if (indeed) return { location: indeed[2] || "", workplaceType: indeed[1] };
    const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(s);
    return m && isWorkplace(m[2]) ? { location: m[1], workplaceType: m[2] } : { location: s, workplaceType: "" };
  }

  // "6 days ago" -> "2026-12-23". An estimate, coarser for weeks and months.
  // English only; other languages keep just the original text.
  function estimateDate(text, now = new Date()) {
    const m = /(\d+)\+?\s*(minute|hour|day|week|month)s?\s+ago/i.exec(text || "");
    if (!m) return "";
    const days = { minute: 1 / 1440, hour: 1 / 24, day: 1, week: 7, month: 30 }[m[2].toLowerCase()];
    return new Date(now.getTime() - m[1] * days * 864e5).toISOString().slice(0, 10);
  }

  JS.fields = { isWorkplace, isEmployment, isSalary, isPosted, splitLocation, estimateDate };
})(globalThis);
