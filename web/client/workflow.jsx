import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Tag } from './ui.jsx';

export { Markdown as MarkdownBody } from './content.jsx';

const LABELS = {
  approved: ['生效中', 'success'],
  published: ['已发布', 'success'],
  committed: ['已提交', 'success'],
  merged: ['已合入', 'success'],
  pending: ['待处理', 'neutral'],
  scheduled: ['已合入，待生效', 'info'],
  expired: ['已失效', 'neutral'],
  superseded: ['已被替代', 'neutral'],
  draft: ['待核实', 'warning'],
  open: ['待补充', 'warning'],
  resolved: ['已解决', 'success'],
  blocked: ['校验未通过', 'warning'],
  rejected: ['校验未通过', 'error'],
  failed: ['运行失败', 'error'],
  queued: ['排队中', 'neutral'],
  running: ['运行中', 'info'],
  completed: ['已完成', 'success'],
  succeeded: ['已完成', 'success'],
  done: ['已完成', 'success'],
  watching: ['继续积累', 'neutral'],
  ready: ['达到人数门槛', 'info'],
  used: ['已用于变更', 'success'],
  noop: ['无变更', 'neutral'],
  reverted: ['已回退', 'neutral'],
  RESOLVED: ['已回答', 'success'],
  CLARIFY: ['待澄清', 'warning'],
  GAP: ['缺依据', 'warning'],
  CONFLICT: ['有冲突', 'error'],
};

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export const roleLabel = (role) => ({ team: '团队成员', finance: '财务', legal: '法务', ops: '运营', hr: '人事' })[role] ?? role ?? '团队成员';
export const projectLabel = (projects, project) => projects?.find((item) => projectId(item) === project)?.name ?? project ?? '通用资料';
export const projectId = (project) => typeof project === 'string' ? project : project.id ?? project.name;
export const shortSha = (sha) => sha?.slice(0, 7) || '—';
export const localDate = () => new Intl.DateTimeFormat('sv-SE').format(new Date());
export const dateTime = (value) => value ? dateFormat.format(new Date(value)) : '—';
export const titleOf = (doc) => doc?.title ?? doc?.body?.match(/^#\s+(.+)$/m)?.[1] ?? doc?.id;
export const documentText = (doc) => {
  const body = doc?.body ?? '';
  return body.startsWith(`# ${titleOf(doc)}\n`) ? body.slice(body.indexOf('\n') + 1).trimStart() : body;
};

export function PhaseTag({ status, children, tone }) {
  const [label, color] = LABELS[status] ?? [status, 'neutral'];
  return <Tag tone={tone ?? color}>{children ?? label ?? '—'}</Tag>;
}

export function Options({ value, onChange, options, label, className = '', ...props }) {
  return (
    <span className={`wf-select ${className}`}>
      <select className="ui-input" aria-label={label} value={value} onChange={(e) => onChange(e.currentTarget.value)} {...props}>
        {options.map(({ value: key, label: text }) => <option value={key} key={key}>{text}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
}

export function Tabs({ options, value, onChange, label }) {
  return (
    <div className="wf-tabs" role="group" aria-label={label}>
      {options.map(({ value: key, label: text }) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>
      ))}
    </div>
  );
}

export function usePageResource(api, path, revision = 0) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setResult({ path, revision, data }); },
      (error) => { if (!controller.signal.aborted) setResult({ path, revision, error }); },
    );
    return () => controller.abort();
  }, [api, path, revision]);
  if (!path) return {};
  return result?.path === path && (result.revision === revision || result.data) ? result : { loading: true };
}

export function useRun(api, id, onFinished) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState(null);
  const finishedRuns = useRef(new Set());
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const run = await api(`/runs/${encodeURIComponent(id)}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setResult({ id, run });
        if (['queued', 'running'].includes(run.status)) timer = setTimeout(refresh, 1400);
        else if (!finishedRuns.current.has(id)) {
          finishedRuns.current.add(id);
          onFinished?.(run);
        }
      } catch (error) {
        if (!controller.signal.aborted) setResult({ id, error });
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [api, id, retry, onFinished]);
  function refresh() {
    setResult(null);
    setRetry((n) => n + 1);
  }
  async function restart() {
    setRestartError(null);
    setRestarting(true);
    try {
      await api(`/runs/${encodeURIComponent(id)}/retry`, { method: 'POST', body: {} });
      finishedRuns.current.delete(id);
      refresh();
    } catch (error) {
      setRestartError({ id, error });
    } finally {
      setRestarting(false);
    }
  }
  return { ...(result?.id === id ? result : {}), retry: refresh, restart, restarting, restartError: restartError?.id === id ? restartError.error : null };
}

export function downloadRecord(name, record) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
