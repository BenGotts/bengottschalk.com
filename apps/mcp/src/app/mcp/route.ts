import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { experience } from "@bengottschalk/content/experience";
import { formatDateSpan } from "@bengottschalk/content/dates";
import { SOCIAL_LINKS, WCA_PROFILE_URL } from "@bengottschalk/content/links";
import { projects } from "@bengottschalk/content/projects";
import { LINKS_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@bengottschalk/content/site";
import { bearerToken, personalToolsCalled, scopeChallenge, signInChallenge, SOLVES_SCOPE, verifyToken, type Caller } from "@/lib/auth";
import { fetchMine } from "@/lib/mine";
import { getSolveOfTheDay } from "@/lib/sotd";
import { getWcaProfile } from "@/lib/wca";

// Every tool only reads. The public ones read public information; the
// personal ones (get_my_*) read the signed-in person's own timer data.
const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const PERSONAL = { readOnlyHint: true, openWorldHint: true } as const;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const EVENT = z.string().regex(/^[a-z0-9]{2,8}$/);

/** The signed-in caller of a personal tool. The route only lets those calls through with a good token, so this is a guard. */
function callerOf(ctx: { http?: { authInfo?: { extra?: Record<string, unknown> } } }): Caller {
  const caller = ctx.http?.authInfo?.extra?.caller;
  if (!caller) throw new Error("Sign in to use this tool.");
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- set by the route below
  return caller as Caller;
}

function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "get_about",
      {
        title: "About Ben Gottschalk",
        description: "Who Ben Gottschalk is, his current role, and where to find him online.",
        annotations: READ_ONLY,
      },
      () => {
        const [current] = experience;
        return json({
          name: SITE_NAME,
          summary: SITE_DESCRIPTION,
          currentRole: current ? `${current.title} at ${current.company}` : null,
          website: SITE_URL,
          links: LINKS_URL,
          contact: `${SITE_URL}/contact`,
          wcaProfile: WCA_PROFILE_URL,
        });
      },
    );

    server.registerTool(
      "get_social_links",
      {
        title: "Social links",
        description: "Ben Gottschalk's social media and code profiles.",
        annotations: READ_ONLY,
      },
      () => json(SOCIAL_LINKS.map(({ label, href }) => ({ label, url: href }))),
    );

    server.registerTool(
      "get_experience",
      {
        title: "Work experience",
        description: "Ben Gottschalk's work history, newest first.",
        annotations: READ_ONLY,
      },
      () =>
        json(
          experience.map(({ title, company, details, ...span }) => ({
            title,
            company,
            dates: formatDateSpan(span),
            details,
          })),
        ),
    );

    server.registerTool(
      "get_projects",
      {
        title: "Projects",
        description: "Software projects Ben Gottschalk has built, newest first.",
        annotations: READ_ONLY,
      },
      () =>
        json(
          projects.map(({ title, technologies, details, githubLink, projectLink, ...span }) => ({
            title,
            dates: formatDateSpan(span),
            technologies,
            details,
            github: githubLink,
            url: projectLink ?? null,
          })),
        ),
    );

    server.registerTool(
      "get_wca_profile",
      {
        title: "Speedcubing profile",
        description:
          "Ben Gottschalk's World Cube Association profile: competitions, medals, records, and personal records with world, continent and country ranks for each event.",
        annotations: { ...READ_ONLY, openWorldHint: true },
      },
      async () => json(await getWcaProfile()),
    );

    server.registerTool(
      "get_solve_of_the_day",
      {
        title: "Solve of the Day",
        description:
          "Ben Gottschalk's Solve of the Day from his speedcubing timer (one per event per day), for editing his Solve of the Day videos and writing their captions. " +
          "For each solve: event, result, scramble, date, start and stop times, comment, and either session stats (ao5, ao12, personal best) or, for a competition attempt, the competition, round, attempt, placing, round average and records. " +
          "`text` is the same summary as the timer's \"Copy for Claude\" button. When there's none on the day, `latestDate` is the most recent day with one.",
        inputSchema: z.object({
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("The day, YYYY-MM-DD. Defaults to today in Ben's time zone."),
          event: z.string().regex(/^[a-z0-9]{2,8}$/).optional().describe("Only this WCA event, by id: 333, 333bf, sq1, and so on."),
        }),
        annotations: { ...READ_ONLY, openWorldHint: true },
      },
      async ({ date, event }) => json(await getSolveOfTheDay({ date, event })),
    );

    server.registerTool(
      "get_my_account",
      {
        title: "My timer account",
        description:
          "The signed-in person's own speedcubing timer account (timer.bengottschalk.com): name, WCA ID, time zone, today's date there, and for each event they've solved, " +
          "how many home and competition solves, the first and last day, Solves of the Day, and their sessions. Start here before get_my_solves or get_my_stats. Needs sign-in.",
        annotations: PERSONAL,
      },
      async (ctx) => json(await fetchMine("me", callerOf(ctx))),
    );

    server.registerTool(
      "get_my_solves",
      {
        title: "My solves",
        description:
          "The signed-in person's own solves of one event from their speedcubing timer, as a table (`columns` names each value in `rows`), oldest first: " +
          "the local date, start time, result as shown (\"12.34\", \"DNF (15.20)\", \"12.34 (+2)\", \"28 moves\"), `value` as a number (seconds, or moves for FMC; null for a DNF), " +
          "penalty, home or competition, session, competition round, comment, memo time, how it was timed, Multi-Blind score, and the scramble when asked for. " +
          "Dates are in the person's time zone. When more than `limit` match, the most recent are given and `truncated` is true: narrow the dates to see earlier ones. Needs sign-in.",
        inputSchema: z.object({
          event: EVENT.describe("The WCA event id: 333, 222, 444, 333oh, 333bf, sq1, and so on."),
          from: DATE.optional().describe("First day, YYYY-MM-DD (inclusive). Defaults to the first solve."),
          to: DATE.optional().describe("Last day, YYYY-MM-DD (inclusive). Defaults to today."),
          source: z.enum(["home", "competition", "all"]).optional().describe("Home solves, competition attempts, or both (the default)."),
          limit: z.number().int().min(1).max(10_000).optional().describe("At most this many solves, the most recent (default 1000, at most 10000)."),
          include_scrambles: z.boolean().optional().describe("Add each solve's scramble (makes the answer much longer)."),
        }),
        annotations: PERSONAL,
      },
      async ({ event, from, to, source, limit, include_scrambles }, ctx) =>
        json(await fetchMine("solves", callerOf(ctx), { event, from, to, source, limit, scrambles: include_scrambles })),
    );

    server.registerTool(
      "get_my_stats",
      {
        title: "My stats",
        description:
          "The signed-in person's own stats for one event from their speedcubing timer over a date range (default: the last 90 days): " +
          "solve count, DNFs, +2s, best, worst and mean, and the best and current mo3, ao5, ao12, ao50, ao100 and ao1000 (the WCA way: best and worst 5% dropped), " +
          "then the same for each day (with ao5 and ao12) and for each session. Overall and daily stats cover the Main session; sessions kept apart from it, like slow solving, " +
          "only count in their own. A set (kind \"set\") is a run of solves, like an ao100, that also counts in its session. Results are shown as the timer shows them; `values` has the best and mean as numbers. " +
          "Home solves by default. Use it to spot trends and progress; use get_my_solves for solve-by-solve analysis. Needs sign-in.",
        inputSchema: z.object({
          event: EVENT.describe("The WCA event id: 333, 222, 444, 333oh, 333bf, sq1, and so on."),
          from: DATE.optional().describe("First day, YYYY-MM-DD (inclusive). Defaults to 90 days before `to`."),
          to: DATE.optional().describe("Last day, YYYY-MM-DD (inclusive). Defaults to today."),
          source: z.enum(["home", "competition", "all"]).optional().describe("Home solves (the default), competition attempts, or both."),
        }),
        annotations: PERSONAL,
      },
      async ({ event, from, to, source }, ctx) => json(await fetchMine("stats", callerOf(ctx), { event, from, to, source })),
    );

    server.registerTool(
      "get_my_solves_of_the_day",
      {
        title: "My Solves of the Day",
        description:
          "The signed-in person's own Solves of the Day (one per event per day) from their speedcubing timer over a date range (default: the last 30 days), oldest first, " +
          "with the same details as get_solve_of_the_day: result, scramble, comment, session stats or competition round, and `text`, the \"Copy for Claude\" summary. Needs sign-in.",
        inputSchema: z.object({
          from: DATE.optional().describe("First day, YYYY-MM-DD (inclusive). Defaults to 29 days before `to`."),
          to: DATE.optional().describe("Last day, YYYY-MM-DD (inclusive). Defaults to today."),
          event: EVENT.optional().describe("Only this WCA event, by id: 333, 333bf, sq1, and so on."),
        }),
        annotations: PERSONAL,
      },
      async ({ from, to, event }, ctx) => json(await fetchMine("sotd", callerOf(ctx), { from, to, event })),
    );
  },
  {
    serverInfo: { name: "bengottschalk", version: "0.1.0" },
    instructions:
      `Public information about ${SITE_NAME}, a competitive Rubik's Cube solver, WCA Delegate, and software developer. ` +
      "The get_my_* tools read the signed-in person's own solves from Ben's speedcubing timer, for analysing their solving; they ask the person to sign in with their WCA account the first time.",
  },
);

