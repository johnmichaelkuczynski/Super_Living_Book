import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { FileUp, RotateCcw, UserRound } from 'lucide-react';
import { Form, FormControl, FormField, FormItem, FormLabel } from '@/components/ui/form';
import { PageTabs } from '@/components/page-tabs';
import { ConfirmDialog, ProfileDialog } from '@/components/panels';
import { Thinking } from '@/components/prose';
import { useBook } from '@/hooks/use-book';
import { ACCEPTED_FILES, extractText } from '@/lib/extract';
import { load, save } from '@/lib/storage';
import { countWords, WORD_LIMIT } from '@/lib/text';
import { cn } from '@/lib/utils';

const number = (n: number) => n.toLocaleString('en');

export function Intake() {
  const { startBook } = useBook();
  const form = useForm({ defaultValues: { text: load('intake', '') } });
  const text = form.watch('text');
  const words = countWords(text);
  const over = words - WORD_LIMIT;
  const picker = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const latestFile = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => save('intake', text || null), 300);
    return () => clearTimeout(timer);
  }, [text]);

  async function takeFile(file: File | undefined) {
    if (!file) return;
    const turn = ++latestFile.current;
    setFileError(null);
    setReading(file.name);
    try {
      const extracted = await extractText(file);
      if (turn === latestFile.current) form.setValue('text', extracted);
    } catch (error) {
      if (turn === latestFile.current) {
        setFileError(error instanceof Error ? error.message : 'That file could not be opened.');
      }
    } finally {
      if (turn === latestFile.current) setReading(null);
    }
  }
  const takeFileRef = useRef(takeFile);
  takeFileRef.current = takeFile;

  useEffect(() => {
    let depth = 0;
    const hasFile = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
    const enter = (e: DragEvent) => {
      if (!hasFile(e)) return;
      depth += 1;
      setDragging(true);
    };
    const over_ = (e: DragEvent) => {
      if (hasFile(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFile(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      depth = 0;
      setDragging(false);
      if (!hasFile(e)) return;
      e.preventDefault();
      void takeFileRef.current(e.dataTransfer?.files[0]);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over_);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over_);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const submit = form.handleSubmit((values) => {
    if (reading || !values.text.trim() || countWords(values.text) > WORD_LIMIT) return;
    save('intake', null);
    startBook(values.text);
    window.scrollTo(0, 0);
  });

  return (
    <main className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-[88rem] gap-8 px-4 py-6 md:px-10 lg:grid-cols-[minmax(17rem,5fr)_minmax(0,9fr)] lg:gap-16 lg:py-10">
      <div className="flex flex-col lg:py-6">
        <PageTabs className="mb-6 self-start" />
        <h1 className="font-serif text-[3.4rem] font-light leading-[0.92] tracking-[-0.04em] text-primary md:text-7xl lg:text-[clamp(4.5rem,7.6vw,7.5rem)]">
          Living <br className="hidden lg:block" />Book
        </h1>
        <p className="mt-5 max-w-[26rem] font-serif text-xl leading-snug lg:mt-9 lg:text-2xl lg:leading-snug">
          Bring a difficult text. Read it in peace, or click any paragraph and think it through with Claude.
        </p>
        <div className="mt-5 lg:mt-auto">
          <ProfileDialog
            trigger={
              <button type="button" className="btn btn-quiet -ml-3" data-testid="button-profile">
                <UserRound className="size-4" aria-hidden="true" />
                How you read
              </button>
            }
          />
          <p className="mt-2 hidden max-w-[24rem] text-sm leading-relaxed text-muted-foreground lg:block">
            Your text is saved in this browser and sent to Claude so it can be discussed.
          </p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={submit} className="flex min-h-[68dvh] flex-col rounded-3xl border border-border bg-card shadow-xl">
          <FormField
            control={form.control}
            name="text"
            render={({ field }) => (
              <FormItem className="flex flex-1 flex-col space-y-0">
                <FormLabel className="sr-only">Your text</FormLabel>
                <FormControl>
                  <textarea
                    {...field}
                    readOnly={reading !== null}
                    aria-invalid={over > 0}
                    placeholder="Paste or type here, or drop a file anywhere on this page."
                    data-testid="input-text"
                    className="reading min-h-[18rem] w-full flex-1 resize-none rounded-t-3xl bg-transparent px-5 py-6 placeholder:text-muted-foreground focus:outline-none md:px-12 md:py-11"
                  />
                </FormControl>
              </FormItem>
            )}
          />
          <div aria-live="polite" className="px-5 md:px-12">
            {reading && <div className="pb-4"><Thinking label={`Opening ${reading}`} /></div>}
            {fileError && (
              <p className="pb-4 text-sm font-medium text-destructive" data-testid="status-file-error">{fileError}</p>
            )}
            {over > 0 && (
              <p className="pb-4 text-sm font-medium text-destructive" data-testid="status-over-limit">
                That is {number(over)} {over === 1 ? 'word' : 'words'} over the limit of {number(WORD_LIMIT)}.
                Trim the text to continue.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border px-4 py-4 md:px-6">
            <input
              ref={picker}
              type="file"
              accept={ACCEPTED_FILES}
              className="hidden"
              data-testid="input-file"
              onChange={(e) => {
                void takeFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button type="button" className="btn btn-soft" onClick={() => picker.current?.click()} disabled={reading !== null} data-testid="button-choose-file">
              <FileUp className="size-4" aria-hidden="true" />
              Choose a file
            </button>
            <ConfirmDialog
              trigger={
                <button type="button" className="btn btn-quiet" disabled={!text && !reading && !fileError} data-testid="button-clear-page">
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Clear page
                </button>
              }
              title="Clear this page?"
              description="The text in the box will be removed."
              action="Clear page"
              onConfirm={() => {
                latestFile.current += 1;
                setReading(null);
                setFileError(null);
                form.setValue('text', '');
                save('intake', null);
              }}
              testId="clear-page"
            />
            <span className="hidden text-sm text-muted-foreground 2xl:inline">.txt, .md, .pdf or .docx</span>
            <span
              className={cn('ml-auto text-sm tabular-nums', over > 0 ? 'font-semibold text-destructive' : 'text-muted-foreground')}
              data-testid="text-word-count"
            >
              {number(words)} / {number(WORD_LIMIT)} words
            </span>
            <button
              type="submit"
              className="btn btn-primary w-full sm:w-auto"
              disabled={words === 0 || over > 0 || reading !== null}
              data-testid="button-submit-text"
            >
              Start reading
            </button>
          </div>
        </form>
      </Form>
      <p className="text-sm text-muted-foreground lg:hidden">
        Your text is saved in this browser and sent to Claude so it can be discussed.
      </p>

      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-3xl border-2 border-dashed border-primary bg-accent/90" data-testid="overlay-drop">
          <p className="font-serif text-4xl font-light text-accent-foreground md:text-6xl">Drop it here</p>
        </div>
      )}
    </main>
  );
}
