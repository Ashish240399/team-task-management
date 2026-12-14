/** A sprint is a timebox: its name sits in a glass chip with a dashed edge. It's plain information, so it stays still. */
export function SprintBadge({ name }: { name?: string | null }) {
  return name ? (
    <span data-slot="mark" className="tt-liquid tt-tone-flow max-w-full font-medium! outline-1 -outline-offset-1 outline-current/25 outline-dashed">
      <span className="truncate">{name}</span>
    </span>
  ) : null;
}
