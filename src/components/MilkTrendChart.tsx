import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { t } from '../i18n/translations';
import type { LanguageCode, MonthlyMilkSummary } from '../types';

type MetricMode = 'fat' | 'snf' | 'price';
type RangeMode = 3 | 6 | 12;

interface MilkTrendChartProps {
  summaries: MonthlyMilkSummary[];
  lang: LanguageCode;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthShort(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  return `${MONTH_NAMES[idx] || m} '${y.slice(2)}`;
}

export const MilkTrendChart: React.FC<MilkTrendChartProps> = ({ summaries, lang }) => {
  const [metric, setMetric] = useState<MetricMode>('fat');
  const [range, setRange] = useState<RangeMode>(6);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const slice = useMemo(() => {
    const sorted = [...summaries].sort((a, b) => a.month_year.localeCompare(b.month_year));
    return sorted.slice(-range);
  }, [summaries, range]);

  const values = useMemo(() => {
    return slice.map((s) => {
      if (metric === 'fat') return s.avg_fat;
      if (metric === 'snf') return s.avg_snf;
      return s.total_payment;
    });
  }, [slice, metric]);

  const trend = useMemo(() => {
    if (values.length < 2) return { direction: 'stable' as const, diff: 0 };
    const prev = values[values.length - 2];
    const curr = values[values.length - 1];
    const diff = Math.round((curr - prev) * 100) / 100;
    const threshold = metric === 'price' ? 50 : 0.05;
    if (diff > threshold) return { direction: 'up' as const, diff };
    if (diff < -threshold) return { direction: 'down' as const, diff };
    return { direction: 'stable' as const, diff };
  }, [values, metric]);

  const unit = metric === 'price' ? '₹' : '%';
  const metricLabel =
    metric === 'fat'
      ? t(lang, 'fatGraph')
      : metric === 'snf'
        ? t(lang, 'snfGraph')
        : t(lang, 'priceGraph');

  if (slice.length === 0) {
    return (
      <div className="rounded-2xl border border-[#DCE8D8] bg-white p-6 text-center">
        <p className="text-sm font-medium text-[#4B634E]">
          No monthly aggregated records yet. Graphs appear automatically as deliveries are logged.
        </p>
      </div>
    );
  }

  const width = 640;
  const height = 240;
  const padLeft = 54;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 38;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const minVal =
    metric === 'price'
      ? Math.max(0, Math.floor(rawMin * 0.8))
      : Math.max(0, Math.floor((rawMin - 0.5) * 10) / 10);
  const maxVal =
    metric === 'price'
      ? Math.max(minVal + 500, Math.ceil(rawMax * 1.12))
      : Math.max(minVal + 1, Math.ceil((rawMax + 0.5) * 10) / 10);

  const getX = (i: number) =>
    slice.length === 1 ? padLeft + chartW / 2 : padLeft + (i / (slice.length - 1)) * chartW;
  const getY = (val: number) =>
    padTop + chartH - ((val - minVal) / (maxVal - minVal || 1)) * chartH;

  const points = values.map((v, i) => ({ x: getX(i), y: getY(v), val: v, item: slice[i] }));
  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((tRatio) => {
    const val = minVal + (maxVal - minVal) * tRatio;
    return {
      y: padTop + chartH - chartH * tRatio,
      label: metric === 'price' ? `₹${Math.round(val / 100) * 100}` : `${val.toFixed(1)}%`,
    };
  });

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];