type McpRequest = Request & { auth?: { token: string; clientId: string; scopes: string[]; expiresAt?: number; extra?: Record<string, unknown> } };

/**
 * Lets everything through without sign-in except calls to the personal tools,
 * which need a good token with the solves scope: without one, a 401 that makes
 * Claude ask the person to connect (then retry), or a 403 asking for the scope.
 * A token that's there but no good (expired, say) gets a 401 whatever the
 * call, so the app refreshes it.
 */
async function withSignIn(request: Request): Promise<Response> {
  const token = bearerToken(request);
  const caller = token ? await verifyToken(token) : null;
  if (token && !caller) return signInChallenge("The access token is invalid or has expired");

  if (request.method === "POST") {
    const body: unknown = await request.clone().json().catch(() => null);
    if (personalToolsCalled(body).length > 0) {
      if (!caller) return signInChallenge("Sign in to read your solves");
      if (!caller.scopes.includes(SOLVES_SCOPE)) return scopeChallenge();
    }
  }

  const authed: McpRequest = request;
  if (caller) authed.auth = { token: caller.token, clientId: caller.clientId, scopes: caller.scopes, expiresAt: caller.expiresAt, extra: { caller } };
  return handler(authed);
}

export { withSignIn as GET, withSignIn as POST, withSignIn as DELETE };
