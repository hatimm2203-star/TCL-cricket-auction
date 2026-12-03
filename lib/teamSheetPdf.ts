import type { jsPDF as JsPdfType } from "jspdf";
import type { SavedTeamSheet, SavedTeamSheetPlayer } from "@/lib/savedTeams";

type Rgb = [number, number, number];

function parseHexColor(hex?: string | null, fallback: Rgb = [240, 180, 41]): Rgb {
  if (!hex) return fallback;
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function formatMoney(amount?: number | null): string {
  const num = Number(amount ?? 0);
  return `Rs. ${num.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function roundLabel(round?: number | null): string {
  switch (Number(round)) {
    case 1:
      return "R1 • Batters P1";
    case 2:
      return "R2 • Bowlers";
    case 3:
      return "R3 • Batters P2";
    case 4:
      return "R4 • All-rounders";
    default:
      return round ? `Round ${round}` : "—";
  }
}

function statsLabel(stats?: Record<string, string | number | null> | null): string {
  if (!stats || typeof stats !== "object") return "—";
  const parts: string[] = [];
  if (stats.matches !== undefined && stats.matches !== null && stats.matches !== "") {
    parts.push(`${stats.matches}M`);
  }
  if (stats.runs !== undefined && stats.runs !== null && stats.runs !== "") {
    parts.push(`${stats.runs}R`);
  }
  if (stats.wickets !== undefined && stats.wickets !== null && stats.wickets !== "") {
    parts.push(`${stats.wickets}W`);
  }
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function safeSlug(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "Team";
}

async function fetchProxiedSquareJpeg(
  rawUrl: string | null | undefined,
  sizePx: number,
  contain: boolean
): Promise<string | null> {
  if (!rawUrl || typeof window === "undefined") return null;

  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const targetSrc = trimmed.startsWith("data:")
    ? trimmed
    : `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(targetSrc, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = objectUrl;
      });

      const canvas = document.createElement("canvas");
      canvas.width = sizePx;
      canvas.height = sizePx;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, sizePx, sizePx);

      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return null;

      if (contain) {
        const pad = Math.round(sizePx * 0.06);
        const maxSide = sizePx - pad * 2;
        const scale = Math.min(maxSide / iw, maxSide / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(img, (sizePx - dw) / 2, (sizePx - dh) / 2, dw, dh);
      } else {
        const scale = Math.max(sizePx / iw, sizePx / ih);
        const sw = sizePx / scale;
        const sh = sizePx / scale;
        const sx = (iw - sw) / 2;
        // Favor upper-center crop so player faces stay framed cleanly.
        const sy = Math.max(0, (ih - sh) * 0.25);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sizePx, sizePx);
      }

      return canvas.toDataURL("image/jpeg", 0.88);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

async function preloadSheetImages(
  teams: SavedTeamSheet[]
): Promise<Map<string, string | null>> {
  const cache = new Map<string, string | null>();
  const tasks: Array<Promise<void>> = [];

  for (const team of teams) {
    if (team.logo_url) {
      const key = `logo:${team.logo_url}`;
      if (!cache.has(key)) {
        cache.set(key, null);
        tasks.push(
          fetchProxiedSquareJpeg(team.logo_url, 220, true).then((dataUri) => {
            cache.set(key, dataUri);
          })
        );
      }
    }

    for (const player of team.players) {
      if (player.photo_url) {
        const key = `photo:${player.photo_url}`;
        if (!cache.has(key)) {
          cache.set(key, null);
          tasks.push(
            fetchProxiedSquareJpeg(player.photo_url, 140, false).then((dataUri) => {
              cache.set(key, dataUri);
            })
          );
        }
      }
    }
  }

  await Promise.all(tasks);
  return cache;
}

function getRoleColors(role: SavedTeamSheetPlayer["role"]): {
  bg: Rgb;
  text: Rgb;
  border: Rgb;
} {
  const r = String(role || "").toLowerCase();
  if (r.includes("all")) {
    return { bg: [254, 243, 199], text: [146, 64, 14], border: [253, 230, 138] };
  }
  if (r.includes("bowl")) {
    return { bg: [220, 252, 231], text: [22, 101, 52], border: [187, 247, 208] };
  }
  if (r.includes("wicket")) {
    return { bg: [243, 232, 255], text: [107, 33, 168], border: [233, 213, 255] };
  }
  return { bg: [219, 234, 254], text: [30, 64, 175], border: [191, 219, 254] };
}

