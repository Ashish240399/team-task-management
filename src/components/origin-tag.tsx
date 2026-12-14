import type { Origin } from "@/lib/domain/origin";
import { cn } from "@/lib/utils";

/**
 * "Late · Rahul" / "Late · missed", shaped like a luggage tag: late scope is something tied on after
 * the plan was made, and the tag swings a little on its string. Original scope shows nothing.
 */
export function OriginTag({ origin, requestedBy, className }: { origin: Origin; requestedBy: string; className?: string }) {
  if (origin === "original") return null;
  const missed = origin === "late_missed";
  return (
    <span
      data-slot="mark"
      title={missed ? "Found later, missed in the PRD" : `Requested late by ${requestedBy}`}
      className={cn(
        "tt-tag relative inline-flex h-5 max-w-40 shrink-0 items-center pr-2 pl-3.5 text-xs font-medium whitespace-nowrap [clip-path:polygon(7px_0,100%_0,100%_100%,7px_100%,0_50%)]",
        // A glassy tag: a lighter band along the top, like light catching card stock under film.
        "bg-linear-to-b from-white/30 to-transparent to-60%",
        missed ? "bg-foreground/12 text-foreground/80" : "bg-amber-500/22 text-amber-900 dark:text-amber-200",
        className
      )}
    >
      {/* The tag's punched hole. */}
      <span aria-hidden="true" className="absolute top-1/2 left-[6px] size-1 -translate-y-1/2 rounded-full bg-background" />
      <span className="truncate">Late · {missed ? "missed" : requestedBy}</span>
    </span>
  );
}
