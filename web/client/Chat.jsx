import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, BookOpen, Briefcase, CalendarDays, ChevronDown,
  FileText, Layers3, LoaderCircle, Scale, SendHorizontal,
} from 'lucide-react';
import { Button, EmptyState, Loading, Notice } from './ui';
import { OutgoingTurn, Turn, useTurns } from './Turns';

const sampleProject = '星火增长';
const sampleSourceOrder = new Map([
  ['new_user_subsidy', 0],
  ['spark_popup_cap', 1],
  ['spark_onboarding_72h', 2],
  ['spark_kol_settlement', 3],
  ['ab_experiment_sop', 4],
  ['subsidy_approval_redline', 5],
]);
const suggestions = [
  {
    title: '现行补贴与版本演进',
    question: '星火增长现在新客首单补贴上限是多少？一线城市能叠加吗？',
    project: '星火增长',
    icon: Briefcase,
    tone: 'blue',
  },
  {
    title: '长会纪要尾段拍板',
    question: '星火增长 Q4 端内营销弹窗每天最多弹几次？有没有例外情况？',
    project: '星火增长',
    icon: FileText,
    tone: 'green',
  },
  {
    title: '跨项目同名策略澄清',
    question: '新客补贴政策目前是怎么规定的？',
    project: null,
    icon: Layers3,
    tone: 'amber',
  },
  {
    title: '双口径规则冲突识别',
    question: '创作者收到限流扣分通知后，几天内可以提交申诉？',
    project: '青云创作者',
    icon: Scale,
    tone: 'blue',
  },
];

function Hero() {
  return (
    <section className="chat-hero" aria-labelledby="chat-title">
      <div className="chat-hero-copy">
        <h1 id="chat-title">团队问答</h1>
        <p>提一个工作中的问题，从团队资料里找到有依据的答案。</p>
      </div>
      <div className="chat-hero-dots" aria-hidden="true" />
      <img className="chat-hero-image" src="/knowledge-folder.webp" alt="" width="620" height="414" />
    </section>
  );
}

function ProjectPicker({ project, projects, onChange }) {
  return (
    <label className="chat-scope">
      <Layers3 size={16} aria-hidden="true" />
      <span>项目</span>
      <select aria-label="项目" value={project ?? ''} onChange={(event) => onChange(event.target.value || null)}>
        <option value="">自动识别</option>
        {projects.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
      <ChevronDown className="chat-scope-chevron" size={14} aria-hidden="true" />
    </label>
  );
}

function DatePicker({ asOf, onChange }) {
  return (
    <label className="chat-scope">
      <CalendarDays size={16} aria-hidden="true" />
      <span>日期</span>
      <input aria-label="规则查询日期" type="date" value={asOf}
        onChange={(event) => { if (event.target.value) onChange(event.target.value); }} />
    </label>
  );
}

function Composer({
  input, draft, setDraft, project, projects, onProjectChange,
  asOf, onDateChange, send, sending, disabled, welcome,
}) {
  function submit(event) {
    event.preventDefault();
    send(draft);
  }

  return (
    <form className={`chat-composer ${welcome ? 'chat-composer--welcome' : ''}`} onSubmit={submit}>
      <textarea
        ref={input}
        aria-label="输入问题"
        placeholder={welcome ? '想了解哪条团队规则？' : '继续提问，或补充你的情况…'}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault();
            send(draft);
          }
        }}
        rows={3}
        maxLength={5000}
        readOnly={disabled}
      />
      <div className="chat-composer-footer">
        <div className="chat-composer-scope">
          <ProjectPicker project={project} projects={projects} onChange={onProjectChange} />
          <DatePicker asOf={asOf} onChange={onDateChange} />
        </div>
        <Button type="submit" variant="primary" className="chat-send" aria-label="发送问题" title="发送问题"
          disabled={!draft.trim() || sending || disabled}>
          {sending ? <LoaderCircle className="ui-spinner" size={20} /> : <SendHorizontal size={20} />}
        </Button>
      </div>
    </form>
  );
}

