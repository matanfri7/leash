/**
 * Forensic audit trail (sponsor: Archil). For every payment request the agent run's evidence is
 * written to an Archil disk:
 *   runs/<agentId>/<requestId>/
 *     manifest.json      file list with sha256 of each file
 *     decision.json      risk result (color, score, signals, provenance), cart, merchant, mandate id
 *     reasoning.txt      the reasoning trace captured by the harness
 *     justification.txt  the agent's (untrusted) justification
 *     pages/NN-<domain>.html / .txt   every visited page: raw HTML and extracted text
 */
import { createHash } from "node:crypto";
import type { Collections } from "./db";
import { getFile, putFiles, storeLabel, type EvidenceStore } from "./integrations/archil";
import type { PaymentRequest } from "./types";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9.-]+/g, "-").slice(0, 60) || "page";

export interface EvidenceManifest {
  requestId: string;
  agentId: string;
  createdAt: string;
  store: EvidenceStore;
  prefix: string;
  files: { name: string; bytes: number; sha256: string; contentType: string }[];
}

export async function storeEvidence(c: Collections, r: PaymentRequest) {
  const prefix = `runs/${r.agentId}/${r._id}`;
  const files: { name: string; body: string; contentType: string }[] = [
    {
      name: "decision.json",
      contentType: "application/json",
      body: JSON.stringify(
        {
          requestId: r._id,
          agentId: r.agentId,
          mandateId: r.mandateId,
          merchant: r.merchant,
          amount: r.amount,
          cart: r.cart,
          status: r.status,
          enforced: r.enforced,
          risk: r.risk,
          createdAt: r.createdAt,
        },
        null,
        2,
      ),
    },
    { name: "reasoning.txt", contentType: "text/plain", body: r.context.reasoningTrace || "(no reasoning trace captured)" },
    { name: "justification.txt", contentType: "text/plain", body: r.justification },
  ];
  r.context.visitedPages.forEach((p, i) => {
    const base = `pages/${String(i + 1).padStart(2, "0")}-${slug(p.domain || p.url)}`;
    if (p.html) files.push({ name: `${base}.html`, contentType: "text/html", body: p.html });
    files.push({ name: `${base}.txt`, contentType: "text/plain", body: `URL: ${p.url}\nFetched: ${new Date(p.fetchedAt).toISOString()}\n\n${p.text}` });
  });

  const manifest: Omit<EvidenceManifest, "store"> = {
    requestId: r._id,
    agentId: r.agentId,
    createdAt: new Date().toISOString(),
    prefix,
    files: files.map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.body), sha256: sha(f.body), contentType: f.contentType })),
  };
  const res = await putFiles([
    ...files.map((f) => ({ key: `${prefix}/${f.name}`, body: f.body, contentType: f.contentType })),
    { key: `${prefix}/manifest.json`, body: JSON.stringify(manifest, null, 2), contentType: "application/json" },
  ]);
  const evidencePath = storeLabel(res.store, prefix);
  await c.requests.updateOne({ _id: r._id }, { $set: { evidencePath, evidenceStore: res.store } });
  return { evidencePath, store: res.store, error: res.error };
}

export async function readEvidence(r: PaymentRequest & { evidenceStore?: EvidenceStore }, file?: string) {
  const store = r.evidenceStore ?? "local";
  const prefix = `runs/${r.agentId}/${r._id}`;
  const manifest = JSON.parse(await getFile(store, `${prefix}/manifest.json`)) as Omit<EvidenceManifest, "store">;
  if (!file) return { manifest: { ...manifest, store }, content: null as string | null };
  const entry = manifest.files.find((f) => f.name === file);
  if (!entry) throw new Error("no such evidence file");
  const content = await getFile(store, `${prefix}/${entry.name}`);
  const intact = sha(content) === entry.sha256;
  return { manifest: { ...manifest, store }, content, entry, intact };
}
