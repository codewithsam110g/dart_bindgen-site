// Offline tests for the parts of the Generator page that do not need a browser: the npm
// fetcher (against a fake jsDelivr), the share link, and the file set. Run with
//   node --test scripts/test-generator.mjs
// Node 22.18 or newer runs the TypeScript sources directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addCandidates, dependencyCount, emptySet, inputsOf } from "../src/scripts/generator/files.ts";
import {
  fetchPackageTypings,
  findDeclaration,
  findEntry,
  NpmError,
  parseQuery,
  resolveRelative,
  scanReferences,
  splitSpecifier,
  typesPackageName,
} from "../src/scripts/generator/npm.ts";
import { decodeState, encodeState } from "../src/scripts/generator/share.ts";

// -- Names ------------------------------------------------------------------------

test("parseQuery reads names, scopes and versions", () => {
  assert.deepEqual(parseQuery("dayjs"), { name: "dayjs", specifier: "" });
  assert.deepEqual(parseQuery("  @types/leaflet "), { name: "@types/leaflet", specifier: "" });
  assert.deepEqual(parseQuery("leaflet@1.9"), { name: "leaflet", specifier: "1.9" });
  assert.deepEqual(parseQuery("@scope/pkg@^2.1.0"), { name: "@scope/pkg", specifier: "^2.1.0" });
  for (const bad of ["", "bad name", "../etc/passwd", "Upper", "a/b", "@scope", "pkg@1 2"]) {
    assert.throws(() => parseQuery(bad), (error) => error instanceof NpmError && error.kind === "invalid", bad);
  }
});

test("@types names and module specifiers", () => {
  assert.equal(typesPackageName("leaflet"), "@types/leaflet");
  assert.equal(typesPackageName("@scope/name"), "@types/scope__name");
  assert.deepEqual(splitSpecifier("geojson"), { name: "geojson", subpath: "" });
  assert.deepEqual(splitSpecifier("lodash/fp/map"), { name: "lodash", subpath: "fp/map" });
  assert.deepEqual(splitSpecifier("@scope/pkg/sub/x"), { name: "@scope/pkg", subpath: "sub/x" });
});

// -- Reading declarations -----------------------------------------------------------------

test("scanReferences finds imports and reference directives, and skips comments", () => {
  const text = [
    '/// <reference path="./legacy.d.ts" />',
    '/// <reference types="geojson" />',
    'import { A } from "./a";',
    "import type B from '../b.js';",
    'export * from "dep";',
    'export { C } from "@scope/pkg/sub";',
    'type T = import("./dyn").D;',
    'import fs = require("fs");',
    'import "side-effect";',
    "/* import { Gone } from 'in-a-block-comment'; */",
    "// import { Gone } from 'in-a-line-comment';",
    "/** @example import x from 'in-a-doc-comment' */",
    'declare module "ambient" { }',
  ].join("\n");
  const { relative, bare } = scanReferences(text);
  assert.deepEqual([...relative].sort(), ["../b.js", "./a", "./dyn", "./legacy.d.ts"]);
  assert.deepEqual([...bare].sort(), ["@scope/pkg/sub", "dep", "fs", "geojson", "side-effect"]);
});

test("relative specifiers resolve to the declaration files a package has", () => {
  assert.equal(resolveRelative("lib/a.d.ts", "../b/./c"), "b/c");
  assert.equal(resolveRelative("index.d.ts", "./x"), "x");
  const has = (set) => (path) => set.includes(path);
  assert.equal(findDeclaration("x", has(["x.d.ts"])), "x.d.ts");
  assert.equal(findDeclaration("x", has(["x/index.d.ts"])), "x/index.d.ts");
  assert.equal(findDeclaration("x.js", has(["x.d.ts"])), "x.d.ts");
  assert.equal(findDeclaration("x.mjs", has(["x.d.mts"])), "x.d.mts");
  assert.equal(findDeclaration("x.d.ts", has(["x.d.ts"])), "x.d.ts");
  assert.equal(findDeclaration("missing", has(["x.d.ts"])), undefined);
});

