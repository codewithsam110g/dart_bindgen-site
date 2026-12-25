// The deploy guard (D-46). Run it on the built site before anything is uploaded:
//
//   node scripts/check-deployable.mjs [--root <site folder>]
//
// It fails, and lists why, unless every part of dist/ that depends on an unpublished
// build is absent: the site was built with a dart_bindgen version published on npm,
// every demo in demos/ is in dist/ with a manifest, its bindings did not come from a
// local build, and the bytes in dist/ are the bytes the manifest describes. A demo
// built with `pnpm demos:build` against a local generator is refused here, so it
// cannot be uploaded by mistake.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { deployProblems, listDemoIds, readDemo, sha384, walkFiles } from "./lib/demos.mjs";

const { values } = parseArgs({ options: { root: { type: "string" } } });
const root = resolve(values.root ?? join(import.meta.dirname, ".."));
const problems = [];

const sourcePath = join(root, "src", "data", "generator-source.json");
if (!existsSync(sourcePath)) {
  console.error("check-deployable: src/data/generator-source.json is missing.");
  process.exit(1);
}
const generatorSource = JSON.parse(readFileSync(sourcePath, "utf8"));
if (generatorSource.kind !== "published") {
  problems.push(
    `the site is built with a local dart_bindgen (${generatorSource.version}, commit ${generatorSource.commit?.slice(0, 7)}); ` +
      "a deployment needs a published version: run node scripts/use-local-generator.mjs --published (D-46)",
  );
}

const ids = listDemoIds(root);
if (!existsSync(join(root, "dist"))) problems.push("dist/ does not exist; build the site first");
for (const id of ids) {
  const where = `demo "${id}"`;
  const manifestPath = join(root, "dist", "demos", id, "manifest.json");
  if (!existsSync(manifestPath)) {
    problems.push(`${where}: dist/demos/${id}/manifest.json is missing; run pnpm demos:build before pnpm build`);
    continue;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const reason of deployProblems(manifest, generatorSource)) problems.push(`${where}: ${reason}`);

  // The files in dist/ must be exactly the files the build listed: none missing, none changed, none added.
  const folder = join(root, "dist", "demos", id);
  const listed = new Map(manifest.files.map((file) => [file.path, file]));
  for (const file of manifest.files) {
    const path = join(folder, file.path);
    if (!existsSync(path)) {
      problems.push(`${where}: ${file.path} is listed in the manifest but missing from dist/`);
    } else if (statSync(path).size !== file.bytes || sha384(readFileSync(path)) !== file.sha384) {
      problems.push(`${where}: ${file.path} in dist/ is not the file the manifest describes`);
    }
  }
  // manifest.json describes the rest, and index.html is the demo's page, which Astro writes into the same folder.
  for (const path of walkFiles(folder).map((file) => relative(folder, file))) {
    if (path !== "manifest.json" && path !== "index.html" && !listed.has(path)) problems.push(`${where}: ${path} is in dist/ but the build did not write it`);
  }
  const budget = readDemo(root, id).budget;
  if (manifest.budget?.worstPathBrotli > budget.kb * 1024) {
    problems.push(`${where}: ${(manifest.budget.worstPathBrotli / 1024).toFixed(1)} KB compressed is over its ${budget.kb} KB budget`);
  }
  if (budget.assetsKb && manifest.budget?.assetsBrotli > budget.assetsKb * 1024) {
    problems.push(`${where}: its data is ${(manifest.budget.assetsBrotli / 1024).toFixed(1)} KB compressed, over its ${budget.assetsKb} KB budget`);
  }
}

if (problems.length > 0) {
  console.error(`check-deployable: this build must not be deployed (${problems.length} problem${problems.length === 1 ? "" : "s"}):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`check-deployable: ok (${ids.length} demo${ids.length === 1 ? "" : "s"}, dart_bindgen ${generatorSource.version} published)`);
