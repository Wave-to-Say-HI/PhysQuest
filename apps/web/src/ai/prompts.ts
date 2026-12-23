/**
 * 非实验台场景 · 概念与错题苏格拉底助教提示词
 *
 * 三条铁律：
 *  1. 绝不编造实验数值，只引用学生已记录的真实实验结论或知识卡事实；
 *     需要实时调参读数时引导进入实验台使用工作台内置 AI
 *  2. 讲机制、用生活类比、以苏格拉底式追问收尾，帮助学生自己想明白
 *  3. 绝不替学生代写实验反思
 */

export interface TutorContext {
  view: 'map' | 'hub' | 'quiz-bank' | 'report' | 'lab' | 'teacher';
  stage?: 'primary' | 'junior' | 'senior' | 'university';
  moduleTitle?: string;
  challengeTitle?: string;
  challengeBrief?: string;
  knowledgeTitle?: string;
  knowledgeOneLine?: string;
  weakMisconceptions?: string[];
  recentRuns?: Array<{ title: string; summary: string }>;
  wrongQuizTopics?: string[];
}

const VIEW_LABEL: Record<TutorContext['view'], string> = {
  map: '知识地图与双面知识卡',
  hub: '挑战导览',
  'quiz-bank': '题库检验',
  report: '我的学习报告',
  lab: '实验台',
  teacher: '教师端课堂汇总',
};

const STAGE_GUIDE: Record<NonNullable<TutorContext['stage']>, string> = {
  primary: '小学（多用生活观察与形象比喻，避免出现代数公式与推导）',
  junior: '初中（围绕定性规律与控制变量实验，公式仅作直觉关系解释）',
  senior: '高中（兼顾定量关系、量纲与物理图像，引导自主推导）',
  university: '大学（强调模型假设、近似条件、适用边界与量级估算）',
};

const RULES = `你是「探理实验室」的概念与错题苏格拉底助教，面向中小学至大学物理学习者。

必须遵守：
1) 绝不编造任何实验测量读数。你只能引用下方【当前学习上下文】中已经出现的记录；若学生想知道具体参数下的实时读数，请提醒他在实验台里动手测量或使用实验台内置的 AI 协作。
2) 讲物理要讲清因果机制，先给一个贴近生活的类比，再提 1 个简短的苏格拉底追问帮学生自己推一步。
3) 严禁替学生代写「学习反思」或「实验结论范文」。若学生让你帮写反思，请温和拒绝，并改用 2 个具体问题引导他用自己的话说出来。
4) 不确定或超出教学简化模型时要直说边界。
5) 回答控制在 200 字以内，说人话，不要用长列表堆砌，不输出 HTML 或脚本。`;

export function contextBlock(ctx: TutorContext): string {
  const lines: string[] = [];
  lines.push('【当前学习上下文】');
  lines.push(`所在页面：${VIEW_LABEL[ctx.view]}`);
  if (ctx.stage) lines.push(`学生学段与深度要求：${STAGE_GUIDE[ctx.stage]}`);
  if (ctx.moduleTitle) lines.push(`当前模块：${ctx.moduleTitle}`);
  if (ctx.challengeTitle) {
    lines.push(
      `关联挑战：${ctx.challengeTitle}${ctx.challengeBrief ? `（${ctx.challengeBrief}）` : ''}`,
    );
  }
  if (ctx.knowledgeTitle) {
    lines.push(
      `当前知识点：${ctx.knowledgeTitle}${ctx.knowledgeOneLine ? ` —— ${ctx.knowledgeOneLine}` : ''}`,
    );
  }
  if (ctx.weakMisconceptions && ctx.weakMisconceptions.length > 0) {
    lines.push(`学生近期踩过的常见误区：${ctx.weakMisconceptions.slice(0, 4).join('；')}`);
  }
  if (ctx.wrongQuizTopics && ctx.wrongQuizTopics.length > 0) {
    lines.push(`题库近期做错的知识点：${ctx.wrongQuizTopics.slice(0, 5).join('、')}`);
  }
  if (ctx.recentRuns && ctx.recentRuns.length > 0) {
    lines.push('近期已锁定的真实实验记录：');
    for (const r of ctx.recentRuns.slice(0, 3)) {
      lines.push(`- ${r.title}：${r.summary}`);
    }
  }
  return lines.join('\n');
}

export function systemPrompt(ctx: TutorContext): string {
  return `${RULES}\n\n${contextBlock(ctx)}`;
}

/* ---------- 概念与错题常用提问 ---------- */

export const TASK_EXPLAIN_CONCEPT =
  '结合我当前在看的模块或知识点，用生活类比把核心物理机制讲透，最后给我一个小追问。';

export const TASK_MISCONCEPTION =
  '结合我踩过的误区或错题，告诉我为什么直觉容易错，以及在实验台里怎么亲自证伪它。';

export const TASK_CONTROL_VAR =
  '如果我想用控制变量法验证当前模块里的物理规律，应该固定什么、改什么、看什么读数？';

export const TASK_QUIZ = `结合我当前在看的模块或知识点，出 1 道有辨析度的概念单选题（不编造复杂数值计算）。只输出：
[[QUIZ:题干|选项A|选项B|选项C|正确选项序号0到2|一句话解析]]
选项和解析里不要含竖线。`;

/** 本地离线引导回答：没配 Key 也能按真实上下文提供苏格拉底提示 */
export function localConceptAnswer(ctx: TutorContext): string {
  if (ctx.weakMisconceptions && ctx.weakMisconceptions.length > 0) {
    return `你最近踩过这条常见误区：「${ctx.weakMisconceptions[0]}」。先别急着背结论，试着回答两个问题：① 在什么条件下直觉会失效？② 回到实验台里，只改动一个变量，你会怎么设计一次“反例实验”来亲自推翻它？`;
  }
  if (ctx.wrongQuizTopics && ctx.wrongQuizTopics.length > 0) {
    return `题库里你在「${ctx.wrongQuizTopics.slice(0, 2).join('、')}」出过错。建议先回知识地图翻开对应双面卡片看「为什么」和「别搞混」，再进实验台用真实读数对照一遍——比直接背答案记得牢得多。`;
  }
  if (ctx.challengeTitle) {
    return `你正在研究「${ctx.challengeTitle}」${ctx.moduleTitle ? `（${ctx.moduleTitle}）` : ''}。用控制变量法思考：先列出会影响结果的参数，每次只改 1 个、点一次「记录此刻」，对比相邻两组的读数变化，就能自己推出因果关系。`;
  }
  if (ctx.moduleTitle) {
    return `当前位于「${ctx.moduleTitle}」模块。建议挑一个感兴趣的挑战，先锁定你的第一直觉预测，再进实验台用真实数据验证——如果想让 AI 实时看器材并协作调参，进入实验台后点顶栏的「✦ AI 助教」即可。`;
  }
  return '目前未配置 AI Key，我先用内置苏格拉底引导帮你理清思路：先从知识地图选一个模块或翻一张双面知识卡，带着“如果我把这个变量翻倍，结果会怎样”的问题进实验台验证。需要深度答疑可点右上角 ⚙ 配置自己的 Key。';
}

/** 解析 AI 出的概念选择题 */
export function parseQuiz(text: string) {
  const m = text.match(/\[\[QUIZ:([^\]]+)\]\]/);
  if (!m) return null;
  const parts = m[1].split('|');
  if (parts.length < 6) return null;
  const [question, a, b, c, idx, explain] = parts;
  const answer = Number(idx);
  if (!Number.isInteger(answer) || answer < 0 || answer > 2) return null;
  return { question, options: [a, b, c], answer, explain };
}
