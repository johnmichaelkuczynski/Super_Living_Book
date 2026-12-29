import { useEffect, useRef, useState } from 'react';
import { BookOpenText, Network, RotateCcw, UserRound } from 'lucide-react';
import { BRAND_BAR_HEIGHT } from '@/components/brand-bar';
import { BookText } from '@/components/book-text';
import { PageTabs } from '@/components/page-tabs';
import { DialogueWindow, type WindowFrame } from '@/components/dialogue-window';
import { ConfirmDialog, ModelDialog, ProfileDialog } from '@/components/panels';
import { SelectionPrompt } from '@/components/selection-prompt';
import { useBook } from '@/hooks/use-book';
import { useViewport } from '@/hooks/use-viewport';
import { useStored } from '@/lib/storage';
import { cn } from '@/lib/utils';

const HEADER = 64;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function scrollToElement(id: string, visibleBottom: number) {
  const el = document.getElementById(id);
  if (!el) return;
  const { top } = el.getBoundingClientRect();
  if (top >= HEADER && top < visibleBottom - 90) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
}

function ChapterMenu() {
  const { book } = useBook();
  const chapters = book?.paragraphs.filter((p) => p.kind === 'heading' && /^(Chapter \d|Notes$)/.test(p.text)) ?? [];
  return (
    <select
      aria-label="Go to chapter"
      value=""
      onChange={(e) => document.getElementById(`top-${e.target.value}`)?.scrollIntoView({ block: 'start' })}
      className="h-9 w-24 rounded-xl border border-border bg-card px-2 text-sm font-semibold text-primary sm:w-36"
      data-testid="select-chapter"
    >
      <option value="" disabled>
        Chapters
      </option>
      {chapters.map((c) => (
        <option key={c.id} value={c.id}>
          {c.text}
        </option>
      ))}
    </select>
  );
}

function Header() {
  const { shelf, book, sections, currentKey, model, analysis, activeId, openWhole, clearPage } = useBook();
  const current = sections.find((s) => s.key === currentKey);
  const partial = current && current.ids.length < (book?.paragraphs.length ?? 0);
  const modelLabel = model ? 'See the model' : analysis?.status === 'error' ? 'Model failed, retry' : 'Building the model';
  const modelShort = model ? 'Model' : analysis?.status === 'error' ? 'Retry' : 'Building';
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-1 border-b border-border bg-background px-2 md:px-5">
      <PageTabs className="mr-auto hidden! lg:inline-flex!" />
      {shelf === 'standing' && <ChapterMenu />}
      <button
        type="button"
        onClick={openWhole}
        aria-pressed={Boolean(activeId?.startsWith('whole:'))}
        className="btn btn-primary btn-sm mr-auto lg:mr-2"
        data-testid="button-whole-text"
      >
        <BookOpenText className={cn('size-4', shelf === 'standing' && 'hidden sm:block')} aria-hidden="true" />
        {partial ? 'This part' : 'Whole text'}
      </button>
      <ModelDialog
        trigger={
          <button type="button" className="btn btn-quiet btn-sm px-2.5!" data-testid="button-model">
            <Network
              className={cn('size-4', !model && analysis?.status !== 'error' && 'animate-pulse motion-reduce:animate-none')}
              aria-hidden="true"
            />
            <span className="hidden lg:inline">{modelLabel}</span>
            <span className="lg:hidden">{modelShort}</span>
          </button>
        }
      />
      <ProfileDialog
        trigger={
          <button type="button" className="btn btn-quiet btn-sm px-2.5!" aria-label="How you read" title="How you read" data-testid="button-profile">
            <UserRound className="size-4" aria-hidden="true" />
            <span className="hidden lg:inline">How you read</span>
          </button>
        }
      />
      <ConfirmDialog
        trigger={
          <button type="button" className="btn btn-quiet btn-sm px-2.5!" aria-label="Clear page" title="Clear page" data-testid="button-clear-page">
            <RotateCcw className="size-4" aria-hidden="true" />
            <span className="hidden lg:inline">Clear page</span>
          </button>
        }
        title="Clear this page?"
        description={
          shelf === 'own'
            ? 'This text, its conversations and its rewrites will be removed from this browser. What Claude has learned about how you read is kept.'
            : 'Your conversations and rewrites on this book will be removed from this browser. The book and what Claude has learned about how you read are kept.'
        }
        action="Clear page"
        onConfirm={() => {
          clearPage();
          window.scrollTo(0, 0);
        }}
        testId="clear-page"
      />
    </header>
  );
}

