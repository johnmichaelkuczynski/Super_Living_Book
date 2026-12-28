import { useQuery } from '@tanstack/react-query';
import { getVisitors, recordVisit } from '@workspace/api-client-react';
import { Mail } from 'lucide-react';
import { Account } from '@/components/account';
import { load, save } from '@/lib/storage';

export const BRAND_BAR_HEIGHT = 64;

/** A browser is counted the first time it arrives, and only reads the total after that. */
async function visitorCount() {
  if (load('counted', false)) return getVisitors();
  const result = await recordVisit();
  save('counted', true);
  return result;
}

export function BrandBar() {
  const { data } = useQuery({
    queryKey: ['visitors'],
    queryFn: visitorCount,
    staleTime: Infinity,
    retry: false,
  });
  return (
    <div className="flex items-center gap-3 border-b border-border bg-card px-4 md:px-6" style={{ height: BRAND_BAR_HEIGHT }}>
      <div className="flex items-center gap-2.5">
        <a href="https://zhisystems.ai/" aria-label="Zhi Systems main site" data-testid="link-zhi-logo"
          className="grid size-11 place-items-center rounded-xl border border-border bg-white text-[1.7rem] font-bold leading-none text-black shadow-sm transition-shadow hover:shadow-md">
          <span lang="zh" aria-hidden="true">知</span>
        </a>
        <div className="leading-tight">
          <a href="https://zhisystems.ai/" className="block text-[0.8rem] font-bold tracking-wide hover:underline">
            ZHI SYSTEMS
          </a>
          {data && (
            <span className="text-xs text-muted-foreground" data-testid="text-visitor-count">
              Visitors: {data.count.toLocaleString('en')}
            </span>
          )}
        </div>
      </div>
      <a href="mailto:contact@zhisystems.ai" className="btn btn-primary btn-sm whitespace-nowrap" data-testid="link-contact">
        <Mail className="size-4" aria-hidden="true" />
        Contact Us
      </a>
      <Account />
    </div>
  );
}
