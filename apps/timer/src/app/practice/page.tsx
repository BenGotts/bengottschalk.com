import type { Metadata } from "next";
import PracticeApp from "@/components/practice/PracticeApp";

export const metadata: Metadata = {
  title: "Practice",
  description: "Where practice time goes across every event, how consistent the times are, how often they hit a target, and the warm-up effect.",
};

export default function Page() {
  return <PracticeApp />;
}
