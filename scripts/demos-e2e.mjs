// Drives the demo pages in headless Chrome through the DevTools protocol: each
// demo runs under both compilers, falls back to dart2js when the browser cannot run
// WebAssembly, makes no request outside the site, and is photographed at desktop
// and phone widths in light and dark.
//
//   Start Chrome yourself, with a throwaway profile, for example:
//     "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
//       --no-first-run --user-data-dir=/tmp/demo1-chrome --remote-debugging-port=9444 about:blank
//   Build the demos (pnpm demos:build) and serve the site (pnpm dev or pnpm preview), then:
//     node scripts/demos-e2e.mjs --port 9444 --site http://127.0.0.1:4321 --shots /tmp/demo1-shots \
//       [--only run,fallback,shots]
//
// Scenarios print what they saw, and the process exits non-zero when one fails.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values: options } = parseArgs({
  options: {
    port: { type: "string", default: "9444" },
    site: { type: "string", default: "http://127.0.0.1:4321" },
    shots: { type: "string", default: "/tmp/demo1-shots" },
    demo: { type: "string", default: "peg-drop" },
    only: { type: "string", default: "run,fallback,shots" },
  },
});
const scenarios = options.only.split(",");
const base = `http://127.0.0.1:${options.port}`;
const demoUrl = (query = "") => `${options.site}/demos/${options.demo}${query}`;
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
      const { writeFileSync } = await import("node:fs");
      writeFileSync(path, Buffer.from(data, "base64"));
      return path;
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

// Drops pieces with the Drop button and by clicking the board, then waits for the score to move.
async function play(page) {
  await page.waitFor("document.querySelector('#stage canvas')", 20000);
  for (let i = 0; i < 8; i++) {
    await page.eval("document.querySelector('#drop').click()");
    await sleep(120);
  }
  await page.eval("document.querySelector('input[value=block]').click()");
  await page.eval("document.querySelector('#stage').dispatchEvent(new MouseEvent('click', { clientX: 150, clientY: 200, bubbles: true }))");
  await page.eval("document.querySelector('input[value=hexagon]').click()");
  await page.eval("document.querySelector('#stage').dispatchEvent(new MouseEvent('click', { clientX: 250, clientY: 200, bubbles: true }))");
  await page.waitFor("Number(document.querySelector('#score').textContent) > 0", 30000);
  return page.eval("({ score: Number(document.querySelector('#score').textContent), dropped: Number(document.querySelector('#dropped').textContent) })");
}

// -- Scenarios ---------------------------------------------------------------------

for (const compiler of ["wasm", "js"]) {
  await scenario(`run:${compiler}`, async () => {
    const page = await openPage();
    try {
      await page.viewport(1280, 900);
      await page.goto(demoUrl(`?compiler=${compiler}`));
      await page.waitFor(`${root}.dataset.state === "running"`, 30000);
      const used = await page.eval(`${root}.dataset.compiler`);
      if (used !== compiler) throw new Error(`asked for ${compiler}, got ${used}`);
      const played = await play(page);
      if (played.dropped < 10) throw new Error(`dropped counter says ${played.dropped}, expected 10`);
      await page.eval("document.querySelector('#reset').click()");
      const after = await page.eval("document.querySelector('#score').textContent + '/' + document.querySelector('#dropped').textContent");
      if (after !== "0/0") throw new Error(`Reset left score/dropped at ${after}`);
      const extra = problems(page);
      if (extra.length) throw new Error(extra.join("; "));
      return `  ${compiler}: ${played.dropped} dropped, score ${played.score}, reset to 0/0, no errors, no outside requests`;
    } finally {
      await page.close();
    }
  });
}

await scenario("fallback:no-wasm-gc", async () => {
  // A browser without WebAssembly garbage collection: both feature probes fail.
  const page = await openPage({ beforeLoad: "WebAssembly.validate = () => false;" });
  try {
    await page.goto(demoUrl());
    await page.waitFor(`${root}.dataset.state === "running"`, 30000);
    const used = await page.eval(`${root}.dataset.compiler`);
    if (used !== "js") throw new Error(`expected the dart2js build, got ${used}`);
    const played = await play(page);
    const extra = problems(page);
    if (extra.length) throw new Error(extra.join("; "));
    return `  automatic choice was dart2js, ${played.dropped} dropped, score ${played.score}`;
  } finally {
    await page.close();
  }
});

await scenario("fallback:wasm-fails", async () => {
  // A browser that passes the probes but cannot compile the module.
  const page = await openPage({ beforeLoad: "WebAssembly.compileStreaming = () => Promise.reject(new TypeError('no'));" });
  try {
    await page.goto(demoUrl());
    await page.waitFor(`${root}.dataset.state === "running"`, 30000);
    const used = await page.eval(`${root}.dataset.compiler`);
    if (used !== "js") throw new Error(`expected the dart2js build, got ${used}`);
    const note = await page.eval("document.querySelector('[data-demo=compiler]').textContent");
    if (!/could not run the WebAssembly build/.test(note)) throw new Error(`the page does not say why: ${note}`);
    await play(page);
    return "  compileStreaming rejected, so the page started dart2js and said so";
  } finally {
    await page.close();
  }
});

await scenario("run:automatic", async () => {
  const page = await openPage();
  try {
    await page.goto(demoUrl());
    await page.waitFor(`${root}.dataset.state === "running"`, 30000);
    const used = await page.eval(`${root}.dataset.compiler`);
    const facts = await page.eval("document.querySelector('[data-demo=compiler]').textContent");
    return `  automatic choice: ${used}\n  "${facts}"`;
  } finally {
    await page.close();
  }
});

mkdirSync(options.shots, { recursive: true });
for (const [width, height, label, mobile] of [
  [1440, 900, "desktop", false],
  [390, 844, "phone", true],
]) {
  for (const scheme of ["light", "dark"]) {
    await scenario(`shots:${label}-${scheme}`, async () => {
      const page = await openPage();
      try {
        await page.viewport(width, height, mobile);
        await page.colorScheme(scheme);
        await page.goto(`${options.site}/demos`);
        await page.screenshot(join(options.shots, `index-${label}-${scheme}.png`), { fullPage: true });
        await page.goto(demoUrl());
        await page.waitFor(`${root}.dataset.state === "running"`, 30000);
        await page.waitFor("document.querySelector('#stage canvas')");
        for (let i = 0; i < 6; i++) {
          await page.eval("document.querySelector('#drop').click()");
          await sleep(250);
        }
        await sleep(2500);
        await page.screenshot(join(options.shots, `demo-${label}-${scheme}.png`));
        await page.screenshot(join(options.shots, `demo-${label}-${scheme}-full.png`), { fullPage: true });
        const overflow = await page.eval("document.documentElement.scrollWidth - document.documentElement.clientWidth");
        if (overflow > 0) throw new Error(`the page scrolls sideways by ${overflow}px`);
        return `  ${label} ${scheme}: no sideways scroll`;
      } finally {
        await page.close();
      }
    });
  }
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length} of ${results.length} scenarios passed`);
process.exit(failed.length ? 1 : 0);
