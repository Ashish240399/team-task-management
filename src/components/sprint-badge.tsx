import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/badge";
export function SprintBadge({ name }: { name?: string | null }) {
  return name ? <Badge variant="outline" className="max-w-full gap-1 text-xs font-normal"><CalendarDays className="size-3 shrink-0" /><span className="truncate">{name}</span></Badge> : null;
}
