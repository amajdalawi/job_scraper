// Extension files are plain scripts that attach to globalThis.JobScraper.
const { JSDOM } = require("jsdom");
globalThis.DOMParser = new JSDOM("").window.DOMParser;
for (const f of ["lib/records", "lib/dom", "lib/fields", "lib/jsonld", "lib/csv", "lib/places", "lib/catalog", "parsers/linkedin", "parsers/indeed", "parsers/xing", "background/store", "background/sync"]) {
  require(`../extension/${f}.js`);
}
exports.JS = globalThis.JobScraper;
exports.page = (html) => new JSDOM(html).window.document;
