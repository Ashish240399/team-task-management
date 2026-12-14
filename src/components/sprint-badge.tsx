import { Pill } from "@/components/marks";

/** A sprint is plain information: a quiet glass pill that stays still. */
export function SprintBadge({ name }: { name?: string | null }) {
  return name ? <Pill tone="flow" className="font-medium">{name}</Pill> : null;
}
