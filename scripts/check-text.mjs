// Fails when a word is glued to an inline element in the built pages, for
// example "add<code>web</code>": the space was lost between the two.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dist = new URL("../dist/", import.meta.url).pathname;
const glued = /[A-Za-z0-9,.:]<(code|a |strong|em)[^>]*>[^<]{0,20}|<\/(code|a|strong|em)>[A-Za-z0-9]{1,12}/g;
const problems = [];
for (const file of readdirSync(dist, { recursive: true })) {
  if (!String(file).endsWith(".html")) continue;
  const html = readFileSync(join(dist, String(file)), "utf8").replace(/<pre[\s\S]*?<\/pre>/g, "");
  for (const match of html.matchAll(glued)) problems.push(`${file}: ${match[0]}`);
}
if (problems.length) {
  console.error(`check-text: ${problems.length} word(s) glued to an inline element:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("check-text: ok");
