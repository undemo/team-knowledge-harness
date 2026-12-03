import { useId, useRef } from 'react';
import { ChevronDown, CircleAlert, History, LoaderCircle } from 'lucide-react';

export function Button({ children, variant = 'secondary', size = 'md', className = '', type = 'button', ...props }) {
  return (
    <button type={type} className={`ui-button ui-button--${variant} ui-button--${size} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function IconButton({ label, children, className = '', ...props }) {
  return (
    <Button variant="ghost" className={`ui-icon-button ${className}`} aria-label={label} title={label} {...props}>
      {children}
    </Button>
  );
}

export function Select({ children, ...props }) {
  return (
    <span className="vb-select-wrap">
      <select {...props}>{children}</select>
      <ChevronDown size={12} aria-hidden="true" />
    </span>
  );
}

export function DateScopeControl({ asOf, anchors, onChange }) {
  const id = useId();
  const trigger = useRef(null);
  const menu = useRef(null);

  return (
    <div className="vb-date-control vb-scope-control">
      <label className="vb-date-field">
        <span className="vb-scope-label">日期</span>
        <input
          type="date"
          className="vb-scope-date"
          aria-label="业务生效日期"
          value={asOf}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {anchors.length ? (
        <>
          <button ref={trigger} type="button" className="vb-chip-btn vb-date-anchor-trigger" popoverTarget={id}
            aria-label="时间轴锚点" title="时间轴锚点">
            <History size={14} aria-hidden="true" />
          </button>
          <div ref={menu} id={id} popover="auto" className="vb-popover vb-date-popover" role="group" aria-label="时间轴锚点">
            {anchors.map(({ date, label }) => (
              <button key={date} type="button" className="vb-popover-option" aria-pressed={date === asOf} onClick={() => {
                onChange(date);
                menu.current.hidePopover();
                trigger.current.focus();
              }}>
                <span>{label}</span>
                <time className="vb-mono" dateTime={date}>{date}</time>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function PageHeader({ title, description, actions, children }) {
  return (
    <header className="ui-page-header">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
        {children}
      </div>
      {actions ? <div className="ui-page-actions">{actions}</div> : null}
    </header>
  );
}

export function Tag({ children, tone = 'neutral', className = '', ...props }) {
  return <span className={`ui-tag ui-tag--${tone} ${className}`} {...props}>{children}</span>;
}

export function Notice({ tone = 'error', title, children, actions }) {
  return (
    <div className={`ui-notice ui-notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <CircleAlert size={17} aria-hidden="true" />
      <div>
        {title ? <strong>{title}</strong> : null}
        {children ? <div>{children}</div> : null}
      </div>
      {actions ? <div className="ui-notice-actions">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ icon, title, description, actions }) {
  return (
    <div className="ui-empty">
      {icon ? <span className="ui-empty-icon" aria-hidden="true">{icon}</span> : null}
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      {actions ? <div className="ui-empty-actions">{actions}</div> : null}
    </div>
  );
}

export function Loading({ children = '加载中…' }) {
  return (
    <div className="ui-loading" role="status">
      <LoaderCircle className="ui-spinner" size={17} aria-hidden="true" /> {children}
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="ui-field">
      <span className="ui-field-label">{label}</span>
      {children}
      {hint ? <span className="ui-field-hint">{hint}</span> : null}
    </label>
  );
}
