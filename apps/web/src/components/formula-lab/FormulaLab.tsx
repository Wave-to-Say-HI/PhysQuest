import { useEffect, useId, useMemo, useState } from 'react';
import type { DiagramLabSpec, FormulaLabSpec, LabInputSpec, LabSpec } from './labData';
import { labById } from './labData';
import { safeEval } from './safeEval';
import {
  POS_MAX,
  SCALE_TITLE,
  clamp,
  formatNumber,
  fromPos,
  numText,
  scaleKind,
  toPos,
} from './sliderScale';
import {
  formatComparisonDelta,
  sampleTrendSeries,
  splitFiniteSegments,
} from './trendCurve';

/**
 * 公式实验室
 *
 * 两种条目，一套组件：
 *   formula —— 左边调参数、右边实时出数（78 条）
 *   diagram —— 没有可算的单一数字，只讲「画什么 / 标什么 / 看什么」（19 条）
 *
 * 设计上守的两条：
 *   ① 数字是从表达式**算**出来的，不是写死的。所以参数一动，结果立刻变，
 *      学生能看见「我把 k 调大一倍，声压就大一倍」这种比例关系。
 *   ② 表达式是**数据**，走 safeEval 的白名单沙箱（见 safeEval.ts），
 *      算不出来就显示「—」，绝不把 Infinity / NaN 印在屏幕上装成答案。
 */

interface Props {
  /** 知识点 id，用来从 formula-lab.json 里取 */
  knowledgeId: string;
  /** 关闭（如果放在弹层里） */
  onClose?: () => void;
}

/* ============================================================
   滑杆刻度 & 数字格式在 sliderScale.ts（纯函数，单独有 test）
   ============================================================ */
/** 输入框里现在这串字，是不是一个能用的数（空串算「还没输完」，不算错） */
function badText(inp: LabInputSpec, raw: string | undefined): boolean {
  const t = (raw ?? '').trim();
  if (t === '') return false;
  const n = Number(t);
  if (!Number.isFinite(n)) return true;
  return n < inp.min || n > inp.max;
}

function initialValues(spec: LabSpec): Record<string, number> {
  const out: Record<string, number> = {};
  if (spec.kind !== 'formula') return out;
  for (const inp of spec.inputs) {
    const d = Number.isFinite(inp.default) ? inp.default : inp.min;
    out[inp.key] = clamp(d, inp.min, inp.max);
  }
  return out;
}

/* ============================================================
   组件
   ============================================================ */

export default function FormulaLab({ knowledgeId, onClose }: Props) {
  const spec = labById(knowledgeId);

  if (!spec) {
    return (
      <div className="formula-lab">
        <div className="fl-empty">
          这一条还没有公式实验室（{knowledgeId || '未知知识点'}）。
        </div>
        {onClose && (
          <div className="fl-actions">
            <button className="btn-ghost" onClick={onClose}>
              关闭
            </button>
          </div>
        )}
      </div>
    );
  }

  // 换知识点时靠 key 重挂载，参数自动回到默认值，不用写同步逻辑
  return <LabBody key={knowledgeId} spec={spec} onClose={onClose} />;
}

