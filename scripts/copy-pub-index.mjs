// Puts the dart pub index into the built site at dist/pub. The index is the
// content of the bindings repository's pub-index branch: one file per package at
// api/packages/<name>. The deploy fails here when it is missing or incomplete.
//
//   node scripts/copy-pub-index.mjs <folder with a checkout of pub-index>
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

function fail(message) {
  console.error(`copy-pub-index: ${message}`);
  process.exit(1);
}

if (!process.argv[2]) fail("give the folder that holds the pub-index branch.");
const source = resolve(process.argv[2]);
const dist = join(root, "dist");
if (!existsSync(dist)) fail("dist/ does not exist; build the site first.");
if (!existsSync(join(source, "api", "packages"))) fail(`${source} has no api/packages/, so there is no package index to serve.`);

// Every package the Bindings page lists must be in the index.
const { released, libraries } = JSON.parse(readFileSync(join(root, "src", "data", "bindings.json"), "utf8"));
if (released !== true) fail("the index exists, but src/data/bindings.json still says the packages are not released; run scripts/generate-bindings-data.mjs --released.");
for (const { name } of libraries) {
  const path = join(source, "api", "packages", name);
  if (!existsSync(path)) fail(`the index has no entry for ${name}, which the Bindings page lists.`);
  const listing = JSON.parse(readFileSync(path, "utf8"));
  if (listing.name !== name || !Array.isArray(listing.versions) || listing.versions.length === 0) fail(`the index entry of ${name} lists no version of it.`);
}

const target = join(dist, "pub");
rmSync(target, { recursive: true, force: true });
cpSync(join(source, "api"), join(target, "api"), { recursive: true });
console.log(`copy-pub-index: ${libraries.length} packages checked, index copied to dist/pub`);
