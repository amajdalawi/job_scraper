// Small helpers for reading text out of pages.
(function (root) {
  const JS = (root.JobScraper ||= {});

  const squash = (s) => (s || "").replace(/\s+/g, " ").trim();

  // One-line text. LinkedIn renders some labels twice (visible + screen
  // reader); in that case keep only the visible copy.
  function line(el) {
    if (!el) return "";
    if (el.querySelector(".visually-hidden")) {
      const visible = squash(el.querySelector('[aria-hidden="true"]')?.textContent);
      if (visible) return visible;
    }
    return squash(el.textContent);
  }

  // First non-empty match, trying selectors in order of preference.
  function first(scope, selectors) {
    for (const selector of selectors) {
      for (const el of scope.querySelectorAll(selector)) {
        if (line(el)) return el;
      }
    }
    return null;
  }
  const firstLine = (scope, selectors) => line(first(scope, selectors));

  const BLOCKS = new Set(["P", "DIV", "LI", "UL", "OL", "SECTION", "H1", "H2", "H3", "H4", "H5", "H6"]);
  const SKIP = new Set(["SCRIPT", "STYLE", "BUTTON", "NOSCRIPT"]);

  // Multi-line text that keeps paragraphs and bullets.
  function blockText(el) {
    if (!el) return "";
    let out = "";
    (function walk(node) {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) out += child.data.replace(/\s+/g, " ");
        else if (child.nodeType !== 1 || SKIP.has(child.tagName)) continue;
        else if (child.tagName === "BR") out += "\n";
        else {
          const block = BLOCKS.has(child.tagName);
          if (block) out += "\n";
          if (child.tagName === "LI") out += "- ";
          walk(child);
          if (block) out += "\n";
        }
      }
    })(el);
    return out
      .split("\n").map((l) => l.trim()).join("\n")
      .replace(/^- \n+/gm, "- ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function htmlToText(html) {
    // DOMParser documents are inert: no scripts run, no images load.
    return blockText(new DOMParser().parseFromString(html || "", "text/html").body);
  }

  JS.dom = { squash, line, first, firstLine, blockText, htmlToText };
})(globalThis);
