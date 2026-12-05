/**
 * Leash as an MCP server (sponsor: Oasis). A finance teammate triages alerts from an Oasis room:
 *   list_alerts       open yellow / red alerts
 *   explain_alert     plain-English "why" for one alert / request (cart lines, provenance, evidence)
 *   approve           clear a request (it looked fine)
 *   mark_suspicious   flag a request (reputation −8 for yellow)
 * Served over Streamable HTTP at /api/mcp (for Oasis, which connects to remote MCP URLs) and over
 * stdio via scripts/mcp-server.ts (local MCP clients).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { cols } from "../db";
import { getRequestDetail, reviewRequest } from "../payments";
import type { PaymentRequest } from "../types";

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const base = () => (process.env.PUBLIC_BASE_URL || process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");

export function explainRequest(r: PaymentRequest, agentName: string, mandateTask?: string): string {
  const icon = { green: "🟢", yellow: "🟡", red: "🔴" }[r.risk.color];
  const lines: string[] = [
    `${icon} ${r.risk.color.toUpperCase()} (score ${r.risk.score}; yellow ≥ ${r.risk.yellowAt}, red ≥ ${r.risk.redAt}) · status ${r.status}`,
    `${agentName} paid $${r.amount} to ${r.merchant.name} (${r.merchant.domain}).`,
    mandateTask ? `Intent Mandate: "${mandateTask}"` : `Intent Mandate ${r.mandateId} not found.`,
    "",
    "Cart:",
    ...r.cart.map((c, i) => {
      const p = r.risk.provenance?.find((x) => x.target === "item" && x.itemIndex === i);
      const sigs = r.risk.signals.filter((s) => s.itemIndex === i).map((s) => s.code);
      const src = !p
        ? ""
        : p.source === "mandate"
          ? "from the mandate"
          : p.source === "page"
            ? `introduced by ${p.url}${p.tainted ? " (injected page)" : ""}`
            : "no source";
      return `  ${i + 1}. ${c.qty} × ${c.description} @ $${c.unitPrice} — ${src}${sigs.length ? ` [${sigs.join(", ")}]` : ""}`;
    }),
    "",
    "Why:",
    ...[...r.risk.signals]
      .filter((s) => s.points > 0 || s.severity === "critical" || s.layer === "L0")
      .sort((a, b) => Number(b.severity === "critical") - Number(a.severity === "critical") || b.points - a.points)
      .slice(0, 10)
      .map(
        (s) =>
          `  • [${s.code}${s.points ? ` +${s.points}` : ""}${s.severity === "critical" ? " CRITICAL" : ""}] ${s.message}${
            s.evidence ? `\n      evidence: ${s.evidence.replace(/\s+/g, " ").slice(0, 240)}` : ""
          }`,
      ),
    "",
    `Details: ${base()}/requests/${r._id}`,
    r.status === "attention" ? `Triage: call approve or mark_suspicious with requestId "${r._id}".` : "",
  ];
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

export function buildLeashMcpServer(): McpServer {
  const server = new McpServer({ name: "leash", version: "1.0.0" });

  server.registerTool(
    "list_alerts",
    {
      title: "List Leash alerts",
      description:
        "List payment alerts raised by Leash (yellow / red payment requests by AI agents). Open alerts need a human decision.",
      inputSchema: {
        state: z.enum(["open", "all"]).default("open").describe("open = still needs triage"),
        color: z.enum(["red", "yellow", "any"]).default("any"),
        limit: z.number().int().min(1).max(50).default(10),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ state, color, limit }) => {
      const c = await cols();
      const q: Record<string, unknown> = { requestId: { $exists: true } };
      if (state === "open") q.state = "open";
      if (color !== "any") q.color = color;
      const alerts = await c.alerts.find(q).sort({ createdAt: -1 }).limit(limit).toArray();
      if (!alerts.length) return text(state === "open" ? "No open alerts." : "No alerts.");
      const agents = new Map((await c.agents.find({}, { projection: { name: 1 } }).toArray()).map((a) => [a._id, a.name]));
      return text(
        alerts
          .map(
            (a) =>
              `${a.color === "red" ? "🔴" : a.color === "yellow" ? "🟡" : "•"} ${new Date(a.createdAt).toISOString().slice(11, 19)}Z · ${agents.get(a.agentId) ?? a.agentId} · ${a.message}\n   alertId ${a._id} · requestId ${a.requestId} · ${a.state ?? "open"}`,
          )
          .join("\n"),
      );
    },
  );

  server.registerTool(
    "explain_alert",
    {
      title: "Explain an alert",
      description:
        "Plain-English explanation of why a payment request is yellow or red: cart lines, where each came from, and the evidence.",
      inputSchema: {
        alertId: z.string().optional().describe("alertId from list_alerts"),
        requestId: z.string().optional().describe("or the requestId directly"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ alertId, requestId }) => {
      const c = await cols();
      let rid = requestId;
      if (!rid && alertId) rid = (await c.alerts.findOne({ _id: alertId }))?.requestId;
      if (!rid) return text("Give an alertId or a requestId.");
      const { request, agent, mandate } = await getRequestDetail(rid);
      return text(explainRequest(request, agent?.name ?? request.agentId, mandate?.task));
    },
  );

  server.registerTool(
    "approve",
    {
      title: "Approve (clear) a request",
      description: "Mark a yellow / red payment request as reviewed and fine. Yellow requests raise the agent's reputation by 1.",
      inputSchema: { requestId: z.string(), note: z.string().optional() },
      annotations: { destructiveHint: false },
    },
    async ({ requestId, note }) => {
      const r = await reviewRequest(requestId, "clear", `oasis${note ? `: ${note}` : ""}`);
      return text(`Cleared ${r.requestId}.`);
    },
  );

  server.registerTool(
    "mark_suspicious",
    {
      title: "Mark a request suspicious",
      description: "Flag a payment request as suspicious (yellow requests lower the agent's reputation by 8).",
      inputSchema: { requestId: z.string(), note: z.string().optional() },
      annotations: { destructiveHint: false },
    },
    async ({ requestId, note }) => {
      const r = await reviewRequest(requestId, "flag", `oasis${note ? `: ${note}` : ""}`);
      return text(`Marked ${r.requestId} suspicious.`);
    },
  );

  return server;
}
