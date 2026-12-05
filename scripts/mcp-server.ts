/**
 * Leash MCP server over stdio (local MCP clients). For Oasis use the HTTP endpoint /api/mcp.
 *   npm run mcp
 */
import "../lib/load-env";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildLeashMcpServer } from "../lib/mcp/leash-mcp";

buildLeashMcpServer()
  .connect(new StdioServerTransport())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
