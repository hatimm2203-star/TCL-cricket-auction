"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { clearSession } from "@/lib/session";

/**
 * Redirects back to the home page ("/") whenever the browser performs a page reload
 * on any sub-route (e.g. F5 / Ctrl+R / browser Refresh button).
 */
export default function RefreshToHome() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!pathname || pathname === "/") return;

    const navEntries = performance.getEntriesByType?.("navigation") as
      | PerformanceNavigationTiming[]
      | undefined;
    const isModernReload = navEntries?.[0]?.type === "reload";

    const legacyNav = (
      window.performance as Performance & { navigation?: { type?: number } }
    )?.navigation;
    const isLegacyReload = legacyNav?.type === 1;

    if (isModernReload || isLegacyReload) {
      clearSession();
      router.replace("/");
    }
  }, [pathname, router]);

  return null;
}
