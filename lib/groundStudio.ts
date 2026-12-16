import { supabase } from "@/lib/supabase";
import { computeRequiredRate, formatOvers, computeBattingCard, computeBowlingCard } from "@/lib/cricketScoring";
import { getKnockoutStageMeta } from "@/lib/knockoutStage";
import type { BallEvent, CricketMatch, MatchInnings, Player, Team } from "@/types";

export const GROUND_STUDIO_LIVE_KEY = "ground_studio_live_state";
export const GROUND_STUDIO_PRESETS_KEY = "ground_studio_saved_presets";
export const GROUND_STUDIO_LOCAL_CACHE_KEY = "tcl_ground_studio_cache_v1";

export type GroundPresetId =
  | "default_display"
  | "match_target"
  | "innings_break"
  | "starting_soon"
  | "knockout_semi"
  | "knockout_final"
  | "big_six"
  | "wicket"
  | "milestone"
  | "match_result"
  | "custom";

export type GroundTransitionType =
  | "fade"
  | "zoom"
  | "slide"
  | "wipe"
  | "radial_reveal"
  | "flash_impact"
  | "count_up"
  | "text_reveal"
  | "animated_bg";

export type LiveScoreStripPosition = "bottom" | "top";
export type LiveScoreStripSize = "compact" | "standard" | "large";
export type LiveScoreStripTheme = "stadium_dark" | "clean_white" | "cricbuzz_emerald";
export type GroundFontStyle = "display" | "body" | "mono";
export type GroundFontSize = "normal" | "large" | "xlarge";
export type GroundTextAlign = "left" | "center" | "right";
export type GroundReturnBehavior = "manual" | "auto" | "keep";

export interface LiveScoreStripConfig {
  position: LiveScoreStripPosition;
  size: LiveScoreStripSize;
  theme: LiveScoreStripTheme;
}

export interface GroundPresetConfig {
  presetId: GroundPresetId;
  // Text controls
  heading: string;
  subtitle: string;
  customText: string;
  targetRuns: number;
  requiredRuns: number;
  ballsRemaining: number;
  teamName: string;
  opponentName: string;
  playerName: string;
  dismissalText: string;
  milestoneRuns: number;
  milestoneBalls: number;
  countdownSeconds: number;
  // Appearance controls
  bgColor: string;
  textColor: string;
  accentColor: string;
  fontStyle: GroundFontStyle;
  fontSize: GroundFontSize;
  textAlign: GroundTextAlign;
  logoUrl: string | null;
  bgImageUrl: string | null;
  // Transition & Animation controls
  animation: GroundTransitionType;
  transitionDurationMs: number;
  animatedBackground: boolean;
  // Timing & Live Score Strip
  returnBehavior: GroundReturnBehavior;
  autoReturnSeconds: number;
  scoreStrip: LiveScoreStripConfig;
}

export interface GroundStudioLiveState {
  activePresetId: GroundPresetId;
  activeSavedPresetId?: string | null;
  config: GroundPresetConfig;
  transitionId: string;
  publishedAt: string;
  autoReturnAt?: string | null;
  returnBehavior: GroundReturnBehavior;
}

export interface SavedGroundPreset {
  id: string;
  name: string;
  description: string;
  config: GroundPresetConfig;
  createdAt: string;
  updatedAt: string;
  isBuiltInSeed?: boolean;
}

export const DEFAULT_SCORE_STRIP: LiveScoreStripConfig = {
  position: "bottom",
  size: "standard",
  theme: "stadium_dark",
};

export interface PresetGalleryItem {
  id: GroundPresetId;
  title: string;
  shortDesc: string;
  badge: string;
  defaultDurationSec: number;
}

