// The npm package mode (G3c): fetches a package's TypeScript declarations from
// jsDelivr, and the declarations of the packages they import.
//
// The only network traffic the Generator makes. It asks two jsDelivr services:
//   data.jsdelivr.com  resolves a version and lists a package's files
//   cdn.jsdelivr.net   serves one file
// Nothing here touches the DOM, so Node can run it in the tests.

export interface Limits {
  /** Declaration files fetched in all, across every package. */
  maxFiles: number;
  /** Characters of declaration text fetched in all. */
  maxBytes: number;
  /** Packages fetched in all (the one asked for, plus what it needs). */
  maxPackages: number;
}

export const DEFAULT_LIMITS: Limits = { maxFiles: 400, maxBytes: 20 * 1024 * 1024, maxPackages: 24 };

export interface FetchedPackage {
  /** The npm name the typings come from: `dayjs`, or `@types/leaflet` for `leaflet`. */
  name: string;
  version: string;
  /** Files by path inside the package, `package.json` included. */
  files: Record<string, string>;
  /** The typings entry, as a path inside the package. */
  entry: string;
  /** The package that was asked for when its typings come from an @types package. */
  typingsFor?: string;
}

export interface NpmResult {
  main: FetchedPackage;
  dependencies: FetchedPackage[];
  /** What the visitor should know: a cap that was hit, packages that were left out. */
  notes: string[];
  fileCount: number;
  bytes: number;
}

export type NpmErrorKind = "invalid" | "not-found" | "no-types" | "network" | "cancelled";

export class NpmError extends Error {
  readonly kind: NpmErrorKind;
  constructor(kind: NpmErrorKind, message: string) {
    super(message);
    this.name = "NpmError";
    this.kind = kind;
  }
}

export interface FetchOptions {
  signal?: AbortSignal;
  limits?: Partial<Limits>;
  onProgress?: (progress: { packageName: string; files: number }) => void;
  /** For the tests; the page uses the global fetch. */
  fetchImpl?: typeof fetch;
}

const DATA_API = "https://data.jsdelivr.com/v1/packages/npm";
const CDN = "https://cdn.jsdelivr.net/npm";
const CONCURRENCY = 8;
const DECLARATION = /\.d\.[mc]?ts$/;

// Modules Node provides itself. Their typings are @types/node, which is large
// and not what the visitor asked for, so they are left unresolved and named.
const NODE_BUILT_INS = new Set(
  (
    "node assert buffer child_process cluster console constants crypto dgram diagnostics_channel dns domain events fs http http2 https " +
    "inspector module net os path perf_hooks process punycode querystring readline repl stream string_decoder sys timers tls " +
    "trace_events tty url util v8 vm wasi worker_threads zlib"
  ).split(" "),
);

// -- Names ---------------------------------------------------------------

export interface PackageQuery {
  name: string;
  /** A version, range or tag; empty means the latest. */
  specifier: string;
}

