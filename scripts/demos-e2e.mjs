// Drives the demo pages in headless Chrome through the DevTools protocol: each
// demo runs under both compilers, falls back to dart2js when the browser cannot run
// WebAssembly, makes no request outside the site, and is photographed at desktop
// and phone widths in light and dark.
//
//   Start Chrome yourself, with a throwaway profile, for example (the autoplay flag lets the
//   sound demos start their audio without a real click):
//     "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
//       --no-first-run --autoplay-policy=no-user-gesture-required --user-data-dir=/tmp/demo1-chrome \
//       --remote-debugging-port=9444 about:blank
//   Build the demos (pnpm demos:build) and serve the site (pnpm dev or pnpm preview), then:
//     node scripts/demos-e2e.mjs --port 9444 --site http://127.0.0.1:4321 --shots /tmp/demo1-shots \
//       [--demo peg-drop,sort-race] [--only run,fallback,shots]
//
// With --only pictures it takes the pictures that the Demos page and the home page show, from the
// real toys while they are being played, and writes them to src/assets/demos/<id>.webp. They are
// committed, so this runs when a toy looks different.
//
// Each demo has a check.mjs next to its demo.json. It exports `ready` (a JavaScript expression that
// is true once the demo's own controls are live), `interact(page)` (puts the demo in a state worth
// photographing; `settle` is how many milliseconds to wait before the photograph, 1500 by default) and `check(page)` (uses the demo and throws when it does not behave; it returns a
// sentence about what it saw).
//
// Scenarios print what they saw, and the process exits non-zero when one fails.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { values: options } = parseArgs({
  options: {
    port: { type: "string", default: "9444" },
    site: { type: "string", default: "http://127.0.0.1:4321" },
    shots: { type: "string", default: "/tmp/demo1-shots" },
    demo: { type: "string", default: "all" },
    only: { type: "string", default: "run,fallback,shots" },
  },
});
const scenarios = options.only.split(",");
const base = `http://127.0.0.1:${options.port}`;
const demoUrl = (id, query = "") => `${options.site}/demos/${id}${query}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// -- A minimal DevTools client ------------------------------------------------

async function openPage({ beforeLoad } = {}) {
  const target = await (await fetch(`${base}/json/new?about:blank`, { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 0;
  const waiting = new Map();
  const log = [];
  const requests = [];
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && waiting.has(message.id)) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      log.push(`exception: ${message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text}`);
    } else if (message.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(message.params.type)) {
      log.push(`console.${message.params.type}: ${message.params.args.map((a) => a.value ?? a.description).join(" ")}`);
    } else if (message.method === "Network.requestWillBeSent") {
      requests.push(message.params.request.url);
    } else if (message.method === "Network.responseReceived" && message.params.response.status >= 400) {
      log.push(`http ${message.params.response.status}: ${message.params.response.url}`);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      waiting.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  // A tab opened in the background gets no animation frames, and the physics would not advance.
  await send("Page.bringToFront");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  if (beforeLoad) await send("Page.addScriptToEvaluateOnNewDocument", { source: beforeLoad });

  const page = {
    log,
    requests,
    send,
    async eval(expression) {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    },
    async waitFor(expression, timeoutMs = 30000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = await page.eval(`(() => { try { return (${expression}) } catch (e) { return false } })()`);
        if (value) return value;
        await sleep(200);
      }
      throw new Error(`timed out after ${timeoutMs} ms waiting for: ${expression}`);
    },
    async goto(address) {
      await send("Page.navigate", { url: address });
      await page.waitFor('document.readyState === "complete"');
    },
    async viewport(width, height, mobile = false) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
    },
    async colorScheme(scheme) {
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    },
    async screenshot(path, { fullPage = false } = {}) {
      const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: fullPage });
      writeFileSync(path, Buffer.from(data, "base64"));
      return path;
    },
    // Trusted mouse input through the DevTools protocol, for libraries that ignore synthetic events.
    async mouse(type, x, y) {
      await send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    },
    async click(x, y) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await page.mouse("mousePressed", x, y);
      await page.mouse("mouseReleased", x, y);
    },
    async drag(x, y, toX, toY, steps = 8) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await page.mouse("mousePressed", x, y);
      for (let i = 1; i <= steps; i++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + ((toX - x) * i) / steps, y: y + ((toY - y) * i) / steps, button: "left", buttons: 1 });
      await page.mouse("mouseReleased", toX, toY);
    },
    async key(key) {
      await send("Input.dispatchKeyEvent", { type: "keyDown", key, text: key });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key });
    },
    // The element's box in page coordinates.
    async box(selector) {
      return page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })()`);
    },
    async close() {
      socket.close();
      await fetch(`${base}/json/close/${target.id}`).catch(() => undefined);
    },
  };
  return page;
}