export const GROUND_PRESET_GALLERY: PresetGalleryItem[] = [
  {
    id: "default_display",
    title: "Default Display",
    shortDesc: "Original untouched Ground Scorecard (Primary Default)",
    badge: "DEFAULT",
    defaultDurationSec: 0,
  },
  {
    id: "match_target",
    title: "Match Target",
    shortDesc: "Animated radial TARGET reveal with count-up runs & chase equation",
    badge: "CHASE",
    defaultDurationSec: 12,
  },
  {
    id: "innings_break",
    title: "Innings Break",
    shortDesc: "1st innings total recap & chase innings announcement",
    badge: "BREAK",
    defaultDurationSec: 30,
  },
  {
    id: "starting_soon",
    title: "Match Starting Soon",
    shortDesc: "Team matchup banner with live stadium countdown clock",
    badge: "PRE-MATCH",
    defaultDurationSec: 60,
  },
  {
    id: "knockout_semi",
    title: "Semi-Final Knockout",
    shortDesc: "Animated Semi-Final showdown banner with team logos & flame glow",
    badge: "SEMI-FINAL",
    defaultDurationSec: 20,
  },
  {
    id: "knockout_final",
    title: "Grand Final Showtime",
    shortDesc: "Animated Championship Final trophy reveal with gold shimmer",
    badge: "FINAL",
    defaultDurationSec: 25,
  },
  {
    id: "big_six",
    title: "Big Six",
    shortDesc: "Explosive MASSIVE SIX! impact stinger with team accent colors",
    badge: "6 RUNS",
    defaultDurationSec: 6,
  },
  {
    id: "wicket",
    title: "Wicket Celebration",
    shortDesc: "High-impact WICKET! graphic with batter & dismissal info",
    badge: "OUT",
    defaultDurationSec: 6,
  },
  {
    id: "milestone",
    title: "Fifty / Century",
    shortDesc: "50 / 100 milestone celebration with player runs & balls",
    badge: "50 / 100",
    defaultDurationSec: 8,
  },
  {
    id: "match_result",
    title: "Match Result",
    shortDesc: "Championship WINNER banner with team logo, margin & final score",
    badge: "WINNER",
    defaultDurationSec: 20,
  },
  {
    id: "custom",
    title: "Custom Announcement",
    shortDesc: "Fully custom headline, subtitle, uploaded image/logo & colours",
    badge: "CUSTOM",
    defaultDurationSec: 15,
  },
];

export const GROUND_TRANSITION_OPTIONS: {
  id: GroundTransitionType;
  label: string;
  desc: string;
}[] = [
  { id: "radial_reveal", label: "Radial Reveal", desc: "Circular stadium spotlight expansion" },
  { id: "zoom", label: "Zoom In", desc: "Dynamic scale-in punch entrance" },
  { id: "fade", label: "Fade", desc: "Smooth clean broadcast crossfade" },
  { id: "slide", label: "Slide", desc: "Crisp horizontal/upward broadcast slide" },
  { id: "wipe", label: "Wipe", desc: "Broadcast edge wipe reveal" },
  { id: "flash_impact", label: "Flash / Impact", desc: "High-energy strobe impact pop" },
  { id: "count_up", label: "Number Count-Up", desc: "Animated scoreboard number roll" },
  { id: "text_reveal", label: "Text Reveal", desc: "Tracked headline expansion" },
  { id: "animated_bg", label: "Animated Background", desc: "Sweeping stadium floodlight wave" },
];

