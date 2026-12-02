import { useEffect, useRef, useState } from 'react';
import { Check, Copy, FilePlus2, GitCompareArrows, ListChecks, RotateCw, Shield, ShieldAlert } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const STATE_BADGE = {
  RESOLVED: { label: 'RESOLVED · 已核实回答', cls: 'vb-badge vb-badge--fact' },
  CLARIFY: { label: 'CLARIFY · 0-LLM 跨项目澄清', cls: 'vb-badge vb-badge--guard' },
  GAP: { label: 'GAP · 缺少受权依据', cls: 'vb-badge vb-badge--guard' },
  CONFLICT: { label: 'CONFLICT · 同层规则冲突', cls: 'vb-badge vb-badge--danger' },
};

function matchingRestrictedRoles(trace, overlays) {
  if (trace?.state !== 'GAP' || !overlays?.length) return [];
  const text = `${trace.answer}\n${trace.missing_premise ?? ''}`.normalize('NFKC').toLowerCase();
  const roleIds = new Set(text.match(/[a-z0-9_-]+/g));
  return overlays.filter(({ role, count }) => count > 0 &&
    (roleIds.has(role.toLowerCase()) || (role === 'finance' && text.includes('财务'))));
}

function renderWithCitations(answerText, citations, citationTitles, onSelectCitation) {
  if (!answerText) return null;
  if (!citations?.length) {
    return (
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {answerText}
      </ReactMarkdown>
    );
  }

  // Replace [doc-id] with markdown link tokens (#cite:index:docId) so ReactMarkdown renders inline buttons cleanly
  const indexById = new Map(citations.map((id, idx) => [id, idx + 1]));
  const transformed = answerText.replace(/\[([A-Za-z0-9_-]{3,80})\]/g, (full, id) => {
    const num = indexById.get(id);
    if (!num) return full;
    return `[${num}](#cite:${encodeURIComponent(id)})`;
  });

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        a({ href, children }) {
          if (href?.startsWith('#cite:')) {
            const docId = decodeURIComponent(href.slice(6));
            const title = citationTitles?.[docId] ?? docId;
            return (
              <button
                type="button"
                className="vb-cite-chip"
                title={`点击在右栏定位原文：${title} (${docId})`}
                onClick={() => onSelectCitation?.(docId)}
              >
                [{children}]
              </button>
            );
          }
          return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
        },
      }}
    >
      {transformed}
    </ReactMarkdown>
  );
}

