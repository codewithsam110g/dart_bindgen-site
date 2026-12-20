// Starts a demo on its page: reads the manifest the demo build wrote, loads the
// pinned JavaScript library from this site (checked against the hash in the
// manifest), then starts the Dart program as WebAssembly (dart2wasm) when the
// browser supports it and as JavaScript (dart2js) when it does not.
//
// The page is marked with data-state: loading, running, missing (the demo was
// not built) or failed. The status text names the compiler that is running.

interface FileInfo {
  path: string;
  bytes: number;
  brotli: number;
  sha384: string;
}
interface Manifest {
  library: { package: string; version: string; global: string; files: FileInfo[] };
  bindings: { files: { path: string; lines: number }[] };
  builds: {
    js: { files: FileInfo[]; brotli: number };
    wasm: { files: FileInfo[]; brotli: number; probes: number[][] } | null;
  };
}
type Compiler = "wasm" | "js";

const root = document.querySelector<HTMLElement>("[data-demo-root]")!;
const id = root.dataset.demoId!;
const base = `/demos/${id}/`;
const part = (name: string) => root.querySelector<HTMLElement>(`[data-demo="${name}"]`);

function say(text: string) {
  const status = part("status");
  if (status) status.textContent = text;
}

function stop(state: "missing" | "failed", message: string) {
  root.dataset.state = state;
  const problem = part("problem");
  if (problem) {
    problem.textContent = message;
    problem.hidden = false;
  }
  say("");
  const compiler = part("compiler");
  if (compiler) compiler.textContent = "The demo did not start.";
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;

// A classic script, checked against the manifest's hash, so a stale or altered copy is refused.
function loadScript(file: FileInfo): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = base + file.path;
    script.integrity = file.sha384;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`${file.path} did not load, or did not match its hash`));
    document.head.append(script);
  });
}

// The same two checks dart2wasm's own main.support.js makes: WebAssembly garbage
// collection and the second feature the module uses. The bytes are in the manifest.
function wasmSupported(manifest: Manifest): boolean {
  const wasm = manifest.builds.wasm;
  if (!wasm || typeof WebAssembly !== "object") return false;
  try {
    return wasm.probes.every((bytes) => WebAssembly.validate(new Uint8Array(bytes)));
  } catch {
    return false;
  }
}

function chooseCompiler(manifest: Manifest): { compiler: Compiler; forced: boolean } {
  const wanted = new URLSearchParams(location.search).get("compiler");
  if (wanted === "js") return { compiler: "js", forced: true };
  if (wanted === "wasm") return { compiler: "wasm", forced: true };
  return { compiler: wasmSupported(manifest) ? "wasm" : "js", forced: false };
}

// Resolves once main() has run. Rejects with phase "load" when the browser cannot compile
// or instantiate the module (nothing has run, so the caller may start dart2js instead)
// and with phase "main" when main() itself threw (running main again would draw twice).
class StartError extends Error {
  constructor(
    message: string,
    readonly phase: "load" | "main",
  ) {
    super(message);
  }
}

function startWasm(manifest: Manifest): Promise<void> {
  const files = manifest.builds.wasm!.files;
  const module = files.find((file) => file.path.endsWith(".wasm"))!;
  const loader = files.find((file) => file.path.endsWith(".mjs"))!;
  return new Promise((resolve, reject) => {
    document.addEventListener("demo:wasm-started", () => resolve(), { once: true });
    document.addEventListener(
      "demo:wasm-failed",
      (event) => {
        const { phase, message } = (event as CustomEvent<{ phase: "load" | "main"; message: string }>).detail;
        reject(new StartError(message, phase));
      },
      { once: true },
    );
    const script = document.createElement("script");
    script.type = "module";
    const query = new URLSearchParams({ dir: base, loader: loader.path, module: module.path, integrity: module.sha384 });
    script.src = `/demo-wasm-start.mjs?${query}`;
    script.onerror = () => reject(new StartError("the WebAssembly starter did not load", "load"));
    document.head.append(script);
  });
}

async function startJs(manifest: Manifest): Promise<void> {
  await loadScript(manifest.builds.js.files[0]);
}

function describe(manifest: Manifest, compiler: Compiler, fellBack: boolean) {
  const dart = manifest.builds[compiler]!;
  const library = manifest.library.files.reduce((sum, file) => sum + file.brotli, 0);
  const name = compiler === "wasm" ? "dart2wasm, to WebAssembly" : "dart2js, to JavaScript";
  const other = compiler === "wasm" ? "js" : "wasm";
  const element = part("compiler");
  if (element) {
    element.textContent = "";
    const lead = document.createElement("span");
    lead.textContent =
      `${name}. The program is about ${kb(dart.brotli)} compressed and ${manifest.library.package} ` +
      `about ${kb(library)}.${fellBack ? " This browser could not run the WebAssembly build, so it runs the JavaScript one." : ""}`;
    element.append(lead);
    if (manifest.builds[other]) {
      const link = document.createElement("a");
      link.href = `?compiler=${other}`;
      link.textContent = other === "wasm" ? "Run the dart2wasm build instead" : "Run the dart2js build instead";
      element.append(" ", link, ".");
    }
  }
  say(`Running, compiled with ${compiler === "wasm" ? "dart2wasm" : "dart2js"}.`);
  const bindingsSize = part("bindings-size");
  if (bindingsSize && manifest.bindings.files[0]) {
    bindingsSize.textContent = `, ${manifest.bindings.files[0].lines.toLocaleString("en")} lines`;
  }
}

async function main() {
  let manifest: Manifest;
  try {
    const response = await fetch(`${base}manifest.json`, { cache: "no-cache" });
    if (!response.ok) throw new Error(String(response.status));
    manifest = await response.json();
  } catch {
    stop("missing", "This demo has not been built. In the site repository, run pnpm demos:build, then reload the page.");
    return;
  }

  try {
    say("Loading the library.");
    for (const file of manifest.library.files) await loadScript(file);
    if (!(manifest.library.global in globalThis)) {
      throw new Error(`${manifest.library.package} loaded, but it did not define ${manifest.library.global}`);
    }
  } catch (error) {
    stop("failed", `The JavaScript library could not be loaded: ${(error as Error).message}.`);
    return;
  }

  const { compiler, forced } = chooseCompiler(manifest);
  if (!manifest.builds[compiler]) {
    stop("failed", `This demo was not built with ${compiler === "wasm" ? "dart2wasm" : "dart2js"}.`);
    return;
  }
  say(`Starting the Dart program (${compiler === "wasm" ? "dart2wasm" : "dart2js"}).`);
  let used: Compiler = compiler;
  let fellBack = false;
  try {
    if (compiler === "wasm") {
      try {
        await startWasm(manifest);
      } catch (error) {
        // A browser without WebAssembly garbage collection fails here, before main runs.
        // A failure inside main is not retried: running main twice would draw twice.
        if (forced || (error as StartError).phase === "main") throw error;
        console.warn("dart2wasm build did not start, using dart2js:", error);
        used = "js";
        fellBack = true;
        await startJs(manifest);
      }
    } else {
      await startJs(manifest);
    }
  } catch (error) {
    stop("failed", `The Dart program did not start: ${(error as Error).message}`);
    return;
  }
  root.dataset.state = "running";
  root.dataset.compiler = used;
  describe(manifest, used, fellBack);
}

void main();
