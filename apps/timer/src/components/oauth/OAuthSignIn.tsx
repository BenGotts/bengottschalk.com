"use client";

import { useState } from "react";
import { signInWithWca } from "@/lib/auth-client";

/**
 * Signs in with WCA. The auth client sends the page's signed request along
 * (oauthProviderClient), so after WCA the OAuth server carries on by itself.
 */
export default function OAuthSignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="btn btn-primary w-full"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void signInWithWca().then((message) => {
            if (message) {
              setError(message);
              setBusy(false);
            }
            return undefined;
          });
        }}
      >
        Sign in with WCA
      </button>
      {error && <output className="block text-sm text-error">{error}</output>}
    </div>
  );
}
