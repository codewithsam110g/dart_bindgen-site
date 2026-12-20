// Builds the live demos: for each folder in demos/, generate the bindings for its
// libraries, compile the Dart program with dart2js and dart2wasm, copy the pinned
// libraries and the demo's own data next to it, and write a manifest the page's
// loader reads and the deploy guard checks.
//
//   node scripts/build-demos.mjs [id ...] [--force]
//
// The output goes to public/demos/<id>/ (git-ignored; Astro copies it into dist/).
// Needs the Dart SDK on PATH. `pnpm build` does not run this, so the site builds
// without Dart; the deploy build runs this first and then scripts/check-deployable.mjs.
// The design and the alternatives turned down are in docs/plan.md ("Live demos").
import { execFileSync, spawnSync } from "node:child_process";
import { brotliCompressSync, constants } from "node:zlib";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { zipSync } from "fflate";
import { listDemoIds, readDemo, bindingsSource, sha256, sha384, walkFiles } from "./lib/demos.mjs";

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
  const result = spawnSync(command, commandArgs, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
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

const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);

function packageDir(packageName) {
  const dir = join(root, "node_modules", packageName);
  if (!existsSync(join(dir, "package.json"))) fail(`${packageName} is not installed. Run: pnpm install`);
  return dir;
}

function packageJson(dir) {
  return JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
}

// A library and its typings are devDependencies of the site, pinned exactly, so
// pnpm-lock.yaml holds their versions and integrity hashes. demo.json repeats the
// version and licence for the page to print, and the build refuses a demo that disagrees.
function requirePinned(demoId, packageName, version, license) {
  const declared = packageJson(root).devDependencies?.[packageName];
  if (declared !== version) {
    fail(`demos/${demoId}/demo.json says ${packageName} ${version}, but package.json has "${declared}". Pin the same exact version in both.`);
  }
  requireInstalled(demoId, packageName, packageDir(packageName), version, license);
}

function requireInstalled(demoId, packageName, dir, version, license) {
  const installed = packageJson(dir);
  if (installed.version !== version) fail(`${packageName} ${installed.version} is installed, but demos/${demoId}/demo.json says ${version}. Run: pnpm install`);
  if (installed.license !== license) fail(`demos/${demoId}/demo.json says ${packageName} is ${license}, but its package.json says ${installed.license}.`);
}

function licenceFile(dir, what) {
  const name = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "license.md", "license"].find((file) => existsSync(join(dir, file)));
  if (!name) fail(`${what} has no licence file to ship with its copy.`);
  return join(dir, name);
}

const generatorSource = JSON.parse(readFileSync(join(root, "src", "data", "generator-source.json"), "utf8"));
const generatorVersion = packageJson(packageDir("dart_bindgen")).version;
if (generatorSource.version !== generatorVersion) {
  fail(
    `src/data/generator-source.json says dart_bindgen ${generatorSource.version} but ${generatorVersion} is installed. ` +
      "Run: node scripts/use-local-generator.mjs (or add --published)",
  );
}
const cli = join(packageDir("dart_bindgen"), "dist", "cli.js");

const sdkLine = (() => {
  try {
    return capture("dart", ["--version"]).trim() || "";
  } catch (error) {
    return fail(`the Dart SDK is needed to build the demos: ${error.code === "ENOENT" ? "dart is not on PATH" : error.message}`);
  }
})();
const sdk = /Dart SDK version: (\S+)/.exec(sdkLine)?.[1] ?? fail(`could not read the Dart SDK version from "${sdkLine}"`);

// The typings packages of a library's typings that were pulled in by it (@types/geojson for
// @types/leaflet) are neighbours of the typings package in pnpm's store, not top-level.
function linkedDir(typingsPackage, linkedName) {
  const real = realpathSync(packageDir(typingsPackage));
  const levels = typingsPackage.split("/").length;
  let base = real;
  for (let i = 0; i < levels; i++) base = dirname(base);
  const dir = join(base, linkedName);
  if (!existsSync(join(dir, "package.json"))) fail(`${linkedName} (linked by ${typingsPackage}) is not installed next to it.`);
  return dir;
}

