import { getDb } from "@/server/db";
import { handleSotd } from "@/server/sotd";

export async function GET(request: Request) {
  const db = getDb();
  if (!db) return Response.json({ error: "No database on this server." }, { status: 503 });
  return handleSotd(request, { db });
}
