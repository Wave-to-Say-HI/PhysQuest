import { describe, expect, it } from 'vitest';
import type { LabInputSpec } from './labData';
import {
  formatComparisonDelta,
  sampleTrendSeries,
  splitFiniteSegments,
} from './trendCurve';

const R_INPUT: LabInputSpec = {
  key: 'R',
  label: '电阻',
  unit: 'Ω',
  min: 0,
  max: 100,
  default: 10,
};

const LOG_R_INPUT: LabInputSpec = {
  key: 'R',
  label: '电阻',
  unit: 'Ω',
  min: 1,
  max: 10000,
  default: 100,
};

describe('公式实验室 1D 趋势采样与 A/B 对比', () => {
  it('默认采样 40 点并安全把除零奇点落为 null（不产生 NaN/Infinity）', () => {
    const pts = sampleTrendSeries(R_INPUT, 'U / R', { U: 12, R: 10 }, 40);
    expect(pts).toHaveLength(40);
    expect(pts[0].x).toBe(0);
    expect(pts[0].y).toBeNull();
    expect(pts[39].x).toBe(100);
    expect(pts[39].y).toBeCloseTo(0.12, 6);
    for (const p of pts) {
      if (p.y !== null) expect(Number.isFinite(p.y)).toBe(true);
    }

    const segments = splitFiniteSegments(pts);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toHaveLength(39);
  });

  it('跨数量级输入按滑杆刻度覆盖中段数值', () => {
    const pts = sampleTrendSeries(LOG_R_INPUT, 'U / R', { U: 10, R: 100 }, 40);
    expect(pts).toHaveLength(40);
    expect(pts[0].x).toBeCloseTo(1, 3);
    expect(pts[39].x).toBeCloseTo(10000, 1);
    // 对数刻度下中点应在 ~100 附近而非 5000
    expect(pts[20].x).toBeLessThan(500);
  });

  it('在存在内部奇点时把曲线拆成多段', () => {
    const uInput: LabInputSpec = {
      key: 'd',
      label: '偏差',
      unit: 'm',
      min: -10,
      max: 10,
      default: 2,
    };
    const pts = sampleTrendSeries(uInput, '1 / d', { d: 2 }, 41);
    const segs = splitFiniteSegments(pts);
    expect(segs.length).toBeGreaterThanOrEqual(2);
  });

  it('formatComparisonDelta 正确格式化相同、倍率+差值、基准为 0 和 null 场景', () => {
    expect(formatComparisonDelta(null, 5)).toBe('无法对比');
    expect(formatComparisonDelta(10, 10)).toBe('与 A 组相同');
    expect(formatComparisonDelta(20, 10)).toBe('×2.00（+10）');
    expect(formatComparisonDelta(5, 0)).toBe('差值 +5');
    expect(formatComparisonDelta(-5, 5)).toBe('差值 -10');
  });
});