// -- Helpers ---------------------------------------------------------------------

const root = "document.querySelector('[data-demo-root]')";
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

function problems(page) {
  const own = new URL(options.site).origin;
  const outside = [...new Set(page.requests.filter((url) => url.startsWith("http") && new URL(url).origin !== own))];
  return [...page.log.filter((line) => !line.includes("favicon")), ...outside.map((url) => `request outside the site: ${url}`)];
}

// Loads demos/<id>/check.mjs.
async function load(id) {
  const file = join(import.meta.dirname, "..", "demos", id, "check.mjs");
  if (!existsSync(file)) throw new Error(`demos/${id}/check.mjs is missing`);
  return import(pathToFileURL(file).href);
}

const all = readdirSync(join(import.meta.dirname, "..", "demos"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(import.meta.dirname, "..", "demos", entry.name, "demo.json")))
  .map((entry) => entry.name)
  .sort();
const ids = options.demo === "all" ? all : options.demo.split(",");
const helpers = { sleep };

async function started(page, id, query = "") {
  const demo = await load(id);
  await page.goto(demoUrl(id, query));
  await page.waitFor(`${root}.dataset.state === "running"`, 30000);
  await page.waitFor(demo.ready, 30000);
  return demo;
}

// -- Scenarios ---------------------------------------------------------------------

for (const id of ids) {
  for (const compiler of ["wasm", "js"]) {
    await scenario(`run:${id}:${compiler}`, async () => {
      const page = await openPage();
      try {
        await page.viewport(1280, 900);
        const demo = await started(page, id, `?compiler=${compiler}`);
        const used = await page.eval(`${root}.dataset.compiler`);
        if (used !== compiler) throw new Error(`asked for ${compiler}, got ${used}`);
        const saw = await demo.check(page, helpers);
        const extra = problems(page);
        if (extra.length) throw new Error(extra.join("; "));
        return `  ${compiler}: ${saw}; no errors, no outside requests`;
      } finally {
        await page.close();
      }
    });
  }

  await scenario(`fallback:${id}:no-wasm-gc`, async () => {
    // A browser without WebAssembly garbage collection: both feature probes fail.
    const page = await openPage({ beforeLoad: "WebAssembly.validate = () => false;" });
    try {
      await page.viewport(1280, 900);
      const demo = await started(page, id);
      const used = await page.eval(`${root}.dataset.compiler`);
      if (used !== "js") throw new Error(`expected the dart2js build, got ${used}`);
      const saw = await demo.check(page, helpers);
      const extra = problems(page);
      if (extra.length) throw new Error(extra.join("; "));
      return `  automatic choice was dart2js; ${saw}`;
    } finally {
      await page.close();
    }
  });

  await scenario(`fallback:${id}:wasm-fails`, async () => {
    // A browser that passes the probes but cannot compile the module.
    const page = await openPage({ beforeLoad: "WebAssembly.compileStreaming = () => Promise.reject(new TypeError('no'));" });
    try {
      await page.viewport(1280, 900);
      const demo = await started(page, id);
      const used = await page.eval(`${root}.dataset.compiler`);
      if (used !== "js") throw new Error(`expected the dart2js build, got ${used}`);
      const note = await page.eval("document.querySelector('[data-demo=compiler]').textContent");
      if (!/could not run the WebAssembly build/.test(note)) throw new Error(`the page does not say why: ${note}`);
      await demo.check(page, helpers);
      return "  compileStreaming rejected, so the page started dart2js and said so";
    } finally {
      await page.close();
    }
  });

  await scenario(`run:${id}:automatic`, async () => {
    const page = await openPage();
    try {
      await started(page, id);
      const used = await page.eval(`${root}.dataset.compiler`);
      const facts = await page.eval("document.querySelector('[data-demo=compiler]').textContent");
      return `  automatic choice: ${used}\n  "${facts}"`;
    } finally {
      await page.close();
    }
  });
}