  return (
    <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-[#142817] sm:text-lg">{t(lang, 'graphsTitle')}</h3>
          <p className="mt-0.5 text-xs text-[#4B634E]">
            {metricLabel} · Monthly aggregated updates
          </p>
        </div>

        {/* Trend Indicator (Icon + Text, never hue-only) */}
        <div
          className={`inline-flex items-center gap-1.5 self-start rounded-lg border px-3 py-1.5 text-xs font-semibold ${
            trend.direction === 'up'
              ? 'border-[#A8E6A3] bg-[#EFF6EC] text-[#2E7D32]'
              : trend.direction === 'down'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-[#DCE8D8] bg-[#F8FBF6] text-[#4B634E]'
          }`}
        >
          {trend.direction === 'up' && <ArrowUpRight className="h-4 w-4" />}
          {trend.direction === 'down' && <ArrowDownRight className="h-4 w-4" />}
          {trend.direction === 'stable' && <Minus className="h-4 w-4" />}
          <span>
            {trend.direction === 'up'
              ? t(lang, 'trendIncreased')
              : trend.direction === 'down'
                ? t(lang, 'trendDecreased')
                : t(lang, 'trendStable')}
            {' · '}
            <span className="font-mono-tabular">
              {trend.diff > 0 ? '+' : ''}
              {metric === 'price' ? `₹${trend.diff.toFixed(0)}` : `${trend.diff.toFixed(2)}%`}
            </span>
          </span>
        </div>
      </div>

      {/* Interactive Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl bg-[#EFF6EC] p-1">
          {(['fat', 'snf', 'price'] as MetricMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMetric(m)}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metric === m
                  ? 'bg-[#2E7D32] text-white shadow-xs'
                  : 'text-[#334D36] hover:bg-white/70'
              }`}
            >
              {m === 'fat' ? t(lang, 'fatGraph') : m === 'snf' ? t(lang, 'snfGraph') : t(lang, 'priceGraph')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-[#EFF6EC] p-1">
          {([3, 6, 12] as RangeMode[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                range === r
                  ? 'bg-white text-[#142817] shadow-xs'
                  : 'text-[#4B634E] hover:text-[#142817]'
              }`}
            >
              {r === 3 ? t(lang, 'range3m') : r === 6 ? t(lang, 'range6m') : t(lang, 'range12m')}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Month Highlight Strip */}
      {activePoint && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F8FBF6] px-4 py-2.5 text-xs border border-[#DCE8D8]">
          <span className="font-semibold text-[#142817]">
            {formatMonthShort(activePoint.item.month_year)}
          </span>
          <div className="flex items-center gap-4 text-[#4B634E] font-mono-tabular">
            <span>
              {metric === 'price'
                ? `₹${activePoint.val.toLocaleString('en-IN')}`
                : `${activePoint.val.toFixed(2)}${unit}`}
            </span>
            <span>·</span>
            <span>{activePoint.item.total_litres.toFixed(1)} L</span>
            <span>·</span>
            <span>{activePoint.item.collection_days} days</span>
          </div>
        </div>
      )}

      {/* Responsive SVG Chart */}
      <div className="mt-4 w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full select-none sm:h-64"
          role="img"
          aria-label={metricLabel}
        >
          <defs>
            <linearGradient id="ksheeraChartFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4CAF50" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#A8E6A3" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid & Y Labels */}
          {yTicks.map((tick, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                stroke="#E5EFE2"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-[#567059] text-[10px] font-mono"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {metric === 'price' ? (
            /* Bar Chart for Monthly Earnings */
            points.map((p, idx) => {
              const barW = Math.min(44, Math.max(18, chartW / Math.max(points.length * 1.8, 1)));
              const barH = padTop + chartH - p.y;
              const isSelected = hoveredIdx === idx || (hoveredIdx === null && idx === points.length - 1);
              return (
                <g
                  key={p.item.month_year}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => setHoveredIdx(idx)}
                  className="cursor-pointer"
                >
                  <rect
                    x={p.x - barW / 2}
                    y={p.y}
                    width={barW}
                    height={Math.max(4, barH)}
                    rx={6}
                    fill={isSelected ? '#2E7D32' : '#8FD88A'}
                  />
                  <text
                    x={p.x}
                    y={p.y - 6}
                    textAnchor="middle"
                    className="fill-[#142817] text-[10px] font-mono font-semibold"
                  >
                    ₹{Math.round(p.val)}
                  </text>
                  <text
                    x={p.x}
                    y={height - 12}
                    textAnchor="middle"
                    className="fill-[#567059] text-[11px]"
                  >
                    {formatMonthShort(p.item.month_year)}
                  </text>
                </g>
              );
            })
          ) : (
            /* Line + Area Chart for FAT & SNF */
            <>
              {areaPath && <path d={areaPath} fill="url(#ksheeraChartFill)" />}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#2E7D32"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {points.map((p, idx) => {
                const isSelected = hoveredIdx === idx || (hoveredIdx === null && idx === points.length - 1);
                return (
                  <g
                    key={p.item.month_year}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isSelected ? 6 : 4.5}
                      fill={isSelected ? '#2E7D32' : '#FFFFFF'}
                      stroke="#2E7D32"
                      strokeWidth="2.5"
                    />
                    <text
                      x={p.x}
                      y={p.y - 10}
                      textAnchor="middle"
                      className="fill-[#142817] text-[10px] font-mono font-semibold"
                    >
                      {p.val.toFixed(2)}%
                    </text>
                    <text
                      x={p.x}
                      y={height - 12}
                      textAnchor="middle"
                      className="fill-[#567059] text-[11px]"
                    >
                      {formatMonthShort(p.item.month_year)}
                    </text>
                  </g>
                );
              })}
            </>
          )}
        </svg>
      </div>
    </div>
  );
};
