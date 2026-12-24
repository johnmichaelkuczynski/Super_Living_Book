import { useSyncExternalStore } from 'react';
import type { ReaderProfile } from '@workspace/api-client-react';
import { load, save } from '@/lib/storage';

/** One reader, one profile: both pages read and write it here. */
let profile = load<ReaderProfile | null>('profile', null);
/** Bumped on reset, so that a reply already on its way cannot restore the old profile. */
let epoch = 0;
const listeners = new Set<() => void>();

function set(next: ReaderProfile | null) {
  profile = next;
  save('profile', next);
  listeners.forEach((listener) => listener());
}

export const profileStore = {
  get: () => profile,
  epoch: () => epoch,
  learn(next: ReaderProfile, since: number) {
    if (since === epoch) set(next);
  },
  reset() {
    epoch += 1;
    set(null);
  },
};

export function useProfile() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, profileStore.get);
}
