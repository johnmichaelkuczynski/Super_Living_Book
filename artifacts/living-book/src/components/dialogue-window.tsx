import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowUp, ChevronDown, ChevronUp, GraduationCap, Minus, PenLine, X } from 'lucide-react';
import { InlineText, Markdown, Thinking } from '@/components/prose';
import { ResizeHandle } from '@/components/resize-handle';
import { useBook, type Conversation } from '@/hooks/use-book';
import { cn } from '@/lib/utils';

export interface WindowFrame {
  width: number;
  height: number;
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
  bottom: number;
  isPhone: boolean;
}

const MAX_ANSWER = 7900;

function Composer({ conversation, height }: { conversation: Conversation; height: number }) {
  const { getDraft, setDraft, send, replies } = useBook();
  const { register, handleSubmit, watch, reset, setFocus } = useForm({
    defaultValues: { answer: getDraft(conversation.id) },
  });
  const answer = watch('answer');
  const last = conversation.messages[conversation.messages.length - 1];
  const waiting = last?.role !== 'assistant' || replies[conversation.id]?.status === 'pending';

  useEffect(() => {
    if (window.matchMedia('(hover: hover) and (min-width: 768px)').matches) setFocus('answer');
  }, [setFocus]);

  const submit = handleSubmit((values) => {
    const text = values.answer.trim();
    if (text && send(conversation.id, text)) reset({ answer: '' });
  });

  return (
    <form onSubmit={submit} className="relative" style={{ height }}>
      <label htmlFor="answer" className="sr-only">Your answer</label>
      <textarea
        id="answer"
        maxLength={MAX_ANSWER}
        placeholder="Think out loud. Half-formed is fine."
        data-testid="input-answer"
        className="block h-full w-full resize-none rounded-2xl border border-input bg-card px-4 pb-14 pt-3 font-serif text-base leading-relaxed placeholder:text-muted-foreground focus:border-ring focus:outline-none"
        {...register('answer', { onChange: (e) => setDraft(conversation.id, e.target.value) })}
        onKeyDown={(e) => {
          // Enter sends; Shift+Enter breaks the line. Enter that only confirms an IME word does neither.
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <div className="pointer-events-none absolute inset-x-px bottom-px flex items-center justify-end gap-3 rounded-b-2xl bg-card p-2">
        <span className="hidden text-xs text-muted-foreground md:inline">
          {answer.length > MAX_ANSWER - 500
            ? `${MAX_ANSWER - answer.length} characters left`
            : 'Enter to send, Shift + Enter for a new line'}
        </span>
        <button
          type="submit"
          disabled={waiting || !answer.trim()}
          className="btn btn-primary btn-sm pointer-events-auto"
          data-testid="button-send-answer"
        >
          Answer
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}

function ErrorNote({ message, children }: { message: string; children: ReactNode }) {
  return (
    <div role="alert" className="rise rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
      <p className="text-sm text-destructive" data-testid="status-dialogue-error">{message}</p>
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function DialogueLog({ conversation }: { conversation: Conversation }) {
  const { replies, rewriting, requestReply, takeBackAnswer, rewrite, dismissOffer } = useBook();
  const scroller = useRef<HTMLDivElement>(null);
  const lastRef = useRef<HTMLDivElement>(null);
  const { id, messages } = conversation;
  const reply = replies[id];
  const rewriteState = rewriting[id];
  const last = messages[messages.length - 1];
  const count = messages.length;

  // Show a new reply from its first line; otherwise keep to the end.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const el = lastRef.current;
    box.scrollTop = last?.role === 'assistant' && el ? el.offsetTop - 16 : box.scrollHeight;
  }, [count, last?.role, reply?.status, rewriteState?.status]);

  return (
    <div
      ref={scroller}
      role="log"
      aria-live="polite"
      tabIndex={0}
      aria-label="Dialogue"
      className="relative min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5"
    >
      {messages.map((m, i) => (
        <div
          key={i}
          ref={i === count - 1 ? lastRef : undefined}
          data-testid={`message-${m.role}-${i}`}
          className={cn(
            i === count - 1 && 'rise',
            m.role === 'user' && 'ml-8 rounded-2xl rounded-br-md bg-secondary px-4 py-3',
          )}
        >
          <span className="sr-only">{m.role === 'user' ? 'You' : 'Claude'}: </span>
          {m.role === 'user' ? (
            <p className="whitespace-pre-wrap break-words text-[0.97rem] leading-relaxed">{m.content}</p>
          ) : (
            <Markdown text={m.content} className="break-words font-serif text-[1.05rem] leading-[1.65]" />
          )}
        </div>
      ))}

      {reply?.status === 'pending' && (
        <Thinking label={count === 0 ? 'Finding a first question' : 'Considering your answer'} />
      )}
      {reply?.status === 'error' && (
        <ErrorNote message={reply.error}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void requestReply(id)} data-testid="button-retry-reply">
            Try again
          </button>
          {last?.role === 'user' && (
            <button type="button" className="btn btn-soft btn-sm" onClick={() => takeBackAnswer(id)} data-testid="button-edit-answer">
              Edit my answer
            </button>
          )}
        </ErrorNote>
      )}

      {last?.offerRewrite && !rewriteState && (
        <div className="rise rounded-2xl bg-accent p-4" data-testid="card-offer-rewrite">
          <p className="font-serif text-[1.05rem] leading-snug">
            Would you like this passage rewritten in a way that suits how you think?
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void rewrite(id)} data-testid="button-accept-rewrite">
              Yes, rewrite it
            </button>
            <button type="button" className="btn btn-sm hover:bg-secondary" onClick={() => dismissOffer(id)} data-testid="button-decline-rewrite">
              Not now
            </button>
          </div>
        </div>
      )}
      {rewriteState?.status === 'pending' && (
        <div><Thinking label="Rewriting. It will appear in the text." /></div>
      )}
      {rewriteState?.status === 'error' && (
        <ErrorNote message={`The rewrite did not arrive. ${rewriteState.error}`}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void rewrite(id, rewriteState.audience)} data-testid="button-retry-rewrite">
            Try the rewrite again
          </button>
        </ErrorNote>
      )}
    </div>
  );
}

