import { memo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MessageSquareText } from 'lucide-react';
import { InlineText, Markdown, Thinking } from '@/components/prose';
import { sectionFor, useBook, type Conversation, type RewriteVersion, type Section } from '@/hooks/use-book';
import { STANDING_BOOK } from '@/lib/shelves';
import { chunkFrom, wordsIn, type BookParagraph } from '@/lib/text';
import { cn } from '@/lib/utils';

function PassageSurface({
  children,
  onOpen,
  active,
  label,
  testId,
  className,
  style,
}: {
  children: ReactNode;
  onOpen: () => void;
  active: boolean;
  label: string;
  testId: string;
  className?: string;
  style?: CSSProperties;
}) {
  const press = useRef<{ x: number; y: number; selecting: boolean } | null>(null);
  return (
    <div
      className={cn('passage', className)}
      style={style}
      data-active={active}
      data-testid={testId}
      onPointerDown={(e) => {
        press.current = {
          x: e.clientX,
          y: e.clientY,
          selecting: window.getSelection()?.isCollapsed === false,
        };
      }}
      onClick={(e) => {
        const from = press.current;
        press.current = null;
        // Dragging, selecting, or clicking a selection away is not a request to talk.
        const moved = from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6;
        if (moved || from?.selecting || e.detail > 1) return;
        if (window.getSelection()?.isCollapsed === false) return;
        onOpen();
      }}
    >
      {children}
      <button
        type="button"
        className="btn btn-primary btn-sm sr-only focus:not-sr-only focus:absolute! focus:-top-5 focus:right-0 focus:z-10 focus:px-3!"
        data-testid={`${testId}-discuss`}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
      >
        {label}
      </button>
    </div>
  );
}

