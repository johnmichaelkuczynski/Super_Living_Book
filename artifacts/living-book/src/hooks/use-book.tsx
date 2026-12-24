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
import { fullText, PASSAGE_LIMIT, splitParagraphs, type BookParagraph } from '@/lib/text';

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
}

export interface Conversation extends Subject {
  messages: Message[];
}

export interface RewriteVersion {
  id: string;
  rootId: string;
  anchor: string;
  title: string;
  paragraphIds: string[];
  text: string;
}

interface Book {
  id: string;
  paragraphs: BookParagraph[];
}

interface Saved {
  book: Book | null;
  model: BookModel | null;
  conversations: Record<string, Conversation>;
  rewrites: RewriteVersion[];
  /** rootId -> the rewrite on display; absent means the original. */
  views: Record<string, string>;
}

export type Request = { status: 'pending' } | { status: 'error'; error: string };
export type WindowMode = 'open' | 'collapsed' | 'minimized';

interface State extends Saved {
  profile: ReaderProfile | null;
  analysis: Request | null;
  replies: Record<string, Request>;
  rewriting: Record<string, Request>;
  activeId: string | null;
  mode: WindowMode;
  /** Set for a text opened in this visit, so its paragraphs can greet the reader once. */
  freshBookId: string | null;
  reveal: { elementId: string } | null;
  draftVersion: number;
}

const EMPTY: Saved = { book: null, model: null, conversations: {}, rewrites: [], views: {} };

function initialState(): State {
  return {
    ...EMPTY,
    ...load<Saved>('book', EMPTY),
    profile: load<ReaderProfile | null>('profile', null),
    analysis: null,
    replies: {},
    rewriting: {},
    activeId: null,
    mode: 'open',
    freshBookId: null,
    reveal: null,
    draftVersion: 0,
  };
}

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

const paragraphsForApi = (book: Book) => book.paragraphs.map(({ id, text }) => ({ id, text }));

function needsReply(conversation: Conversation): boolean {
  return conversation.messages[conversation.messages.length - 1]?.role !== 'assistant';
}

