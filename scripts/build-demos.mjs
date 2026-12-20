// Builds the live demos: for each folder in demos/, generate the bindings for its
// library, compile the Dart program with dart2js and dart2wasm, copy the pinned
// library next to it, and write a manifest the page's loader reads.
//
//   node scripts/build-demos.mjs [id ...] [--force]
//
// The output goes to public/demos/<id>/ (git-ignored; Astro copies it into dist/).
// Needs the Dart SDK on PATH. `pnpm build` does not run this, so the site builds
// without Dart; the deploy build runs this first and then scripts/check-deployable.mjs.
// The design and the alternatives turned down are in docs/plan.md ("Live demos").
import { execFileSync, spawnSync } from "node:child_process";
import { brotliCompressSync, constants } from "node:zlib";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { listDemoIds, readDemo, bindingsSource, sha256, sha384 } from "./lib/demos.mjs";

const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const force = args.includes("--force");
const unknown = args.filter((arg) => arg.startsWith("--") && arg !== "--force");
if (unknown.length > 0) {
  console.error("Usage: node scripts/build-demos.mjs [id ...] [--force]");
  process.exit(2);
}
const requested = args.filter((arg) => !arg.startsWith("--"));

function fail(message) {
  console.error(`build-demos: ${message}`);
  process.exit(1);
}

function capture(command, commandArgs, options = {}) {
  return execFileSync(command, commandArgs, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...options });
}

// Runs a command and, when it fails, prints everything it said before stopping.
function step(label, command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, { encoding: "utf8", ...options });
  if (result.error?.code === "ENOENT") fail(`${command} is not installed or not on PATH (${label}).`);
  if (result.status !== 0) {
    console.error(`${result.stdout ?? ""}${result.stderr ?? ""}`);
    fail(`${label} failed.`);
  }
  return result.stdout ?? "";
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const brotli = (bytes) =>
  brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } })
    .length;

function describeFile(base, path) {
  const bytes = readFileSync(join(base, path));
  return { path, bytes: bytes.length, brotli: brotli(bytes), sha384: sha384(bytes) };
}

function installedVersion(packageName) {
  const file = join(root, "node_modules", packageName, "package.json");
  if (!existsSync(file)) fail(`${packageName} is not installed. Run: pnpm install`);
  return JSON.parse(readFileSync(file, "utf8")).version;
}

// The demo's library and typings are devDependencies of the site, pinned exactly,
// so pnpm-lock.yaml holds their versions and integrity hashes. demo.json repeats the
// version for the page to print, and the build refuses a demo that disagrees.
function requirePinned(demoId, packageName, version) {
  const declared = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).devDependencies?.[packageName];
  if (declared !== version) {
    fail(`demos/${demoId}/demo.json says ${packageName} ${version}, but package.json has "${declared}". Pin the same exact version in both.`);
  }
  const installed = installedVersion(packageName);
  if (installed !== version) fail(`${packageName} ${installed} is installed, but demos/${demoId}/demo.json says ${version}. Run: pnpm install`);
}

// The licence a demo prints must be the one the package declares.
function requireLicense(demoId, packageName, license) {
  const declared = JSON.parse(readFileSync(join(root, "node_modules", packageName, "package.json"), "utf8")).license;
  if (declared !== license) fail(`demos/${demoId}/demo.json says ${packageName} is ${license}, but its package.json says ${declared}.`);
}

const generatorSource = JSON.parse(readFileSync(join(root, "src", "data", "generator-source.json"), "utf8"));
const generatorVersion = installedVersion("dart_bindgen");
if (generatorSource.version !== generatorVersion) {
  fail(
    `src/data/generator-source.json says dart_bindgen ${generatorSource.version} but ${generatorVersion} is installed. ` +
      "Run: node scripts/use-local-generator.mjs (or add --published)",
  );
}
const cli = join(root, "node_modules", "dart_bindgen", "dist", "cli.js");

const sdkLine = (() => {
  try {
    return capture("dart", ["--version"]).trim() || "";
  } catch (error) {
    return fail(`the Dart SDK is needed to build the demos: ${error.code === "ENOENT" ? "dart is not on PATH" : error.message}`);
  }
})();
const sdk = /Dart SDK version: (\S+)/.exec(sdkLine)?.[1] ?? fail(`could not read the Dart SDK version from "${sdkLine}"`);

