// Runs dart_bindgen in a web worker, so generation never blocks the page (G2).
//
// The page may send requests faster than they run (every key press in the
// editor). The worker keeps only the newest one that has not started yet and
// runs it when it is idle, so a burst of requests costs one run, not many. The
// page also drops any answer whose id is no longer the latest.
import { createMemoryFileSystem, generate, linkPackage } from "dart_bindgen";
import type { GenerateRequest, GenerateResponse, WorkerMessage } from "./generator/protocol.ts";

const post = (message: WorkerMessage) => self.postMessage(message);

let pending: GenerateRequest | undefined;
let running = false;

async function run(request: GenerateRequest): Promise<GenerateResponse> {
  const began = performance.now();
  try {
    const fileSystem = createMemoryFileSystem(request.files);
    for (const linked of request.packages) linkPackage(fileSystem, linked.name, linked.files);
    const result = await generate({
      fileSystem,
      inputs: request.inputs,
      target: request.target,
      ...(request.jsRoot ? { jsRoot: request.jsRoot } : {}),
      ...(request.basePath ? { basePath: request.basePath } : {}),
    });
    return {
      type: "result",
      id: request.id,
      ok: result.ok,
      files: result.files.map((file) => ({
        path: file.path,
        content: file.content,
        source: file.source,
        lines: file.content.split("\n").length,
      })),
      diagnostics: result.diagnostics.map((d) => ({
        severity: d.severity,
        phase: d.phase,
        code: d.code,
        message: d.message,
        file: d.file,
        line: d.line,
      })),
      unresolved: result.reports.resolution.unresolved.length,
      ms: Math.round(performance.now() - began),
    };
  } catch (error) {
    // generate() rejects only for a call it cannot make (no inputs, a missing
    // file); what it finds in the declarations comes back as diagnostics.
    return {
      type: "result",
      id: request.id,
      ok: false,
      files: [],
      diagnostics: [],
      unresolved: 0,
      ms: Math.round(performance.now() - began),
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function drain() {
  if (running) return;
  running = true;
  try {
    // Let messages that arrived together land first, so only the newest runs.
    await new Promise((resolve) => setTimeout(resolve, 0));
    while (pending) {
      const request = pending;
      pending = undefined;
      post(await run(request));
    }
  } finally {
    running = false;
  }
}

self.onmessage = (event: MessageEvent<GenerateRequest>) => {
  if (event.data?.type !== "generate") return;
  pending = event.data;
  void drain();
};

// A worker's clock starts when it does, and every import above has run by now.
post({ type: "ready", loadMs: Math.round(performance.now()) });
