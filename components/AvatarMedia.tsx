"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { UserCircle } from "lucide-react";
import clsx from "clsx";
import { normalizeImageUrl } from "@/lib/imageUrl";

interface PlayerPhotoProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackText?: string;
  iconSize?: number;
}

/**
 * Renders a player photograph with Google Drive URL support and a clean fallback.
 */
export function PlayerPhoto({
  src,
  alt,
  className,
  fallbackText,
  iconSize = 24,
}: PlayerPhotoProps) {
  const normalized = normalizeImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [normalized]);

  if (!normalized || failed) {
    return (
      <div
        className={clsx(
          "flex items-center justify-center bg-surface-secondary text-txt-secondary text-center",
          className
        )}
      >
        {fallbackText ? (
          <span className="text-xs p-2">{fallbackText}</span>
        ) : (
          <UserCircle size={iconSize} className="opacity-50" />
        )}
      </div>
    );
  }

  return (
    <div className={clsx("relative overflow-hidden bg-surface-secondary", className)}>
      <Image
        src={normalized}
        alt={alt}
        fill
        unoptimized
        sizes="256px"
        className="object-cover"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

interface TeamLogoProps {
  src?: string | null;
  name: string;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Renders a team logo when available, falling back to a team-colored badge.
 */
export function TeamLogo({
  src,
  name,
  color,
  size = "md",
  className,
}: TeamLogoProps) {
  const normalized = normalizeImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [normalized]);

  const sizeClass =
    size === "sm"
      ? "w-6 h-6 text-[10px]"
      : size === "lg"
        ? "w-12 h-12 text-sm"
        : "w-9 h-9 text-xs";

  if (!normalized || failed) {
    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("");

    return (
      <div
        className={clsx(
          "rounded-lg flex items-center justify-center font-display tracking-wider shrink-0 border border-border/60 text-surface-primary font-bold",
          sizeClass,
          className
        )}
        style={{ backgroundColor: color || "#f0b429" }}
        title={name}
      >
        {initials || "T"}
      </div>
    );
  }

  return (
    <div
      className={clsx(
        "relative rounded-lg overflow-hidden bg-surface-secondary border border-border/60 shrink-0",
        sizeClass,
        className
      )}
    >
      <Image
        src={normalized}
        alt={`${name} logo`}
        fill
        unoptimized
        sizes="48px"
        className="object-contain p-0.5"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

/**
 * Full-tile watermark team logo at 50% opacity, fading down to ~20% around text.
 */
export function TeamCardWatermark({
  src,
  name,
}: {
  src?: string | null;
  name: string;
}) {
  const normalized = normalizeImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [normalized]);

  if (!normalized || failed) return null;

  return (
    <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
      <Image
        src={normalized}
        alt={`${name} background`}
        fill
        unoptimized
        sizes="320px"
        className="object-cover object-center opacity-50"
        onError={() => setFailed(true)}
      />
      {/* Dark scrim around text zones so team names, purses, and counts stay sharp over bright logos */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(105deg, rgba(13, 21, 38, 0.86) 0%, rgba(13, 21, 38, 0.70) 48%, rgba(13, 21, 38, 0.36) 100%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(0deg, rgba(13, 21, 38, 0.84) 0%, rgba(13, 21, 38, 0.25) 55%, rgba(13, 21, 38, 0.68) 100%)",
        }}
      />
    </div>
  );
}