function Suggestions({ onAsk, disabled }) {
  return (
    <section className="chat-suggestions" aria-labelledby="suggestion-title">
      <h2 id="suggestion-title">试试这些问题</h2>
      <div className="chat-suggestion-grid">
        {suggestions.map(({ title, question, project, icon: Icon, tone }) => (
          <button className="chat-suggestion" type="button" key={title} disabled={disabled}
            onClick={() => onAsk(question, project)}>
            <span className={`chat-suggestion-icon chat-suggestion-icon--${tone}`}><Icon size={23} /></span>
            <span className="chat-suggestion-copy"><strong>{title}</strong><span>{question}</span></span>
            <ArrowRight size={17} className="chat-suggestion-arrow" aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  );
}

function SourceList({ api, project, asOf, navigate, sample }) {
  const [sources, setSources] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ asOf });
    if (project) params.set('project', project);
    api(`/documents?${params}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) {
        const latest = data.documents.filter((doc) => doc.state === 'active')
          .sort((first, second) => second.valid_from.localeCompare(first.valid_from));
        if (sample) latest.sort((first, second) => (
          (sampleSourceOrder.get(first.rule_key) ?? sampleSourceOrder.size)
          - (sampleSourceOrder.get(second.rule_key) ?? sampleSourceOrder.size)
        ));
        setSources(latest.slice(0, 6));
        setError(null);
      }
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure);
    });
    return () => controller.abort();
  }, [api, project, asOf, attempt, sample]);

  const browse = () => navigate('knowledge', { project });
  return (
    <section className="chat-sources" aria-labelledby="source-title">
      <header>
        <h2 id="source-title">工作区资料</h2>
        <button type="button" className="ui-link" onClick={browse}>查看知识库 <ArrowRight size={16} /></button>
      </header>
      {error ? (
        <Notice title="资料加载失败" actions={<Button size="sm" onClick={() => setAttempt((value) => value + 1)}>重试</Button>}>
          {error.message}
        </Notice>
      ) : sources === null ? <Loading>正在加载资料…</Loading> : sources.length ? (
        <div className="chat-source-list">
          {sources.map((doc) => (
            <button key={doc.id} type="button" className="chat-source-row"
              onClick={() => navigate('knowledge', { project: doc.project ?? project, documentId: doc.id })}>
              <span className="chat-source-name">
                <span className="chat-source-icon" aria-hidden="true"><FileText size={17} /></span>
                <strong>{doc.title || doc.id}</strong>
              </span>
              <span className="chat-source-owner">负责人 {doc.owner || '—'}</span>
              <span className="chat-source-date">{doc.valid_from || '—'}</span>
              <ArrowUpRight size={15} className="chat-source-arrow" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : (
        <div className="ui-card">
          <EmptyState icon={<BookOpen size={22} />} title="当前范围内还没有资料"
            description="添加团队规则后，提问时就能打开答案引用的原文。"
            actions={<Button variant="secondary" onClick={browse}>打开知识库</Button>} />
        </div>
      )}
    </section>
  );
}

export default function Chat({
  workspace, member, sessionId, createSession, switchingSession, onTurn, onReturnSession,
  project, asOf, contextVersion, active,
  onProjectChange, onDateChange, api, navigate, route, onEvidence,
}) {
  const [draft, setDraft] = useState(route.params.question ?? '');
  const input = useRef(null);
  const tail = useRef(null);
  const lastSession = useRef(sessionId);
  const lastContext = useRef(contextVersion);
  const conversation = useTurns({ api, sessionId, createSession, onTurn, active });
  const { turns, outbox, sending, loading, loadError, readOnly } = conversation;
  const parentTrace = route.params.traceId;
  const isWelcome = !turns.length && !outbox && !loading && !loadError && !readOnly;
  const lastTurn = turns.at(-1);
  const messageId = lastTurn?.id;

  useEffect(() => {
    if (!active) return;
    if (route.params.question) setDraft(route.params.question);
    else if (lastSession.current !== sessionId) setDraft('');
    lastSession.current = sessionId;
  }, [route.params.question, sessionId, active]);

  useEffect(() => {
    if (active && !switchingSession && !loading && !readOnly && !loadError) {
      input.current?.focus({ preventScroll: true });
    }
  }, [active, sessionId, switchingSession, loading, readOnly, loadError, route.params.question]);

  useEffect(() => {
    if (!active) return;
    if (parentTrace) {
      document.getElementById(parentTrace)?.scrollIntoView({ block: 'center' });
      return;
    }
    if (messageId || outbox) tail.current?.scrollIntoView({ block: 'end' });
  }, [parentTrace, messageId, outbox?.id, active]);

  function send(raw, selectedProject = project, selectedDate = asOf, clarify = false) {
    const question = raw.trim();
    if (!question || switchingSession || sending || outbox || loading || loadError || readOnly) return;
    const resetContext = !clarify && (contextVersion !== lastContext.current || selectedProject !== project);
    lastContext.current = contextVersion;
    setDraft('');
    conversation.send(question, selectedProject, selectedDate, resetContext);
  }

  function askSample(question, targetProject = sampleProject) {
    if (project !== targetProject) onProjectChange(targetProject);
    send(question, targetProject);
  }

  if (!active) return null;

  const composer = (
    <Composer input={input} draft={draft} setDraft={setDraft} project={project}
      projects={workspace.projects} onProjectChange={onProjectChange} asOf={asOf}
      onDateChange={onDateChange} send={send} sending={sending} welcome={isWelcome}
      disabled={Boolean(outbox?.error || switchingSession || loading || loadError || readOnly)} />
  );

  if (isWelcome) {
    return (
      <div className="chat-home">
        <Hero />
        {composer}
        {workspace.template === 'sample' && workspace.projects.includes(sampleProject)
          ? <Suggestions onAsk={askSample} disabled={switchingSession || sending} /> : null}
        <SourceList api={api} project={project} asOf={asOf} navigate={navigate} sample={workspace.template === 'sample'} />
      </div>
    );
  }

  return (
    <section className="chat-conversation" aria-label="团队问答">
      <div className="chat-transcript">
        {loading && !turns.length && !outbox ? <Loading>正在打开会话…</Loading> : null}
        {loadError ? (
          <Notice title="无法打开这段会话" actions={
            <>
              <Button size="sm" variant="ghost" onClick={onReturnSession}>返回当前会话</Button>
              <Button size="sm" onClick={conversation.retryLoad}>重试</Button>
            </>
          }>{loadError.message}</Notice>
        ) : null}
        {turns.map((turn) => (
          <Turn key={turn.id} turn={turn} member={readOnly ? turn.member : member} onEvidence={onEvidence} readOnly={readOnly}
            canClarify={!readOnly && !switchingSession && !outbox && turn.id === messageId}
            onClarify={(candidate, previous) => {
              onProjectChange(candidate, { keepContext: true });
              onDateChange(previous.as_of, { keepContext: true });
              send(candidate, null, previous.as_of, true);
            }}
            api={api} navigate={navigate} retryFeedback={conversation.retryFeedback} />
        ))}
        {outbox ? <OutgoingTurn turn={outbox} member={member} sending={sending} onRetry={conversation.retry} onEdit={() => {
          setDraft(outbox.question);
          conversation.discard();
          requestAnimationFrame(() => input.current?.focus());
        }} /> : null}
        <div className="chat-tail" ref={tail} />
      </div>
      {readOnly ? <div className="chat-read-only">正在查看同事的历史会话。</div> : composer}
    </section>
  );
}
