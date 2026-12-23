import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { chat, isConfigured, type AIConfig, type ChatMessage } from '../../ai/client';
import {
  localConceptAnswer,
  parseQuiz,
  systemPrompt,
  TASK_CONTROL_VAR,
  TASK_EXPLAIN_CONCEPT,
  TASK_MISCONCEPTION,
  TASK_QUIZ,
  type TutorContext,
} from '../../ai/prompts';

interface Props {
  open: boolean;
  onClose: () => void;
  context: TutorContext;
  onWidthChange?: (w: number) => void;
  /** 由 App 统一持有，顶栏齿轮改成什么样这里就是什么样 */
  config: AIConfig;
}

interface Msg {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
  quiz?: ReturnType<typeof parseQuiz>;
}

const WIDTH_KEY = 'physquest.ai.width.v1';
const MIN_W = 340;
const MAX_W = 760;

const VIEW_BADGE: Record<TutorContext['view'], string> = {
  map: '知识地图',
  hub: '挑战导览',
  'quiz-bank': '题库',
  report: '学习报告',
  lab: '实验台',
  teacher: '教师汇总',
};

export default function AITutor({
  open,
  onClose,
  context,
  onWidthChange,
  config: configProp,
}: Props) {
  const [config, setConfig] = useState<AIConfig>(configProp);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [width, setWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(WIDTH_KEY));
      return Number.isFinite(v) && v >= MIN_W && v <= MAX_W ? v : 420;
    } catch {
      return 420;
    }
  });

  const chatRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);

  const ready = isConfigured(config);

  useEffect(() => {
    setConfig(configProp);
  }, [configProp]);

  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(width));
    } catch {
      /* ignore */
    }
    onWidthChange?.(width);
  }, [width, onWidthChange]);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [msgs, busy, fullscreen]);

  /* ---------- 拖动改宽度 ---------- */
  const onResizeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { startX: e.clientX, startW: width };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const delta = dragRef.current.startX - e.clientX;
    setWidth(Math.max(MIN_W, Math.min(MAX_W, dragRef.current.startW + delta)));
  };
  const onResizeUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
  };

  /* ---------- 全屏 AI ---------- */
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [fullscreen]);

  /* ---------- 对话 ---------- */
  const push = useCallback((m: Omit<Msg, 'id'>) => {
    idRef.current += 1;
    setMsgs((prev) => [...prev, { ...m, id: idRef.current }]);
  }, []);

  const ask = useCallback(
    async (userText: string, opts: { silentUser?: boolean } = {}) => {
      if (!userText.trim() || busy) return;
      if (!opts.silentUser) push({ role: 'user', text: userText });
      setInput('');

      if (!ready) {
        push({ role: 'assistant', text: localConceptAnswer(context) });
        return;
      }

      setBusy(true);
      const history: ChatMessage[] = [
        { role: 'system', content: systemPrompt(context) },
        ...msgs
          .filter((m) => !m.error)
          .slice(-6)
          .map((m) => ({ role: m.role, content: m.text }) as ChatMessage),
        { role: 'user', content: userText },
      ];
      const res = await chat(config, history);
      setBusy(false);

      if (!res.ok) {
        push({
          role: 'assistant',
          text: `${res.error.message}\n${res.error.detail ?? ''}`,
          error: true,
        });
        return;
      }
      const quiz = parseQuiz(res.text);
      const clean = res.text.replace(/\[\[QUIZ:[^\]]+\]\]/g, '').trim();
      push({ role: 'assistant', text: clean || (quiz ? '来试试这道概念辨析题：' : '（没收到有效回复）'), quiz });
    },
    [busy, config, context, msgs, push, ready],
  );

  const presets = useMemo(
    () => [
      { label: '讲透当前概念', task: TASK_EXPLAIN_CONCEPT },
      { label: '拆解我踩过的误区', task: TASK_MISCONCEPTION },
      { label: '怎么设计对照实验', task: TASK_CONTROL_VAR },
      { label: '考我一道概念题', task: TASK_QUIZ },
    ],
    [],
  );

  const ctxSummary = [
    `当前：${VIEW_BADGE[context.view]}`,
    context.moduleTitle,
    context.challengeTitle ?? context.knowledgeTitle,
  ]
    .filter(Boolean)
    .join(' · ');

  /* ---------- 共用的聊天主体 ---------- */
  const chatBody = (variant: 'dock' | 'full') => (
    <>
      <div className="ai-ctx">
        <span>{ctxSummary}</span>
        {(context.weakMisconceptions?.length ?? 0) > 0 && (
          <span className="ctx-warn">
            {' '}· 近期误区 {context.weakMisconceptions!.length} 条
          </span>
        )}
      </div>

      <div className={`ai-chat ${variant === 'full' ? 'ai-chat-full' : ''}`} ref={chatRef}>
        {msgs.length === 0 && (
          <div className="msg assistant">
            <div className="who">概念与错题助教</div>
            我是苏格拉底式物理助教，负责帮你理清概念、拆解误区和错题（不代算物理、不代写反思）。
            {ready
              ? '有什么想不通的概念，直接问我；如果需要基于实时器具调参，进入实验台点顶栏「✦ AI 助教」即可。'
              : '现在还没有接 AI，我先用内置引导回答你。想要深入答疑，点右上角 ⚙ 配一下 Key。'}
          </div>
        )}

        {msgs.map((m) => (
          <div key={m.id} className={`msg ${m.role} ${m.error ? 'error' : ''}`}>
            {m.role === 'assistant' && <div className="who">概念助教</div>}
            <div style={m.error ? { color: 'var(--red)' } : undefined}>{m.text}</div>

            {m.quiz && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 13.5, marginBottom: 8 }}>{m.quiz.question}</div>
                {m.quiz.options.map((opt, i) => (
                  <button
                    key={i}
                    className="opt"
                    style={{ fontSize: 13.5, padding: '10px 13px' }}
                    onClick={() => {
                      const right = i === m.quiz!.answer;
                      push({
                        role: 'assistant',
                        text: `${right ? '答对了。' : `不对，正确答案是 ${String.fromCharCode(
                          65 + m.quiz!.answer,
                        )}。`}${m.quiz!.explain}`,
                      });
                    }}
                  >
                    <span className="mark">{String.fromCharCode(65 + i)}</span>
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div className="msg assistant">
            <div className="who">概念助教</div>
            <span className="typing">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
      </div>

      <div className="ai-presets">
        {presets.map((p) => (
          <button key={p.label} onClick={() => ask(p.task)} disabled={busy}>
            {p.label}
          </button>
        ))}
      </div>

      <div className="ai-input">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              ask(input);
            }
          }}
          placeholder={ready ? '问一个物理概念或错题…（Enter 发送）' : '未接 AI，先用内置苏格拉底引导回答'}
        />
        <button onClick={() => ask(input)} disabled={busy || !input.trim()} title="发送">
          ↑
        </button>
      </div>
    </>
  );

  if (!open) return null;

  /* ================= 全屏模式 ================= */
  if (fullscreen) {
    return createPortal(
      <div className="ai-fullscreen" role="dialog" aria-label="概念与错题助教 全屏">
        <div className="ai-full-head">
          <span style={{ fontSize: 18 }}>✦</span>
          <span className="t">概念与错题助教</span>
          <span className={`badge ${ready ? 'on' : 'off'}`}>{ready ? '已连接' : '离线引导'}</span>
          <span className="spacer" />
          <button onClick={() => setFullscreen(false)} title="退出全屏（Esc）">
            ⤡ 退出全屏
          </button>
        </div>
        <div className="ai-full-body">{chatBody('full')}</div>
      </div>,
      document.body,
    );
  }

  /* ================= 侧栏（可调宽度） ================= */
  return (
    <>
      <div
        className="ai-resizer"
        style={{ right: width - 4 }}
        onPointerDown={onResizeDown}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeUp}
        onPointerCancel={onResizeUp}
        onDoubleClick={() => setWidth(420)}
        role="separator"
        aria-orientation="vertical"
        aria-label="拖动调整 AI 侧栏宽度"
        title="拖动调宽度 · 双击复原"
      />

      <aside className="ai-dock open" style={{ width }} aria-label="概念与错题助教">
        <div className="ai-head">
          <span style={{ fontSize: 17 }}>✦</span>
          <span className="t">概念与错题助教</span>
          <span className={`badge ${ready ? 'on' : 'off'}`}>{ready ? '已连接' : '离线引导'}</span>
          <span className="spacer" />
          <button onClick={() => setFullscreen(true)} title="全屏">
            ⤢
          </button>
          <button onClick={onClose} title="收起">
            ×
          </button>
        </div>

        {chatBody('dock')}
      </aside>
    </>
  );
}
