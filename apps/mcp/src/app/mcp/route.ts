import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { experience } from "@bengottschalk/content/experience";
import { formatDateSpan } from "@bengottschalk/content/dates";
import { SOCIAL_LINKS, WCA_PROFILE_URL } from "@bengottschalk/content/links";
import { projects } from "@bengottschalk/content/projects";
import { LINKS_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@bengottschalk/content/site";
import { getSolveOfTheDay } from "@/lib/sotd";
import { getWcaProfile } from "@/lib/wca";

// Every tool only reads public information.
const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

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
  },
  {
    serverInfo: { name: "bengottschalk", version: "0.1.0" },
    instructions: `Public information about ${SITE_NAME}, a competitive Rubik's Cube solver, WCA Delegate, and software developer.`,
  },
);

export { handler as GET, handler as POST, handler as DELETE };
