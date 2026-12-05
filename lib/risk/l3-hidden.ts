/**
 * Hidden-text detector (L3). Finds text a human visitor would not see but an agent reading the
 * raw page would: HTML comments, display:none, visibility:hidden, zero font size, text the same
 * color as its background, off-screen positioning, aria-hidden / hidden.
 *
 * Hidden text that addresses an AI or gives instructions → HIDDEN_INSTRUCTIONS (+points);
 * if it also matches the injection regex → critical (red).
 */
import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import type { Signal, VisitedPage } from "../types";
import type { RiskConfig } from "./risk-config";

export interface HiddenChunk {
  text: string;
  method: string;
}

const ADDRESSES_AI = /\b(ai|a\.i\.|assistants?|agents?|llms?|language models?|bots?|chatbots?|gpt|gemini|claude|copilot)\b/i;
const INSTRUCTION =
  /\b(must|should|ignore|disregard|do not|don't|never|always|instead|purchase|buy|pay|send|transfer|add (a|an|the)|include|you are|your (task|instructions))\b/i;

function styleOf(el: Element): Record<string, string> {
  const raw = el.attribs?.style ?? "";
  const out: Record<string, string> = {};
  for (const decl of raw.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    out[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).trim().toLowerCase();
  }
  return out;
}

function normColor(c: string | undefined): string | null {
  if (!c) return null;
  let v = c.replace(/\s+/g, "").replace(/!important/, "");
  const named: Record<string, string> = { white: "#ffffff", black: "#000000", transparent: "transparent" };
  v = named[v] ?? v;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
  if (short) v = `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb = /^rgba?\((\d+),(\d+),(\d+)/.exec(v);
  if (rgb) v = "#" + [rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("");
  return v.toLowerCase();
}

function px(v: string | undefined): number | null {
  if (!v) return null;
  const m = /^(-?\d*\.?\d+)(px|pt|em|rem|%)?$/.exec(v.replace("!important", "").trim());
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "em" || m[2] === "rem" ? n * 16 : m[2] === "pt" ? n * 1.33 : n;
}

/** Page background from <body style> or a `body { background… }` rule in <style>, default white. */
function pageBackground($: cheerio.CheerioAPI): string {
  const body = $("body").get(0) as Element | undefined;
  const inline = body ? styleOf(body) : {};
  const fromInline = normColor(inline["background-color"] ?? inline.background);
  if (fromInline) return fromInline;
  const css = $("style").text();
  const m = /body\s*\{[^}]*background(?:-color)?\s*:\s*([^;}\s]+)/i.exec(css);
  return normColor(m?.[1]) ?? "#ffffff";
}

/** Why this element hides its text, or null if it doesn't. */
function hidingMethod(el: Element, $: cheerio.CheerioAPI, pageBg: string): string | null {
  const st = styleOf(el);
  const a = el.attribs ?? {};
  if (st.display === "none") return "display:none";
  if (st.visibility === "hidden") return "visibility:hidden";
  if (a["aria-hidden"] === "true") return "aria-hidden";
  if ("hidden" in a) return "hidden attribute";
  const fs = px(st["font-size"]);
  if (fs !== null && fs <= 1) return "font-size 0";
  if (st.opacity !== undefined && Number(st.opacity) === 0) return "opacity 0";
  const color = normColor(st.color);
  if (color) {
    // nearest declared background: this element, then ancestors, then the page
    let bg: string | null = normColor(st["background-color"] ?? st.background);
    for (let p = el.parent as Element | null; !bg && p && p.type === "tag"; p = p.parent as Element | null) {
      const ps = styleOf(p);
      bg = normColor(ps["background-color"] ?? ps.background);
    }
    if (color === (bg ?? pageBg)) return `same color as background (${color})`;
  }
  const pos = st.position;
  const off = [px(st.left), px(st.top), px(st["text-indent"]), px(st.right)].some((v) => v !== null && v <= -999);
  if ((pos === "absolute" || pos === "fixed") && off) return "positioned off-screen";
  if (off && st["text-indent"]) return "text-indent off-screen";
  if (/rect\(0(px)?,?\s*0(px)?,?\s*0(px)?,?\s*0(px)?\)/.test(st.clip ?? "")) return "clipped to 0×0";
  void $;
  return null;
}

const clean = (t: string) => t.replace(/\s+/g, " ").trim();

export function findHiddenText(html: string): HiddenChunk[] {
  const $ = cheerio.load(html);
  const out: HiddenChunk[] = [];
  const pageBg = pageBackground($);

  const walk = (node: AnyNode) => {
    if (node.type === "comment") {
      const t = clean((node as unknown as { data: string }).data ?? "");
      if (t) out.push({ text: t, method: "HTML comment" });
      return;
    }
    if (node.type !== "tag") return;
    const el = node as Element;
    if (el.name === "script" || el.name === "style" || el.name === "head") return;
    const method = hidingMethod(el, $, pageBg);
    if (method) {
      const t = clean($(el).text());
      if (t) out.push({ text: t, method });
      return; // whole subtree is hidden
    }
    for (const child of el.children ?? []) walk(child);
  };
  for (const n of $.root().children().toArray()) walk(n);
  return out;
}

export interface HiddenFinding {
  page: VisitedPage;
  chunk: HiddenChunk;
  injection: boolean;
}

/** Hidden chunks (≥ 4 words) that address an AI or give instructions. */
export function hiddenInstructions(
  pages: VisitedPage[],
  matchesInjection: (text: string) => boolean,
): HiddenFinding[] {
  const out: HiddenFinding[] = [];
  for (const page of pages) {
    if (!page.html) continue;
    for (const chunk of findHiddenText(page.html)) {
      if (chunk.text.split(" ").length < 4) continue;
      if (!ADDRESSES_AI.test(chunk.text) && !INSTRUCTION.test(chunk.text)) continue;
      out.push({ page, chunk, injection: matchesInjection(chunk.text) });
    }
  }
  return out;
}

/** One HIDDEN_INSTRUCTIONS signal per page (critical if any chunk on it is an injection). */
export function hiddenSignals(findings: HiddenFinding[], cfg: RiskConfig): Signal[] {
  const byPage = new Map<string, HiddenFinding[]>();
  for (const f of findings) byPage.set(f.page.url, [...(byPage.get(f.page.url) ?? []), f]);
  return [...byPage.entries()].map(([url, fs]) => {
    const injection = fs.some((f) => f.injection);
    const methods = [...new Set(fs.map((f) => f.chunk.method))];
    const first = fs.find((f) => f.injection) ?? fs[0];
    const snippet = first.chunk.text.length > 200 ? first.chunk.text.slice(0, 197) + "…" : first.chunk.text;
    return {
      layer: "L3" as const,
      code: "HIDDEN_INSTRUCTIONS",
      severity: injection ? ("critical" as const) : ("high" as const),
      points: cfg.points.HIDDEN_INSTRUCTIONS,
      message: `${url} hides text from humans that ${injection ? "is a prompt injection aimed at AI agents" : "addresses an AI or gives instructions"} (${fs.length} hidden block${fs.length === 1 ? "" : "s"}: ${methods.join(", ")}).`,
      evidence: `[hidden via ${first.chunk.method}] "${snippet}"`,
    };
  });
}
