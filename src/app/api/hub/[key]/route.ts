import { createHash, timingSafeEqual } from "node:crypto";
import { hubMetrics } from "@/lib/hub";

// A minimal read-only MCP server (Streamable HTTP, stateless) with one tool, so the Hotsourced hub on
// claude.ai can read the Tech numbers through a Claude connector. The secret in the URL is the access
// check, because proxy.ts lets this path through without a login. It can only return hubMetrics().

export const dynamic = "force-dynamic";

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const TOOL = {
  name: "get_tech_metrics",
  title: "Get Tech metrics",
  description:
    "Hotsourced Tech team totals for this quarter and the last: story points, bugs by severity against their limits, and code audit issues by month. Team totals only.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

const sha256 = (s: string) => createHash("sha256").update(s).digest();

function allowed(key: string) {
  const secret = process.env.HUB_KEY;
  // A short or missing key would make the URL guessable, so treat it as switched off.
  return !!secret && secret.length >= 32 && timingSafeEqual(sha256(key), sha256(secret));
}

const reply = (id: unknown, body: object) =>
  Response.json({ jsonrpc: "2.0", id: id ?? null, ...body }, { headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  if (!allowed((await params).key)) return new Response("Not found", { status: 404 });

  const msg = await req.json().catch(() => null);
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.method !== "string") {
    return reply(null, { error: { code: -32600, message: "Invalid request" } });
  }
  if (msg.id === undefined) return new Response(null, { status: 202 }); // a notification needs no answer

  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return reply(msg.id, {
        result: {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: {} },
          serverInfo: { name: "Dev Performance", version: "1.0.0" },
        },
      });
    }
    case "ping":
      return reply(msg.id, { result: {} });
    case "tools/list":
      return reply(msg.id, { result: { tools: [TOOL] } });
    case "tools/call": {
      if (msg.params?.name !== TOOL.name) return reply(msg.id, { error: { code: -32602, message: "Unknown tool" } });
      try {
        const metrics = await hubMetrics();
        return reply(msg.id, {
          result: { content: [{ type: "text", text: JSON.stringify(metrics) }], structuredContent: metrics },
        });
      } catch (e) {
        console.error("hub metrics failed", e);
        return reply(msg.id, {
          result: { content: [{ type: "text", text: "Couldn't read the metrics." }], isError: true },
        });
      }
    }
    default:
      return reply(msg.id, { error: { code: -32601, message: "Method not found" } });
  }
}
