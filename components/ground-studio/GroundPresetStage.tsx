"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Award, Flame, ShieldAlert, Timer, Trophy, Zap } from "lucide-react";
import GroundScorecardView from "@/components/GroundScorecardView";
import PersistentLiveScoreStrip from "@/components/ground-studio/PersistentLiveScoreStrip";
import { TeamLogo } from "@/components/AvatarMedia";
import { formatOvers } from "@/lib/cricketScoring";
import type {
  GroundPresetConfig,
  GroundStudioLiveState,
  GroundTransitionType,
} from "@/lib/groundStudio";
import type {
  BallEvent,
  CricketMatch,
  GroundDisplayMode,
  MatchInnings,
  Player,
  Team,
} from "@/types";

interface GroundPresetStageProps {
  studioState: GroundStudioLiveState;
  width?: number;
  height?: number;
  groundMode?: GroundDisplayMode;
  matches: CricketMatch[];
  innings: MatchInnings[];
  balls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  featuredMatch: CricketMatch | null;
  showSponsor?: boolean;
  sponsorName?: string | null;
  sponsorTagline?: string | null;
  sponsorLogoUrl?: string | null;
  tickerText?: string | null;
}

function getTransitionClass(type: GroundTransitionType): string {
  switch (type) {
    case "zoom":
      return "gs-anim-zoom";
    case "slide":
      return "gs-anim-slide";
    case "wipe":
      return "gs-anim-wipe";
    case "radial_reveal":
      return "gs-anim-radial";
    case "flash_impact":
      return "gs-anim-flash";
    case "text_reveal":
      return "gs-anim-text";
    case "count_up":
    case "animated_bg":
    case "fade":
    default:
      return "gs-anim-fade";
  }
}

