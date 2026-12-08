import type { Player } from "@/types";

export const PLAYER_STAT_KEYS = [
  "matches",
  "runs",
  "batting_average",
  "strike_rate",
  "highest_score",
  "fifties",
  "hundreds",
  "wickets",
  "bowling_average",
  "economy",
  "best_bowling",
  "catches",
  "run_outs",
] as const;

export type PlayerStatKey = (typeof PLAYER_STAT_KEYS)[number];

export interface ParsedCricHeroesPlayer {
  name: string;
  role?: Player["role"];
  photo_url?: string | null;
  batting_style?: string | null;
  bowling_style?: string | null;
  stats: Partial<Record<PlayerStatKey, string>>;
  sourceUrl?: string;
}

function cleanVal(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim();
  if (!s || s === "-" || s === "—" || s === "N/A" || s === "null" || s === "undefined") {
    return undefined;
  }
  return s;
}

function normalizeNumText(v: unknown, stripStar = true): string | undefined {
  const s = cleanVal(v);
  if (!s) return undefined;
  const cleaned = stripStar ? s.replace(/\*+$/g, "").trim() : s;
  return cleaned || undefined;
}

function inferRole(stats: Partial<Record<PlayerStatKey, string>>): Player["role"] | undefined {
  const runs = Number(stats.runs || 0);
  const wkts = Number(stats.wickets || 0);
  if (runs > 0 && wkts > 0) {
    if (runs >= 50 && wkts >= 5) return "All-rounder";
    return wkts >= runs / 12 ? "Bowler" : "Batsman";
  }
  if (wkts > 0) return "Bowler";
  if (runs > 0) return "Batsman";
  return undefined;
}

function mapObjectKeysToStats(obj: Record<string, unknown>, sectionHint?: "batting" | "bowling" | "fielding"): Partial<Record<PlayerStatKey, string>> {
  const out: Partial<Record<PlayerStatKey, string>> = {};
  for (const [rawK, rawV] of Object.entries(obj)) {
    if (typeof rawV === "object" && rawV !== null) continue;
    const k = rawK.toLowerCase().replace(/[^a-z0-9]/g, "");
    const val = cleanVal(rawV);
    if (!val) continue;

    if (k === "matches" || k === "mat" || k === "totalmatch" || k === "totalmatches" || k === "played") {
      out.matches = out.matches ?? normalizeNumText(val);
    } else if (k === "runs" || k === "totalruns" || k === "totalrun" || k === "runscored") {
      if (sectionHint !== "bowling") out.runs = out.runs ?? normalizeNumText(val);
    } else if (k === "highestscore" || k === "highestrun" || k === "highestruns" || k === "hs" || k === "highscore" || k === "bestscore") {
      out.highest_score = out.highest_score ?? normalizeNumText(val);
    } else if (k === "battingaverage" || k === "batavg" || (k === "avg" || k === "average") && sectionHint === "batting") {
      out.batting_average = out.batting_average ?? normalizeNumText(val);
    } else if (k === "bowlingaverage" || k === "bowlavg" || ((k === "avg" || k === "average") && sectionHint === "bowling")) {
      out.bowling_average = out.bowling_average ?? normalizeNumText(val);
    } else if (k === "avg" || k === "average") {
      out.batting_average = out.batting_average ?? normalizeNumText(val);
    } else if (k === "strikerate" || k === "sr" || k === "batsr" || k === "battingstrikerate") {
      out.strike_rate = out.strike_rate ?? normalizeNumText(val);
    } else if (k === "50s" || k === "fifties" || k === "fifty" || k === "total50") {
      out.fifties = out.fifties ?? normalizeNumText(val);
    } else if (k === "100s" || k === "hundreds" || k === "hundred" || k === "total100" || k === "centuries") {
      out.hundreds = out.hundreds ?? normalizeNumText(val);
    } else if (k === "wickets" || k === "wkts" || k === "totalwickets" || k === "totalwicket") {
      out.wickets = out.wickets ?? normalizeNumText(val);
    } else if (k === "economy" || k === "econ" || k === "ec" || k === "economyrate") {
      out.economy = out.economy ?? normalizeNumText(val);
    } else if (k === "bestbowling" || k === "bb" || k === "bestfigures" || k === "best" || k === "bbm" || k === "bbi") {
      if (/^\d+\s*\/\s*\d+$/.test(val)) {
        out.best_bowling = val.replace(/\s+/g, "");
      }
    } else if (k === "catches" || k === "catch" || k === "ct" || k === "totalcatches") {
      out.catches = out.catches ?? normalizeNumText(val);
    } else if (k === "runouts" || k === "runout" || k === "ro" || k === "totalrunouts") {
      out.run_outs = out.run_outs ?? normalizeNumText(val);
    }
  }
  return out;
}

