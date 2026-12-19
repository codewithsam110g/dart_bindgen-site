// Drives the Generator page in headless Chrome through the DevTools protocol, so
// the checks that need a real browser (a module worker, drag and drop, the
// clipboard-free share link, the network fetch) can be repeated. Chrome's plain
// --dump-dom cannot wait for a worker, which is why this polls the page instead.
//
//   Start Chrome yourself, with a throwaway profile, for example:
//     "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
//       --no-first-run --user-data-dir=/tmp/gen1-chrome --remote-debugging-port=9333 about:blank
//   Then, with the site served (pnpm dev or pnpm preview):
//     node scripts/generator-e2e.mjs --port 9333 --site http://127.0.0.1:4321 \
//       --fixture /tmp/gen1-fixture --shots /tmp/gen1-shots [--only editor,files,npm,share,shots]
//
// --fixture is a folder holding leaflet-app/, a project with leaflet.d.ts and
// node_modules/@types/geojson, which the files scenario drops onto the page.
// Scenarios print what they saw, and the process exits non-zero when one fails.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values: options } = parseArgs({
  options: {
    port: { type: "string", default: "9333" },
    site: { type: "string", default: "http://127.0.0.1:4321" },
    fixture: { type: "string", default: "/tmp/gen1-fixture" },
    shots: { type: "string", default: "/tmp/gen1-shots" },
    only: { type: "string", default: "editor,files,npm,share,ui,shots" },
  },
});
const scenarios = options.only.split(",");
const base = `http://127.0.0.1:${options.port}`;

// -- A minimal DevTools client ------------------------------------------------

async function openPage(url) {
  const target = await (await fetch(`${base}/json/new?about:blank`, { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 0;
  const waiting = new Map();
  const log = [];
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && waiting.has(message.id)) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(`${message.error.message}`));
      else resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      log.push(`exception: ${message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text}`);
    } else if (message.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(message.params.type)) {
      log.push(`console.${message.params.type}: ${message.params.args.map((a) => a.value ?? a.description).join(" ")}`);
    } else if (message.method === "Network.requestWillBeSent") {
      requests.push(message.params.request.url);
    }
  };
  const requests = [];
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      waiting.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("DOM.enable");

  const page = {
    log,
    requests,
    send,
    async eval(expression) {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    },
    async waitFor(expression, timeoutMs = 60000, label = expression) {
      const deadline = Date.now() + timeoutMs;
      let last;
      while (Date.now() < deadline) {
        last = await page.eval(`(() => { try { return (${expression}) } catch (e) { return false } })()`);
        if (last) return last;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      throw new Error(`timed out after ${timeoutMs} ms waiting for: ${label}`);
    },
    async goto(address) {
      await send("Page.navigate", { url: address });
      await page.waitFor('document.readyState === "complete"', 30000, "page load");
    },
    async viewport(width, height, scale = 1) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
    },
    async colorScheme(scheme) {
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    },
    async screenshot(path, { fullPage = false } = {}) {
      const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: fullPage });
      const { writeFileSync } = await import("node:fs");
      writeFileSync(path, Buffer.from(data, "base64"));
      return path;
    },
    async click(selector) {
      await page.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
    },
    async close() {
      socket.close();
      await fetch(`${base}/json/close/${target.id}`).catch(() => undefined);
    },
  };
  if (url) await page.goto(url);
  return page;
}

// -- Helpers for what the page exposes -------------------------------------------

const root = '[data-gen-root]';
const state = `document.querySelector('${root}').dataset`;
const outputText = `document.querySelector('[data-gen="out-code"]').textContent`;
const results = [];

