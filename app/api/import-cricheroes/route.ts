import { NextRequest, NextResponse } from "next/server";
import {
  extractFromCricHeroesHtml,
  parseCricHeroesInput,
} from "@/lib/cricheroesParser";

function isAllowedCricHeroesUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "cricheroes.in" ||
      host.endsWith(".cricheroes.in") ||
      host === "cricheroes.com" ||
      host.endsWith(".cricheroes.com")
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      url?: string;
      rawText?: string;
      preferredName?: string;
    };

    const urlInput = body.url?.trim() ?? "";
    const rawText = body.rawText?.trim() ?? "";
    const preferredName = body.preferredName?.trim() || undefined;

    if (!urlInput && !rawText) {
      return NextResponse.json(
        { error: "Provide a CricHeroes profile URL or paste CricHeroes stats text/CSV/JSON." },
        { status: 400 }
      );
    }

    if (rawText) {
      const players = parseCricHeroesInput(rawText, preferredName);
      if (players.length === 0) {
        return NextResponse.json(
          {
            error:
              "Could not find stats in the pasted text. Paste CricHeroes profile stats (Matches, Runs, Wickets, SR, etc.) or a CSV/table with Player Name & stats columns.",
          },
          { status: 422 }
        );
      }
      return NextResponse.json({ players, source: "pasted" });
    }

    const validUrl = isAllowedCricHeroesUrl(urlInput);
    if (!validUrl) {
      return NextResponse.json(
        { error: "Please enter a valid CricHeroes URL (cricheroes.com or cricheroes.in)." },
        { status: 400 }
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);

    try {
      const res = await fetch(validUrl.toString(), {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
        signal: controller.signal,
      });

      const bodyText = await res.text();
      const isChallenge =
        res.status === 403 ||
        res.status === 429 ||
        res.status === 503 ||
        /cf-browser-verification|just a moment|attention required|cloudflare/i.test(
          bodyText.slice(0, 4000)
        );

      if (!res.ok || isChallenge) {
        return NextResponse.json(
          {
            blocked: true,
            error:
              "CricHeroes blocked automated server fetch for this URL (Cloudflare protection). Open the profile in your browser, copy the stats text (Ctrl+A, Ctrl+C), and paste it below.",
          },
          { status: 422 }
        );
      }

      const extracted = extractFromCricHeroesHtml(bodyText, validUrl.toString());
      if (!extracted) {
        return NextResponse.json(
          {
            blocked: true,
            error:
              "No career stats were found inside this CricHeroes HTML response. Please open the profile's Stats tab in your browser, copy the stats text, and paste it below.",
          },
          { status: 422 }
        );
      }

      return NextResponse.json({
        players: [
          preferredName && extracted.name === "CricHeroes Player"
            ? { ...extracted, name: preferredName }
            : extracted,
        ],
        source: "url",
      });
    } catch {
      return NextResponse.json(
        {
          blocked: true,
          error:
            "Could not reach CricHeroes directly from the server. Open the profile in your browser, copy the stats text, and paste it below.",
        },
        { status: 422 }
      );
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Import failed" },
      { status: 500 }
    );
  }
}
