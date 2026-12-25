// The link that shares the editor (G5): the text and options, compressed with
// the browser's CompressionStream and written after the # of the URL. A
// fragment is never sent to a server, so the link holds the declarations
// without anyone receiving them.
import type { Target } from "./protocol.ts";

export interface SharedState {
  v: 1;
  /** The editor's file name. */
  name: string;
  text: string;
  target: Target;
  jsRoot: string;
}

export const SHARE_KEY = "s";
/** A decoded link larger than this is refused, so a hostile link cannot exhaust the tab's memory. */
const MAX_DECODED_BYTES = 4 * 1024 * 1024;

export function canShare(): boolean {
  return typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // Not awaited before reading: the stream's buffer would fill and both sides would wait.
  // Its failure (a damaged link, or a read that was cancelled) is reported by the reader, so it is handled here once.
  writer.write(bytes as BufferSource).then(() => writer.close()).catch(() => undefined);
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("The link holds more data than the editor accepts.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** The fragment (without the `#`) that restores a state: `s=<compressed text>`. */
export async function encodeState(state: Omit<SharedState, "v">): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, ...state } satisfies SharedState));
  const packed = await pipe(json, new CompressionStream("deflate-raw"), Number.POSITIVE_INFINITY);
  return `${SHARE_KEY}=${toBase64Url(packed)}`;
}

/** Reads a fragment made by encodeState; throws when it is not one or has been cut off. */
export async function decodeState(fragment: string): Promise<SharedState> {
  const value = new RegExp(`^${SHARE_KEY}=([A-Za-z0-9_-]+)$`).exec(fragment.replace(/^#/, ""))?.[1];
  if (!value) throw new Error("There is no shared editor in this link.");
  let parsed: unknown;
  try {
    const bytes = await pipe(fromBase64Url(value), new DecompressionStream("deflate-raw"), MAX_DECODED_BYTES);
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("The link holds")) throw error;
    throw new Error("The link is damaged or has been cut off.");
  }
  const state = parsed as Partial<SharedState> | null;
  if (
    !state ||
    state.v !== 1 ||
    typeof state.name !== "string" ||
    typeof state.text !== "string" ||
    (state.target !== "js_interop" && state.target !== "package:js") ||
    typeof state.jsRoot !== "string"
  ) {
    throw new Error("The link was made by a different version of the generator.");
  }
  return state as SharedState;
}
