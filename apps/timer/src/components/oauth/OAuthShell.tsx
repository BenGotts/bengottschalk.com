import { TIMER_NAME } from "@bengottschalk/content/site";

/** The frame of the sign-in and consent pages for apps connecting to the timer. */
export default function OAuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <section className="w-full max-w-md space-y-4 rounded-box border border-base-300 bg-base-200 p-6 shadow-lg">
        <p className="text-sm text-muted">{TIMER_NAME}</p>
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
      </section>
    </main>
  );
}
