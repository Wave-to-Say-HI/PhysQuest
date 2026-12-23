import { describe, expect, it } from 'vitest';
import {
  exportLearner,
  mergeLearner,
  previewImport,
  recordQuizAnswers,
  summarizeQuizHistory,
} from './persistence';
import type { LearnerState, LockedRun } from './contracts';

const emptyState = (): LearnerState => ({
  stage: 'junior',
  completed: {},
  runs: [],
  predictions: {},
  reflections: {},
  misconceptions: {},
});

describe('全模块学习记录导出与导入', () => {
  it('光学旧版 LockedRun 导出后能正常导入', () => {
    const opticsRun: LockedRun = {
      challengeId: 'CH-O2-01',
      params: {
        u: 20,
        f: 10,
        h: 2.5,
        screenX: 20,
        maskTop: false,
        lensDiameter: 6,
        objectShape: 'candle',
      },
      metrics: {
        v: 20,
        m: -1,
        real: true,
        imageHeight: 2.5,
        screenHasImage: true,
        blurDiameter: 0,
        description: '倒立、等大的实像',
      },
      prediction: null,
      lockedAt: 1700000000000,
    };
    const state: LearnerState = { ...emptyState(), runs: [opticsRun], completed: { 'CH-O2-01': true } };
    const json = exportLearner(state);
    const { learner, summary } = previewImport(json, emptyState());
    expect(summary.addedRuns).toBe(1);
    expect(learner.runs[0].metrics?.description).toBe('倒立、等大的实像');
  });

  it('电路、力学、热学、声学等非光学模块的 LockedRun 能无损导出并导入', () => {
    const circuitRun: LockedRun = {
      challengeId: 'CH-K-E2-01',
      labId: 'circuits',
      params: { voltage: 12, resistance: 100 },
      readings: [
        { label: '电阻 1 · 电流', value: 0.12, unit: 'A' },
        { label: '电阻 1 · 电压', value: 12, unit: 'V' },
      ],
      summary: '电流 0.12 A，符合欧姆定律',
      rating: 5,
      reason: '固定电阻后电压翻倍电流也翻倍',
      prediction: { challengeId: 'CH-K-E2-01', chosenIndex: 1, lockedAt: 1700000001000 },
      lockedAt: 1700000002000,
    };
    const thermalRun: LockedRun = {
      challengeId: 'CH-K-T2-01',
      labId: 'thermal',
      params: { temperature: 100, conductivity: 200 },
      readings: [{ label: '导热棒 1 · 热流', value: 200, unit: 'W' }],
      summary: '稳态热流 200 W',
      prediction: null,
      lockedAt: 1700000003000,
    };
    const state: LearnerState = {
      ...emptyState(),
      runs: [circuitRun, thermalRun],
      completed: { 'CH-K-E2-01': true, 'CH-K-T2-01': true },
    };
    const json = exportLearner(state);
    const { learner, summary } = previewImport(json, emptyState());
    expect(summary.addedRuns).toBe(2);
    expect(learner.runs[0].labId).toBe('circuits');
    expect(learner.runs[0].readings?.[0].value).toBe(0.12);
    expect(learner.runs[0].rating).toBe(5);
    expect(learner.runs[0].reason).toBe('固定电阻后电压翻倍电流也翻倍');
    expect(learner.runs[1].labId).toBe('thermal');
    expect(learner.runs[1].summary).toBe('稳态热流 200 W');
  });

  it('会拒绝越界的 rating（必须为 1–5 整数）', () => {
    const badRating = JSON.stringify({
      format: 'physquest.learner',
      version: 1,
      learner: {
        ...emptyState(),
        runs: [
          {
            challengeId: 'CH-K-M2-01',
            labId: 'mechanics',
            params: { mass: 2 },
            rating: 9,
            prediction: null,
            lockedAt: 1700000006000,
          },
        ],
      },
    });
    expect(() => previewImport(badRating, emptyState())).toThrow(/rating/);
  });

  it('会过滤非光学 params 中的原型污染键，并拒绝非法 readings 结构', () => {
    const polluted = JSON.stringify({
      format: 'physquest.learner',
      version: 1,
      learner: {
        ...emptyState(),
        runs: [
          {
            challengeId: 'CH-K-M2-01',
            labId: 'mechanics',
            params: JSON.parse('{"mass":2,"__proto__":{"polluted":true}}'),
            prediction: null,
            lockedAt: 1700000004000,
          },
        ],
      },
    });
    const { learner } = previewImport(polluted, emptyState());
    expect(Object.prototype.hasOwnProperty.call(learner.runs[0].params, '__proto__')).toBe(false);
    expect((learner.runs[0].params as Record<string, unknown>).mass).toBe(2);

    const badReadings = JSON.stringify({
      format: 'physquest.learner',
      version: 1,
      learner: {
        ...emptyState(),
        runs: [
          {
            challengeId: 'CH-K-M2-01',
            labId: 'mechanics',
            params: { mass: 2 },
            readings: [{ label: '速度', value: '不是数字', unit: 'm/s' }],
            prediction: null,
            lockedAt: 1700000005000,
          },
        ],
      },
    });
    expect(() => previewImport(badReadings, emptyState())).toThrow(/readings\[0\]/);
  });

  it('题库作答持久化：仅答错时记入误区，并兼容旧版无 quizHistory 的导入与合并', () => {
    let state = emptyState();
    state = recordQuizAnswers(state, [
      { questionId: 'Q-O2-1', correct: true, misconceptionId: 'MIS-O2-04', at: 1000 },
      { questionId: 'Q-O2-2', correct: false, misconceptionId: 'MIS-O2-04', at: 2000 },
    ]);
    expect(state.misconceptions['MIS-O2-04']).toBe(1);
    expect(summarizeQuizHistory(state)).toEqual({
      answered: 2,
      correct: 1,
      wrongIds: ['Q-O2-2'],
    });

    const exported = exportLearner(state);
    const { learner: imported } = previewImport(exported, emptyState());
    expect(imported.quizHistory?.['Q-O2-2']).toMatchObject({
      correct: false,
      at: 2000,
      misconceptionId: 'MIS-O2-04',
    });

    // 兼容旧版 JSON（无 quizHistory 字段）
    const legacy = JSON.stringify({
      format: 'physquest.learner',
      version: 1,
      learner: emptyState(),
    });
    const { learner: legacyParsed } = previewImport(legacy, emptyState());
    expect(legacyParsed.quizHistory).toBeUndefined();

    // 合并时同一题目取时间戳更新的那条
    const newer = mergeLearner(state, {
      ...emptyState(),
      quizHistory: {
        'Q-O2-2': { correct: true, at: 5000, misconceptionId: 'MIS-O2-04' },
        'Q-O2-1': { correct: false, at: 500 },
      },
    }).learner;
    expect(newer.quizHistory?.['Q-O2-2'].correct).toBe(true);
    expect(newer.quizHistory?.['Q-O2-1'].correct).toBe(true);
  });
});
