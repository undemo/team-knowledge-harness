import { useEffect, useRef, useState } from 'react';
import { Check, Copy, FilePlus2, GitCompareArrows, GitPullRequest, ListChecks, RotateCw, Shield, ShieldAlert } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const STATE_BADGE = {
  RESOLVED: { label: '已依据文档回答', cls: 'vb-badge vb-badge--fact' },
  CLARIFY: { label: '请先确认项目', cls: 'vb-badge vb-badge--guard' },
  GAP: { label: '现有资料不足', cls: 'vb-badge vb-badge--guard' },
  CONFLICT: { label: '发现两份口径冲突', cls: 'vb-badge vb-badge--danger' },
};

const FEEDBACK_KIND_LABEL = {
  REPAIR: '用语澄清',
  ADVANCE: '步骤补充',
  PUSHBACK: '事实异议',
};

function matchingRestrictedRoles(trace, overlays) {
  if (trace?.state !== 'GAP' || !overlays?.length) return [];
  const text = `${trace.answer}\n${trace.missing_premise ?? ''}`.normalize('NFKC').toLowerCase();
  const roleIds = new Set(text.match(/[a-z0-9_-]+/g));
  return overlays.filter(({ role, count }) => count > 0 &&
    (roleIds.has(role.toLowerCase()) || (role === 'finance' && text.includes('财务'))));
}

function keepCitationsOnLine({ children }, passages) {
  children?.forEach((node, index) => {
    keepCitationsOnLine(node, passages);
    if (!passages.has(node.properties?.href)) return;

    const before = children[index - 1];
    const after = children[index + 1];
    const prefix = before?.type === 'text' ? before.value.match(/(?:[^\s\u2060]\p{M}*)?[ \t]*\u2060$/u)?.[0] : '';
    const suffix = after?.type === 'text' ? after.value.match(/^\u2060\p{P}*/u)?.[0] : '';
    const inline = [node];
    if (prefix) {
      before.value = before.value.slice(0, -prefix.length);
      inline.unshift({ type: 'text', value: prefix });
    }
    if (suffix) {
      after.value = after.value.slice(suffix.length);
      inline.push({ type: 'text', value: suffix });
    }
    children[index] = { type: 'element', tagName: 'span', properties: { className: ['vb-cite-keep'] }, children: inline };
  });
}

