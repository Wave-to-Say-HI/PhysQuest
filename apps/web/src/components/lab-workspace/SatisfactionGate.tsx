import { useState } from 'react';
import type { Challenge, PredictionRecord } from '../../core/contracts';
import type { SnapshotReading } from '../../core/run-snapshot';
import { ALL_CARDS, MISCONCEPTIONS } from '../../data/content';

export interface SatisfactionConfirm {
  rating: number;
  reason: string;
}

interface Props {
  challenge: Challenge;
  /** 按当前模块真实引擎快照生成的实测结果摘要 */
  actualSummary: string;
  /** 本关真实引擎通道读数（可选） */
  actualReadings?: SnapshotReading[];
  /** 学生当初锁定的预测（用于同屏揭晓猜中还是被推翻） */
  prediction?: PredictionRecord | null;
  /** 本关已记录的快照组数 */
  captureCount?: number;
  onCancel: () => void;
  onConfirm: (meta: SatisfactionConfirm) => void;
  /** 锁定（不再强制跳题库，只记录一组参数） */
  onGoQuiz?: () => void;
}

/** 满意度闸门：同屏对比「当初的预测 vs 实测结果」，并持久化自评星级与选参理由。 */
export default function SatisfactionGate({
  challenge,
  actualSummary,
  actualReadings = [],
  prediction = null,
  captureCount = 0,
  onCancel,
  onConfirm,
}: Props) {
  const [score, setScore] = useState(3);
  const [reason, setReason] = useState('');

  const cards = challenge.knowledgeIds
    .map((id) => ALL_CARDS.find((k) => k.id === id))
    .filter(Boolean);
  const mis = challenge.misconceptionIds
    .map((id) => MISCONCEPTIONS.find((m) => m.id === id))
    .filter(Boolean);

  const q = challenge.prediction;
  const guessedText =
    prediction && q?.options[prediction.chosenIndex] !== undefined
      ? q.options[prediction.chosenIndex]
      : null;
  const answerText = q?.options[q.answerIndex] ?? null;
  const hitPrediction =
    prediction !== null && q !== undefined && prediction.chosenIndex === q.answerIndex;

  return (
    <div className="overlay">
      <div className="modal">
        <h3>这组参数，你自己满意吗？</h3>
        <p className="sub">
          锁定之后才算完成这次探索。锁定后系统会记下这组参数、实测读数以及你的评分与理由——
          <b>不会强制你去做题</b>，想去的时候从顶栏进题库就行。
        </p>

        {/* ===== 实测结果（严格取自本关真实快照） ===== */}
        <div className="sat-actual">
          <div className="k">
            现在这组参数的实测结果{captureCount > 0 ? `（本关已采 ${captureCount} 组）` : ''}
          </div>
          <div className="v">{actualSummary}</div>
          {actualReadings.length > 0 && (
            <div className="sat-readings">
              {actualReadings.slice(0, 6).map((r, i) => (
                <span className="run-chip" key={`${r.label}-${i}`}>
                  {r.label} {Number(r.value.toFixed(3))}
                  {r.unit ? ` ${r.unit}` : ''}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* ===== 先猜揭晓：把“被推翻的那一下”真正还给学生 ===== */}
        {guessedText && answerText ? (
          <div className="compare sat-reveal">
            <div className={`box ${hitPrediction ? 'hit' : 'miss'}`}>
              <div className="k">
                你当初锁死的预测 · {hitPrediction ? '✓ 猜中了' : '✗ 被实验推翻'}
              </div>
              <div className="v">{guessedText}</div>
            </div>
            <div className="box">
              <div className="k">本关物理结论</div>
              <div className="v">{answerText}</div>
              {q.explanation && <p className="sat-explain">{q.explanation}</p>}
            </div>
          </div>
        ) : (
          <div className="compare">
            <div className="box">
              <div className="k">调到什么程度算好</div>
              <div className="v" style={{ fontSize: 13.5, fontWeight: 400 }}>
                由你自己判断。可以多改几次参数点「记录此刻」做对比再锁定。
              </div>
            </div>
            <div className="box">
              <div className="k">实验要点提示</div>
              <div className="v" style={{ fontSize: 13.5, fontWeight: 400 }}>
                {challenge.brief}
              </div>
            </div>
          </div>
        )}

        <div style={{ marginTop: 18 }}>
          <div style={{ fontSize: 13, color: 'var(--label-2)', marginBottom: 6 }}>
            你给自己这次的探索打几分？
          </div>
          <div className="preset-row" style={{ marginBottom: 14 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setScore(n)}
                style={
                  score === n ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined
                }
              >
                {'★'.repeat(n)}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 13, color: 'var(--label-2)', marginBottom: 6 }}>
            用一句话说说你为什么选这组参数（可以不写，写了会保存并写进学习报告）
          </div>
          <textarea
            className="refl"
            style={{ minHeight: 82 }}
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            placeholder="例如：我固定其他条件只改了一个变量，对比两组读数后确认了规律和当初猜的不一样……"
          />
        </div>

        {cards.length > 0 && (
          <details style={{ marginTop: 16, fontSize: 13, color: 'var(--label-2)' }}>
            <summary style={{ cursor: 'pointer', color: 'var(--accent)' }}>
              这次挑战涉及 {cards.length} 个知识点 / {mis.length} 个常见误区
            </summary>
            <ul style={{ margin: '10px 0 0 18px' }}>
              {cards.map((c) => (
                <li key={c!.id} style={{ marginBottom: 4 }}>
                  <b style={{ color: '#cfe0ff' }}>{c!.title}</b> —— {c!.oneLine}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="modal-actions">
          <button className="btn-ghost" onClick={onCancel}>
            回去再调调
          </button>
          <button
            className="btn-primary"
            onClick={() => onConfirm({ rating: score, reason: reason.trim() })}
          >
            锁定这组参数 →
          </button>
        </div>
      </div>
    </div>
  );
}
