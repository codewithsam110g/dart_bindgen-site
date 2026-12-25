// For the check workflow only. While package.json points at a local build of the
// generator (.local/, git-ignored), a fresh clone cannot install it. This rebuilds
// that build from the commit src/data/generator-source.json records:
//
//   node scripts/ci-local-generator.mjs --commit          prints the commit to check out ("" when published)
//   node scripts/ci-local-generator.mjs <generator dir>   builds it into .local/ and pins the tarball
//
// A tarball packed on another machine can differ in its compressed bytes, so the
// second form rewrites that one integrity line of pnpm-lock.yaml in the runner's
// checkout. Every other dependency stays pinned by the committed lockfile.
//
// This does not weaken generator D-46. The deploy workflow never runs it, so a deployment of
// a local build fails at install, and check-deployable.mjs refuses it as well.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

function fail(message) {
  console.error(`ci-local-generator: ${message}`);
  process.exit(1);
}

const source = JSON.parse(readFileSync(join(root, "src", "data", "generator-source.json"), "utf8"));
const argument = process.argv[2];
if (!argument) fail("give --commit or the folder of a generator checkout.");

if (source.kind === "published") {
  if (argument === "--commit") console.log("");
  else console.log("ci-local-generator: the site uses a published generator, nothing to do.");
  process.exit(0);
}
if (!/^[0-9a-f]{40}$/.test(source.commit ?? "")) fail("generator-source.json has no full commit hash.");
if (source.dirty) fail("the local build had uncommitted changes, so no commit reproduces it. Run pnpm generator:local on a clean checkout.");
if (argument === "--commit") {
  console.log(source.commit);
  process.exit(0);
}

// It rewrites the lockfile, so it must not run by mistake in a working copy.
if (!process.env.CI) fail("this rewrites pnpm-lock.yaml and runs only in CI. Locally, use pnpm generator:local.");

const generator = resolve(argument);
const run = (command, args, options = {}) => execFileSync(command, args, { cwd: generator, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options });
const head = run("git", ["rev-parse", "HEAD"]).trim();
if (head !== source.commit) fail(`${generator} is at ${head}, not at the recorded ${source.commit}.`);

run("pnpm", ["install", "--frozen-lockfile"], { stdio: "inherit" });
run("pnpm", ["build"], { stdio: "inherit" });
const local = join(root, ".local");
mkdirSync(local, { recursive: true });
const [packed] = JSON.parse(run("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", local]));
const tarball = join(local, "dart_bindgen.tgz");
renameSync(join(local, packed.filename), tarball);

const integrity = `sha512-${createHash("sha512").update(readFileSync(tarball)).digest("base64")}`;
const lockfile = join(root, "pnpm-lock.yaml");
const entry = /(resolution: \{integrity: )sha512-[A-Za-z0-9+/=]+(, tarball: file:\.local\/dart_bindgen\.tgz\})/g;
const text = readFileSync(lockfile, "utf8");
if ((text.match(entry) ?? []).length !== 1) fail("pnpm-lock.yaml does not have exactly one entry for .local/dart_bindgen.tgz.");
writeFileSync(lockfile, text.replace(entry, `$1${integrity}$2`));
console.log(`ci-local-generator: packed ${source.commit.slice(0, 7)}, ${integrity}`);
