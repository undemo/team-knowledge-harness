import { Layers3 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export function ZhixuMark({ size = 36, ...props }) {
  return <Layers3 size={size} strokeWidth={1.85} aria-hidden="true" {...props} />;
}

export function Markdown({ children, remarkPlugins = [] }) {
  return (
    <div className="ui-markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm, ...remarkPlugins]}>{children ?? ''}</ReactMarkdown>
    </div>
  );
}
