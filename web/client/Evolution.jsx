import { useCallback, useRef, useState } from 'react';
import { ArrowRight, ChevronRight, CircleHelp, Clock3, GitBranch, MessageSquareText, Play, Sprout } from 'lucide-react';
import { Button, EmptyState, Loading, Notice, PageHeader, Tag } from './ui.jsx';
import RunDetail, { SignalList } from './RunDetail.jsx';
import { dateTime, Options, PhaseTag, projectId, projectLabel, roleLabel, Tabs, usePageResource, useRun } from './workflow.jsx';
import './pages.css';

const labels = {
  REPAIR: '团队叫法',
  ADVANCE: '流程追问',
  PUSHBACK: '事实异议',
};

const feedbackTabs = [
  { value: 'feedback', label: '待处理反馈' },
  { value: 'runs', label: '运行记录' },
  { value: 'gaps', label: '资料缺口' },
];

function SampleExercise({ navigate, scope }) {
  const project = scope || '星火增长';
  return (
    <section className="ui-card wf-side-card wf-exercise">
      <h2>试一次两位成员的团队叫法</h2>
      <ol>
        <li>先问一次团队内部的叫法，等系统回答。</li>
        <li>在同一会话里澄清这个词指什么，再等反馈归类。</li>
        <li>切换另一位模拟成员，重复这两步。切回维护者后，在团队进化查看独立成员数并运行学习周期。</li>
      </ol>
      <div className="wf-chips">
        <Button size="sm" onClick={() => navigate('chat', { project, question: '灰盾触发条件是什么？' })}>填入问题<ArrowRight size={14} /></Button>
        <Button size="sm" onClick={() => navigate('chat', { project, question: '灰盾就是我们对星火增长裂变防刷灰名单的内部叫法。同一 Wi-Fi 出口 24 小时超过几台设备会进裂变防刷灰名单？' })}>填入澄清<ArrowRight size={14} /></Button>
      </div>
      <p className="wf-muted">也可以换成你自己取的叫法。</p>
    </section>
  );
}

function FeedbackPanel({ group, navigate, onEvidence, minUsers }) {
  const isFact = group.kind === 'PUSHBACK';
  return (
    <section className="ui-card wf-side-card">
      <div className="wf-section-heading">
        <div><h2>反馈依据</h2><p className="wf-muted">{group.topic}</p></div>
        <PhaseTag status={group.status} />
      </div>
      <div className="wf-feedback-threshold">
        <CircleHelp size={17} />
        {isFact ? '事实异议需要负责人补充权威材料。' : `已有 ${group.memberCount} 位独立成员反馈。同主题至少需要 ${minUsers} 位独立成员才会形成学习提案。`}
      </div>
      <SignalList signals={group.signals} navigate={navigate} onEvidence={onEvidence} />
      {group.draftId ? <Button onClick={() => navigate('knowledge', { draftId: group.draftId, project: group.project })}>查看待核实草案<ArrowRight size={15} /></Button> : null}
      {group.changeId ? <Button onClick={() => navigate('changes', { changeId: group.changeId })}>查看相关变更<ArrowRight size={15} /></Button> : null}
    </section>
  );
}

function GapList({ gaps, projects, navigate }) {
  if (!gaps.length) return <EmptyState icon={<CircleHelp size={23} />} title="暂无资料缺口" description="团队问答遇到缺依据的问题后，可以在这里追踪补充情况。" />;
  return (
    <div className="ui-card wf-list">
      {gaps.map((gap) => (
        <article className="wf-list-row wf-gap-row" key={gap.gap_id ?? gap.id}>
          <span className="wf-file-icon"><CircleHelp size={17} /></span>
          <div className="wf-list-title"><strong>{gap.question}</strong><small>{projectLabel(projects, gap.project)} · {gap.asked_as_of ?? '提问日期未记录'}</small>{gap.missing_premise ? <p>{gap.missing_premise}</p> : null}</div>
          <PhaseTag status={gap.status}>{gap.status === 'open' && gap.scheduled_as_of ? `待 ${gap.scheduled_as_of} 复答` : undefined}</PhaseTag>
          {gap.status === 'open' ? <Button size="sm" onClick={() => navigate('knowledge', { edit: 'new', gapId: gap.gap_id ?? gap.id, project: gap.project, question: gap.question })}>补充资料</Button> : null}
          {gap.status === 'resolved' && gap.resolved_by ? <Button size="sm" onClick={() => navigate('chat', { project: gap.project, question: gap.question })}>复问原问题</Button> : null}
        </article>
      ))}
    </div>
  );
}