export function createDefaultPresetConfig(presetId: GroundPresetId): GroundPresetConfig {
  const base: GroundPresetConfig = {
    presetId,
    heading: "TCL ALIRAJPUR",
    subtitle: "LIVE STADIUM DISPLAY",
    customText: "",
    targetRuns: 100,
    requiredRuns: 100,
    ballsRemaining: 36,
    teamName: "TCL CHASERS",
    opponentName: "TCL DEFENDERS",
    playerName: "Star Batter",
    dismissalText: "b Star Bowler",
    milestoneRuns: 50,
    milestoneBalls: 18,
    countdownSeconds: 300,
    bgColor: "#071126",
    textColor: "#ffffff",
    accentColor: "#fbbf24",
    fontStyle: "display",
    fontSize: "large",
    textAlign: "center",
    logoUrl: null,
    bgImageUrl: null,
    animation: "radial_reveal",
    transitionDurationMs: 650,
    animatedBackground: true,
    returnBehavior: "manual",
    autoReturnSeconds: 10,
    scoreStrip: { ...DEFAULT_SCORE_STRIP },
  };

  switch (presetId) {
    case "default_display":
      return {
        ...base,
        heading: "DEFAULT DISPLAY",
        subtitle: "Original TCL Ground Scorecard",
        animation: "fade",
        returnBehavior: "keep",
      };
    case "match_target":
      return {
        ...base,
        heading: "TARGET",
        subtitle: "SECOND INNINGS CHASE BEGINS",
        bgColor: "#061128",
        textColor: "#ffffff",
        accentColor: "#fbbf24",
        animation: "radial_reveal",
        autoReturnSeconds: 12,
      };
    case "innings_break":
      return {
        ...base,
        heading: "INNINGS BREAK",
        subtitle: "2ND INNINGS STARTING SHORTLY",
        customText: "FIRST INNINGS COMPLETE",
        bgColor: "#0b1a36",
        textColor: "#ffffff",
        accentColor: "#38bdf8",
        animation: "wipe",
        autoReturnSeconds: 30,
      };
    case "starting_soon":
      return {
        ...base,
        heading: "MATCH STARTING SOON",
        subtitle: "TCL ALIRAJPUR NIGHT CRICKET",
        customText: "PLAYERS TAKING THE FIELD",
        bgColor: "#052e2b",
        textColor: "#ffffff",
        accentColor: "#34d399",
        animation: "fade",
        countdownSeconds: 180,
        autoReturnSeconds: 60,
      };
    case "knockout_semi":
      return {
        ...base,
        heading: "SEMI-FINAL",
        subtitle: "DO-OR-DIE KNOCKOUT CLASH",
        customText: "WINNER ADVANCES TO THE GRAND FINAL",
        bgColor: "#1f0904",
        textColor: "#ffffff",
        accentColor: "#f97316",
        animation: "radial_reveal",
        autoReturnSeconds: 20,
      };
    case "knockout_final":
      return {
        ...base,
        heading: "GRAND FINAL",
        subtitle: "TCL ALIRAJPUR CHAMPIONSHIP DECIDER",
        customText: "ONE MATCH • ONE TROPHY • TCL CHAMPIONS",
        bgColor: "#160d02",
        textColor: "#ffffff",
        accentColor: "#fbbf24",
        animation: "zoom",
        autoReturnSeconds: 25,
      };
    case "big_six":
      return {
        ...base,
        heading: "MASSIVE SIX!",
        subtitle: "INTO THE CROWD • MAXIMUM!",
        bgColor: "#2e0854",
        textColor: "#ffffff",
        accentColor: "#fbbf24",
        animation: "flash_impact",
        autoReturnSeconds: 6,
        returnBehavior: "auto",
      };
    case "wicket":
      return {
        ...base,
        heading: "WICKET!",
        subtitle: "BIG BREAKTHROUGH FOR BOWLING SIDE",
        bgColor: "#450a0a",
        textColor: "#ffffff",
        accentColor: "#f87171",
        animation: "flash_impact",
        autoReturnSeconds: 6,
        returnBehavior: "auto",
      };
    case "milestone":
      return {
        ...base,
        heading: "50 RUNS!",
        subtitle: "BLISTERING HALF-CENTURY CELEBRATION",
        bgColor: "#0a2540",
        textColor: "#ffffff",
        accentColor: "#facc15",
        animation: "count_up",
        autoReturnSeconds: 8,
        returnBehavior: "auto",
      };
    case "match_result":
      return {
        ...base,
        heading: "WINNER",
        subtitle: "OFFICIAL TCL MATCH RESULT",
        bgColor: "#042f2e",
        textColor: "#ffffff",
        accentColor: "#fbbf24",
        animation: "zoom",
        autoReturnSeconds: 20,
      };
    case "custom":
      return {
        ...base,
        heading: "SPECIAL ANNOUNCEMENT",
        subtitle: "TCL ALIRAJPUR CRICKET TOURNAMENT",
        customText: "Presented live at the Stadium Ground LED Screen",
        bgColor: "#09172e",
        textColor: "#ffffff",
        accentColor: "#38bdf8",
        animation: "text_reveal",
        autoReturnSeconds: 15,
      };
  }
}

