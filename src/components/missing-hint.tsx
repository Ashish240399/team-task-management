/** BUG-14: under a disabled submit button, say which required fields are still empty. */
export function MissingHint({ missing, id }: { missing: (string | false | null | undefined)[]; id?: string }) {
  const list = missing.filter((m): m is string => !!m);
  if (!list.length) return null;
  return (
    <p id={id} className="text-center text-xs text-muted-foreground">
      Still needed: {list.join(" · ")}
    </p>
  );
}
