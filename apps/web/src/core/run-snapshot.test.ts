import { describe, expect, it } from 'vitest';
import type { CaptureSnapshot } from '../components/free-build/ImmersiveLab';
import type { Challenge } from './contracts';
import { DEFAULT_LENS_PARAMS } from './contracts';
import { solve } from '../labs/optics-lens/engine';
import {
  buildLockedRunFromSnapshot,
  capturesCountForChallenge,
  describeActualResult,
  latestSnapshotForChallenge,
} from './run-snapshot';

function makeSnap(challengeId: string, overrides: Partial<CaptureSnapshot> = {}): CaptureSnapshot {
  return {
    experiment: {
      id: `exp-${challengeId}`,
      title: `实验 ${challengeId}`,
      mode: '2d',
      goal: '测试',
      components: [
        { id: 'res-1', name: '电阻 1', kind: 'resistor', params: { resistance: 200 } },
      ],
      connections: [],
      ...((overrides.experiment as Record<string, unknown>) ?? {}),
      source: { openedChallenge: challengeId },
    } as unknown as CaptureSnapshot['experiment'],
    time: overrides.time ?? 1.5,
    readings: overrides.readings ?? {
      channels: {
        'res-1:I': { label: '电阻 1 · 电流', value: 0.06, unit: 'A', valid: true },
        'res-1:V': { label: '电阻 1 · 电压', value: 12, unit: 'V', valid: true },
      },
    },
    circuitError: overrides.circuitError ?? null,
  };
}

const CIRCUIT_CH: Challenge = {
  id: 'CH-K-E2-05',
  labId: 'circuits',
  title: '串联电路',
  brief: '验证串联分压',
  hint: '',
  winCondition: { metric: 'm', op: '<', value: 0 },
  multiAnswer: true,
  knowledgeIds: ['K-E2-05'],
  misconceptionIds: ['MIS-E1-01'],
  demoScriptId: '',
  difficulty: 'beginner',
  prediction: {
    prompt: '串联两电阻电流谁大？',
    options: ['前面大', '一样大', '后面大'],
    answerIndex: 1,
    explanation: '串联只有一条通路，电流处处相等。',
  },
};

const OPTICS_CH: Challenge = {
  ...CIRCUIT_CH,
  id: 'CH-O2-01',
  labId: 'optics-lens',
  title: '让像和蜡烛一样大',
};

describe('run-snapshot：按挑战严格匹配快照与构造 LockedRun', () => {
  it('latestSnapshotForChallenge 不会串用其他挑战的快照', () => {
    const otherSnap = makeSnap('CH-K-M1-01');
    const mineSnap = makeSnap('CH-K-E2-05', { time: 2.0 });
    expect(latestSnapshotForChallenge([otherSnap], 'CH-K-E2-05')).toBeNull();
    expect(latestSnapshotForChallenge([otherSnap, mineSnap], 'CH-K-E2-05')).toBe(mineSnap);
    expect(capturesCountForChallenge([otherSnap, mineSnap, makeSnap('CH-K-E2-05')], 'CH-K-E2-05')).toBe(2);
  });

  it('非光学锁定没有本关快照时绝不污染旧光学结论', () => {
    const run = buildLockedRunFromSnapshot({
      challenge: CIRCUIT_CH,
      snapshot: null,
      prediction: { challengeId: 'CH-K-E2-05', chosenIndex: 0, lockedAt: 10 },
      rating: 4,
      reason: '先试了一组，再回来补记录',
      fallbackParams: DEFAULT_LENS_PARAMS,
      fallbackMetrics: solve(DEFAULT_LENS_PARAMS),
      now: 1000,
    });
    expect(run.metrics).toBeUndefined();
    expect(run.summary).toContain('没有采到本关读数');
    expect(run.summary).not.toContain('实像');
    expect(run.rating).toBe(4);
    expect(run.reason).toBe('先试了一组，再回来补记录');
  });

  it('非光学锁定有本关快照时记录真实参数、读数、星级和理由', () => {
    const snap = makeSnap('CH-K-E2-05');
    const run = buildLockedRunFromSnapshot({
      challenge: CIRCUIT_CH,
      snapshot: snap,
      prediction: { challengeId: 'CH-K-E2-05', chosenIndex: 1, lockedAt: 10 },
      rating: 5,
      reason: '  两个电阻电流完全一致  ',
      now: 2000,
    });
    expect(run.params).toEqual({ resistance: 200 });
    expect(run.readings).toHaveLength(2);
    expect(run.summary).toContain('0.06 A');
    expect(run.rating).toBe(5);
    expect(run.reason).toBe('两个电阻电流完全一致');
  });

  it('凸透镜光具座快照会用真实 lens_bench 参数解出度量，而非沿用默认 u=30', () => {
    const lensSnap = makeSnap('CH-O2-01', {
      experiment: {
        id: 'exp-o',
        title: '光具座',
        mode: '2d',
        goal: '',
        components: [
          {
            id: 'bench-1',
            name: '凸透镜光具座',
            kind: 'lens_bench',
            params: { u: 20, f: 10, h: 2.5, screenX: 20, lensDiameter: 6, maskTop: 0, objectShape: 2 },
          },
        ],
        connections: [],
      },
      readings: { channels: {} },
    });
    const run = buildLockedRunFromSnapshot({
      challenge: OPTICS_CH,
      snapshot: lensSnap,
      prediction: null,
      rating: 5,
      reason: 'u=2f=20 时成等大实像',
      now: 3000,
    });
    expect(run.metrics?.v).toBeCloseTo(20, 3);
    expect(run.metrics?.m).toBeCloseTo(-1, 3);
    expect(run.summary).toContain('等大');
    expect(describeActualResult(OPTICS_CH, lensSnap)).toContain('等大');
  });

  it('describeActualResult 对非光学无快照时提示采集而非返回光学描述', () => {
    const text = describeActualResult(CIRCUIT_CH, null, solve(DEFAULT_LENS_PARAMS));
    expect(text).toContain('记录此刻');
    expect(text).not.toContain('实像');
  });
});