function mergeStats(
  base: Partial<Record<PlayerStatKey, string>>,
  addition: Partial<Record<PlayerStatKey, string>>
): Partial<Record<PlayerStatKey, string>> {
  const merged = { ...base };
  for (const key of PLAYER_STAT_KEYS) {
    if (!merged[key] && addition[key]) {
      merged[key] = addition[key];
    }
  }
  return merged;
}

export function extractFromCricHeroesNextData(
  nextData: unknown,
  fallbackName = "CricHeroes Player"
): ParsedCricHeroesPlayer | null {
  if (!nextData || typeof nextData !== "object") return null;

  let name = fallbackName;
  let photoUrl: string | null = null;
  let battingStyle: string | null = null;
  let bowlingStyle: string | null = null;
  let role: Player["role"] | undefined;
  let stats: Partial<Record<PlayerStatKey, string>> = {};

  const visited = new Set<unknown>();
  const walk = (node: unknown, pathKey = "", depth = 0) => {
    if (!node || typeof node !== "object" || depth > 8 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < Math.min(node.length, 30); i++) {
        walk(node[i], pathKey, depth + 1);
      }
      return;
    }

    const obj = node as Record<string, unknown>;
    const lowerPath = pathKey.toLowerCase();
    const sectionHint = lowerPath.includes("bowl")
      ? "bowling"
      : lowerPath.includes("field")
        ? "fielding"
        : lowerPath.includes("bat")
          ? "batting"
          : undefined;

    if (typeof obj.player_name === "string" && obj.player_name.trim()) {
      name = obj.player_name.trim();
    } else if (typeof obj.name === "string" && obj.name.trim() && (lowerPath.includes("player") || lowerPath.includes("profile") || depth <= 3)) {
      name = obj.name.trim();
    }

    const img = obj.profile_photo ?? obj.photo_url ?? obj.avatar ?? obj.image ?? obj.profile_pic;
    if (typeof img === "string" && /^https?:\/\//i.test(img) && !photoUrl) {
      photoUrl = img.trim();
    }

    const batH = obj.batting_hand ?? obj.batting_style ?? obj.bat_style;
    if (typeof batH === "string" && batH.trim() && !battingStyle) {
      battingStyle = batH.trim();
    }

    const bowlS = obj.bowling_style ?? obj.bowl_style ?? obj.bowling_arm;
    if (typeof bowlS === "string" && bowlS.trim() && !bowlingStyle) {
      bowlingStyle = bowlS.trim();
    }

    if (typeof obj.player_role === "string" && !role) {
      const rLower = obj.player_role.toLowerCase();
      if (rLower.includes("all")) role = "All-rounder";
      else if (rLower.includes("keep") || rLower.includes("wk")) role = "Wicket-keeper";
      else if (rLower.includes("bowl")) role = "Bowler";
      else if (rLower.includes("bat")) role = "Batsman";
    }

    // Handle CricHeroes { title: "Runs", value: "343" } / { label, count } stat card arrays
    const labelRaw = obj.title ?? obj.label ?? obj.stat_name ?? obj.key;
    const valRaw = obj.value ?? obj.count ?? obj.stat_value;
    if (typeof labelRaw === "string" && (typeof valRaw === "string" || typeof valRaw === "number")) {
      stats = mergeStats(stats, mapObjectKeysToStats({ [labelRaw]: valRaw }, sectionHint));
    }

    stats = mergeStats(stats, mapObjectKeysToStats(obj, sectionHint));

    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === "object") {
        walk(v, `${pathKey}.${k}`, depth + 1);
      }
    }
  };

  walk(nextData);

  if (Object.keys(stats).length === 0) return null;

  return {
    name,
    role: role ?? inferRole(stats),
    photo_url: photoUrl,
    batting_style: battingStyle,
    bowling_style: bowlingStyle,
    stats,
  };
}

