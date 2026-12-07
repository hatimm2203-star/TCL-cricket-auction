"use client";

import clsx from "clsx";
import { BarChart3, Compass, TrendingUp } from "lucide-react";
import WagonWheelGround from "@/components/WagonWheelGround";
import { computeRunRate, formatOvers } from "@/lib/cricketScoring";
import { INNER_TILE_BG, PANEL_BG } from "@/components/broadcast/broadcastConstants";
import type { BallEvent, CricketMatch, MatchInnings, Team } from "@/types";

interface GraphSceneProps {
  match: CricketMatch | null;
  innings: MatchInnings[];
  balls: BallEvent[];
  teams: Team[];
  hasTicker: boolean;
}

function getInningsBalls(balls: BallEvent[], inn?: MatchInnings): BallEvent[] {
  if (!inn) return [];
  return balls
    .filter((b) => b.innings_id === inn.id)
    .sort((a, b) => a.sequence_number - b.sequence_number);
}

export function WagonWheelBroadcastScene({
  match,
  innings,
  balls,
  teams,
  hasTicker,
}: GraphSceneProps) {
  const bottomPx = hasTicker ? 84 : 32;
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const inn1 = match
    ? innings.find((i) => i.match_id === match.id && i.innings_number === 1)
    : undefined;
  const inn2 = match
    ? innings.find((i) => i.match_id === match.id && i.innings_number === 2)
    : undefined;
  const activeInn = match
    ? match.current_innings === 2
      ? inn2 ?? inn1
      : inn1
    : undefined;
  const innBalls = getInningsBalls(balls, activeInn);
  const trackedShots = innBalls.filter(
    (b) => typeof b.shot_x === "number" && typeof b.shot_y === "number"
  );

  const batTeam = activeInn ? teamMap.get(activeInn.batting_team_id) : undefined;
  const totalRuns = activeInn?.total_runs ?? 0;
  const foursCount = innBalls.filter((b) => b.is_four).length;
  const sixesCount = innBalls.filter((b) => b.is_six).length;

  const zoneBreakdown = Array.from(
    trackedShots.reduce((acc, b) => {
      const zName = b.shot_zone?.trim() || "Unspecified";
      const cur = acc.get(zName) ?? { zone: zName, runs: 0, shots: 0, fours: 0, sixes: 0 };
      cur.runs += b.runs_bat;
      cur.shots += 1;
      if (b.is_four) cur.fours += 1;
      if (b.is_six) cur.sixes += 1;
      acc.set(zName, cur);
      return acc;
    }, new Map<string, { zone: string; runs: number; shots: number; fours: number; sixes: number }>())
  )
    .map(([, v]) => v)
    .sort((a, b) => b.runs - a.runs || b.shots - a.shots)
    .slice(0, 8);

  const maxZoneRuns = Math.max(1, ...zoneBreakdown.map((z) => z.runs));

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1180px] max-h-full rounded-3xl border border-emerald-400/55 p-6 shadow-2xl space-y-5 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <Compass size={26} className="text-emerald-300" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-emerald-300">
                {match ? `MATCH #${match.match_number} • ` : ""}
                {activeInn?.innings_number === 2 ? "2ND INNINGS" : "1ST INNINGS"} • WAGON WHEEL
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                {batTeam?.name ?? "BATTING TEAM"} — SHOT DIRECTION MAP
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 text-yellow-300">
              <span className="w-2.5 h-2.5 rounded-full bg-[#facc15]" /> 6s
            </span>
            <span className="inline-flex items-center gap-1.5 text-sky-300">
              <span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8]" /> 4s
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-200">
              <span className="w-2.5 h-2.5 rounded-full bg-[#e2e8f0]" /> 1/2/3s
            </span>
            <span className="inline-flex items-center gap-1.5 text-red-400">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" /> Wkt
            </span>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-6 items-center">
          <div
            className="col-span-5 rounded-2xl border border-border/75 p-4 flex items-center justify-center"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <WagonWheelGround
              interactive={false}
              balls={innBalls}
              sizeClassName="w-[410px]"
            />
          </div>

          <div className="col-span-7 space-y-4">
            <div className="grid grid-cols-4 gap-3 text-center">
              {[
                ["SCORE", activeInn ? `${totalRuns}/${activeInn.wickets}` : "0/0", "text-gold"],
                ["SIXES", String(sixesCount), "text-yellow-300"],
                ["FOURS", String(foursCount), "text-sky-300"],
                ["TRACKED SHOTS", String(trackedShots.length), "text-emerald-300"],
              ].map(([label, val, colorCls]) => (
                <div
                  key={label}
                  className="rounded-xl border border-border/70 py-2.5 px-2"
                  style={{ backgroundColor: INNER_TILE_BG }}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {label}
                  </p>
                  <p className={clsx("font-mono text-2xl font-extrabold mt-0.5", colorCls)}>
                    {val}
                  </p>
                </div>
              ))}
            </div>

            <div
              className="rounded-2xl border border-border/75 p-4 space-y-2.5"
              style={{ backgroundColor: INNER_TILE_BG }}
            >
              <p className="text-xs font-bold uppercase tracking-wider text-gold border-b border-border/60 pb-2">
                Runs by Ground Zone
              </p>
              {zoneBreakdown.length === 0 ? (
                <p className="text-sm text-slate-400 py-8 text-center">
                  Tap the square ground while scoring deliveries to populate live Wagon Wheel shots.
                </p>
              ) : (
                <div className="space-y-2">
                  {zoneBreakdown.map((z) => {
                    const pct = Math.max(8, Math.round((z.runs / maxZoneRuns) * 100));
                    return (
                      <div key={z.zone} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-white">{z.zone}</span>
                          <span className="font-mono text-slate-300">
                            <strong className="text-gold">{z.runs} runs</strong> ({z.shots} shots ·{" "}
                            {z.fours}×4, {z.sixes}×6)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-950/80 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-gold"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface OverBucket {
  overNum: number; // 1-based
  runs: number;
  wickets: number;
}

function buildOverBuckets(innBalls: BallEvent[], oversLimit: number): OverBucket[] {
  const maxOverIdx = Math.max(
    oversLimit - 1,
    innBalls.reduce((max, b) => Math.max(max, b.over_number), 0)
  );
  const map = new Map<number, OverBucket>();
  for (let i = 0; i <= maxOverIdx; i++) {
    map.set(i, { overNum: i + 1, runs: 0, wickets: 0 });
  }
  for (const b of innBalls) {
    const bucket = map.get(b.over_number) ?? {
      overNum: b.over_number + 1,
      runs: 0,
      wickets: 0,
    };
    bucket.runs += b.runs_bat + b.runs_extras;
    if (b.is_wicket) bucket.wickets += 1;
    map.set(b.over_number, bucket);
  }
  return Array.from(map.values()).sort((a, b) => a.overNum - b.overNum);
}

export function ManhattanGraphScene({
  match,
  innings,
  balls,
  teams,
  hasTicker,
}: GraphSceneProps) {
  const bottomPx = hasTicker ? 84 : 32;
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const inn1 = match
    ? innings.find((i) => i.match_id === match.id && i.innings_number === 1)
    : undefined;
  const inn2 = match
    ? innings.find((i) => i.match_id === match.id && i.innings_number === 2)
    : undefined;

  const oversLimit = match?.overs_limit ?? 6;
  const inn1Balls = getInningsBalls(balls, inn1);
  const inn2Balls = getInningsBalls(balls, inn2);
  const b1 = inn1 ? buildOverBuckets(inn1Balls, oversLimit) : [];
  const b2 = inn2 ? buildOverBuckets(inn2Balls, oversLimit) : [];
  const hasTwo = Boolean(inn1 && inn2);

  const numOvers = Math.max(oversLimit, b1.length, b2.length, 1);
  const rawMaxRuns = Math.max(
    12,
    ...b1.map((x) => x.runs),
    ...b2.map((x) => x.runs)
  );
  const yMax = Math.ceil(rawMaxRuns / 5) * 5 + 3;

  const team1Name = inn1 ? teamMap.get(inn1.batting_team_id)?.name ?? "1st Innings" : "1st Innings";
  const team2Name = inn2 ? teamMap.get(inn2.batting_team_id)?.name ?? "2nd Innings" : "2nd Innings";

  // SVG dimensions
  const W = 1040;
  const H = 380;
  const padL = 56;
  const padR = 28;
  const padT = 36;
  const padB = 48;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * yMax));
  const bestOver1 = [...b1].sort((a, b) => b.runs - a.runs)[0];
  const bestOver2 = [...b2].sort((a, b) => b.runs - a.runs)[0];

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1220px] max-h-full rounded-3xl border border-gold/55 p-6 shadow-2xl space-y-4 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <BarChart3 size={26} className="text-gold" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
                {match ? `MATCH #${match.match_number} • ${match.stage}` : "CRICKET ANALYTICS"} • MANHATTAN GRAPH
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                RUNS PER OVER COMPARISON
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono">
            {inn1 && (
              <span className="inline-flex items-center gap-2 text-gold font-bold">
                <span className="w-3 h-3 rounded-sm bg-[#f5b400]" />
                {team1Name} ({inn1.total_runs}/{inn1.wickets})
              </span>
            )}
            {inn2 && (
              <span className="inline-flex items-center gap-2 text-sky-300 font-bold">
                <span className="w-3 h-3 rounded-sm bg-[#38bdf8]" />
                {team2Name} ({inn2.total_runs}/{inn2.wickets})
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-red-400 font-bold">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Wicket
            </span>
          </div>
        </div>

        <div
          className="rounded-2xl border border-border/75 p-4"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          {!inn1 ? (
            <div className="py-16 text-center text-slate-300 text-lg">
              Manhattan Graph updates automatically once overs begin.
            </div>
          ) : (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
              {/* Grid lines */}
              {yTicks.map((val, idx) => {
                const y = padT + chartH - (val / yMax) * chartH;
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="rgba(148,163,184,0.2)"
                      strokeDasharray={val === 0 ? undefined : "4 4"}
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill="#94a3b8"
                      fontSize="12"
                      fontFamily="monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Over Bars */}
              {Array.from({ length: numOvers }, (_, i) => {
                const overNum = i + 1;
                const slotW = chartW / numOvers;
                const cx = padL + i * slotW + slotW / 2;
                const bar1 = b1.find((x) => x.overNum === overNum);
                const bar2 = b2.find((x) => x.overNum === overNum);

                const barW = hasTwo
                  ? Math.min(34, slotW * 0.34)
                  : Math.min(54, slotW * 0.56);

                const drawBar = (
                  bucket: OverBucket | undefined,
                  xCenter: number,
                  fillColor: string,
                  textColor: string
                ) => {
                  if (!bucket) return null;
                  const h = Math.max(bucket.runs > 0 ? 4 : 0, (bucket.runs / yMax) * chartH);
                  const y = padT + chartH - h;
                  return (
                    <g>
                      <rect
                        x={xCenter - barW / 2}
                        y={y}
                        width={barW}
                        height={h}
                        rx="4"
                        fill={fillColor}
                      />
                      {(bucket.runs > 0 || bucket.wickets > 0) && (
                        <text
                          x={xCenter}
                          y={y - 7}
                          textAnchor="middle"
                          fill={textColor}
                          fontSize="13"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {bucket.runs}
                        </text>
                      )}
                      {Array.from({ length: bucket.wickets }, (__, wi) => (
                        <circle
                          key={wi}
                          cx={xCenter}
                          cy={y - 24 - wi * 14}
                          r="5.5"
                          fill="#ef4444"
                          stroke="#0b1222"
                          strokeWidth="1.5"
                        />
                      ))}
                    </g>
                  );
                };

                return (
                  <g key={overNum}>
                    {hasTwo ? (
                      <>
                        {drawBar(bar1, cx - barW / 2 - 3, "#f5b400", "#fde047")}
                        {drawBar(bar2, cx + barW / 2 + 3, "#38bdf8", "#7dd3fc")}
                      </>
                    ) : (
                      drawBar(bar1, cx, "#f5b400", "#fde047")
                    )}
                    <text
                      x={cx}
                      y={H - 18}
                      textAnchor="middle"
                      fill="#cbd5e1"
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      OV {overNum}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {inn1 && (
          <div className="grid grid-cols-3 gap-3 text-xs font-mono">
            <div className="rounded-xl bg-slate-950/60 border border-border/50 px-4 py-2.5 flex items-center justify-between">
              <span className="text-slate-400">BEST OVER ({team1Name})</span>
              <strong className="text-gold">
                {bestOver1 && bestOver1.runs > 0
                  ? `OV ${bestOver1.overNum} (${bestOver1.runs} runs)`
                  : "—"}
              </strong>
            </div>
            <div className="rounded-xl bg-slate-950/60 border border-border/50 px-4 py-2.5 flex items-center justify-between">
              <span className="text-slate-400">1ST INN CRR</span>
              <strong className="text-white">
                {computeRunRate(inn1.total_runs, inn1.legal_balls)} ({formatOvers(inn1.legal_balls)} ov)
              </strong>
            </div>
            <div className="rounded-xl bg-slate-950/60 border border-border/50 px-4 py-2.5 flex items-center justify-between">
              <span className="text-slate-400">
                {inn2 ? `BEST OVER (${team2Name})` : "WICKETS IN INNINGS"}
              </span>
              <strong className="text-sky-300">
                {inn2
                  ? bestOver2 && bestOver2.runs > 0
                    ? `OV ${bestOver2.overNum} (${bestOver2.runs} runs)`
                    : "—"
                  : `${inn1.wickets} Wkts`}
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface WormPoint {
  overProgress: number; // 0 .. oversLimit
  runs: number;
  isWicket?: boolean;
}

function buildWormSeries(innBalls: BallEvent[]): WormPoint[] {
  const points: WormPoint[] = [{ overProgress: 0, runs: 0 }];
  let totalRuns = 0;
  let legalCount = 0;

  for (const b of innBalls) {
    totalRuns += b.runs_bat + b.runs_extras;
    if (b.is_legal_delivery) legalCount += 1;
    const progress = legalCount / 6;
    points.push({
      overProgress: progress,
      runs: totalRuns,
      isWicket: b.is_wicket,
    });
  }
  return points;
}

export function WormGraphScene({
  match,
  innings,
  balls,
  teams,
  hasTicker,
}: GraphSceneProps) {
  const bottomPx = hasTicker ? 84 : 32;
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const inn1 = match
    ? innings.find((i) => i.match_id === match.id && i.innings_number === 1)
    : undefined;
  const inn2 = match
    ? innings.find((i) => i.match_id === match.id && i.innings_number === 2)
    : undefined;

  const oversLimit = match?.overs_limit ?? 6;
  const s1 = inn1 ? buildWormSeries(getInningsBalls(balls, inn1)) : [];
  const s2 = inn2 ? buildWormSeries(getInningsBalls(balls, inn2)) : [];

  const maxRuns = Math.max(
    20,
    ...(s1.length ? s1.map((p) => p.runs) : [0]),
    ...(s2.length ? s2.map((p) => p.runs) : [0])
  );
  const yMax = Math.ceil(maxRuns / 10) * 10 + 10;
  const maxX = Math.max(
    oversLimit,
    s1.length ? s1[s1.length - 1].overProgress : 0,
    s2.length ? s2[s2.length - 1].overProgress : 0
  );

  const team1Name = inn1 ? teamMap.get(inn1.batting_team_id)?.name ?? "1st Innings" : "1st Innings";
  const team2Name = inn2 ? teamMap.get(inn2.batting_team_id)?.name ?? "2nd Innings" : "2nd Innings";

  const W = 1040;
  const H = 380;
  const padL = 56;
  const padR = 64;
  const padT = 32;
  const padB = 48;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const toX = (overVal: number) => padL + (overVal / Math.max(1, maxX)) * chartW;
  const toY = (runsVal: number) => padT + chartH - (runsVal / yMax) * chartH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * yMax));
  const xOvers = Array.from({ length: Math.ceil(maxX) + 1 }, (_, i) => i);

  // Compare chase pace at current 2nd innings legal balls
  let paceText = "Tracking ball-by-ball run progression";
  if (inn1 && inn2) {
    const chaseProgress = inn2.legal_balls / 6;
    const comparablePoint = [...s1]
      .reverse()
      .find((p) => p.overProgress <= chaseProgress + 1e-6);
    if (comparablePoint) {
      const diff = inn2.total_runs - comparablePoint.runs;
      paceText =
        diff > 0
          ? `${team2Name} ahead by +${diff} runs vs ${team1Name} at ${formatOvers(inn2.legal_balls)} ov`
          : diff < 0
            ? `${team2Name} behind by ${Math.abs(diff)} runs vs ${team1Name} at ${formatOvers(inn2.legal_balls)} ov`
            : `Scores level at ${formatOvers(inn2.legal_balls)} ov (${inn2.total_runs} runs)`;
    }
  }

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1220px] max-h-full rounded-3xl border border-sky-400/55 p-6 shadow-2xl space-y-4 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <TrendingUp size={26} className="text-sky-300" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-sky-300">
                {match ? `MATCH #${match.match_number} • ${match.stage}` : "CRICKET ANALYTICS"} • WORM GRAPH
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                CUMULATIVE RUN PROGRESSION
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono">
            {inn1 && (
              <span className="inline-flex items-center gap-2 text-gold font-bold">
                <span className="w-4 h-1 rounded bg-[#f5b400]" />
                {team1Name} ({inn1.total_runs}/{inn1.wickets})
              </span>
            )}
            {inn2 && (
              <span className="inline-flex items-center gap-2 text-sky-300 font-bold">
                <span className="w-4 h-1 rounded bg-[#38bdf8]" />
                {team2Name} ({inn2.total_runs}/{inn2.wickets})
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-red-400 font-bold">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Wicket
            </span>
          </div>
        </div>

        <div
          className="rounded-2xl border border-border/75 p-4"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          {!inn1 ? (
            <div className="py-16 text-center text-slate-300 text-lg">
              Worm Graph updates automatically as deliveries are bowled.
            </div>
          ) : (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
              {/* Horizontal grid */}
              {yTicks.map((val, idx) => {
                const y = toY(val);
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="rgba(148,163,184,0.2)"
                      strokeDasharray={val === 0 ? undefined : "4 4"}
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill="#94a3b8"
                      fontSize="12"
                      fontFamily="monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Vertical over lines */}
              {xOvers.map((ov) => {
                const x = toX(ov);
                return (
                  <g key={ov}>
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={padT + chartH}
                      stroke="rgba(148,163,184,0.14)"
                      strokeWidth="1"
                    />
                    <text
                      x={x}
                      y={H - 18}
                      textAnchor="middle"
                      fill="#cbd5e1"
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {ov} ov
                    </text>
                  </g>
                );
              })}

              {/* Innings 1 Line */}
              {s1.length > 0 && (
                <g>
                  <polyline
                    fill="none"
                    stroke="#f5b400"
                    strokeWidth="4"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={s1.map((p) => `${toX(p.overProgress)},${toY(p.runs)}`).join(" ")}
                  />
                  {s1
                    .filter((p) => p.isWicket)
                    .map((p, wi) => (
                      <circle
                        key={`w1-${wi}`}
                        cx={toX(p.overProgress)}
                        cy={toY(p.runs)}
                        r="6"
                        fill="#ef4444"
                        stroke="#0b1222"
                        strokeWidth="2"
                      />
                    ))}
                  {(() => {
                    const last = s1[s1.length - 1];
                    return (
                      <g>
                        <circle cx={toX(last.overProgress)} cy={toY(last.runs)} r="5" fill="#f5b400" />
                        <text
                          x={toX(last.overProgress) + 8}
                          y={toY(last.runs) + 4}
                          fill="#fde047"
                          fontSize="13"
                          fontWeight="800"
                          fontFamily="monospace"
                        >
                          {inn1.total_runs}/{inn1.wickets}
                        </text>
                      </g>
                    );
                  })()}
                </g>
              )}

              {/* Innings 2 Line */}
              {inn2 && s2.length > 0 && (
                <g>
                  <polyline
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="4"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={s2.map((p) => `${toX(p.overProgress)},${toY(p.runs)}`).join(" ")}
                  />
                  {s2
                    .filter((p) => p.isWicket)
                    .map((p, wi) => (
                      <circle
                        key={`w2-${wi}`}
                        cx={toX(p.overProgress)}
                        cy={toY(p.runs)}
                        r="6"
                        fill="#ef4444"
                        stroke="#0b1222"
                        strokeWidth="2"
                      />
                    ))}
                  {(() => {
                    const last = s2[s2.length - 1];
                    return (
                      <g>
                        <circle cx={toX(last.overProgress)} cy={toY(last.runs)} r="5" fill="#38bdf8" />
                        <text
                          x={toX(last.overProgress) + 8}
                          y={toY(last.runs) + 4}
                          fill="#7dd3fc"
                          fontSize="13"
                          fontWeight="800"
                          fontFamily="monospace"
                        >
                          {inn2.total_runs}/{inn2.wickets}
                        </text>
                      </g>
                    );
                  })()}
                </g>
              )}
            </svg>
          )}
        </div>

        <div className="flex items-center justify-between text-xs font-mono px-1">
          <span className="text-slate-300">{paceText}</span>
          {inn2?.target_runs && (
            <span className="text-gold font-bold">TARGET: {inn2.target_runs}</span>
          )}
        </div>
      </div>
    </div>
  );
}
