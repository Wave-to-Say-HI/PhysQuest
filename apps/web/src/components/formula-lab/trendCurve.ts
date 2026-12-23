import type { LabInputSpec } from './labData';
import { safeEval } from './safeEval';
import { POS_MAX, formatNumber, fromPos } from './sliderScale';

export interface TrendPoint {
  /** 采样点自变量值 */
  x: number;
  /** 采样点因变量值；若除零、定义域越界或非有限数则为 null */
  y: number | null;
  /** 对应的滑杆归一化位置（0..POS_MAX） */
  pos: number;
}

/**
 * 沿着某个输入变量的滑杆刻度（兼容线性与对数刻度）等距采样 1D 趋势曲线。
 * 绝不返回 NaN / Infinity：无效点统一落为 null，便于 SVG 断开奇点线段。
 */
export function sampleTrendSeries(
  input: LabInputSpec,
  expr: string,
  baseValues: Record<string, number>,
  steps = 40,
): TrendPoint[] {
  const count = Math.max(2, Math.floor(steps));
  const points: TrendPoint[] = [];
  for (let i = 0; i < count; i += 1) {
    const pos = Math.round((i / (count - 1)) * POS_MAX);
    const x = fromPos(pos, input);
    const raw = safeEval(expr, { ...baseValues, [input.key]: x });
    const y = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
    points.push({ x, y, pos });
  }
  return points;
}

/** 计算当前读数相对于 A 组基准值的倍率与差值文案 */
export function formatComparisonDelta(live: number | null, baseline: number | null): string {
  if (live === null || baseline === null) return '无法对比';
  if (!Number.isFinite(live) || !Number.isFinite(baseline)) return '无法对比';

  const diff = live - baseline;
  const eps = Math.max(1e-9, Math.abs(baseline) * 1e-6);
  if (Math.abs(diff) <= eps) return '与 A 组相同';

  const sign = diff > 0 ? '+' : '';
  const diffText = `${sign}${formatNumber(diff)}`;

  if (Math.abs(baseline) > 1e-12) {
    const ratio = live / baseline;
    if (Number.isFinite(ratio) && ratio > 0 && ratio >= 0.01 && ratio < 1000) {
      return `×${ratio.toFixed(ratio >= 10 ? 1 : 2)}（${diffText}）`;
    }
  }
  return `差值 ${diffText}`;
}

/** 将含 null 断点的采样点切分为若干连续有限折线段 */
export function splitFiniteSegments<T extends { y: number | null }>(
  points: T[],
): Array<Array<T & { y: number }>> {
  const segments: Array<Array<T & { y: number }>> = [];
  let cur: Array<T & { y: number }> = [];
  for (const p of points) {
    if (p.y === null || !Number.isFinite(p.y)) {
      if (cur.length > 0) {
        segments.push(cur);
        cur = [];
      }
      continue;
    }
    cur.push({ ...p, y: p.y });
  }
  if (cur.length > 0) segments.push(cur);
  return segments;
}
