import type { CricketMatch } from "@/types";

export type KnockoutStageKind = "final" | "semi_final" | "standard";

export interface KnockoutStageMeta {
  kind: KnockoutStageKind;
  shortLabel: string;
  fullLabel: string;
  kicker: string;
  tagline: string;
  resultHeadline: string;
  accentHex: string;
  secondaryHex: string;
  isKnockout: boolean;
}

/**
 * Normalizes a match's stage/title into a structured knockout presentation profile.
 */
export function getKnockoutStageMeta(
  match?: Pick<CricketMatch, "stage" | "title" | "match_number"> | null
): KnockoutStageMeta {
  const stageRaw = (match?.stage ?? "").trim();
  const titleRaw = (match?.title ?? "").trim();
  const combined = `${stageRaw} ${titleRaw}`.toLowerCase();

  const isSemi = /\bsemi[\s-]*final/i.test(combined) || /\bsf\s*[12]?\b/i.test(stageRaw);
  const isQuarter = /\bquarter[\s-]*final/i.test(combined);
  const isFinal = !isSemi && !isQuarter && /\bfinal\b/i.test(combined);

  if (isFinal) {
    return {
      kind: "final",
      shortLabel: "GRAND FINAL",
      fullLabel: "TCL ALIRAJPUR • GRAND FINAL",
      kicker: "CHAMPIONSHIP DECIDER",
      tagline: "ONE MATCH • ONE TROPHY • TCL CHAMPIONS",
      resultHeadline: "TCL CHAMPIONS!",
      accentHex: "#fbbf24",
      secondaryHex: "#f59e0b",
      isKnockout: true,
    };
  }

  if (isSemi) {
    const sfNumMatch = combined.match(/semi[\s-]*final\s*([12])/i);
    const sfLabel = sfNumMatch ? `SEMI-FINAL ${sfNumMatch[1]}` : "SEMI-FINAL";
    return {
      kind: "semi_final",
      shortLabel: sfLabel,
      fullLabel: `TCL ALIRAJPUR • ${sfLabel}`,
      kicker: "DO-OR-DIE KNOCKOUT CLASH",
      tagline: "WINNER ADVANCES TO THE GRAND FINAL",
      resultHeadline: "INTO THE FINAL!",
      accentHex: "#f97316",
      secondaryHex: "#fbbf24",
      isKnockout: true,
    };
  }

  return {
    kind: "standard",
    shortLabel: stageRaw ? stageRaw.toUpperCase() : "MATCH",
    fullLabel: match ? `MATCH #${match.match_number} • ${(stageRaw || "MATCH").toUpperCase()}` : "TCL ALIRAJPUR",
    kicker: "TCL LIVE MATCH",
    tagline: "TCL ALIRAJPUR CRICKET TOURNAMENT",
    resultHeadline: "MATCH WINNER!",
    accentHex: "#fbbf24",
    secondaryHex: "#22c55e",
    isKnockout: false,
  };
}