export default function AnswerBlock({
  turn,
  streamingText = '',
  isStreaming = false,
  canCurate = false,
  readOnly = false,
  restrictedOverlays,
  members,
  switchingMember,
  onSelectMember,
  onPickCandidate,
  onSelectDoc,
  onOpenEditor,
  onCompareGeneric,
  onAddCase,
  onRetryFeedback,
  onInspectSignalTarget,
}) {
  const [caseState, setCaseState] = useState({});
  const [copyStatus, setCopyStatus] = useState(null);
  const copyTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  const trace = turn?.trace;
  const text = trace?.answer ?? streamingText;
  const citations = trace?.citations ?? [];
  const citationTitles = trace?.citation_titles ?? {};
  const stateInfo = trace?.state ? STATE_BADGE[trace.state] : null;
  const feedback = turn?.feedback;
  const restrictedRoles = matchingRestrictedRoles(trace, restrictedOverlays);

  if (!text && !isStreaming) return null;

  function selectCitation(docId) {
    onSelectDoc?.({
      docId,
      ref: trace.revision,
      asOf: trace.as_of,
      tail: trace.page_in_doc_ids?.includes(docId),
      title: citationTitles[docId] ?? docId,
    });
  }

  async function handleAddCase() {
    setCaseState({ status: 'saving' });
    try {
      await onAddCase(turn.id);
      setCaseState({ status: 'saved' });
    } catch (error) {
      setCaseState({ status: 'error', message: error.message });
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      window.clearTimeout(copyTimer.current);
      setCopyStatus('copied');
      copyTimer.current = window.setTimeout(() => setCopyStatus(null), 1500);
    } catch {
      setCopyStatus('error');
    }
  }

  return (
    <div className="vb-answer">
      {stateInfo ? <div><span className={stateInfo.cls}>{stateInfo.label}</span></div> : null}
      {trace?.missing_premise ? (
        <div className="vb-guard-callout">
          <strong>缺失前提</strong>
          <div>{trace.missing_premise}</div>
        </div>
      ) : null}

      <div className="vb-answer-prose">
        {renderWithCitations(text, citations, citationTitles, selectCitation)}
        {isStreaming ? <span className="vb-stream-cursor" aria-hidden="true" /> : null}
      </div>

      {restrictedRoles.map(({ role, count }) => {
        const member = !readOnly && members.find((candidate) => candidate.simulated && candidate.role === role);
        return (
          <div className="vb-guard-callout vb-permission-gap" key={role}>
            <span><Shield size={14} aria-hidden="true" /> 当前角色已物理隔离 {count} 份 {role} 文档</span>
            {member ? (
              <button type="button" className="vb-chip-btn vb-chip-btn--guard" disabled={switchingMember}
                onClick={() => onSelectMember(member.id)}>
                {role === 'finance' ? '切换财务身份核验' : `切换 ${role} 身份核验`}
              </button>
            ) : <span>联系权限负责人核验</span>}
          </div>
        );
      })}

      {/* CLARIFY candidate quick-select buttons */}
      {!readOnly && trace?.state === 'CLARIFY' && trace.candidates?.length ? (
        <div className="vb-clarify-candidates">
          {trace.candidates.map((cand) => (
            <button
              key={cand}
              type="button"
              className="vb-chip-btn vb-chip-btn--evolve"
              onClick={() => onPickCandidate?.(cand)}
            >
              切换至「{cand}」继续追问
            </button>
          ))}
        </div>
      ) : null}

      {/* Citation pills & Engineering action bar */}
      {trace && !isStreaming ? (
        <div className="vb-answer-footer">
          {citations.map((docId, i) => (
            <button
              key={docId}
              type="button"
              className="vb-chip-btn"
              style={{ height: '24px', fontSize: '11.5px' }}
              onClick={() => selectCitation(docId)}
            >
              <span className="vb-mono" style={{ color: 'var(--sig-fact)', fontWeight: 600 }}>[{i + 1}]</span>
              <span>{citationTitles[docId] ?? docId}</span>
            </button>
          ))}

          {!readOnly && !restrictedRoles.length && (trace.state === 'GAP' || trace.state === 'CONFLICT') ? (
            <button
              type="button"
              className="vb-chip-btn vb-chip-btn--guard"
              style={{ height: '24px', fontSize: '11.5px' }}
              onClick={() =>
                onOpenEditor?.({
                  mode: trace.state === 'CONFLICT' && citations[0] ? 'revise' : 'create',
                  docId: citations[0] ?? null,
                  project: trace.project,
                  suggestedTitle: trace.state === 'GAP' ? `${trace.project || '通用'}｜补充规则说明` : undefined,
                })
              }
            >
              <FilePlus2 size={12} />
              {trace.state === 'CONFLICT' ? '发起修订消解冲突' : '补充受权资料'}
            </button>
          ) : null}

          {!readOnly ? (
            <button
              type="button"
              className="vb-chip-btn"
              style={{ height: '24px', fontSize: '11.5px' }}
              onClick={() =>
                onCompareGeneric?.({
                  question: trace.question || turn.question,
                  project: trace.project ?? null,
                  asOf: trace.as_of,
                })
              }
            >
              <GitCompareArrows size={12} />
              对比通用模型
            </button>
          ) : null}

          <button type="button" className="vb-chip-btn vb-answer-action" onClick={handleCopy}>
            {copyStatus === 'copied' ? <Check size={12} /> : <Copy size={12} />}
            <span aria-live="polite">{copyStatus === 'copied' ? '已复制' : copyStatus === 'error' ? '复制失败，重试' : '复制正文'}</span>
          </button>

          {!readOnly && canCurate && trace.state === 'RESOLVED' && citations.length > 0 ? (
            <button
              type="button"
              className={`vb-chip-btn vb-answer-action${caseState.status === 'error' ? ' vb-chip-btn--danger' : ''}`}
              disabled={caseState.status === 'saving' || caseState.status === 'saved'}
              onClick={handleAddCase}
            >
              <ListChecks size={12} />
              {caseState.status === 'saved' ? '已写入 ci-suite.json' :
                caseState.status === 'saving' ? '写入中…' :
                caseState.status === 'error' ? '写入失败，重试' : '加入 CI 回归题'}
            </button>
          ) : null}
          {caseState.message ? <span className="vb-case-error" role="alert">{caseState.message}</span> : null}
        </div>
      ) : null}

      {/* Real-time Async Implicit Feedback Signal Ribbon */}
      {feedback && feedback.type !== 'NEUTRAL' ? (
        <div className={`vb-signal-ribbon vb-signal-ribbon--${feedback.type || 'pending'}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            {feedback.type === 'PUSHBACK' ? <ShieldAlert size={13} /> : null}
            <strong>signal_classify:</strong>
            <span>{feedback.type || feedback.status}</span>
            <span>· {feedback.label}</span>
          </span>
          <span style={{ display: 'inline-flex', gap: '6px' }}>
            {feedback.status === 'failed' && !readOnly ? (
              <button
                type="button"
                className="vb-chip-btn"
                style={{ height: '20px', fontSize: '10.5px' }}
                onClick={() => onRetryFeedback?.(turn.id)}
              >
                <RotateCw size={11} /> 重试分类
              </button>
            ) : null}
            {(feedback.changeId || feedback.draftId || feedback.type) ? (
              <button
                type="button"
                className="vb-chip-btn"
                style={{ height: '20px', fontSize: '10.5px' }}
                onClick={() => onInspectSignalTarget?.(feedback)}
              >
                在右栏检视流向
              </button>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}
