import type { ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Thinking } from '@/components/prose';
import { useBook } from '@/hooks/use-book';
import { cn } from '@/lib/utils';

const PANEL =
  'block w-[calc(100%-1.5rem)] max-w-2xl rounded-3xl sm:rounded-3xl border-border bg-card p-6 max-h-[86dvh] md:p-10';

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h3 className="mb-2 text-sm font-semibold text-primary">{title}</h3>
      <div className="font-serif text-[1.05rem] leading-relaxed">{children}</div>
    </section>
  );
}

export function ConfirmDialog({ trigger, title, description, action, onConfirm, testId }: {
  trigger: ReactNode;
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
  testId: string;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent className="w-[calc(100%-1.5rem)] rounded-3xl border-border bg-card sm:rounded-3xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-serif text-2xl font-medium">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-base text-muted-foreground">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="btn btn-quiet border-0 shadow-none" data-testid={`button-cancel-${testId}`}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction className="btn btn-danger" onClick={onConfirm} data-testid={`button-confirm-${testId}`}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ModelDialog({ trigger }: { trigger: ReactNode }) {
  const { book, model, analysis, analyze } = useBook();
  const byId = new Map(book?.paragraphs.map((p) => [p.id, p]));
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={PANEL} data-testid="dialog-model">
        {model ? (
          <>
            <DialogTitle className="pr-8 font-serif text-3xl font-medium leading-tight tracking-tight" data-testid="text-model-title">
              {model.title}
            </DialogTitle>
            <DialogDescription className="mt-2 text-muted-foreground">
              How Claude currently understands this part of the text.
            </DialogDescription>
            <Part title="Thesis"><p>{model.thesis}</p></Part>
            <Part title="What each paragraph says">
              <ol className="space-y-3">
                {model.skeleton.map((point, i) => (
                  <li key={`${point.paragraphId}-${i}`} className="flex gap-4" data-testid={`row-point-${point.paragraphId}`}>
                    <span className="w-6 shrink-0 pt-1 text-right font-sans text-sm tabular-nums text-muted-foreground">
                      {byId.get(point.paragraphId)?.n ?? ''}
                    </span>
                    <span>{point.point}</span>
                  </li>
                ))}
              </ol>
            </Part>
            <Part title="How the ideas depend on each other">
              <p className="whitespace-pre-line">{model.structure}</p>
            </Part>
            <div className="mt-8 grid gap-6 rounded-2xl bg-muted p-5 md:grid-cols-2 md:p-6 [&>section]:mt-0">
              <Part title="The mind it suits"><p>{model.congenialMind}</p></Part>
              <Part title="The mind it may feel alien to"><p>{model.uncongenialMind}</p></Part>
            </div>
          </>
        ) : analysis?.status === 'error' ? (
          <>
            <DialogTitle className="pr-8 font-serif text-3xl font-medium">The model did not get built</DialogTitle>
            <DialogDescription className="mt-3 text-base" data-testid="status-model-error">{analysis.error}</DialogDescription>
            <p className="mt-2 text-muted-foreground">You can still discuss any passage without it.</p>
            <button type="button" className="btn btn-primary mt-6" onClick={() => void analyze()} data-testid="button-retry-model">
              Try again
            </button>
          </>
        ) : (
          <>
            <DialogTitle className="pr-8 font-serif text-3xl font-medium">Still building the model</DialogTitle>
            <DialogDescription className="mt-3 text-base">
              Claude is working out how the argument fits together. You can read and discuss in the meantime.
            </DialogDescription>
            <div className="mt-6"><Thinking label="Reading this part" /></div>
            <div className="mt-8 space-y-3" aria-hidden="true">
              {['w-full', 'w-11/12', 'w-full', 'w-3/5'].map((w, i) => (
                <div key={i} className={cn('h-4 animate-pulse rounded-full bg-secondary motion-reduce:animate-none', w)} />
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const LEVELS = ['Gentle', 'Easygoing', 'Balanced', 'Demanding', 'Uncompromising'];

export function ProfileDialog({ trigger }: { trigger: ReactNode }) {
  const { profile, resetProfile } = useBook();
  const lists = profile
    ? [
        { title: 'What comes easily', items: profile.strengths },
        { title: 'What takes more work', items: profile.struggles },
        { title: 'How you like things put', items: profile.preferences },
      ].filter((l) => l.items.length > 0)
    : [];
  const level = profile ? Math.min(5, Math.max(1, Math.round(profile.difficulty))) : 0;
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={PANEL} data-testid="dialog-profile">
        <DialogTitle className="pr-8 font-serif text-3xl font-medium tracking-tight">How you read</DialogTitle>
        {profile ? (
          <>
            <DialogDescription className="mt-2 text-muted-foreground">
              Claude's working notes on how you think. They carry over from one text to the next.
            </DialogDescription>
            {profile.summary && (
              <p className="mt-6 whitespace-pre-line font-serif text-xl leading-relaxed" data-testid="text-profile-summary">
                {profile.summary}
              </p>
            )}
            <Part title="Level of the conversation">
              <div className="flex items-center gap-4" data-testid="text-profile-difficulty">
                <span className="flex gap-1.5" aria-hidden="true">
                  {LEVELS.map((name, i) => (
                    <span key={name} className={cn('h-2.5 w-8 rounded-full', i < level ? 'bg-primary' : 'bg-secondary')} />
                  ))}
                </span>
                {LEVELS[level - 1]}
              </div>
            </Part>
            {lists.map((list) => (
              <Part key={list.title} title={list.title}>
                <ul className="space-y-2">
                  {list.items.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              </Part>
            ))}
            <div className="mt-10">
              <ConfirmDialog
                trigger={
                  <button type="button" className="btn btn-soft" data-testid="button-reset-profile">Reset this profile</button>
                }
                title="Forget how you read?"
                description="Claude will start learning again from your next answer. Your text and conversations stay."
                action="Reset profile"
                onConfirm={resetProfile}
                testId="reset-profile"
              />
            </div>
          </>
        ) : (
          <DialogDescription className="mt-3 text-base leading-relaxed" data-testid="text-profile-empty">
            Nothing here yet. As you answer questions about a text, Claude notes what comes easily to
            you, what does not, and how you like things explained.
          </DialogDescription>
        )}
      </DialogContent>
    </Dialog>
  );
}
