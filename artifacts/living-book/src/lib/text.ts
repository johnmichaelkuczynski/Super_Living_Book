export const WORD_LIMIT = 2000;
export const PASSAGE_LIMIT = 20000;
const MAX_PARAGRAPHS = 300;

export interface BookParagraph {
  id: string;
  text: string;
  kind: 'heading' | 'body';
  /** Reader-facing number; headings have none. */
  n: number | null;
}

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

const MD_HEADING = /^#{1,6}\s+/;
const LIST_ITEM = /^\s*(?:[-*+•]|\d{1,3}[.)])\s+/;

/** Rejoins hard-wrapped prose, but keeps the line breaks of verse and lists. */
function tidyBlock(block: string): string {
  let lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 0 && lines.every((l) => l.startsWith('>'))) {
    lines = lines.map((l) => l.replace(/^>\s?/, '')).filter(Boolean);
  }
  if (lines.length < 2) return lines.join('');
  const wrapped = lines.slice(0, -1);
  const average = wrapped.reduce((sum, l) => sum + l.length, 0) / wrapped.length;
  const keepBreaks = average < 45 || lines.some((l) => LIST_ITEM.test(l));
  return lines.join(keepBreaks ? '\n' : ' ');
}

function looksLikeHeading(text: string, next: string | undefined): boolean {
  if (text.includes('\n') || !next) return false;
  return (
    text.length <= 80 &&
    countWords(text) <= 10 &&
    /^[\p{Lu}\p{N}]/u.test(text) &&
    !/[.,;:!?…)"”’']$/.test(text) &&
    !LIST_ITEM.test(next) &&
    countWords(next) >= 15
  );
}

export function splitParagraphs(source: string): BookParagraph[] {
  const text = source.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
  let blocks = text.split(/\n[^\S\n]*\n\s*/);
  if (blocks.length === 1) blocks = text.split('\n');

  const pieces: string[] = [];
  for (const block of blocks) {
    // A markdown heading directly above its paragraph is still its own line.
    let rest = block.trim();
    while (MD_HEADING.test(rest) && rest.includes('\n')) {
      const cut = rest.indexOf('\n');
      pieces.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut + 1).trim();
    }
    const tidy = tidyBlock(rest);
    for (let i = 0; i < tidy.length; i += PASSAGE_LIMIT) {
      pieces.push(tidy.slice(i, i + PASSAGE_LIMIT));
    }
  }

  let merged = pieces.filter((p) => p.trim());
  if (merged.length > MAX_PARAGRAPHS) {
    const size = Math.ceil(merged.length / MAX_PARAGRAPHS);
    const grouped: string[] = [];
    for (let i = 0; i < merged.length; i += size) {
      grouped.push(merged.slice(i, i + size).join('\n'));
    }
    merged = grouped;
  }

  let n = 0;
  return merged.map((piece, i) => {
    const marked = MD_HEADING.test(piece) && !piece.includes('\n');
    const heading = marked || looksLikeHeading(piece, merged[i + 1]);
    return {
      id: `p${i + 1}`,
      text: marked ? piece.replace(MD_HEADING, '').replace(/\s+#+$/, '') : piece,
      kind: heading ? 'heading' : 'body',
      n: heading ? null : ++n,
    };
  });
}

export function fullText(paragraphs: BookParagraph[]): string {
  return paragraphs.map((p) => p.text).join('\n\n').slice(0, PASSAGE_LIMIT);
}
