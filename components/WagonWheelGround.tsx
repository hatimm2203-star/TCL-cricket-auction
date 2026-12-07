"use client";

import { useRef } from "react";
import clsx from "clsx";
import { RotateCcw } from "lucide-react";
import { classifyCricketShotZone } from "@/lib/cricketScoring";
import type { BallEvent } from "@/types";

export const BATTER_CREASE_X = 50;
export const BATTER_CREASE_Y = 44;

const SQUARE_MIN = 3.6;
const SQUARE_MAX = 96.4;

interface WagonWheelGroundProps {
  interactive?: boolean;
  selectedShot?: { x: number; y: number; zone: string } | null;
  onSelectShot?: (shot: { x: number; y: number; zone: string } | null) => void;
  balls?: BallEvent[];
  leftHanded?: boolean;
  sizeClassName?: string;
}

const SECTOR_ANGLES = [-90, -45, 0, 45, 90, 135, 180, 225];

function intersectRayWithSquare(
  ox: number,
  oy: number,
  angleDeg: number,
  minBound = SQUARE_MIN,
  maxBound = SQUARE_MAX
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);

  let tMin = Infinity;
  if (Math.abs(dx) > 1e-6) {
    const tx = dx > 0 ? (maxBound - ox) / dx : (minBound - ox) / dx;
    if (tx > 0 && tx < tMin) tMin = tx;
  }
  if (Math.abs(dy) > 1e-6) {
    const ty = dy > 0 ? (maxBound - oy) / dy : (minBound - oy) / dy;
    if (ty > 0 && ty < tMin) tMin = ty;
  }

  return {
    x: ox + dx * tMin,
    y: oy + dy * tMin,
  };
}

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

    // Clamp inside outer square boundary
    x = Math.max(SQUARE_MIN + 0.5, Math.min(SQUARE_MAX - 0.5, x));
    y = Math.max(SQUARE_MIN + 0.5, Math.min(SQUARE_MAX - 0.5, y));

    const rx = Math.round(x * 10) / 10;
    const ry = Math.round(y * 10) / 10;
    const zone = classifyCricketShotZone(rx, ry, leftHanded);
    onSelectShot({ x: rx, y: ry, zone });
  };

  const zoneLabels = leftHanded
    ? [
        { x: 25, y: 15, text: "FINE LEG" },
        { x: 14, y: 36, text: "SQ. LEG" },
        { x: 15, y: 66, text: "MID-WKT" },
        { x: 30, y: 90, text: "LONG-ON" },
        { x: 70, y: 90, text: "LONG-OFF" },
        { x: 85, y: 66, text: "COVERS" },
        { x: 86, y: 36, text: "POINT" },
        { x: 75, y: 15, text: "3RD MAN" },
      ]
    : [
        { x: 25, y: 15, text: "3RD MAN" },
        { x: 14, y: 36, text: "POINT" },
        { x: 15, y: 66, text: "COVERS" },
        { x: 30, y: 90, text: "LONG-OFF" },
        { x: 70, y: 90, text: "LONG-ON" },
        { x: 85, y: 66, text: "MID-WKT" },
        { x: 86, y: 36, text: "SQ. LEG" },
        { x: 75, y: 15, text: "FINE LEG" },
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
            "w-full h-auto drop-shadow-lg touch-none rounded-lg",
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
            <radialGradient id="tcl-square-turf-grad" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor="#1ea845" />
              <stop offset="72%" stopColor="#168a38" />
              <stop offset="100%" stopColor="#106b2a" />
            </radialGradient>
          </defs>

          {/* Outer Square Turf Field */}
          <rect
            x="1.5"
            y="1.5"
            width="97"
            height="97"
            rx="3.5"
            fill="url(#tcl-square-turf-grad)"
          />

          {/* Double White Square Boundary Lines */}
          <rect
            x={SQUARE_MIN}
            y={SQUARE_MIN}
            width={SQUARE_MAX - SQUARE_MIN}
            height={SQUARE_MAX - SQUARE_MIN}
            rx="2.5"
            fill="none"
            stroke="rgba(255,255,255,0.88)"
            strokeWidth="0.65"
          />
          <rect
            x="5"
            y="5"
            width="90"
            height="90"
            rx="2"
            fill="none"
            stroke="rgba(255,255,255,0.42)"
            strokeWidth="0.3"
          />

          {/* Inner Infield / 30-yard Square */}
          <rect
            x="23"
            y="21"
            width="54"
            height="56"
            rx="4"
            fill="none"
            stroke="rgba(255,255,255,0.36)"
            strokeWidth="0.4"
          />

          {/* 8 Radial Sector Lines extending to the Square Boundary */}
          {SECTOR_ANGLES.map((angleDeg) => {
            const pt = intersectRayWithSquare(
              BATTER_CREASE_X,
              BATTER_CREASE_Y,
              angleDeg
            );
            return (
              <line
                key={angleDeg}
                x1={BATTER_CREASE_X}
                y1={BATTER_CREASE_Y}
                x2={pt.x}
                y2={pt.y}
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
              fill="rgba(255,255,255,0.78)"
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
