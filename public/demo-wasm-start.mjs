// Starts a dart2wasm demo. src/scripts/demos/run.ts loads this file as a module
// script and passes the demo's folder, its two files and the module's hash in the
// query. It is a plain file in public/ so that the import() below is the browser's
// own: the site's bundler would rewrite it, and could not rewrite a file that only
// exists after the demo build.
//
// It reports through two events on document:
//   demo:wasm-started  the program's main() ran
//   demo:wasm-failed   detail.phase is "load" (the browser could not compile or
//                      instantiate the module; nothing ran) or "main" (main() threw)
const query = new URL(import.meta.url).searchParams;
const dir = query.get("dir");
const report = (type, detail) => document.dispatchEvent(new CustomEvent(type, { detail }));

let instance;
try {
  const { compileStreaming } = await import(`${dir}${query.get("loader")}`);
  const app = await compileStreaming(fetch(`${dir}${query.get("module")}`, { integrity: query.get("integrity") }));
  instance = await app.instantiate({});
} catch (error) {
  report("demo:wasm-failed", { phase: "load", message: String(error?.message ?? error) });
}
if (instance) {
  try {
    instance.invokeMain();
    report("demo:wasm-started", {});
  } catch (error) {
    report("demo:wasm-failed", { phase: "main", message: String(error?.message ?? error) });
  }
}
