import { Badge } from "@/components/ui/badge";
import type { Origin } from "@/lib/domain/origin";
import { cn } from "@/lib/utils";

/** "Late · Rahul" / "Late · missed". Original scope shows nothing. */
export function OriginTag({ origin, requestedBy, className }: { origin: Origin; requestedBy: string; className?: string }) {
  if (origin === "original") return null;
  const missed = origin === "late_missed";
  return (
    <Badge
      variant="outline"
      title={missed ? "Found later — missed in the PRD" : `Requested late by ${requestedBy}`}
      className={cn("max-w-40 gap-1 border-0 font-medium", missed ? "bg-sky-500/10 text-sky-700 dark:text-sky-300" : "bg-orange-500/10 text-orange-700 dark:text-orange-300", className)}
    >
      <span className="truncate">Late · {missed ? "missed" : requestedBy}</span>
    </Badge>
  );
}
