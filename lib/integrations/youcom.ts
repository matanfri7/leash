/**
 * You.com Search API (https://you.com/docs/api-reference/search/v1-search)
 *   POST https://ydc-index.io/v1/search   header X-API-Key   body { query, count }
 *   → results.web[] { url, title, description, snippets[] }
 * Env: YOU_API_KEY (or YDC_API_KEY).
 */
import { fetchJson } from "./_base";

export interface WebResult {
  url: string;
  title: string;
  description: string;
  snippets: string[];
}

const key = () => (process.env.YOU_API_KEY || process.env.YDC_API_KEY || "").trim();
export const youConfigured = () => !!key();

export async function youSearch(query: string, count = 5): Promise<WebResult[]> {
  if (!youConfigured()) throw new Error("YOU_API_KEY not set");
  const json = await fetchJson<{ results?: { web?: Partial<WebResult>[] } }>("https://ydc-index.io/v1/search", {
    method: "POST",
    headers: { "X-API-Key": key(), "content-type": "application/json" },
    body: JSON.stringify({ query, count }),
  });
  return (json.results?.web ?? []).map((w) => ({
    url: String(w.url ?? ""),
    title: String(w.title ?? ""),
    description: String(w.description ?? ""),
    snippets: Array.isArray(w.snippets) ? w.snippets.map(String).slice(0, 3) : [],
  }));
}
