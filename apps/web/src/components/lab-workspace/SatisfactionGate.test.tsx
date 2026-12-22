import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SatisfactionGate from './SatisfactionGate';
import type { Challenge } from '../../core/contracts';

const CIRCUIT_CHALLENGE: Challenge = {
  id: 'CH-K-E2-05',
  labId: 'circuits',
  title: '串联电路',
  brief: '验证串联电路电流相等、总电压等于各电阻电压之和。',
  hint: '',
  winCondition: { metric: 'm', op: '<', value: 0 },
  multiAnswer: true,
  knowledgeIds: ['K-E2-05'],
  misconceptionIds: ['MIS-E1-01'],
  demoScriptId: '',
  difficulty: 'beginner',
  prediction: {
    prompt: '100 Ω 和 300 Ω 串联，谁电流大？',
    options: ['100 Ω 电流更大', '两个电阻电流完全相等', '电压各分一半'],
    answerIndex: 1,
    explanation: '串联只有一条路径，电流处处相等。',
  },
};

describe('SatisfactionGate 预测 vs 实测揭晓', () => {
  it('展示本关真实读数并在猜错时高亮「被实验推翻」与物理解析', () => {
    const html = renderToStaticMarkup(
      createElement(SatisfactionGate, {
        challenge: CIRCUIT_CHALLENGE,
        actualSummary: '电阻 1 · 电流 0.03 A，电阻 2 · 电流 0.03 A',
        actualReadings: [
          { label: '电阻 1 · 电流', value: 0.03, unit: 'A' },
          { label: '电阻 2 · 电流', value: 0.03, unit: 'A' },
        ],
        prediction: { challengeId: 'CH-K-E2-05', chosenIndex: 0, lockedAt: 100 },
        captureCount: 2,
        onCancel: () => {},
        onConfirm: () => {},
      }),
    );

    expect(html).toContain('本关已采 2 组');
    expect(html).toContain('0.03 A');
    expect(html).toContain('被实验推翻');
    expect(html).toContain('box miss');
    expect(html).toContain('100 Ω 电流更大');
    expect(html).toContain('两个电阻电流完全相等');
    expect(html).toContain('串联只有一条路径，电流处处相等');
    expect(html).not.toContain('倒立');
  });

  it('猜中时高亮 hit 状态', () => {
    const html = renderToStaticMarkup(
      createElement(SatisfactionGate, {
        challenge: CIRCUIT_CHALLENGE,
        actualSummary: '电阻 1 · 电流 0.03 A',
        prediction: { challengeId: 'CH-K-E2-05', chosenIndex: 1, lockedAt: 100 },
        captureCount: 1,
        onCancel: () => {},
        onConfirm: () => {},
      }),
    );

    expect(html).toContain('猜中了');
    expect(html).toContain('box hit');
  });
});
