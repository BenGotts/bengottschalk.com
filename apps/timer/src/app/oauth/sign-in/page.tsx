import type { Metadata } from "next";
import { TIMER_NAME } from "@bengottschalk/content/site";
import OAuthSignIn from "@/components/oauth/OAuthSignIn";
import OAuthShell from "@/components/oauth/OAuthShell";
import { requesterOf, verifiedRequest, type PageSearchParams } from "@/server/oauth-pages";

export const metadata: Metadata = { title: `Sign in · ${TIMER_NAME}`, robots: { index: false } };

// Where the timer's OAuth server sends people who aren't signed in when an
// app like Claude asks to connect (see src/lib/auth.ts). Signing in with WCA
// carries the request on to the consent page.
export default async function Page({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const request = await verifiedRequest(await searchParams);
  if (!request) {
    return (
      <OAuthShell title="This link has expired">
        <p className="text-muted">Go back to the app you were connecting and try again.</p>
      </OAuthShell>
    );
  }
  const requester = await requesterOf(request, { withClient: false });
  return (
    <OAuthShell title="Sign in to connect">
      <p>
        {requester.host ? <strong>{requester.host}</strong> : "An app"} wants to connect to your {TIMER_NAME} account.
        Sign in with your WCA account to continue.
      </p>
      <OAuthSignIn />
    </OAuthShell>
  );
}