/** Parses `dayjs`, `@types/leaflet`, `leaflet@1.9` and `@scope/name@^2`. */
export function parseQuery(input: string): PackageQuery {
  const text = input.trim();
  const at = text.lastIndexOf("@");
  const name = at > 0 ? text.slice(0, at) : text;
  const specifier = at > 0 ? text.slice(at + 1) : "";
  if (!/^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/.test(name) || /[\s"'<>\\]/.test(specifier)) {
    throw new NpmError(
      "invalid",
      `"${text}" is not an npm package name. Enter a name such as dayjs, @types/leaflet or leaflet@1.9.`,
    );
  }
  return { name, specifier };
}

/** `@scope/name` is published as `@types/scope__name`; a plain name as `@types/name`. */
export function typesPackageName(name: string): string {
  return name.startsWith("@") ? `@types/${name.slice(1).replace("/", "__")}` : `@types/${name}`;
}

/** The package a module specifier belongs to, and the path inside it. */
export function splitSpecifier(specifier: string): { name: string; subpath: string } {
  const parts = specifier.split("/");
  const take = specifier.startsWith("@") ? 2 : 1;
  return { name: parts.slice(0, take).join("/"), subpath: parts.slice(take).join("/") };
}

// -- Reading declarations -------------------------------------------------

export interface References {
  /** Relative file references (`./a`, `../b/c.js`, and `/// <reference path>`). */
  relative: string[];
  /** Bare module specifiers (`geojson`, `@types/node`, `pkg/sub`). */
  bare: string[];
}

/** The modules a declaration file refers to. Comments are skipped, so a mention in a doc comment fetches nothing. */
export function scanReferences(text: string): References {
  const relative = new Set<string>();
  const bare = new Set<string>();
  const add = (specifier: string) => {
    if (specifier.startsWith(".")) relative.add(specifier);
    else if (!specifier.startsWith("/")) bare.add(specifier);
  };
  for (const match of text.matchAll(/^\s*\/\/\/\s*<reference\s+(path|types)\s*=\s*["']([^"']+)["']/gm)) {
    if (match[1] === "path") relative.add(match[2].startsWith(".") ? match[2] : `./${match[2]}`);
    else bare.add(match[2]);
  }
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/(?!\/).*$/gm, "");
  const statement = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(["'])([^"'\n]+)\1/g;
  for (const match of code.matchAll(statement)) add(match[2]);
  return { relative: [...relative], bare: [...bare] };
}

function isBuiltIn(specifier: string): boolean {
  if (specifier.startsWith("node:")) return true;
  return NODE_BUILT_INS.has(splitSpecifier(specifier).name);
}

function dirname(path: string): string {
  const at = path.lastIndexOf("/");
  return at < 0 ? "" : path.slice(0, at);
}

/** Joins a relative specifier onto a file's directory, without `.` and `..`. */
export function resolveRelative(fromFile: string, specifier: string): string {
  const parts: string[] = [];
  for (const part of [...dirname(fromFile).split("/"), ...specifier.split("/")]) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

/** The declaration file a path stands for, if the package has it: `./a` may be `a.d.ts` or `a/index.d.ts`. */
export function findDeclaration(path: string, has: (candidate: string) => boolean): string | undefined {
  const swapped = path.replace(/\.(m|c)?js$/, (_, kind: string | undefined) => `.d.${kind ?? ""}ts`);
  const candidates = [
    DECLARATION.test(path) ? path : "",
    swapped !== path ? swapped : "",
    `${path}.d.ts`,
    `${path}.d.mts`,
    `${path}.d.cts`,
    path === "" ? "index.d.ts" : `${path}/index.d.ts`,
    path === "" ? "index.d.mts" : `${path}/index.d.mts`,
  ];
  return candidates.find((candidate) => candidate !== "" && has(candidate));
}

type Json = Record<string, unknown>;

function exportedTypes(node: unknown, out: string[]): void {
  if (typeof node === "string") out.push(node);
  else if (Array.isArray(node)) for (const item of node) exportedTypes(item, out);
  else if (node && typeof node === "object") {
    const object = node as Json;
    // A "types" condition names the declaration file outright; the others name code.
    if ("types" in object) exportedTypes(object.types, out);
    for (const [key, value] of Object.entries(object)) if (key !== "types") exportedTypes(value, out);
  }
}

/** The typings entry of a package, as a path inside it, or undefined when it ships none. */
export function findEntry(packageJson: Json, has: (path: string) => boolean): string | undefined {
  const candidates: string[] = [];
  for (const field of ["types", "typings"]) if (typeof packageJson[field] === "string") candidates.push(packageJson[field] as string);
  const exported = packageJson.exports;
  if (exported && typeof exported === "object" && !Array.isArray(exported)) {
    const object = exported as Json;
    const hasSubpaths = Object.keys(object).some((key) => key.startsWith("."));
    exportedTypes(hasSubpaths ? object["."] : object, candidates);
  } else exportedTypes(exported, candidates);
  if (typeof packageJson.main === "string") candidates.push(packageJson.main);
  candidates.push("index");
  for (const candidate of candidates) {
    const path = resolveRelative("", candidate.replace(/^\.\//, ""));
    const found = findDeclaration(path, has);
    if (found) return found;
  }
  return undefined;
}

// -- The network ----------------------------------------------------------

class Session {
  readonly limits: Limits;
  readonly signal: AbortSignal | undefined;
  readonly onProgress: FetchOptions["onProgress"];
  private readonly request: typeof fetch;
  files = 0;
  bytes = 0;
  capped = false;
  readonly notes: string[] = [];
  readonly packages = new Map<string, FetchedPackage>();

  constructor(options: FetchOptions) {
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.signal = options.signal;
    this.onProgress = options.onProgress;
    this.request = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async get(url: string): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      if (this.signal?.aborted) throw new NpmError("cancelled", "Cancelled.");
      try {
        const response = await this.request(url, { signal: this.signal });
        if (response.status >= 500 && attempt === 0) continue;
        return response;
      } catch {
        if (this.signal?.aborted) throw new NpmError("cancelled", "Cancelled.");
        if (attempt === 0) continue;
        throw new NpmError(
          "network",
          "jsDelivr could not be reached. Check your connection and try again.",
        );
      }
    }
  }

  async json(url: string): Promise<{ status: number; body: Json | undefined }> {
    const response = await this.get(url);
    if (response.status === 404) return { status: 404, body: undefined };
    if (!response.ok) throw new NpmError("network", `jsDelivr answered ${response.status} for ${new URL(url).pathname}. Try again in a moment.`);
    return { status: 200, body: (await response.json()) as Json };
  }

  async text(url: string): Promise<string> {
    const response = await this.get(url);
    if (!response.ok) throw new NpmError("network", `jsDelivr answered ${response.status} for ${new URL(url).pathname}. Try again in a moment.`);
    return response.text();
  }
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

async function resolveVersion(session: Session, name: string, specifier: string): Promise<string | undefined> {
  const query = specifier ? `?specifier=${encodeURIComponent(specifier)}` : "";
  const { body } = await session.json(`${DATA_API}/${name}/resolved${query}`);
  return typeof body?.version === "string" ? body.version : undefined;
}

interface Listing {
  version: string;
  packageJson: Json;
  /** Every file of the package, as paths inside it. */
  paths: Set<string>;
}

async function list(session: Session, name: string, specifier: string): Promise<Listing | undefined> {
  const version = await resolveVersion(session, name, specifier);
  if (!version) return undefined;
  const [{ body }, packageJsonText] = await Promise.all([
    session.json(`${DATA_API}/${name}@${version}?structure=flat`),
    session.text(`${CDN}/${name}@${version}/package.json`),
  ]);
  const files = Array.isArray(body?.files) ? (body.files as { name: string }[]) : [];
  return {
    version,
    packageJson: JSON.parse(packageJsonText) as Json,
    paths: new Set(files.map((file) => file.name.replace(/^\//, ""))),
  };
}

/**
 * Finds the typings of a package: the package itself when it ships them, else
 * its @types package. Returns undefined when neither exists.
 */
async function findTypings(
  session: Session,
  name: string,
  specifier: string,
): Promise<{ name: string; listing: Listing; entry: string; typingsFor?: string } | undefined> {
  const entryOf = (listing: Listing | undefined) => listing && findEntry(listing.packageJson, (path) => listing.paths.has(path));
  if (name.startsWith("@types/")) {
    const listing = await list(session, name, specifier);
    const entry = entryOf(listing);
    return listing && entry ? { name, listing, entry } : undefined;
  }
  const own = await list(session, name, specifier);
  const ownEntry = entryOf(own);
  if (own && ownEntry) return { name, listing: own, entry: ownEntry };
  // The version asked for may not exist for the @types package; DefinitelyTyped
  // versions follow the library's major and minor, so the same range usually fits.
  const typesName = typesPackageName(name);
  const types = (await list(session, typesName, specifier)) ?? (specifier ? await list(session, typesName, "") : undefined);
  const typesEntry = entryOf(types);
  return types && typesEntry ? { name: typesName, listing: types, entry: typesEntry, typingsFor: name } : undefined;
}

/** Fetches the entry and every declaration file reachable from it inside the package. */
async function fetchPackage(
  session: Session,
  found: { name: string; listing: Listing; entry: string; typingsFor?: string },
  roots: string[],
): Promise<{ pkg: FetchedPackage; bare: Map<string, string[]> }> {
  const { name, listing } = found;
  const files: Record<string, string> = {};
  const bare = new Map<string, string[]>();
  const queued = new Set<string>(roots);
  let queue = [...roots];
  while (queue.length > 0) {
    const room = session.limits.maxFiles - session.files;
    if (room <= 0 || session.bytes >= session.limits.maxBytes) {
      session.capped = true;
      break;
    }
    const wave = queue.slice(0, Math.min(CONCURRENCY, room));
    const rest = queue.slice(wave.length);
    const texts = await Promise.all(wave.map((path) => session.text(`${CDN}/${name}@${listing.version}/${encodePath(path)}`)));
    const next: string[] = [];
    wave.forEach((path, index) => {
      const text = texts[index];
      files[path] = text;
      session.files += 1;
      session.bytes += text.length;
      const references = scanReferences(text);
      for (const specifier of references.relative) {
        const target = findDeclaration(resolveRelative(path, specifier), (candidate) => listing.paths.has(candidate));
        if (target && !queued.has(target)) {
          queued.add(target);
          next.push(target);
        }
      }
      for (const specifier of references.bare) {
        if (isBuiltIn(specifier)) {
          const builtIn = splitSpecifier(specifier).name;
          if (!session.notes.some((note) => note.includes(`"${builtIn}"`))) {
            session.notes.push(
              `The declarations use Node's "${builtIn}" module. Its typings are not fetched, so references to it stay unresolved.`,
            );
          }
          continue;
        }
        const { name: dependency, subpath } = splitSpecifier(specifier);
        if (dependency === name || dependency === found.typingsFor) continue;
        const subpaths = bare.get(dependency) ?? [];
        if (subpath && !subpaths.includes(subpath)) subpaths.push(subpath);
        bare.set(dependency, subpaths);
      }
    });
    session.onProgress?.({ packageName: name, files: session.files });
    queue = [...rest, ...next];
  }
  if (queue.length > 0) session.capped = true;
  files["package.json"] = JSON.stringify(listing.packageJson);
  return {
    pkg: { name, version: listing.version, files, entry: found.entry, typingsFor: found.typingsFor },
    bare,
  };
}

function declaredRange(packageJson: Json, dependency: string): string {
  const typesName = typesPackageName(dependency);
  for (const field of ["dependencies", "peerDependencies", "devDependencies"]) {
    const group = packageJson[field] as Record<string, string> | undefined;
    const range = group?.[typesName] ?? group?.[dependency];
    // Only plain versions and ranges mean something to jsDelivr (not workspace:, file:, npm:).
    if (typeof range === "string" && /^[\d^~<>=*xX|. -]+$/.test(range)) return range;
  }
  return "";
}

/**
 * Fetches the declaration files of an npm package and of the packages they
 * import, from jsDelivr. The package's own typings are used when it ships them,
 * and its @types package when it does not.
 */
export async function fetchPackageTypings(query: string, options: FetchOptions = {}): Promise<NpmResult> {
  const { name, specifier } = parseQuery(query);
  const session = new Session(options);

  const mainSource = await findTypings(session, name, specifier);
  if (!mainSource) {
    const typesName = typesPackageName(name);
    const exists =
      (await resolveVersion(session, name, "")) !== undefined ||
      (!name.startsWith("@types/") && (await resolveVersion(session, typesName, "")) !== undefined);
    if (!exists) throw new NpmError("not-found", `There is no npm package called "${name}". Check the spelling.`);
    const asked = specifier ? `${name}@${specifier}` : name;
    throw new NpmError(
      "no-types",
      name.startsWith("@types/")
        ? `${asked} has no TypeScript declarations. Try another version.`
        : `${asked} has no TypeScript declarations, and ${typesName} has none either. Try another package or version.`,
    );
  }

  const main = await fetchPackage(session, mainSource, [mainSource.entry]);
  session.packages.set(main.pkg.name, main.pkg);
  session.onProgress?.({ packageName: main.pkg.name, files: session.files });

  // What the declarations import, and what those import in turn.
  const dependencies: FetchedPackage[] = [];
  const skipped = new Set<string>();
  const taken = new Set<string>([main.pkg.name, mainSource.typingsFor ?? ""]);
  let wanted: { dependency: string; subpaths: string[]; from: Json }[] = [...main.bare].map(([dependency, subpaths]) => ({
    dependency,
    subpaths,
    from: JSON.parse(main.pkg.files["package.json"]) as Json,
  }));
  while (wanted.length > 0 && !session.capped) {
    const level = wanted;
    wanted = [];
    for (const { dependency, subpaths, from } of level) {
      if (taken.has(dependency) || taken.has(typesPackageName(dependency))) continue;
      taken.add(dependency);
      if (session.packages.size >= session.limits.maxPackages) {
        session.capped = true;
        break;
      }
      const found = await findTypings(session, dependency, declaredRange(from, dependency));
      if (!found) {
        skipped.add(dependency);
        continue;
      }
      const roots = new Set<string>([found.entry]);
      for (const subpath of subpaths) {
        const sub = findDeclaration(resolveRelative("", subpath), (p) => found.listing.paths.has(p));
        if (sub) roots.add(sub);
      }
      const fetched = await fetchPackage(session, found, [...roots]);
      taken.add(fetched.pkg.name);
      session.packages.set(fetched.pkg.name, fetched.pkg);
      dependencies.push(fetched.pkg);
      for (const [next, nextSubpaths] of fetched.bare) {
        wanted.push({ dependency: next, subpaths: nextSubpaths, from: JSON.parse(fetched.pkg.files["package.json"]) as Json });
      }
    }
  }

  const notes = [...session.notes];
  if (skipped.size > 0) {
    notes.push(
      `No typings were found for ${[...skipped].join(", ")}. References to ${skipped.size === 1 ? "it" : "them"} stay unresolved.`,
    );
  }
  if (session.capped) {
    notes.push(
      `The fetch stopped at its limit (${session.limits.maxFiles} files, ${Math.round(session.limits.maxBytes / 1048576)} MB or ${session.limits.maxPackages} packages), so some imports stay unresolved. ` +
        "For a package this large, download its typings and use the Files mode, or run the command line.",
    );
  }
  return { main: main.pkg, dependencies, notes, fileCount: session.files, bytes: session.bytes };
}