async function scenario(name, run) {
  if (!scenarios.includes(name.split(":")[0])) return;
  const started = Date.now();
  try {
    const detail = await run();
    results.push({ name, ok: true });
    console.log(`PASS ${name} (${Date.now() - started} ms)${detail ? `\n${detail}` : ""}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

// Requests to anywhere but the site itself, as host names.
function outsideHosts(page) {
  const own = new URL(options.site).origin;
  return [...new Set(page.requests.filter((u) => /^https?:/.test(u) && new URL(u).origin !== own).map((u) => new URL(u).host))];
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function snapshot(page) {
  return page.eval(`({
    state: ${state}.state, mode: ${state}.mode, files: ${state}.files, warnings: ${state}.warnings, errors: ${state}.errors,
    unresolved: ${state}.unresolved, ms: ${state}.ms,
    status: document.querySelector('[data-gen="status"]').textContent.trim(),
    outName: document.querySelector('[data-gen="out-name"]').textContent,
    fileList: [...document.querySelectorAll('[data-gen="out-list"] .gen-file span:first-child')].map((s) => s.textContent),
  })`);
}

async function waitDone(page, previous = "") {
  await page.waitFor(`${state}.state === "done" && ${outputText}.length > 0 && ${outputText} !== ${JSON.stringify(previous)}`, 60000, "generation to finish");
}

// -- Scenarios -------------------------------------------------------------------------

await scenario("editor", async () => {
  const page = await openPage();
  const notes = [];
  try {
    const started = Date.now();
    await page.goto(`${options.site}/generator`);
    await page.waitFor(`${state}.state === "loading" || ${state}.state === "ready" || ${state}.state === "done"`, 10000);
    await waitDone(page);
    notes.push(`first result after ${Date.now() - started} ms (worker load ${await page.eval(`${state}.loadMs`)} ms in the worker)`);
    const interop = await snapshot(page);
    const interopText = await page.eval(outputText);
    assert(interopText.includes("dart:js_interop"), "js_interop output does not import dart:js_interop");
    assert(interopText.includes("latLngToCell"), "js_interop output lacks latLngToCell");
    assert(interop.files === "1" && interop.outName === "h3.dart", `expected only h3.dart, saw ${interop.files} file(s), first ${interop.outName}`);
    notes.push(`js_interop: ${interop.status} First line of output: ${interopText.split("\n").find((l) => l.startsWith("import"))}`);

    await page.click('label[for="gen-target-package:js"]');
    await waitDone(page, interopText);
    const pjs = await snapshot(page);
    const pjsText = await page.eval(outputText);
    assert(pjsText.includes("package:js/js.dart") && pjsText.includes("latLngToCell"), "package:js output is wrong");
    notes.push(`package:js: ${pjs.status} Files: ${pjs.fileList.join(", ") || pjs.outName}. Imports: ${pjsText.split("\n").filter((l) => l.startsWith("import")).join(" | ")}`);

    // Typing regenerates, and a syntax error shows as an error with a line.
    await page.eval(`(() => { const t = document.querySelector('[data-gen="text"]'); t.value = t.value + "\\nexport declare function broken(: number;\\n"; t.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page.waitFor(`${state}.state === "failed"`, 20000, "a syntax error to fail the run");
    const failed = await snapshot(page);
    const diagnostic = await page.eval(`document.querySelector('.gen-diag-item')?.textContent`);
    assert(Number(failed.errors) >= 1 && /h3\.d\.ts:\d+/.test(diagnostic), `expected an error with a line, saw: ${diagnostic}`);
    notes.push(`syntax error: ${failed.status} First diagnostic: ${diagnostic}`);
    assert(page.log.length === 0, `page logged: ${page.log.join("; ")}`);
    assert(outsideHosts(page).length === 0, `the editor contacted ${outsideHosts(page)}`);
    notes.push("requests to other hosts while editing: none");
  } finally {
    await page.close();
  }
  return notes.map((n) => `  ${n}`).join("\n");
});

await scenario("files", async () => {
  const page = await openPage();
  const notes = [];
  try {
    await page.viewport(1440, 900);
    await page.goto(`${options.site}/generator`);
    await waitDone(page);
    // A real drop: the browser builds the DataTransfer from the paths on disk, so
    // webkitGetAsEntry walks the dropped folder as it would for a visitor.
    const dropped = join(options.fixture, "leaflet-app");
    const point = JSON.parse(await page.eval(`(() => { const r = document.querySelector('.gen-panes').getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + 100), y: Math.round(r.top + 100) }); })()`));
    const data = { items: [], files: [dropped], dragOperationsMask: 1 };
    await page.send("Input.dispatchDragEvent", { type: "dragEnter", ...point, data });
    await page.send("Input.dispatchDragEvent", { type: "dragOver", ...point, data });
    const veil = await page.eval(`getComputedStyle(document.querySelector('.gen-dropveil')).visibility`);
    await page.send("Input.dispatchDragEvent", { type: "drop", ...point, data });
    await page.waitFor(`${state}.mode === "files" && ${state}.state === "done" && ${state}.reading === undefined`, 60000, "the dropped folder to generate");
    const dropResult = await snapshot(page);
    const summary = await page.eval(`document.querySelector('[data-gen="files-summary"]').textContent`);
    const outputFiles = dropResult.fileList;
    assert(veil === "visible", `the drop veil was ${veil} while dragging`);
    assert(dropResult.unresolved === "0", `expected 0 unresolved references, saw ${dropResult.unresolved}`);
    assert(outputFiles.some((f) => f.includes("geojson")), `no geojson file in the output: ${outputFiles}`);
    assert(/1 declaration file to generate from, 1 file from node_modules/.test(summary), `summary: ${summary}`);
    notes.push(`dropped ${dropped}: ${summary}`);
    notes.push(`${dropResult.status}`);
    notes.push(`output files: ${outputFiles.join(", ")}; unresolved references: ${dropResult.unresolved}`);

    // The same project without its node_modules leaves geojson unresolved, and says so.
    await page.click('[data-gen="files-clear"]');
    await page.waitFor(`${state}.state === "empty"`, 10000, "the cleared state");
    notes.push(`after "Remove all files": ${(await snapshot(page)).status}`);

    // The project's own file alone, chosen with the file picker: geojson cannot resolve.
    const { root: documentNode } = await page.send("DOM.getDocument", {});
    const picker = await page.send("DOM.querySelector", { nodeId: documentNode.nodeId, selector: '[data-gen="pick-files"]' });
    await page.send("DOM.setFileInputFiles", { nodeId: picker.nodeId, files: [join(dropped, "leaflet.d.ts")] });
    await page.waitFor(`${state}.state === "done" && ${state}.reading === undefined`, 60000, "the picked file to generate");
    const alone = await snapshot(page);
    assert(Number(alone.unresolved) > 0, `leaflet.d.ts alone should leave geojson unresolved, saw ${alone.unresolved}`);
    notes.push(`leaflet.d.ts alone (file picker): ${alone.status}`);

    // Then the node_modules folder, dropped on its own: it adds to what is there.
    const nodeModules = join(dropped, "node_modules");
    const dropData = { items: [], files: [nodeModules], dragOperationsMask: 1 };
    await page.send("Input.dispatchDragEvent", { type: "dragEnter", ...point, data: dropData });
    await page.send("Input.dispatchDragEvent", { type: "dragOver", ...point, data: dropData });
    await page.send("Input.dispatchDragEvent", { type: "drop", ...point, data: dropData });
    await page.waitFor(`${state}.unresolved === "0" && ${state}.state === "done"`, 60000, "geojson to resolve after node_modules is dropped");
    const added = await snapshot(page);
    notes.push(`then node_modules dropped on its own: ${added.status} Unresolved: ${added.unresolved}`);
    assert(page.log.length === 0, `page logged: ${page.log.join("; ")}`);
    assert(outsideHosts(page).length === 0, `files mode contacted ${outsideHosts(page)}`);
    notes.push("requests to other hosts while using files: none");
  } finally {
    await page.close();
  }
  return notes.map((n) => `  ${n}`).join("\n");
});

await scenario("npm", async () => {
  const page = await openPage();
  const notes = [];
  const fetchPackage = async (name) => {
    await page.eval(`(() => { const i = document.querySelector('[data-gen="npm-name"]'); i.value = ${JSON.stringify(name)}; document.querySelector('[data-gen="npm-form"]').requestSubmit(); })()`);
  };
  try {
    await page.viewport(1440, 900);
    await page.goto(`${options.site}/generator`);
    await waitDone(page);
    await page.click('label[for="gen-mode-npm"]');
    await page.waitFor(`${state}.mode === "npm"`, 5000, "npm mode");

    const started = Date.now();
    await fetchPackage("dayjs");
    await page.waitFor(`${state}.mode === "npm" && ${state}.state === "done" && ${state}.reading === undefined && ${outputText}.includes("dayjs")`, 60000, "dayjs to generate");
    const dayjs = await snapshot(page);
    const dayjsText = await page.eval(outputText);
    const fetched = await page.eval(`document.querySelector('[data-gen="npm-result"]').innerText`);
    assert(dayjs.outName.startsWith("dayjs/"), `output name ${dayjs.outName}`);
    assert(dayjsText.includes("dart:js_interop"), "dayjs output lacks dart:js_interop");
    notes.push(`dayjs fetched and generated in ${Date.now() - started} ms: ${dayjs.status}`);
    notes.push(`output files: ${dayjs.fileList.join(", ")}`);
    notes.push(`fetched list: ${fetched.replaceAll("\n", " | ")}`);

    // A package without declarations of its own falls back to @types and brings geojson with it.
    const leafletStarted = Date.now();
    await fetchPackage("leaflet");
    await page.waitFor(`${state}.state === "done" && ${state}.reading === undefined && ${outputText}.includes("LatLng")`, 90000, "leaflet to generate");
    const leaflet = await snapshot(page);
    const leafletFetched = await page.eval(`document.querySelector('[data-gen="npm-result"]').innerText`);
    assert(leaflet.fileList.some((f) => f.includes("geojson")), `no geojson in ${leaflet.fileList}`);
    assert(leaflet.unresolved === "0", `leaflet left ${leaflet.unresolved} unresolved`);
    notes.push(`leaflet fetched and generated in ${Date.now() - leafletStarted} ms: ${leaflet.status}`);
    notes.push(`output files: ${leaflet.fileList.join(", ")}`);
    notes.push(`fetched list: ${leafletFetched.replaceAll("\n", " | ")}`);

    // Errors say what went wrong.
    await fetchPackage("zzz-no-such-package-1");
    await page.waitFor(`!document.querySelector('[data-gen="npm-error"]').hidden`, 30000, "an error for an unknown package");
    const missing = await page.eval(`document.querySelector('[data-gen="npm-error"]').textContent`);
    assert(/no npm package called/.test(missing), missing);
    notes.push(`unknown package: ${missing}`);
    await fetchPackage("not a name");
    await page.waitFor(`document.querySelector('[data-gen="npm-error"]').textContent.includes("not an npm package name")`, 5000, "an error for an invalid name");
    notes.push(`invalid name: ${await page.eval(`document.querySelector('[data-gen="npm-error"]').textContent`)}`);

    const hosts = outsideHosts(page);
    assert(hosts.every((h) => ["data.jsdelivr.com", "cdn.jsdelivr.net"].includes(h)), `unexpected hosts: ${hosts}`);
    notes.push(`hosts contacted: ${hosts.join(", ")}`);
    assert(page.log.length === 0, `page logged: ${page.log.join("; ")}`);
  } finally {
    await page.close();
  }
  return notes.map((n) => `  ${n}`).join("\n");
});

await scenario("share", async () => {
  const page = await openPage();
  const notes = [];
  let link;
  const declarations = [
    "// shared by the e2e check: ünïcode and a long line " + "x".repeat(300),
    "export declare class Sharedwidget { size: number; grow(by: number): Sharedwidget }",
    "export declare function sharedhelper(w: Sharedwidget): string;",
  ].join("\n");
  try {
    await page.goto(`${options.site}/generator`);
    await waitDone(page);
    await page.eval(`(() => {
      const t = document.querySelector('[data-gen="text"]'); t.value = ${JSON.stringify(declarations)}; t.dispatchEvent(new Event("input", { bubbles: true }));
      const n = document.querySelector('[data-gen="file-name"]'); n.value = "widgets.d.ts"; n.dispatchEvent(new Event("input", { bubbles: true }));
      const r = document.querySelector('[data-gen="js-root"]'); r.value = "WIDGETS"; r.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await page.click('label[for="gen-target-package:js"]');
    await page.waitFor(`${outputText}.includes("Sharedwidget") && ${outputText}.includes("package:js") && ${outputText}.includes("WIDGETS")`, 20000, "the edited declarations to generate");
    assert(await page.eval(`!document.querySelector('[data-gen="share"]').hidden`), "the Copy link button is hidden");
    await page.click('[data-gen="share"]');
    await page.waitFor(`location.hash.startsWith("#s=")`, 5000, "the link to be written to the address");
    link = await page.eval("location.href");
    notes.push(`link: ${link.length} characters for ${declarations.length} characters of declarations; starts ${link.slice(0, 60)}...`);
  } finally {
    await page.close();
  }
  // A fresh page, as a visitor who was sent the link.
  const restored = await openPage();
  try {
    await restored.goto(link);
    await restored.waitFor(`${state}.state === "done" && ${outputText}.includes("Sharedwidget")`, 30000, "the shared editor to generate");
    const values = await restored.eval(`({
      text: document.querySelector('[data-gen="text"]').value,
      name: document.querySelector('[data-gen="file-name"]').value,
      jsRoot: document.querySelector('[data-gen="js-root"]').value,
      target: document.querySelector('input[name="gen-target"]:checked').value,
      outName: document.querySelector('[data-gen="out-name"]').textContent,
    })`);
    assert(values.text === declarations, "the restored text differs from what was shared");
    assert(values.name === "widgets.d.ts" && values.jsRoot === "WIDGETS" && values.target === "package:js", `options: ${JSON.stringify(values)}`);
    assert(values.outName === "widgets.dart", `output name ${values.outName}`);
    const text = await restored.eval(outputText);
    assert(text.includes("package:js/js.dart") && text.includes("WIDGETS."), "the restored output does not use package:js and the JS root");
    notes.push(`restored: file ${values.name}, output ${values.target}, JS root ${values.jsRoot}, ${values.text.length} characters of text, output ${values.outName}`);

    // Editing after a restore drops the fragment, so a reload shows the edit and not the old link.
    await restored.eval(`(() => { const t = document.querySelector('[data-gen="text"]'); t.value += "\\n// edited"; t.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    assert((await restored.eval("location.hash")) === "", "the fragment stayed after an edit");
    notes.push("editing after a restore clears the fragment");
  } finally {
    await restored.close();
  }
  // A damaged link says so and shows the example.
  const damaged = await openPage();
  try {
    await damaged.goto(`${options.site}/generator#s=AAAA`);
    await damaged.waitFor(`${state}.state === "done"`, 30000, "the example after a damaged link");
    const status = await damaged.eval(`document.querySelector('[data-gen="status"]').textContent`);
    const name = await damaged.eval(`document.querySelector('[data-gen="file-name"]').value`);
    const notice = await damaged.eval(`document.querySelector('[data-gen="notice"]').hidden ? "" : document.querySelector('[data-gen="notice"]').textContent`);
    notes.push(`damaged link: file ${name}, notice: "${notice}", status: ${status}`);
    assert(/damaged|cut off/.test(notice), "the page did not say the link was damaged");
    assert(name === "h3.d.ts", "the example was not shown for a damaged link");
  } finally {
    await damaged.close();
  }
  return notes.map((n) => `  ${n}`).join("\n");
});

// Keyboard use, the file list, per-file download and the zip, and the dimmed output after an error.
await scenario("ui", async () => {
  const { unzipSync, strFromU8 } = await import("fflate");
  const page = await openPage();
  const notes = [];
  const key = async (name, code, keyCode) => {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code, windowsVirtualKeyCode: keyCode });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: keyCode });
  };
  try {
    await page.viewport(1440, 900);
    await page.goto(`${options.site}/generator`);
    await waitDone(page);

    // Tab writes two spaces; Escape then Tab leaves the editor.
    await page.eval(`(() => { const t = document.querySelector('[data-gen="text"]'); t.focus(); t.setSelectionRange(0, 0); })()`);
    await key("Tab", "Tab", 9);
    const afterTab = await page.eval(`({ start: document.querySelector('[data-gen="text"]').value.slice(0, 14), focused: document.activeElement?.dataset?.gen })`);
    assert(afterTab.start === "  // Trimmed f" && afterTab.focused === "text", `Tab: ${JSON.stringify(afterTab)}`);
    await key("Escape", "Escape", 27);
    await key("Tab", "Tab", 9);
    const afterEscape = await page.eval(`({ focused: document.activeElement?.dataset?.gen ?? document.activeElement?.tagName, same: document.querySelector('[data-gen="text"]').value.slice(0, 4) })`);
    assert(afterEscape.focused !== "text" && afterEscape.same === "  //", `Esc then Tab: ${JSON.stringify(afterEscape)}`);
    notes.push(`Tab inserted two spaces and kept focus; Esc then Tab moved focus to: ${afterEscape.focused}`);
    // The first keystroke's edit regenerates; wait for it so later steps see one steady state.
    await page.waitFor(`${state}.state === "done"`, 20000);

    // Copy puts the shown file on the clipboard.
    await page.send("Browser.grantPermissions", { origin: new URL(options.site).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    await page.eval(`document.querySelector('[data-gen="out-view"]').focus()`);
    await page.click('[data-gen="copy"]');
    await page.waitFor(`document.querySelector('[data-gen="copy"]').textContent !== "Copy"`, 5000, "the Copy button to answer");
    const copied = await page.eval(`document.querySelector('[data-gen="copy"]').textContent`);
    const clipboard = await page.eval(`navigator.clipboard.readText().catch((e) => "unreadable: " + e.message)`);
    assert(copied === "Copied" && clipboard === (await page.eval(outputText)), `Copy: button says ${copied}; clipboard holds ${clipboard.slice(0, 60)}`);
    notes.push(`Copy: the button said "${copied}" and the clipboard held the ${clipboard.length}-character file`);

    // A failing edit keeps the last good Dart, dimmed, and turns off copy and download.
    await page.eval(`(() => { const t = document.querySelector('[data-gen="text"]'); t.value += "\\nexport declare function broken(: number;\\n"; t.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page.waitFor(`${state}.state === "failed"`, 20000, "failure");
    const stale = await page.eval(`({ stale: document.querySelector('[data-gen="out-view"]').dataset.stale, copy: document.querySelector('[data-gen="copy"]').disabled, zip: document.querySelector('[data-gen="zip"]').disabled, text: ${outputText}.includes("latLngToCell"), status: document.querySelector('[data-gen="status"]').textContent })`);
    assert(stale.stale === "true" && stale.copy && stale.zip && stale.text, `stale output: ${JSON.stringify(stale)}`);
    notes.push(`after an error: ${stale.status}`);
    // Clicking the location of the error puts the cursor on that line.
    await page.click(".gen-diag-item .gen-link");
    const line = await page.eval(`(() => { const t = document.querySelector('[data-gen="text"]'); return t.value.slice(0, t.selectionStart).split("\\n").length; })()`);
    assert(line === 24, `the jump landed on line ${line}`);
    notes.push(`clicking the diagnostic selected line ${line}`);

    // Files mode with three output files: choose one, download it, download the zip.
    const point = JSON.parse(await page.eval(`(() => { const r = document.querySelector('.gen-panes').getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + 60), y: Math.round(r.top + 60) }); })()`));
    const data = { items: [], files: [join(options.fixture, "leaflet-app")], dragOperationsMask: 1 };
    for (const type of ["dragEnter", "dragOver", "drop"]) await page.send("Input.dispatchDragEvent", { type, ...point, data });
    await page.waitFor(`${state}.mode === "files" && ${state}.state === "done" && ${state}.reading === undefined`, 60000, "files to generate");
    await page.eval(`(() => { window.__saved = []; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__saved.push({ name: this.download, url: this.href }); }; })()`);
    await page.eval(`[...document.querySelectorAll('.gen-file')].find((b) => b.textContent.includes("geojson")).click()`);
    assert((await page.eval(`document.querySelector('[data-gen="out-name"]').textContent`)) === "node_modules/@types/geojson/index.dart", "the file list did not select the geojson file");
    await page.click('[data-gen="download"]');
    await page.click('[data-gen="zip"]');
    await page.waitFor(`window.__saved.length === 2`, 15000, "two downloads");
    const bytes = async (index) => Buffer.from(await page.eval(`(async () => { const s = window.__saved[${index}]; const b = new Uint8Array(await (await fetch(s.url)).arrayBuffer()); let t = ""; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t); })()`), "base64");
    const saved = await page.eval(`window.__saved.map((s) => s.name)`);
    const single = (await bytes(0)).toString("utf8");
    const archive = unzipSync(new Uint8Array(await bytes(1)));
    const names = Object.keys(archive).sort();
    assert(saved[0] === "index.dart" && single.includes("GeoJSON") , `single download: ${saved[0]}`);
    assert(saved[1] === "dart-bindings.zip" && names.length === 3, `zip: ${saved[1]} ${names}`);
    assert(strFromU8(archive["leaflet.dart"]).includes("LatLng"), "the zip's leaflet.dart is wrong");
    notes.push(`download: ${saved[0]} (${single.length} characters); zip ${saved[1]} holds ${names.join(", ")}`);
    assert(page.log.length === 0, `page logged: ${page.log.join("; ")}`);
  } finally {
    await page.close();
  }
  return notes.map((n) => `  ${n}`).join("\n");
});

// Screenshots at desktop and phone width, in both colour schemes, of each mode with real
// content. The phone width is 390 CSS pixels through the protocol's device emulation (the
// layout viewport really is 390 wide, so the page's media queries answer as on a phone);
// each shot also records whether the page scrolls sideways.
await scenario("shots", async () => {
  mkdirSync(options.shots, { recursive: true });
  const written = [];
  const widths = [
    { name: "desktop", width: 1440, height: 900, mobile: false },
    { name: "phone", width: 390, height: 844, mobile: true },
  ];
  for (const scheme of ["light", "dark"]) {
    for (const size of widths) {
      const page = await openPage();
      try {
        await page.colorScheme(scheme);
        await page.send("Emulation.setDeviceMetricsOverride", { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: size.mobile });
        await page.goto(`${options.site}/generator`);
        await waitDone(page);
        const check = async (label, { fullPage = true } = {}) => {
          const metrics = await page.eval(`({ inner: innerWidth, client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })`);
          assert(metrics.scroll <= metrics.client, `${size.name} ${scheme} ${label}: the page scrolls sideways (${metrics.scroll} > ${metrics.client})`);
          assert(size.mobile ? metrics.inner === size.width : true, `${size.name}: viewport is ${metrics.inner}, not ${size.width}`);
          const file = join(options.shots, `${label}-${size.name}-${scheme}.png`);
          await page.screenshot(file, { fullPage });
          written.push(`${file} (${metrics.client}x${metrics.height}, scrollWidth ${metrics.scroll})`);
        };
        // Editor with the example.
        await check("1-editor");
        // Editor with a syntax error, to see the diagnostics list.
        await page.eval(`(() => { const t = document.querySelector('[data-gen="text"]'); t.value += "\\nexport declare function broken(: number;\\n"; t.dispatchEvent(new Event("input", { bubbles: true })); })()`);
        await page.waitFor(`${state}.state === "failed"`, 20000, "a failed run");
        await check("2-editor-error");
        // Files: the Leaflet project.
        await page.goto(`${options.site}/generator`);
        await waitDone(page);
        const point = JSON.parse(await page.eval(`(() => { const r = document.querySelector('.gen-panes').getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + 60), y: Math.round(r.top + 60) }); })()`));
        const data = { items: [], files: [join(options.fixture, "leaflet-app")], dragOperationsMask: 1 };
        for (const type of ["dragEnter", "dragOver", "drop"]) await page.send("Input.dispatchDragEvent", { type, ...point, data });
        await page.waitFor(`${state}.mode === "files" && ${state}.state === "done" && ${state}.reading === undefined`, 60000, "files to generate");
        await check("3-files");
        // npm: Leaflet through its @types package.
        await page.click('label[for="gen-mode-npm"]');
        await page.eval(`(() => { document.querySelector('[data-gen="npm-name"]').value = "leaflet"; document.querySelector('[data-gen="npm-form"]').requestSubmit(); })()`);
        await page.waitFor(`${state}.mode === "npm" && ${state}.state === "done" && ${outputText}.includes("LatLng")`, 90000, "leaflet from npm");
        await check("4-npm");
        // The npm mode before anything is fetched, and a failed fetch.
        await page.goto(`${options.site}/generator`);
        await waitDone(page);
        await page.click('label[for="gen-mode-npm"]');
        await page.eval(`(() => { document.querySelector('[data-gen="npm-name"]').value = "zzz-no-such-package-1"; document.querySelector('[data-gen="npm-form"]').requestSubmit(); })()`);
        await page.waitFor(`!document.querySelector('[data-gen="npm-error"]').hidden`, 30000, "an error");
        await check("5-npm-error", { fullPage: false });
      } finally {
        await page.close();
      }
    }
  }
  return written.map((w) => `  ${w}`).join("\n");
});

console.log(`\n${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
