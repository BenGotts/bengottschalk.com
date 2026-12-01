import { createHttpClient } from "@ably/pubsub-server";
import { getAuth } from "@/lib/auth";
import { serverEnv } from "@/server/env";
import { handleRealtimeToken } from "@/server/realtime";

export async function GET(request: Request) {
  const key = serverEnv("ABLY_API_KEY");
  if (!key) return Response.json({ error: "Realtime isn't set up on this server." }, { status: 503 });
  const auth = getAuth();
  // The server package, so this isn't counted as a user. Signs locally with the key: no request to Ably.
  const ably = createHttpClient({ key });
  return handleRealtimeToken(request, {
    getSession: auth ? (headers) => auth.api.getSession({ headers }) : null,
    secret: serverEnv("BETTER_AUTH_SECRET"),
    createTokenRequest: (params) => ably.auth.createTokenRequest(params),
  });
}