function PassageView({ conversation, compact }: { conversation: Conversation; compact: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const long = conversation.passage.length > 150;
  return (
    <div className="min-w-0 flex-1">
      <div
        tabIndex={0}
        role="region"
        aria-label="Passage under discussion"
        data-testid="text-passage"
        className={cn(
          'overflow-y-auto overscroll-contain font-serif text-sm leading-normal text-secondary-foreground',
          expanded ? 'max-h-[30dvh]' : compact ? 'max-h-[2.7rem]' : 'max-h-[4rem]',
        )}
      >
        {conversation.id.startsWith('r:') ? (
          <Markdown text={conversation.passage} />
        ) : (
          <p className="whitespace-pre-line"><InlineText text={conversation.passage} /></p>
        )}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="mt-1 min-h-6 text-xs font-semibold text-primary hover:underline"
          data-testid="button-expand-passage"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}

export function DialogueWindow({
  conversation,
  frame,
  answerHeight,
  onResizeWidth,
  onResizeHeight,
  onResizeAnswer,
}: {
  conversation: Conversation;
  frame: WindowFrame;
  answerHeight: number;
  onResizeWidth: (value: number) => void;
  onResizeHeight: (value: number) => void;
  onResizeAnswer: (value: number) => void;
}) {
  const { mode, setMode, closeWindow, rewrite, rewriting, replies, draftVersion } = useBook();
  const { isPhone } = frame;
  const { id, title } = conversation;

  if (mode === 'minimized') {
    return (
      <button
        type="button"
        onClick={() => setMode('open')}
        className="btn btn-primary rise fixed bottom-4 right-4 z-30 max-w-[calc(100vw-2rem)] shadow-lg"
        data-testid="button-restore-window"
      >
        <ChevronUp className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{title}</span>
        {replies[id]?.status === 'pending' && <span className="font-normal">Thinking</span>}
      </button>
    );
  }

  const collapsed = mode === 'collapsed';
  const cramped = isPhone && frame.height < 360;
  const answerMax = Math.max(84, isPhone ? frame.height * 0.4 : frame.height - 290);
  const answerShown = Math.min(Math.max(answerHeight, 84), answerMax);
  const isRewriting = rewriting[id]?.status === 'pending';

  return (
    <section
      role="dialog"
      aria-label={`Dialogue: ${title}`}
      data-testid="window-dialogue"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setMode('minimized');
      }}
      style={{
        width: isPhone ? undefined : frame.width,
        height: collapsed ? undefined : frame.height,
        bottom: frame.bottom,
      }}
      className={cn(
        'rise fixed z-30 flex flex-col border border-border bg-card shadow-xl',
        isPhone ? 'inset-x-0 rounded-t-3xl' : 'right-3 rounded-3xl',
      )}
    >
      {!collapsed && (
        <ResizeHandle
          axis="y"
          label="Resize window height"
          value={frame.height}
          min={frame.minHeight}
          max={frame.maxHeight}
          onChange={onResizeHeight}
          testId="handle-window-height"
          className={cn('absolute inset-x-8 z-10', isPhone ? '-top-1 h-6' : '-top-1 h-4')}
        />
      )}
      {!isPhone && (
        <ResizeHandle
          axis="x"
          label="Resize window width"
          value={frame.width}
          min={frame.minWidth}
          max={frame.maxWidth}
          onChange={onResizeWidth}
          testId="handle-window-width"
          className="absolute inset-y-8 -left-2 z-10 w-4"
        />
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-1 pl-4 pr-3 pt-4">
        <button
          type="button"
          onClick={() => void rewrite(id)}
          disabled={isRewriting}
          className="btn btn-soft btn-sm"
          data-testid="button-rewrite"
        >
          <PenLine className="size-4" aria-hidden="true" />
          {isRewriting && rewriting[id]?.audience !== 'teen' ? 'Rewriting' : 'Rewrite this for me'}
        </button>
        <span className="mr-auto" />
        <button
          type="button"
          className="icon-btn"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand window' : 'Collapse window'}
          title={collapsed ? 'Expand' : 'Collapse'}
          onClick={() => setMode(collapsed ? 'open' : 'collapsed')}
          data-testid="button-collapse-window"
        >
          {collapsed ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
        <button type="button" className="icon-btn" aria-label="Minimize window" title="Minimize" onClick={() => setMode('minimized')} data-testid="button-minimize-window">
          <Minus className="size-4" />
        </button>
        <button type="button" className="icon-btn" aria-label="Close window" title="Close" onClick={closeWindow} data-testid="button-close-window">
          <X className="size-4" />
        </button>
      </div>

      <div className="shrink-0 px-4 pt-2">
        <button
          type="button"
          onClick={() => void rewrite(id, 'teen')}
          disabled={isRewriting}
          className="btn btn-soft btn-sm"
          data-testid="button-rewrite-teen"
        >
          <GraduationCap className="size-4" aria-hidden="true" />
          {isRewriting && rewriting[id]?.audience === 'teen' ? 'Rewriting' : 'Rewrite for 15 year old'}
        </button>
      </div>

      <header className={cn('flex shrink-0 gap-4 px-5 pb-3 pt-3', !collapsed && 'border-b border-border')}>
        <h2 className="w-[6.5rem] shrink-0 font-serif text-lg font-medium leading-tight" data-testid="text-window-title">
          {title}
        </h2>
        {!cramped && <PassageView key={id} conversation={conversation} compact={isPhone || collapsed} />}
      </header>

      {!collapsed && (
        <>
          <DialogueLog key={id} conversation={conversation} />
          <div className="shrink-0 px-4 pb-4">
            <ResizeHandle
              axis="y"
              label="Resize answer box"
              value={answerShown}
              min={84}
              max={answerMax}
              onChange={onResizeAnswer}
              testId="handle-answer-height"
              className="h-5"
            />
            <Composer key={`${id}:${draftVersion}`} conversation={conversation} height={answerShown} />
          </div>
        </>
      )}
    </section>
  );
}
