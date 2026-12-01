import Link from "next/link";
import { FaCubes } from "react-icons/fa6";

/** The timer header's way into the case trainer. */
export default function CaseTrainerLink() {
  return (
    <Link href="/cases" className="btn btn-ghost btn-sm gap-1.5" aria-label="Case trainer" title="Case trainer">
      <FaCubes className="size-4" aria-hidden />
      <span className="hidden xl:inline">Cases</span>
    </Link>
  );
}
