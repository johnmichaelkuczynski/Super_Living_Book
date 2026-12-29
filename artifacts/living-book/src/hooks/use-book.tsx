import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  useAnalyzeBook,
  useContinueDialogue,
  useRewritePassage,
  type BookModel,
  type ChatMessage,
  type DialogueInputScope,
  type ReaderProfile,
} from '@workspace/api-client-react';
import { load, save } from '@/lib/storage';
import { profileStore, useProfile } from '@/lib/profile-store';
import { STANDING_BOOK, STANDING_PATH } from '@/lib/shelves';
import { useLocation } from 'wouter';
import {
  chunkFrom,
  fullText,
  PASSAGE_LIMIT,
  SECTION_LIMIT,
  SECTION_PARAGRAPHS,
  splitParagraphs,
  wordsIn,
  type BookParagraph,
} from '@/lib/text';

export interface Message extends ChatMessage {
  offerRewrite?: boolean;
}

/** What a dialogue is about. Rewrites of it share its rootId. */
export interface Subject {
  id: string;
  rootId: string;
  scope: DialogueInputScope;
  passage: string;
  title: string;
  /** The paragraph it hangs from in the text, or 'top'. */
  anchor: string;
  paragraphIds: string[];
  /** The prepared part that gives Claude its context. */
  sectionKey: string;
}

/** A run of paragraphs that has been prepared for discussion. */
export interface Section {
  key: string;
  ids: string[];
  model: BookModel | null;
}

export interface Conversation extends Subject {
  messages: Message[];
}

export type Audience = 'reader' | 'teen';

export interface RewriteVersion {
  /** Absent means written for this reader. */
  audience?: Audience;
  id: string;
  rootId: string;
  anchor: string;
  title: string;
  paragraphIds: string[];
  text: string;
  sectionKey: string;
}

interface Book {
  id: string;
  paragraphs: BookParagraph[];
}

interface Saved {
  book: Book | null;
  sections: Section[];
  currentKey: string | null;
  conversations: Record<string, Conversation>;
  rewrites: RewriteVersion[];
  /** rootId -> the rewrite on display; absent means the original. */
  views: Record<string, string>;
}

export type Request = { status: 'pending' } | { status: 'error'; error: string };
export type WindowMode = 'open' | 'collapsed' | 'minimized';

interface State extends Saved {
  analyses: Record<string, Request>;
  replies: Record<string, Request>;
  rewriting: Record<string, Request & { audience?: Audience }>;
  activeId: string | null;
  mode: WindowMode;
  /** Set for a text opened in this visit, so its paragraphs can greet the reader once. */
  freshBookId: string | null;
  reveal: { elementId: string } | null;
  draftVersion: number;
}

const EMPTY: Saved = {
  book: null,
  sections: [],
  currentKey: null,
  conversations: {},
  rewrites: [],
  views: {},
};

function makeSection(paragraphs: BookParagraph[]): Section {
  return {
    key: `${paragraphs[0].id}-${paragraphs[paragraphs.length - 1].id}`,
    ids: paragraphs.map((p) => p.id),
    model: null,
  };
}

/** The part holding all these paragraphs: the current one if it does, else the newest. */
export function sectionFor(
  sections: Section[],
  currentKey: string | null,
  ids: string[],
): Section | undefined {
  const holds = (s: Section) => ids.every((id) => s.ids.includes(id));
  const current = sections.find((s) => s.key === currentKey);
  if (current && holds(current)) return current;
  return [...sections].reverse().find(holds);
}

/** 'own' is whatever the reader brings; 'standing' is the book that is always there. */
type Shelf = 'own' | 'standing';
const KEYS = {
  own: { book: 'book', drafts: 'drafts' },
  standing: { book: 'book:standing', drafts: 'drafts:standing' },
};

function initialState(shelf: Shelf): State {
  const saved = { ...EMPTY, ...load<Saved>(KEYS[shelf].book, EMPTY) };
  // The standing book's text ships with the app; only the reader's work on it is stored.
  if (shelf === 'standing') {
    saved.book = { id: STANDING_BOOK.id, paragraphs: STANDING_BOOK.paragraphs };
  }
  // A text saved before parts existed starts again from its first part.
  if (saved.book && !saved.sections?.length) {
    const first = makeSection(chunkFrom(saved.book.paragraphs, 0));
    saved.sections = [first];
    saved.currentKey = first.key;
    delete saved.conversations['whole'];
    saved.rewrites = saved.rewrites.filter((r) => r.anchor !== 'top');
  }
  return {
    ...saved,
    analyses: {},
    replies: {},
    rewriting: {},
    activeId: null,
    mode: 'open',
    freshBookId: null,
    reveal: null,
    draftVersion: 0,
  };
}