export function extractFromCricHeroesHtml(
  html: string,
  sourceUrl?: string
): ParsedCricHeroesPlayer | null {
  const ogTitle =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<title>([^<]+)<\/title>/i)?.[1];
  const fallbackName = ogTitle
    ? ogTitle.replace(/\s*[-|].*$/, "").replace(/profile|cricheroes|stats/gi, "").trim() || "CricHeroes Player"
    : "CricHeroes Player";

  const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];

  const nextMatch = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (nextMatch?.[1]) {
    try {
      const parsedJson = JSON.parse(nextMatch[1]);
      const extracted = extractFromCricHeroesNextData(parsedJson, fallbackName);
      if (extracted) {
        return {
          ...extracted,
          photo_url: extracted.photo_url ?? ogImage ?? null,
          sourceUrl,
        };
      }
    } catch {
      // Fall through to visible text parsing
    }
  }

  // Fallback: strip HTML tags and try text extraction
  const textOnly = html
    .replace(/<script[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style[\s\S]*?<\/style>/gi, "\n")
    .replace(/<[^>]+>/g, "\n")
    .replace(/\n{2,}/g, "\n");

  const parsedText = parseCricHeroesProfileText(textOnly, fallbackName);
  if (parsedText) {
    return {
      ...parsedText,
      photo_url: parsedText.photo_url ?? ogImage ?? null,
      sourceUrl,
    };
  }
  return null;
}

