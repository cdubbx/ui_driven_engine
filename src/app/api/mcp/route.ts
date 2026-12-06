import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { mcpActor } from "../../../server/auth";
import { boundedJson, publicError, verifyOrigin } from "../../../server/http";
import { workspaceMcp } from "../../../server/mcp/tools";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    verifyOrigin(request, false);
    const actor = await mcpActor(request.headers.get("authorization"));
    const parsedBody = await boundedJson(request);
    const server = workspaceMcp(actor);
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    try {
      await server.connect(transport);
      const reply = await transport.handleRequest(request, { parsedBody });
      reply.headers.set("Cache-Control", "no-store");
      return reply;
    } finally {
      await server.close();
    }
  } catch (error) {
    const failure = publicError(error);
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (failure.status === 401) headers.set("WWW-Authenticate", 'Bearer realm="Lesson Lab"');
    return Response.json({ error: failure.message }, { status: failure.status, headers });
  }
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
}
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
