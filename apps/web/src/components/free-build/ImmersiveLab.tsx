import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import FormulaLab from '../formula-lab/FormulaLab';
import { hasLab } from '../formula-lab/labData';

/**
 * 全屏实验工作台（iframe 封装）
 *
 * 队友那套平台是一个独立服务，用 iframe 嵌进来。
 * 通信走 postMessage，协议是队友定的：
 *
 *   父 → 子  { source:'physquest', action, ...data }
 *     hello             握手
 *     filter-library    按领域筛选器具库
 *     build-knowledge   用知识点的提示词让 AI 搭一个实验
 *     capture           采集当前实验快照
 *     spaces / help     打开实验文件 / 操作指南
 *     open-ai           打开 AI 对话
 *     visibility        页面可见性
 *     set-credentials   把顶栏配的 Key 交给工作台
 *
 *   子 → 父  { source:'fieldlab', type, ...data }
 *     ready / capture / import-done / import-failed / load-failed
 */

export interface CaptureSnapshot {
  experiment: {
    id: string;
    title: string;
    mode: string;
    goal: string;
    components: Array<{ id: string; name: string; kind: string; params?: Record<string, number> }>;
    connections: Array<{ id: string }>;
  };
  time: number;
  readings: {
    channels: Record<string, { label: string; value: number; unit: string; valid?: boolean }>;
  };
  circuitError: string | null;
}

interface Props {
  staticMode: boolean;
  /** 打开时要自动载入哪个实验（挑战 id） */
  loadExperiment?: string;
  /** 点「记录此刻」拿到快照 */
  onCapture?: (snapshot: CaptureSnapshot) => void;
  /** 用知识点提示词让 AI 搭 */
  buildRequest?: { knowledgeId: string; title: string; prompt: string } | null;
  /** 搭建请求已发送给工作台后的回调，避免切回实验台时重复发送 */
  onBuildConsumed?: () => void;
  /** 顶栏 ☰ 收起时回到上一页 */
  onExit?: () => void;
  onMessage?: (text: string) => void;
  /** 顶栏配的 AI 配置，传给工作台 */
  aiConfig?: { apiKey: string; model: string; endpoint: string; connection: string } | null;
  /** 挑战标题，显示在顶栏 */
  challengeTitle?: string;
  /** 挑战的题面，显示在顶栏 */
  challengeBrief?: string;
  /** 这一步是「先猜」阶段还是「探索」阶段 */
  phaseLabel?: string;
  /** 学生锁定的预测内容（只读提醒，让他在调参时始终记得自己当初猜了什么） */
  predictionText?: string | null;
  /** 本关已采集快照组数（让多组变量控制采样清晰可见，不弹窗打断） */
  captureCount?: number;
  /** 点击「我满意了」：若工作台就绪且有实验，先自动采一组最新快照再弹出满意度闸门 */
  onSatisfied?: (snapshot: CaptureSnapshot | null) => void;
  /** 本关暂无实时实验文件时，可直接在顶部打开对应知识点的公式实验室 */
  fallbackFormulaKnowledgeIds?: string[];
  /** 顶栏右侧的主按钮 */
  primaryAction?: { label: string; onClick: () => void } | null;
}

const workbenchUrl = (staticMode: boolean) =>
  staticMode ? `${import.meta.env.BASE_URL}workbench.html?offline=1` : '/workbench';

