import * as Dialog from '@radix-ui/react-dialog';
import { Building2, Check, Copy, Link2, Plus, UserRound, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Field, IconButton, Notice, Tag } from './ui';

export const permissionLabels = { maintainer: '维护者', owner: '知识负责人', member: '成员' };

export function Avatar({ member }) {
  return <span className="member-avatar" aria-hidden="true">{member.name.slice(0, 1)}</span>;
}

function WorkspaceOptions({ workspace, workspaces, actions, pick, run, busy }) {
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('sample');
  return (
    <>
      <div className="workspace-options">
        {workspaces.map((choice) => (
          <button className="workspace-option" key={choice.id} type="button" disabled={busy || choice.id === workspace.id}
            onClick={() => run(async () => pick(await actions.select(choice.id)))}>
            <Building2 size={18} /> <span>{choice.name}</span>
            {choice.id === workspace.id ? <Check size={18} className="workspace-check" aria-label="当前工作区" /> : null}
          </button>
        ))}
      </div>
      <form className="workspace-create" onSubmit={(event) => {
        event.preventDefault();
        run(async () => pick(await actions.create({ name: name.trim() || undefined, template })));
      }}>
        <h3>创建工作区</h3>
        <Field label="工作区名称">
          <input className="ui-input" value={name} onChange={(event) => setName(event.target.value)}
            placeholder="可选，输入团队或项目名称" maxLength={80} />
        </Field>
        <fieldset className="workspace-templates">
          <legend>初始资料</legend>
          <label><input type="radio" name="template" value="sample" checked={template === 'sample'}
            onChange={() => setTemplate('sample')} /> 示例工作区</label>
          <label><input type="radio" name="template" value="blank" checked={template === 'blank'}
            onChange={() => setTemplate('blank')} /> 空白工作区</label>
        </fieldset>
        <Button variant="primary" type="submit" disabled={busy}><Plus size={16} /> 创建工作区</Button>
      </form>
    </>
  );
}

function MemberOptions({ workspace, actions, pick, run, busy }) {
  const { member, members } = workspace;
  const invitations = members.filter((candidate) => candidate.id !== member.id);
  const [inviteMember, setInviteMember] = useState(invitations[0]?.id ?? '');
  const [inviteUrl, setInviteUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const switchable = members.filter((candidate) => candidate.id === member.id || candidate.simulated);

  function createLink() {
    run(async () => {
      const { token } = await actions.api('/invitations', { method: 'POST', body: { memberId: inviteMember } });
      const url = new URL(window.location.href);
      url.search = new URLSearchParams({ join: token }).toString();
      url.hash = '';
      setInviteUrl(url.toString());
      setCopied(false);
    });
  }

  async function copyLink(event) {
    const linkInput = event.currentTarget.parentElement.querySelector('input');
    linkInput.focus();
    linkInput.select();
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <div className="workspace-options">
        {switchable.map((candidate) => (
          <button className="workspace-option" type="button" key={candidate.id} disabled={busy || candidate.id === member.id}
            onClick={() => run(async () => pick(await actions.selectMember(candidate.id)))}>
            <Avatar member={candidate} />
            <span><strong>{candidate.name}</strong><small>{permissionLabels[candidate.permission]}</small></span>
            {candidate.simulated ? <Tag tone="blue">模拟成员</Tag> : null}
            {candidate.id === member.id ? <Check size={18} className="workspace-check" aria-label="当前身份" /> : null}
          </button>
        ))}
      </div>
      {member.permission === 'maintainer' && invitations.length ? (
        <section className="workspace-create">
          <h3>邀请成员加入</h3>
          <Field label="选择加入身份">
            <select className="ui-input" value={inviteMember} onChange={(event) => {
              setInviteMember(event.target.value);
              setInviteUrl('');
            }}>
              {invitations.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>{candidate.name} · {permissionLabels[candidate.permission]}</option>
              ))}
            </select>
          </Field>
          <Button onClick={createLink} disabled={busy}><Link2 size={16} /> 生成邀请链接</Button>
          {inviteUrl ? (
            <div className="workspace-copy">
              <input className="ui-input" aria-label="邀请链接" value={inviteUrl} readOnly onFocus={(event) => event.target.select()} />
              <Button onClick={copyLink}><Copy size={15} /> {copied ? '已复制' : '复制'}</Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

export default function WorkspaceDialog({ panel, workspace, workspaces, actions, onClose, onSwitch, trigger }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { if (panel) setError(null); }, [panel]);

  async function run(action) {
    setBusy(true);
    setError(null);
    try { await action(); } catch (failure) { setError(failure); }
    finally { setBusy(false); }
  }

  const memberPanel = panel === 'member';
  return (
    <Dialog.Root open={Boolean(panel)} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="workspace-dialog" aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (trigger?.isConnected) trigger.focus();
          }}>
          <header>
            {memberPanel ? <UserRound size={21} /> : <Building2 size={21} />}
            <Dialog.Title>{memberPanel ? '工作区成员' : '工作区'}</Dialog.Title>
            <Dialog.Close asChild><IconButton label="关闭" disabled={busy}><X size={19} /></IconButton></Dialog.Close>
          </header>
          <div className="workspace-dialog-body">
            {error ? <Notice title="操作未完成">{error.message}</Notice> : null}
            {memberPanel
              ? <MemberOptions workspace={workspace} actions={actions} pick={onSwitch} run={run} busy={busy} />
              : <WorkspaceOptions workspace={workspace} workspaces={workspaces} actions={actions} pick={onSwitch} run={run} busy={busy} />}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
