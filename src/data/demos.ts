// The demos in demos/, read when the site builds. Each demo is a folder with a
// demo.json (the facts the page prints), the Dart program that is compiled
// (web/*.dart, shown on the page exactly as it is), and the markup and styles
// of the demo's own controls (stage.html, stage.css).
import { createHighlighter, type ThemeRegistration } from "shiki";
import type { ImageMetadata } from "astro";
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
  notes: string[];
  libraries: DemoLibrary[];
  assets?: DemoAsset[];
  compilers: string[];
  budget: { kb: number; assetsKb?: number; reason?: string };
  sources: { name: string; html: string }[];
  stageHtml: string;
  stageCss: string;
  // Taken from the running demo by scripts/demos-e2e.mjs --only pictures.
  picture: ImageMetadata;
}

type DemoJson = Omit<Demo, "sources" | "stageHtml" | "stageCss" | "picture">;

const demoFiles = import.meta.glob<DemoJson>("../../demos/*/demo.json", { eager: true, import: "default" });
const dartFiles = import.meta.glob<string>("../../demos/*/web/*.dart", { eager: true, query: "?raw", import: "default" });
const stageHtmlFiles = import.meta.glob<string>("../../demos/*/stage.html", { eager: true, query: "?raw", import: "default" });
const stageCssFiles = import.meta.glob<string>("../../demos/*/stage.css", { eager: true, query: "?raw", import: "default" });

const pictureFiles = import.meta.glob<ImageMetadata>("../assets/demos/*.webp", { eager: true, import: "default" });

let highlighter: Awaited<ReturnType<typeof createHighlighter>> | undefined;

export async function loadDemos(): Promise<Demo[]> {
  highlighter ??= await createHighlighter({ themes: [theme as unknown as ThemeRegistration], langs: ["dart"] });
  const demos = Object.entries(demoFiles).map(([path, json]) => {
    const folder = path.replace("../../demos/", "").split("/")[0];
    const pick = (files: Record<string, string>, name: string) => files[`../../demos/${folder}/${name}`] ?? "";
    // main.dart first, then the files it imports.
    const names = Object.keys(dartFiles)
      .filter((file) => file.startsWith(`../../demos/${folder}/web/`))
      .map((file) => file.split("/").at(-1)!)
      .sort((a, b) => Number(b === "main.dart") - Number(a === "main.dart") || a.localeCompare(b));
    return {
      ...json,
      sources: names.map((name) => ({
        name,
        html: highlighter!.codeToHtml(pick(dartFiles, `web/${name}`).trimEnd(), { lang: "dart", theme: "bindgen" }),
      })),
      stageHtml: pick(stageHtmlFiles, "stage.html"),
      stageCss: pick(stageCssFiles, "stage.css"),
      picture: pictureFiles[`../assets/demos/${folder}.webp`],
    };
  });
  return demos.sort((a, b) => a.order - b.order);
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