function useBookStore() {
  const [state, setState] = useState(initialState);
  const stateRef = useRef(state);
  const update = useCallback((change: (s: State) => Partial<State>) => {
    stateRef.current = { ...stateRef.current, ...change(stateRef.current) };
    setState(stateRef.current);
  }, []);

  const { book, model, conversations, rewrites, views, profile } = state;
  useEffect(() => {
    save('book', book ? { book, model, conversations, rewrites, views } : null);
  }, [book, model, conversations, rewrites, views]);
  useEffect(() => save('profile', profile), [profile]);

  // mutateAsync settles once per call, so overlapping requests each land home.
  const { mutateAsync: analyzeAsync } = useAnalyzeBook();
  const { mutateAsync: dialogueAsync } = useContinueDialogue();
  const { mutateAsync: rewriteAsync } = useRewritePassage();
  const callsRef = useRef({ analyzeAsync, dialogueAsync, rewriteAsync });
  callsRef.current = { analyzeAsync, dialogueAsync, rewriteAsync };

  const analyzingRef = useRef<string | null>(null);
  const profileEpoch = useRef(0);
  const draftsRef = useRef<Record<string, string>>(load('drafts', {}));

  const actions = useMemo(() => {
    const isCurrent = (bookId: string) => stateRef.current.book?.id === bookId;

    async function analyze() {
      const current = stateRef.current.book;
      if (!current || analyzingRef.current === current.id) return;
      analyzingRef.current = current.id;
      update(() => ({ analysis: { status: 'pending' } }));
      try {
        const result = await callsRef.current.analyzeAsync({
          data: { paragraphs: paragraphsForApi(current) },
        });
        if (isCurrent(current.id)) update(() => ({ model: result, analysis: null }));
      } catch (error) {
        if (isCurrent(current.id)) {
          update(() => ({ analysis: { status: 'error', error: errorText(error) } }));
        }
      } finally {
        if (analyzingRef.current === current.id) analyzingRef.current = null;
      }
    }

    async function requestReply(id: string) {
      const s = stateRef.current;
      const conversation = s.conversations[id];
      if (!s.book || !conversation || s.replies[id]?.status === 'pending') return;
      const bookId = s.book.id;
      const epoch = profileEpoch.current;
      update((st) => ({ replies: { ...st.replies, [id]: { status: 'pending' } } }));
      try {
        const reply = await callsRef.current.dialogueAsync({
          data: {
            paragraphs: paragraphsForApi(s.book),
            scope: conversation.scope,
            passage: conversation.passage,
            model: s.model ?? undefined,
            profile: s.profile ?? undefined,
            messages: forApi(conversation.messages),
          },
        });
        if (epoch === profileEpoch.current) update(() => ({ profile: reply.profile }));
        if (!isCurrent(bookId)) return;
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
        if (!isCurrent(bookId)) return;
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

    function setDraft(id: string, text: string) {
      if (text) draftsRef.current[id] = text;
      else delete draftsRef.current[id];
      save('drafts', draftsRef.current);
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
        save('drafts', null);
        update(() => ({
          ...EMPTY,
          book: { id, paragraphs },
          analysis: null,
          replies: {},
          rewriting: {},
          activeId: null,
          mode: 'open',
          freshBookId: id,
          reveal: null,
        }));
        void analyze();
      },

      closeBook() {
        draftsRef.current = {};
        save('drafts', null);
        update(() => ({ ...EMPTY, analysis: null, replies: {}, rewriting: {}, activeId: null }));
      },

      openWhole() {
        const current = stateRef.current.book;
        if (!current) return;
        openSubject({
          id: 'whole',
          rootId: 'whole',
          scope: 'whole',
          passage: fullText(current.paragraphs),
          title: 'Whole text',
          anchor: 'top',
          paragraphIds: [],
        });
      },

      openParagraph(p: BookParagraph) {
        openSubject({
          id: `p:${p.id}`,
          rootId: `p:${p.id}`,
          scope: 'paragraph',
          passage: p.text,
          title: p.n === null ? 'Heading' : `Paragraph ${p.n}`,
          anchor: p.id,
          paragraphIds: [p.id],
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
        const id = `s:${newId()}`;
        openSubject({ id, rootId: id, scope: 'selection', passage, title, anchor, paragraphIds });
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

      async rewrite(id: string) {
        const s = stateRef.current;
        const conversation = s.conversations[id];
        if (!s.book || !conversation || s.rewriting[id]?.status === 'pending') return;
        const bookId = s.book.id;
        update((st) => ({ rewriting: { ...st.rewriting, [id]: { status: 'pending' } } }));
        try {
          const result = await callsRef.current.rewriteAsync({
            data: {
              paragraphs: paragraphsForApi(s.book),
              passage: conversation.passage,
              model: s.model ?? undefined,
              profile: s.profile ?? undefined,
              messages: forApi(conversation.messages),
            },
          });
          if (!isCurrent(bookId)) return;
          const version: RewriteVersion = {
            id: newId(),
            rootId: conversation.rootId,
            anchor: conversation.anchor,
            title: conversation.title.replace(/, rewritten$/, ''),
            paragraphIds: conversation.paragraphIds,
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
          if (!isCurrent(bookId)) return;
          update((st) => ({
            rewriting: { ...st.rewriting, [id]: { status: 'error', error: errorText(error) } },
          }));
        }
      },

      resetProfile() {
        profileEpoch.current += 1;
        update(() => ({ profile: null }));
      },
    };
  }, [update]);

  // A reload can interrupt the analysis; pick it up again quietly.
  useEffect(() => {
    if (stateRef.current.book && !stateRef.current.model) void actions.analyze();
  }, [actions]);

  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
}

type BookStore = ReturnType<typeof useBookStore>;
const BookContext = createContext<BookStore | null>(null);

export function BookProvider({ children }: { children: ReactNode }) {
  return <BookContext.Provider value={useBookStore()}>{children}</BookContext.Provider>;
}

export function useBook(): BookStore {
  const store = useContext(BookContext);
  if (!store) throw new Error('useBook must be used inside BookProvider');
  return store;
}