function LabBody({ spec, onClose }: { spec: LabSpec; onClose?: () => void }) {
  const uid = useId();
  const initial = useMemo(() => initialValues(spec), [spec]);
  const [values, setValues] = useState<Record<string, number>>(initial);
  const [texts, setTexts] = useState<Record<string, string>>(() => {
    const t: Record<string, string> = {};
    for (const k of Object.keys(initial)) t[k] = numText(initial[k]);
    return t;
  });
  const [baseline, setBaseline] = useState<{
    values: Record<string, number>;
    results: Record<string, number | null>;
  } | null>(null);
  const [trendInputKey, setTrendInputKey] = useState<string>(
    spec.kind === 'formula' ? (spec.inputs[0]?.key ?? '') : '',
  );
  const [trendOutputKey, setTrendOutputKey] = useState<string>(
    spec.kind === 'formula' ? (spec.outputs[0]?.key ?? '') : '',
  );

  const results = useMemo(() => {
    if (spec.kind !== 'formula') return [];
    return spec.outputs.map((o) => ({ ...o, value: safeEval(o.expr, values) }));
    // values 里任何一个键变都要重算
  }, [spec, values]);

  const activeTrendInput = useMemo(() => {
    if (spec.kind !== 'formula') return null;
    return spec.inputs.find((i) => i.key === trendInputKey) ?? spec.inputs[0] ?? null;
  }, [spec, trendInputKey]);

  const activeTrendOutput = useMemo(() => {
    if (spec.kind !== 'formula') return null;
    return spec.outputs.find((o) => o.key === trendOutputKey) ?? spec.outputs[0] ?? null;
  }, [spec, trendOutputKey]);

  const trendPoints = useMemo(() => {
    if (!activeTrendInput || !activeTrendOutput) return [];
    return sampleTrendSeries(activeTrendInput, activeTrendOutput.expr, values, 40);
  }, [activeTrendInput, activeTrendOutput, values]);

  const isFormula = spec.kind === 'formula';

  // Esc 关掉这一层（外层弹层自己没有监听 Esc，所以不会一起关）
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const reset = () => {
    setValues(initial);
    const t: Record<string, string> = {};
    for (const k of Object.keys(initial)) t[k] = numText(initial[k]);
    setTexts(t);
  };

  const lockBaseline = () => {
    const resMap: Record<string, number | null> = {};
    results.forEach((r) => {
      resMap[r.key] = r.value;
    });
    setBaseline({ values: { ...values }, results: resMap });
  };

  const onType = (inp: LabInputSpec, raw: string) => {
    setTexts((prev) => ({ ...prev, [inp.key]: raw }));
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n)) return;
    // 边打字边算，但不把输入框里的字回写（否则输 "0.0" 会被吃掉）
    setValues((prev) => ({ ...prev, [inp.key]: clamp(n, inp.min, inp.max) }));
  };

  /** 失焦时收口：把越界 / 半截的输入拉回合法值，并回写成人能读的数字 */
  const onCommit = (inp: LabInputSpec) => {
    const raw = (texts[inp.key] ?? '').trim();
    const n = raw === '' ? NaN : Number(raw);
    const v = Number.isFinite(n) ? clamp(n, inp.min, inp.max) : (values[inp.key] ?? inp.default);
    setValues((prev) => ({ ...prev, [inp.key]: v }));
    setTexts((prev) => ({ ...prev, [inp.key]: numText(v) }));
  };

  const onSlide = (inp: LabInputSpec, pos: number) => {
    const v = fromPos(pos, inp);
    setValues((prev) => ({ ...prev, [inp.key]: v }));
    setTexts((prev) => ({ ...prev, [inp.key]: numText(v) }));
  };

  return (
    <div className="formula-lab">
      <header className="fl-head">
        <div className="fl-head-top">
          <span className="eyebrow">Formula Lab · 公式实验室</span>
          <span className={`badge ${isFormula ? 'on' : 'off'}`}>
            {isFormula ? '可算' : '只能示意'}
          </span>
        </div>
        <h3>{spec.title}</h3>
        {isFormula && spec.formula && (
          <div className="fl-formula" title="这一条在讲的关系">
            {spec.formula}
          </div>
        )}
      </header>

      {spec.kind === 'formula' ? (
        <>
          <div className="fl-body">
            {/* ---------- 左：参数 ---------- */}
            <section className="fl-pane">
              <div className="fl-pane-title">调这些参数</div>
              {spec.inputs.map((inp) => {
                const pos = Math.round(toPos(values[inp.key] ?? inp.default, inp));
                const id = `${uid}-${inp.key}`;
                return (
                  <div className="fl-row" key={inp.key}>
                    <div className="fl-row-head">
                      <label className="fl-name" htmlFor={`${id}-num`}>
                        {inp.label}
                      </label>
                      <span className="fl-sym" title="表达式里用的符号">
                        {inp.key}
                      </span>
                    </div>

                    <div className="fl-input-line">
                      <input
                        id={`${id}-num`}
                        className={`fl-num ${badText(inp, texts[inp.key]) ? 'bad' : ''}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={badText(inp, texts[inp.key])}
                        value={texts[inp.key] ?? ''}
                        onChange={(e) => onType(inp, e.target.value)}
                        onBlur={() => onCommit(inp)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                      />
                      {inp.unit ? <span className="fl-unit">{inp.unit}</span> : null}
                    </div>

                    <input
                      className="fl-range"
                      type="range"
                      min={0}
                      max={POS_MAX}
                      step={1}
                      value={pos}
                      aria-label={`${inp.label} 滑杆`}
                      data-scale={scaleKind(inp)}
                      title={SCALE_TITLE[scaleKind(inp)]}
                      onChange={(e) => onSlide(inp, Number(e.target.value))}
                    />
                    <div className="fl-range-ends">
                      <span>{formatNumber(inp.min)}</span>
                      <span>{formatNumber(inp.max)}</span>
                    </div>
                  </div>
                );
              })}
            </section>

            {/* ---------- 右：结果 ---------- */}
            <section className="fl-pane fl-out-pane">
              <div className="fl-pane-title fl-out-pane-head">
                <span>算出来的数</span>
                <span className="fl-baseline-btns">
                  <button className="btn-ghost btn-small" onClick={lockBaseline}>
                    {baseline ? '更新 A 组对照' : '设为 A 组对照'}
                  </button>
                  {baseline && (
                    <button className="btn-ghost btn-small" onClick={() => setBaseline(null)}>
                      清除 A 组
                    </button>
                  )}
                </span>
              </div>
              {baseline && (
                <div className="fl-baseline-bar">
                  A 组参数：
                  {spec.inputs
                    .map((inp) => `${inp.key}=${formatNumber(baseline.values[inp.key] ?? inp.default)}`)
                    .join('，')}
                </div>
              )}
              {results.map((r) => {
                const baseVal = baseline ? (baseline.results[r.key] ?? null) : null;
                return (
                  <div className={`fl-out ${r.value === null ? 'bad' : ''}`} key={r.key}>
                    <div className="fl-out-top">
                      <span className="fl-out-label">{r.label}</span>
                      <span className="fl-sym">{r.key}</span>
                    </div>
                    <div className="fl-out-value">
                      {r.value === null ? (
                        <span className="fl-dash">—</span>
                      ) : (
                        <>
                          {formatNumber(r.value)}
                          {r.unit ? <span className="fl-out-unit">{r.unit}</span> : null}
                        </>
                      )}
                    </div>
                    {baseline && (
                      <div className="fl-compare-row">
                        <span>
                          A 组：{baseVal === null ? '—' : formatNumber(baseVal)}
                          {baseVal !== null && r.unit ? ` ${r.unit}` : ''}
                        </span>
                        <b>{formatComparisonDelta(r.value, baseVal)}</b>
                      </div>
                    )}
                    <div className="fl-out-expr">{r.expr}</div>
                    {r.value === null && (
                      <div className="fl-out-hint">
                        这组参数算不出来：可能除以了零，或结果超出了这个模型的范围
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          </div>

          {activeTrendInput && activeTrendOutput && (
            <TrendCurveCard
              inputs={spec.inputs}
              outputs={spec.outputs}
              activeInput={activeTrendInput}
              activeOutput={activeTrendOutput}
              points={trendPoints}
              currentX={values[activeTrendInput.key] ?? activeTrendInput.default}
              currentY={
                results.find((r) => r.key === activeTrendOutput.key)?.value ?? null
              }
              onPickInput={setTrendInputKey}
              onPickOutput={setTrendOutputKey}
            />
          )}

          <div className="fl-notes">
            <div className="fl-note warn">
              <span className="fl-k">模型边界</span>
              <p>{spec.note}</p>
            </div>
            {spec.example && (
              <div className="fl-note">
                <span className="fl-k">举个例子</span>
                <p>{spec.example}</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <DiagramBody spec={spec} />
      )}

      <div className="fl-actions">
        {isFormula && (
          <button className="btn-ghost btn-small" onClick={reset}>
            恢复默认值
          </button>
        )}
        {onClose && (
          <button className="btn-ghost btn-small" onClick={onClose}>
            关闭
          </button>
        )}
      </div>
    </div>
  );
}

/** 1D 参数扫描 SVG 趋势曲线（固定其余参数，采样 40 点并高亮当前滑杆位置） */
function TrendCurveCard({
  inputs,
  outputs,
  activeInput,
  activeOutput,
  points,
  currentX,
  currentY,
  onPickInput,
  onPickOutput,
}: {
  inputs: FormulaLabSpec['inputs'];
  outputs: FormulaLabSpec['outputs'];
  activeInput: FormulaLabSpec['inputs'][number];
  activeOutput: FormulaLabSpec['outputs'][number];
  points: ReturnType<typeof sampleTrendSeries>;
  currentX: number;
  currentY: number | null;
  onPickInput: (key: string) => void;
  onPickOutput: (key: string) => void;
}) {
  const W = 440;
  const H = 148;
  const PAD_L = 52;
  const PAD_R = 16;
  const PAD_T = 14;
  const PAD_B = 26;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const finiteYs = points.map((p) => p.y).filter((y): y is number => y !== null);
  const segments = splitFiniteSegments(points);
  const hasCurve = finiteYs.length > 0;

  let yMin = hasCurve ? Math.min(...finiteYs) : 0;
  let yMax = hasCurve ? Math.max(...finiteYs) : 1;
  if (currentY !== null && Number.isFinite(currentY)) {
    yMin = Math.min(yMin, currentY);
    yMax = Math.max(yMax, currentY);
  }
  if (Math.abs(yMax - yMin) < 1e-12) {
    const pad = Math.max(1, Math.abs(yMax) * 0.1);
    yMin -= pad;
    yMax += pad;
  }

  const mapX = (pos: number) => PAD_L + (clamp(pos, 0, POS_MAX) / POS_MAX) * innerW;
  const mapY = (y: number) => PAD_T + (1 - (y - yMin) / (yMax - yMin)) * innerH;
  const curPos = toPos(currentX, activeInput);
  const curSvgX = mapX(curPos);
  const curSvgY = currentY !== null && Number.isFinite(currentY) ? mapY(currentY) : null;
  const showZeroLine = hasCurve && yMin < 0 && yMax > 0;

  return (
    <section className="fl-trend">
      <div className="fl-trend-head">
        <span className="fl-k">1D 趋势曲线（固定其余参数，采样 40 点）</span>
        <div className="fl-trend-controls">
          <label>
            横轴
            <select
              className="card-filter"
              value={activeInput.key}
              onChange={(e) => onPickInput(e.target.value)}
            >
              {inputs.map((inp) => (
                <option key={inp.key} value={inp.key}>
                  {inp.label}（{inp.key}）
                </option>
              ))}
            </select>
          </label>
          {outputs.length > 1 && (
            <label>
              纵轴
              <select
                className="card-filter"
                value={activeOutput.key}
                onChange={(e) => onPickOutput(e.target.value)}
              >
                {outputs.map((out) => (
                  <option key={out.key} value={out.key}>
                    {out.label}（{out.key}）
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {hasCurve ? (
        <svg
          className="fl-trend-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${activeOutput.label} 随 ${activeInput.label} 变化的趋势曲线`}
        >
          <line x1={PAD_L} y1={PAD_T} x2={PAD_L} y2={H - PAD_B} className="fl-axis" />
          <line x1={PAD_L} y1={H - PAD_B} x2={W - PAD_R} y2={H - PAD_B} className="fl-axis" />
          {showZeroLine && (
            <line
              x1={PAD_L}
              y1={mapY(0)}
              x2={W - PAD_R}
              y2={mapY(0)}
              className="fl-zero-line"
            />
          )}
          <line
            x1={curSvgX}
            y1={PAD_T}
            x2={curSvgX}
            y2={H - PAD_B}
            className="fl-cursor-line"
          />
          {segments.map((seg, i) => (
            <polyline
              key={i}
              fill="none"
              className="fl-curve-line"
              points={seg.map((p) => `${mapX(p.pos).toFixed(1)},${mapY(p.y).toFixed(1)}`).join(' ')}
            />
          ))}
          {curSvgY !== null && (
            <circle cx={curSvgX} cy={curSvgY} r={4.5} className="fl-cursor-dot" />
          )}
          <text x={PAD_L - 6} y={PAD_T + 8} textAnchor="end" className="fl-tick">
            {formatNumber(yMax)}
          </text>
          <text x={PAD_L - 6} y={H - PAD_B} textAnchor="end" className="fl-tick">
            {formatNumber(yMin)}
          </text>
          <text x={PAD_L} y={H - 8} textAnchor="start" className="fl-tick">
            {formatNumber(activeInput.min)} {activeInput.unit ?? ''}
          </text>
          <text x={W - PAD_R} y={H - 8} textAnchor="end" className="fl-tick">
            {formatNumber(activeInput.max)} {activeInput.unit ?? ''}
          </text>
        </svg>
      ) : (
        <div className="fl-empty" style={{ padding: '14px 0' }}>
          该参数区间内无有限实数解，无法绘制趋势曲线。
        </div>
      )}
    </section>
  );
}

/** diagram 类型：没有输入输出，只有「画什么 / 标什么 / 看什么」 */
function DiagramBody({ spec }: { spec: DiagramLabSpec }) {
  return (
    <>
      <div className="fl-diagram">
        {spec.draw && (
          <section className="fl-block">
            <span className="fl-k">这个图画什么</span>
            <p>{spec.draw}</p>
          </section>
        )}

        {(spec.marks ?? []).length > 0 && (
          <section className="fl-block">
            <span className="fl-k">图上标这几件事</span>
            <ul className="fl-marks">
              {(spec.marks ?? []).map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </section>
        )}

        {spec.watch && (
          <section className="fl-block">
            <span className="fl-k">看什么</span>
            <p>{spec.watch}</p>
          </section>
        )}
      </div>

      <div className="fl-notes">
        <div className="fl-note warn">
          <span className="fl-k">模型边界</span>
          <p>{spec.note}</p>
        </div>
      </div>
    </>
  );
}

export type { FormulaLabSpec, DiagramLabSpec, LabSpec };
