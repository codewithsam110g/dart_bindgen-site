// A small Dart highlighter for the output viewer. The examples elsewhere on the
// site are highlighted by Shiki when the site is built; shipping Shiki to the
// browser for one viewer would cost far more than this. The classes take the
// same colours as that theme (see generator.css).

const KEYWORDS = new Set(
  (
    "abstract as async await base class const covariant dynamic enum export extends extension external factory false final " +
    "get hide implements import in interface is late library mixin new null on operator part required sealed set show static " +
    "super this true typedef var void with"
  ).split(" "),
);

const TOKEN = new RegExp(
  [
    "(\\/\\/[^\\n]*)", // 1 comment
    "(\"(?:[^\"\\\\\\n]|\\\\.)*\"|'(?:[^'\\\\\\n]|\\\\.)*')", // 2 string
    "(@[A-Za-z_][\\w.]*)", // 3 annotation
    "(\\b[A-Za-z_$][\\w$]*\\b)", // 4 word
    "(\\b\\d[\\d.]*\\b)", // 5 number
  ].join("|"),
  "g",
);

function escape(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Beyond this many lines the viewer shows plain text, so a huge file never freezes the page. */
export const HIGHLIGHT_LINE_LIMIT = 4000;

/** Dart source as HTML with token classes; plain escaped text for a very long file. */
export function highlightDart(code: string): string {
  if (code.split("\n").length > HIGHLIGHT_LINE_LIMIT) return escape(code);
  let html = "";
  let last = 0;
  for (const match of code.matchAll(TOKEN)) {
    const at = match.index ?? 0;
    html += escape(code.slice(last, at));
    last = at + match[0].length;
    const text = escape(match[0]);
    if (match[1] !== undefined) html += `<span class="tk-c">${text}</span>`;
    else if (match[2] !== undefined) html += `<span class="tk-s">${text}</span>`;
    else if (match[3] !== undefined) html += `<span class="tk-k">${text}</span>`;
    else if (match[4] !== undefined) {
      if (KEYWORDS.has(match[4])) html += `<span class="tk-k">${text}</span>`;
      else if (/^[A-Z]/.test(match[4])) html += `<span class="tk-t">${text}</span>`;
      else html += text;
    } else html += `<span class="tk-n">${text}</span>`;
  }
  return html + escape(code.slice(last));
}