function useAnimatedCountUp(targetValue: number, animKey: string, enabled: boolean): number {
  const [val, setVal] = useState(enabled ? 0 : targetValue);

  useEffect(() => {
    if (!enabled) {
      setVal(targetValue);
      return;
    }
    let raf = 0;
    const duration = 750;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(Math.round(targetValue * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    setVal(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetValue, animKey, enabled]);

  return val;
}

function getFontFamilyClass(fontStyle: GroundPresetConfig["fontStyle"]): string {
  if (fontStyle === "mono") return "font-mono";
  if (fontStyle === "body") return "font-body";
  return "font-display";
}

function getAlignClass(align: GroundPresetConfig["textAlign"]): string {
  if (align === "left") return "items-start text-left";
  if (align === "right") return "items-end text-right";
  return "items-center text-center";
}

export default function GroundPresetStage({
  studioState,
  width = 800,
  height = 600,
  groundMode = "stadium_scorecard",
  matches,
  innings,
  balls,
  teams,
  allPlayers,
  featuredMatch,
  showSponsor = false,
  sponsorName,
  sponsorTagline,
  sponsorLogoUrl,
  tickerText,
}: GroundPresetStageProps) {
  const isDefault = studioState.activePresetId === "default_display";
  const cfg = studioState.config;

  const inn1 = featuredMatch
    ? innings.find((i) => i.match_id === featuredMatch.id && i.innings_number === 1)
    : undefined;
  const inn2 = featuredMatch
    ? innings.find((i) => i.match_id === featuredMatch.id && i.innings_number === 2)
    : undefined;
  const activeInnings = featuredMatch
    ? featuredMatch.current_innings === 2
      ? inn2 ?? inn1
      : inn1
    : undefined;

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const batTeam = activeInnings ? teamMap.get(activeInnings.batting_team_id) : undefined;
  const teamA = featuredMatch ? teamMap.get(featuredMatch.team_a_id) : undefined;
  const teamB = featuredMatch ? teamMap.get(featuredMatch.team_b_id) : undefined;

  const safeW = Math.max(320, Math.min(3840, Math.round(width || 800)));
  const safeH = Math.max(240, Math.min(2160, Math.round(height || 600)));
  const aspect = safeW / safeH;
  const virtualW = aspect >= 1.15 ? Math.round(600 * aspect) : 760;
  const virtualH = aspect >= 1.15 ? 600 : Math.round(760 / aspect);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ scale: 1, left: 0, top: 0 });

  useEffect(() => {
    const updateScale = () => {
      const el = containerRef.current;
      if (!el) return;
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;
      const scale = Math.min(cw / virtualW, ch / virtualH);
      const left = (cw - virtualW * scale) / 2;
      const top = (ch - virtualH * scale) / 2;
      setViewport({ scale, left, top });
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener("resize", updateScale);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [virtualW, virtualH]);

  // Countdown state for 'starting_soon' preset
  const [countdownLeft, setCountdownLeft] = useState<number>(cfg.countdownSeconds || 180);
  useEffect(() => {
    if (studioState.activePresetId !== "starting_soon") return;
    const baseSec = Math.max(0, Math.round(cfg.countdownSeconds || 180));
    const publishedMs = Date.parse(studioState.publishedAt);
    const computeRemaining = () => {
      if (!Number.isFinite(publishedMs) || publishedMs <= 0) return baseSec;
      const elapsed = Math.floor((Date.now() - publishedMs) / 1000);
      return Math.max(0, baseSec - Math.max(0, elapsed));
    };
    setCountdownLeft(computeRemaining());
    const t = setInterval(() => setCountdownLeft(computeRemaining()), 1000);
    return () => clearInterval(t);
  }, [studioState.activePresetId, cfg.countdownSeconds, studioState.publishedAt, studioState.transitionId]);

  const countUpActive =
    cfg.animation === "count_up" ||
    cfg.presetId === "match_target" ||
    cfg.presetId === "milestone";
  const animatedTarget = useAnimatedCountUp(
    Number(cfg.targetRuns) || 0,
    studioState.transitionId,
    countUpActive && studioState.activePresetId === "match_target"
  );
  const animatedMilestone = useAnimatedCountUp(
    Number(cfg.milestoneRuns) || 50,
    studioState.transitionId,
    countUpActive && studioState.activePresetId === "milestone"
  );

  // Rule 1: Default Display remains 100% unchanged original GroundScorecardView
  if (isDefault) {
    return (
      <div className="w-full h-full gs-anim-fade" style={{ ["--gs-duration" as string]: "350ms" }}>
        <GroundScorecardView
          width={width}
          height={height}
          groundMode={groundMode}
          matches={matches}
          innings={innings}
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          featuredMatch={featuredMatch}
          showSponsor={showSponsor}
          sponsorName={sponsorName}
          sponsorTagline={sponsorTagline}
          sponsorLogoUrl={sponsorLogoUrl}
          tickerText={tickerText}
        />
      </div>
    );
  }

  const fontCls = getFontFamilyClass(cfg.fontStyle);
  const alignCls = getAlignClass(cfg.textAlign);
  const animCls = getTransitionClass(cfg.animation);
  const durationCss = `${Math.max(200, Math.min(2000, cfg.transitionDurationMs || 650))}ms`;

  const sizeMultiplier = cfg.fontSize === "xlarge" ? 1.18 : cfg.fontSize === "normal" ? 0.86 : 1;
  const mm = Math.floor(countdownLeft / 60);
  const ss = countdownLeft % 60;
  const countdownText = `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;

  const stripElement = (
    <PersistentLiveScoreStrip
      match={featuredMatch}
      innings={activeInnings}
      teams={teams}
      config={cfg.scoreStrip}
    />
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none"
      style={{ backgroundColor: cfg.bgColor || "#071126", color: cfg.textColor || "#ffffff" }}
    >
      <div
        className="absolute flex flex-col justify-between overflow-hidden border-2 border-amber-400/65 shadow-[0_0_40px_rgba(251,191,36,0.22)]"
        style={{
          width: virtualW,
          height: virtualH,
          left: viewport.left,
          top: viewport.top,
          transform: `scale(${viewport.scale})`,
          transformOrigin: "top left",
          padding: "14px 18px",
          backgroundColor: cfg.bgColor || "#071126",
          color: cfg.textColor || "#ffffff",
        }}
      >
        <div
          className="absolute top-0 inset-x-0 h-1 animate-knockout-shimmer pointer-events-none z-40"
          style={{
            backgroundImage: "linear-gradient(90deg, #b45309, #fbbf24, #fef08a, #f59e0b, #b45309)",
          }}
        />
        {/* Optional Background Image */}
        {cfg.bgImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cfg.bgImageUrl}
            alt="Ground backdrop"
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
        )}

        {/* Dynamic Radial / Animated Floodlight Background Layer */}
        {(cfg.animatedBackground || cfg.animation === "animated_bg" || cfg.animation === "radial_reveal") && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className="absolute -inset-24 gs-bg-wave"
              style={{
                background: `radial-gradient(circle at 50% 45%, ${cfg.accentColor}44 0%, ${cfg.accentColor}15 38%, transparent 72%)`,
              }}
            />
          </div>
        )}

        {/* Persistent Score Strip on TOP (never disappears during preset transitions) */}
        {cfg.scoreStrip.position === "top" && (
          <div className="relative z-30 shrink-0 mb-2.5">{stripElement}</div>
        )}

        {/* Animated Preset Stage (smooth transition keyed ONLY here so Score Strip stays continuous) */}
        <div
          key={studioState.transitionId}
          className={clsx(
            "relative z-20 flex-1 min-h-0 flex flex-col justify-center gap-3 px-4 py-2",
            alignCls,
            animCls
          )}
          style={{ ["--gs-duration" as string]: durationCss }}
        >
          {/* Logo header badge when uploaded or matched */}
          {cfg.logoUrl && (
            <div className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={cfg.logoUrl}
                alt={cfg.teamName}
                className="h-14 w-14 object-contain rounded-xl bg-white/95 p-1 shadow-lg border border-white/40"
              />
            </div>
          )}

          {/* B. MATCH TARGET PRESET */}
          {studioState.activePresetId === "match_target" && (
            <div className={clsx("w-full flex flex-col gap-3", alignCls)}>
              <span
                className="px-4 py-1 rounded-full font-mono text-xs font-extrabold uppercase tracking-[0.26em] border shadow"
                style={{
                  backgroundColor: `${cfg.accentColor}22`,
                  borderColor: cfg.accentColor,
                  color: cfg.accentColor,
                }}
              >
                {cfg.subtitle || `${cfg.teamName} CHASE`}
              </span>

              <h1
                className={clsx(fontCls, "tracking-[0.14em] uppercase leading-none drop-shadow-lg")}
                style={{
                  fontSize: `${Math.round(52 * sizeMultiplier)}px`,
                  color: cfg.textColor,
                }}
              >
                {cfg.heading || "TARGET"}
              </h1>

              <div
                className="px-10 py-2 rounded-3xl border-4 shadow-[0_0_50px_rgba(251,191,36,0.35)]"
                style={{
                  borderColor: cfg.accentColor,
                  background: `linear-gradient(135deg, ${cfg.accentColor}, #f59e0b)`,
                  color: "#090e1a",
                }}
              >
                <span
                  className="font-mono font-extrabold leading-none tracking-tight"
                  style={{ fontSize: `${Math.round(124 * sizeMultiplier)}px` }}
                >
                  {animatedTarget}
                </span>
              </div>

              <div className="flex items-center justify-center gap-4 flex-wrap mt-1">
                <div className="px-5 py-2.5 rounded-2xl bg-black/45 border border-white/20 backdrop-blur-sm">
                  <span className="text-[10px] font-mono uppercase tracking-widest opacity-75 block">
                    REQUIRED RUNS
                  </span>
                  <span className="font-mono text-3xl font-extrabold" style={{ color: cfg.accentColor }}>
                    {cfg.requiredRuns}
                  </span>
                </div>
                <div className="px-5 py-2.5 rounded-2xl bg-black/45 border border-white/20 backdrop-blur-sm">
                  <span className="text-[10px] font-mono uppercase tracking-widest opacity-75 block">
                    BALLS REMAINING
                  </span>
                  <span className="font-mono text-3xl font-extrabold text-cyan-300">
                    {cfg.ballsRemaining}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* C. INNINGS BREAK PRESET */}
          {studioState.activePresetId === "innings_break" && (
            <div className={clsx("w-full flex flex-col gap-3", alignCls)}>
              <span
                className="px-4 py-1 rounded-full font-mono text-xs font-extrabold uppercase tracking-[0.22em] border"
                style={{
                  backgroundColor: `${cfg.accentColor}20`,
                  borderColor: cfg.accentColor,
                  color: cfg.accentColor,
                }}
              >
                {cfg.teamName || batTeam?.name || "1ST INNINGS"}
              </span>
              <h1
                className={clsx(fontCls, "tracking-wider uppercase leading-none")}
                style={{ fontSize: `${Math.round(72 * sizeMultiplier)}px`, color: cfg.textColor }}
              >
                {cfg.heading || "INNINGS BREAK"}
              </h1>
              <div
                className="px-7 py-3 rounded-2xl border-2 bg-black/40 font-mono font-extrabold shadow-xl"
                style={{
                  borderColor: cfg.accentColor,
                  fontSize: `${Math.round(52 * sizeMultiplier)}px`,
                  color: cfg.accentColor,
                }}
              >
                {cfg.customText ||
                  (inn1
                    ? `${inn1.total_runs}/${inn1.wickets} (${formatOvers(inn1.legal_balls)} OV)`
                    : "FIRST INNINGS COMPLETE")}
              </div>
              <p className="font-display text-2xl tracking-wider uppercase opacity-90">
                {cfg.subtitle || "SECOND INNINGS STARTING SHORTLY"}
              </p>
            </div>
          )}

          {/* D. MATCH STARTING SOON PRESET */}
          {studioState.activePresetId === "starting_soon" && (
            <div className={clsx("w-full flex flex-col gap-3.5", alignCls)}>
              <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full border border-white/25 bg-black/35 text-xs font-mono uppercase tracking-widest">
                <Timer size={14} style={{ color: cfg.accentColor }} /> {cfg.subtitle}
              </div>
              <h1
                className={clsx(fontCls, "tracking-wider uppercase leading-none")}
                style={{ fontSize: `${Math.round(58 * sizeMultiplier)}px`, color: cfg.accentColor }}
              >
                {cfg.heading || "MATCH STARTING SOON"}
              </h1>

              <div className="flex items-center justify-center gap-5 flex-wrap">
                <div className="flex items-center gap-2.5 px-5 py-2.5 rounded-2xl bg-black/40 border border-white/20">
                  {teamA && <TeamLogo src={teamA.logo_url} name={teamA.name} color={teamA.primary_color} size="md" />}
                  <span className="font-display text-3xl tracking-wider">{cfg.teamName}</span>
                </div>
                <span className="font-display text-2xl opacity-75">VS</span>
                <div className="flex items-center gap-2.5 px-5 py-2.5 rounded-2xl bg-black/40 border border-white/20">
                  {teamB && <TeamLogo src={teamB.logo_url} name={teamB.name} color={teamB.primary_color} size="md" />}
                  <span className="font-display text-3xl tracking-wider">{cfg.opponentName}</span>
                </div>
              </div>

              <div
                className="px-8 py-2 rounded-2xl border-2 bg-black/55 font-mono font-extrabold tracking-widest shadow-2xl"
                style={{
                  borderColor: cfg.accentColor,
                  fontSize: `${Math.round(56 * sizeMultiplier)}px`,
                  color: cfg.textColor,
                }}
              >
                {countdownText}
              </div>
            </div>
          )}

          {/* D.2. SEMI-FINAL KNOCKOUT & GRAND FINAL SHOWTIME PRESETS */}
          {(studioState.activePresetId === "knockout_semi" ||
            studioState.activePresetId === "knockout_final") && (
            <div className={clsx("w-full flex flex-col gap-3.5 relative", alignCls)}>
              {/* Floating Sparkle Particles */}
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                {[10, 24, 38, 54, 68, 82, 92].map((pct, idx) => (
                  <span
                    key={pct}
                    className="absolute top-1 w-2.5 h-2.5 rounded-full animate-knockout-sparkle"
                    style={{
                      left: `${pct}%`,
                      backgroundColor: idx % 2 === 0 ? cfg.accentColor : "#ffffff",
                      animationDelay: `${idx * 0.4}s`,
                    }}
                  />
                ))}
              </div>

              <div
                className="relative z-10 inline-flex items-center gap-2.5 px-5 py-1.5 rounded-full font-mono text-xs font-extrabold uppercase tracking-[0.26em] text-slate-950 shadow-xl animate-knockout-shimmer"
                style={{
                  backgroundImage:
                    studioState.activePresetId === "knockout_final"
                      ? "linear-gradient(90deg, #b45309, #fbbf24, #fef08a, #f59e0b, #b45309)"
                      : "linear-gradient(90deg, #9a3412, #f97316, #fbbf24, #ea580c, #9a3412)",
                }}
              >
                {studioState.activePresetId === "knockout_final" ? (
                  <Trophy size={15} className="animate-trophy-float" />
                ) : (
                  <Flame size={15} className="animate-pulse" />
                )}
                <span>{cfg.subtitle}</span>
              </div>

              <h1
                className={clsx(fontCls, "relative z-10 tracking-[0.14em] uppercase leading-none drop-shadow-xl")}
                style={{ fontSize: `${Math.round(78 * sizeMultiplier)}px`, color: cfg.accentColor }}
              >
                {cfg.heading ||
                  (studioState.activePresetId === "knockout_final" ? "GRAND FINAL" : "SEMI-FINAL")}
              </h1>

              <div className="relative z-10 flex items-center justify-center gap-4 flex-wrap">
                <div className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-black/55 border-2 border-white/25 shadow-lg">
                  {teamA && (
                    <TeamLogo src={teamA.logo_url} name={teamA.name} color={teamA.primary_color} size="md" />
                  )}
                  <span className="font-display text-3xl tracking-wider text-white">
                    {cfg.teamName}
                  </span>
                </div>
                <span className="flex flex-col items-center justify-center px-2">
                  <Trophy
                    size={28}
                    className="animate-trophy-float"
                    style={{ color: cfg.accentColor }}
                  />
                  <span className="font-display text-xl tracking-widest opacity-85">VS</span>
                </span>
                <div className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-black/55 border-2 border-white/25 shadow-lg">
                  {teamB && (
                    <TeamLogo src={teamB.logo_url} name={teamB.name} color={teamB.primary_color} size="md" />
                  )}
                  <span className="font-display text-3xl tracking-wider text-white">
                    {cfg.opponentName}
                  </span>
                </div>
              </div>

              {cfg.customText && (
                <div
                  className="relative z-10 px-6 py-2 rounded-xl bg-black/50 border font-mono text-sm font-extrabold uppercase tracking-[0.18em]"
                  style={{ borderColor: cfg.accentColor, color: cfg.accentColor }}
                >
                  {cfg.customText}
                </div>
              )}
            </div>
          )}

          {/* E. BIG SIX CELEBRATION */}
          {studioState.activePresetId === "big_six" && (
            <div className={clsx("w-full flex flex-col gap-3", alignCls)}>
              <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-400 text-slate-950 font-mono text-xs font-extrabold uppercase tracking-widest">
                <Flame size={14} /> {cfg.teamName || "TCL MAXIMUM"}
              </div>
              <div className="flex items-center justify-center gap-5">
                <span
                  className="px-7 py-2 rounded-3xl font-mono font-extrabold text-slate-950 shadow-[0_0_45px_rgba(251,191,36,0.6)] leading-none"
                  style={{
                    backgroundColor: cfg.accentColor || "#fbbf24",
                    fontSize: `${Math.round(112 * sizeMultiplier)}px`,
                  }}
                >
                  6
                </span>
                <div className="text-left">
                  <h1
                    className={clsx(fontCls, "tracking-wider uppercase leading-none")}
                    style={{ fontSize: `${Math.round(72 * sizeMultiplier)}px`, color: cfg.textColor }}
                  >
                    {cfg.heading || "MASSIVE SIX!"}
                  </h1>
                  <p className="font-display text-3xl tracking-wider mt-1" style={{ color: cfg.accentColor }}>
                    {cfg.playerName}
                  </p>
                </div>
              </div>
              <p className="font-mono text-sm uppercase tracking-[0.22em] opacity-90">
                {cfg.subtitle}
              </p>
            </div>
          )}

          {/* F. WICKET CELEBRATION */}
          {studioState.activePresetId === "wicket" && (
            <div className={clsx("w-full flex flex-col gap-3", alignCls)}>
              <span className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-red-600 text-white font-mono text-xs font-extrabold uppercase tracking-widest border border-red-300">
                <ShieldAlert size={14} /> {cfg.subtitle || "WICKET FALLEN"}
              </span>
              <h1
                className={clsx(fontCls, "tracking-widest uppercase leading-none drop-shadow-xl")}
                style={{ fontSize: `${Math.round(108 * sizeMultiplier)}px`, color: cfg.accentColor }}
              >
                {cfg.heading || "WICKET!"}
              </h1>
              <div className="px-8 py-3 rounded-2xl bg-black/50 border-2 border-red-400/70 space-y-1">
                <p className="font-display text-4xl tracking-wider text-white uppercase">
                  {cfg.playerName}
                </p>
                <p className="font-mono text-base font-bold text-red-200 uppercase">
                  {cfg.dismissalText}
                </p>
              </div>
            </div>
          )}

          {/* G. FIFTY / CENTURY MILESTONE */}
          {studioState.activePresetId === "milestone" && (
            <div className={clsx("w-full flex flex-col gap-3", alignCls)}>
              <span
                className="inline-flex items-center gap-2 px-4 py-1 rounded-full font-mono text-xs font-extrabold uppercase tracking-widest border"
                style={{
                  backgroundColor: `${cfg.accentColor}22`,
                  borderColor: cfg.accentColor,
                  color: cfg.accentColor,
                }}
              >
                <Award size={14} /> {cfg.subtitle}
              </span>
              <div className="flex items-center justify-center gap-5">
                <span
                  className="px-7 py-2 rounded-3xl border-2 font-mono font-extrabold leading-none shadow-2xl"
                  style={{
                    borderColor: cfg.accentColor,
                    backgroundColor: cfg.accentColor,
                    color: "#090e1a",
                    fontSize: `${Math.round(104 * sizeMultiplier)}px`,
                  }}
                >
                  {animatedMilestone}
                </span>
                <div className="text-left">
                  <h1
                    className={clsx(fontCls, "tracking-wider uppercase leading-none")}
                    style={{ fontSize: `${Math.round(52 * sizeMultiplier)}px`, color: cfg.textColor }}
                  >
                    {cfg.heading}
                  </h1>
                  <p className="font-display text-4xl tracking-wider mt-1" style={{ color: cfg.accentColor }}>
                    {cfg.playerName}
                  </p>
                  <p className="font-mono text-base font-bold opacity-90 mt-1">
                    OFF {cfg.milestoneBalls} BALLS
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* H. MATCH RESULT PRESET */}
          {studioState.activePresetId === "match_result" && (
            <div className={clsx("w-full flex flex-col gap-3", alignCls)}>
              <div
                className="inline-flex items-center gap-2 px-5 py-1 rounded-full font-mono text-xs font-extrabold uppercase tracking-[0.25em] text-slate-950 shadow animate-knockout-shimmer"
                style={{
                  backgroundImage: `linear-gradient(90deg, ${cfg.accentColor}, #fef08a, ${cfg.accentColor})`,
                }}
              >
                <Trophy size={15} className="animate-trophy-float" /> OFFICIAL RESULT
              </div>
              <h1
                className={clsx(fontCls, "tracking-[0.16em] uppercase leading-none drop-shadow-lg")}
                style={{ fontSize: `${Math.round(68 * sizeMultiplier)}px`, color: cfg.accentColor }}
              >
                {cfg.heading || "WINNER"}
              </h1>
              <p
                className={clsx(fontCls, "tracking-wider uppercase leading-tight")}
                style={{ fontSize: `${Math.round(58 * sizeMultiplier)}px`, color: cfg.textColor }}
              >
                {cfg.teamName}
              </p>
              <div className="px-6 py-2.5 rounded-2xl bg-black/45 border border-white/25 space-y-1 max-w-2xl">
                <p className="font-display text-2xl tracking-wider uppercase" style={{ color: cfg.accentColor }}>
                  {cfg.subtitle}
                </p>
                {cfg.customText && (
                  <p className="font-mono text-sm opacity-90">{cfg.customText}</p>
                )}
              </div>
            </div>
          )}

          {/* I. CUSTOM ANNOUNCEMENT PRESET */}
          {studioState.activePresetId === "custom" && (
            <div className={clsx("w-full flex flex-col gap-3", alignCls)}>
              {cfg.subtitle && (
                <span
                  className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full font-mono text-xs font-extrabold uppercase tracking-widest border"
                  style={{
                    backgroundColor: `${cfg.accentColor}22`,
                    borderColor: cfg.accentColor,
                    color: cfg.accentColor,
                  }}
                >
                  <Zap size={13} /> {cfg.subtitle}
                </span>
              )}
              <h1
                className={clsx(fontCls, "tracking-wider uppercase leading-tight")}
                style={{ fontSize: `${Math.round(68 * sizeMultiplier)}px`, color: cfg.textColor }}
              >
                {cfg.heading || "TCL ANNOUNCEMENT"}
              </h1>
              {cfg.customText && (
                <p
                  className="px-6 py-3 rounded-2xl bg-black/35 border border-white/20 text-2xl font-semibold max-w-2xl"
                  style={{ color: cfg.accentColor }}
                >
                  {cfg.customText}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Persistent Score Strip on BOTTOM (always visible during transitions & presets) */}
        {cfg.scoreStrip.position !== "top" && (
          <div className="relative z-30 shrink-0 mt-2.5">{stripElement}</div>
        )}
      </div>
    </div>
  );
}
