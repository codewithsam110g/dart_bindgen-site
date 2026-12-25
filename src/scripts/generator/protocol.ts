// The messages between the Generator page and its worker (G2).
//
// The page sends one request per run. Every request carries an id, and the
// worker answers with the same id, so the page can drop the answer to a request
// that a newer one has replaced.

export type Target = "js_interop" | "package:js";

/** Typings of another package, linked as it would sit in node_modules (linkPackage). */
export interface LinkedPackage {
  name: string;
  /** Files by path inside the package (`index.d.ts`, `package.json`). */
  files: Record<string, string>;
}

export interface GenerateRequest {
  type: "generate";
  id: number;
  /** Every file the run can read, by absolute POSIX path. */
  files: Record<string, string>;
  /** The declaration files to generate bindings for. */
  inputs: string[];
  target: Target;
  /** A global that module libraries are reached through (the CLI's --js-root). */
  jsRoot?: string;
  /** Directory the output paths are relative to; the generator's default when absent. */
  basePath?: string;
  packages: LinkedPackage[];
}

export interface OutputFile {
  path: string;
  content: string;
  /** The declaration file it was generated from. */
  source?: string;
  lines: number;
}

export interface DiagnosticRow {
  severity: "error" | "warning";
  phase: string;
  code: string;
  message: string;
  file?: string;
  line?: number;
}

export interface GenerateResponse {
  type: "result";
  id: number;
  /** False when generation failed: a syntax error, or a call the library rejected (then `error` says why). */
  ok: boolean;
  files: OutputFile[];
  diagnostics: DiagnosticRow[];
  /** Module specifiers and references the generator could not resolve. */
  unresolved: number;
  /** Milliseconds the run took in the worker. */
  ms: number;
  error?: string;
}

/** Sent once, when the compiler has loaded. */
export interface ReadyMessage {
  type: "ready";
  /** Milliseconds from the worker starting to the compiler being ready. */
  loadMs: number;
}

export type WorkerMessage = ReadyMessage | GenerateResponse;
