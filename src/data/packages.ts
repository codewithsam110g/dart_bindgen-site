// From the generator repository's docs/v2-real-packages.md (run on 2026-12-12 with
// Dart SDK 3.13.7, package:js 0.6.7 and package:web 1.1.2, by tools/realPackages.ts).
// `packageJsErrors` is the analyzer error count for package:js output; 0 means it
// also compiled under dart2js. Every package compiled in js_interop output with
// zero analyzer errors from an npm install; through pnpm or another symlinked
// folder, phaser failed in 1.1.1 (fixed in 2.0.0). In 2.0.0 all 26 compile in
// both outputs.
export interface PackageResult {
  name: string;
  version: string;
  libraries: number;
  packageJsErrors: number;
}

export const runDate = "2026-12-12";
export const dartVersion = "3.13.7";

export const packages: PackageResult[] = [
  { name: "h3-js", version: "4.5.0", libraries: 1, packageJsErrors: 0 },
  { name: "@types/leaflet", version: "1.9.23", libraries: 3, packageJsErrors: 0 },
  { name: "@types/three", version: "0.187.0", libraries: 417, packageJsErrors: 52 },
  { name: "chart.js", version: "4.6.3", libraries: 87, packageJsErrors: 7 },
  { name: "@types/d3", version: "7.4.3", libraries: 33, packageJsErrors: 5 },
  { name: "maplibre-gl", version: "6.22.0", libraries: 9, packageJsErrors: 183 },
  { name: "pixi.js", version: "8.23.0", libraries: 704, packageJsErrors: 868 },
  { name: "@types/google.maps", version: "3.67.1", libraries: 1, packageJsErrors: 3 },
  { name: "monaco-editor", version: "0.58.0", libraries: 1, packageJsErrors: 4 },
  { name: "konva", version: "10.14.0", libraries: 33, packageJsErrors: 53 },
  { name: "phaser", version: "4.3.0", libraries: 2, packageJsErrors: 71 },
  { name: "pdfjs-dist", version: "6.5.438", libraries: 56, packageJsErrors: 22 },
  { name: "@types/lodash", version: "4.17.28", libraries: 4, packageJsErrors: 0 },
  { name: "rxjs", version: "7.8.2", libraries: 190, packageJsErrors: 32 },
  { name: "dayjs", version: "1.11.23", libraries: 4, packageJsErrors: 0 },
  { name: "socket.io-client", version: "4.8.4", libraries: 24, packageJsErrors: 18 },
  { name: "hls.js", version: "1.7.5", libraries: 1, packageJsErrors: 24 },
  { name: "marked", version: "18.4.1", libraries: 1, packageJsErrors: 0 },
  { name: "highlight.js", version: "11.12.0", libraries: 1, packageJsErrors: 0 },
  { name: "@types/jquery", version: "4.0.1", libraries: 4, packageJsErrors: 0 },
  { name: "ol", version: "10.11.0", libraries: 175, packageJsErrors: 48 },
  { name: "@types/howler", version: "2.2.13", libraries: 1, packageJsErrors: 2 },
  { name: "@types/matter-js", version: "0.20.2", libraries: 1, packageJsErrors: 0 },
  { name: "@codemirror/view", version: "6.44.3", libraries: 3, packageJsErrors: 1 },
  { name: "tone", version: "15.1.22", libraries: 672, packageJsErrors: 199 },
  { name: "cesium", version: "1.148.1", libraries: 1, packageJsErrors: 0 },
];