export function buildPresetWithLiveMatchData(params: {
  presetId: GroundPresetId;
  match: CricketMatch | null;
  innings: MatchInnings[];
  balls: BallEvent[];
  teams: Team[];
  players: Player[];
  existingConfig?: Partial<GroundPresetConfig>;
}): GroundPresetConfig {
  const base = createDefaultPresetConfig(params.presetId);
  const { match, innings, balls, teams, players } = params;

  if (!match) {
    return { ...base, ...params.existingConfig, presetId: params.presetId };
  }

  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const inn1 = innings.find((i) => i.match_id === match.id && i.innings_number === 1);
  const inn2 = innings.find((i) => i.match_id === match.id && i.innings_number === 2);
  const activeInn = match.current_innings === 2 ? inn2 ?? inn1 : inn1;

  const teamA = teamMap.get(match.team_a_id);
  const teamB = teamMap.get(match.team_b_id);
  const batTeam = activeInn ? teamMap.get(activeInn.batting_team_id) : teamA;
  const bowlTeam = activeInn ? teamMap.get(activeInn.bowling_team_id) : teamB;

  const innBalls = activeInn
    ? balls
        .filter((b) => b.innings_id === activeInn.id)
        .sort((a, b) => a.sequence_number - b.sequence_number)
    : [];
  const batCard = activeInn
    ? computeBattingCard(
        innBalls,
        players,
        activeInn.striker_player_id,
        activeInn.non_striker_player_id
      )
    : [];
  const striker = batCard.find((b) => b.playerId === activeInn?.striker_player_id) ?? batCard[0];
  const latestBall = innBalls.length > 0 ? innBalls[innBalls.length - 1] : null;
  const dismissedBatter =
    latestBall?.dismissed_player_id
      ? players.find((p) => p.id === latestBall.dismissed_player_id)
      : null;

  if (params.presetId === "match_target") {
    const target = activeInn?.target_runs ?? (inn1 ? inn1.total_runs + 1 : 100);
    const chase = activeInn?.target_runs
      ? computeRequiredRate(
          activeInn.target_runs,
          activeInn.total_runs,
          activeInn.legal_balls,
          match.overs_limit
        )
      : {
          runsNeeded: target,
          ballsRemaining: match.overs_limit * 6,
          requiredRate: (target / Math.max(1, match.overs_limit)).toFixed(2),
        };
    return {
      ...base,
      heading: "TARGET",
      subtitle: `${batTeam?.name ?? "BATTING TEAM"} • ${
        activeInn?.innings_number === 2 ? "2ND INNINGS CHASE" : `MATCH #${match.match_number}`
      }`,
      targetRuns: target,
      requiredRuns: chase.runsNeeded,
      ballsRemaining: chase.ballsRemaining,
      teamName: batTeam?.name ?? teamA?.name ?? base.teamName,
      opponentName: bowlTeam?.name ?? teamB?.name ?? base.opponentName,
      logoUrl: batTeam?.logo_url ?? null,
    };
  }

  if (params.presetId === "innings_break") {
    const inn1BatTeam = inn1 ? teamMap.get(inn1.batting_team_id) : teamA;
    const inn1BowlTeam = inn1 ? teamMap.get(inn1.bowling_team_id) : teamB;
    const targetNext = inn1 ? inn1.total_runs + 1 : 0;
    return {
      ...base,
      heading: "INNINGS BREAK",
      subtitle: targetNext > 0
        ? `${inn1BowlTeam?.name ?? "CHASING TEAM"} NEED ${targetNext} RUNS IN ${match.overs_limit} OVERS`
        : `${match.title} • ${match.stage}`,
      customText: inn1
        ? `${inn1.total_runs}/${inn1.wickets} (${formatOvers(inn1.legal_balls)}/${match.overs_limit} OV)`
        : "1ST INNINGS COMPLETE",
      teamName: inn1BatTeam?.name ?? base.teamName,
      opponentName: inn1BowlTeam?.name ?? base.opponentName,
      targetRuns: targetNext,
      logoUrl: inn1BatTeam?.logo_url ?? null,
    };
  }

  if (params.presetId === "starting_soon") {
    const ko = getKnockoutStageMeta(match);
    return {
      ...base,
      heading: ko.isKnockout ? `${ko.shortLabel} STARTING SOON` : "MATCH STARTING SOON",
      subtitle: `MATCH #${match.match_number} • ${match.stage.toUpperCase()} • ${match.overs_limit} OVERS`,
      teamName: teamA?.name ?? "Team A",
      opponentName: teamB?.name ?? "Team B",
      customText: ko.isKnockout ? ko.tagline : match.venue || "TCL Stadium Alirajpur",
      accentColor: ko.isKnockout ? ko.accentHex : base.accentColor,
      logoUrl: teamA?.logo_url ?? null,
    };
  }

  if (params.presetId === "knockout_semi") {
    const ko = getKnockoutStageMeta(match);
    return {
      ...base,
      heading: ko.kind === "semi_final" ? ko.shortLabel : "SEMI-FINAL",
      subtitle: `MATCH #${match.match_number} • ${ko.kind === "semi_final" ? ko.kicker : "DO-OR-DIE KNOCKOUT CLASH"}`,
      teamName: teamA?.name ?? "Team A",
      opponentName: teamB?.name ?? "Team B",
      customText: "WINNER ADVANCES TO THE GRAND FINAL",
      logoUrl: teamA?.logo_url ?? null,
    };
  }

  if (params.presetId === "knockout_final") {
    return {
      ...base,
      heading: "GRAND FINAL",
      subtitle: `MATCH #${match.match_number} • TCL CHAMPIONSHIP DECIDER`,
      teamName: teamA?.name ?? "Finalist 1",
      opponentName: teamB?.name ?? "Finalist 2",
      customText: "ONE MATCH • ONE TROPHY • TCL CHAMPIONS",
      logoUrl: teamA?.logo_url ?? null,
    };
  }

  if (params.presetId === "big_six") {
    return {
      ...base,
      heading: "MASSIVE SIX!",
      subtitle: latestBall?.shot_zone
        ? `LAUNCHED OVER ${latestBall.shot_zone.toUpperCase()} • MAXIMUM!`
        : "INTO THE STANDS • MAXIMUM!",
      playerName: striker?.name ?? "Batter",
      teamName: batTeam?.name ?? base.teamName,
      accentColor: batTeam?.primary_color || base.accentColor,
      logoUrl: batTeam?.logo_url ?? null,
    };
  }

  if (params.presetId === "wicket") {
    const outCard = dismissedBatter ? batCard.find((b) => b.playerId === dismissedBatter.id) : null;
    return {
      ...base,
      heading: "WICKET!",
      subtitle: bowlTeam?.name ? `${bowlTeam.name} STRIKE!` : "HUGE BREAKTHROUGH!",
      playerName: dismissedBatter?.name ?? striker?.name ?? "Batter",
      dismissalText:
        outCard?.dismissalText && outCard.dismissalText !== "not out"
          ? `${outCard.dismissalText} (${outCard.runs} off ${outCard.balls})`
          : latestBall?.wicket_type
            ? latestBall.wicket_type.replace(/_/g, " ").toUpperCase()
            : "OUT!",
      teamName: batTeam?.name ?? base.teamName,
      opponentName: bowlTeam?.name ?? base.opponentName,
      logoUrl: bowlTeam?.logo_url ?? null,
    };
  }

  if (params.presetId === "milestone") {
    const milestonePlayer =
      [...batCard].sort((a, b) => b.runs - a.runs)[0] ?? striker;
    const runsVal = milestonePlayer?.runs ?? 50;
    const isHundred = runsVal >= 100;
    return {
      ...base,
      heading: isHundred ? "CENTURY • 100!" : "FIFTY • 50!",
      subtitle: `${batTeam?.name ?? "TCL"} • SENSATIONAL KNOCK`,
      playerName: milestonePlayer?.name ?? "Star Batter",
      milestoneRuns: runsVal || 50,
      milestoneBalls: milestonePlayer?.balls ?? 18,
      teamName: batTeam?.name ?? base.teamName,
      logoUrl: batTeam?.logo_url ?? null,
    };
  }

  if (params.presetId === "match_result") {
    const ko = getKnockoutStageMeta(match);
    const winner = match.winner_team_id ? teamMap.get(match.winner_team_id) : undefined;
    const runnerUp =
      winner?.id === teamA?.id ? teamB : winner?.id === teamB?.id ? teamA : undefined;
    return {
      ...base,
      heading: ko.isKnockout ? ko.resultHeadline : "WINNER",
      subtitle: match.result_summary || `MATCH #${match.match_number} CHAMPION`,
      teamName: winner?.name ?? teamA?.name ?? "Winning Team",
      opponentName: runnerUp?.name ?? teamB?.name ?? "Opponent",
      customText:
        inn1 && inn2
          ? `${teamMap.get(inn1.batting_team_id)?.name ?? "Inn 1"}: ${inn1.total_runs}/${inn1.wickets} vs ${teamMap.get(inn2.batting_team_id)?.name ?? "Inn 2"}: ${inn2.total_runs}/${inn2.wickets}`
          : match.title,
      accentColor: ko.isKnockout ? ko.accentHex : base.accentColor,
      logoUrl: winner?.logo_url ?? null,
    };
  }

  return base;
}

