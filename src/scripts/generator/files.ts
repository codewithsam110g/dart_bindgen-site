// The Files mode (G3b): reads what a visitor drops or picks, keeps the paths so
// imports between files and a dropped node_modules folder resolve, and decides
// which files are inputs. Files are read in the browser and go nowhere else.

export interface FileLimits {
  /** Declaration and package.json files read in all. */
  maxFiles: number;
  /** Characters read in all. */
  maxBytes: number;
  /** Entries looked at while walking dropped folders, node_modules included. */
  maxEntries: number;
}

export const FILE_LIMITS: FileLimits = { maxFiles: 3000, maxBytes: 40 * 1024 * 1024, maxEntries: 100_000 };

/** Where a visitor's files sit in the generator's in-memory file system. */
export const PROJECT_ROOT = "/proj";

/** A file found by a drop or a picker, not yet read. */
export interface Candidate {
  /** Path from the dropped or chosen root, without a leading slash (`my-lib/src/a.d.ts`). */
  path: string;
  read: () => Promise<string>;
}

export interface FileSet {
  /** Absolute path to text. */
  files: Map<string, string>;
  notes: string[];
  /** Files looked at but not kept: not a declaration file and not a package.json. */
  skipped: number;
}

export function emptySet(): FileSet {
  return { files: new Map(), notes: [], skipped: 0 };
}

const DECLARATION = /\.d\.[mc]?ts$/;
const IGNORED_FOLDERS = new Set([".git", ".hg", ".svn"]);

function wanted(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return DECLARATION.test(name) || name === "package.json";
}

/** The declaration files that are inputs: every one outside node_modules. */
export function inputsOf(set: FileSet): string[] {
  return [...set.files.keys()].filter((path) => DECLARATION.test(path) && !path.split("/").includes("node_modules")).sort();
}

export function dependencyCount(set: FileSet): number {
  return [...set.files.keys()].filter((path) => DECLARATION.test(path) && path.split("/").includes("node_modules")).length;
}

// -- Finding the files ----------------------------------------------------

/** Files from a picker: `webkitRelativePath` keeps the folder when the visitor chose one. */
export function candidatesFromList(list: FileList | File[]): Candidate[] {
  return [...list].map((file) => ({
    path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    read: () => file.text(),
  }));
}

interface Entry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (success: (file: File) => void, failure: (error: unknown) => void) => void;
  createReader?: () => { readEntries: (success: (entries: Entry[]) => void, failure: (error: unknown) => void) => void };
}

/**
 * Files and folders from a drop. The entries must be taken from the event
 * synchronously (the browser clears them when the handler returns), so this
 * returns a function that does the asynchronous walk.
 */
export function candidatesFromDrop(transfer: DataTransfer, limits = FILE_LIMITS): () => Promise<{ candidates: Candidate[]; notes: string[] }> {
  const entries: Entry[] = [];
  const loose: File[] = [];
  for (const item of [...transfer.items]) {
    if (item.kind !== "file") continue;
    const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.();
    if (entry) entries.push(entry);
    else {
      const file = item.getAsFile();
      if (file) loose.push(file);
    }
  }
  return async () => {
    const candidates = candidatesFromList(loose);
    const notes: string[] = [];
    let seen = 0;
    const walk = async (entry: Entry): Promise<void> => {
      if (++seen > limits.maxEntries) return;
      if (entry.isFile && entry.file) {
        const file = await new Promise<File>((resolve, reject) => entry.file!(resolve, reject));
        candidates.push({ path: entry.fullPath.replace(/^\//, ""), read: () => file.text() });
      } else if (entry.isDirectory && entry.createReader && !IGNORED_FOLDERS.has(entry.name)) {
        const reader = entry.createReader();
        // readEntries returns at most a batch at a time; an empty batch is the end.
        for (;;) {
          const batch = await new Promise<Entry[]>((resolve, reject) => reader.readEntries(resolve, reject));
          if (batch.length === 0) break;
          for (const child of batch) await walk(child);
        }
      }
    };
    for (const entry of entries) await walk(entry);
    if (seen > limits.maxEntries) {
      notes.push(`The folders hold more than ${limits.maxEntries.toLocaleString("en")} entries. Only the first ones were looked at.`);
    }
    return { candidates, notes };
  };
}

// -- Reading them -----------------------------------------------------------

/** Adds the declaration files and package.json files among the candidates to a set. */
export async function addCandidates(set: FileSet, candidates: Candidate[], extraNotes: string[] = [], limits = FILE_LIMITS): Promise<void> {
  set.notes.push(...extraNotes);
  let bytes = [...set.files.values()].reduce((sum, text) => sum + text.length, 0);
  let capped = false;
  const keep: { absolute: string; candidate: Candidate }[] = [];
  for (const candidate of candidates) {
    const relative = candidate.path.replace(/^\/+/, "");
    if (!wanted(relative)) {
      set.skipped += 1;
      continue;
    }
    if (set.files.size + keep.length >= limits.maxFiles) {
      capped = true;
      continue;
    }
    keep.push({ absolute: `${PROJECT_ROOT}/${relative}`, candidate });
  }
  for (let at = 0; at < keep.length; at += 32) {
    const batch = keep.slice(at, at + 32);
    const texts = await Promise.all(batch.map(({ candidate }) => candidate.read()));
    batch.forEach(({ absolute }, index) => {
      bytes += texts[index].length;
      if (bytes > limits.maxBytes) {
        capped = true;
        return;
      }
      set.files.set(absolute, texts[index]);
    });
  }
  if (capped) {
    set.notes.push(
      `Only the first ${limits.maxFiles.toLocaleString("en")} files (${Math.round(limits.maxBytes / 1048576)} MB) were kept, so some imports may stay unresolved. ` +
        "Drop the project's own declarations and only the node_modules packages they use.",
    );
  }
}
