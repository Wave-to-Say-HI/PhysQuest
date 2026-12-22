import type { CaptureSnapshot } from '../components/free-build/ImmersiveLab';
import type {
  Challenge,
  LensMetrics,
  LensParams,
  LockedRun,
  ObjectShape,
  PredictionRecord,
} from './contracts';
import { DEFAULT_LENS_PARAMS } from './contracts';
import { solve } from '../labs/optics-lens/engine';
import { snapshotChallengeId } from './grading/comparison';

export interface SnapshotReading {
  label: string;
  value: number;
  unit: string;
}

const OBJECT_SHAPES: ObjectShape[] = ['arrow', 'F', 'candle'];

/** 从快照列表中找出最新一条属于指定挑战的快照（按 experiment.source.openedChallenge / challengeId 严格匹配） */
export function latestSnapshotForChallenge(
  snapshots: CaptureSnapshot[],
  challengeId: string,
): CaptureSnapshot | null {
  for (const snap of snapshots) {
    if (snapshotChallengeId(snap) === challengeId) return snap;
  }
  return null;
}

/** 统计当前挑战已经采集了多少组快照 */
export function capturesCountForChallenge(
  snapshots: CaptureSnapshot[],
  challengeId: string,
): number {
  let n = 0;
  for (const snap of snapshots) {
    if (snapshotChallengeId(snap) === challengeId) n += 1;
  }
  return n;
}

/** 提取快照里的有效数值读数（最多 12 条） */
export function extractReadingsFromSnapshot(snap: CaptureSnapshot | null | undefined): SnapshotReading[] {
  const channels = snap?.readings?.channels ?? {};
  return Object.entries(channels)
    .filter(([, v]) => v && typeof v.value === 'number' && Number.isFinite(v.value) && v.valid !== false)
    .slice(0, 12)
    .map(([, v]) => ({ label: v.label, value: v.value, unit: v.unit }));
}

/** 提取快照里的标量器具参数（忽略 NaN/Infinity） */
export function extractParamsFromSnapshot(snap: CaptureSnapshot | null | undefined): Record<string, unknown> {
  const comps = snap?.experiment?.components ?? [];
  const out: Record<string, unknown> = {};
  for (const c of comps) {
    for (const [k, v] of Object.entries(c.params ?? {})) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
      else if (typeof v === 'boolean') out[k] = v;
    }
  }
  return out;
}

/** 如果快照里包含凸透镜光具座（lens_bench），读出真实的 LensParams 并用本地引擎解出 LensMetrics */
export function extractLensBenchFromSnapshot(
  snap: CaptureSnapshot | null | undefined,
): { params: LensParams; metrics: LensMetrics } | null {
  const bench = snap?.experiment?.components?.find((c) => c.kind === 'lens_bench');
  if (!bench?.params) return null;
  const raw = bench.params as Record<string, unknown>;
  const num = (k: string, fallback: number) =>
    typeof raw[k] === 'number' && Number.isFinite(raw[k] as number) ? (raw[k] as number) : fallback;
  const shapeIdx = num('objectShape', 0);
  const objectShape = OBJECT_SHAPES[Math.max(0, Math.min(2, Math.round(shapeIdx)))] ?? 'arrow';
  const params: LensParams = {
    u: num('u', DEFAULT_LENS_PARAMS.u),
    f: num('f', DEFAULT_LENS_PARAMS.f),
    h: num('h', DEFAULT_LENS_PARAMS.h),
    screenX: num('screenX', DEFAULT_LENS_PARAMS.screenX),
    lensDiameter: num('lensDiameter', DEFAULT_LENS_PARAMS.lensDiameter),
    maskTop: Boolean(raw.maskTop),
    objectShape,
  };
  return { params, metrics: solve(params) };
}

/** 格式化一组读数为简短中文摘要 */
export function formatReadingsSummary(readings: SnapshotReading[]): string {
  if (readings.length === 0) return '';
  return readings
    .slice(0, 4)
    .map((r) => `${r.label} ${Number(r.value.toFixed(3))}${r.unit ? ` ${r.unit}` : ''}`)
    .join('，');
}

