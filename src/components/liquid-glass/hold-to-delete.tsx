"use client";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useGlass } from "./use-glass";

/**
 * The last step of a permanent delete: a smoked-glass pill that has to be held until it fills.
 * Where the glass cannot run (no WebGL, or motion reduced) it is the ordinary confirm button.
 */
export function HoldToDelete({ label, pending, onConfirm }: { label: string; pending: boolean; onConfirm: () => void }) {
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;
  const { host, ready } = useGlass(({ holdToConfirm }, el) => {
    const glass = holdToConfirm(el, { label: "Hold to delete", done: "Deleting…", onComplete: () => confirm.current() });
    return () => glass.destroy();
  }, []);
  return (
    <>
      <div ref={host} className={ready ? "lg -my-6 -mr-4 shrink-0" : "hidden"} />
      {!ready && <Button variant="destructive" loading={pending} onClick={onConfirm}>{label}</Button>}
    </>
  );
}
