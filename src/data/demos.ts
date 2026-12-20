// The demos in demos/, read when the site builds. Each demo is a folder with a
// demo.json (the facts the page prints), the Dart program that is compiled
// (web/main.dart, shown on the page exactly as it is), and the markup and styles
// of the demo's own controls (stage.html, stage.css).
import { createHighlighter, type ThemeRegistration } from "shiki";
import theme from "./shiki-theme.json";
import sourceJson from "./generator-source.json";

export interface DemoLibrary {
  package: string;
  version: string;
  license: string;
  global: string;
  typings: {
    package: string;
    version: string;
    license: string;
    entries: string[];
    linked?: { package: string; version: string; license: string }[];
  };
  bindings: { package: string; library: string };
}

export interface DemoAsset {
  title: string;
  path: string;
  description: string;
  source: string;
  license: string;
  licenseFile: string;
}

export interface Demo {
  id: string;
  title: string;
  order: number;
  pitch: string;
  intro: string;
  shows: string;
  notes: string[];
  libraries: DemoLibrary[];
  assets?: DemoAsset[];
  compilers: string[];
  budget: { kb: number; assetsKb?: number; reason?: string };
  source: string;
  sourceHtml: string;
  stageHtml: string;
  stageCss: string;
}

type DemoJson = Omit<Demo, "source" | "sourceHtml" | "stageHtml" | "stageCss">;

const demoFiles = import.meta.glob<DemoJson>("../../demos/*/demo.json", { eager: true, import: "default" });
const dartFiles = import.meta.glob<string>("../../demos/*/web/main.dart", { eager: true, query: "?raw", import: "default" });
const stageHtmlFiles = import.meta.glob<string>("../../demos/*/stage.html", { eager: true, query: "?raw", import: "default" });
const stageCssFiles = import.meta.glob<string>("../../demos/*/stage.css", { eager: true, query: "?raw", import: "default" });

let highlighter: Awaited<ReturnType<typeof createHighlighter>> | undefined;

export async function loadDemos(): Promise<Demo[]> {
  highlighter ??= await createHighlighter({ themes: [theme as unknown as ThemeRegistration], langs: ["dart"] });
  const demos = Object.entries(demoFiles).map(([path, json]) => {
    const folder = path.replace("../../demos/", "").split("/")[0];
    const pick = (files: Record<string, string>, name: string) => files[`../../demos/${folder}/${name}`] ?? "";
    const source = pick(dartFiles, "web/main.dart").trimEnd();
    return {
      ...json,
      source,
      sourceHtml: highlighter!.codeToHtml(source, { lang: "dart", theme: "bindgen" }),
      stageHtml: pick(stageHtmlFiles, "stage.html"),
      stageCss: pick(stageCssFiles, "stage.css"),
    };
  });
  return demos.sort((a, b) => a.order - b.order);
}

// "matter-js 0.20.0" or "leaflet 1.9.4 and h3-js 4.5.0".
export function libraryList(demo: Demo): string {
  const names = demo.libraries.map((library) => `${library.package} ${library.version}`);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

// The name build-demos.mjs gives a library's licence file in the demo's lib/ folder.
export const licenceSlug = (name: string) => name.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "");

// Which dart_bindgen this site was built with, in a sentence, for pages that say
// what generated the bindings. The same file the Generator page prints.
export function generatorBuild(): string {
  const source = sourceJson as { kind: "local" | "published"; version: string; commit?: string; branch?: string; dirty?: boolean };
  return source.kind === "published"
    ? `dart_bindgen ${source.version}, published on npm`
    : `dart_bindgen ${source.version}, a local build of the generator's ${source.branch} branch at commit ${source.commit?.slice(0, 7)}${source.dirty ? " plus uncommitted changes" : ""}`;
}

// Backticks in a demo's own text become inline code.
export function withCode(text: string): string {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return escaped.replace(/`([^`]+)`/g, "<code>$1</code>");
}
