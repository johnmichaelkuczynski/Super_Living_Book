import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/utils';

interface ResizeHandleProps {
  axis: 'x' | 'y';
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  className?: string;
  testId: string;
}

/** Sits on a top or left edge: dragging up or left makes the thing bigger. */
export function ResizeHandle({ axis, label, value, min, max, onChange, className, testId }: ResizeHandleProps) {
  const start = useRef<{ at: number; value: number } | null>(null);
  const at = (e: PointerEvent) => (axis === 'x' ? e.clientX : e.clientY);
  const set = (next: number) => onChange(Math.round(Math.min(max, Math.max(min, next))));

  function onKeyDown(e: KeyboardEvent) {
    const grow = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
    const shrink = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
    if (e.key !== grow && e.key !== shrink) return;
    e.preventDefault();
    set(value + (e.key === grow ? 24 : -24));
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(value)}
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      title={label}
      data-testid={testId}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { at: at(e), value };
      }}
      onPointerMove={(e) => {
        if (start.current) set(start.current.value + start.current.at - at(e));
      }}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      className={cn(
        'group/handle grid touch-none select-none place-items-center',
        axis === 'x' ? 'cursor-ew-resize' : 'cursor-ns-resize',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'rounded-full bg-input transition-colors group-hover/handle:bg-primary',
          axis === 'x' ? 'h-10 w-1' : 'h-1 w-10',
        )}
      />
    </div>
  );
}
