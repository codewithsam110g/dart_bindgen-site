// Chooses which dart_bindgen build the site runs, and records which one it is.
//
//   node scripts/use-local-generator.mjs
//       Builds and packs the generator repository (default ../dartify, or the
//       folder in DART_BINDGEN_REPO), puts the tarball at .local/dart_bindgen.tgz,
//       installs it as the site's dependency and writes src/data/generator-source.json
//       with the commit and branch it came from. For development only (D-46).
//
//   node scripts/use-local-generator.mjs --published [version]
//       Installs a dart_bindgen version published on npm (the latest when no
//       version is given), pinned exactly, and records the version. A public
//       deployment of the site uses only this form (D-46).
//
// The Generator page prints what generator-source.json says, and
// scripts/generate-examples.mjs refuses to run when the file and the installed
// package disagree, so the page cannot name a build it does not run.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const sourceFile = join(root, "src", "data", "generator-source.json");
const localDir = join(root, ".local");
const tarball = join(localDir, "dart_bindgen.tgz");

const args = process.argv.slice(2);
const published = args.includes("--published");
const requested = args.find((arg) => !arg.startsWith("--"));
const unknown = args.filter((arg) => arg.startsWith("--") && arg !== "--published");
if (unknown.length > 0 || (!published && requested)) {
  console.error("Usage: node scripts/use-local-generator.mjs [--published [version]]");
  process.exit(2);
}

function run(command, commandArgs, options = {}) {
  return execFileSync(command, commandArgs, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options });
}

function git(repo, ...gitArgs) {
  // Read-only, and without the optional index refresh that git status would otherwise write.
  return run("git", ["-C", repo, ...gitArgs], { env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" } }).trim();
}

function fail(message) {
  console.error(`use-local-generator: ${message}`);
  process.exit(1);
}

function installedVersion() {
  return JSON.parse(readFileSync(join(root, "node_modules", "dart_bindgen", "package.json"), "utf8")).version;
}

function writeSource(source) {
  mkdirSync(join(root, "src", "data"), { recursive: true });
  writeFileSync(sourceFile, `${JSON.stringify(source, null, 2)}\n`);
  console.log(`wrote src/data/generator-source.json: ${JSON.stringify(source)}`);
}

if (published) {
  const spec = requested ?? "latest";
  // A version without the library API (everything before 2.0.0) would build a
  // Generator page that cannot run, so refuse it before changing anything.
  let exportsField = "";
  try {
    exportsField = run("npm", ["view", `dart_bindgen@${spec}`, "exports", "--json"]).trim();
  } catch {
    fail(`dart_bindgen@${spec} was not found on npm.`);
  }
  if (!exportsField.includes('"./node"')) {
    fail(`dart_bindgen@${spec} has no library API (it comes with 2.0.0), so the Generator cannot run on it.`);
  }
  run("pnpm", ["add", "--save-exact", `dart_bindgen@${spec}`], { cwd: root, stdio: "inherit" });
  writeSource({ kind: "published", version: installedVersion() });
  process.exit(0);
}

const repo = resolve(root, process.env.DART_BINDGEN_REPO ?? "../dartify");
if (!existsSync(join(repo, "package.json"))) {
  fail(`${repo} is not a dart_bindgen checkout. Set DART_BINDGEN_REPO to the generator repository.`);
}
if (JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).name !== "dart_bindgen") {
  fail(`${repo} is not the dart_bindgen repository (its package name differs).`);
}
if (!existsSync(join(repo, "node_modules"))) {
  fail(`${repo} has no node_modules. Run "pnpm install" there first.`);
}

const commit = git(repo, "rev-parse", "HEAD");
const branch = git(repo, "rev-parse", "--abbrev-ref", "HEAD");
const dirty = git(repo, "status", "--porcelain").length > 0;

console.log(`building ${repo} at ${branch} ${commit.slice(0, 7)}${dirty ? " (uncommitted changes)" : ""}`);
// The build writes only the repository's git-ignored dist/.
run("pnpm", ["build"], { cwd: repo, stdio: "inherit" });

// Pack straight into the site's .local/: nothing but dist/ is written in the repository.
mkdirSync(localDir, { recursive: true });
const packed = JSON.parse(
  run("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", localDir], { cwd: repo }),
);
rmSync(tarball, { force: true });
renameSync(join(localDir, packed[0].filename), tarball);
console.log(`packed ${packed[0].filename} (${packed[0].files.length} files) to .local/dart_bindgen.tgz`);

// `pnpm add` re-resolves the tarball, so a rebuilt one with the same file name is picked up.
run("pnpm", ["add", "dart_bindgen@file:.local/dart_bindgen.tgz"], { cwd: root, stdio: "inherit" });
writeSource({
  kind: "local",
  version: installedVersion(),
  commit,
  branch,
  dirty,
});
