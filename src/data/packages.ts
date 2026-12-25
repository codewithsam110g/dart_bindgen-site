// Measured with the published dart_bindgen 2.0.1 on 2026-12-26: `pnpm real-packages` in the generator
// repository, once for each output, with Dart 3.13.5. Every package compiles in both outputs with no
// analyzer error. The numbers are the Dart libraries each output has.
export interface PackageResult {
  name: string;
  version: string;
  jsInterop: number;
  packageJs: number;
}

export const generatorVersion = "2.0.1";
export const runDate = "2026-12-26";
export const dartVersion = "3.13.5";

export const packages: PackageResult[] = [
  { name: "h3-js", version: "4.5.0", jsInterop: 1, packageJs: 1 },
  { name: "@types/leaflet", version: "1.9.23", jsInterop: 3, packageJs: 3 },
  { name: "@types/three", version: "0.187.0", jsInterop: 417, packageJs: 418 },
  { name: "chart.js", version: "4.6.3", jsInterop: 87, packageJs: 88 },
  { name: "@types/d3", version: "7.4.3", jsInterop: 33, packageJs: 33 },
  { name: "maplibre-gl", version: "6.22.0", jsInterop: 9, packageJs: 9 },
  { name: "pixi.js", version: "8.23.0", jsInterop: 704, packageJs: 705 },
  { name: "@types/google.maps", version: "3.67.1", jsInterop: 1, packageJs: 1 },
  { name: "monaco-editor", version: "0.58.0", jsInterop: 1, packageJs: 1 },
  { name: "konva", version: "10.14.0", jsInterop: 34, packageJs: 35 },
  { name: "phaser", version: "4.3.0", jsInterop: 2, packageJs: 2 },
  { name: "pdfjs-dist", version: "6.5.438", jsInterop: 56, packageJs: 56 },
  { name: "@types/lodash", version: "4.17.28", jsInterop: 4, packageJs: 4 },
  { name: "rxjs", version: "7.8.2", jsInterop: 190, packageJs: 190 },
  { name: "dayjs", version: "1.11.23", jsInterop: 4, packageJs: 4 },
  { name: "socket.io-client", version: "4.8.4", jsInterop: 25, packageJs: 25 },
  { name: "hls.js", version: "1.7.5", jsInterop: 1, packageJs: 1 },
  { name: "marked", version: "18.4.1", jsInterop: 1, packageJs: 1 },
  { name: "highlight.js", version: "11.12.0", jsInterop: 1, packageJs: 1 },
  { name: "@types/jquery", version: "4.0.1", jsInterop: 5, packageJs: 5 },
  { name: "ol", version: "10.11.0", jsInterop: 175, packageJs: 176 },
  { name: "@types/howler", version: "2.2.13", jsInterop: 1, packageJs: 1 },
  { name: "@types/matter-js", version: "0.20.2", jsInterop: 1, packageJs: 1 },
  { name: "@codemirror/view", version: "6.44.3", jsInterop: 3, packageJs: 4 },
  { name: "tone", version: "15.1.22", jsInterop: 672, packageJs: 673 },
  { name: "cesium", version: "1.148.1", jsInterop: 1, packageJs: 1 },
];