function buildDemo(id) {
  const demo = readDemo(root, id);
  const demoDir = join(root, "demos", id);
  const out = join(root, "public", "demos", id);
  const stage = join(root, ".cache", "demos", id);
  const manifestPath = join(out, "manifest.json");

  // 0. Check every pin before doing any work.
  for (const lib of demo.libraries) {
    requirePinned(id, lib.package, lib.version, lib.license);
    const typings = lib.typings;
    if (typings.package !== lib.package) requirePinned(id, typings.package, typings.version, typings.license);
    for (const linked of typings.linked ?? []) {
      requireInstalled(id, linked.package, linkedDir(typings.package, linked.package), linked.version, linked.license);
    }
    for (const entry of typings.entries) {
      if (!existsSync(join(packageDir(typings.package), entry))) fail(`${typings.package}/${entry} does not exist; check demos/${id}/demo.json.`);
    }
  }
  if (!demo.compilers.every((name) => ["js", "wasm"].includes(name)) || !demo.compilers.includes("js")) {
    fail(`demos/${id}/demo.json: "compilers" must list "js" (the fallback) and may list "wasm".`);
  }

  // Everything that can change the output. When it matches the last build, nothing is redone.
  const inputs = createInputHash(demoDir, demo);
  if (!force && existsSync(manifestPath)) {
    const previous = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (previous.inputHash === inputs) {
      console.log(`${id}: up to date (use --force to rebuild)`);
      return previous;
    }
  }
  const started = Date.now();
  console.log(`${id}: building (dart_bindgen ${generatorVersion} ${generatorSource.kind}, Dart ${sdk})`);
  rmSync(stage, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  // 1. Bindings: the same CLI users run, on the typings the lockfile pins.
  const overrides = [];
  const bindingsReport = [];
  for (const lib of demo.libraries) {
    const typingsDir = packageDir(lib.typings.package);
    const bindingsPackage = join(stage, lib.bindings.package);
    const generated = join(stage, "generated", lib.bindings.package);
    mkdirSync(generated, { recursive: true });
    const cliArgs = ["-d", ...lib.typings.entries.map((entry) => join(typingsDir, entry)), "-o", generated, ...(lib.typings.flags ?? [])];
    step(`generating the bindings for ${lib.package}`, process.execPath, [cli, ...cliArgs]);
    const dartFiles = walkFiles(generated).filter((file) => file.endsWith(".dart"));
    if (dartFiles.length === 0) fail(`dart_bindgen wrote no Dart files for ${lib.package}.`);
    if (!existsSync(join(generated, lib.bindings.library))) {
      fail(`dart_bindgen did not write ${lib.bindings.library} for ${lib.package}; it wrote ${dartFiles.slice(0, 5).map((f) => relative(generated, f)).join(", ")} and ${dartFiles.length} files in all.`);
    }
    mkdirSync(join(bindingsPackage, "lib"), { recursive: true });
    for (const file of dartFiles) {
      mkdirSync(dirname(join(bindingsPackage, "lib", relative(generated, file))), { recursive: true });
      cpSync(file, join(bindingsPackage, "lib", relative(generated, file)));
    }
    writeFileSync(
      join(bindingsPackage, "pubspec.yaml"),
      [
        `name: ${lib.bindings.package}`,
        `description: Bindings for ${lib.package} ${lib.version}, generated for a local demo build. Not publishable.`,
        `version: ${lib.version}`,
        "publish_to: none",
        "environment:",
        "  sdk: ^3.13.0",
        "dependencies:",
        "  web: ^1.1.0",
        "",
      ].join("\n"),
    );
    overrides.push(`  ${lib.bindings.package}:\n    path: ${relative(demoDir, bindingsPackage)}\n`);

    // The bindings carry the typings' documentation, so the typings' licence (and the
    // licence of every typings package linked into them) travels with them.
    const downloads = join(out, "bindings", lib.bindings.package);
    mkdirSync(downloads, { recursive: true });
    cpSync(licenceFile(typingsDir, lib.typings.package), join(downloads, "LICENSE"));
    for (const linked of lib.typings.linked ?? []) {
      cpSync(licenceFile(linkedDir(lib.typings.package, linked.package), linked.package), join(downloads, `LICENSE-${linked.package.replace(/[^a-z0-9]+/gi, "_")}`));
    }
    const relativeFiles = dartFiles.map((file) => relative(generated, file)).sort();
    const entryFile = join(downloads, lib.bindings.library);
    mkdirSync(dirname(entryFile), { recursive: true });
    cpSync(join(generated, lib.bindings.library), entryFile);
    let archive = null;
    if (relativeFiles.length > 1) {
      // A fixed time and sorted entries make the archive the same bytes on every build.
      const entries = {};
      for (const file of relativeFiles) entries[`lib/${file}`] = [readFileSync(join(generated, file)), { mtime: new Date("2000-01-01T00:00:00Z"), level: 9 }];
      for (const name of readdirSync(downloads).filter((f) => f.startsWith("LICENSE"))) {
        entries[name] = [readFileSync(join(downloads, name)), { mtime: new Date("2000-01-01T00:00:00Z"), level: 9 }];
      }
      const zipPath = join(out, "bindings", `${lib.bindings.package}.zip`);
      writeFileSync(zipPath, zipSync(entries));
      archive = `bindings/${lib.bindings.package}.zip`;
    }
    bindingsReport.push({
      package: lib.bindings.package,
      entry: `bindings/${lib.bindings.package}/${lib.bindings.library}`,
      archive,
      licence: `bindings/${lib.bindings.package}/LICENSE`,
      files: relativeFiles.length,
      lines: dartFiles.reduce((total, file) => total + readFileSync(file, "utf8").split("\n").length - 1, 0),
      typings: { package: lib.typings.package, version: lib.typings.version, license: lib.typings.license },
    });
  }

  // 2. Resolve the demo's packages. The committed pubspec.yaml already names the
  //    hosted bindings; this git-ignored file points those dependencies at the
  //    bindings generated above, which is what marks the build as not from the repository.
  writeFileSync(join(demoDir, "pubspec_overrides.yaml"), `# Written by scripts/build-demos.mjs. Not committed.\ndependency_overrides:\n${overrides.join("")}`);
  step("dart pub get", "dart", ["pub", "get"], { cwd: demoDir });
  const analysis = spawnSync("dart", ["analyze", "--fatal-infos", "--fatal-warnings"], { cwd: demoDir, encoding: "utf8" });
  if (analysis.status !== 0) {
    console.error(analysis.stdout + analysis.stderr);
    fail(`dart analyze found problems in demos/${id}.`);
  }

  // 3. Compile.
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
  if (demo.compilers.includes("wasm")) {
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
    if (build) build.brotli = sum(build.files, "brotli");
  }

  // 4. The pinned libraries, served from this site (no CDN), each with its licence.
  const libraryOut = join(out, "lib");
  mkdirSync(libraryOut, { recursive: true });
  const libraries = demo.libraries.map((lib) => {
    const dir = packageDir(lib.package);
    const copy = (file) => {
      const name = basename(file);
      cpSync(join(dir, file), join(libraryOut, name));
      return describeFile(out, `lib/${name}`);
    };
    const slug = lib.package.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "");
    cpSync(licenceFile(dir, lib.package), join(libraryOut, `LICENSE-${slug}`));
    const record = {
      package: lib.package,
      version: lib.version,
      license: lib.license,
      global: lib.global,
      licence: `lib/LICENSE-${slug}`,
      scripts: (lib.scripts ?? []).map(copy),
      styles: (lib.styles ?? []).map(copy),
      module: null,
      loaded: [],
    };
    // A library that ships only ES modules gets a small module the build writes: it imports
    // the library and sets the global the bindings address.
    if (lib.shim) {
      const moduleFiles = [lib.shim.entry, ...(lib.shim.with ?? [])].map(copy);
      const shimName = `${slug}-global.mjs`;
      writeFileSync(
        join(libraryOut, shimName),
        `// Written by scripts/build-demos.mjs: ${lib.package} is an ES module, and its bindings address a global.\nimport * as namespace from "./${basename(lib.shim.entry)}";\nglobalThis.${lib.global} = namespace;\n`,
      );
      record.module = describeFile(out, `lib/${shimName}`);
      record.moduleFiles = moduleFiles;
    }
    for (const extra of lib.extras ?? []) cpSync(join(dir, extra), join(libraryOut, basename(extra)), { recursive: true });
    record.loaded = [...record.scripts, ...record.styles, ...(record.module ? [record.module, ...record.moduleFiles] : [])];
    return record;
  });

  // 5. The demo's own data (maps, sounds): files in demos/<id>/assets/, plus whatever
  //    demos/<id>/prepare.mjs writes into the folder it is given.
  const assetsStage = join(stage, "assets");
  mkdirSync(assetsStage, { recursive: true });
  if (existsSync(join(demoDir, "prepare.mjs"))) step("prepare.mjs", process.execPath, [join(demoDir, "prepare.mjs"), assetsStage], { cwd: demoDir });
  const assetsOut = join(out, "assets");
  for (const source of [join(demoDir, "assets"), assetsStage]) {
    if (!existsSync(source)) continue;
    for (const file of walkFiles(source)) {
      const target = join(assetsOut, relative(source, file));
      if (existsSync(target)) fail(`two sources write assets/${relative(source, file)} for ${id}.`);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(file, target);
    }
  }
  const assetFiles = existsSync(assetsOut) ? walkFiles(assetsOut).map((file) => describeFile(out, relative(out, file))) : [];
  for (const declared of demo.assets ?? []) {
    for (const path of [declared.path, declared.licenseFile]) {
      if (!existsSync(join(out, path))) fail(`demos/${id}/demo.json lists ${path}, which is not in the demo's assets.`);
    }
  }

  // 6. Budgets: what a visitor downloads to run the demo, compressed. The code budget
  //    is the libraries plus the larger of the two Dart builds; the data budget is the assets.
  const libraryBrotli = sum(libraries.flatMap((lib) => lib.loaded), "brotli");
  const dartBrotli = Math.max(...Object.values(result).filter(Boolean).map((build) => build.brotli));
  const worstPath = libraryBrotli + dartBrotli;
  const assetsBrotli = sum(assetFiles, "brotli");

  const source = bindingsSource(generatorSource);
  const manifest = {
    id,
    inputHash: inputs,
    sdk,
    generator: generatorSource,
    bindings: { source, packages: bindingsReport },
    libraries,
    builds: result,
    assets: assetFiles,
    budget: { kb: demo.budget.kb, worstPathBrotli: worstPath, assetsKb: demo.budget.assetsKb ?? null, assetsBrotli },
    // D-46: only a demo whose bindings did not come from a local build may be deployed.
    deployable: source !== "local-build",
    files: [],
  };
  // Every file that will be served, with its hash, so the guard can tell the build's files
  // from anything else that ended up in dist/.
  manifest.files = walkFiles(out)
    .map((file) => relative(out, file))
    .sort()
    .map((path) => {
      const bytes = readFileSync(join(out, path));
      return { path, bytes: bytes.length, sha384: sha384(bytes) };
    });
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(`${id}: built in ${((Date.now() - started) / 1000).toFixed(1)} s, bindings from ${source}${manifest.deployable ? "" : " (not deployable, D-46)"}`);
  const rows = [
    ...libraries.map((lib) => [lib.package, sum(lib.loaded, "bytes"), sum(lib.loaded, "brotli")]),
    ["dart2js", sum(result.js.files, "bytes"), result.js.brotli],
    ...(result.wasm ? [["dart2wasm", sum(result.wasm.files, "bytes"), result.wasm.brotli]] : []),
    ...(assetFiles.length ? [["assets", sum(assetFiles, "bytes"), assetsBrotli]] : []),
  ];
  for (const [name, raw, packed] of rows) console.log(`  ${name.padEnd(14)} ${kb(raw).padStart(10)} raw ${kb(packed).padStart(10)} brotli`);
  for (const pkg of bindingsReport) console.log(`  bindings ${pkg.package}: ${pkg.files} files, ${pkg.lines.toLocaleString("en")} lines`);
  console.log(`  worst path ${kb(worstPath)} brotli, budget ${demo.budget.kb} KB${demo.budget.assetsKb ? `; assets ${kb(assetsBrotli)}, budget ${demo.budget.assetsKb} KB` : ""}`);
  if (worstPath > demo.budget.kb * 1024) {
    fail(`demos/${id} is over its size budget: ${kb(worstPath)} compressed, budget ${demo.budget.kb} KB. Cut code or raise the budget in demo.json with a reason.`);
  }
  if (demo.budget.assetsKb && assetsBrotli > demo.budget.assetsKb * 1024) {
    fail(`demos/${id}'s data is over its budget: ${kb(assetsBrotli)} compressed, budget ${demo.budget.assetsKb} KB.`);
  }
  if (assetFiles.length && !demo.budget.assetsKb) fail(`demos/${id} has assets, so demo.json needs "budget.assetsKb".`);
  return manifest;
}

function createInputHash(demoDir, demo) {
  const own = walkFiles(demoDir).filter((file) => !/\/(\.dart_tool|node_modules)\//.test(file) && !/\/(pubspec\.lock|pubspec_overrides\.yaml)$/.test(file));
  const typings = demo.libraries.flatMap((lib) => lib.typings.entries.map((entry) => join(packageDir(lib.typings.package), entry)));
  const parts = [
    ...own.map((file) => Buffer.concat([Buffer.from(relative(demoDir, file)), readFileSync(file)])),
    ...typings.map((file) => readFileSync(file)),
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
