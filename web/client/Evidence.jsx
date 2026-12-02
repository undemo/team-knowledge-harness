import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, FileText, PencilLine, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Markdown } from './content';
import { Button, IconButton, Loading, Notice, Tag } from './ui';
import { roleLabel } from './workflow.jsx';

function Document({ document, onEdit }) {
  const title = document.title ?? document.id;
  const header = /^# ([^\r\n]+)\r?\n/.exec(document.body ?? '');
  const body = header?.[1] === title ? document.body.slice(header[0].length).trimStart() : document.body;
  return (
    <>
      <div className="evidence-document">
        <div className="evidence-file-icon"><FileText size={21} /></div>
        <h3>{title}</h3>
        <dl className="evidence-meta">
          <div><dt>项目</dt><dd>{document.project || '团队通用'}</dd></div>
          <div><dt>负责人</dt><dd>{document.owner || '未指定'}</dd></div>
          <div><dt>生效日期</dt><dd>{document.valid_from || '—'}</dd></div>
          {document.valid_to ? <div><dt>失效日期</dt><dd>{document.valid_to}</dd></div> : null}
          {document.role ? <div><dt>可见角色</dt><dd>{roleLabel(document.role)}</dd></div> : null}
          <div><dt>文档 ID</dt><dd><code>{document.id}</code></dd></div>
          {document.sha ? (
            <div><dt>版本</dt><dd><Tag><code title={document.sha}>{document.sha.slice(0, 8)}</code></Tag></dd></div>
          ) : null}
        </dl>
      </div>
      <div className="evidence-body"><Markdown>{body}</Markdown></div>
      <footer className="evidence-footer">
        <Button variant="primary" onClick={() => onEdit(document)}><PencilLine size={16} /> 修订此资料</Button>
        {document.id === 'spark-subsidy-v2' ? (
          <button type="button" className="ui-link" onClick={() => onEdit(document, 'sample')}>
            起草示例修订 <ArrowRight size={15} />
          </button>
        ) : (
          <button type="button" className="ui-link" onClick={() => onEdit(document, 'view')}>
            在知识库打开 <ArrowRight size={15} />
          </button>
        )}
      </footer>
    </>
  );
}

export default function Evidence({ selection, onClose, api, navigate, mobile }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const focusTarget = useRef(null);
  const traceId = selection?.traceId;
  const docId = selection?.docId;
  const document = selection?.document;
  const current = result?.traceId === traceId && result?.docId === docId ? result : null;

  useEffect(() => {
    if (selection?.trigger) focusTarget.current = selection.trigger;
  }, [selection]);

  useEffect(() => {
    if (document || !traceId || !docId) return;
    const controller = new AbortController();
    const path = `/traces/${encodeURIComponent(traceId)}/evidence/${encodeURIComponent(docId)}`;
    api(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult({ traceId, docId, document: data });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ traceId, docId, error });
    });
    return () => controller.abort();
  }, [api, traceId, docId, document, attempt]);

  function edit(doc, mode = 'revision') {
    onClose();
    navigate('knowledge', {
      project: doc.project, documentId: doc.id, edit: mode === 'view' ? undefined : 'revision',
      sample: mode === 'sample' ? '1' : undefined,
    });
  }

  return (
    <Dialog.Root open={Boolean(selection)} modal={mobile} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        {mobile ? <Dialog.Overlay className="dialog-overlay" /> : null}
        <Dialog.Content className="evidence-drawer" aria-describedby={undefined}
          onInteractOutside={(event) => { if (!mobile) event.preventDefault(); }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const trigger = focusTarget.current;
            if (trigger?.isConnected) trigger.focus();
          }}>
          <header className="evidence-header">
            <Dialog.Title>{traceId ? '引用原文' : '资料原文'}</Dialog.Title>
            <Dialog.Close asChild><IconButton label="关闭原文"><X size={19} /></IconButton></Dialog.Close>
          </header>
          {document || current?.document ? (
            <Document document={document ?? current.document} onEdit={edit} />
          ) : current?.error ? (
            <div className="evidence-status">
              <Notice title="原文加载失败" actions={
                <Button size="sm" onClick={() => {
                  setResult(null);
                  setAttempt((value) => value + 1);
                }}>重试</Button>
              }>{current.error.message}</Notice>
            </div>
          ) : <div className="evidence-status"><Loading>正在读取文档版本…</Loading></div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
