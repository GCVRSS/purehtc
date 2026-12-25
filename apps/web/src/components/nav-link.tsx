"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const root = href === "/app" || href === "/admin";
  const current = path === href || (!root && path.startsWith(`${href}/`));
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className="flex min-h-14 flex-auto items-center justify-center px-0.5 text-center text-[0.8125rem] font-semibold text-poeira hover:text-giz aria-[current=page]:text-neon md:min-h-11 md:flex-none md:justify-start md:px-0 md:text-lg"
    >
      {children}
    </Link>
  );
}
