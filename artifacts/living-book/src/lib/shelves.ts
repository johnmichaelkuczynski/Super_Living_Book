import standing from '@/books/theoretical-knowledge.json';
import type { BookParagraph } from '@/lib/text';

export const STANDING_PATH = '/theoretical-knowledge';

export const STANDING_BOOK = {
  id: 'tk',
  title: 'Theoretical Knowledge and Inductive Inference',
  author: 'J.-M. Kuczynski, PhD',
  paragraphs: standing as BookParagraph[],
};
