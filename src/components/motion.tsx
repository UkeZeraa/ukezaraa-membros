"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { compact } from "@/lib/format";

/**
 * Liga os efeitos de rolagem do site inteiro:
 * - [data-reveal]  → aparece quando entra na tela
 * - .panel-wrap    → efeito do quadro (zoom, tremor, flash…) e play/pause de vídeo
 * - [data-count]   → número que conta até o valor
 * Tudo para quem pediu "menos movimento" no sistema.
 */
export function MotionLayer() {
  const pathname = usePathname();

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = new WeakSet<Element>();

    const countUp = (el: HTMLElement) => {
      const target = Number(el.dataset.count ?? "0");
      if (!Number.isFinite(target) || reduced) {
        el.textContent = compact(target);
        return;
      }
      const start = performance.now();
      const dur = 1100;
      const tick = (t: number) => {
        const p = Math.min(1, (t - start) / dur);
        const eased = 1 - Math.pow(1 - p, 4);
        el.textContent = compact(Math.round(target * eased));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target as HTMLElement;
          const video = el.querySelector("video");
          if (e.isIntersecting) {
            el.classList.add("is-in");
            if (el.dataset.count !== undefined && !el.dataset.counted) {
              el.dataset.counted = "1";
              countUp(el);
            }
            if (video && video.dataset.autoplay === "1") void video.play().catch(() => undefined);
            if (!el.classList.contains("panel-wrap")) io.unobserve(el);
          } else if (video && video.dataset.autoplay === "1") {
            video.pause();
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );

    const scan = (root: ParentNode) => {
      root.querySelectorAll("[data-reveal], .panel-wrap, [data-count]").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        io.observe(el);
      });
    };
    scan(document);

    const mo = new MutationObserver((muts) => {
      for (const m of muts) m.addedNodes.forEach((n) => n instanceof Element && scan(n.parentNode ?? n));
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [pathname]);

  return null;
}
