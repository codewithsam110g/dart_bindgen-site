// What wrote the Dart on a page, to follow "that" or "by". It comes from the file the Generator page
// prints. A local build has no version of its own, and the deploy guard refuses one (D-46).
import source from "./generator-source.json";

export const writtenBy = source.kind === "published" ? `dart_bindgen ${source.version}` : "a development build of dart_bindgen";
