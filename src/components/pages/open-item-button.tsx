"use client";
import type { ReactNode } from "react";
import { useWork } from "@/components/work/work-provider";

export function OpenItemButton({ itemId, className, children }: { itemId: string; className?: string; children: ReactNode }) {
  const w = useWork();
  return <button className={className} onClick={() => w.openItem(itemId)}>{children}</button>;
}