// Chrome writes the WebP itself. The quality goes down until the file is small enough.
const pictures = join(import.meta.dirname, "..", "src", "assets", "demos");
const mostBytes = 40 * 1024;
for (const id of ids) {
  await scenario(`pictures:${id}`, async () => {
    const page = await openPage();
    try {
      await page.viewport(1440, 1000);
      await page.colorScheme("light");
      const demo = await started(page, id);
      await demo.interact(page, helpers);
      await sleep(demo.settle ?? 1500);
      const box = await page.eval("(() => { const r = document.querySelector('#stage').getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; })()");
      // The corners of the board are round on the page, and the page rounds the picture itself.
      const clip = { x: box.x + 4, y: box.y + 4, width: box.width - 8, height: box.height - 8, scale: 1 };
      const { data: png } = await page.send("Page.captureScreenshot", { format: "png", clip });
      const still = await page.eval(`(async () => {
        const image = new Image(); image.src = "data:image/png;base64,${png}"; await image.decode();
        const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
        canvas.getContext("2d").drawImage(image, 0, 0);
        for (let quality = 0.92; quality > 0.4; quality -= 0.06) {
          const data = canvas.toDataURL("image/webp", quality).split(",")[1];
          if (data.length * 0.75 < ${mostBytes}) return { data, quality, width: image.width, height: image.height };
        }
      })()`);
      if (!still) throw new Error("the picture does not fit in 40 KB");
      mkdirSync(pictures, { recursive: true });
      const bytes = Buffer.from(still.data, "base64");
      writeFileSync(join(pictures, `${id}.webp`), bytes);
      return `  ${still.width} by ${still.height}, ${(bytes.length / 1024).toFixed(1)} KB at quality ${still.quality.toFixed(2)}`;
    } finally {
      await page.close();
    }
  });
}

if (scenarios.includes("shots")) mkdirSync(options.shots, { recursive: true });
for (const [width, height, label, mobile] of [
  [1440, 900, "desktop", false],
  [390, 844, "phone", true],
]) {
  for (const scheme of ["light", "dark"]) {
    await scenario(`shots:index-${label}-${scheme}`, async () => {
      const page = await openPage();
      try {
        await page.viewport(width, height, mobile);
        await page.colorScheme(scheme);
        await page.goto(`${options.site}/demos`);
        await page.screenshot(join(options.shots, `index-${label}-${scheme}.png`), { fullPage: true });
        const overflow = await page.eval("document.documentElement.scrollWidth - document.documentElement.clientWidth");
        if (overflow > 0) throw new Error(`the page scrolls sideways by ${overflow}px`);
        return `  ${label} ${scheme}: no sideways scroll`;
      } finally {
        await page.close();
      }
    });
    for (const id of ids) {
      await scenario(`shots:${id}-${label}-${scheme}`, async () => {
        const page = await openPage();
        try {
          await page.viewport(width, height, mobile);
          await page.colorScheme(scheme);
          const demo = await started(page, id);
          await demo.interact(page, helpers);
          await sleep(demo.settle ?? 1500);
          await page.screenshot(join(options.shots, `${id}-${label}-${scheme}.png`));
          await page.screenshot(join(options.shots, `${id}-${label}-${scheme}-full.png`), { fullPage: true });
          const overflow = await page.eval("document.documentElement.scrollWidth - document.documentElement.clientWidth");
          if (overflow > 0) throw new Error(`the page scrolls sideways by ${overflow}px`);
          return `  ${label} ${scheme}: no sideways scroll`;
        } finally {
          await page.close();
        }
      });
    }
  }
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length} of ${results.length} scenarios passed`);
process.exit(failed.length ? 1 : 0);
