import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentUser, logout } from '@workspace/api-client-react';
import { useState } from 'react';
import { FcGoogle } from 'react-icons/fc';
import { useLocation } from 'wouter';

/** Signing in is optional for now: nothing in the app depends on it. */
export function Account() {
  const [location] = useLocation();
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery({ queryKey: ['me'], queryFn: () => getCurrentUser(), retry: false });
  const [failed] = useState(() => new URLSearchParams(window.location.search).get('signin') === 'failed');
  if (isPending) return null;
  const user = data?.user;

  if (user) {
    return (
      <div className="ml-auto flex min-w-0 items-center gap-2">
        {user.picture && (
          <img src={user.picture} alt="" referrerPolicy="no-referrer" className="size-8 shrink-0 rounded-full" />
        )}
        <span className="hidden truncate text-sm font-semibold md:inline" title={user.email} data-testid="text-user-name">
          {user.name}
        </span>
        <button
          type="button"
          className="btn btn-quiet btn-sm whitespace-nowrap"
          data-testid="button-sign-out"
          onClick={async () => {
            await logout();
            queryClient.setQueryData(['me'], { user: null });
          }}
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="ml-auto flex items-center gap-3">
      {failed && (
        <span role="alert" className="hidden text-sm text-destructive sm:inline">
          Sign-in did not work. Please try again.
        </span>
      )}
      <a
        href={`/api/auth/google?next=${encodeURIComponent(location)}`}
        className="btn btn-sm whitespace-nowrap border border-border bg-white text-foreground shadow-sm hover:shadow-md"
        data-testid="link-google-signin"
      >
        <FcGoogle className="size-4" aria-hidden="true" />
        <span>
          Sign in<span className="hidden sm:inline"> with Google</span>
        </span>
      </a>
    </div>
  );
}
