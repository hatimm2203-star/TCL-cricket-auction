"use client";

import { useRef } from "react";
import clsx from "clsx";
import { RotateCcw } from "lucide-react";
import { classifyCricketShotZone } from "@/lib/cricketScoring";
import type { BallEvent } from "@/types";

export const BATTER_CREASE_X = 50;
export const BATTER_CREASE_Y = 44;

interface WagonWheelGroundProps {
  interactive?: boolean;
  selectedShot?: { x: number; y: number; zone: string } | null;
  onSelectShot?: (shot: { x: number; y: number; zone: string } | null) => void;
  balls?: BallEvent[];
  leftHanded?: boolean;
  sizeClassName?: string;
}

const SECTORS = [
  { angleDeg: -90, labelR: "WK / BEHIND", labelL: "WK / BEHIND" },
  { angleDeg: -45 },
  { angleDeg: 0 },
  { angleDeg: 45 },
  { angleDeg: 90 },
  { angleDeg: 135 },
  { angleDeg: 180 },
  { angleDeg: 225 },
];

export default function WagonWheelGround({
  interactive = false,
  selectedShot = null,
  onSelectShot,
  balls = [],
  leftHanded = false,
  sizeClassName = "w-full max-w-[280px]",
}: WagonWheelGroundProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const pickAtClientPoint = (clientX: number, clientY: number) => {
    if (!interactive || !onSelectShot || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    let x = ((clientX - rect.left) / rect.width) * 100;
    let y = ((clientY - rect.top) / rect.height) * 100;

    // Clamp inside outer ground circle (center 50,50 radius 46.5)
    const dx = x - 50;
    const dy = y - 50;
    const dist = Math.hypot(dx, dy);
    if (dist > 46.5) {
      x = 50 + (dx / dist) * 46.5;
      y = 50 + (dy / dist) * 46.5;
    }

    const rx = Math.round(x * 10) / 10;
    const ry = Math.round(y * 10) / 10;
    const zone = classifyCricketShotZone(rx, ry, leftHanded);
    onSelectShot({ x: rx, y: ry, zone });
  };

  const zoneLabels = leftHanded
    ? [
        { x: 25, y: 20, text: "FINE LEG" },
        { x: 15, y: 42, text: "SQ. LEG" },
        { x: 17, y: 66, text: "MID-WKT" },
        { x: 35, y: 86, text: "LONG-ON" },
        { x: 65, y: 86, text: "LONG-OFF" },
        { x: 83, y: 66, text: "COVERS" },
        { x: 85, y: 42, text: "POINT" },
        { x: 75, y: 20, text: "3RD MAN" },
      ]
    : [
        { x: 25, y: 20, text: "3RD MAN" },
        { x: 15, y: 42, text: "POINT" },
        { x: 17, y: 66, text: "COVERS" },
        { x: 35, y: 86, text: "LONG-OFF" },
        { x: 65, y: 86, text: "LONG-ON" },
        { x: 83, y: 66, text: "MID-WKT" },
        { x: 85, y: 42, text: "SQ. LEG" },
        { x: 75, y: 20, text: "FINE LEG" },
      ];

  const shotBalls = balls.filter(
    (b) => typeof b.shot_x === "number" && typeof b.shot_y === "number"
  );

  return (
    <div className="flex flex-col items-center gap-2">
      <div className={clsx("relative select-none", sizeClassName)}>
        <svg
          ref={svgRef}
          viewBox="0 0 100 100"
          className={clsx(
            "w-full h-auto drop-shadow-lg touch-none",
            interactive ? "cursor-crosshair" : "cursor-default"
          )}
          onPointerDown={(e) => {
            if (!interactive) return;
            draggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            pickAtClientPoint(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!interactive || !draggingRef.current) return;
            pickAtClientPoint(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
        >
          <defs>
            <radialGradient id="tcl-turf-grad" cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor="#1ea845" />
              <stop offset="70%" stopColor="#168a38" />
              <stop offset="100%" stopColor="#106b2a" />
            </radialGradient>
          </defs>

          {/* Outer Turf Circle */}
          <circle cx="50" cy="50" r="48" fill="url(#tcl-turf-grad)" />
          {/* Boundary Rings */}
          <circle
            cx="50"
            cy="50"
            r="46.8"
            fill="none"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="0.6"
          />
          <circle
            cx="50"
            cy="50"
            r="45.6"
            fill="none"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="0.3"
          />
          {/* 30-yard Inner Ring */}
          <circle
            cx="50"
            cy="50"
            r="25"
            fill="none"
            stroke="rgba(255,255,255,0.38)"
            strokeWidth="0.4"
          />

          {/* 8 Radial Sector Lines radiating from the batsman crease */}
          {SECTORS.map((sec) => {
            const rad = (sec.angleDeg * Math.PI) / 180;
            // Intersect ray from (BATTER_CREASE_X, BATTER_CREASE_Y) with boundary r=46.8 around (50,50)
            const ox = BATTER_CREASE_X - 50;
            const oy = BATTER_CREASE_Y - 50;
            const dx = Math.cos(rad);
            const dy = Math.sin(rad);
            const b = 2 * (ox * dx + oy * dy);
            const c = ox * ox + oy * oy - 46.8 * 46.8;
            const t = (-b + Math.sqrt(Math.max(0, b * b - 4 * c))) / 2;
            const x2 = BATTER_CREASE_X + dx * t;
            const y2 = BATTER_CREASE_Y + dy * t;
            return (
              <line
                key={sec.angleDeg}
                x1={BATTER_CREASE_X}
                y1={BATTER_CREASE_Y}
                x2={x2}
                y2={y2}
                stroke="rgba(255,255,255,0.32)"
                strokeWidth="0.35"
              />
            );
          })}

          {/* Center Orange Cricket Pitch */}
          <rect
            x="46.8"
            y="41.5"
            width="6.4"
            height="17"
            rx="0.8"
            fill="#f59e0b"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="0.3"
          />
          {/* Crease markings */}
          <line
            x1="47.2"
            y1="44"
            x2="52.8"
            y2="44"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="0.3"
          />
          <line
            x1="47.2"
            y1="56"
            x2="52.8"
            y2="56"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="0.3"
          />

          {/* Subtle Zone Labels */}
          {zoneLabels.map((lbl) => (
            <text
              key={lbl.text}
              x={lbl.x}
              y={lbl.y}
              textAnchor="middle"
              fill="rgba(255,255,255,0.72)"
              fontSize="2.8"
              fontWeight="700"
              style={{ pointerEvents: "none", letterSpacing: "0.15px" }}
            >
              {lbl.text}
            </text>
          ))}

          {/* Historical Shots (Wagon Wheel mode) */}
          {shotBalls.map((ball) => {
            const x2 = ball.shot_x as number;
            const y2 = ball.shot_y as number;
            const strokeColor = ball.is_wicket
              ? "#ef4444"
              : ball.is_six
                ? "#facc15"
                : ball.is_four
                  ? "#38bdf8"
                  : "#e2e8f0";
            const strokeWidth = ball.is_six || ball.is_four ? 1.15 : 0.75;
            return (
              <g key={ball.id}>
                <line
                  x1={BATTER_CREASE_X}
                  y1={BATTER_CREASE_Y}
                  x2={x2}
                  y2={y2}
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  opacity={ball.is_six || ball.is_four ? 0.95 : 0.75}
                />
                <circle
                  cx={x2}
                  cy={y2}
                  r={ball.is_six || ball.is_four ? 1.4 : 0.95}
                  fill={strokeColor}
                />
              </g>
            );
          })}

          {/* Interactive Selected Shot Ray */}
          {selectedShot && (
            <g>
              <line
                x1={BATTER_CREASE_X}
                y1={BATTER_CREASE_Y}
                x2={selectedShot.x}
                y2={selectedShot.y}
                stroke="#facc15"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle
                cx={selectedShot.x}
                cy={selectedShot.y}
                r="2.2"
                fill="#fde047"
                stroke="#0f172a"
                strokeWidth="0.5"
              />
            </g>
          )}

          {/* Batter Crease Origin Dot */}
          <circle cx={BATTER_CREASE_X} cy={BATTER_CREASE_Y} r="1.2" fill="#ffffff" />
        </svg>
      </div>

      {interactive && (
        <div className="flex items-center justify-between w-full max-w-[280px] text-xs gap-2">
          <span className="text-txt-secondary truncate">
            {selectedShot ? (
              <>
                Zone: <strong className="text-gold">{selectedShot.zone}</strong>
              </>
            ) : (
              "Tap anywhere on the ground to pick shot direction"
            )}
          </span>
          {selectedShot && onSelectShot && (
            <button
              type="button"
              onClick={() => onSelectShot(null)}
              className="inline-flex items-center gap-1 text-[11px] text-txt-secondary hover:text-gold shrink-0"
            >
              <RotateCcw size={11} /> Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}
