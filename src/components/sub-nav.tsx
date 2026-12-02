"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Abas de seção (rolam de lado no celular). */
export function SubNav({ items, label }: { items: { href: string; label: string }[]; label: string }) {
  const pathname = usePathname();
  const active = items
    .filter((it) => pathname === it.href || pathname.startsWith(it.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav aria-label={label} className="-mx-5 overflow-x-auto px-5">
      <ul className="flex min-w-max gap-6 border-b border-veu">
        {items.map((it) => (
          <li key={it.href}>
            <Link
              href={it.href}
              aria-current={active === it.href ? "page" : undefined}
              className="relative block py-3 font-mono text-[0.78rem] uppercase tracking-[0.14em] text-nevoa no-underline transition-colors hover:text-osso aria-[current=page]:text-osso"
            >
              {it.label}
              {active === it.href && <span className="hud-in absolute inset-x-0 -bottom-px h-0.5 bg-osso" />}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
