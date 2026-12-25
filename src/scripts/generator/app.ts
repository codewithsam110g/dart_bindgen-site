// The Generator page (G3-G5): three ways to give declarations to the generator
// worker, the options, and the output. Everything the visitor types or drops
// stays in this tab; only the npm mode talks to a server (jsDelivr).
import { addCandidates, candidatesFromDrop, candidatesFromList, dependencyCount, emptySet, inputsOf, PROJECT_ROOT } from "./files.ts";
import type { FileSet } from "./files.ts";
import { highlightDart } from "./highlight.ts";
import { fetchPackageTypings, NpmError } from "./npm.ts";
import type { NpmResult } from "./npm.ts";
import type { DiagnosticRow, GenerateRequest, GenerateResponse, OutputFile, Target, WorkerMessage } from "./protocol.ts";
import { canShare, decodeState, encodeState } from "./share.ts";

type Mode = "editor" | "files" | "npm";

const EDITOR_DIRECTORY = "/editor";
const DIAGNOSTIC_ROWS = 200;
const FILE_ROWS = 60;

const root = document.querySelector<HTMLElement>("[data-gen-root]");
if (root) start(root);

function start(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string): T => {
    const found = root.querySelector<T>(`[data-gen="${name}"]`);
    if (!found) throw new Error(`The Generator page is missing [data-gen="${name}"]`);
    return found;
  };
  const radios = (name: string) => [...root.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];

  const el = {
    panels: { editor: $("panel-editor"), files: $("panel-files"), npm: $("panel-npm") } as Record<Mode, HTMLElement>,
    text: $<HTMLTextAreaElement>("text"),
    fileName: $<HTMLInputElement>("file-name"),
    tabHint: $("tab-hint"),
    jsRoot: $<HTMLInputElement>("js-root"),
    share: $<HTMLButtonElement>("share"),
    drop: $("drop"),
    pickFiles: $<HTMLInputElement>("pick-files"),
    pickFolder: $<HTMLInputElement>("pick-folder"),
    filesSummary: $("files-summary"),
    filesList: $<HTMLUListElement>("files-list"),
    filesNotes: $<HTMLUListElement>("files-notes"),
    filesClear: $<HTMLButtonElement>("files-clear"),
    npmForm: $<HTMLFormElement>("npm-form"),
    npmName: $<HTMLInputElement>("npm-name"),
    npmFetch: $<HTMLButtonElement>("npm-fetch"),
    npmProgress: $("npm-progress"),
    npmError: $("npm-error"),
    npmResult: $("npm-result"),
    npmSuggestions: [...root.querySelectorAll<HTMLButtonElement>("[data-gen-suggest]")],
    outName: $("out-name"),
    outMeta: $("out-meta"),
    outList: $<HTMLUListElement>("out-list"),
    outCode: $("out-code"),
    outView: $("out-view"),
    copy: $<HTMLButtonElement>("copy"),
    download: $<HTMLButtonElement>("download"),
    zip: $<HTMLButtonElement>("zip"),
    status: $("status"),
    notice: $("notice"),
    announce: $("announce"),
    diagTitle: $("diag-count"),
    diagList: $<HTMLOListElement>("diag-list"),
    diagEmpty: $("diag-empty"),
    diagMore: $("diag-more"),
  };

  // -- State ---------------------------------------------------------------

  let mode: Mode = "editor";
  let compilerReady = false;
  let compilerFailed = false;
  // Set once a shared link (if any) has been applied, so the first run uses the restored text.
  let initialised = false;
  let latestId = 0;
  let debounce: number | undefined;
  let busy: number | undefined;
  let target: Target = "js_interop";
  const files: FileSet = emptySet();
  let npm: NpmResult | undefined;
  let npmAbort: AbortController | undefined;
  let output:
    | { files: OutputFile[]; selected: string; mode: Mode; stale: boolean }
    | undefined;
  let sharedLinkInUrl = false;

  const setState = (state: string) => (root.dataset.state = state);
  const announce = (text: string) => {
    el.announce.textContent = "";
    // A changed text node is what makes a live region speak again.
    setTimeout(() => (el.announce.textContent = text), 30);
  };
  const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en")} ${count === 1 ? one : many}`;

  // -- The worker ------------------------------------------------------------

  const worker = new Worker(new URL("../generator.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;
    if (message.type === "ready") {
      compilerReady = true;
      root.dataset.loadMs = String(message.loadMs);
      setState("ready");
      generate();
    } else if (message.type === "result") {
      // A newer request has replaced this one; its answer is the one to show.
      if (message.id !== latestId) return;
      showResult(message);
    }
  };
  worker.onerror = () => {
    compilerFailed = true;
    setState("failed");
    setStatus("The compiler could not start. Reload the page. If it fails again, this browser may not support module workers.", "error");
  };

  // -- Reading the inputs ------------------------------------------------------

  function editorFileName(): string {
    const typed = el.fileName.value.trim().replaceAll(/[\\/]/g, "");
    if (typed === "") return "input.d.ts";
    return /\.d\.[mc]?ts$/.test(typed) ? typed : `${typed.replace(/\.(d\.)?[mc]?ts$/, "")}.d.ts`;
  }

  function directoryName(result: NpmResult): string {
    return (result.main.typingsFor ?? result.main.name).replace(/^@types\//, "").replace(/^@/, "").replace("/", "-");
  }

  /** What to generate from, or the reason there is nothing to generate yet. */
  function buildRequest(): Omit<GenerateRequest, "id"> | string {
    const base = { type: "generate" as const, target, jsRoot: el.jsRoot.value.trim() || undefined };
    if (mode === "editor") {
      if (el.text.value.trim() === "") return "Type or paste TypeScript declarations to see the Dart.";
      const path = `${EDITOR_DIRECTORY}/${editorFileName()}`;
      return { ...base, files: { [path]: el.text.value }, inputs: [path], packages: [] };
    }
    if (mode === "files") {
      const inputs = inputsOf(files);
      if (files.files.size === 0) return "Add declaration files to see the Dart.";
      if (inputs.length === 0) {
        return "None of the files is a declaration file outside node_modules, so there is nothing to generate from. Add .d.ts files.";
      }
      return { ...base, files: Object.fromEntries(files.files), inputs, packages: [] };
    }
    if (!npm) return "Enter a package name and fetch its typings to see the Dart.";
    const directory = `/${directoryName(npm)}`;
    return {
      ...base,
      basePath: "/",
      files: Object.fromEntries(Object.entries(npm.main.files).map(([path, text]) => [`${directory}/${path}`, text])),
      inputs: [`${directory}/${npm.main.entry}`],
      packages: npm.dependencies.map((dependency) => ({ name: dependency.name, files: dependency.files })),
    };
  }

  function schedule(delay: number) {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(generate, delay);
  }

  function generate() {
    window.clearTimeout(debounce);
    if (compilerFailed || !compilerReady || !initialised) return;
    const request = buildRequest();
    if (typeof request === "string") {
      latestId += 1; // an answer to an earlier request must not replace this message
      output = undefined;
      window.clearTimeout(busy);
      setState("empty");
      setStatus(request);
      renderOutput();
      renderDiagnostics([], undefined);
      return;
    }
    latestId += 1;
    worker.postMessage({ ...request, id: latestId } satisfies GenerateRequest);
    // A run that finishes at once should not flash a message.
    window.clearTimeout(busy);
    busy = window.setTimeout(() => {
      setState("generating");
      setStatus("Generating…");
    }, 250);
  }

  // -- Showing the result --------------------------------------------------------

  function setStatus(text: string, tone: "normal" | "error" = "normal") {
    el.status.textContent = text;
    el.status.dataset.tone = tone;
  }

  function showResult(message: GenerateResponse) {
    window.clearTimeout(busy);
    const previous = output?.selected;
    // While typing, a half-written declaration fails for a moment. The last Dart that worked
    // stays on screen, dimmed, instead of the pane emptying on every pause.
    const keepLast = !message.ok && !message.error && mode === "editor" && output?.mode === "editor" && output.files.length > 0;
    const shown = keepLast && output ? output.files : message.files;
    const selected =
      shown.find((file) => file.path === previous)?.path ??
      shown.find((file) => !file.path.endsWith("dart_bindgen_support.dart"))?.path ??
      shown[0]?.path ??
      "";
    output = { files: shown, selected, mode, stale: keepLast };

    const errors = message.diagnostics.filter((d) => d.severity === "error").length;
    const warnings = message.diagnostics.length - errors;
    root.dataset.files = String(message.files.length);
    root.dataset.ms = String(message.ms);
    root.dataset.errors = String(errors);
    root.dataset.warnings = String(warnings);
    root.dataset.unresolved = String(message.unresolved);
    if (message.error) {
      setState("failed");
      setStatus(`Generation could not run: ${message.error}`, "error");
    } else if (!message.ok) {
      setState("failed");
      setStatus(
        `Generation failed in ${message.ms} ms. ${errors === 1 ? "The error is" : "The errors are"} listed below.` +
          (keepLast ? " The Dart shown is from the last run that worked." : " Nothing was produced."),
        "error",
      );
    } else {
      setState("done");
      const parts = [`Generated ${plural(message.files.length, "Dart file")} in ${message.ms} ms`];
      parts.push(warnings === 0 ? "with no warnings" : `with ${plural(warnings, "warning")}`);
      let text = `${parts.join(", ")}.`;
      if (message.unresolved > 0) {
        text += message.unresolved === 1 ? " 1 module could not be found. Add its files." : ` ${message.unresolved} modules could not be found. Add their files.`;
      }
      setStatus(text);
    }
    renderOutput();
    renderDiagnostics(message.diagnostics, message);
  }

  function renderOutput() {
    const files = output?.files ?? [];
    const current = files.find((file) => file.path === output?.selected);
    const stale = output?.stale === true;
    // Dimmed output is out of date, so it is not offered for copying or download.
    el.zip.disabled = files.length === 0 || stale;
    el.copy.disabled = el.download.disabled = !current || stale;
    if (stale) el.outView.dataset.stale = "true";
    else delete el.outView.dataset.stale;
    if (!current) {
      el.outName.textContent = "Dart";
      el.outMeta.textContent = "";
      el.outCode.textContent = "";
      el.outView.dataset.empty = "true";
      el.outList.hidden = true;
      el.outList.replaceChildren();
      return;
    }
    delete el.outView.dataset.empty;
    el.outName.textContent = current.path;
    el.outMeta.textContent = `${current.lines.toLocaleString("en")} lines`;
    el.outCode.innerHTML = highlightDart(current.content);
    el.outList.hidden = files.length < 2;
    el.outList.replaceChildren(
      ...files.map((file) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "gen-file";
        if (file.path === current.path) button.setAttribute("aria-current", "true");
        const name = document.createElement("span");
        name.textContent = file.path;
        const lines = document.createElement("span");
        lines.textContent = `${file.lines.toLocaleString("en")} lines`;
        button.append(name, lines);
        button.addEventListener("click", () => {
          if (output) output.selected = file.path;
          renderOutput();
        });
        item.append(button);
        return item;
      }),
    );
  }

  /** A path as the visitor knows it: without the virtual folders the page puts files in. */
  function displayPath(path: string): string {
    const trimmed = path.replace(/^\/+/, "");
    if (mode === "editor") return trimmed.replace(/^editor\//, "");
    if (mode === "files") return trimmed.replace(/^proj\//, "");
    return trimmed;
  }

  function renderDiagnostics(rows: DiagnosticRow[], message: GenerateResponse | undefined) {
    const errors = rows.filter((row) => row.severity === "error").length;
    const warnings = rows.length - errors;
    el.diagTitle.textContent =
      rows.length === 0 ? "" : [errors ? plural(errors, "error") : "", warnings ? plural(warnings, "warning") : ""].filter(Boolean).join(", ");
    el.diagEmpty.hidden = rows.length > 0 || !message;
    el.diagList.hidden = rows.length === 0;
    el.diagList.replaceChildren(
      ...rows.slice(0, DIAGNOSTIC_ROWS).map((row) => {
        const item = document.createElement("li");
        item.className = "gen-diag-item";
        const severity = document.createElement("span");
        severity.className = `gen-severity gen-severity--${row.severity}`;
        severity.textContent = row.severity;
        const code = document.createElement("code");
        code.textContent = row.code;
        const where = document.createElement("span");
        where.className = "gen-where";
        if (row.file) {
          const label = row.line ? `${displayPath(row.file)}:${row.line}` : displayPath(row.file);
          const editable = mode === "editor" && row.line && row.file === `${EDITOR_DIRECTORY}/${editorFileName()}`;
          if (editable) {
            const jump = document.createElement("button");
            jump.type = "button";
            jump.className = "gen-link";
            jump.textContent = label;
            jump.title = "Go to this line in the editor";
            jump.addEventListener("click", () => jumpToLine(row.line ?? 1));
            where.append(jump);
          } else where.textContent = label;
        }
        const text = document.createElement("span");
        text.className = "gen-message";
        text.textContent = row.message;
        item.append(severity, code, where, text);
        return item;
      }),
    );
    el.diagMore.hidden = rows.length <= DIAGNOSTIC_ROWS;
    el.diagMore.textContent = `Showing the first ${DIAGNOSTIC_ROWS} of ${rows.length.toLocaleString("en")} diagnostics.`;
  }

  function jumpToLine(line: number) {
    const lines = el.text.value.split("\n");
    const start = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0);
    el.text.focus();
    el.text.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    const lineHeight = Number.parseFloat(getComputedStyle(el.text).lineHeight) || 20;
    el.text.scrollTop = Math.max(0, (line - 3) * lineHeight);
  }

  // -- Copy and download ------------------------------------------------------------

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;opacity:0;top:0";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    }
  }

  function flash(button: HTMLButtonElement, done: string) {
    const before = button.dataset.label ?? button.textContent ?? "";
    button.dataset.label = before;
    button.textContent = done;
    window.setTimeout(() => (button.textContent = before), 1600);
  }

  function save(name: string, data: BlobPart, type: string) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const selectedFile = () => output?.files.find((file) => file.path === output?.selected);

  el.copy.addEventListener("click", async () => {
    const file = selectedFile();
    if (!file) return;
    const copied = await copyText(file.content);
    flash(el.copy, copied ? "Copied" : "Not copied");
    announce(copied ? `Copied ${file.path}.` : "The browser did not allow copying. Select the text and copy it yourself.");
  });

  el.download.addEventListener("click", () => {
    const file = selectedFile();
    if (file) save(file.path.slice(file.path.lastIndexOf("/") + 1), file.content, "text/plain;charset=utf-8");
  });

  el.zip.addEventListener("click", async () => {
    if (!output || output.files.length === 0) return;
    el.zip.disabled = true;
    try {
      // Loaded on demand: most visits never download a zip.
      const { strToU8, zipSync } = await import("fflate");
      const entries = Object.fromEntries(output.files.map((file) => [file.path, strToU8(file.content)]));
      save("dart-bindings.zip", zipSync(entries), "application/zip");
      announce(`Downloaded ${plural(output.files.length, "file")} as dart-bindings.zip.`);
    } finally {
      el.zip.disabled = !output || output.files.length === 0 || output.stale;
    }
  });

  // -- Options -----------------------------------------------------------------------

  for (const radio of radios("gen-target")) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      target = radio.value as Target;
      generate();
    });
  }
  el.jsRoot.addEventListener("input", () => schedule(300));

  function setMode(next: Mode) {
    mode = next;
    for (const [name, panel] of Object.entries(el.panels)) panel.hidden = name !== next;
    el.share.hidden = next !== "editor" || !canShare();
    root.dataset.mode = next;
    const radio = radios("gen-mode").find((candidate) => candidate.value === next);
    if (radio) radio.checked = true;
    generate();
  }
  for (const radio of radios("gen-mode")) {
    radio.addEventListener("change", () => radio.checked && setMode(radio.value as Mode));
  }

  // -- Editor mode ------------------------------------------------------------------------

  function forgetSharedLink() {
    if (!sharedLinkInUrl) return;
    // The address would otherwise restore the text as it was shared, not as it is now.
    sharedLinkInUrl = false;
    history.replaceState(null, "", location.pathname + location.search);
  }

  el.text.addEventListener("input", () => {
    el.notice.hidden = true;
    forgetSharedLink();
    schedule(300);
  });
  el.fileName.addEventListener("input", () => schedule(300));

  // Tab writes spaces, as in a code editor. That would trap a keyboard user, so Escape
  // lets the next Tab move on, and the hint under the editor says so.
  let tabMovesFocus = false;
  el.text.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      tabMovesFocus = true;
      el.tabHint.dataset.escaped = "true";
    } else if (event.key === "Tab" && !event.shiftKey && !tabMovesFocus && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      // execCommand keeps the browser's undo history; setRangeText does not.
      if (!document.execCommand("insertText", false, "  ")) el.text.setRangeText("  ", el.text.selectionStart, el.text.selectionEnd, "end");
      el.text.dispatchEvent(new Event("input", { bubbles: true }));
    } else if (event.key !== "Shift" && event.key !== "Tab") {
      tabMovesFocus = false;
      delete el.tabHint.dataset.escaped;
    }
  });
  el.text.addEventListener("blur", () => {
    tabMovesFocus = false;
    delete el.tabHint.dataset.escaped;
  });

  el.share.addEventListener("click", async () => {
    try {
      const fragment = await encodeState({ name: editorFileName(), text: el.text.value, target, jsRoot: el.jsRoot.value.trim() });
      history.replaceState(null, "", `${location.pathname}${location.search}#${fragment}`);
      sharedLinkInUrl = true;
      const copied = await copyText(location.href);
      const size = location.href.length;
      const tail = size > 8000 ? " The link is long, so a chat app or a mail program may cut it off." : "";
      flash(el.share, copied ? "Link copied" : "Copy the address");
      announce(
        (copied ? "Link copied. The declarations are inside the link, not on a server." : "The address bar now holds the link. Copy it from there.") + tail,
      );
    } catch {
      announce("The link could not be made.");
    }
  });

  async function restoreFromLink() {
    if (!location.hash.startsWith("#s=")) return;
    try {
      const shared = await decodeState(location.hash);
      el.text.value = shared.text;
      el.fileName.value = shared.name;
      el.jsRoot.value = shared.jsRoot;
      target = shared.target;
      for (const radio of radios("gen-target")) radio.checked = radio.value === shared.target;
      sharedLinkInUrl = true;
    } catch (error) {
      el.notice.hidden = false;
      el.notice.textContent = `${(error as Error).message} The example is shown instead.`;
    }
  }

  // -- Files mode -------------------------------------------------------------------------------

  function renderFiles() {
    const inputs = inputsOf(files);
    const dependencies = dependencyCount(files);
    el.filesClear.hidden = files.files.size === 0;
    el.filesSummary.hidden = files.files.size === 0;
    el.filesSummary.textContent =
      files.files.size === 0
        ? ""
        : `${plural(inputs.length, "declaration file")} to generate from` +
          (dependencies ? `, ${plural(dependencies, "file")} from node_modules read for types` : "") +
          (files.skipped ? `, ${plural(files.skipped, "other file")} ignored` : "") +
          ".";
    el.filesList.replaceChildren(
      ...inputs.slice(0, FILE_ROWS).map((path) => {
        const item = document.createElement("li");
        item.textContent = path.slice(PROJECT_ROOT.length + 1);
        return item;
      }),
      ...(inputs.length > FILE_ROWS ? [Object.assign(document.createElement("li"), { textContent: `and ${(inputs.length - FILE_ROWS).toLocaleString("en")} more` })] : []),
    );
    el.filesNotes.replaceChildren(
      ...files.notes.map((note) => Object.assign(document.createElement("li"), { textContent: note })),
    );
  }

  let reading = 0;
  async function takeFiles(read: () => Promise<{ candidates: ReturnType<typeof candidatesFromList>; notes: string[] }>) {
    reading += 1;
    root.dataset.reading = "true";
    el.drop.setAttribute("aria-busy", "true");
    try {
      const { candidates, notes } = await read();
      await addCandidates(files, candidates, notes);
    } catch {
      files.notes.push("A file could not be read. Check that it still exists and try again.");
    } finally {
      reading -= 1;
      if (reading === 0) {
        delete root.dataset.reading;
        el.drop.removeAttribute("aria-busy");
      }
    }
    renderFiles();
    if (mode !== "files") setMode("files");
    else generate();
    announce(`${plural(inputsOf(files).length, "declaration file")} ready.`);
  }

  el.pickFiles.addEventListener("change", () => {
    const list = el.pickFiles.files;
    if (list) void takeFiles(async () => ({ candidates: candidatesFromList(list), notes: [] }));
  });
  el.pickFolder.addEventListener("change", () => {
    const list = el.pickFolder.files;
    if (list) void takeFiles(async () => ({ candidates: candidatesFromList(list), notes: [] }));
  });
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-gen-pick]")) {
    button.addEventListener("click", () => (button.dataset.genPick === "folder" ? el.pickFolder : el.pickFiles).click());
  }
  el.filesClear.addEventListener("click", () => {
    files.files.clear();
    files.notes.length = 0;
    files.skipped = 0;
    el.pickFiles.value = el.pickFolder.value = "";
    renderFiles();
    generate();
  });

  // Dropping anywhere on the page adds files: the browser would otherwise open the file in this tab.
  const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes("Files");
  document.addEventListener("dragover", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    root.dataset.dragging = "true";
  });
  document.addEventListener("dragleave", (event) => {
    // Moving between elements has a target to land on; leaving the window does not.
    if (event.relatedTarget === null) delete root.dataset.dragging;
  });
  document.addEventListener("drop", (event) => {
    if (!hasFiles(event) || !event.dataTransfer) return;
    event.preventDefault();
    delete root.dataset.dragging;
    // The browser empties the transfer when this handler returns, so the entries are taken now.
    const walk = candidatesFromDrop(event.dataTransfer);
    void takeFiles(walk);
  });

  // -- npm mode --------------------------------------------------------------------------------------

  function renderNpm() {
    el.npmResult.replaceChildren();
    el.npmResult.hidden = !npm;
    if (!npm) return;
    const heading = document.createElement("p");
    heading.textContent = npm.main.typingsFor
      ? `${npm.main.typingsFor} ships no declarations, so its typings come from ${npm.main.name} ${npm.main.version}.`
      : `Typings from ${npm.main.name} ${npm.main.version}, entry ${npm.main.entry}.`;
    const list = document.createElement("ul");
    const row = (text: string) => list.append(Object.assign(document.createElement("li"), { textContent: text }));
    const count = (pkg: { files: Record<string, string> }) => Object.keys(pkg.files).filter((path) => path !== "package.json").length;
    row(`${npm.main.name} ${npm.main.version}: ${plural(count(npm.main), "declaration file")}`);
    for (const dependency of npm.dependencies) {
      row(`${dependency.name} ${dependency.version}: ${plural(count(dependency), "declaration file")}, imported by the declarations`);
    }
    el.npmResult.append(heading, list);
    for (const note of npm.notes) el.npmResult.append(Object.assign(document.createElement("p"), { className: "gen-note", textContent: note }));
  }

  async function fetchNpm(query: string) {
    npmAbort?.abort();
    const abort = (npmAbort = new AbortController());
    el.npmError.hidden = true;
    el.npmProgress.hidden = false;
    el.npmProgress.textContent = `Fetching ${query.trim()} from jsDelivr…`;
    el.npmFetch.disabled = true;
    root.dataset.fetching = "true";
    try {
      const result = await fetchPackageTypings(query, {
        signal: abort.signal,
        onProgress: ({ packageName, files: count }) => {
          el.npmProgress.textContent = `Fetching ${packageName} from jsDelivr: ${plural(count, "file")} so far…`;
        },
      });
      if (abort.signal.aborted) return;
      npm = result;
      renderNpm();
      if (mode !== "npm") setMode("npm");
      else generate();
      announce(`Fetched typings for ${result.main.name}.`);
    } catch (error) {
      if (abort.signal.aborted || (error instanceof NpmError && error.kind === "cancelled")) return;
      el.npmError.hidden = false;
      el.npmError.textContent =
        error instanceof NpmError ? error.message : "The typings could not be fetched or read. Try another package, or try again.";
    } finally {
      if (npmAbort === abort) {
        el.npmFetch.disabled = false;
        el.npmProgress.hidden = true;
        delete root.dataset.fetching;
      }
    }
  }

  el.npmForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (el.npmName.value.trim() !== "") void fetchNpm(el.npmName.value);
  });
  for (const suggestion of el.npmSuggestions) {
    suggestion.addEventListener("click", () => {
      el.npmName.value = suggestion.dataset.genSuggest ?? "";
      void fetchNpm(el.npmName.value);
    });
  }

  // -- Start ---------------------------------------------------------------------------------------------

  void (async () => {
    await restoreFromLink();
    renderFiles();
    renderNpm();
    renderOutput();
    initialised = true;
    setMode("editor");
  })();
}
