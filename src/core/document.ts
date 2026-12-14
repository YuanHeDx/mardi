export interface DocumentSnapshot {
  path: string;
  name: string;
  content: string;
  fileId?: string | null;
}

/** Disk reads arrive as strings. Edits can keep an immutable snapshot until
 * the exact contents are needed for saving or a same-length comparison. */
export type DocumentContent = string | { readonly length: number; read(): string };

export function readContent(content: DocumentContent): string {
  return typeof content === "string" ? content : content.read();
}

export interface DocumentSession {
  document: (Omit<DocumentSnapshot, "content"> & { content: DocumentContent }) | null;
  savedContent: string;
  loadGeneration: number;
  externalRevision: number;
  isSaving: boolean;
  isMissing: boolean;
  error: string | null;
}

export type DocumentAction =
  | { type: "loaded"; document: DocumentSnapshot }
  | { type: "refreshed"; document: DocumentSnapshot }
  | { type: "relocated"; path: string; name: string; fileId?: string | null }
  | { type: "missing"; message: string }
  | { type: "cleared" }
  | { type: "contentChanged"; content: DocumentContent }
  | { type: "saveStarted"; generation: number }
  | { type: "saveCompleted"; content: string; generation: number }
  | { type: "failed"; message: string }
  | { type: "dismissedError" };

export const initialDocumentSession: DocumentSession = {
  document: null,
  savedContent: "",
  loadGeneration: 0,
  externalRevision: 0,
  isSaving: false,
  isMissing: false,
  error: null,
};

export function documentReducer(
  state: DocumentSession,
  action: DocumentAction,
): DocumentSession {
  switch (action.type) {
    case "loaded":
      return {
        document: action.document,
        savedContent: action.document.content,
        loadGeneration: state.loadGeneration + 1,
        externalRevision: 0,
        isSaving: false,
        isMissing: false,
        error: null,
      };
    case "refreshed":
      if (!state.document || state.document.path !== action.document.path) {
        return state;
      }
      return {
        ...state,
        document: action.document,
        savedContent: action.document.content,
        externalRevision: state.externalRevision + 1,
        isMissing: false,
        error: null,
      };
    case "relocated":
      if (!state.document) return state;
      return {
        ...state,
        document: {
          ...state.document,
          path: action.path,
          name: action.name,
          fileId: action.fileId ?? state.document.fileId,
        },
        isMissing: false,
        error: null,
      };
    case "missing":
      if (!state.document) return state;
      return {
        ...state,
        isSaving: false,
        isMissing: true,
        error: action.message,
      };
    case "cleared":
      return { ...initialDocumentSession, loadGeneration: state.loadGeneration + 1 };
    case "contentChanged":
      if (!state.document) return state;
      return {
        ...state,
        document: { ...state.document, content: action.content },
        error: state.isMissing ? state.error : null,
      };
    case "saveStarted":
      if (state.loadGeneration !== action.generation) return state;
      return { ...state, isSaving: true, error: null };
    case "saveCompleted":
      if (state.loadGeneration !== action.generation) return state;
      return {
        ...state,
        savedContent: action.content,
        isSaving: false,
        error: state.isMissing ? state.error : null,
      };
    case "failed":
      return { ...state, isSaving: false, error: action.message };
    case "dismissedError":
      return { ...state, error: null };
  }
}

export function isDocumentDirty(session: DocumentSession): boolean {
  if (!session.document) return false;
  const { content } = session.document;
  return content.length !== session.savedContent.length || readContent(content) !== session.savedContent;
}

export function countWords(content: string): number {
  const words = /[\p{Script=Latin}\p{N}_'-]+/gu;
  const characters = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
  let total = 0;
  while (words.test(content)) total++;
  while (characters.test(content)) total++;
  return total;
}

export function getDocumentStats(content: string): {
  words: number;
  lines: number;
} {
  return {
    words: countWords(content),
    lines: content.length === 0 ? 0 : content.split(/\r\n|\r|\n/).length,
  };
}
