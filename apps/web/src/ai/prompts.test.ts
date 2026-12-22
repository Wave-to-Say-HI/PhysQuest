import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { contextBlock, localConceptAnswer, parseQuiz, systemPrompt, type TutorContext } from './prompts';
import AITutor from '../components/ai-tutor/AITutor';

const CIRCUIT_CTX: TutorContext = {
  view: 'quiz-bank',
  moduleTitle: '电路与电流',
  challengeTitle: '串联电路',
  challengeBrief: '验证串联电流处处相等',
  knowledgeTitle: '串联电路',
  knowledgeOneLine: '串联电路电流处处相等，总电压等于各分电压之和。',
  weakMisconceptions: ['串联电路里，靠近电源正极的灯泡更亮。'],
  recentRuns: [{ title: '串联电路', summary: '电阻 1 · 电流 0.03 A' }],
  wrongQuizTopics: ['串联电路'],
};

describe('概念与错题苏格拉底助教（去除旧光学写死状态）', () => {
  it('contextBlock 与 systemPrompt 反映真实模块上下文，不含光学 u/f/光屏 假读数或 [[ACTION]]', () => {
    const ctx = contextBlock(CIRCUIT_CTX);
    const sys = systemPrompt(CIRCUIT_CTX);
    expect(ctx).toContain('电路与电流');
    expect(ctx).toContain('串联电路');
    expect(ctx).toContain('靠近电源正极的灯泡更亮');
    expect(ctx).not.toContain('物距 u');
    expect(ctx).not.toContain('光屏');
    expect(sys).not.toContain('[[ACTION:');
    expect(sys).toContain('苏格拉底');
    expect(sys).toContain('严禁替学生代写');
  });

  it('localConceptAnswer 离线兜底按真实误区/错题引导，不再复读凸透镜公式', () => {
    const reply = localConceptAnswer(CIRCUIT_CTX);
    expect(reply).toContain('靠近电源正极的灯泡更亮');
    expect(reply).not.toContain('u =');
    expect(reply).not.toContain('光屏');

    const mapReply = localConceptAnswer({ view: 'map' });
    expect(mapReply).toContain('知识地图');
    expect(mapReply).not.toContain('焦距');
  });

  it('parseQuiz 能解析合法概念题并拒绝畸形格式', () => {
    const q = parseQuiz('[[QUIZ:串联电流谁大?|前大|一样大|后大|1|串联只有一条路径]]');
    expect(q).toEqual({
      question: '串联电流谁大?',
      options: ['前大', '一样大', '后大'],
      answer: 1,
      explain: '串联只有一条路径',
    });
    expect(parseQuiz('普通回答')).toBeNull();
    expect(parseQuiz('[[QUIZ:题|A|B|C|9|错]]')).toBeNull();
  });

  it('AITutor 渲染概念与错题助教上下文，不出现旧光学状态条', () => {
    const html = renderToStaticMarkup(
      createElement(AITutor, {
        open: true,
        onClose: () => {},
        context: CIRCUIT_CTX,
        config: { endpoint: '', model: '', apiKey: '', connection: 'launcher' },
      }),
    );
    expect(html).toContain('概念与错题助教');
    expect(html).toContain('电路与电流');
    expect(html).toContain('近期误区 1 条');
    expect(html).not.toContain('u = 30');
    expect(html).not.toContain('光屏清晰');
  });
});
