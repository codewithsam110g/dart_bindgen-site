// The demos in demos/, read when the site builds. Each demo is a folder with a
// demo.json (the facts the page prints), the Dart program that is compiled
// (web/main.dart, shown on the page exactly as it is), and the markup and styles
// of the demo's own controls (stage.html, stage.css).
import { createHighlighter, type ThemeRegistration } from "shiki";
import theme from "./shiki-theme.json";
import sourceJson from "./generator-source.json";

export interface Demo {
  id: string;
  title: string;
  pitch: string;
  intro: string;
  shows: string;
  notes: string[];
  library: { package: string; version: string; license: string; global: string; files: string[] };
  typings: { package: string; version: string; license: string; entry: string };
  bindings: { package: string; library: string; flags: string[] };
  compilers: string[];
  budget: { kb: number };
  source: string;
  sourceHtml: string;
  stageHtml: string;
  stageCss: string;
}

const demoFiles = import.meta.glob<Omit<Demo, "source" | "sourceHtml" | "stageHtml" | "stageCss">>("../../demos/*/demo.json", {
  eager: true,
  import: "default",
});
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
  return demos.sort((a, b) => a.title.localeCompare(b.title));
}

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
