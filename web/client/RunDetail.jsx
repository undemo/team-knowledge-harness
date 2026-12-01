import { Activity, ArrowRight, CircleHelp, FileText, GitBranch, ListChecks, MessageSquareText } from 'lucide-react';
import { Button, EmptyState, Loading, Notice } from './ui.jsx';
import { dateTime, MarkdownBody, PhaseTag, shortSha } from './workflow.jsx';

const stages = {
  knowledge: { title: '处理知识变更', icon: FileText },
  draft: { title: '整理事实异议', icon: MessageSquareText },
  verifier: { title: '生成回归用例', icon: ListChecks },
  strategy: { title: '更新回答策略', icon: GitBranch },
};

export function SignalList({ signals, navigate, onEvidence, members = [] }) {
  if (!signals?.length) return <EmptyState icon={<MessageSquareText size={21} />} title="暂无可查看的反馈依据" />;
  return (
    <div className="wf-signals">
      {signals.map((signal) => {
        const trace = signal.nextTrace;
        const previous = signal.previousTrace;
        const text = signal.input ?? trace?.question ?? signal.claimed_fact ?? signal.hindsight_hint;
        const member = signal.member?.name ?? signal.member ?? members.find((entry) => entry.id === signal.user_id)?.name;
        const sessionId = signal.sessionId ?? trace?.session_id ?? previous?.session_id;
        const traceId = signal.turnId ?? trace?.trace_id ?? signal.next_trace_id;
        const citations = trace?.citations?.length ? trace.citations : (previous?.citations ?? []);
        const citationTraceId = trace?.citations?.length ? traceId : previous?.trace_id;
        return (
          <article className="wf-signal" key={signal.id ?? signal.signal_id}>
            <div className="wf-signal-heading">
              <span className="wf-avatar">{(member ?? '成').slice(0, 1)}</span>
              <strong>{member ?? '成员'}</strong>
              {sessionId ? <button type="button" className="ui-link" onClick={() => navigate('chat', { sessionId, traceId })}>查看对话<ArrowRight size={14} /></button> : null}
            </div>
            {signal.question ?? previous?.question ? <p className="wf-muted">{signal.question ?? previous.question}</p> : null}
            {text ? <blockquote>{text}</blockquote> : null}
            {citations.length && citationTraceId ? (
              <div className="wf-chips">{citations.map((docId) => <Button size="sm" key={docId} onClick={() => onEvidence?.({ traceId: citationTraceId, docId })}><FileText size={14} />{docId}</Button>)}</div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

export default function RunDetail({ run, error, retry, restart, restarting, restartError, navigate, remainingCount }) {
  if (error) return <Notice title="无法读取作业" actions={<Button onClick={retry}>重试</Button>}>{error.message}</Notice>;
  if (!run) return <Loading>正在读取运行记录…</Loading>;
  const events = run.events ?? [];
  const changeIds = run.result?.changeIds ?? [];
  const active = ['queued', 'running'].includes(run.status);
  const remaining = run.result?.remainingCount ?? remainingCount;
  return (
    <section className="ui-card wf-side-card wf-run">
      <div className="wf-section-heading">
        <div><h2>{run.kind === 'sleep' ? '学习周期' : '知识发布作业'}</h2><p className="wf-muted">{dateTime(run.created_at)} <span className="wf-mono" title={run.id}>{shortSha(run.id)}</span></p></div>
        <PhaseTag status={run.status} />
      </div>
      {active ? <Loading>{run.status === 'queued' ? '作业正在排队…' : '引擎正在处理，结果会自动更新。'}</Loading> : null}
      {run.error ? <Notice title="运行失败" actions={run.canRetry ? <Button disabled={restarting} onClick={restart}>{restarting ? '正在重试…' : '继续运行'}</Button> : null}>{run.error.message ?? run.error}</Notice> : null}
      {restartError ? <Notice>{restartError.message}</Notice> : null}
      {events.length ? (
        <ol className="wf-run-events">
          {events.map((event, index) => {
            const artifact = event.artifact ?? {};
            const changeId = event.changeId ?? artifact.id;
            const status = event.status ?? artifact.status;
            const details = stages[event.stage] ?? { title: event.stage, icon: Activity };
            const title = event.title ?? artifact.title;
            const Icon = details.icon;
            return (
              <li key={`${event.stage}-${index}`}>
                <span className="wf-file-icon"><Icon size={16} /></span>
                <div className="wf-grow">
                  <div className="wf-inline-meta"><strong>{details.title}</strong>{status ? <PhaseTag status={status} /> : null}</div>
                  {status !== 'noop' && title && title !== details.title ? <p>{title}</p> : null}
                  {artifact.mergeSha ? <span className="wf-muted wf-mono">{shortSha(artifact.mergeSha)}</span> : null}
                  {event.stage === 'verifier' && artifact.cases?.length ? <ul className="wf-run-cases">{artifact.cases.map((entry) => <li key={entry.id}>{entry.question ?? entry.id}</li>)}</ul> : null}
                  {artifact.diagnosis ? <MarkdownBody>{artifact.diagnosis}</MarkdownBody> : null}
                </div>
                {changeId ? <button className="ui-link" type="button" onClick={() => navigate('changes', { changeId })}>看详情<ArrowRight size={14} /></button> : null}
                {event.draftId ? <button className="ui-link" type="button" onClick={() => navigate('knowledge', { draftId: event.draftId })}>查看草案<ArrowRight size={14} /></button> : null}
              </li>
            );
          })}
        </ol>
      ) : !active && !run.error ? <p className="wf-muted">本轮没有可列出的步骤产物。</p> : null}
      {run.status === 'done' && remaining > 0 ? <p className="wf-run-followup"><CircleHelp size={16} />还有 {remaining} 组反馈继续积累。</p> : null}
      {changeIds.length ? <div className="wf-chips">{changeIds.map((id, index) => <Button key={id} onClick={() => navigate('changes', { changeId: id })}>查看{changeIds.length > 1 ? `第 ${index + 1} 项` : ''}变更<ArrowRight size={15} /></Button>)}</div> : null}
    </section>
  );
}