export function parseCricHeroesProfileText(
  rawText: string,
  fallbackName = ""
): ParsedCricHeroesPlayer | null {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return null;

  let section: "batting" | "bowling" | "fielding" | undefined;
  let name = fallbackName;
  let battingStyle: string | null = null;
  let bowlingStyle: string | null = null;
  const stats: Partial<Record<PlayerStatKey, string>> = {};

  const LABEL_PATTERNS: { key: PlayerStatKey | "ignore"; re: RegExp }[] = [
    { key: "matches", re: /^(matches|mat|played)$/i },
    { key: "runs", re: /^(runs|total\s*runs)$/i },
    { key: "highest_score", re: /^(highest\s*(score|runs?)|high\s*score|hs)$/i },
    { key: "batting_average", re: /^(bat(ting)?\s*avg|bat(ting)?\s*average)$/i },
    { key: "bowling_average", re: /^(bowl(ing)?\s*avg|bowl(ing)?\s*average)$/i },
    { key: "strike_rate", re: /^(strike\s*rate|sr|bat\s*sr)$/i },
    { key: "fifties", re: /^(50s|fifties|half\s*centur(y|ies))$/i },
    { key: "hundreds", re: /^(100s|hundreds|centuries)$/i },
    { key: "wickets", re: /^(wickets|wkts)$/i },
    { key: "economy", re: /^(economy(\s*rate)?|econ|ec)$/i },
    { key: "best_bowling", re: /^(best\s*bowling|best\s*fig(ures)?|bbi|bb)$/i },
    { key: "catches", re: /^(catches|catch)$/i },
    { key: "run_outs", re: /^(run\s*outs?)$/i },
  ];

  // Try guessing player name from top header lines if not given
  if (!name) {
    const candidate = lines.find(
      (l) =>
        l.length >= 3 &&
        l.length <= 48 &&
        !/^(batting|bowling|fielding|career|stats|cricheroes|overview|matches|runs|wickets|\d+)$/i.test(l) &&
        !/https?:\/\//i.test(l) &&
        !/^\d/.test(l)
    );
    if (candidate) name = candidate;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();

    if (/^batting(\s+career|\s+stats)?$/i.test(lower)) {
      section = "batting";
      continue;
    }
    if (/^bowling(\s+career|\s+stats)?$/i.test(lower)) {
      section = "bowling";
      continue;
    }
    if (/^fielding(\s+career|\s+stats)?$/i.test(lower)) {
      section = "fielding";
      continue;
    }

    if (/right[- ]?hand\s*bat|left[- ]?hand\s*bat/i.test(line) && !battingStyle) {
      battingStyle = line;
    }
    if (/right[- ]?arm|left[- ]?arm|orthodox|chinaman|legbreak|offbreak/i.test(line) && !bowlingStyle) {
      bowlingStyle = line;
    }

    // Inline key: value or key  value
    const kvMatch = line.match(/^([A-Za-z0-9\s/_-]+?)\s*[:=\t-]\s*([0-9.*\/]+)$/) ??
      line.match(/^(Matches|Mat|Runs|Highest\s*Score|Highest\s*Runs|HS|Batting\s*Avg|Bowling\s*Avg|Avg|Average|Strike\s*Rate|SR|50s|Fifties|100s|Hundreds|Wickets|Wkts|Economy|Econ|Best\s*Bowling|Best|Catches|Run\s*Outs?)\s+([0-9.*\/]+)$/i);

    if (kvMatch) {
      const kText = kvMatch[1].trim();
      const vText = kvMatch[2].trim();
      if (/^(avg|average)$/i.test(kText)) {
        const target = section === "bowling" ? "bowling_average" : "batting_average";
        if (!stats[target]) stats[target] = normalizeNumText(vText);
        continue;
      }
      const matched = LABEL_PATTERNS.find((p) => p.re.test(kText));
      if (matched && matched.key !== "ignore" && !stats[matched.key]) {
        stats[matched.key] =
          matched.key === "best_bowling" ? cleanVal(vText) : normalizeNumText(vText);
      }
      continue;
    }

    // Multi-line label followed by value on next line ("Matches\n18")
    const nextLine = lines[i + 1];
    if (nextLine && /^[0-9.*\/]+$/.test(nextLine)) {
      if (/^(avg|average)$/i.test(line)) {
        const target = section === "bowling" ? "bowling_average" : "batting_average";
        if (!stats[target]) stats[target] = normalizeNumText(nextLine);
        i++;
        continue;
      }
      const matched = LABEL_PATTERNS.find((p) => p.re.test(line));
      if (matched && matched.key !== "ignore" && !stats[matched.key]) {
        stats[matched.key] =
          matched.key === "best_bowling" ? cleanVal(nextLine) : normalizeNumText(nextLine);
        i++;
      }
    }
  }

  if (Object.keys(stats).length === 0) return null;

  return {
    name: name || "Player",
    role: inferRole(stats),
    batting_style: battingStyle,
    bowling_style: bowlingStyle,
    stats,
  };
}

