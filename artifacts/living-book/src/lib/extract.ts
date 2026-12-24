export const ACCEPTED_FILES = '.txt,.md,.markdown,.pdf,.docx';

interface Line {
  text: string;
  x: number;
  y: number;
  height: number;
  page: number;
}

const ENDS_SENTENCE = /[.!?…]["”’')\]]*\d*$/;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Drops bare page numbers and running heads that repeat on three or more pages. */
function dropFurniture(pages: Line[][]): Line[][] {
  const normal = (l: Line) => l.text.replace(/\d+/g, '').trim().toLowerCase();
  const seen = new Map<string, number>();
  for (const page of pages) {
    for (const key of new Set([page[0], page[page.length - 1]].filter(Boolean).map(normal))) {
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  return pages.map((page) =>
    page.filter((line, i) => {
      if (i !== 0 && i !== page.length - 1) return true;
      if (/^[-–\s]*\d{1,4}[-–\s]*$/.test(line.text)) return false;
      return (seen.get(normal(line)) ?? 0) < 3;
    }),
  );
}

function linesToText(pages: Line[][]): string {
  const lines = pages.flat();
  const gaps: number[] = [];
  const margins = new Map<number, number[]>();
  lines.forEach((line, i) => {
    margins.set(line.page, [...(margins.get(line.page) ?? []), line.x]);
    const prev = lines[i - 1];
    if (prev && prev.page === line.page && prev.y > line.y) gaps.push(prev.y - line.y);
  });
  const gap = median(gaps);
  const longest = Math.max(...lines.map((l) => l.text.length), 1);

  let out = '';
  lines.forEach((line, i) => {
    const prev = lines[i - 1];
    if (!prev) {
      out = line.text;
      return;
    }
    const drop = prev.y - line.y;
    const sameColumn = prev.page === line.page && drop > 0;
    const indent = line.x - median(margins.get(line.page) ?? []);
    const indented = indent > line.height * 0.7 && indent < line.height * 6;
    const ended = ENDS_SENTENCE.test(prev.text);
    const breaks =
      (sameColumn && drop > gap * 1.35) ||
      Math.abs(prev.height - line.height) > line.height * 0.15 ||
      (ended && (indented || prev.text.length < longest * 0.7));
    if (breaks) out += `\n\n${line.text}`;
    else if (/\p{L}-$/u.test(prev.text) && /^\p{Ll}/u.test(line.text)) {
      out = out.slice(0, -1) + line.text;
    } else out += ` ${line.text}`;
  });
  return out;
}

async function extractPdf(file: File): Promise<string> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const pages: Line[][] = [];
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      const lines: Line[] = [];
      let current: Line | null = null;
      let right = 0;
      const flush = () => {
        if (current?.text.trim()) {
          lines.push({ ...current, text: current.text.replace(/\s+/g, ' ').trim() });
        }
        current = null;
      };
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const x = Number(item.transform[4]);
        const y = Number(item.transform[5]);
        const height = item.height || Math.abs(Number(item.transform[3])) || 10;
        if (item.str.trim()) {
          const open = current as Line | null;
          if (open && Math.abs(open.y - y) > Math.max(open.height, height) * 0.6) flush();
          const line = current as Line | null;
          if (!line) current = { text: item.str, x, y, height, page: number };
          else {
            if (x - right > height * 0.2 && !/\s$/.test(line.text)) line.text += ' ';
            line.text += item.str;
          }
          right = x + item.width;
        } else if (item.str && current) {
          (current as Line).text += ' ';
        }
        if (item.hasEOL) flush();
      }
      flush();
      pages.push(lines);
    }
    return linesToText(dropFurniture(pages));
  } finally {
    await task.destroy();
  }
}

async function extractDocx(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return result.value;
}

async function extractPlain(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Reads a file in the browser. Throws an Error whose message can be shown as is. */
export async function extractText(file: File): Promise<string> {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  let text: string;
  try {
    if (extension === 'pdf') text = await extractPdf(file);
    else if (extension === 'docx') text = await extractDocx(file);
    else if (['txt', 'md', 'markdown'].includes(extension)) text = await extractPlain(file);
    else throw new TypeError('unsupported');
  } catch (error) {
    if (error instanceof TypeError && error.message === 'unsupported') {
      throw new Error('That kind of file cannot be read here. Use .txt, .md, .pdf or .docx.');
    }
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error(`${file.name} is password protected. Remove the password and try again.`);
    }
    console.error(error);
    throw new Error(`${file.name} could not be opened. Try another copy, or paste the text instead.`);
  }
  if (!text.trim()) {
    throw new Error(
      extension === 'pdf'
        ? `${file.name} has no readable text. It may be a scan; paste the text instead.`
        : `${file.name} is empty.`,
    );
  }
  return text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
