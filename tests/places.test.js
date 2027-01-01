const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JS, page } = require("./helpers");
const { locate, readCities, placeOf } = JS.places;

const cities = readCities(require("../extension/data/cities.json"));
const LINKEDIN = "https://www.linkedin.com/jobs/view/1/";
const find = (location, url = LINKEDIN) => {
  const r = locate({ location, url }, cities);
  return r ? `${r.country} (${r.countryFrom})` : "";
};

test("uses the country the page states, in several languages", () => {
  assert.equal(find("Hamburg, Germany"), "Germany (page)");
  assert.equal(find("Saerbeck, Nordrhein-Westfalen, Deutschland"), "Germany (page)");
  assert.equal(find("Lyon, Auvergne-Rhône-Alpes, France"), "France (page)");
  assert.equal(find("Austin, TX"), "United States (page)");
  assert.equal(find("Belgium"), "Belgium (page)");
});

test("uses Indeed's country site, unless the page says otherwise", () => {
  assert.equal(find("Flemish Region", "https://be.indeed.com/viewjob?jk=1"), "Belgium (site)");
  assert.equal(find("Leeds", "https://uk.indeed.com/viewjob?jk=1"), "United Kingdom (site)");
  assert.equal(find("Austin, TX 78701", "https://www.indeed.com/viewjob?jk=1"), "United States (site)");
  assert.equal(find("Luxembourg", "https://be.indeed.com/viewjob?jk=1"), "Luxembourg (page)");
});

test("otherwise looks the city up", () => {
  const expected = {
    Kassel: "Germany", Munich: "Germany", München: "Germany", Coblenz: "Germany", "Frankfurt am Main": "Germany",
    Brussels: "Belgium", Bruxelles: "Belgium", Ghent: "Belgium", Vienna: "Austria", Zürich: "Switzerland", Paris: "France",
    "Greater Munich Metropolitan Area": "Germany", "Atlanta, Georgia": "United States",
  };
  for (const [city, country] of Object.entries(expected)) assert.equal(find(city), `${country} (city)`, city);
});

test("leaves it blank when the city could be in several countries, or is unknown", () => {
  for (const place of ["Münsingen", "Cambridge", "European Union", "Nowhereville XYZ", ""]) assert.equal(find(place), "", place);
});

test("shows the country next to the city only when it is missing", () => {
  assert.equal(placeOf({ location: "Kassel", country: "Germany", countryFrom: "city" }), "Kassel, Germany");
  assert.equal(placeOf({ location: "Hamburg, Germany", country: "Germany", countryFrom: "page" }), "Hamburg, Germany");
  assert.equal(placeOf({ location: "Münsingen" }), "Münsingen");
});

const saved = path.join(__dirname, "private", "linkedin-search.html");
test("finds the country of most jobs on a saved real page", { skip: !fs.existsSync(saved) }, () => {
  const url = new URL("https://www.linkedin.com/jobs/search-results/");
  const jobs = JS.parsers.find((p) => p.matches(url)).parse(page(fs.readFileSync(saved, "utf8")), url).filter((r) => r.type === "job" && r.detail === "card");
  const blank = jobs.filter((j) => !locate(j, cities)).map((j) => j.location);
  assert.deepEqual(blank.sort(), ["Heidelberg", "Münsingen"]);
});
