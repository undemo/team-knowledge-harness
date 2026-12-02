import { ChevronDown, CircleAlert, LoaderCircle } from 'lucide-react';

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
