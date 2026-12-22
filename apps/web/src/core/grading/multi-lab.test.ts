import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildChanges, buildChecks, scoreVariables } from './rules';
import { isOpticsFacts, readingTableMarkdown } from './comparison';
import { observationLabel, observationLabelFromFacts } from './rubric';
import { allowedNumbers, foreignNumbers } from './ai-grade';
import { buildGradingInput } from './build-input';
import { loadRubric } from './rubric';
import type { GradeResult, RunFact } from './types';
import type { LearnerState } from '../contracts';
import GradingPanel, { listGradableChallenges } from '../../components/report/GradingPanel';
import { buildReport, reportScope } from '../../components/report/ReportView';

const CIRCUIT_FACTS: RunFact[] = [
  {
    id: 'R1',
    source: 'capture',
    at: 1,
    kinds: ['battery', 'resistor', 'voltmeter', 'ground'],
    componentCount: 4,
    params: {
      'battery-1': { voltage: 6 },
      'resistor-2': { resistance: 100 },
    },
    channels: {
      'resistor-2:I': { label: '电阻 1 · 电流', value: 0.06, unit: 'A', valid: true },
      'voltmeter-3:V': { label: '电压表 · 电压', value: 6, unit: 'V', valid: true },
    },
    engineError: null,
    metrics: {},
  },
  {
    id: 'R2',
    source: 'capture',
    at: 2,
    kinds: ['battery', 'resistor', 'voltmeter', 'ground'],
    componentCount: 4,
    params: {
      'battery-1': { voltage: 12 },
      'resistor-2': { resistance: 100 },
    },
    channels: {
      'resistor-2:I': { label: '电阻 1 · 电流', value: 0.12, unit: 'A', valid: true },
      'voltmeter-3:V': { label: '电压表 · 电压', value: 12, unit: 'V', valid: true },
    },
    engineError: null,
    metrics: {},
  },
];

const THERMAL_FACTS: RunFact[] = [
  {
    id: 'R1',
    source: 'capture',
    at: 1,
    kinds: ['gas_piston'],
    componentCount: 1,
    params: { 'piston-1': { temperature: 300, volume: 0.024, moles: 1 } },
    channels: {
      'piston-1:pressure': { label: '理想气体活塞缸 · 气体压强', value: 103.93, unit: 'kPa', valid: true },
    },
    engineError: null,
    metrics: {},
  },
  {
    id: 'R2',
    source: 'capture',
    at: 2,
    kinds: ['gas_piston'],
    componentCount: 1,
    params: { 'piston-1': { temperature: 600, volume: 0.024, moles: 1 } },
    channels: {
      'piston-1:pressure': { label: '理想气体活塞缸 · 气体压强', value: 207.86, unit: 'kPa', valid: true },
    },
    engineError: null,
    metrics: {},
  },
];