export default function Evolution({ api, workspace, member, project, navigate, route, onEvidence }) {
  const params = route.params;
  const projects = workspace?.projects ?? [];
  const scope = params.scope === 'workspace' ? '' : (params.project ?? project ?? projectId(projects[0] ?? ''));
  const scopeParams = scope ? { project: scope } : { scope: 'workspace' };
  const [revision, setRevision] = useState(0);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(null);
  const tab = params.tab ?? 'feedback';
  const changeTab = (value) => navigate('evolution', { tab: value, ...scopeParams });
  const path = scope ? `/evolution?project=${encodeURIComponent(scope)}` : '/evolution';
  const { data, loading, error: listError } = usePageResource(api, path, revision);
  const onFinished = useCallback(() => setRevision((value) => value + 1), []);
  const selectedRun = params.runId ?? (tab === 'runs' ? data?.runs?.[0]?.id : null);
  const runRecord = useRun(api, selectedRun, onFinished);
  const groups = data?.groups ?? [];
  const gaps = data?.gaps ?? [];
  const runs = data?.runs ?? [];
  const selectedGroup = groups.find((entry) => entry.id === params.groupId
    || entry.signals?.some((signal) => (signal.id ?? signal.signal_id) === params.feedbackId)) ?? groups[0];
  const canRun = member?.permission === 'maintainer';
  const changeScope = (value) => {
    requestId.current = null;
    navigate('evolution', { tab, ...(value ? { project: value } : { scope: 'workspace' }) });
  };
  async function start() {
    if (!canRun) return;
    setError('');
    setStarting(true);
    requestId.current ??= crypto.randomUUID();
    try {
      const result = await api('/runs', {
        method: 'POST',
        body: { kind: 'sleep', scope: scope ? 'project' : 'workspace', project: scope || null, requestId: requestId.current },
      });
      requestId.current = null;
      navigate('evolution', { tab: 'runs', runId: result.runId, ...scopeParams });
      onFinished();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setStarting(false);
    }
  }
  return (
    <div className="wf-page">
      <PageHeader title="团队进化" description="查看成员的纠正与追问，追踪它们如何形成团队改进。" actions={canRun ? <Button variant="primary" disabled={starting || ['running', 'queued'].includes(runRecord.run?.status)} onClick={start}><Play size={16} />{starting ? '正在启动…' : '运行学习周期'}</Button> : null} />
      <div className="wf-inner">
        <div className="wf-toolbar wf-scope-bar">
          <span className="wf-muted">执行范围</span>
          <Options label="执行范围" value={scope} onChange={changeScope} options={[
            ...projects.map((entry) => ({ value: projectId(entry), label: projectLabel(projects, projectId(entry)) })),
            { value: '', label: '全工作区' },
          ]} />
          {scope ? <Tag tone="neutral">{roleLabel(member?.role)}</Tag> : null}
        </div>
        {error ? <div className="wf-form-notice"><Notice title="无法启动学习周期">{error}</Notice></div> : null}
        <Tabs options={feedbackTabs} value={tab} onChange={changeTab} label="团队进化视图" />
        <div className="wf-tab-content">
          {listError ? <Notice title="无法读取团队进化记录" actions={<Button onClick={onFinished}>重试</Button>}>{listError.message}</Notice> : null}
          {tab === 'feedback' ? (
            loading ? <Loading /> : groups.length ? (
              <div className="wf-split">
                <section className="ui-card wf-list" aria-label="待处理反馈">
                  {groups.map((group) => (
                    <button type="button" className="wf-list-row" aria-pressed={selectedGroup?.id === group.id} key={group.id} onClick={() => navigate('evolution', { ...scopeParams, groupId: group.id })}>
                      <span className="wf-file-icon"><MessageSquareText size={17} /></span>
                      <span className="wf-list-title"><strong>{group.topic}</strong><small>{labels[group.kind] ?? group.kind} · {group.memberCount} 位独立成员</small></span>
                      <PhaseTag status={group.status} /><ChevronRight size={15} />
                    </button>
                  ))}
                </section>
                {selectedGroup ? <FeedbackPanel group={selectedGroup} navigate={navigate} onEvidence={onEvidence} minUsers={data?.minUsers ?? 2} /> : null}
              </div>
            ) : !listError ? <EmptyState icon={<Sprout size={24} />} title="暂无团队反馈" description="在团队问答中用自己的话补充一个内部叫法、追问下一步，或指出事实有误。" actions={<Button variant="primary" onClick={() => navigate('chat', { project: scope })}>去团队问答<ArrowRight size={15} /></Button>} /> : null
          ) : null}
          {tab === 'feedback' && !loading && !listError && workspace?.template === 'sample' && (!scope || scope === '星火增长') ? <SampleExercise navigate={navigate} scope={scope} /> : null}
          {tab === 'runs' ? (
            selectedRun || runs.length ? (
              <div className="wf-split">
                <section className="ui-card wf-list" aria-label="运行记录">
                  {runs.map((run) => (
                    <button type="button" className="wf-list-row" key={run.id} aria-pressed={run.id === selectedRun} onClick={() => navigate('evolution', { tab: 'runs', ...scopeParams, runId: run.id })}>
                      <span className="wf-file-icon"><Clock3 size={16} /></span>
                      <span className="wf-list-title"><strong>{run.kind === 'sleep' ? '学习周期' : '知识发布'}</strong><small>{dateTime(run.created_at)}</small></span>
                      <PhaseTag status={run.status} />
                    </button>
                  ))}
                </section>
                <RunDetail {...runRecord} navigate={navigate} remainingCount={groups.filter((group) => group.status === 'watching').length} />
              </div>
            ) : loading ? <Loading /> : !listError ? <EmptyState icon={<GitBranch size={23} />} title="暂无运行记录" description="运行学习周期后，可以在这里核对新增的回归题和回答策略变更。" /> : null
          ) : null}
          {tab === 'gaps' && !listError ? loading ? <Loading /> : <GapList gaps={gaps} projects={projects} navigate={navigate} /> : null}
        </div>
      </div>
    </div>
  );
}
