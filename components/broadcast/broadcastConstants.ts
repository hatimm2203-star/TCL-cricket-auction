import type { BallEvent } from "@/types";

export const PANEL_BG = "rgba(11, 18, 34, 0.94)";
export const INNER_TILE_BG = "rgba(20, 29, 49, 0.96)";

export function getBallBadgeClass(ball: BallEvent): string {
  if (ball.is_wicket) return "bg-red-600 text-white border border-red-400";
  if (ball.is_six) return "bg-purple-600 text-white border border-purple-400";
  if (ball.is_four) return "bg-sky-500 text-slate-950 border border-sky-300";
  if (ball.extra_type) return "bg-yellow-500/25 text-yellow-200 border border-yellow-400/50";
  return "bg-slate-800 text-slate-100 border border-slate-600";
}
