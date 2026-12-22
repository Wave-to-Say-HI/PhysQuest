/**
 * 评分规则表（rubric）
 *
 * 内容照抄 local/AI-GRADING-SPEC.md §1.3 的表：13 个光具座挑战，每一关
 * 「该看的通道后缀」写死。**不从 `KnowledgePrompt.models` 生成** ——
 * 文档 §7.3 第 4 条已经证明 models 和实验文件里的器具对不上。
 *
 * 和文档 §6 第 1 步的一处偏差：文档建议把 JSON 放
 * `shared/knowledge-data/grading/rubric-optics-lens.json`，但这次改动的
 * 允许范围只到 `apps/web/src/core/grading/**`，所以 JSON 就放在本目录。
 * 结构完全一致，将来要挪到 shared/ 只需改这一行的 import。
 */

import RAW from './rubric-optics-lens.json';
import ALL_RAW from '@knowledge/grading/rubrics-all.json';
import { suffixOf } from './comparison';
import type { Rubric, RunFact } from './types';

interface RubricFile {
  labId?: string;
  version: number;
  challenges: Record<
    string,
    {
      requiredKinds?: string[];
      requiredObservations?: string[];
      optionalObservations?: string[];
      unmappableObservations?: string[];
    }
  >;
}

const FILE = RAW as unknown as RubricFile;
const ALL_FILE = ALL_RAW as unknown as RubricFile;

/** 缓存：同一关反复评（改反思重评）不用重复构造 */
const CACHE = new Map<string, Rubric>();

/** 取某一关的评分规则：优先手写光学标准，其次全模块合并标准。没有则返回 null（§4 的 NO_RUBRIC） */
export function loadRubric(challengeId: string): Rubric | null {
  const hit = CACHE.get(challengeId);
  if (hit) return hit;

  const raw = FILE.challenges[challengeId] ?? ALL_FILE.challenges?.[challengeId];
  if (!raw) return null;

  const rubric: Rubric = {
    challengeId,
    requiredKinds: [...(raw.requiredKinds ?? [])],
    requiredObservations: [...(raw.requiredObservations ?? [])],
    optionalObservations: [...(raw.optionalObservations ?? [])],
    unmappableObservations: [...(raw.unmappableObservations ?? [])],
  };
  CACHE.set(challengeId, rubric);
  return rubric;
}

/** rubric 覆盖了哪些挑战（测试和 UI 文案用） */
export function coveredChallengeIds(): string[] {
  return [...new Set([...Object.keys(FILE.challenges), ...Object.keys(ALL_FILE.challenges ?? {})])];
}

/** 这一关有没有评分标准 */
export function hasRubric(challengeId: string): boolean {
  return Boolean(FILE.challenges[challengeId] ?? ALL_FILE.challenges?.[challengeId]);
}

/** 通道后缀 → 人看得懂的名字（单参版本，方便直接传给 Array.map） */
export function observationLabel(suffix: string): string {
  if (Object.prototype.hasOwnProperty.call(CHANNEL_LABEL, suffix)) {
    return CHANNEL_LABEL[suffix];
  }
  return humanizeFallbackKey(suffix);
}

/** 结合真实快照通道解析观测项中文名：已知标准量走字典，实例键（如 microphone-2）优先读快照 label */
export function observationLabelFromFacts(suffix: string, facts?: RunFact[]): string {
  if (Object.prototype.hasOwnProperty.call(CHANNEL_LABEL, suffix)) {
    return CHANNEL_LABEL[suffix];
  }
  if (facts && facts.length > 0) {
    for (const f of facts) {
      for (const [key, ch] of Object.entries(f.channels)) {
        if (key === suffix || suffixOf(key) === suffix) {
          if (ch.label && ch.label.trim() && ch.label !== key) {
            return ch.unit ? `${ch.label}（${ch.unit}）` : ch.label;
          }
        }
      }
    }
  }
  return humanizeFallbackKey(suffix);
}

/** 对未命中快照 label 的常见器具通道前缀做可读中文翻译（如 microphone-2 → 测量麦克风 2） */
const PREFIX_LABEL: Record<string, string> = {
  microphone: '测量麦克风',
  speaker: '点声源',
  directional_speaker: '指向性声源',
  body: '刚体球',
  box: '长方体',
  ramp: '斜面',
  spring: '弹簧',
  anchor: '固定支点',
  dynamometer: '弹簧测力计',
  distance_sensor: '测距仪',
  motion_sensor: '运动传感器',
  force: '力源',
  battery: '电源',
  resistor: '电阻',
  rheostat: '滑动变阻器',
  capacitor: '电容',
  inductor: '电感',
  lamp: '灯泡',
  ammeter: '电流表',
  voltmeter: '电压表',
  ac_source: '交流源',
  charge: '带电粒子',
  electric_field: '匀强电场',
  bar_magnet: '条形磁铁',
  probe: '场强探针',
  thermometer: '温度计',
  heat_source: '恒温热源',
  conductor: '导热棒',
  gas_piston: '理想气体活塞缸',
  pulley: '滑轮组',
  laser: '激光光源',
  detector: '光电探测器',
};

function humanizeFallbackKey(raw: string): string {
  const m = raw.match(/^([a-z_]+)-(\d+)$/i);
  if (m) {
    const base = PREFIX_LABEL[m[1]];
    if (base) return `${base} ${m[2]}`;
  }
  if (PREFIX_LABEL[raw]) return PREFIX_LABEL[raw];
  return raw;
}

/** 和 platform/shared/physics.js 全部模块通道后缀对应的可读中文名 */
export const CHANNEL_LABEL: Record<string, string> = {
  // 光学光具座
  v: '像距 v',
  m: '放大率 m',
  imageHeight: '像高',
  blurDiameter: '弥散圆',
  relativeIlluminance: '相对照度',
  screenHasImage: '光屏上有像',
  real: '实像',
  // 电路与电磁
  V: '电压 V',
  I: '电流 I',
  P: '电功率 P',
  E: '电场强度 E',
  B: '磁感应强度 B',
  // 力学与运动传感器 / 滑轮组
  '0': 'X 坐标',
  '1': 'Y 坐标',
  '2': 'Z 坐标',
  v0: 'X 速度',
  v1: 'Y 速度',
  v2: 'Z 速度',
  acceleration: '外力加速度',
  angular: '角速度',
  effort: '实际拉力',
  weight: '物重',
  idealEffort: '理想拉力',
  mechanicalAdvantage: '实际省力倍数',
  // 热学与理想气体
  target: '环境温度',
  Ta: 'A 端温度',
  Tb: 'B 端温度',
  heatFlow: '热流（A→B）',
  pressure: '气体压强',
  internalEnergy: '气体内能',
  temperature: '热力学温度',
  volume: '气体体积',
};
