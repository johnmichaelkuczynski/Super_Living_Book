import { useEffect, useState, type RefObject } from 'react';
import { MessageSquareText } from 'lucide-react';
import { useBook } from '@/hooks/use-book';
import { countWords } from '@/lib/text';

interface Picked {
  text: string;
  paragraphIds: string[];
  anchor: string;
  top: number;
  bottom: number;
  center: number;
}

function readSelection(container: HTMLElement): Picked | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!range.intersectsNode(container)) return null;
  const parts: string[] = [];
  const anchors: string[] = [];
  for (const el of container.querySelectorAll<HTMLElement>('[data-passage]')) {
    // Nested blocks (a paragraph in a list item) are read once, from the outside.
    if (!range.intersectsNode(el) || el.parentElement?.closest('[data-passage]')) continue;
    const clip = document.createRange();
    clip.selectNodeContents(el);
    if (el.contains(range.startContainer)) clip.setStart(range.startContainer, range.startOffset);
    if (el.contains(range.endContainer)) clip.setEnd(range.endContainer, range.endOffset);
    const text = clip.toString().trim();
    const anchor = el.closest<HTMLElement>('[data-anchor]')?.dataset.anchor;
    if (!text || !anchor) continue;
    parts.push(text);
    if (!anchors.includes(anchor)) anchors.push(anchor);
  }
  const text = parts.join('\n\n');
  if (countWords(text) < 2) return null;
  const rect = range.getBoundingClientRect();
  return {
    text,
    paragraphIds: anchors.filter((a) => a !== 'top'),
    anchor: anchors[anchors.length - 1],
    top: rect.top,
    bottom: rect.bottom,
    center: rect.left + rect.width / 2,
  };
}

export function SelectionPrompt({
  containerRef,
  isPhone,
  phoneBottom,
  rightLimit,
}: {
  containerRef: RefObject<HTMLElement | null>;
  isPhone: boolean;
  phoneBottom: number;
  rightLimit: number;
}) {
  const { openSelection } = useBook();
  const [picked, setPicked] = useState<Picked | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let dragging = false;
    const read = () => {
      if (!dragging) setPicked(containerRef.current ? readSelection(containerRef.current) : null);
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(read, 120);
    };
    const down = (e: PointerEvent) => (dragging = e.pointerType === 'mouse');
    const up = () => {
      dragging = false;
      later();
    };
    document.addEventListener('selectionchange', later);
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', later);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', later);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', later);
    };
  }, [containerRef]);

  if (!picked) return null;

  const above = picked.top - 52;
  const viewport = window.innerHeight;
  const top = above > 76 ? above : Math.min(Math.max(picked.bottom + 10, 76), viewport - 64);
  const position = isPhone
    ? { bottom: phoneBottom + 14, left: '50%' }
    : { top: Math.min(top, viewport - 64), left: Math.min(Math.max(picked.center, 120), rightLimit - 120) };

  return (
    <div className="fixed z-40 -translate-x-1/2" style={position}>
      <button
        type="button"
        className="btn btn-primary rise shadow-lg"
        data-testid="button-discuss-selection"
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => {
          openSelection(picked.text, picked.paragraphIds, picked.anchor);
          window.getSelection()?.removeAllRanges();
          setPicked(null);
        }}
      >
        <MessageSquareText className="size-4" aria-hidden="true" />
        Discuss this selection
      </button>
    </div>
  );
}
