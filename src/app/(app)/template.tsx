"use client";
import { useRef } from "react";
import { usePathname } from "next/navigation";
import { gsap, reducedMotion, useGSAP } from "@/components/motion/gsap";
import { navStep } from "@/components/motion/glide";

/**
 * Next.js remounts a template on every navigation, so each screen animates in as it opens. Going
 * down the sidebar the new page rises from below, going up it drops from above, and a band of
 * light sweeps across in the same direction.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useGSAP(() => {
    if (reducedMotion()) return;
    const step = navStep(pathname);
    gsap.from(page.current, { opacity: 0, y: step ? step * 56 : 14, scale: step ? 0.975 : 1, duration: step ? 0.7 : 0.45, ease: "power4.out", clearProps: "opacity,transform" });
    if (step) gsap.fromTo(band.current, { yPercent: step * 100, opacity: 1 }, { yPercent: -step * 100, duration: 0.85, ease: "power2.inOut", onComplete: () => { gsap.set(band.current, { opacity: 0 }); } });
  }, { dependencies: [] });
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 left-0 right-0 z-20 overflow-hidden md:left-60">
        <div ref={band} className="tt-sweep" />
      </div>
      <div ref={page}>{children}</div>
    </>
  );
}
