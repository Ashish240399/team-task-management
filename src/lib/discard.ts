/** BUG-15: closing a form that has input asks first. Returns a guarded onOpenChange. */
export function guardDiscard(hasInput: boolean, onOpenChange: (open: boolean) => void, ask: (msg: string) => boolean = (m) => window.confirm(m)) {
  return (open: boolean) => {
    if (!open && hasInput && !ask("Discard what you've typed?")) return;
    onOpenChange(open);
  };
}
