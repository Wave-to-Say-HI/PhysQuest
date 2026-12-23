import { useMemo, useRef, useState } from 'react';
import { AUTO_CHALLENGES, CHALLENGES, MISCONCEPTIONS } from '../../data/content';
import {
  aggregateClassroom,
  buildClassroomCsv,
  buildClassroomMarkdown,
  mergeStudentSubmissions,
  parseStudentFile,
  type StudentSubmission,
} from '../../core/teacher-summary';

interface Props {
  onToast: (msg: string) => void;
}

export function TeacherSummaryPanel({ onToast }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [students, setStudents] = useState<StudentSubmission[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [challengeFilter, setChallengeFilter] = useState('');
  const [hideNames, setHideNames] = useState(true);

  const allChallenges = useMemo(() => [...CHALLENGES, ...AUTO_CHALLENGES], []);

  const involvedChallenges = useMemo(() => {
    const ids = new Set<string>();
    for (const s of students) {
      for (const r of s.learner.runs) ids.add(r.challengeId);
      for (const cid of Object.keys(s.learner.predictions)) ids.add(cid);
      for (const cid of Object.keys(s.learner.completed)) if (s.learner.completed[cid]) ids.add(cid);
    }
    return [...ids].map((id) => ({
      id,
      title: allChallenges.find((c) => c.id === id)?.title ?? id,
    }));
  }, [students, allChallenges]);

  const summary = useMemo(
    () =>
      students.length > 0
        ? aggregateClassroom(
            students,
            {
              challenges: allChallenges,
              misconceptions: MISCONCEPTIONS,
            },
            { challengeFilter },
          )
        : null,
    [students, allChallenges, challengeFilter],
  );

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const loaded: StudentSubmission[] = [];
    const failed: string[] = [];

    for (const file of Array.from(fileList)) {
      try {
        const text = await file.text();
        loaded.push(parseStudentFile(file.name, text));
      } catch (e) {
        failed.push(`${file.name}：${e instanceof Error ? e.message : '解析失败'}`);
      }
    }

    let reportMsg = '';
    setStudents((prev) => {
      const res = mergeStudentSubmissions(prev, loaded);
      const parts = [`新增 ${res.added} 份`];
      if (res.renamed > 0) parts.push(`重名自动编号 ${res.renamed} 份（未覆盖）`);
      if (res.deduped > 0) parts.push(`跳过重复内容 ${res.deduped} 份`);
      if (failed.length > 0) parts.push(`失败 ${failed.length} 份`);
      reportMsg = parts.join('，');
      return res.merged;
    });
    setErrors(failed);
    if (loaded.length > 0) {
      onToast(`学生记录导入完成：${reportMsg}`);
    } else if (failed.length > 0) {
      onToast(`导入失败：${failed[0]}`);
    }
  };

  const downloadBlob = (content: string, mime: string, filename: string, toastMsg: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    onToast(toastMsg);
  };

  const downloadMd = () => {
    if (!summary) return;
    downloadBlob(
      buildClassroomMarkdown(summary),
      'text/markdown;charset=utf-8',
      `PhysQuest-课堂汇总-${new Date().toISOString().slice(0, 10)}.md`,
      '全班课堂汇总报告已导出',
    );
  };

  const downloadCsv = () => {
    if (!students.length) return;
    downloadBlob(
      buildClassroomCsv(students, challengeFilter),
      'text/csv;charset=utf-8',
      `PhysQuest-班级明细-${new Date().toISOString().slice(0, 10)}.csv`,
      '全班明细 CSV 已导出（Excel 可直接打开）',
    );
  };

  const copyMd = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(buildClassroomMarkdown(summary));
      onToast('全班汇总 Markdown 已复制到剪贴板');
    } catch {
      onToast('复制失败，请直接点「导出讲评 .md」');
    }
  };

  return (
    <div className="panel">
      <h4>教师端 · 全班学情汇总与大屏讲评（零后端）</h4>
      <p style={{ fontSize: 13, color: 'var(--label-2)', marginBottom: 10 }}>
        批量选择或拖入全班导出的 <code>.json</code> 学习记录。按内容指纹防重名覆盖（同名不同人自动加 <code>#2</code>/<code>#3</code>），数据全程本地处理不上传。
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        style={{
          padding: '14px 12px',
          borderRadius: 10,
          border: `1.5px dashed ${dragging ? 'var(--accent, #2563eb)' : 'var(--line, rgba(127,127,127,0.35))'}`,
          background: dragging ? 'rgba(37,99,235,0.06)' : 'transparent',
          marginBottom: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: 12.5, color: 'var(--label-2)' }}>
          {dragging ? '松开即可批量导入全班记录…' : '把全班 .json 文件直接拖到这里，或点击右侧按钮选择'}
        </span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn-primary btn-small" onClick={() => inputRef.current?.click()}>
            批量导入学生记录 (.json)
          </button>
          {summary && (
            <>
              <button className="btn-ghost btn-small" onClick={downloadCsv}>
                导出明细 .csv
              </button>
              <button className="btn-ghost btn-small" onClick={downloadMd}>
                导出讲评 .md
              </button>
              <button className="btn-ghost btn-small" onClick={copyMd}>
                复制汇总
              </button>
              <button
                className="btn-ghost btn-small"
                onClick={() => {
                  setStudents([]);
                  setErrors([]);
                  setChallengeFilter('');
                }}
              >
                清空列表
              </button>
            </>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {errors.length > 0 && (
        <div className="gate" style={{ marginTop: 10 }}>
          {errors.map((err, i) => (
            <div key={i}>{err}</div>
          ))}
        </div>
      )}

      {summary && (
        <div style={{ marginTop: 14, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 13, color: 'var(--label-1)', fontWeight: 500 }}>
              已汇总 {summary.studentCount} 人 · 人均完成 {summary.avgCompleted} 关 · 锁定参数 {summary.totalRuns} 次 · 已写反思 {summary.reflectionCount} 人
              {summary.avgQuizAccuracy !== null ? ` · 题库作答 ${summary.quizStudentCount} 人（平均正确率 ${summary.avgQuizAccuracy}%）` : ''}
            </div>
            {involvedChallenges.length > 0 && (
              <select
                value={challengeFilter}
                onChange={(e) => setChallengeFilter(e.target.value)}
                aria-label="按挑战筛选"
                style={{ fontSize: 12.5, padding: '4px 8px', borderRadius: 6 }}
              >
                <option value="">全部关卡</option>
                {involvedChallenges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>高频误区排行</div>
            {summary.topMisconceptions.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--label-2)' }}>暂无误区命中记录</div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>
                {summary.topMisconceptions.slice(0, 8).map((m) => (
                  <li key={m.id}>
                    <b>{m.belief}</b>（{m.studentCount} 人踩坑 / 共 {m.totalHits} 次）—— {m.truth}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {summary.predictionStats.length > 0 && (
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                各关「先猜」分布与猜错率（按从高到低排序）
              </div>
              <div style={{ display: 'grid', gap: 8 }}>
                {summary.predictionStats.slice(0, 8).map((p) => (
                  <div
                    key={p.challengeId}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'var(--bg-2, rgba(127,127,127,0.08))',
                      fontSize: 12.5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <b>{p.title}</b>
                      <span>
                        猜错率 {Math.round(p.wrongRate * 100)}%（{p.totalGuesses} 人）
                      </span>
                    </div>
                    <div style={{ display: 'grid', gap: 5 }}>
                      {p.optionCounts.map((opt, idx) => {
                        const pct = p.totalGuesses > 0 ? Math.round((opt.count / p.totalGuesses) * 100) : 0;
                        return (
                          <div key={idx}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--label-2)', marginBottom: 2 }}>
                              <span>
                                {opt.label}
                                {opt.isCorrect ? ' ✓' : ''}
                              </span>
                              <span>
                                {opt.count} 人（{pct}%）
                              </span>
                            </div>
                            <div style={{ height: 6, borderRadius: 99, background: 'rgba(127,127,127,0.18)', overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: '100%',
                                  borderRadius: 99,
                                  background: opt.isCorrect ? '#16a34a' : '#d97706',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {summary.reflections.length > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>
                  课堂反思精选墙（{summary.reflections.length} 条）
                </div>
                <label style={{ fontSize: 12, color: 'var(--label-2)', display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={hideNames} onChange={(e) => setHideNames(e.target.checked)} />
                  大屏投屏匿名隐藏姓名
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                {summary.reflections.slice(0, 12).map((r, i) => (
                  <blockquote
                    key={i}
                    style={{
                      margin: 0,
                      padding: '10px 12px',
                      borderRadius: 8,
                      borderLeft: '3px solid var(--accent, #2563eb)',
                      background: 'var(--bg-2, rgba(127,127,127,0.08))',
                      fontSize: 12.5,
                      lineHeight: 1.6,
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--label-2)', marginBottom: 4 }}>
                      {hideNames ? `匿名同学 #${i + 1}` : r.studentName} · {r.challengeTitle}
                    </div>
                    {r.text}
                  </blockquote>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