describe('全五模块评分与报告通用化', () => {
  it('热学与新器具参数纳入 D3 变量控制判定', () => {
    const changes = buildChanges(THERMAL_FACTS, 'thermal');
    expect(changes).toHaveLength(1);
    expect(changes[0].changed).toEqual(['temperature']);
    expect(changes[0].dirty).toBe(false);
    expect(scoreVariables(changes).score).toBe(100);

    // 同时改温度和体积会被判为未控制单一变量
    const dirtyFacts: RunFact[] = [
      THERMAL_FACTS[0],
      {
        ...THERMAL_FACTS[1],
        params: { 'piston-1': { temperature: 600, volume: 0.048, moles: 1 } },
      },
    ];
    const dirtyChanges = buildChanges(dirtyFacts, 'thermal');
    expect(dirtyChanges[0].changed.sort()).toEqual(['temperature', 'volume']);
    expect(dirtyChanges[0].dirty).toBe(true);
    expect(scoreVariables(dirtyChanges).score).toBe(0);
  });

  it('observationLabel 翻译非光学通道名且优先使用快照中文 label', () => {
    expect(observationLabel('I')).toBe('电流 I');
    expect(observationLabel('heatFlow')).toBe('热流（A→B）');
    expect(observationLabel('microphone-2')).toBe('测量麦克风 2');
    const acousticFact: RunFact = {
      id: 'R1',
      source: 'capture',
      at: 0,
      kinds: ['microphone'],
      componentCount: 1,
      params: {},
      channels: {
        'microphone-2': { label: '测量麦克风 2 · 声压', value: 0.25, unit: 'Pa', valid: true },
      },
      engineError: null,
      metrics: {},
    };
    expect(observationLabelFromFacts('microphone-2', [acousticFact])).toBe('测量麦克风 2 · 声压（Pa）');
  });

  it('非光学 buildChecks 与 readingTableMarkdown 动态生成真实通道表与趋势命题', () => {
    expect(isOpticsFacts(CIRCUIT_FACTS)).toBe(false);
    const checks = buildChecks(CIRCUIT_FACTS);
    expect(checks.some((c) => c.claim.includes('电阻 1 · 电流') && c.claim.includes('大'))).toBe(true);
    expect(checks.some((c) => c.claim.includes('0.1200 A') && c.verdict === 'yes')).toBe(true);

    const table = readingTableMarkdown(CIRCUIT_FACTS).join('\n');
    expect(table).toContain('电阻 1 · 电流(A)');
    expect(table).toContain('0.0600');
    expect(table).toContain('0.1200');
    expect(table).not.toContain('物距u');
  });

  it('数字守卫放行非光学通道的引擎读数，不再误杀真实电路/热学评语', () => {
    const learner: LearnerState = {
      stage: 'junior',
      completed: { 'CH-K-E2-05': true },
      runs: [],
      predictions: {},
      reflections: { 'CH-K-E2-05': { text: '电压从 6 V 翻倍到 12 V，电流从 0.06 A 变成 0.12 A。', updatedAt: 10 } },
      misconceptions: {},
    };
    const { input } = buildGradingInput({
      learner,
      challenge: {
        id: 'CH-K-E2-05',
        title: '串联电路',
        brief: '验证串联分压',
        labId: 'circuits',
        knowledgeIds: ['K-E2-05'],
      },
      rubric: loadRubric('CH-K-E2-05'),
      captures: [
        {
          experiment: {
            id: 'e1',
            title: '串联电路',
            mode: '2d',
            goal: '',
            components: [
              { id: 'battery-1', name: '电源', kind: 'battery', params: { voltage: 6 } },
              { id: 'resistor-2', name: '电阻 1', kind: 'resistor', params: { resistance: 100 } },
            ],
            connections: [],
            source: { openedChallenge: 'CH-K-E2-05' },
          } as unknown as never,
          time: 1,
          readings: {
            channels: {
              'resistor-2:I': { label: '电阻 1 · 电流', value: 0.06, unit: 'A', valid: true },
            },
          },
          circuitError: null,
        },
      ],
      seenObservations: ['I'],
      stage: 'junior',
    });
    const allowed = allowedNumbers(input);
    expect(foreignNumbers('R1 测得电流 0.0600 A，与 6 V 电源一致。', allowed)).toEqual([]);
  });

  it('非光学报告动态生成模块标题、模型声明、知识点（ALL_CARDS）、星级理由与动态证据表', () => {
    const learner: LearnerState = {
      stage: 'junior',
      completed: { 'CH-K-E2-05': true },
      runs: [
        {
          challengeId: 'CH-K-E2-05',
          labId: 'circuits',
          params: { voltage: 12, resistance: 100 },
          readings: [{ label: '电阻 1 · 电流', value: 0.12, unit: 'A' }],
          summary: '电阻 1 · 电流 0.12 A',
          rating: 5,
          reason: '验证了串联电流处处相等',
          prediction: { challengeId: 'CH-K-E2-05', chosenIndex: 1, lockedAt: 10 },
          lockedAt: 20,
        },
      ],
      predictions: { 'CH-K-E2-05': { challengeId: 'CH-K-E2-05', chosenIndex: 1, lockedAt: 10 } },
      reflections: { 'CH-K-E2-05': { text: '串联电路里两个电阻的电流完全相等。', updatedAt: 30 } },
      misconceptions: {},
    };

    const circuitGrade: GradeResult = {
      version: 1,
      challengeId: 'CH-K-E2-05',
      total: 85,
      level: 'excellent',
      passed: true,
      dimensions: [
        { key: 'assembly', score: 100, band: 'top', comment: '电路搭好了。', refs: ['R1'], by: 'template' },
      ],
      claims: [],
      summary: '表现优秀',
      by: 'template',
      refused: null,
      evidence: { facts: CIRCUIT_FACTS, changes: [], checks: buildChecks(CIRCUIT_FACTS) },
      at: 40,
    };

    expect(reportScope(learner, circuitGrade).fileSlug).toBe('电路与电流');

    const md = buildReport(learner, '串联电路里两个电阻的电流完全相等。', '串联电路', circuitGrade);
    expect(md).toContain('# 电路与电流 · 学习报告');
    expect(md).toContain('节点电压法');
    expect(md).not.toContain('薄透镜近轴近似');
    expect(md).toContain('★★★★★');
    expect(md).toContain('验证了串联电流处处相等');
    expect(md).toContain('K-E2-05');
    expect(md).toContain('电阻 1 · 电流(A)');
    expect(md).not.toContain('| 物距u |');
  });

  it('GradingPanel 支持多关卡下拉切换，并对非光学事实渲染动态通道表', () => {
    const learner: LearnerState = {
      stage: 'junior',
      completed: { 'CH-O2-01': true, 'CH-K-E2-05': true },
      runs: [
        { challengeId: 'CH-O2-01', labId: 'optics-lens', params: {}, prediction: null, lockedAt: 10 },
        { challengeId: 'CH-K-E2-05', labId: 'circuits', params: {}, prediction: null, lockedAt: 20 },
      ],
      predictions: {},
      reflections: {},
      misconceptions: {},
    };
    const options = listGradableChallenges(learner, []);
    expect(options.map((o) => o.ref.id)).toEqual(['CH-K-E2-05', 'CH-O2-01']);

    const circuitGrade: GradeResult = {
      version: 1,
      challengeId: 'CH-K-E2-05',
      total: 80,
      level: 'good',
      passed: true,
      dimensions: [
        { key: 'assembly', score: 100, band: 'top', comment: '搭好了。', refs: ['R1'], by: 'template' },
      ],
      claims: [],
      summary: '良好',
      by: 'template',
      refused: null,
      evidence: { facts: CIRCUIT_FACTS, changes: [], checks: buildChecks(CIRCUIT_FACTS) },
      at: 50,
    };

    const html = renderToStaticMarkup(
      createElement(GradingPanel, {
        learner,
        challenge: options[0].ref,
        challengeOptions: options,
        onSelectChallenge: () => {},
        grade: circuitGrade,
      }),
    );
    expect(html).toContain('aria-label="切换评分关卡"');
    expect(html).toContain('电阻 1 · 电流 (A)');
    expect(html).not.toContain('<th>物距u</th>');
  });
});