const LEAD_WORDS = 300;

const newId = () => Math.random().toString(36).slice(2, 10);

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

function errorText(error: unknown): string {
  const data = (error as { data?: { error?: unknown } } | null)?.data;
  if (data && typeof data.error === 'string' && data.error) return data.error;
  return 'Claude could not be reached. Check your connection and try again.';
}

function forApi(messages: Message[]): ChatMessage[] {
  return messages.slice(-60).map(({ role, content }) => ({ role, content: content.slice(0, 7900) }));
}

const sectionParagraphs = (book: Book, section: Section) =>
  book.paragraphs.filter((p) => section.ids.includes(p.id));

/** The context sent with a request: one part, never the whole of a long text. */
function contextFor(s: State, sectionKey: string) {
  const section = s.sections.find((x) => x.key === sectionKey) ?? s.sections[0];
  return {
    paragraphs: sectionParagraphs(s.book!, section).map(({ id, text }) => ({ id, text })),
    model: section.model ?? undefined,
  };
}

function needsReply(conversation: Conversation): boolean {
  return conversation.messages[conversation.messages.length - 1]?.role !== 'assistant';
}

function useBookStore(shelf: Shelf, open: boolean) {
  const [state, setState] = useState(() => initialState(shelf));
  const stateRef = useRef(state);
  const update = useCallback((change: (s: State) => Partial<State>) => {
    stateRef.current = { ...stateRef.current, ...change(stateRef.current) };
    setState(stateRef.current);
  }, []);

  const { book, sections, currentKey, conversations, rewrites, views } = state;
  const profile = useProfile();
  useEffect(() => {
    const stored = shelf === 'standing' ? null : book;
    save(
      KEYS[shelf].book,
      book ? { book: stored, sections, currentKey, conversations, rewrites, views } : null,
    );
  }, [shelf, book, sections, currentKey, conversations, rewrites, views]);

  // mutateAsync settles once per call, so overlapping requests each land home.
  const { mutateAsync: analyzeAsync } = useAnalyzeBook();
  const { mutateAsync: dialogueAsync } = useContinueDialogue();
  const { mutateAsync: rewriteAsync } = useRewritePassage();
  const callsRef = useRef({ analyzeAsync, dialogueAsync, rewriteAsync });
  callsRef.current = { analyzeAsync, dialogueAsync, rewriteAsync };

  const analyzingRef = useRef(new Set<string>());
  /** Bumped when the page is cleared, so late replies and rewrites are dropped. */
  const clearsRef = useRef(0);
  const draftsRef = useRef<Record<string, string>>(load(KEYS[shelf].drafts, {}));

  const actions = useMemo(() => {
    const isCurrent = (bookId: string) => stateRef.current.book?.id === bookId;

    async function analyze(sectionKey = stateRef.current.currentKey) {
      const current = stateRef.current.book;
      const section = stateRef.current.sections.find((x) => x.key === sectionKey);
      if (!current || !section) return;
      const { key } = section;
      const call = `${current.id}:${key}`;
      if (analyzingRef.current.has(call)) return;
      analyzingRef.current.add(call);
      update((s) => ({ analyses: { ...s.analyses, [key]: { status: 'pending' } } }));
      try {
        const result = await callsRef.current.analyzeAsync({
          data: { paragraphs: contextFor(stateRef.current, key).paragraphs },
        });
        if (isCurrent(current.id)) {
          update((s) => ({
            sections: s.sections.map((x) => (x.key === key ? { ...x, model: result } : x)),
            analyses: without(s.analyses, key),
          }));
        }
      } catch (error) {
        if (isCurrent(current.id)) {
          update((s) => ({
            analyses: { ...s.analyses, [key]: { status: 'error', error: errorText(error) } },
          }));
        }
      } finally {
        analyzingRef.current.delete(call);
      }
    }

    async function requestReply(id: string) {
      const s = stateRef.current;
      const conversation = s.conversations[id];
      if (!s.book || !conversation || s.replies[id]?.status === 'pending') return;
      const bookId = s.book.id;
      const epoch = profileStore.epoch();
      const clears = clearsRef.current;
      update((st) => ({ replies: { ...st.replies, [id]: { status: 'pending' } } }));
      try {
        const reply = await callsRef.current.dialogueAsync({
          data: {
            ...contextFor(s, conversation.sectionKey),
            scope: conversation.scope,
            passage: conversation.passage,
            profile: profileStore.get() ?? undefined,
            messages: forApi(conversation.messages),
          },
        });
        profileStore.learn(reply.profile, epoch);
        if (!isCurrent(bookId) || clears !== clearsRef.current) return;
        update((st) => {
          const target = st.conversations[id];
          return {
            replies: without(st.replies, id),
            conversations: {
              ...st.conversations,
              [id]: {
                ...target,
                messages: [
                  ...target.messages,
                  { role: 'assistant', content: reply.message, offerRewrite: reply.offerRewrite },
                ],
              },
            },
          };
        });
      } catch (error) {
        if (!isCurrent(bookId) || clears !== clearsRef.current) return;
        update((st) => ({
          replies: { ...st.replies, [id]: { status: 'error', error: errorText(error) } },
        }));
      }
    }

    function openConversation(id: string) {
      const conversation = stateRef.current.conversations[id];
      if (!conversation) return;
      update((s) => ({
        activeId: id,
        mode: 'open',
        currentKey: s.sections.some((x) => x.key === conversation.sectionKey)
          ? conversation.sectionKey
          : s.currentKey,
        views: id.startsWith('r:') ? { ...s.views, [conversation.rootId]: id.slice(2) } : s.views,
      }));
      if (needsReply(conversation) && !stateRef.current.replies[id]) void requestReply(id);
    }

    function openSubject(subject: Subject) {
      if (!stateRef.current.conversations[subject.id]) {
        update((s) => ({
          conversations: {
            ...s.conversations,
            [subject.id]: {
              ...subject,
              passage: subject.passage.slice(0, PASSAGE_LIMIT),
              messages: [],
            },
          },
        }));
      }
      openConversation(subject.id);
    }

    /**
     * The stretch of text that gives Claude context for these paragraphs. Any part of
     * the book can be discussed at once: one is made on the spot if none holds them,
     * and its model is built in the background.
     */
    function sectionAround(paragraphIds: string[]): Section | undefined {
      const s = stateRef.current;
      if (!s.book) return;
      const known = sectionFor(s.sections, s.currentKey, paragraphIds);
      if (known) return known;
      const all = s.book.paragraphs;
      const indices = paragraphIds.map((id) => all.findIndex((p) => p.id === id)).filter((i) => i >= 0);
      if (indices.length === 0) return;
      const first = Math.min(...indices);
      const last = Math.max(...indices);
      // Begin a little earlier, so that the passage is read with what led up to it.
      let start = first;
      let before = 0;
      while (start > 0 && before + wordsIn([all[start - 1]]) <= LEAD_WORDS) {
        start -= 1;
        before += wordsIn([all[start]]);
      }
      let chosen = chunkFrom(all, start);
      if (start + chosen.length <= last) chosen = chunkFrom(all, first);
      if (first + chosen.length <= last) chosen = all.slice(first, last + 1);
      if (wordsIn(chosen) > SECTION_LIMIT || chosen.length > SECTION_PARAGRAPHS) return;
      const section = makeSection(chosen);
      update((st) => ({ sections: [...st.sections, section], currentKey: section.key }));
      void analyze(section.key);
      return section;
    }

    function setDraft(id: string, text: string) {
      if (text) draftsRef.current[id] = text;
      else delete draftsRef.current[id];
      save(KEYS[shelf].drafts, draftsRef.current);
    }

    function patchLast(id: string, change: (m: Message) => Message) {
      update((s) => {
        const conversation = s.conversations[id];
        if (!conversation) return {};
        const messages = conversation.messages.map((m, i, all) =>
          i === all.length - 1 ? change(m) : m,
        );
        return { conversations: { ...s.conversations, [id]: { ...conversation, messages } } };
      });
    }

    const dismissOffer = (id: string) => patchLast(id, (m) => ({ ...m, offerRewrite: false }));

    return {
      analyze,
      requestReply,
      openConversation,
      openSubject,
      setDraft,
      getDraft: (id: string) => draftsRef.current[id] ?? '',
      dismissOffer,

      startBook(source: string) {
        const paragraphs = splitParagraphs(source);
        if (paragraphs.length === 0) return;
        const id = newId();
        draftsRef.current = {};
        save(KEYS[shelf].drafts, null);
        const first = makeSection(chunkFrom(paragraphs, 0));
        update(() => ({
          ...EMPTY,
          book: { id, paragraphs },
          sections: [first],
          currentKey: first.key,
          analyses: {},
          replies: {},
          rewriting: {},
          activeId: null,
          mode: 'open',
          freshBookId: id,
          reveal: null,
        }));
        void analyze();
      },

      /** Empties the page. The standing book's own text stays; the reader's work on it goes. */
      clearPage() {
        clearsRef.current += 1;
        draftsRef.current = {};
        save(KEYS[shelf].drafts, null);
        if (shelf === 'own') {
          update(() => ({ ...EMPTY, analyses: {}, replies: {}, rewriting: {}, activeId: null }));
          return;
        }
        const first = makeSection(chunkFrom(STANDING_BOOK.paragraphs, 0));
        // Keep the first part's model if there is one: it holds nothing of the reader's.
        const kept = stateRef.current.sections.find((x) => x.key === first.key) ?? first;
        update(() => ({
          sections: [kept],
          currentKey: kept.key,
          conversations: {},
          rewrites: [],
          views: {},
          analyses: {},
          replies: {},
          rewriting: {},
          activeId: null,
          mode: 'open',
          reveal: null,
        }));
        if (!kept.model) void analyze(kept.key);
      },

      openWhole() {
        const s = stateRef.current;
        const section = s.sections.find((x) => x.key === s.currentKey);
        if (!s.book || !section) return;
        const paragraphs = sectionParagraphs(s.book, section);
        const everything = paragraphs.length === s.book.paragraphs.length;
        openSubject({
          id: `whole:${section.key}`,
          rootId: `whole:${section.key}`,
          scope: 'whole',
          passage: fullText(paragraphs),
          title: everything ? 'Whole text' : 'This part',
          anchor: `top:${section.ids[0]}`,
          paragraphIds: [],
          sectionKey: section.key,
        });
      },

      openParagraph(p: BookParagraph) {
        const section = sectionAround([p.id]);
        if (!section) return;
        openSubject({
          id: `p:${p.id}`,
          rootId: `p:${p.id}`,
          scope: 'paragraph',
          passage: p.text,
          title: p.n === null ? 'Heading' : `Paragraph ${p.n}`,
          anchor: p.id,
          paragraphIds: [p.id],
          sectionKey: section.key,
        });
      },

      openSelection(text: string, paragraphIds: string[], anchor: string) {
        const s = stateRef.current;
        const passage = text.slice(0, PASSAGE_LIMIT);
        const existing = Object.values(s.conversations).find(
          (c) => c.id.startsWith('s:') && c.passage === passage && c.anchor === anchor,
        );
        if (existing) return openConversation(existing.id);
        const numbers = (s.book?.paragraphs ?? [])
          .filter((p) => paragraphIds.includes(p.id) && p.n !== null)
          .map((p) => p.n);
        const first = numbers[0];
        const last = numbers[numbers.length - 1];
        const title =
          first === undefined
            ? 'Your selection'
            : first === last
              ? `From paragraph ${first}`
              : `Paragraphs ${first} to ${last}`;
        const sectionKey = sectionAround(paragraphIds)?.key;
        if (!sectionKey) return;
        const id = `s:${newId()}`;
        openSubject({ id, rootId: id, scope: 'selection', passage, title, anchor, paragraphIds, sectionKey });
      },

      openRewrite(r: RewriteVersion) {
        openSubject({
          id: `r:${r.id}`,
          rootId: r.rootId,
          scope: r.rootId.startsWith('p:') ? 'paragraph' : 'selection',
          passage: r.text,
          title: `${r.title}, rewritten`,
          anchor: r.anchor,
          paragraphIds: r.paragraphIds,
          sectionKey: r.sectionKey,
        });
      },

      setView(rootId: string, rewriteId: string | null) {
        update((s) => ({
          views: rewriteId ? { ...s.views, [rootId]: rewriteId } : without(s.views, rootId),
        }));
      },

      setMode: (mode: WindowMode) => update(() => ({ mode })),
      closeWindow: () => update(() => ({ activeId: null })),

      send(id: string, content: string) {
        const s = stateRef.current;
        const conversation = s.conversations[id];
        if (!conversation || needsReply(conversation) || s.replies[id]?.status === 'pending') {
          return false;
        }
        update((st) => ({
          conversations: {
            ...st.conversations,
            [id]: { ...conversation, messages: [...conversation.messages, { role: 'user', content }] },
          },
        }));
        setDraft(id, '');
        void requestReply(id);
        return true;
      },

      /** After a failure, puts the unanswered message back in the input. */
      takeBackAnswer(id: string) {
        const conversation = stateRef.current.conversations[id];
        const last = conversation?.messages[conversation.messages.length - 1];
        if (!conversation || last?.role !== 'user') return;
        const draft = draftsRef.current[id];
        setDraft(id, draft ? `${last.content}\n\n${draft}` : last.content);
        update((s) => ({
          replies: without(s.replies, id),
          draftVersion: s.draftVersion + 1,
          conversations: {
            ...s.conversations,
            [id]: { ...conversation, messages: conversation.messages.slice(0, -1) },
          },
        }));
      },

      async rewrite(id: string, audience: Audience = 'reader') {
        const s = stateRef.current;
        const conversation = s.conversations[id];
        if (!s.book || !conversation || s.rewriting[id]?.status === 'pending') return;
        const bookId = s.book.id;
        const clears = clearsRef.current;
        update((st) => ({ rewriting: { ...st.rewriting, [id]: { status: 'pending', audience } } }));
        try {
          const result = await callsRef.current.rewriteAsync({
            data: {
              ...contextFor(s, conversation.sectionKey),
              passage: conversation.passage,
              audience,
              profile: profileStore.get() ?? undefined,
              messages: forApi(conversation.messages),
            },
          });
          if (!isCurrent(bookId) || clears !== clearsRef.current) return;
          const version: RewriteVersion = {
            id: newId(),
            audience,
            rootId: conversation.rootId,
            anchor: conversation.anchor,
            title: conversation.title.replace(/, rewritten$/, ''),
            paragraphIds: conversation.paragraphIds,
            sectionKey: conversation.sectionKey,
            text: result.text,
          };
          dismissOffer(id);
          update((st) => ({
            rewriting: without(st.rewriting, id),
            rewrites: [...st.rewrites, version],
            views: { ...st.views, [version.rootId]: version.id },
            reveal: st.activeId === id ? { elementId: `rewrite-${version.id}` } : st.reveal,
          }));
        } catch (error) {
          if (!isCurrent(bookId) || clears !== clearsRef.current) return;
          update((st) => ({
            rewriting: { ...st.rewriting, [id]: { status: 'error', error: errorText(error), audience } },
          }));
        }
      },

      resetProfile: () => profileStore.reset(),
    };
  }, [shelf, update]);

  // Prepare on first visit, and pick up an analysis that a reload interrupted.
  useEffect(() => {
    if (!open) return;
    const { book, sections, currentKey } = stateRef.current;
    const current = sections.find((x) => x.key === currentKey);
    if (book && current && !current.model) void actions.analyze();
  }, [actions, open]);

  return useMemo(() => {
    const current = state.sections.find((x) => x.key === state.currentKey);
    return {
      ...state,
      ...actions,
      shelf,
      profile,
      model: current?.model ?? null,
      analysis: (current && state.analyses[current.key]) || null,
    };
  }, [state, actions, shelf, profile]);
}

type BookStore = ReturnType<typeof useBookStore>;
const BookContext = createContext<BookStore | null>(null);

export function BookProvider({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const standing = location === STANDING_PATH;
  // Both stay alive, so a reply still lands if the reader changes page while waiting.
  const own = useBookStore('own', !standing);
  const fixed = useBookStore('standing', standing);
  return <BookContext.Provider value={standing ? fixed : own}>{children}</BookContext.Provider>;
}

export function useBook(): BookStore {
  const store = useContext(BookContext);
  if (!store) throw new Error('useBook must be used inside BookProvider');
  return store;
}
