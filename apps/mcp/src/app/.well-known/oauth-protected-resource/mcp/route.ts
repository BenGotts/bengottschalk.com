import { ISSUER, RESOURCE, SOLVES_SCOPE } from "@/lib/auth";

// RFC 9728 protected resource metadata: tells MCP clients like Claude that the
// timer's OAuth server issues tokens for this server's personal tools.
export function GET() {
  return Response.json({
    resource: RESOURCE,
    authorization_servers: [ISSUER],
    scopes_supported: [SOLVES_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Ben Gottschalk MCP server",
  }, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS" } });
}