function files(dir, filter) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && filter(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

function buildDemo(id) {
  const demo = readDemo(root, id);
  const demoDir = join(root, "demos", id);
  const out = join(root, "public", "demos", id);
  const stage = join(root, ".cache", "demos", id);
  const manifestPath = join(out, "manifest.json");

  requirePinned(id, demo.library.package, demo.library.version);
  requirePinned(id, demo.typings.package, demo.typings.version);
  requireLicense(id, demo.library.package, demo.library.license);
  requireLicense(id, demo.typings.package, demo.typings.license);
  const typingsEntry = join(root, "node_modules", demo.typings.package, demo.typings.entry);
  if (!existsSync(typingsEntry)) fail(`${typingsEntry} does not exist; check demos/${id}/demo.json "typings.entry".`);
  const compilers = demo.compilers;
  if (!compilers.every((name) => ["js", "wasm"].includes(name)) || !compilers.includes("js")) {
    fail(`demos/${id}/demo.json: "compilers" must list "js" (the fallback) and may list "wasm".`);
  }

  // Everything that can change the output. When it matches the last build, nothing is redone.
  const inputs = createInputHash(demoDir, typingsEntry, demo);
  if (!force && existsSync(manifestPath)) {
    const previous = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (previous.inputHash === inputs) {
      console.log(`${id}: up to date (use --force to rebuild)`);
      return previous;
    }
  }
  const started = Date.now();
  console.log(`${id}: building (dart_bindgen ${generatorVersion} ${generatorSource.kind}, Dart ${sdk})`);

  // 1. Bindings: the same CLI users run, on the typings the lockfile pins.
  rmSync(stage, { recursive: true, force: true });
  const bindingsPackage = join(stage, demo.bindings.package);
  const generated = join(stage, "generated");
  mkdirSync(generated, { recursive: true });
  const cliArgs = ["-d", typingsEntry, "-o", generated, ...(demo.bindings.flags ?? [])];
  step("generating the bindings", process.execPath, [cli, ...cliArgs]);
  const dartFiles = files(generated, (name) => name.endsWith(".dart"));
  if (dartFiles.length === 0) fail("dart_bindgen wrote no Dart files.");
  if (!existsSync(join(generated, demo.bindings.library))) {
    fail(`dart_bindgen did not write ${demo.bindings.library}; it wrote ${dartFiles.map((f) => relative(generated, f)).join(", ")}.`);
  }
  mkdirSync(join(bindingsPackage, "lib"), { recursive: true });
  for (const file of dartFiles) cpSync(file, join(bindingsPackage, "lib", relative(generated, file)));
  writeFileSync(
    join(bindingsPackage, "pubspec.yaml"),
    [
      `name: ${demo.bindings.package}`,
      `description: Bindings for ${demo.library.package} ${demo.library.version}, generated for a local demo build. Not publishable.`,
      `version: ${demo.library.version}`,
      "publish_to: none",
      "environment:",
      "  sdk: ^3.13.0",
      "dependencies:",
      "  web: ^1.1.0",
      "",
    ].join("\n"),
  );

  // 2. Resolve the demo's packages. The committed pubspec.yaml already names the
  //    hosted bindings; this git-ignored file points that one dependency at the
  //    bindings generated above, which is what marks the build as not from the repository.
  writeFileSync(
    join(demoDir, "pubspec_overrides.yaml"),
    `# Written by scripts/build-demos.mjs. Not committed.\ndependency_overrides:\n  ${demo.bindings.package}:\n    path: ${relative(demoDir, bindingsPackage)}\n`,
  );
  step("dart pub get", "dart", ["pub", "get"], { cwd: demoDir });
  const analysis = spawnSync("dart", ["analyze", "--fatal-infos", "--fatal-warnings"], { cwd: demoDir, encoding: "utf8" });
  if (analysis.status !== 0) {
    console.error(analysis.stdout + analysis.stderr);
    fail(`dart analyze found problems in demos/${id}.`);
  }

  // 3. Compile. The output folder is rebuilt from nothing so stale files cannot ship.
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "js"), { recursive: true });
  const entry = join("web", "main.dart");
  const result = { js: null, wasm: null };
  step("dart compile js", "dart", ["compile", "js", "-O2", "--no-source-maps", "-o", join(out, "js", "main.dart.js"), entry], { cwd: demoDir });
  // dart compile js also writes main.dart.js.deps, a list of the source files with their
  // absolute paths on the build machine. It is not served.
  for (const leftover of readdirSync(join(out, "js"))) {
    if (leftover !== "main.dart.js") rmSync(join(out, "js", leftover), { force: true });
  }
  result.js = { files: [describeFile(out, "js/main.dart.js")] };
  if (compilers.includes("wasm")) {
    mkdirSync(join(out, "wasm"), { recursive: true });
    step("dart compile wasm", "dart", ["compile", "wasm", "-O2", "--no-source-maps", "-o", join(out, "wasm", "main.wasm"), entry], { cwd: demoDir });
    // dart2wasm writes main.support.js: an expression that tests the two WebAssembly
    // features the module needs. The page runs the same tests from the bytes, without eval.
    const supportFile = join(out, "wasm", "main.support.js");
    const probes = [...readFileSync(supportFile, "utf8").matchAll(/new Uint8Array\(\[([\d,\s]+)\]\)/g)].map((match) =>
      match[1].split(",").map(Number),
    );
    if (probes.length === 0) fail("could not read the WebAssembly feature probes from main.support.js (the SDK's output changed).");
    for (const leftover of readdirSync(join(out, "wasm"))) {
      if (!["main.wasm", "main.mjs"].includes(leftover)) rmSync(join(out, "wasm", leftover), { force: true });
    }
    result.wasm = { files: [describeFile(out, "wasm/main.wasm"), describeFile(out, "wasm/main.mjs")], probes };
  }
  for (const build of Object.values(result)) {
    if (build) build.brotli = build.files.reduce((sum, file) => sum + file.brotli, 0);
  }

  // 4. The pinned library, served from this site (no CDN), with its licence.
  const libraryOut = join(out, "lib");
  mkdirSync(libraryOut, { recursive: true });
  const libraryRoot = join(root, "node_modules", demo.library.package);
  const libraryFiles = [];
  for (const file of demo.library.files) {
    const name = file.split("/").at(-1);
    cpSync(join(libraryRoot, file), join(libraryOut, name));
    libraryFiles.push(describeFile(out, `lib/${name}`));
  }
  const licence = ["LICENSE", "LICENSE.md", "LICENSE.txt"].find((name) => existsSync(join(libraryRoot, name)));
  if (!licence) fail(`${demo.library.package} has no licence file to ship with its copy.`);
  cpSync(join(libraryRoot, licence), join(libraryOut, "LICENSE"));

  // 5. The generated bindings, for the page to link to.
  const bindingsOut = join(out, "bindings");
  mkdirSync(bindingsOut, { recursive: true });
  // The bindings carry the typings' documentation, so the typings' licence travels with them.
  const typingsRoot = join(root, "node_modules", demo.typings.package);
  const typingsLicence = ["LICENSE", "LICENSE.md", "LICENSE.txt"].find((name) => existsSync(join(typingsRoot, name)));
  if (!typingsLicence) fail(`${demo.typings.package} has no licence file to ship with the bindings.`);
  cpSync(join(typingsRoot, typingsLicence), join(bindingsOut, "LICENSE"));
  const bindingFiles = dartFiles.map((file) => {
    const name = relative(generated, file);
    cpSync(file, join(bindingsOut, name));
    return { path: `bindings/${name}`, lines: readFileSync(file, "utf8").split("\n").length - 1, bytes: statSync(file).size };
  });

  // 6. Budget: what a visitor downloads for the path they take (library plus the
  //    larger of the two Dart builds), compressed.
  const libraryBrotli = libraryFiles.reduce((sum, file) => sum + file.brotli, 0);
  const dartBrotli = Math.max(...Object.values(result).filter(Boolean).map((build) => build.brotli));
  const worstPath = libraryBrotli + dartBrotli;
  const budgetBytes = demo.budget.kb * 1024;

  const source = bindingsSource(generatorSource);
  const manifest = {
    id,
    inputHash: inputs,
    sdk,
    generator: generatorSource,
    bindings: {
      package: demo.bindings.package,
      source,
      typings: { package: demo.typings.package, version: demo.typings.version, license: demo.typings.license },
      licence: "bindings/LICENSE",
      files: bindingFiles,
    },
    library: { package: demo.library.package, version: demo.library.version, license: demo.library.license, global: demo.library.global, files: libraryFiles, licence: "lib/LICENSE" },
    builds: result,
    budget: { kb: demo.budget.kb, worstPathBrotli: worstPath },
    // D-46: only a demo whose bindings did not come from a local build may be deployed.
    deployable: source !== "local-build",
  };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(`${id}: built in ${((Date.now() - started) / 1000).toFixed(1)} s, bindings from ${source}${manifest.deployable ? "" : " (not deployable, D-46)"}`);
  const rows = [
    ["library", libraryFiles.reduce((sum, file) => sum + file.bytes, 0), libraryBrotli],
    ["dart2js", result.js.files.reduce((sum, file) => sum + file.bytes, 0), result.js.brotli],
    ...(result.wasm ? [["dart2wasm", result.wasm.files.reduce((sum, file) => sum + file.bytes, 0), result.wasm.brotli]] : []),
  ];
  for (const [name, raw, packed] of rows) console.log(`  ${name.padEnd(9)} ${kb(raw).padStart(10)} raw ${kb(packed).padStart(10)} brotli`);
  console.log(`  worst path ${kb(worstPath)} brotli, budget ${demo.budget.kb} KB`);
  if (worstPath > budgetBytes) {
    fail(`demos/${id} is over its size budget: ${kb(worstPath)} compressed, budget ${demo.budget.kb} KB. Cut code or raise the budget in demo.json with a reason.`);
  }
  return manifest;
}

function createInputHash(demoDir, typingsEntry, demo) {
  const parts = [
    readFileSync(join(demoDir, "demo.json")),
    readFileSync(join(demoDir, "pubspec.yaml")),
    ...files(join(demoDir, "web"), (name) => name.endsWith(".dart")).map((file) => readFileSync(file)),
    readFileSync(typingsEntry),
    Buffer.from(JSON.stringify({ generator: generatorSource, sdk, script: readFileSync(import.meta.filename, "utf8") })),
  ];
  return sha256(Buffer.concat(parts.map((part) => Buffer.concat([Buffer.from(String(part.length)), Buffer.from(":"), part]))));
}

const ids = requested.length > 0 ? requested : listDemoIds(root);
if (ids.length === 0) fail("there are no demos in demos/.");
for (const id of ids) {
  if (!listDemoIds(root).includes(id)) fail(`there is no demo "${id}" in demos/.`);
}
for (const id of ids) buildDemo(id);
