import { describe, expect, it } from "vitest";
import { accountChannel } from "./pad";
import { handleRealtimeToken, PAD_CHANNELS, realtimeCapability, realtimeClientId, TOKEN_TTL_MS } from "./realtime";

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

describe("realtimeClientId", () => {
  it("is the account's when signed in, the same on every device, without giving the user ID away", () => {
    const id = realtimeClientId("u1", "s", "device-aaaa");
    expect(id).toBe(realtimeClientId("u1", "s", "device-bbbb"));
    expect(id).toMatch(/^user:/);
    expect(id).not.toContain("u1");
    expect(id).not.toBe(realtimeClientId("u2", "s", null));
  });

  it("is the device's own when signed out", () => {
    expect(realtimeClientId(null, "s", "0b6c2a8e-1f2d-4e5f-9a7b-3c4d5e6f7a8b")).toBe("device:0b6c2a8e-1f2d-4e5f-9a7b-3c4d5e6f7a8b");
  });

  it("refuses a missing or malformed device ID", () => {
    expect(realtimeClientId(null, "s", null)).toBeNull();
    expect(realtimeClientId(null, "s", "short")).toBeNull();
    expect(realtimeClientId(null, "s", "user:someone-elses")).toBeNull();
  });
});

describe("handleRealtimeToken", () => {
  const request = new Request("https://timer.test/api/realtime/token?device=0b6c2a8e-1f2d-4e5f-9a7b-3c4d5e6f7a8b");

  it("signs a token request for the person's channels", async () => {
    let asked: { capability: string; clientId: string; ttl: number } | null = null;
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
    expect(asked!.clientId).toBe(realtimeClientId("u1", "s", null));
  });

  it("still gives the pairing channels when signed out, or when the session can't be read", async () => {
    for (const getSession of [null, async () => null, async () => Promise.reject(new Error("db down"))]) {
      let asked = { capability: "", clientId: "" };
      const response = await handleRealtimeToken(request, {
        getSession,
        secret: "s",
        createTokenRequest: async (params) => {
          asked = params;
          return {};
        },
      });
      expect(response.status).toBe(200);
      expect(JSON.parse(asked.capability)).toEqual({ [PAD_CHANNELS]: ["publish", "subscribe"] });
      expect(asked.clientId).toBe("device:0b6c2a8e-1f2d-4e5f-9a7b-3c4d5e6f7a8b");
    }
  });

  it("refuses a signed-out request without a device ID", async () => {
    const response = await handleRealtimeToken(new Request("https://timer.test/api/realtime/token"), {
      getSession: null,
      secret: "s",
      createTokenRequest: async () => ({}),
    });
    expect(response.status).toBe(400);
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
