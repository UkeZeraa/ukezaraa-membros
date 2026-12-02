"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Item = { href: string; label: string };

/** Menu do topo. No celular vira uma gaveta que fecha sozinha ao trocar de página. */
export function SiteNav({ items, account }: { items: Item[]; account: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  if (open && openedAt !== pathname) {
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href.split("#")[0]) && !href.includes("#"));

  const links = items.map((it, i) => (
    <Link
      key={it.href}
      href={it.href}
      aria-current={isActive(it.href) ? "page" : undefined}
      className="group relative py-1 font-mono text-[0.78rem] uppercase tracking-[0.14em] no-underline text-nevoa transition-colors hover:text-osso aria-[current=page]:text-osso"
    >
      <span className="mr-1 text-[0.65rem] text-veu group-hover:text-ambar">{String(i + 1).padStart(2, "0")}</span>
      {it.label}
      <span className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-osso transition-transform duration-300 group-hover:scale-x-100 group-aria-[current=page]:scale-x-100" />
    </Link>
  ));

  return (
    <>
      <nav aria-label="Principal" className="hidden items-center gap-x-6 lg:flex">
        {links}
        {account}
      </nav>
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => {
            setOpenedAt(pathname);
            setOpen((v) => !v);
          }}
          aria-expanded={open}
          aria-controls="menu-celular"
          className="btn btn-ghost px-3 py-2 text-xs"
        >
          {open ? "Fechar" : "Menu"}
        </button>
      </div>
      {open && createPortal(
        <div id="menu-celular" className="fixed inset-x-0 bottom-0 top-[4.25rem] z-50 overflow-y-auto bg-breu px-5 pb-8 pt-6 lg:hidden">
          <nav aria-label="Principal" className="grid gap-4">
            {items.map((it, i) => (
              <Link
                key={it.href}
                href={it.href}
                onClick={() => setOpen(false)}
                className="hud-in flex items-baseline gap-3 font-display text-3xl font-extrabold uppercase no-underline"
                style={{ animationDelay: `${i * 40}ms`, fontVariationSettings: '"wdth" 75' }}
              >
                <span className="font-mono text-xs text-nevoa">{String(i + 1).padStart(2, "0")}</span>
                {it.label}
              </Link>
            ))}
            <div className="pt-2">{account}</div>
          </nav>
        </div>,
        document.body,
      )}
    </>
  );
}