test("findEntry follows types, exports and main, and gives up when there is no declaration file", () => {
  const files = (paths) => (path) => paths.includes(path);
  assert.equal(findEntry({ types: "./dist/index.d.ts" }, files(["dist/index.d.ts"])), "dist/index.d.ts");
  assert.equal(findEntry({ typings: "types/main.d.ts" }, files(["types/main.d.ts"])), "types/main.d.ts");
  assert.equal(
    findEntry({ exports: { ".": { import: "./esm/index.mjs", types: "./esm/index.d.mts" } } }, files(["esm/index.d.mts"])),
    "esm/index.d.mts",
  );
  assert.equal(findEntry({ exports: { ".": { require: "./cjs/index.cjs" } } }, files(["cjs/index.d.cts"])), "cjs/index.d.cts");
  assert.equal(findEntry({ main: "lib/index.js" }, files(["lib/index.d.ts"])), "lib/index.d.ts");
  assert.equal(findEntry({}, files(["index.d.ts"])), "index.d.ts");
  assert.equal(findEntry({ main: "leaflet.js" }, files(["leaflet.js", "README.md"])), undefined);
});

// -- The fetcher, against a fake jsDelivr ----------------------------------------------------

function fakeRegistry(packages) {
  const requests = [];
  const fetchImpl = async (url) => {
    requests.push(url);
    const parsed = new URL(url);
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
    if (parsed.host === "data.jsdelivr.com") {
      const path = parsed.pathname.replace("/v1/packages/npm/", "");
      const resolved = /^(.+)\/resolved$/.exec(path);
      if (resolved) {
        const pkg = packages[resolved[1]];
        return pkg ? json({ name: resolved[1], version: pkg.version }) : json({ status: 404 }, 404);
      }
      const [name, version] = [path.slice(0, path.lastIndexOf("@")), path.slice(path.lastIndexOf("@") + 1)];
      const pkg = packages[name];
      if (!pkg || pkg.version !== version) return json({ status: 404 }, 404);
      return json({ files: Object.keys(pkg.files).filter((f) => f !== "package.json").map((f) => ({ name: `/${f}` })) });
    }
    const match = /^\/npm\/(.+)@([^@/]+)\/(.+)$/.exec(parsed.pathname);
    const pkg = match && packages[match[1]];
    const body = pkg && (match[3] === "package.json" ? JSON.stringify(pkg.packageJson ?? {}) : pkg.files[decodeURIComponent(match[3])]);
    return body === undefined || body === null ? new Response("", { status: 404 }) : new Response(body);
  };
  return { fetchImpl, requests };
}

const registry = () =>
  fakeRegistry({
    app: {
      version: "1.0.0",
      packageJson: { types: "index.d.ts", dependencies: { dep: "^2.0.0" } },
      files: {
        "index.d.ts": 'import { D } from "dep";\nimport { U } from "./lib/util.js";\nimport * as fs from "fs";\nexport declare const x: D;',
        "lib/util.d.ts": "export type U = string;",
        "lib/never-imported.d.ts": "export type Never = 1;",
      },
    },
    dep: { version: "2.3.0", packageJson: {}, files: { "index.js": "" } },
    "@types/dep": { version: "2.3.1", packageJson: { types: "index.d.ts" }, files: { "index.d.ts": "export type D = number;" } },
    untyped: { version: "1.0.0", packageJson: { main: "x.js" }, files: { "x.js": "" } },
  });

test("fetches the entry, what it imports, and the @types package of an untyped dependency", async () => {
  const { fetchImpl, requests } = registry();
  const result = await fetchPackageTypings("app", { fetchImpl });
  assert.equal(result.main.name, "app");
  assert.equal(result.main.entry, "index.d.ts");
  assert.deepEqual(Object.keys(result.main.files).sort(), ["index.d.ts", "lib/util.d.ts", "package.json"]);
  assert.deepEqual(result.dependencies.map((d) => `${d.name}@${d.version}`), ["@types/dep@2.3.1"]);
  assert.ok(!requests.some((url) => url.includes("never-imported")), "a file nothing imports was fetched");
  assert.ok(result.notes.some((note) => note.includes('"fs"')), "the Node built-in was not mentioned");
  assert.ok(requests.every((url) => ["data.jsdelivr.com", "cdn.jsdelivr.net"].includes(new URL(url).host)));
});

test("a package without declarations falls back to its @types package", async () => {
  const { fetchImpl } = registry();
  const result = await fetchPackageTypings("dep", { fetchImpl });
  assert.equal(result.main.name, "@types/dep");
  assert.equal(result.main.typingsFor, "dep");
});