export default function ImmersiveLab({
  staticMode,
  loadExperiment,
  onCapture,
  buildRequest,
  onBuildConsumed,
  onExit,
  onMessage,
  aiConfig,
  challengeTitle,
  challengeBrief,
  phaseLabel,
  predictionText,
  captureCount = 0,
  onSatisfied,
  fallbackFormulaKnowledgeIds,
  primaryAction,
}: Props) {
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [capturing, setCapturing] = useState(false);
  const [barOpen, setBarOpen] = useState(true);
  const [activeFormulaId, setActiveFormulaId] = useState<string | null>(null);
  const fallbackLabIds = useMemo(
    () => (fallbackFormulaKnowledgeIds ?? []).filter((id) => hasLab(id)),
    [fallbackFormulaKnowledgeIds],
  );

  const frame = useRef<HTMLIFrameElement>(null);
  const sentBuild = useRef<Props['buildRequest']>(null);
  const captureId = useRef<string | null>(null);
  const captureTimer = useRef<ReturnType<typeof setTimeout>>();
  const captureAfter = useRef<((snapshot: CaptureSnapshot | null) => void) | null>(null);

  const send = useCallback((action: string, data: Record<string, string> = {}) => {
    frame.current?.contentWindow?.postMessage(
      { source: 'physquest', action, ...data },
      location.origin,
    );
  }, []);

  useEffect(() => () => clearTimeout(captureTimer.current), []);

  /* ---------- 接收工作台的消息 ---------- */
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin) return;
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.source !== 'fieldlab') return;

      if (event.data.type === 'load-failed') {
        setLoadError(event.data.message);
        return;
      }
      if (event.data.type === 'ready') {
        setReady(true);
        setSlow(false);
        return;
      }
      if (event.data.type === 'stage-cleared') {
        onMessage?.('实验台已清空');
        return;
      }
      if (event.data.type === 'clear-failed') {
        onMessage?.(`清空失败：${event.data.message || '未知原因'}`);
        return;
      }
      if (event.data.type === 'capture') {
        if (!captureId.current || event.data.requestId !== captureId.current) return;
        clearTimeout(captureTimer.current);
        captureId.current = null;
        setCapturing(false);
        const after = captureAfter.current;
        captureAfter.current = null;

        const snapshot = event.data.snapshot as CaptureSnapshot | undefined;
        if (!snapshot?.experiment?.id) {
          onMessage?.('采集失败，请等实验台保存完成后再试。');
          after?.(null);
          return;
        }
        onCapture?.(snapshot);
        after?.(snapshot);
      }
    };

    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onCapture, onMessage]);

  /* ---------- 15 秒还没 ready 就提示慢 ---------- */
  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(t);
  }, [ready]);

  /* ---------- 用知识点提示词搭建 ---------- */
  useEffect(() => {
    if (!ready || !buildRequest || sentBuild.current === buildRequest) return;
    sentBuild.current = buildRequest;
    send('build-knowledge', {
      knowledgeId: buildRequest.knowledgeId,
      title: buildRequest.title,
      prompt: buildRequest.prompt,
    });
    onBuildConsumed?.();
  }, [buildRequest, onBuildConsumed, ready, send]);

  /* ---------- 把 Key 同步给工作台 ---------- */
  useEffect(() => {
    if (!ready || !aiConfig?.apiKey) return;
    send('set-credentials', {
      apiKey: aiConfig.apiKey,
      model: aiConfig.model,
      endpoint: aiConfig.endpoint,
    });
  }, [ready, aiConfig, send]);

  /* ---------- 可见性 ---------- */
  useEffect(() => {
    if (ready) send('visibility', { value: 'visible' });
  }, [ready, send]);

  /** 清空实验台：二次确认后让工作台删掉所有器具 */
  const [confirmClear, setConfirmClear] = useState(false);

  const clearStage = () => {
    if (!ready) return;
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    setConfirmClear(false);
    send('clear-stage');
  };

  const runCapture = (after?: (snapshot: CaptureSnapshot | null) => void) => {
    if (!ready || capturing) {
      after?.(null);
      return;
    }
    const id = crypto.randomUUID();
    captureId.current = id;
    captureAfter.current = after ?? null;
    setCapturing(true);
    send('capture', { requestId: id });
    captureTimer.current = setTimeout(() => {
      captureId.current = null;
      const pendingAfter = captureAfter.current;
      captureAfter.current = null;
      setCapturing(false);
      onMessage?.('采集超时，请等实验台保存完成后重试。');
      pendingAfter?.(null);
    }, 10000);
  };

  const capture = () => runCapture();

  const handlePrimaryClick = () => {
    if (!primaryAction) return;
    if (onSatisfied) {
      // 有真实实验且工作台已就绪时，先自动抓一帧最新读数，再开满意度弹窗
      if (ready && loadExperiment) {
        runCapture((snap) => onSatisfied(snap));
      } else {
        onSatisfied(null);
      }
      return;
    }
    primaryAction.onClick();
  };

  const url = `${workbenchUrl(staticMode)}${
    workbenchUrl(staticMode).includes('?') ? '&' : '?'
  }embed=1${loadExperiment ? `&experiment=${encodeURIComponent(loadExperiment)}` : ''}`;

  return (
    <div className={`immersive-lab ${barOpen ? '' : 'bar-collapsed'}`}>
      {/* ===== 沉浸式顶栏：替代原来的应用顶栏 ===== */}
      <header className="immersive-bar">
        <div className="ib-left">
          <button className="ib-exit" onClick={onExit} title="退出实验">
            ← 退出
          </button>
          {phaseLabel && <span className="ib-phase">{phaseLabel}</span>}
          <div className="ib-title">
            <b>{challengeTitle ?? '自由搭建实验台'}</b>
            {challengeBrief && <span>{challengeBrief}</span>}
          </div>
          {predictionText && (
            <span className="ib-pred" title={`你已锁定的预测：${predictionText}`}>
              我的预测：{predictionText}
            </span>
          )}
        </div>

        <div className="ib-right">
          <span className={`ib-ready ${ready ? 'on' : ''}`}>
            {ready ? '● 已连接' : slow ? '● 连接较慢' : '○ 连接中'}
          </span>
          <button
            className={`ib-btn ${confirmClear ? 'danger' : ''}`}
            disabled={!ready}
            onClick={clearStage}
            title="删掉实验台上所有器具，从空白重新开始"
          >
            {confirmClear ? '再点一次确认清空' : '清空实验台'}
          </button>
          {loadExperiment && (
            <button
              className="ib-btn"
              onClick={() => {
                const share = `${location.origin}${location.pathname}?challenge=${encodeURIComponent(loadExperiment)}&view=lab`;
                if (navigator.clipboard?.writeText) {
                  navigator.clipboard.writeText(share).then(
                    () => onMessage?.('已复制本关直达链接，发给学生点开即进此关'),
                    () => onMessage?.(`本关链接：${share}`),
                  );
                } else {
                  onMessage?.(`本关链接：${share}`);
                }
              }}
              title="复制这一关的直达分享链接"
            >
              分享链接
            </button>
          )}
          <button
            className="ib-btn"
            disabled={!ready}
            onClick={() => send('open-ai')}
            title="打开工作台内置 AI 助教（能读取当前全部器具和真实引擎读数）"
          >
            ✦ AI 助教
          </button>
          <button
            className="ib-btn"
            disabled={!ready || capturing}
            onClick={capture}
            title="安静记下这一组参数与读数，方便多组对照实验（不会打断你继续调）"
          >
            {capturing ? '记录中…' : captureCount > 0 ? `记录此刻（已采 ${captureCount} 组）` : '记录此刻'}
          </button>
          {primaryAction && (
            <button
              className="ib-btn primary"
              disabled={Boolean(onSatisfied && capturing)}
              onClick={handlePrimaryClick}
            >
              {primaryAction.label}
            </button>
          )}
          <button
            className="ib-btn ghost"
            onClick={() => setBarOpen(!barOpen)}
            title={barOpen ? '收起顶栏' : '展开顶栏'}
          >
            {barOpen ? '⌃' : '⌄'}
          </button>
        </div>
      </header>

      {fallbackLabIds.length > 0 && (
        <div className="ib-fallback-banner" role="note">
          <span>该关暂无实时物理器材，可用公式实验室直接调参、做 A/B 对照并观察趋势曲线：</span>
          <div className="ib-fallback-actions">
            {fallbackLabIds.map((kid) => (
              <button
                key={kid}
                className="ib-btn primary"
                onClick={() => setActiveFormulaId(kid)}
              >
                公式试算（{kid}）
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ===== 工作台 ===== */}
      <div className="immersive-body">
        {!ready && (
          <div className="freebuild-loading" role="status">
            {loadError ? (
              <>
                <p>{loadError}</p>
                <button
                  onClick={() => {
                    setLoadError('');
                    if (frame.current) frame.current.src = frame.current.src;
                  }}
                >
                  重新载入
                </button>
              </>
            ) : slow ? (
              <>
                <p>工作台加载较慢。</p>
                <a href={workbenchUrl(staticMode)} target="_blank" rel="noreferrer">
                  单独打开工作台 →
                </a>
                <p className="hint">
                  单独打开了还是空白？说明本地服务没起。
                  在项目根目录跑 <code>node scripts/run-platform.mjs</code>。
                </p>
              </>
            ) : (
              '正在连接实验工作台…'
            )}
          </div>
        )}

        <iframe
          ref={frame}
          src={url}
          title="Fieldlab 全屏物理实验台"
          className="immersive-frame"
          allowFullScreen
          onLoad={() => send('hello')}
        />
      </div>

      {activeFormulaId &&
        createPortal(
          <div
            className="overlay"
            onClick={(e) => {
              e.stopPropagation();
              setActiveFormulaId(null);
            }}
          >
            <div className="modal formula-lab-modal" onClick={(e) => e.stopPropagation()}>
              <FormulaLab
                knowledgeId={activeFormulaId}
                onClose={() => setActiveFormulaId(null)}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
