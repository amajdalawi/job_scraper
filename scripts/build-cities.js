// Builds extension/data/cities.json from https://download.geonames.org/export/dump/cities500.zip
// Usage: node scripts/build-cities.js path/to/cities500.txt
const fs = require("node:fs");
const path = require("node:path");
require("../extension/lib/places.js");
const { placeKey } = globalThis.JobScraper.places;

// A name used in several countries counts only if the biggest place has at
// least this many times the people of the biggest one in any other country.
const CLEAR_WINNER = 5;
const ALTERNATE_NAMES_FROM = 10000; // people; smaller places keep only their main name

const places = new Map(); // name -> { country: population }
for (const row of fs.readFileSync(process.argv[2], "utf8").split("\n")) {
  const c = row.split("\t");
  if (c.length < 15) continue;
  const [name, ascii, alternates, country, population] = [c[1], c[2], c[3], c[8], Number(c[14])];
  // Alternates include airport codes ("MUC") and names in other scripts.
  const others = population < ALTERNATE_NAMES_FROM ? [] : alternates.split(",").filter((n) => /^[\p{Script=Latin}\p{M}\s'’.()-]{3,}$/u.test(n) && !/^[A-Z]{3,4}$/.test(n));
  for (const key of new Set([name, ascii, ...others].map(placeKey))) {
    if (!key || key.includes("|")) continue;
    if (!places.has(key)) places.set(key, {});
    const byCountry = places.get(key);
    byCountry[country] = Math.max(byCountry[country] || 0, population, 1);
  }
}

const cities = {};
let unclear = 0;
for (const [key, byCountry] of places) {
  const [[country, most], [, next] = [, 0]] = Object.entries(byCountry).sort((a, b) => b[1] - a[1]);
  if (most < next * CLEAR_WINNER) unclear++;
  else (cities[country] ||= []).push(key);
}
const out = path.join(__dirname, "../extension/data/cities.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
const data = { credit: "City names from GeoNames (geonames.org), CC BY 4.0. Filtered and regrouped.", cities: {} };
for (const country of Object.keys(cities).sort()) data.cities[country] = cities[country].sort().join("|");
fs.writeFileSync(out, JSON.stringify(data, null, 1) + "\n");
console.log(`${places.size - unclear} names kept, ${unclear} left out as unclear, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
