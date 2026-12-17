import { getAuth, mcpResource } from "@/lib/auth";
import { getDb } from "@/server/db";
import { mineHandler } from "@/server/mine";

// The signed-in person's own solves, for the MCP server: see src/server/mine.ts.
export async function GET(request: Request) {
  const auth = getAuth();
  const db = getDb();
  if (!auth || !db) return Response.json({ error: "Sign-in isn't set up on this server." }, { status: 503 });
  return mineHandler({ auth, db, resource: mcpResource() })(request);
}