function VersionToggle({ rootId, versions, current, originalLabel }: {
  rootId: string;
  versions: RewriteVersion[];
  current: string | undefined;
  originalLabel: string;
}) {
  const { setView } = useBook();
  const options = [
    { id: null as string | null, label: originalLabel },
    ...versions.map((v, i) => ({
      id: v.id as string | null,
      label: `${v.audience === 'teen' ? 'For a 15-year-old' : 'Rewritten for you'}${
        versions.slice(0, i).some((x) => (x.audience === 'teen') === (v.audience === 'teen'))
          ? ` (${versions.slice(0, i + 1).filter((x) => (x.audience === 'teen') === (v.audience === 'teen')).length})`
          : ''
      }`,
    })),
  ];
  return (
    <div role="group" aria-label="Version shown" className="mb-4 inline-flex max-w-full select-none flex-wrap gap-1 rounded-2xl bg-secondary p-1">
      {options.map((option) => {
        const on = (current ?? null) === option.id;
        return (
          <button
            key={option.id ?? 'original'}
            type="button"
            aria-pressed={on}
            onClick={() => setView(rootId, option.id)}
            data-testid={`toggle-version-${rootId}-${option.id ?? 'original'}`}
            className={cn(
              'min-h-8 rounded-xl px-3 text-[0.82rem] font-semibold transition-colors',
              on ? 'bg-card text-primary shadow-sm' : 'text-secondary-foreground hover:bg-accent',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function RewriteText({ version }: { version: RewriteVersion }) {
  const { openRewrite, activeId } = useBook();
  return (
    <div id={`rewrite-${version.id}`} className="rise scroll-mt-28">
      <PassageSurface
        onOpen={() => openRewrite(version)}
        active={activeId === `r:${version.id}`}
        label="Discuss this rewrite"
        testId={`rewrite-${version.id}`}
      >
        <Markdown text={version.text} inBook className="reading" />
      </PassageSurface>
    </div>
  );
}

/** A rewrite that sits beside its original (a selection or the whole text). */
function AttachedRewrites({ anchor }: { anchor: string }) {
  const { rewrites, views } = useBook();
  const here = rewrites.filter((r) => r.anchor === anchor && !r.rootId.startsWith('p:'));
  const roots = [...new Set(here.map((r) => r.rootId))];
  return roots.map((rootId) => {
    const versions = here.filter((r) => r.rootId === rootId);
    const shown = versions.find((v) => v.id === views[rootId]);
    return (
      <aside
        key={rootId}
        data-anchor={anchor}
        aria-label={`Rewrite of ${versions[0].title}`}
        className="my-9 rounded-2xl border border-border px-5 pb-6 pt-4 md:px-7"
      >
        <p className="mb-3 select-none text-sm font-semibold text-primary">{versions[0].title}</p>
        <VersionToggle rootId={rootId} versions={versions} current={shown?.id} originalLabel="Original only" />
        {shown && <RewriteText key={shown.id} version={shown} />}
      </aside>
    );
  });
}

function noteLabel(c: Conversation): string {
  const answers = c.messages.filter((m) => m.role === 'user').length;
  const count = answers === 0 ? 'A question is waiting' : `${answers} ${answers === 1 ? 'answer' : 'answers'}`;
  if (c.id.startsWith('whole:')) return `${c.title}: ${count.toLowerCase()}`;
  if (c.id.startsWith('s:')) return `${c.title}: ${count.toLowerCase()}`;
  if (c.id.startsWith('r:')) return `On the rewrite: ${count.toLowerCase()}`;
  return count;
}

function Notes({ anchor }: { anchor: string }) {
  const { conversations, replies, rewriting, activeId, openConversation } = useBook();
  const here = Object.values(conversations).filter((c) => c.anchor === anchor);
  const notes = here.filter((c) => c.messages.length > 0 || replies[c.id]);
  if (notes.length === 0 && !here.some((c) => rewriting[c.id])) return null;
  return (
    <div className="mt-3 flex select-none flex-wrap items-center gap-2">
      {notes.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => openConversation(c.id)}
          data-testid={`note-conversation-${c.id}`}
          className={cn(
            'rise inline-flex min-h-8 items-center gap-2 rounded-full px-3 text-[0.8rem] font-medium transition-colors',
            activeId === c.id
              ? 'bg-primary text-primary-foreground'
              : 'bg-secondary text-secondary-foreground hover:bg-accent',
          )}
        >
          <MessageSquareText className="size-3.5" aria-hidden="true" />
          {replies[c.id]?.status === 'pending'
            ? 'Claude is thinking'
            : replies[c.id]?.status === 'error'
              ? 'A reply did not arrive'
              : noteLabel(c)}
        </button>
      ))}
      {here.some((c) => rewriting[c.id]?.status === 'pending') && (
        <Thinking label="Rewriting this passage for you" />
      )}
    </div>
  );
}

/** Marks where a prepared part begins, in a text too long to prepare at once. */
function PartHeading({ section }: { section: Section }) {
  const { book, analyses, analyze } = useBook();
  const all = book?.paragraphs ?? [];
  if (section.ids.length >= all.length) return null;
  const paragraphs = all.filter((p) => section.ids.includes(p.id));
  const numbers = paragraphs.filter((p) => p.n !== null).map((p) => p.n);
  const request = analyses[section.key];
  return (
    <div className="my-6 flex select-none flex-wrap items-center gap-3 rounded-2xl bg-secondary px-4 py-3 text-sm font-medium text-secondary-foreground">
      <span>
        Prepared part: paragraphs {numbers[0]} to {numbers[numbers.length - 1]},{' '}
        {wordsIn(paragraphs).toLocaleString('en')} words
      </span>
      {request?.status === 'pending' && <Thinking label="Reading this part" />}
      {request?.status === 'error' && (
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => void analyze(section.key)}>
          Model failed, retry
        </button>
      )}
    </div>
  );
}

function Paragraph({ paragraph, index }: { paragraph: BookParagraph; index: number }) {
  const { book, sections, currentKey, conversations, rewrites, views, activeId, openParagraph, prepareFrom } =
    useBook();
  const [asked, setAsked] = useState(false);
  const prepared = Boolean(sectionFor(sections, currentKey, [paragraph.id]));
  const rootId = `p:${paragraph.id}`;
  const versions = rewrites.filter((r) => r.rootId === rootId);
  const shown = versions.find((v) => v.id === views[rootId]);
  const active = activeId ? conversations[activeId] : undefined;
  const isActive = Boolean(
    active && !active.id.startsWith('r:') && active.paragraphIds.includes(paragraph.id),
  );
  const heading = paragraph.kind === 'heading';

  const starting = sections.filter((s) => s.ids[0] === paragraph.id);
  const all = book?.paragraphs ?? [];

  return (
    <>
      <div id={`top-${paragraph.id}`} className="scroll-mt-28">
        {starting.map((s) => (
          <PartHeading key={s.key} section={s} />
        ))}
        <Notes anchor={`top:${paragraph.id}`} />
        <AttachedRewrites anchor={`top:${paragraph.id}`} />
      </div>
      <section
        id={`passage-${paragraph.id}`}
        data-anchor={paragraph.id}
        className={cn('relative scroll-mt-28', heading ? 'mb-4 mt-12 first:mt-0' : 'mb-7')}
      >
        {paragraph.n !== null && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-14 top-[0.5em] hidden w-8 select-none text-right text-xs tabular-nums text-muted-foreground lg:block"
          >
            {paragraph.n}
          </span>
        )}
        {versions.length > 0 && (
          <VersionToggle rootId={rootId} versions={versions} current={shown?.id} originalLabel="Original" />
        )}
        {shown ? (
          <RewriteText key={shown.id} version={shown} />
        ) : (
          <PassageSurface
            onOpen={() => (prepared ? openParagraph(paragraph) : setAsked(true))}
            active={isActive}
            label={
              !prepared
                ? 'Prepare from here'
                : heading
                  ? 'Discuss this heading'
                  : `Discuss paragraph ${paragraph.n}`
            }
            testId={`paragraph-${paragraph.id}`}
            style={{ '--wake-delay': `${Math.min(index, 14) * 75}ms` } as CSSProperties}
          >
            {heading ? (
              <h2 data-passage className="font-serif text-2xl font-medium leading-snug text-secondary-foreground md:text-[1.7rem]">
                <InlineText text={paragraph.text} />
              </h2>
            ) : (
              <p data-passage className="reading whitespace-pre-line">
                <InlineText text={paragraph.text} />
              </p>
            )}
          </PassageSurface>
        )}
        {asked && !prepared && (
          <div className="rise mt-3 flex select-none flex-wrap items-center gap-3 rounded-2xl bg-muted p-4">
            <p className="text-sm text-muted-foreground">This part has not been prepared yet.</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid={`button-prepare-${paragraph.id}`}
              onClick={() => prepareFrom(paragraph.id)}
            >
              Prepare {wordsIn(chunkFrom(all, all.indexOf(paragraph))).toLocaleString('en')} words from here
            </button>
          </div>
        )}
        <Notes anchor={paragraph.id} />
      </section>
      <AttachedRewrites anchor={paragraph.id} />
    </>
  );
}

export const BookText = memo(function BookText() {
  const { shelf, book, freshBookId } = useBook();
  if (!book) return null;
  const words = wordsIn(book.paragraphs);
  const long = words > 1000;
  return (
    <div className={cn(freshBookId === book.id && 'waking')}>
      <div className="mb-12 select-none">
        {shelf === 'standing' && (
          <header className="mb-8">
            <h1 className="font-serif text-4xl font-light leading-tight tracking-tight text-primary md:text-5xl">
              {STANDING_BOOK.title}
            </h1>
            <p className="mt-3 font-serif text-lg text-secondary-foreground">{STANDING_BOOK.author}</p>
          </header>
        )}
        <p className="text-sm leading-relaxed text-muted-foreground" data-testid="text-book-summary">
          {words.toLocaleString('en')} {words === 1 ? 'word' : 'words'}. Read straight through, click a
          paragraph to talk about it, or select a longer stretch.
          {long &&
            ' Long texts are prepared about 1,000 words at a time. To work on another part, select up to 2,000 words of it.'}
        </p>
      </div>
      {book.paragraphs.map((p, i) => (
        <Paragraph key={p.id} paragraph={p} index={i} />
      ))}
    </div>
  );
});