function splitDelimitedRow(line: string, delimiter: string): string[] {
  if (delimiter === "\t") return line.split("\t").map((c) => c.trim());
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function parseCricHeroesInput(
  rawInput: string,
  preferredName?: string
): ParsedCricHeroesPlayer[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  // 1. Try JSON (single player object or array of players or __NEXT_DATA__)
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        const list: ParsedCricHeroesPlayer[] = [];
        for (const item of parsed) {
          if (item && typeof item === "object") {
            const obj = item as Record<string, unknown>;
            const stats = mapObjectKeysToStats(obj);
            const pName = cleanVal(obj.name ?? obj.player_name ?? obj.playerName);
            if (pName && Object.keys(stats).length > 0) {
              list.push({
                name: pName,
                role: inferRole(stats),
                photo_url: cleanVal(obj.photo_url ?? obj.profile_photo) ?? null,
                stats,
              });
            }
          }
        }
        if (list.length > 0) return list;
      } else {
        const extracted = extractFromCricHeroesNextData(parsed, preferredName || "Player");
        if (extracted) return [extracted];
      }
    } catch {
      // Not valid JSON, continue to table/text parsing
    }
  }

  // 2. Try HTML if user pasted page source
  if (/<html|<script|__NEXT_DATA__/i.test(trimmed)) {
    const fromHtml = extractFromCricHeroesHtml(trimmed);
    if (fromHtml) return [fromHtml];
  }

  // 3. Try Delimited Table / CSV / TSV (e.g. CricHeroes leaderboard or spreadsheet)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    const delimiter = lines[0].includes("\t")
      ? "\t"
      : lines[0].includes(",")
        ? ","
        : null;

    if (delimiter) {
      const headers = splitDelimitedRow(lines[0], delimiter);
      const colMap: (PlayerStatKey | "name" | "role" | null)[] = headers.map((h) => {
        const norm = h.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (norm.includes("player") || norm === "name") return "name";
        if (norm === "role") return "role";
        if (norm === "mat" || norm === "matches" || norm === "m") return "matches";
        if (norm === "runs" || norm === "r") return "runs";
        if (norm === "hs" || norm.includes("highest") || norm === "highscore") return "highest_score";
        if (norm === "avg" || norm === "batavg" || norm === "battingaverage") return "batting_average";
        if (norm === "bowlavg" || norm === "bowlingaverage") return "bowling_average";
        if (norm === "sr" || norm === "strikerate") return "strike_rate";
        if (norm === "50s" || norm === "fifties") return "fifties";
        if (norm === "100s" || norm === "hundreds") return "hundreds";
        if (norm === "wkts" || norm === "wickets" || norm === "w") return "wickets";
        if (norm === "econ" || norm === "economy" || norm === "ec") return "economy";
        if (norm === "bb" || norm === "best" || norm === "bestbowling") return "best_bowling";
        if (norm === "catches" || norm === "ct") return "catches";
        if (norm === "runouts" || norm === "ro") return "run_outs";
        return null;
      });

      const hasName = colMap.includes("name");
      const hasStatCol = colMap.some((c) => c !== null && c !== "name" && c !== "role");
      if (hasName && hasStatCol) {
        const results: ParsedCricHeroesPlayer[] = [];
        for (let r = 1; r < lines.length; r++) {
          const cells = splitDelimitedRow(lines[r], delimiter);
          let pName = "";
          let pRole: Player["role"] | undefined;
          const stats: Partial<Record<PlayerStatKey, string>> = {};
          colMap.forEach((mapped, idx) => {
            const val = cleanVal(cells[idx]);
            if (!mapped || !val) return;
            if (mapped === "name") pName = val;
            else if (mapped === "role") {
              const rl = val.toLowerCase();
              if (rl.includes("all")) pRole = "All-rounder";
              else if (rl.includes("keep")) pRole = "Wicket-keeper";
              else if (rl.includes("bowl")) pRole = "Bowler";
              else if (rl.includes("bat")) pRole = "Batsman";
            } else {
              stats[mapped] = mapped === "best_bowling" ? val : normalizeNumText(val);
            }
          });
          if (pName && Object.keys(stats).length > 0) {
            results.push({
              name: pName,
              role: pRole ?? inferRole(stats),
              stats,
            });
          }
        }
        if (results.length > 0) return results;
      }
    }
  }

  // 4. Single Player Copied Profile Text
  const single = parseCricHeroesProfileText(trimmed, preferredName);
  return single ? [single] : [];
}

export function matchExistingPlayerByName(
  targetName: string,
  players: Player[]
): Player | null {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/\(.*?\)/g, " ")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const targetNorm = norm(targetName);
  if (!targetNorm) return null;

  // Exact normalized match
  const exact = players.find((p) => norm(p.name) === targetNorm || p.name.toLowerCase().trim() === targetName.toLowerCase().trim());
  if (exact) return exact;

  // Token containment match
  const tTokens = targetNorm.split(" ").filter((t) => t.length >= 3);
  if (tTokens.length >= 2) {
    const tokenMatch = players.find((p) => {
      const pNorm = norm(p.name);
      return tTokens.every((t) => pNorm.includes(t));
    });
    if (tokenMatch) return tokenMatch;
  }

  return null;
}
