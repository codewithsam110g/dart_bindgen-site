import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://dart-bindgen.ssrk.dev",
  output: "static",
  devToolbar: { enabled: false },
  // Astro's HTML compression drops the line break between a word and an inline
  // element (<code>, <a>), gluing the two together in the rendered text.
  compressHTML: false,
});
