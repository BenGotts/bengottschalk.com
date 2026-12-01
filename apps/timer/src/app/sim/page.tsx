import type { Metadata } from "next";
import SimApp from "@/components/sim/SimApp";
import { isAuthConfigured } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Competition simulation",
  description: "Run a round of any WCA event as at a competition: fixed scrambles, one attempt each, cutoffs and time limits.",
};

export default function Page() {
  // Whether sign-in is set up is read when the page is built (as on the timer's own page), so simulated solves sync.
  return <SimApp authEnabled={isAuthConfigured()} />;
}
