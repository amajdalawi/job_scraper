// Shape of saved records, and how a new sighting merges into a saved one.
(function (root) {
  const JS = (root.JobScraper ||= {});

  const FIELDS = {
    job: [
      "title", "companyName", "companyKey", "companyId", "companyUrl", "location", "country", "countryFrom", "workplaceType",
      "employmentType", "salary", "postedText", "postedDate", "description",
    ],
    company: [
      "name", "siteId", "industry", "size", "headquarters", "founded", "website",
      "specialties", "followers", "description",
    ],
  };
  // "6 days ago" gets vaguer over time ("1 week ago"), so the first sighting wins.
  const KEEP_FIRST = new Set(["postedText", "postedDate"]);

  // Job lists show a company's name but not its id on the site, so companies
  // are identified by name. The site's own id, once seen, is kept in siteId.
  const nameId = (name) => (name || "").toLowerCase().replace(/\s+/g, " ").trim();

  // detail: "card" = seen in a list or summary; "full" = its own page or pane.
  function makeRecord(type, { source, id, url, detail = "card", ...values }) {
    if (type === "company") {
      values.siteId = id;
      id = nameId(values.name);
    } else if (values.companyName) {
      values.companyKey = `company:${source}:${nameId(values.companyName)}`;
    }
    const nameField = type === "job" ? "title" : "name";
    if (!source || !id || !values[nameField]) return null;
    const record = { type, source, id: String(id), url: url || "", detail };
    for (const field of FIELDS[type]) record[field] = values[field] || "";
    return record;
  }

  // The company as far as a job tells us about it; null if it has no name.
  const companyOf = (job) => makeRecord("company", { source: job.source, id: job.companyId, url: job.companyUrl, name: job.companyName });

  const keyOf = (r) => `${r.type}:${r.source}:${r.id}`;

  // Never lose data: blanks don't overwrite, and a card only fills gaps in a
  // full record. `rev` goes up only when content changes; a record needs
  // syncing while rev !== syncedRev.
  function mergeRecord(old, incoming, now) {
    if (!old) {
      return { ...incoming, key: keyOf(incoming), firstSeen: now, lastSeen: now, updatedAt: now, rev: 1, syncedRev: 0 };
    }
    const merged = { ...old, lastSeen: now };
    const onlyFillGaps = old.detail === "full" && incoming.detail === "card";
    for (const field of ["url", ...FIELDS[incoming.type]]) {
      const keepOld = old[field] && (onlyFillGaps || KEEP_FIRST.has(field));
      if (incoming[field] && !keepOld) merged[field] = incoming[field];
    }
    if (incoming.detail === "full") merged.detail = "full";

    const changed = ["url", "detail", ...FIELDS[incoming.type]].some((f) => merged[f] !== old[f]);
    if (changed) Object.assign(merged, { updatedAt: now, rev: old.rev + 1 });
    return merged;
  }

  // A record from an exported file, reduced to known text fields. Null if unusable.
  function fromExport(r) {
    const text = (v) => (typeof v === "string" ? v : "");
    const web = (v) => (/^https?:\/\//i.test(text(v)) ? v : "");
    const fields = Object.hasOwn(FIELDS, r?.type) ? FIELDS[r.type] : null;
    const usable = fields && /^(linkedin|indeed|xing)$/.test(r.source) && text(r.id) && text(r.type === "job" ? r.title : r.name);
    const isDate = (v) => !Number.isNaN(Date.parse(text(v)));
    if (!usable || !isDate(r.firstSeen) || !isDate(r.lastSeen)) return null;
    const clean = { type: r.type, source: r.source, id: r.id, url: web(r.url), detail: r.detail === "full" ? "full" : "card" };
    for (const field of fields) clean[field] = field === "companyUrl" ? web(r[field]) : text(r[field]);
    return {
      ...clean, key: keyOf(clean), firstSeen: r.firstSeen, lastSeen: r.lastSeen,
      updatedAt: isDate(r.updatedAt) ? r.updatedAt : r.lastSeen,
      rev: Number.isSafeInteger(r.rev) && r.rev > 0 ? r.rev : 1, syncedRev: 0,
    };
  }

  // Combines a saved record with an imported one. The one seen last counts as
  // the newer sighting. Returns `saved` itself if the import adds nothing.
  function combine(saved, imported) {
    const [older, newer] = saved.lastSeen <= imported.lastSeen ? [saved, imported] : [imported, saved];
    const merged = mergeRecord(older, newer, newer.lastSeen);
    merged.firstSeen = [saved.firstSeen, imported.firstSeen].sort()[0];
    const differs = (fields) => fields.some((f) => merged[f] !== saved[f]);
    const content = differs(["url", "detail", ...FIELDS[saved.type]]);
    if (!content && !differs(["firstSeen", "lastSeen"])) return saved;
    return {
      ...merged, syncedRev: saved.syncedRev,
      updatedAt: content ? new Date().toISOString() : saved.updatedAt,
      rev: content ? Math.max(saved.rev, imported.rev) + 1 : saved.rev,
    };
  }

  const needsSync = (r) => r.rev !== r.syncedRev;

  JS.records = { FIELDS, nameId, makeRecord, companyOf, keyOf, mergeRecord, fromExport, combine, needsSync };
})(globalThis);