export function getSeedSavedPresets(): SavedGroundPreset[] {
  const now = new Date().toISOString();
  return [
    {
      id: "seed-tcl-target",
      name: "TCL Target Reveal",
      description: "High-impact stadium chase target reveal with live score strip",
      config: createDefaultPresetConfig("match_target"),
      createdAt: now,
      updatedAt: now,
      isBuiltInSeed: true,
    },
    {
      id: "seed-tcl-six",
      name: "TCL Six Celebration",
      description: "6-second animated MASSIVE SIX! burst with auto return",
      config: createDefaultPresetConfig("big_six"),
      createdAt: now,
      updatedAt: now,
      isBuiltInSeed: true,
    },
    {
      id: "seed-tcl-wicket",
      name: "TCL Wicket Celebration",
      description: "6-second animated WICKET! impact stinger with auto return",
      config: createDefaultPresetConfig("wicket"),
      createdAt: now,
      updatedAt: now,
      isBuiltInSeed: true,
    },
    {
      id: "seed-tcl-result",
      name: "TCL Match Result",
      description: "Post-match Winner banner with team logo & final score",
      config: createDefaultPresetConfig("match_result"),
      createdAt: now,
      updatedAt: now,
      isBuiltInSeed: true,
    },
  ];
}

export const DEFAULT_GROUND_STUDIO_STATE: GroundStudioLiveState = {
  activePresetId: "default_display",
  activeSavedPresetId: null,
  config: createDefaultPresetConfig("default_display"),
  transitionId: "initial-default",
  publishedAt: new Date(0).toISOString(),
  autoReturnAt: null,
  returnBehavior: "manual",
};

