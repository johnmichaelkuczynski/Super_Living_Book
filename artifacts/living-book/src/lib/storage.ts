import { useEffect, useState } from 'react';

const PREFIX = 'living-book:';

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown): void {
  try {
    if (value === null || value === undefined) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (error) {
    // Storage may be full or blocked; the session still works from memory.
    console.warn('Could not save to this browser', error);
  }
}

export function useStored<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => load(key, fallback));
  useEffect(() => {
    const timer = setTimeout(() => save(key, value), 200);
    return () => clearTimeout(timer);
  }, [key, value]);
  return [value, setValue] as const;
}
