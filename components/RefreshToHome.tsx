"use client";

import { useEffect, useRef } from "react";
import { clearSession } from "@/lib/session";

/**
 * Redirects back to the home page ("/") once when a browser document reload
 * occurs on any sub-route, without affecting subsequent client-side navigation.
 */
export default function RefreshToHome() {
  const checkedRef = useRef(false);

  useEffect(() => {
    if (checkedRef.current) return;
    checkedRef.current = true;

    if (
      window.location.pathname === "/" ||
      window.location.pathname === "/auction" ||
      window.location.pathname.startsWith("/team") ||
      window.location.pathname.startsWith("/fixtures") ||
      window.location.pathname.startsWith("/overlay") ||
      window.location.pathname.startsWith("/live/") ||
      window.location.pathname.startsWith("/camera/connect")
    ) {
      return;
    }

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
      window.location.replace("/");
    }
  }, []);

  return null;
}
