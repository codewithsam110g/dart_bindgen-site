// Writes src/data/bindings.json, the facts the Bindings and Compatibility pages
// print, from the configs of the bindings repository:
//
//   node scripts/generate-bindings-data.mjs [repository] [--released | --unreleased]
//
// The repository defaults to ../dart_bindgen-bindings. The file is committed, so
// building the site does not need that repository. "released" says whether the
// packages can be installed: a run keeps the value the file already has, and
// --released sets it once the releases and the package index exist.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const root = resolve(import.meta.dirname, "..");
const output = join(root, "src", "data", "bindings.json");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { released: { type: "boolean" }, unreleased: { type: "boolean" } },
});

function fail(message) {
  console.error(`generate-bindings-data: ${message}`);
  process.exit(1);
}

if (values.released && values.unreleased) fail("give --released or --unreleased, not both.");

const repository = resolve(root, positionals[0] ?? "../dart_bindgen-bindings");
const indexFile = join(repository, "libraries", "index.json");
if (!existsSync(indexFile)) fail(`${repository} has no libraries/index.json.`);

const git = (...args) =>
  execFileSync("git", ["-C", repository, ...args], { encoding: "utf8", env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" } }).trim();

// The page links each config at this commit, so what it reads must be what is committed.
if (git("status", "--porcelain", "--", "libraries") !== "") fail(`${repository} has uncommitted changes under libraries/.`);
const commit = git("rev-parse", "HEAD");

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const libraries = json(indexFile)
  .libraries.map(({ npm, name }) => {
    const config = json(join(repository, "libraries", name, "library.json"));
    if (config.npm !== npm) fail(`libraries/${name}/library.json names ${config.npm}, but the index says ${npm}.`);
    const version = config.changelog[0].version;
    const [major, minor] = config.version.split(".");
    if (version !== `${major}.${minor}.${config.revision}`) fail(`${name}: its changelog says ${version}, which does not follow from ${config.version} revision ${config.revision}.`);
    return {
      name,
      version,
      npm,
      npmVersion: config.version,
      license: config.license,
      linked: config.linked.map((item) => ({ npm: item.npm, version: item.version, license: item.license })),
      runtimeTest: existsSync(join(repository, "libraries", name, "runtime", "main.dart")),
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const previous = existsSync(output) ? json(output) : undefined;
const released = values.released ? true : values.unreleased ? false : (previous?.released ?? false);

writeFileSync(output, `${JSON.stringify({ released, commit, libraries }, null, 2)}\n`);
console.log(`wrote src/data/bindings.json: ${libraries.length} libraries at ${commit.slice(0, 7)}, released: ${released}`);
