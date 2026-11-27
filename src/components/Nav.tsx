"use client";

import Image from "next/image";
import { PendingLink as Link } from "@/components/Spinner";
import { usePathname } from "next/navigation";

export function Nav() {
  const pathname = usePathname();

  if (pathname === "/login" || pathname.startsWith("/feedback/")) return null;

  return (
    <nav className="nav-demo">
      <div className="nav-top">
        <span className="nav-logo">
          <Image src="/logo.svg" alt="Hotsourced" width={28} height={28} />
          Dev Performance
        </span>
        <div className="nav-links">
          <Link href="/" className={`nav-link ${pathname === "/" ? "active" : ""}`}>
            Dashboard
          </Link>
          <Link href="/audits" className={`nav-link ${pathname === "/audits" ? "active" : ""}`}>
            Audits
          </Link>
          <Link href="/qa" className={`nav-link ${pathname === "/qa" ? "active" : ""}`}>
            QA feedback
          </Link>
          <Link href="/days-off" className={`nav-link ${pathname === "/days-off" ? "active" : ""}`}>
            Days off
          </Link>
        </div>
      </div>
    </nav>
  );
}
