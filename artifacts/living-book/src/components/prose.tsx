import type { ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { cn } from '@/lib/utils';

const EMPHASIS =
  /\*\*(?=\S)(.+?)(?<=\S)\*\*|(?<![\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])|(?<![\w_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\w_])/gs;

/** The reader's own text: honours emphasis marks and leaves everything else exactly as written. */
export function InlineText({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(EMPHASIS)) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const strong = match[1];
    const inner = strong ?? match[2] ?? match[3] ?? '';
    out.push(
      strong ? (
        <strong key={match.index}><InlineText text={inner} /></strong>
      ) : (
        <em key={match.index}><InlineText text={inner} /></em>
      ),
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const link: Components['a'] = ({ href, children }) => (
  <a href={href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
    {children}
  </a>
);

// data-passage marks the leaves that selections are read from.
const selectable: Components = {
  a: link,
  p: ({ children }) => <p data-passage>{children}</p>,
  li: ({ children }) => <li data-passage>{children}</li>,
  h1: ({ children }) => <h3 data-passage>{children}</h3>,
  h2: ({ children }) => <h3 data-passage>{children}</h3>,
  h3: ({ children }) => <h3 data-passage>{children}</h3>,
  h4: ({ children }) => <h4 data-passage>{children}</h4>,
};

export function Markdown({
  text,
  className,
  inBook = false,
}: {
  text: string;
  className?: string;
  inBook?: boolean;
}) {
  return (
    <div className={cn('md', className)}>
      <ReactMarkdown components={inBook ? selectable : { a: link }}>{text}</ReactMarkdown>
    </div>
  );
}

export function Thinking({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-3 text-sm text-muted-foreground" role="status">
      <span className="ripple" aria-hidden="true"><i /><i /><i /></span>
      {label}
    </span>
  );
}