export async function fetchGroundStudioLiveState(): Promise<GroundStudioLiveState> {
  const { data, error } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", GROUND_STUDIO_LIVE_KEY)
    .maybeSingle();

  if (error || !data?.value) {
    return DEFAULT_GROUND_STUDIO_STATE;
  }

  try {
    const parsed = JSON.parse(data.value) as Partial<GroundStudioLiveState>;
    const presetId: GroundPresetId = parsed.activePresetId ?? "default_display";
    const baseCfg = createDefaultPresetConfig(presetId);
    return {
      ...DEFAULT_GROUND_STUDIO_STATE,
      ...parsed,
      activePresetId: presetId,
      config: {
        ...baseCfg,
        ...(parsed.config ?? {}),
        scoreStrip: {
          ...DEFAULT_SCORE_STRIP,
          ...(parsed.config?.scoreStrip ?? {}),
        },
      },
    };
  } catch {
    return DEFAULT_GROUND_STUDIO_STATE;
  }
}

export async function publishGroundStudioState(
  state: GroundStudioLiveState
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("app_config")
    .upsert(
      { key: GROUND_STUDIO_LIVE_KEY, value: JSON.stringify(state) },
      { onConflict: "key" }
    );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function fetchSavedGroundPresets(): Promise<SavedGroundPreset[]> {
  const { data, error } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", GROUND_STUDIO_PRESETS_KEY)
    .maybeSingle();

  if (error || !data?.value) {
    return getSeedSavedPresets();
  }

  try {
    const parsed = JSON.parse(data.value) as SavedGroundPreset[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return getSeedSavedPresets();
  } catch {
    return getSeedSavedPresets();
  }
}

export async function saveGroundPresetsList(
  presets: SavedGroundPreset[]
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("app_config")
    .upsert(
      { key: GROUND_STUDIO_PRESETS_KEY, value: JSON.stringify(presets) },
      { onConflict: "key" }
    );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function compressUploadImageToDataUrl(
  file: File,
  maxWidth = 960,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
        resolve(canvas.toDataURL(mime, quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// Re-export helpers cleanly used for building live cards
export { computeBattingCard, computeBowlingCard };
