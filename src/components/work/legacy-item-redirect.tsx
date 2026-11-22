"use client";
import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

/** Old links (notifications, push, bookmarks) used ?item=… on any page; send them to the item page. */
export function LegacyItemRedirect() {
  const params = useSearchParams();
  const router = useRouter();
  const item = params.get("item");
  useEffect(() => {
    if (!item || !/^[a-f0-9]{24}$/i.test(item)) return;
    const q = new URLSearchParams();
    for (const k of ["tab", "new"]) if (params.get(k)) q.set(k, params.get(k)!);
    router.replace(`/items/${item}${q.size ? `?${q}` : ""}`);
  }, [item, params, router]);
  return null;
}
