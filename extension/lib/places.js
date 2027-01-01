// Works out a job's country. Sites often show only the city.
(function (root) {
  const JS = (root.JobScraper ||= {});

  // "Münsingen" and "Munsingen" are the same key.
  const placeKey = (s) => (s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/ß/g, "ss").replace(/\s+/g, " ").trim();

  const english = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  const countryName = (code) => english.of(code) || "";

  const ALIASES = {
    usa: "US", "united states of america": "US", uk: "GB", england: "GB", scotland: "GB", wales: "GB", "northern ireland": "GB",
    turkey: "TR", "czech republic": "CZ", "the netherlands": "NL", holland: "NL", "hong kong": "HK", macau: "MO",
  };
  const NOT_COUNTRIES = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ"]);

  // Country names in the languages these sites are likely to be read in.
  const codeByName = new Map(Object.entries(ALIASES));
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  for (const lang of ["en", "de", "fr", "nl", "es", "it"]) {
    const names = new Intl.DisplayNames([lang], { type: "region", fallback: "none" });
    for (const a of letters) for (const b of letters) {
      const name = !NOT_COUNTRIES.has(a + b) && placeKey(names.of(a + b));
      if (name && !codeByName.has(name)) codeByName.set(name, a + b);
    }
  }

  const US = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
  const CANADA = new Set("AB BC MB NB NL NS NT NU ON PE QC SK YT".split(" "));

  // "Hamburg, Germany" -> DE
  function stated(parts) {
    const last = placeKey(parts.at(-1));
    // "Atlanta, Georgia" is the US state, so leave that to the city name.
    if (last === "georgia" && parts.length > 1) return "";
    return codeByName.get(last) || "";
  }

  // be.indeed.com -> BE
  function siteCountry(url) {
    const sub = /^https?:\/\/(?:[^/]+\.)?([a-z-]+)\.indeed\.com\//i.exec(url || "")?.[1]?.toLowerCase();
    if (!sub) return "";
    if (sub === "www") return "US";
    const code = sub.split("-")[0];
    return code === "uk" ? "GB" : /^[a-z]{2}$/.test(code) && countryName(code.toUpperCase()) ? code.toUpperCase() : "";
  }

  const cityOnly = (s) => placeKey(s)
    .replace(/\s*\(.*\)$/, "")
    .replace(/ (metropolitan (area|region)|area|und umgebung|et peripherie)$/, "")
    .replace(/^greater /, "");

  // `cities` maps a place key to a country code. countryFrom says how sure this
  // is: "page" (the site said so), "site" (Indeed's country site) or "city".
  function locate({ location, url }, cities) {
    const parts = (location || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return null;
    const answer = (code, countryFrom) => code ? { country: countryName(code), countryFrom } : null;
    const last = parts.length > 1 ? parts.at(-1) : "";
    return answer(stated(parts), "page")
      || answer(siteCountry(url), "site")
      || answer(US.has(last) ? "US" : CANADA.has(last) ? "CA" : "", "page")
      || answer(cities.get(cityOnly(parts[0])), "city");
  }

  // The city list is stored as { "DE": "kassel|bonn|…" } to keep it small.
  const readCities = (data) => new Map(Object.entries(data.cities).flatMap(([code, names]) => names.split("|").map((n) => [n, code])));

  // "Kassel" -> "Kassel, Germany", unless the page already named the country.
  const placeOf = (job) => !job.country || job.countryFrom === "page" ? job.location || "" : `${job.location}, ${job.country}`;

  JS.places = { placeKey, locate, readCities, placeOf };
})(globalThis);