export function Reader() {
  const { conversations, activeId, mode, reveal } = useBook();
  const viewport = useViewport();
  const { isPhone } = viewport;
  const [width, setWidth] = useStored('window-size-x', 0);
  // 0 means "as tall as fits" until the reader chooses a height.
  const [height, setHeight] = useStored('window-height', 0);
  const [sheetHeight, setSheetHeight] = useStored('sheet-height', 0);
  const [answerHeight, setAnswerHeight] = useStored('answer-size', 0);
  const textRef = useRef<HTMLDivElement>(null);

  // The window stays clear of the brand bar until it has scrolled away.
  const [brandShown, setBrandShown] = useState(() => Math.max(0, BRAND_BAR_HEIGHT - window.scrollY));
  useEffect(() => {
    const read = () => setBrandShown(Math.max(0, BRAND_BAR_HEIGHT - window.scrollY));
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, []);

  const conversation = activeId ? conversations[activeId] : undefined;
  const beside = Boolean(conversation) && mode !== 'minimized';

  const minWidth = 340;
  const maxWidth = Math.max(minWidth, Math.min(viewport.width - 420, viewport.width * 0.7));
  const maxHeight = isPhone ? viewport.height - 40 : viewport.height - HEADER - brandShown - 24;
  const minHeight = Math.min(isPhone ? 300 : 400, maxHeight);
  const chosen = isPhone ? sheetHeight || viewport.height * 0.66 : height || maxHeight;
  const frame: WindowFrame = {
    width: clamp(width || viewport.width * 0.56, minWidth, maxWidth),
    height: clamp(chosen, minHeight, maxHeight),
    minWidth,
    maxWidth,
    minHeight,
    maxHeight,
    bottom: isPhone ? viewport.bottomInset : 12,
    isPhone,
  };
  const answerShown = answerHeight || (isPhone ? 140 : clamp(viewport.height * 0.25, 176, 300));
  const sheet = beside && isPhone ? (mode === 'collapsed' ? 130 : frame.height) : 0;
  const visibleBottom = viewport.height - sheet;
  const visibleBottomRef = useRef(visibleBottom);
  visibleBottomRef.current = visibleBottom;

  const target = !conversation
    ? null
    : conversation.id.startsWith('r:')
      ? `rewrite-${conversation.id.slice(2)}`
      : conversation.anchor.startsWith('top:')
        ? `top-${conversation.anchor.slice(4)}`
        : `passage-${conversation.paragraphIds[0] ?? conversation.anchor}`;

  // Once the text has made room for the window, keep the passage in sight.
  useEffect(() => {
    if (!target || mode !== 'open' || target.startsWith('top-')) return;
    const frameId = requestAnimationFrame(() => {
      const el = document.getElementById(target);
      if (!el) return;
      const { top, bottom } = el.getBoundingClientRect();
      const inside = top < visibleBottomRef.current - 90 && bottom > HEADER + 60;
      if (!inside) scrollToElement(target, visibleBottomRef.current);
    });
    return () => cancelAnimationFrame(frameId);
  }, [target, mode]);

  useEffect(() => {
    if (!reveal) return;
    const frameId = requestAnimationFrame(() =>
      scrollToElement(reveal.elementId, visibleBottomRef.current),
    );
    return () => cancelAnimationFrame(frameId);
  }, [reveal]);

  const reserved = beside && !isPhone ? frame.width + 12 : 0;

  return (
    <div className="min-h-[100dvh]">
      <div className="flex justify-center border-b border-border bg-background px-2 py-2 lg:hidden">
        <PageTabs />
      </div>
      <Header />
      <main style={{ paddingRight: reserved, paddingBottom: sheet }}>
        <div className={cn('mx-auto max-w-[54rem] md:px-5 md:py-8', reserved > 0 && 'md:pl-3 md:pr-0')}>
          <div
            ref={textRef}
            className={cn(
              'min-h-[calc(100dvh-8rem)] bg-card px-6 pb-28 pt-9 md:rounded-3xl md:border md:border-border md:pt-14',
              // Beside the window the margins narrow, leaving the room to the words.
              reserved > 0 ? 'md:px-8 lg:pl-14 lg:pr-7' : 'md:px-12 lg:px-20',
            )}
          >
            <div className="mx-auto max-w-[38rem]">
              <BookText />
            </div>
          </div>
        </div>
      </main>
      <SelectionPrompt
        containerRef={textRef}
        isPhone={isPhone}
        phoneBottom={sheet + (sheet ? viewport.bottomInset : 0)}
        rightLimit={viewport.width - reserved}
      />
      {conversation && (
        <DialogueWindow
          conversation={conversation}
          frame={frame}
          answerHeight={answerShown}
          onResizeWidth={setWidth}
          onResizeHeight={isPhone ? setSheetHeight : setHeight}
          onResizeAnswer={setAnswerHeight}
        />
      )}
    </div>
  );
}