function fitText(doc: JsPdfType, text: string, maxWidth: number): string {
  const str = String(text ?? "");
  if (doc.getTextWidth(str) <= maxWidth) return str;
  let clipped = str;
  while (clipped.length > 1 && doc.getTextWidth(`${clipped}...`) > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}...`;
}

function drawTeamHeader(
  doc: JsPdfType,
  team: SavedTeamSheet,
  teamIndex: number,
  totalTeams: number,
  logoDataUri: string | null,
  statusBadgeText: string
) {
  const pageW = 210;
  const margin = 10;
  const cardW = pageW - margin * 2;
  const accent = parseHexColor(team.primary_color);

  // Outer subtle border frame
  doc.setDrawColor(216, 222, 233);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, margin, cardW, 277, 2.5, 2.5);

  // Team accent top bar
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.rect(margin, margin, cardW, 2.5, "F");

  // Dark header block
  const headerY = margin + 2.5;
  const headerH = 29;
  doc.setFillColor(13, 20, 32);
  doc.rect(margin, headerY, cardW, headerH, "F");

  // Logo frame
  const logoBox = 21;
  const logoX = margin + 5;
  const logoY = headerY + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(accent[0], accent[1], accent[2]);
  doc.setLineWidth(0.7);
  doc.roundedRect(logoX, logoY, logoBox, logoBox, 2, 2, "FD");

  if (logoDataUri) {
    doc.addImage(logoDataUri, "JPEG", logoX + 1, logoY + 1, logoBox - 2, logoBox - 2);
  } else {
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.roundedRect(logoX + 1.5, logoY + 1.5, logoBox - 3, logoBox - 3, 1.5, 1.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(13, 20, 32);
    doc.text(getInitials(team.name), logoX + logoBox / 2, logoY + logoBox / 2 + 1.5, {
      align: "center",
    });
  }

  // Title text
  const textX = logoX + logoBox + 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(240, 180, 41);
  doc.text("TCL ALIRAJPUR  •  OFFICIAL AUCTION SQUAD SHEET", textX, headerY + 8.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17.5);
  doc.setTextColor(255, 255, 255);
  doc.text(fitText(doc, team.name.toUpperCase(), 98), textX, headerY + 16.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const subParts = ["Season 2026", "Final Player Roster & Purse Statement"];
  if (team.captain_name) subParts.push(`Captain: ${team.captain_name}`);
  doc.text(fitText(doc, subParts.join("  •  "), 115), textX, headerY + 23);

  // Right status pill
  const badgeW = 34;
  const badgeX = margin + cardW - badgeW - 5;
  const badgeY = headerY + 6.5;
  doc.setFillColor(16, 65, 55);
  doc.setDrawColor(52, 211, 153);
  doc.setLineWidth(0.35);
  doc.roundedRect(badgeX, badgeY, badgeW, 6.2, 3, 3, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(110, 231, 183);
  doc.text(statusBadgeText, badgeX + badgeW / 2, badgeY + 4.1, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `TEAM ${String(teamIndex + 1).padStart(2, "0")} / ${String(totalTeams).padStart(2, "0")}`,
    margin + cardW - 5,
    badgeY + 13,
    { align: "right" }
  );
}

function drawFooter(doc: JsPdfType, dateLabel: string) {
  const margin = 10;
  const cardW = 210 - margin * 2;

  // Sign-off lines
  const signY = 272.5;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(margin + 6, signY, margin + 88, signY);
  doc.line(margin + cardW - 88, signY, margin + cardW - 6, signY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Captain / Team Owner Signature", margin + 6, signY + 4);
  doc.text("TCL Auctioneer / Admin Verification", margin + cardW - 88, signY + 4);

  // Bottom bar
  const barY = 279.5;
  doc.setFillColor(248, 250, 252);
  doc.rect(margin + 0.3, barY, cardW - 0.6, 7.2, "F");
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, barY, margin + cardW, barY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text("TCL ALIRAJPUR CRICKET AUCTION", margin + 5, barY + 4.8);
  doc.text(`Exported ${dateLabel}`, margin + cardW - 5, barY + 4.8, { align: "right" });
}

function drawSingleTeamIntoDoc(
  doc: JsPdfType,
  team: SavedTeamSheet,
  teamIndex: number,
  totalTeams: number,
  imageCache: Map<string, string | null>,
  savedAtLabel: string,
  isFirstDocPage: boolean
) {
  if (!isFirstDocPage) {
    doc.addPage("a4", "portrait");
  }

  const margin = 10;
  const cardW = 210 - margin * 2;
  const logoDataUri = team.logo_url ? imageCache.get(`logo:${team.logo_url}`) ?? null : null;

  drawTeamHeader(doc, team, teamIndex, totalTeams, logoDataUri, "SQUAD SHEET");

  // KPI summary row
  const kpiY = margin + 31.5;
  const kpiH = 19;
  doc.setFillColor(248, 250, 252);
  doc.rect(margin + 0.3, kpiY, cardW - 0.6, kpiH, "F");
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, kpiY + kpiH, margin + cardW, kpiY + kpiH);

  const batCount = team.players.filter((p) => String(p.role).toLowerCase() === "batsman").length;
  const bowlCount = team.players.filter((p) => String(p.role).toLowerCase() === "bowler").length;
  const arCount = team.players.filter((p) => String(p.role).toLowerCase().includes("all")).length;
  const wkCount = team.players.filter((p) => String(p.role).toLowerCase().includes("wicket")).length;

  const roleSummary = wkCount > 0
    ? `${batCount} BAT · ${bowlCount} BOWL · ${arCount} AR · ${wkCount} WK`
    : `${batCount} BAT · ${bowlCount} BOWL · ${arCount} AR`;

  const cards = [
    { label: "SQUAD SIZE", value: `${team.players.length} Players`, w: 36 },
    { label: "TOTAL SPENT", value: formatMoney(team.spent), w: 41 },
    { label: "PURSE REMAINING", value: formatMoney(team.budget_remaining), w: 41 },
    { label: "ROLE BALANCE", value: roleSummary, w: cardW - 10 - 36 - 41 - 41 - 9 },
  ];

  let cx = margin + 5;
  for (const c of cards) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, kpiY + 2.8, c.w, 13.4, 1.8, 1.8, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, cx + 3, kpiY + 7);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(c.label === "ROLE BALANCE" ? 8.5 : 10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(fitText(doc, c.value, c.w - 6), cx + 3, kpiY + 13);
    cx += c.w + 3;
  }

  // Section Header
  const topSigning = team.players[0];
  let curY = kpiY + kpiH + 6.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text("FINAL TEAM PLAYER ROSTER", margin + 5, curY);

  if (topSigning) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      fitText(doc, `Top Signing: ${topSigning.name} (${formatMoney(topSigning.sold_price)})`, 85),
      margin + cardW - 5,
      curY,
      { align: "right" }
    );
  }

  // Roster Table Header
  curY += 3;
  const tableX = margin + 5;
  const tableW = cardW - 10;

  const drawTableHeader = (yPos: number) => {
    doc.setFillColor(30, 41, 59);
    doc.rect(tableX, yPos, tableW, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(248, 250, 252);
    doc.text("#", tableX + 4, yPos + 5.2, { align: "center" });
    doc.text("PHOTO", tableX + 15.5, yPos + 5.2, { align: "center" });
    doc.text("PLAYER NAME", tableX + 25, yPos + 5.2);
    doc.text("ROLE", tableX + 79, yPos + 5.2);
    doc.text("ROUND", tableX + 106, yPos + 5.2);
    doc.text("STATS", tableX + 135, yPos + 5.2);
    doc.text("SOLD PRICE", tableX + tableW - 3, yPos + 5.2, { align: "right" });
    return yPos + 8;
  };

  curY = drawTableHeader(curY);

  const bottomLimit = 250; // leave clean breathing space for total row + signature + footer
  const rowH = team.players.length > 0 && team.players.length <= 10
    ? Math.min(18.5, Math.max(14, Math.floor((bottomLimit - curY - 12) / Math.max(8, team.players.length))))
    : 15;

  if (team.players.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.rect(tableX, curY, tableW, 20, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text("No players assigned to this team yet.", tableX + tableW / 2, curY + 12, {
      align: "center",
    });
    curY += 20;
  } else {
    team.players.forEach((player, idx) => {
      if (curY + rowH > bottomLimit) {
        drawFooter(doc, savedAtLabel);
        doc.addPage("a4", "portrait");
        drawTeamHeader(doc, team, teamIndex, totalTeams, logoDataUri, "CONTINUED");
        curY = drawTableHeader(margin + 35);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(tableX, curY, tableW, rowH, "F");
      }

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(tableX, curY + rowH, tableX + tableW, curY + rowH);

      const midY = curY + rowH / 2;

      // Serial #
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(String(idx + 1), tableX + 4, midY + 1, { align: "center" });

      // Player photo or monogram
      const photoSize = Math.min(12.2, rowH - 2.8);
      const photoX = tableX + 9.5;
      const photoY = curY + (rowH - photoSize) / 2;
      const photoData = player.photo_url ? imageCache.get(`photo:${player.photo_url}`) ?? null : null;

      if (photoData) {
        doc.addImage(photoData, "JPEG", photoX, photoY, photoSize, photoSize);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.25);
        doc.rect(photoX, photoY, photoSize, photoSize);
      } else {
        doc.setFillColor(226, 232, 240);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(photoX, photoY, photoSize, photoSize, 1.5, 1.5, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        doc.text(
          getInitials(player.name),
          photoX + photoSize / 2,
          photoY + photoSize / 2 + 1.2,
          { align: "center" }
        );
      }

      // Player Name & category
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.2);
      doc.setTextColor(15, 23, 42);
      doc.text(fitText(doc, player.name, 51), tableX + 25, midY - 0.5);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(fitText(doc, player.category || "Category 1", 51), tableX + 25, midY + 3.6);

      // Role Pill
      const rc = getRoleColors(player.role);
      const roleW = 22.5;
      const roleH = 5.4;
      const roleX = tableX + 79;
      const roleY = midY - roleH / 2;
      doc.setFillColor(rc.bg[0], rc.bg[1], rc.bg[2]);
      doc.setDrawColor(rc.border[0], rc.border[1], rc.border[2]);
      doc.setLineWidth(0.25);
      doc.roundedRect(roleX, roleY, roleW, roleH, 2.5, 2.5, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(rc.text[0], rc.text[1], rc.text[2]);
      doc.text(fitText(doc, player.role, roleW - 2), roleX + roleW / 2, roleY + 3.7, {
        align: "center",
      });

      // Auction Round
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(51, 65, 85);
      doc.text(fitText(doc, roundLabel(player.auction_round), 27), tableX + 106, midY + 1);

      // Stats
      doc.setFont("courier", "normal");
      doc.setFontSize(7.4);
      doc.setTextColor(71, 85, 105);
      doc.text(fitText(doc, statsLabel(player.stats), 24), tableX + 135, midY + 1);

      // Sold + Base Price
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(formatMoney(player.sold_price), tableX + tableW - 3, midY - 0.3, {
        align: "right",
      });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(`Base ${formatMoney(player.base_price)}`, tableX + tableW - 3, midY + 3.6, {
        align: "right",
      });

      curY += rowH;
    });
  }

  // Total row
  doc.setFillColor(241, 245, 249);
  doc.rect(tableX, curY, tableW, 9.5, "F");
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(tableX, curY, tableX + tableW, curY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `TOTAL SQUAD INVESTMENT (${team.players.length} PLAYERS)`,
    tableX + 4,
    curY + 6
  );
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(formatMoney(team.spent), tableX + tableW - 3, curY + 6.1, { align: "right" });

  drawFooter(doc, savedAtLabel);
}

export async function downloadTeamAuctionSheetPdf(
  teamSheet: SavedTeamSheet,
  options?: { totalTeams?: number; teamIndex?: number; savedAt?: string | null }
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const imageCache = await preloadSheetImages([teamSheet]);
  const savedAtLabel = options?.savedAt
    ? new Date(options.savedAt).toLocaleString("en-IN")
    : new Date().toLocaleString("en-IN");

  drawSingleTeamIntoDoc(
    doc,
    teamSheet,
    options?.teamIndex ?? 0,
    options?.totalTeams ?? 1,
    imageCache,
    savedAtLabel,
    true
  );

  doc.save(`${safeSlug(teamSheet.name)}_Auction_Sheet.pdf`);
}

export async function downloadAllTeamAuctionSheetsPdf(
  teamSheets: SavedTeamSheet[],
  options?: { savedAt?: string | null }
): Promise<void> {
  if (teamSheets.length === 0) return;
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const imageCache = await preloadSheetImages(teamSheets);
  const savedAtLabel = options?.savedAt
    ? new Date(options.savedAt).toLocaleString("en-IN")
    : new Date().toLocaleString("en-IN");

  teamSheets.forEach((team, idx) => {
    drawSingleTeamIntoDoc(
      doc,
      team,
      idx,
      teamSheets.length,
      imageCache,
      savedAtLabel,
      idx === 0
    );
  });

  doc.save("TCL_Alirajpur_All_Team_Auction_Sheets.pdf");
}
