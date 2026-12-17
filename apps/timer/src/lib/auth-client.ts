"use client";

import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import type { Auth } from "./auth";

// oauthProviderClient carries an MCP client's sign-in request (the signed
// query on /oauth/sign-in and /oauth/consent) through signing in and consenting.
export const authClient = createAuthClient({ plugins: [inferAdditionalFields<Auth>(), oauthProviderClient()] });

/**
 * Sends the person to WCA to sign in, then back to the timer. Resolves with
 * an error message if sign-in couldn't start (the page stays put then).
 */
export async function signInWithWca(): Promise<string | null> {
  const message = "Couldn't start signing in with WCA. Try again in a moment.";
  try {
    const { error } = await authClient.signIn.social({ provider: "wca", callbackURL: window.location.pathname });
    return error ? message : null;
  } catch {
    return message;
  }
}
