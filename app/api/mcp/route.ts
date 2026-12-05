import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildLeashMcpServer } from "@/lib/mcp/leash-mcp";

/**
 * Leash MCP server over Streamable HTTP (stateless). Add this URL to an Oasis room or any remote
 * MCP client: https://<public host>/api/mcp. Optional auth: set LEASH_MCP_TOKEN and send
 * `Authorization: Bearer <token>`.
 */
async function handleMcp(req: Request): Promise<Response> {
  const token = process.env.LEASH_MCP_TOKEN?.trim();
  if (token && req.headers.get("authorization") !== `Bearer ${token}`) {
    return Response.json({ jsonrpc: "2.0", error: { code: -32001, message: "unauthorized" }, id: null }, { status: 401 });
  }
  const server = buildLeashMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const POST = handleMcp;
export const GET = handleMcp;
export const DELETE = handleMcp;
