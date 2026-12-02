import React, { useState } from 'react';

export interface ProgressionSeriesPoint {
  key: string;
  label: string;
  shortLabel: string;
  primaryValue: number | null; // on 0..20 scale
  secondaryValue?: number | null; // either 0..20 (when secondaryIsPercent=false) or 0..100 (when secondaryIsPercent=true)
  metaText?: string;
}

interface ProgressionChartProps {
  points: ProgressionSeriesPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  secondaryIsPercent?: boolean;
  threshold?: number;
  emptyMessage?: string;
}

export function ProgressionChart({
  points,
  primaryLabel,
  secondaryLabel,
  secondaryIsPercent = false,
  threshold = 10,
  emptyMessage = 'Aucune note saisie pour tracer la progression.',
}: ProgressionChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const hasAnyData = points.some(
    (p) => p.primaryValue !== null || (p.secondaryValue !== undefined && p.secondaryValue !== null)
  );

  if (!hasAnyData) {
    return (
      <div className="h-56 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 flex flex-col items-center justify-center px-6 text-center">
        <p className="text-xs font-semibold text-zinc-600">{emptyMessage}</p>
        <p className="text-[11px] text-zinc-400 mt-1">
          Les courbes apparaîtront automatiquement dès que des notes seront enregistrées.
        </p>
      </div>
    );
  }

  const width = 560;
  const height = 230;
  const padL = 40;
  const padR = secondaryLabel && secondaryIsPercent ? 42 : 24;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const getX = (idx: number) => {
    if (points.length <= 1) return padL + plotW / 2;
    return padL + (idx / (points.length - 1)) * plotW;
  };
  const getYScore = (score: number) => {
    const clamped = Math.max(0, Math.min(20, score));
    return padT + plotH - (clamped / 20) * plotH;
  };
  const getYPct = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return padT + plotH - (clamped / 100) * plotH;
  };

  const buildSegments = (coords: Array<{ x: number; y: number } | null>) => {
    const segments: Array<Array<{ x: number; y: number }>> = [];
    let current: Array<{ x: number; y: number }> = [];
    for (const pt of coords) {
      if (pt) {
        current.push(pt);
      } else if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    }
    if (current.length > 0) segments.push(current);
    return segments;
  };

  const primaryCoords = points.map((p, idx) =>
    p.primaryValue !== null ? { x: getX(idx), y: getYScore(p.primaryValue) } : null
  );
  const secondaryCoords = secondaryLabel
    ? points.map((p, idx) =>
        p.secondaryValue !== undefined && p.secondaryValue !== null
          ? {
              x: getX(idx),
              y: secondaryIsPercent
                ? getYPct(p.secondaryValue)
                : getYScore(p.secondaryValue),
            }
          : null
      )
    : [];

  const primarySegments = buildSegments(primaryCoords);
  const secondarySegments = buildSegments(secondaryCoords);
  const thresholdY = getYScore(threshold);

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-2 font-semibold text-zinc-800">
            <span
              className="w-3 h-1 rounded-full inline-block"
              style={{ backgroundColor: 'var(--theme-accent)' }}
            />
            {primaryLabel} (/20)
          </span>
          {secondaryLabel && (
            <span className="inline-flex items-center gap-2 font-semibold text-zinc-600">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-emerald-600 inline-block" />
              {secondaryLabel} {secondaryIsPercent ? '(%)' : '(/20)'}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
            <span className="w-3 h-px border-t border-dotted border-amber-500 inline-block" />
            Seuil {threshold}/20
          </span>
        </div>
        {activePoint && (
          <div className="text-[11px] font-medium text-zinc-700 font-mono-nums">
            <span className="font-bold">{activePoint.label}</span>
            {' · '}
            <span>
              {activePoint.primaryValue !== null
                ? `${activePoint.primaryValue.toFixed(2)}/20`
                : '—'}
            </span>
            {secondaryLabel && activePoint.secondaryValue !== undefined && (
              <>
                {' · '}
                <span className="text-emerald-700 font-semibold">
                  {activePoint.secondaryValue !== null
                    ? secondaryIsPercent
                      ? `${activePoint.secondaryValue.toFixed(1)}%`
                      : `${activePoint.secondaryValue.toFixed(2)}/20`
                    : '—'}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[320px] h-52 sm:h-60 select-none"
          role="img"
          aria-label={`Graphe de progression : ${primaryLabel}`}
        >
          {/* Horizontal grid lines */}
          {[0, 5, 10, 15, 20].map((tick) => {
            const y = getYScore(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#e4e4e7"
                  strokeWidth={1}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fill="#71717a"
                  className="font-mono-nums"
                >
                  {tick}
                </text>
                {secondaryLabel && secondaryIsPercent && (
                  <text
                    x={width - padR + 8}
                    y={y + 3.5}
                    textAnchor="start"
                    fontSize="10"
                    fill="#059669"
                    className="font-mono-nums"
                  >
                    {tick * 5}%
                  </text>
                )}
              </g>
            );
          })}

          {/* Threshold reference line */}
          <line
            x1={padL}
            y1={thresholdY}
            x2={width - padR}
            y2={thresholdY}
            stroke="#f59e0b"
            strokeWidth={1.25}
            strokeDasharray="4 4"
          />

          {/* Secondary series (dashed emerald) */}
          {secondarySegments.map((seg, sIdx) =>
            seg.length > 1 ? (
              <path
                key={`sec-${sIdx}`}
                d={seg.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ')}
                fill="none"
                stroke="#059669"
                strokeWidth={2.25}
                strokeDasharray="5 4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null
          )}

          {/* Primary area & solid curve */}
          {primarySegments.map((seg, sIdx) => {
            if (seg.length <= 1) return null;
            const linePath = seg
              .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
              .join(' ');
            const areaPath = `${linePath} L ${seg[seg.length - 1].x} ${padT + plotH} L ${seg[0].x} ${padT + plotH} Z`;
            return (
              <g key={`pri-${sIdx}`}>
                <path
                  d={areaPath}
                  fill="var(--theme-accent)"
                  fillOpacity={0.1}
                />
                <path
                  d={linePath}
                  fill="none"
                  stroke="var(--theme-accent)"
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          {/* X axis labels and interactive data nodes */}
          {points.map((pt, idx) => {
            const x = getX(idx);
            const pCoord = primaryCoords[idx];
            const sCoord = secondaryCoords[idx];
            const isHovered = hoveredIdx === idx;
            return (
              <g
                key={pt.key}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx(idx)}
                className="cursor-pointer"
              >
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={padT + plotH}
                  stroke={isHovered ? '#a1a1aa' : 'transparent'}
                  strokeWidth={1}
                  strokeDasharray="2 3"
                />
                <rect
                  x={x - 28}
                  y={padT}
                  width={56}
                  height={plotH + 28}
                  fill="transparent"
                />
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isHovered ? '700' : '600'}
                  fill={isHovered ? '#18181b' : '#52525b'}
                >
                  {pt.shortLabel}
                </text>

                {sCoord && (
                  <circle
                    cx={sCoord.x}
                    cy={sCoord.y}
                    r={isHovered ? 5 : 4}
                    fill="#ffffff"
                    stroke="#059669"
                    strokeWidth={2.25}
                  />
                )}

                {pCoord && (
                  <g>
                    <circle
                      cx={pCoord.x}
                      cy={pCoord.y}
                      r={isHovered ? 6 : 4.5}
                      fill="var(--theme-accent)"
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                    <text
                      x={pCoord.x}
                      y={Math.max(padT + 9, pCoord.y - 9)}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill="#18181b"
                      className="font-mono-nums"
                    >
                      {pt.primaryValue!.toFixed(2)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export interface ComparisonBarItem {
  id: string;
  label: string;
  sublabel?: string;
  average: number | null;
  secondaryAverage?: number | null;
  passRatePct?: number | null;
}

export function ComparisonBarChart({
  items,
  threshold = 10,
  primaryLegend = 'Moyenne /20',
  secondaryLegend,
  emptyMessage = 'Aucune donnée notée à comparer pour le moment.',
  onSelectItem,
}: {
  items: ComparisonBarItem[];
  threshold?: number;
  primaryLegend?: string;
  secondaryLegend?: string;
  emptyMessage?: string;
  onSelectItem?: (id: string) => void;
}) {
  if (items.length === 0 || items.every((i) => i.average === null && (i.secondaryAverage ?? null) === null)) {
    return (
      <div className="py-10 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 text-center px-4">
        <p className="text-xs font-semibold text-zinc-600">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-800">
            <span
              className="w-2.5 h-2.5 rounded-xs inline-block"
              style={{ backgroundColor: 'var(--theme-accent)' }}
            />
            {primaryLegend}
          </span>
          {secondaryLegend && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-600">
              <span className="w-2.5 h-2.5 rounded-xs bg-zinc-300 inline-block" />
              {secondaryLegend}
            </span>
          )}
        </div>
        <span className="text-zinc-400 font-mono-nums">Seuil {threshold.toFixed(1)}/20</span>
      </div>

      <div className="space-y-2.5">
        {items.map((item) => {
          const avg = item.average;
          const pctWidth = avg !== null ? Math.max(0, Math.min(100, (avg / 20) * 100)) : 0;
          const secAvg = item.secondaryAverage ?? null;
          const secWidth =
            secAvg !== null ? Math.max(0, Math.min(100, (secAvg / 20) * 100)) : 0;
          const thresholdPct = Math.max(0, Math.min(100, (threshold / 20) * 100));
          const isBelow = avg !== null && avg < threshold;

          return (
            <div
              key={item.id}
              onClick={onSelectItem ? () => onSelectItem(item.id) : undefined}
              className={`rounded-xl border border-zinc-100 bg-zinc-50/60 px-3 py-2.5 space-y-1.5 ${
                onSelectItem ? 'cursor-pointer hover:border-zinc-300 hover:bg-white transition-colors' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex items-center gap-2">
                  <span className="font-bold text-zinc-900 truncate">{item.label}</span>
                  {item.sublabel && (
                    <span className="text-[11px] text-zinc-500 truncate">{item.sublabel}</span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 shrink-0 font-mono-nums">
                  {item.passRatePct !== undefined && item.passRatePct !== null && (
                    <span
                      className={`text-[11px] font-bold ${
                        item.passRatePct >= 50 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {item.passRatePct.toFixed(1)}% réussite
                    </span>
                  )}
                  <span
                    className={`font-extrabold ${
                      avg === null
                        ? 'text-zinc-400'
                        : isBelow
                        ? 'text-rose-600'
                        : 'theme-text-ink'
                    }`}
                  >
                    {avg !== null ? `${avg.toFixed(2)}/20` : '—'}
                  </span>
                </div>
              </div>

              <div className="relative h-2.5 w-full rounded-full bg-zinc-200/80 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${pctWidth}%`,
                    backgroundColor: isBelow ? '#e11d48' : 'var(--theme-accent)',
                  }}
                />
                <div
                  className="absolute inset-y-0 w-0.5 bg-amber-500/80"
                  style={{ left: `${thresholdPct}%` }}
                  title={`Seuil ${threshold}/20`}
                />
              </div>

              {secondaryLegend && secAvg !== null && (
                <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                  <div className="relative h-1.5 flex-1 rounded-full bg-zinc-200/60 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-zinc-400"
                      style={{ width: `${secWidth}%` }}
                    />
                  </div>
                  <span className="font-mono-nums shrink-0">
                    {secondaryLegend} : {secAvg.toFixed(2)}/20
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PassRateRing({
  passRatePct,
  passedCount,
  evaluatedCount,
  label = 'Taux de réussite',
}: {
  passRatePct: number | null;
  passedCount: number;
  evaluatedCount: number;
  label?: string;
}) {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const pct = passRatePct ?? 0;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-24 h-24 shrink-0">
        <svg viewBox="0 0 96 96" className="w-24 h-24 -rotate-90">
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke="#e4e4e7"
            strokeWidth="9"
          />
          {passRatePct !== null && (
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke={pct >= 50 ? '#10b981' : '#e11d48'}
              strokeWidth="9"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              strokeLinecap="round"
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-base font-extrabold font-mono-nums text-zinc-900">
            {passRatePct !== null ? `${passRatePct.toFixed(0)}%` : '—'}
          </span>
        </div>
      </div>
      <div className="min-w-0 space-y-1">
        <p className="text-xs font-bold text-zinc-900">{label}</p>
        <p className="text-xs text-zinc-600 font-mono-nums">
          {evaluatedCount > 0
            ? `${passedCount} admis sur ${evaluatedCount} évalués`
            : 'Aucun élève évalué pour le moment'}
        </p>
        {evaluatedCount > 0 && passRatePct !== null && (
          <p className="text-[11px] text-zinc-500 font-mono-nums">
            Échec : {evaluatedCount - passedCount} ({(100 - passRatePct).toFixed(1)}%)
          </p>
        )}
      </div>
    </div>
  );
}
