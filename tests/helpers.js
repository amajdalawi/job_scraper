// Extension files are plain scripts that attach to globalThis.JobScraper.
const { JSDOM } = require("jsdom");
globalThis.DOMParser = new JSDOM("").window.DOMParser;
for (const f of ["lib/records", "lib/dom", "lib/fields", "lib/jsonld", "lib/csv", "parsers/linkedin", "parsers/indeed"]) {
  try { require(`../extension/${f}.js`); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
}
exports.JS = globalThis.JobScraper;
exports.page = (html) => new JSDOM(html).window.document;
