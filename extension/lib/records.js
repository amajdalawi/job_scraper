// Shape of saved records, and how a new sighting merges into a saved one.
(function (root) {
  const JS = (root.JobScraper ||= {});

  const JOB_FIELDS = [
    "title", "companyName", "companyId", "companyUrl", "location", "salary",
    "employmentType", "postedAt", "description",
  ];
  const COMPANY_FIELDS = [
    "name", "industry", "size", "headquarters", "founded", "website",
    "specialties", "description",
  ];
  const FIELDS = { job: JOB_FIELDS, company: COMPANY_FIELDS };

  // detail: "card" = seen in a list or link; "full" = its own page or pane.
  function makeRecord(type, { source, id, url, detail = "card", ...values }) {
    const nameField = type === "job" ? "title" : "name";
    if (!source || !id || !values[nameField]) return null;
    const record = { type, source, id: String(id), url, detail };
    for (const field of FIELDS[type]) record[field] = values[field] || "";
    return record;
  }

  const keyOf = (r) => `${r.type}:${r.source}:${r.id}`;

  // Never lose data: blanks don't overwrite, and a card only fills gaps in a
  // full record.
  function mergeRecord(old, incoming, now) {
    if (!old) return { ...incoming, firstSeen: now, lastSeen: now };
    const merged = { ...old, lastSeen: now };
    const onlyFillGaps = old.detail === "full" && incoming.detail === "card";
    for (const field of ["url", ...FIELDS[incoming.type]]) {
      if (incoming[field] && !(onlyFillGaps && old[field])) merged[field] = incoming[field];
    }
    if (incoming.detail === "full") merged.detail = "full";
    return merged;
  }

  JS.records = { FIELDS, makeRecord, keyOf, mergeRecord };
})(globalThis);
