import { MCP_URL, SITE_NAME, TIMER_URL } from "@bengottschalk/content/site";

const ENDPOINT = `${MCP_URL}/mcp`;

const TOOLS = [
  ["get_about", "Who I am and where to find me"],
  ["get_social_links", "My social media and code profiles"],
  ["get_experience", "My work history"],
  ["get_projects", "Software projects I've built"],
  ["get_wca_profile", "My speedcubing competitions, medals and personal records"],
  ["get_solve_of_the_day", "My Solve of the Day from my speedcubing timer"],
] as const;

/** Tools that read your own solves from my timer, once you sign in with your WCA account. */
const PERSONAL_TOOLS = [
  ["get_my_account", "Your timer account, events and sessions"],
  ["get_my_solves", "Your solves of an event, as a table"],
  ["get_my_stats", "Your stats and averages over time, by day and session"],
  ["get_my_solves_of_the_day", "Your Solves of the Day"],
] as const;

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-12">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">{SITE_NAME} MCP server</h1>
        <p className="text-muted">
          Connect an AI assistant to this <a className="link" href="https://modelcontextprotocol.io">Model Context Protocol</a>{" "}
          server to ask it about me, or about your own solves on <a className="link" href={TIMER_URL}>my speedcubing timer</a>.
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="text-xl font-bold">Endpoint</h2>
        <p className="text-muted">
          Add it as a remote MCP server (Streamable HTTP). The tools about me need no sign-in; the first time an assistant uses one of
          yours, it asks you to sign in to the timer with your WCA account.
        </p>
        <pre className="overflow-x-auto rounded-box bg-base-200 p-4 font-mono text-sm">{ENDPOINT}</pre>
      </section>

      <ToolList title="Tools" tools={TOOLS} />
      <ToolList title="Your solves (sign-in)" tools={PERSONAL_TOOLS} />
    </main>
  );
}

function ToolList({ title, tools }: { title: string; tools: readonly (readonly [string, string])[] }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xl font-bold">{title}</h2>
      <ul className="divide-y divide-base-300 rounded-box border border-base-300">
        {tools.map(([name, description]) => (
          <li key={name} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:gap-4">
            <code className="font-mono text-primary sm:w-56 sm:shrink-0">{name}</code>
            <span className="text-muted">{description}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
