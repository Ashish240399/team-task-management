"use client";
import { useMemo, useRef } from "react";
import { Link2, Mail, MessageSquareText, Send, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { copyText } from "@/lib/clipboard";
import type { ShareTarget } from "./controls";
import { useGlass } from "./use-glass";

const ICONS = { link: Link2, mail: Mail, send: Send, chat: MessageSquareText } as const;

/**
 * Share a project or task with a teammate: copy its link, copy a one-line summary with the link
 * (for chat), start an email, or hand it to the device's own share sheet where there is one.
 * The link opens the page after sign-in, so it is for people on the team.
 *
 * It is the smoked-glass Share Bloom; where the glass cannot run (no WebGL, or motion reduced)
 * it is a plain Share button with the same choices in a menu.
 */
export function ShareBloom({ path, title, summary }: { path: string; title: string; summary: string }) {
  const targets = useMemo<ShareTarget[]>(() => {
    const url = () => new URL(path, window.location.origin).toString();
    const copied = async (text: string, done: string, what: string) => {
      if (await copyText(text)) return done;
      toast.error(`Couldn’t copy: your browser blocked it. Copy the ${what} from the address bar instead.`);
      return null;
    };
    const list: ShareTarget[] = [
      { icon: "link", label: "Copy link", run: () => copied(url(), "Link copied", "link") },
      { icon: "chat", label: "Copy summary for chat", run: () => copied(`${summary}\n${url()}`, "Summary copied", "link") },
      { icon: "mail", label: "Email", run: async () => {
        window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${summary}\n\n${url()}`)}`;
        return "Email opened";
      } },
    ];
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      list.push({ icon: "send", label: "Share with an app", run: async () => {
        try { await navigator.share({ title, text: summary, url: url() }); return "Shared"; }
        catch { return null; } // Closing the share sheet is not an error worth reporting.
      } });
    }
    return list;
  }, [path, title, summary]);

  const latest = useRef(targets);
  latest.current = targets;
  const { host, ready } = useGlass(({ shareBloom }, el) => {
    // Each orb runs whatever the current target is, so a renamed task shares its new title.
    const control = shareBloom(el, { targets: latest.current.map((t, i) => ({ ...t, run: () => latest.current[i]?.run() ?? Promise.resolve(null) })) });
    return () => control.dispose();
  }, [targets.length]);

  return (
    // The glass is wider and taller than the pill so the orbs have room; it hangs above the
    // button's footprint and lets presses through everywhere but the pill and the orbs.
    <span className="relative z-30 inline-flex h-8 w-28 shrink-0 align-middle">
      <div ref={host} className={ready ? "lg lg-float absolute bottom-[-10px] left-1/2 -translate-x-1/2" : "hidden"} />
      {!ready && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="w-full"><Share2 />Share</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {targets.map((target) => {
              const Icon = ICONS[target.icon];
              return (
                <DropdownMenuItem key={target.label} className="py-2" onSelect={() => void target.run().then((done) => { if (done) toast.success(done); })}>
                  <Icon />{target.label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </span>
  );
}