/** 生成「我满意了」弹窗展示的真实实测摘要，杜绝非光学模块误显示旧光学描述 */
export function describeActualResult(
  challenge: Challenge,
  snapshot: CaptureSnapshot | null,
  fallbackLensMetrics?: LensMetrics,
): string {
  const bench = extractLensBenchFromSnapshot(snapshot);
  if (bench) return bench.metrics.description;

  const readings = extractReadingsFromSnapshot(snapshot);
  if (readings.length > 0) return formatReadingsSummary(readings);

  if (snapshot) {
    return `已采样实验「${snapshot.experiment.title}」（含 ${snapshot.experiment.components.length} 个器具），但当前没有可显示的数值读数。`;
  }

  // 仅当手写凸透镜关没有快照时才回退旧光学度量，非光学或其它光学器具绝不捏造“倒立实像”
  if (challenge.labId === 'optics-lens' && challenge.id.startsWith('CH-O') && fallbackLensMetrics) {
    return fallbackLensMetrics.description;
  }

  return '本关尚未采到实测读数——点「回去再调调」并在实验台点「记录此刻」，即可带入真实读数。';
}

export interface BuildLockedRunArgs {
  challenge: Challenge;
  snapshot: CaptureSnapshot | null;
  prediction: PredictionRecord | null;
  rating?: number;
  reason?: string;
  fallbackParams?: LensParams;
  fallbackMetrics?: LensMetrics;
  now?: number;
}

/**
 * 根据「本关专属快照」构造 LockedRun：
 *  - 严格使用 openedChallenge === challenge.id 的快照，绝不串用上一关
 *  - 凸透镜光具座读取真实 lens_bench 参数重算度量
 *  - 非光具座（力学/电路/声学/热学/折射针孔眼球等）记录真实引擎参数与通道读数
 *  - 持久化星级 rating（1–5）与选参理由 reason
 */
export function buildLockedRunFromSnapshot(args: BuildLockedRunArgs): LockedRun {
  const { challenge, snapshot, prediction, rating, reason, fallbackParams, fallbackMetrics } = args;
  const lockedAt = args.now ?? Date.now();
  const cleanRating =
    typeof rating === 'number' && Number.isInteger(rating) && rating >= 1 && rating <= 5
      ? rating
      : undefined;
  const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 300) : undefined;

  const bench = extractLensBenchFromSnapshot(snapshot);
  const readings = extractReadingsFromSnapshot(snapshot);

  const base: LockedRun = {
    challengeId: challenge.id,
    labId: challenge.labId,
    params: {},
    prediction,
    ...(cleanRating !== undefined ? { rating: cleanRating } : {}),
    ...(cleanReason !== undefined ? { reason: cleanReason } : {}),
    lockedAt,
  };

  if (bench) {
    base.params = bench.params;
    base.metrics = {
      v: bench.metrics.v,
      m: bench.metrics.m,
      real: bench.metrics.real,
      imageHeight: bench.metrics.imageHeight,
      screenHasImage: bench.metrics.screenHasImage,
      blurDiameter: bench.metrics.blurDiameter,
      description: bench.metrics.description,
    };
    if (readings.length > 0) base.readings = readings;
    base.summary = bench.metrics.description;
    return base;
  }

  if (snapshot) {
    base.params = extractParamsFromSnapshot(snapshot);
    base.readings = readings;
    base.summary = readings.length
      ? readings.map((r) => `${r.label} ${Number(r.value.toFixed(3))} ${r.unit}`).join('，')
      : '已锁定当前场景，但未采集到有效数值读数。';
    return base;
  }

  // 无快照兜底：仅对手写凸透镜关允许使用预设度量，避免非光学关污染光学结论
  if (challenge.labId === 'optics-lens' && challenge.id.startsWith('CH-O') && fallbackParams && fallbackMetrics) {
    base.params = fallbackParams;
    base.metrics = {
      v: fallbackMetrics.v,
      m: fallbackMetrics.m,
      real: fallbackMetrics.real,
      imageHeight: fallbackMetrics.imageHeight,
      screenHasImage: fallbackMetrics.screenHasImage,
      blurDiameter: fallbackMetrics.blurDiameter,
      description: fallbackMetrics.description,
    };
    base.summary = fallbackMetrics.description;
    return base;
  }

  base.readings = [];
  base.summary = '这次锁定没有采到本关读数——回实验台点「记录此刻」再锁定。';
  return base;
}