test("errors say what is wrong", async () => {
  const { fetchImpl } = registry();
  await assert.rejects(fetchPackageTypings("nothing-here", { fetchImpl }), (e) => e.kind === "not-found" && /no npm package called "nothing-here"/.test(e.message));
  await assert.rejects(fetchPackageTypings("untyped", { fetchImpl }), (e) => e.kind === "no-types" && /@types\/untyped has none/.test(e.message));
  await assert.rejects(fetchPackageTypings("Bad Name", { fetchImpl }), (e) => e.kind === "invalid");
  const offline = async () => {
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(fetchPackageTypings("app", { fetchImpl: offline }), (e) => e.kind === "network" && /jsDelivr could not be reached/.test(e.message));
});

test("the file cap stops the fetch and says so", async () => {
  const { fetchImpl } = registry();
  const result = await fetchPackageTypings("app", { fetchImpl, limits: { maxFiles: 1 } });
  assert.equal(result.fileCount, 1);
  assert.ok(result.notes.some((note) => note.includes("stopped at its limit")), result.notes.join("|"));
});

test("a cancelled fetch stops", async () => {
  const { fetchImpl } = registry();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(fetchPackageTypings("app", { fetchImpl, signal: controller.signal }), (e) => e.kind === "cancelled");
});

// -- The share link ------------------------------------------------------------------------------

test("a shared editor survives the round trip, Unicode and long lines included", async () => {
  const state = { name: "wïdgets.d.ts", text: `// ünïcode ✓\n${"x".repeat(100_000)}\nexport declare const a: 1;\n`, target: "package:js", jsRoot: "WIDGETS" };
  const fragment = await encodeState(state);
  assert.match(fragment, /^s=[A-Za-z0-9_-]+$/);
  assert.ok(fragment.length < state.text.length / 10, "the link is not compressed");
  assert.deepEqual(await decodeState(`#${fragment}`), { v: 1, ...state });
});

test("a damaged or foreign link is refused with a reason", async () => {
  await assert.rejects(decodeState("#s=AAAA"), /damaged or has been cut off/);
  await assert.rejects(decodeState("#other=1"), /no shared editor/);
  const whole = await encodeState({ name: "a.d.ts", text: "export declare const a: number;", target: "js_interop", jsRoot: "" });
  await assert.rejects(decodeState(whole.slice(0, whole.length - 8)), /damaged or has been cut off/);
  // A valid link with the wrong shape.
  const stream = new Blob([JSON.stringify({ v: 9, name: "x" })]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const foreign = `s=${Buffer.from(bytes).toString("base64url")}`;
  await assert.rejects(decodeState(foreign), /different version/);
});

test("a link that expands to far more than the editor accepts is refused", async () => {
  const stream = new Blob(["x".repeat(8 * 1024 * 1024)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  await assert.rejects(decodeState(`s=${Buffer.from(bytes).toString("base64url")}`), /more data than the editor accepts/);
});

// -- The file set ----------------------------------------------------------------------------------------

const candidate = (path, text = "") => ({ path, read: async () => text });

test("only declaration files and package.json are kept, and node_modules files are not inputs", async () => {
  const set = emptySet();
  await addCandidates(set, [
    candidate("app/a.d.ts", "a"),
    candidate("app/b.d.mts", "b"),
    candidate("app/c.ts", "c"),
    candidate("app/readme.md", "r"),
    candidate("app/node_modules/@types/geojson/index.d.ts", "g"),
    candidate("app/node_modules/@types/geojson/package.json", "{}"),
    candidate("/app/a.d.ts", "a again"),
  ]);
  assert.deepEqual(inputsOf(set), ["/proj/app/a.d.ts", "/proj/app/b.d.mts"]);
  assert.equal(dependencyCount(set), 1);
  assert.equal(set.skipped, 2);
  assert.equal(set.files.get("/proj/app/a.d.ts"), "a again", "the later copy is used");
});

test("the file cap keeps the first files and says so", async () => {
  const set = emptySet();
  await addCandidates(set, [candidate("a.d.ts"), candidate("b.d.ts"), candidate("c.d.ts")], [], { maxFiles: 2, maxBytes: 1000, maxEntries: 10 });
  assert.equal(set.files.size, 2);
  assert.ok(set.notes.some((note) => note.includes("first 2 files")));
});