function renderWithCitations(answerText, citations, citationTitles, onSelectCitation, { turnId, activeCite }) {
  if (!answerText) return null;
  if (!citations?.length) {
    return (
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {answerText}
      </ReactMarkdown>
    );
  }

  const citationPattern = /\[([A-Za-z0-9_-]{3,80})\]/g;
  const indexById = new Map(citations.map((id, idx) => [id, idx + 1]));
  const counts = new Map();
  for (const [, id] of answerText.matchAll(citationPattern)) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const occurrences = new Map();
  const passages = new Map();
  const transformed = answerText.replace(citationPattern, (full, id, offset) => {
    const num = indexById.get(id);
    if (!num) return full;
    const quote = answerText.slice(0, offset)
      .replace(citationPattern, (token, citedId) => indexById.has(citedId) ? '' : token)
      .replace(/\*\*|`/g, '')
      .replace(/[。！？；\s]+$/, '')
      .split(/[。！？；\n]/)
      .at(-1)
      .trim()
      .replace(/^(?:[-*+]|\d+\.)\s+/, '');
    const quoteIndex = passages.size;
    const occurrence = (occurrences.get(id) ?? 0) + 1;
    occurrences.set(id, occurrence);
    const label = counts.get(id) > 1 ? `${num}·${occurrence}` : num;
    const href = `#cite:${encodeURIComponent(id)}:${quoteIndex}`;
    passages.set(href, { docId: id, quote, quoteIndex, occurrence });
    return `\u2060[${label}](${href})\u2060`;
  });

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[() => (tree) => keepCitationsOnLine(tree, passages)]}
      components={{
        a({ href, children }) {
          const passage = passages.get(href);
          if (passage) {
            const { docId, quote, quoteIndex, occurrence } = passage;
            const title = citationTitles?.[docId] ?? docId;
            return (
              <button
                type="button"
                className="vb-cite-chip"
                title={`${title} · 第 ${occurrence} 处`}
                aria-pressed={activeCite === `${turnId}:${quoteIndex}`}
                onClick={() => onSelectCitation?.(docId, quote, quoteIndex)}
              >
                {children}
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

function conflictPair(docs) {
  for (const a of docs) {
    const b = docs.find((other) => other.id !== a.id && a.rule_key && other.rule_key === a.rule_key &&
      other.project === a.project && other.role === a.role);
    if (b) return [a, b];
  }
  return docs.slice(0, 2);
}

function sourceExcerpt(body) {
  const lines = body.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  return (lines.find((line) => /^\d+[.、]\s*/.test(line)) ?? lines[0] ?? '').replace(/^\d+[.、]\s*/, '').replaceAll('**', '');
}

function ConflictReview({ turn, api, repoDocs, asOf, queue, readOnly, onSelectDoc, onOpenReview, onRefresh, onReask, busy }) {
  const { trace } = turn;
  const [sources, setSources] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [formId, setFormId] = useState(null);
  const [leaning, setLeaning] = useState('交由管理者裁决');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const base = `/traces/${encodeURIComponent(turn.id)}/evidence/`;
    Promise.all([...new Set(trace.citations)].map((id) => api(base + encodeURIComponent(id), { signal: controller.signal })))
      .then((docs) => { if (!controller.signal.aborted) setSources(conflictPair(docs)); })
      .catch((err) => { if (!controller.signal.aborted) setLoadError(err.message); });
    return () => controller.abort();
  }, [api, turn.id, trace.citations, attempt]);

  if (loadError) return <div className="vb-review-actions" role="alert">{loadError}
    <button type="button" className="vb-chip-btn" onClick={() => { setLoadError(''); setAttempt(attempt + 1); }}>重新加载原文</button></div>;
  if (sources.length < 2) return null;
  const [a, b] = sources;
  const ids = sources.map((doc) => doc.id);
  const sameScope = a.project === b.project && a.role === b.role;
  const ruleKey = a.rule_key || b.rule_key;
  const merged = sources.every(({ id }) => repoDocs.get(id)?.state === 'superseded') &&
    [...repoDocs.values()].some((doc) => doc.changeId && doc.valid_from <= asOf && doc.project === a.project &&
      doc.role === a.role && doc.rule_key === ruleKey && ids.every((id) => doc.supersedes.includes(id)));
  const pending = queue.drafts?.some((d) => d.kind === 'conflict' && ids.every((id) => d.conflictDocIds.includes(id)));
  const justSubmitted = receipt && (queue.loading || queue.version === receipt.version);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api('/knowledge-changes', { method: 'POST', body: {
        requestId: formId, asDraft: true, kind: 'conflict',
        title: `冲突裁决 · ${turn.question.slice(0, 150)}`, project: a.project, role: a.role, valid_from: trace.as_of,
        rule_key: ruleKey, supersedes: ids, conflictDocIds: ids, note: [leaning, note.trim()].filter(Boolean).join(' · '),
        body: [turn.question, ...sources.map((doc, i) => `${i ? 'B' : 'A'} · ${doc.title}（${doc.id}）`)].join('\n\n'),
      } });
      setReceipt({ version: queue.version });
      setFormId(null);
      onRefresh();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  function reviewAction() {
    if (merged) return <div className="vb-review-receipt" role="status"><Check size={14} />
      该冲突已裁决合入
      {!readOnly ? <button type="button" className="vb-chip-btn vb-chip-btn--fact" disabled={busy}
        onClick={() => onReask({ question: turn.question, overrideProject: trace.project, overrideAsOf: asOf })}>重新提问验证</button> : null}
    </div>;
    if (pending || justSubmitted) return <div className="vb-review-receipt" role="status"><Check size={14} />
      已提交裁决申请给负责人与维护者，等待处理
      <button type="button" className="vb-chip-btn vb-chip-btn--fact" onClick={onOpenReview}>查看待审 PR</button>
    </div>;
    if (readOnly) return null;
    if (!sameScope) return <p className="vb-section-note">两份资料的项目或角色范围不同，须分别修订。</p>;
    if (!formId) return <button type="button" className="vb-chip-btn vb-chip-btn--guard" disabled={queue.loading} onClick={() => {
      setFormId(crypto.randomUUID?.() ?? `conflict-${turn.id}-${Date.now()}`);
      setError('');
    }}><GitPullRequest size={13} /> 提交冲突裁决</button>;
    return <form className="vb-conflict-form" onSubmit={submit}>
      <div className="vb-review-actions" role="radiogroup" aria-label="裁决倾向">
        {['倾向采纳 A', '倾向采纳 B', '交由管理者裁决'].map((value) => <label key={value}>
          <input type="radio" name={formId} checked={leaning === value} onChange={() => setLeaning(value)} /> {value}
        </label>)}
      </div>
      <label className="vb-label">补充说明（可选）
        <input className="vb-input" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="vb-review-actions">
        <button type="submit" className="vb-chip-btn vb-btn-primary" disabled={saving}>{saving ? '提交中…' : '提交裁决'}</button>
        <button type="button" className="vb-chip-btn" disabled={saving} onClick={() => setFormId(null)}>取消</button>
        {error ? <span className="vb-case-error" role="alert">{error}</span> : null}
      </div>
    </form>;
  }

  return <section className="vb-conflict-review" aria-label="冲突来源与裁决">
    <div className="vb-conflict-pair">{sources.map((doc, i) => (
      <div key={doc.id} className="vb-conflict-source">
        <div><b>{i ? 'B' : 'A'}</b><strong>{doc.title}</strong></div>
        <small>负责人 · {doc.owner}　{doc.valid_from} 生效</small>
        <blockquote>{sourceExcerpt(doc.body)}</blockquote>
        <button type="button" className="vb-source-link" onClick={() => onSelectDoc(doc.id)}>查看原文</button>
      </div>
    ))}</div>
    {reviewAction()}
  </section>;
}

export default function AnswerBlock({
  turn,
  activeCite,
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
  conflictReview,
}) {
  const [caseState, setCaseState] = useState({});
  const [copyStatus, setCopyStatus] = useState(null);
  const copyTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  const trace = turn?.trace;
  const text = trace?.answer ?? streamingText;
  const citations = trace?.citations ?? [];
  const footerCitations = trace?.state === 'CONFLICT' && citations.length === 2 ? [] : citations;
  const citationTitles = trace?.citation_titles ?? {};
  const stateInfo = trace?.state ? STATE_BADGE[trace.state] : null;
  const feedback = turn?.feedback;
  const restrictedRoles = matchingRestrictedRoles(trace, restrictedOverlays);

  if (!text && !isStreaming) return null;

  function selectCitation(docId, quote, quoteIndex) {
    onSelectDoc?.({
      docId,
      ref: trace.revision,
      asOf: trace.as_of,
      tail: trace.page_in_doc_ids?.includes(docId),
      title: citationTitles[docId] ?? docId,
      quote,
      cite: quoteIndex === undefined ? undefined : `${turn.id}:${quoteIndex}`,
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
      {stateInfo ? <div><span className={stateInfo.cls}>{trace.context_clarification ? '请确认所指的内容' : stateInfo.label}</span></div> : null}
      {trace?.missing_premise ? (
        <div className="vb-guard-callout">
          <strong>缺少关键前提</strong>
          <div>{trace.missing_premise}</div>
        </div>
      ) : null}

      <div className="vb-answer-prose">
        {renderWithCitations(text, citations, citationTitles, selectCitation, { turnId: turn?.id, activeCite })}
        {isStreaming ? <span className="vb-stream-cursor" aria-hidden="true" /> : null}
      </div>

      {trace?.state === 'CONFLICT' && citations.length >= 2 ? (
        <ConflictReview turn={turn} {...conflictReview} readOnly={readOnly} onSelectDoc={selectCitation} />
      ) : null}

      {restrictedRoles.map(({ role, count }) => {
        const member = !readOnly && members.find((candidate) => candidate.simulated && candidate.role === role);
        return (
          <div className="vb-guard-callout vb-permission-gap" key={role}>
            <span><Shield size={14} aria-hidden="true" /> 当前身份无权查看 {count} 份 {role === 'finance' ? '财务' : role} 专属文档，已自动隔离</span>
            {member ? (
              <button type="button" className="vb-chip-btn vb-chip-btn--guard" disabled={switchingMember}
                onClick={() => onSelectMember(member.id)}>
                {role === 'finance' ? '切换财务身份查看' : `切换 ${role} 身份查看`}
              </button>
            ) : <span>请联系对应权限负责人核实</span>}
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
              切换至「{cand}」继续提问
            </button>
          ))}
        </div>
      ) : null}

      {/* Citation pills & Engineering action bar */}
      {trace && !isStreaming ? (
        <div className="vb-answer-footer">
          {footerCitations.map((docId, i) => (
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

          {!readOnly && !restrictedRoles.length && (trace.state === 'GAP' || (trace.state === 'CONFLICT' && citations.length < 2)) ? (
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
              {trace.state === 'CONFLICT' ? '修订以解决冲突' : '补充文档'}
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
              对比直接问模型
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
              {caseState.status === 'saved' ? '已加入校验题库' :
                caseState.status === 'saving' ? '保存中…' :
                caseState.status === 'error' ? '保存失败，重试' : '加入校验题库'}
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
            <strong>已记录反馈：</strong>
            <span>{FEEDBACK_KIND_LABEL[feedback.type] ?? (feedback.type || feedback.status)}</span>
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
                <RotateCw size={11} /> 重试识别
              </button>
            ) : null}
            {(feedback.changeId || feedback.draftId || feedback.type) ? (
              <button
                type="button"
                className="vb-chip-btn"
                style={{ height: '20px', fontSize: '10.5px' }}
                onClick={() => onInspectSignalTarget?.(feedback)}
              >
                查看处理去向
              </button>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}
