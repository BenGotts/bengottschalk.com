import type { Metadata } from "next";
import CaseTrainer from "@/components/caseTrainer/CaseTrainer";

export const metadata: Metadata = {
  title: "Case trainer",
  description: "Drill PLL, OLL, COLL and Square-1 PBL case by case, with slow cases coming up more often.",
};

export default function Page() {
  return <CaseTrainer />;
}
