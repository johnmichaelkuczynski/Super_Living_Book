/** The longest text that can be opened. */
export const WORD_LIMIT = 50000;
/** A long text is prepared one part at a time. */
export const CHUNK_WORDS = 1000;
/** The most a reader can select to be prepared at once (the server enforces it too). */
export const SECTION_LIMIT = 2000;
export const SECTION_PARAGRAPHS = 300;
export const PASSAGE_LIMIT = 30000;
const PIECE_WORDS = 500;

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

/** Breaks an oversized block at sentence ends, so that a part stays near its size. */
function bySentences(block: string): string[] {
  if (countWords(block) <= PIECE_WORDS) return [block];
  const sentences = block.match(/[\s\S]*?(?:[.!?…]["”’')\]]*(?=\s)|$)/g) ?? [block];
  const out: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    // Text with no punctuation at all is cut by words instead.
    const words = sentence.split(/(\s+)/);
    for (let i = 0; i < words.length; i += PIECE_WORDS * 2) {
      const part = words.slice(i, i + PIECE_WORDS * 2).join('');
      if (current && countWords(current) + countWords(part) > PIECE_WORDS) {
        out.push(current.trim());
        current = '';
      }
      current += part;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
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
    for (const piece of bySentences(tidyBlock(rest))) {
      for (let i = 0; i < piece.length; i += PASSAGE_LIMIT) {
        pieces.push(piece.slice(i, i + PASSAGE_LIMIT));
      }
    }
  }

  const merged = pieces.filter((p) => p.trim());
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

export function wordsIn(paragraphs: BookParagraph[]): number {
  return paragraphs.reduce((sum, p) => sum + countWords(p.text), 0);
}

/** About 1,000 words of whole paragraphs, beginning at `start`. */
export function chunkFrom(paragraphs: BookParagraph[], start: number): BookParagraph[] {
  let words = 0;
  let end = start;
  while (end < paragraphs.length && end - start < SECTION_PARAGRAPHS) {
    words += countWords(paragraphs[end].text);
    if (words > CHUNK_WORDS && end > start) break;
    end += 1;
  }
  return paragraphs.slice(start, end);
}
