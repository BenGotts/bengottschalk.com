import type { Metadata } from "next";
import { TIMER_NAME } from "@bengottschalk/content/site";
import OAuthConsent from "@/components/oauth/OAuthConsent";
import OAuthShell from "@/components/oauth/OAuthShell";
import { requesterOf, SCOPE_TEXT, verifiedRequest, type PageSearchParams } from "@/server/oauth-pages";

export const metadata: Metadata = { title: `Connect an app · ${TIMER_NAME}`, robots: { index: false } };

// Asks the signed-in person whether an app like Claude may read their solves
// (see src/lib/auth.ts). Asked once per app; the answer is remembered.
export default async function Page({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const request = await verifiedRequest(await searchParams);
  if (!request) {
    return (
      <OAuthShell title="This link has expired">
        <p className="text-muted">Go back to the app you were connecting and try again.</p>
      </OAuthShell>
    );
  }
  const requester = await requesterOf(request, { withClient: true });
  const who = requester.host ?? requester.name ?? "An app";
  return (
    <OAuthShell title={`Connect ${who}?`}>
      {requester.name && requester.host && (
        <p className="text-sm text-muted">It calls itself “{requester.name}”.</p>
      )}
      <p>It&apos;s asking to:</p>
      <ul className="list-disc space-y-1 pl-5">
        {requester.scopes.map((scope) => <li key={scope}>{SCOPE_TEXT[scope] ?? scope}</li>)}
      </ul>
      {requester.redirectHost && (
        <p className="text-sm text-muted">
          You&apos;ll go back to <strong className="text-base-content">{requester.redirectHost}</strong>.
          {requester.loopback && " That's an app on this computer: only allow it if you just started connecting one."}
        </p>
      )}
      <p className="text-sm text-muted">It can only read, never change anything. You can disconnect it from the app at any time.</p>
      <OAuthConsent />
    </OAuthShell>
  );
}
