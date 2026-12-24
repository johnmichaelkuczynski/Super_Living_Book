import { Link, useLocation } from 'wouter';
import { STANDING_PATH } from '@/lib/shelves';
import { cn } from '@/lib/utils';

const PAGES = [
  { href: '/', label: 'Your text' },
  { href: STANDING_PATH, label: 'Theoretical Knowledge' },
];

export function PageTabs({ className }: { className?: string }) {
  const [location] = useLocation();
  return (
    <nav aria-label="Pages" className={cn('inline-flex gap-1 rounded-2xl bg-secondary p-1', className)}>
      {PAGES.map((page) => {
        const on = location === page.href;
        return (
          <Link
            key={page.href}
            href={page.href}
            aria-current={on ? 'page' : undefined}
            data-testid={`link-page-${page.href === '/' ? 'own' : 'standing'}`}
            className={cn(
              'flex min-h-8 items-center whitespace-nowrap rounded-xl px-3 text-[0.82rem] font-semibold transition-colors',
              on ? 'bg-card text-primary shadow-sm' : 'text-secondary-foreground hover:bg-accent',
            )}
          >
            {page.label}
          </Link>
        );
      })}
    </nav>
  );
}
