"use client";

import { useEffect, useRef } from "react";
import { PlayerPhoto, TeamLogo } from "@/components/AvatarMedia";
import { formatPrice } from "@/lib/formatPrice";

export interface AuctionOutcome {
  type: "sold" | "unsold";
  playerName: string;
  playerRole?: string;
  playerPhotoUrl?: string | null;
  teamName?: string;
  teamLogoUrl?: string | null;
  teamColor?: string;
  price?: number;
}

interface AuctionOutcomeOverlayProps {
  outcome: AuctionOutcome | null;
  transparentBackdrop?: boolean;
}

export default function AuctionOutcomeOverlay({
  outcome,
  transparentBackdrop = false,
}: AuctionOutcomeOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!outcome || outcome.type !== "sold") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationId = 0;
    const width = (canvas.width = window.innerWidth);
    const height = (canvas.height = window.innerHeight);

    const palette = [
      "#22c55e",
      "#f5b400",
      "#3b82f6",
      "#f8fafc",
      outcome.teamColor || "#22c55e",
    ];

    const particles = Array.from({ length: 120 }, () => ({
      x: Math.random() * width,
      y: Math.random() * -height * 0.5 - 20,
      w: 6 + Math.random() * 8,
      h: 4 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 6,
      vy: 3 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.25,
      color: palette[Math.floor(Math.random() * palette.length)],
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.rot += p.vRot;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      animationId = requestAnimationFrame(render);
    };

    animationId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animationId);
  }, [outcome]);

  if (!outcome) return null;

  const isSold = outcome.type === "sold";

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center animate-fade-in pointer-events-none px-4 ${
        transparentBackdrop ? "bg-transparent" : "bg-black/75 backdrop-blur-sm"
      }`}
    >
      {isSold && (
        <canvas
          ref={canvasRef}
          className="fixed inset-0 w-full h-full pointer-events-none"
        />
      )}

      <div
        className={`relative z-10 w-full max-w-xl rounded-2xl border-2 bg-surface-card p-8 text-center shadow-2xl animate-slide-up ${
          isSold
            ? "border-accent-green shadow-accent-green/20"
            : "border-accent-red shadow-accent-red/20"
        }`}
      >
        <div
          className={`h-1.5 w-full rounded-full mb-6 ${
            isSold ? "bg-accent-green" : "bg-accent-red"
          }`}
        />

        <div className="flex justify-center mb-5">
          <PlayerPhoto
            src={outcome.playerPhotoUrl}
            alt={outcome.playerName}
            className="w-28 h-28 rounded-2xl border-2 border-border"
            iconSize={40}
          />
        </div>

        <h2 className="font-display text-5xl tracking-wider text-txt-primary mb-1">
          {outcome.playerName}
        </h2>
        {outcome.playerRole && (
          <p className="text-sm uppercase tracking-[0.2em] text-gold mb-6">
            {outcome.playerRole}
          </p>
        )}

        <div className="my-5 flex justify-center">
          {isSold ? (
            <div className="animate-stamp font-display text-6xl sm:text-7xl tracking-widest text-accent-green border-4 border-accent-green bg-accent-green/10 px-10 py-2 rounded-xl rotate-[-10deg]">
              SOLD
            </div>
          ) : (
            <div className="animate-stamp font-display text-6xl sm:text-7xl tracking-widest text-accent-red border-4 border-accent-red bg-accent-red/10 px-10 py-2 rounded-xl rotate-[-10deg]">
              UNSOLD
            </div>
          )}
        </div>

        {isSold ? (
          <div className="mt-6 rounded-xl bg-surface-secondary border border-border p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <TeamLogo
                src={outcome.teamLogoUrl}
                name={outcome.teamName ?? "Team"}
                color={outcome.teamColor ?? "#22c55e"}
                size="lg"
              />
              <div className="text-left min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-txt-secondary">
                  Sold To
                </p>
                <p className="font-display text-2xl tracking-wider text-txt-primary truncate">
                  {outcome.teamName ?? "Winning Team"}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] uppercase tracking-wider text-txt-secondary">
                Final Price
              </p>
              <p className="font-mono text-3xl font-bold text-gold">
                {formatPrice(outcome.price ?? 0)}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-xl bg-accent-red/10 border border-accent-red/30 px-4 py-3">
            <p className="font-display text-xl tracking-wider text-accent-red">
              NO BIDS — RETURNED TO AUCTION POOL
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
