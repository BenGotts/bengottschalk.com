import { describe, expect, it } from "vitest";
import { accountChannel } from "./pad";
import { handleRealtimeToken, PAD_CHANNELS, realtimeCapability, TOKEN_TTL_MS } from "./realtime";

describe("realtimeCapability", () => {
  it("only allows the pairing channels when signed out", () => {
    expect(realtimeCapability(null, "s")).toEqual({ [PAD_CHANNELS]: ["publish", "subscribe"] });
  });

  it("adds the person's own account channel when signed in", () => {
    const capability = realtimeCapability("u1", "s");
    expect(Object.keys(capability).toSorted()).toEqual([accountChannel("u1", "s"), PAD_CHANNELS].toSorted());
    expect(capability).not.toHaveProperty(accountChannel("u2", "s"));
  });

  it("leaves the account channel out without the secret that names it", () => {
    expect(Object.keys(realtimeCapability("u1", undefined))).toEqual([PAD_CHANNELS]);
  });
});

const signedIn = async () => ({ user: { id: "u1" } });

describe("handleRealtimeToken", () => {
  const request = new Request("https://timer.test/api/realtime/token");

  it("signs a token request for the person's channels", async () => {
    let asked: { capability: string; ttl: number } | null = null;
    const response = await handleRealtimeToken(request, {
      getSession: signedIn,
      secret: "s",
      createTokenRequest: async (params) => {
        asked = params;
        return { keyName: "app.key", mac: "signed" };
      },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ keyName: "app.key", mac: "signed" });
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(asked).not.toBeNull();
    expect(JSON.parse(asked!.capability)).toEqual(realtimeCapability("u1", "s"));
    expect(asked!.ttl).toBe(TOKEN_TTL_MS);
  });

  it("still gives the pairing channels when signed out, or when the session can't be read", async () => {
    for (const getSession of [null, async () => null, async () => Promise.reject(new Error("db down"))]) {
      let capability = "";
      const response = await handleRealtimeToken(request, {
        getSession,
        secret: "s",
        createTokenRequest: async (params) => {
          capability = params.capability;
          return {};
        },
      });
      expect(response.status).toBe(200);
      expect(JSON.parse(capability)).toEqual({ [PAD_CHANNELS]: ["publish", "subscribe"] });
    }
  });

  it("reports a failure to sign", async () => {
    const response = await handleRealtimeToken(request, {
      getSession: signedIn,
      secret: "s",
      createTokenRequest: async () => Promise.reject(new Error("bad key")),
    });
    expect(response.status).toBe(502);
  });
});
