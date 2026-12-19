// Runs the published dart_bindgen CLI (the pinned devDependency) on every file in
// examples/, in both targets, and writes highlighted input and output to
// src/data/examples.json. The page shows exactly what this run produced and the
// exact command that produced it; nothing is edited by hand.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createHighlighter } from "shiki";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
const cliPackage = require.resolve("dart_bindgen/package.json");
const cliVersion = JSON.parse(readFileSync(cliPackage, "utf8")).version;
const cli = join(cliPackage, "..", "dist", "cli.js");

// The Generator page names the build from src/data/generator-source.json, which
// scripts/use-local-generator.mjs writes when it installs one. Refuse to run when
// the file and the installed package disagree, so the page never names a build it
// does not run.
const sourcePath = join(root, "src", "data", "generator-source.json");
let generatorSource;
try {
  generatorSource = JSON.parse(readFileSync(sourcePath, "utf8"));
} catch {
  throw new Error("src/data/generator-source.json is missing. Run: node scripts/use-local-generator.mjs");
}
if (generatorSource.version !== cliVersion) {
  throw new Error(
    `src/data/generator-source.json says dart_bindgen ${generatorSource.version} but ${cliVersion} is installed. ` +
      "Run: node scripts/use-local-generator.mjs (or add --published)",
  );
}

const examples = [
  { id: "h3", label: "h3-js", file: "h3.d.ts", source: "h3-js", args: [] },
  { id: "leaflet", label: "Leaflet", file: "leaflet.d.ts", source: "@types/leaflet", args: [] },
  { id: "three", label: "three.js", file: "Vector3.d.ts", source: "three.js", args: ["--js-root", "THREE"] },
];
// One small declaration file per kind of TypeScript declaration, for
// /docs/typescript-to-dart. Each is run through the CLI in both targets like
// the examples above, and stored under result.constructs.
const constructs = [
  { id: "class", label: "Class", file: "class.d.ts" },
  { id: "interface", label: "Interface", file: "interface.d.ts" },
  { id: "functions", label: "Functions", file: "functions.d.ts" },
  { id: "unions", label: "Union types", file: "unions.d.ts" },
  { id: "enums", label: "Enums", file: "enums.d.ts" },
  { id: "namespace", label: "Namespaces", file: "namespace.d.ts" },
  { id: "generics", label: "Generic classes", file: "generics.d.ts" },
  { id: "promises-dates", label: "Promise and Date", file: "promises-dates.d.ts" },
  { id: "readonly", label: "Readonly properties", file: "readonly.d.ts" },
  { id: "callbacks", label: "Callbacks", file: "callbacks.d.ts" },
];
const targets = [
  { id: "js_interop", flag: "js_interop" },
  { id: "package_js", flag: "package:js" },
];

const theme = {
  name: "bindgen",
  type: "dark",
  colors: { "editor.foreground": "#E9F1F7", "editor.background": "#00000000" },
  tokenColors: [
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: "#9DB4C6" } },
    { scope: ["keyword", "storage", "storage.type", "storage.modifier", "keyword.declaration"], settings: { foreground: "#FFCF80" } },
    { scope: ["entity.name.type", "entity.name.class", "support.class", "support.type", "entity.other.inherited-class"], settings: { foreground: "#9EE6D9" } },
    { scope: ["entity.name.function", "support.function", "meta.function-call"], settings: { foreground: "#A9D4FF" } },
    { scope: ["string", "string.quoted"], settings: { foreground: "#C9F2A6" } },
    { scope: ["constant.numeric", "constant.language"], settings: { foreground: "#FFB4A2" } },
    { scope: ["storage.type.annotation", "meta.annotation", "punctuation.definition.annotation"], settings: { foreground: "#FFCF80" } },
    { scope: ["punctuation", "keyword.operator"], settings: { foreground: "#C7D5E0" } },
  ],
};

const highlighter = await createHighlighter({ themes: [theme], langs: ["typescript", "dart"] });
const highlight = (code, lang) => highlighter.codeToHtml(code, { lang, theme: "bindgen" });

const work = join(root, ".cache", "examples");
rmSync(work, { recursive: true, force: true });

// Runs the CLI once on one input file in one target and returns the command
// shown on the page plus every .dart file it wrote, highlighted.
function runCli(srcPath, relFile, dir, args) {
  mkdirSync(dir, { recursive: true });
  cpSync(srcPath, join(dir, relFile));
  execFileSync(process.execPath, [cli, ...args], { cwd: dir, stdio: "pipe" });
  const files = readdirSync(join(dir, "out"), { recursive: true })
    .filter((name) => String(name).endsWith(".dart"))
    .map(String)
    .sort();
  return {
    command: ["dart_bindgen", ...args].join(" "),
    files: files.map((name) => {
      const code = readFileSync(join(dir, "out", name), "utf8");
      return { name, lines: code.split("\n").length, raw: code, html: highlight(code, "dart") };
    }),
  };
}

const result = { cliVersion, examples: [], constructs: [] };
for (const example of examples) {
  const input = readFileSync(join(root, "examples", example.file), "utf8");
  const entry = {
    id: example.id,
    label: example.label,
    source: example.source,
    inputFile: example.file,
    inputHtml: highlight(input, "typescript"),
    outputs: {},
  };
  entry.inputRaw = input;
  for (const target of targets) {
    entry.outputs[target.id] = runCli(
      join(root, "examples", example.file),
      example.file,
      join(work, example.id, target.id),
      ["-d", example.file, "-o", "out", "--target", target.flag, ...example.args],
    );
  }
  result.examples.push(entry);
}

for (const construct of constructs) {
  const input = readFileSync(join(root, "examples", "constructs", construct.file), "utf8");
  const entry = {
    id: construct.id,
    label: construct.label,
    inputFile: `constructs/${construct.file}`,
    inputHtml: highlight(input, "typescript"),
    outputs: {},
  };
  for (const target of targets) {
    entry.outputs[target.id] = runCli(
      join(root, "examples", "constructs", construct.file),
      construct.file,
      join(work, "constructs", construct.id, target.id),
      ["-d", construct.file, "-o", "out", "--target", target.flag],
    );
  }
  result.constructs.push(entry);
}

// Excerpts cut from the real input and output above, never typed by hand.
// `pick` takes the line matching `marker` plus the comment lines directly above it.
function pick(text, marker, commentPrefix) {
  const lines = text.split("\n");
  const at = lines.findIndex((line) => line.includes(marker));
  if (at < 0) throw new Error(`excerpt marker not found: ${marker}`);
  let start = at;
  while (start > 0 && commentPrefix.some((p) => lines[start - 1].trimStart().startsWith(p))) start--;
  return lines.slice(start, at + 1).join("\n");
}
function excerpt(exampleId, tsMarker, dartMarker) {
  const example = result.examples.find((e) => e.id === exampleId);
  const dart = example.outputs.js_interop.files[0];
  const ts = pick(example.inputRaw, tsMarker, ["/**", "*"]);
  const out = pick(dart.raw, dartMarker, ["///", "@JS"]);
  return {
    tsFile: example.inputFile,
    dartFile: dart.name,
    command: example.outputs.js_interop.command,
    tsHtml: highlight(ts, "typescript"),
    dartHtml: highlight(out, "dart"),
  };
}
result.specimen = excerpt("h3", "export function latLngToCell", "external H3Index latLngToCell");
result.degrade = excerpt("h3", "export type H3IndexInput", "typedef H3IndexInput");
for (const example of result.examples) {
  delete example.inputRaw;
  for (const output of Object.values(example.outputs)) for (const file of output.files) delete file.raw;
}
for (const construct of result.constructs) {
  for (const output of Object.values(construct.outputs)) for (const file of output.files) delete file.raw;
}

// A recorded run of a real Dart program that uses generated bindings
// (examples/showcase/README.md says where it comes from).
result.showcase = {
  codeHtml: highlight(readFileSync(join(root, "examples", "showcase", "main.dart"), "utf8").trimEnd(), "dart"),
  output: readFileSync(join(root, "examples", "showcase", "output.txt"), "utf8").trimEnd(),
};

mkdirSync(join(root, "src", "data"), { recursive: true });
writeFileSync(join(root, "src", "data", "examples.json"), JSON.stringify(result));
console.log(
  `examples: ${result.examples.length} and constructs: ${result.constructs.length} generated with dart_bindgen ${cliVersion}`,
);
