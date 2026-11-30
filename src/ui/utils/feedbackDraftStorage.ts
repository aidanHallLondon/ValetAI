import type { FeedbackCategory, TaggedElementInfo } from "../../utils/feedbackMarkdown";

export const FEEDBACK_DRAFT_META_KEY = "valet-feedback-draft-v1";
const FEEDBACK_DRAFT_DB_NAME = "valet-feedback-drafts";
const FEEDBACK_DRAFT_STORE = "drafts";
const FEEDBACK_DRAFT_IMAGES_KEY = "images";

export interface FeedbackDraftImage {
  name: string;
  dataUrl: string;
  sizeBytes?: number;
}

export interface FeedbackDraftPosition {
  left: number;
  top: number;
}

export interface FeedbackDraftMeta {
  isOpen: boolean;
  category: FeedbackCategory;
  comment: string;
  taggedElements: TaggedElementInfo[];
  position?: FeedbackDraftPosition;
  updatedAt: number;
}

const VALID_CATEGORIES = new Set<FeedbackCategory>(["suggestion", "bug", "ui", "ux"]);

function getLocalStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      return (globalThis as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

function getIndexedDB(): IDBFactory | null {
  try {
    if (typeof window !== "undefined" && window.indexedDB) {
      return window.indexedDB;
    }
    if (typeof globalThis !== "undefined" && "indexedDB" in globalThis) {
      return (globalThis as { indexedDB?: IDBFactory }).indexedDB ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidTaggedElement(item: unknown): item is TaggedElementInfo {
  if (!item || typeof item !== "object") return false;
  const candidate = item as Record<string, unknown>;
  return typeof candidate.selector === "string" && typeof candidate.tag === "string";
}

function isValidPosition(pos: unknown): pos is FeedbackDraftPosition {
  if (!pos || typeof pos !== "object") return false;
  const candidate = pos as Record<string, unknown>;
  return (
    typeof candidate.left === "number" &&
    Number.isFinite(candidate.left) &&
    typeof candidate.top === "number" &&
    Number.isFinite(candidate.top)
  );
}

/** Load persisted draft metadata from localStorage, ignoring corrupt or invalid payloads. */
export function loadFeedbackDraftMeta(): FeedbackDraftMeta | null {
  const storage = getLocalStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(FEEDBACK_DRAFT_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;

    const category =
      typeof parsed.category === "string" &&
      VALID_CATEGORIES.has(parsed.category as FeedbackCategory)
        ? (parsed.category as FeedbackCategory)
        : "suggestion";

    const taggedElements = Array.isArray(parsed.taggedElements)
      ? parsed.taggedElements.filter(isValidTaggedElement)
      : [];

    const position = isValidPosition(parsed.position) ? parsed.position : undefined;

    return {
      isOpen: Boolean(parsed.isOpen),
      category,
      comment: typeof parsed.comment === "string" ? parsed.comment : "",
      taggedElements,
      position,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

/** Save feedback draft metadata to localStorage. */
export function saveFeedbackDraftMeta(meta: FeedbackDraftMeta): void {
  const storage = getLocalStorage();
  if (!storage) return;

  try {
    storage.setItem(FEEDBACK_DRAFT_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function openDraftDb(): Promise<IDBDatabase | null> {
  const idb = getIndexedDB();
  if (!idb) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const req = idb.open(FEEDBACK_DRAFT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FEEDBACK_DRAFT_STORE)) {
          db.createObjectStore(FEEDBACK_DRAFT_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Load draft screenshot attachments from IndexedDB so large Retina captures persist safely. */
export async function loadFeedbackDraftImages(): Promise<FeedbackDraftImage[]> {
  const db = await openDraftDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FEEDBACK_DRAFT_STORE, "readonly");
      const store = tx.objectStore(FEEDBACK_DRAFT_STORE);
      const req = store.get(FEEDBACK_DRAFT_IMAGES_KEY);
      req.onsuccess = () => {
        const val = req.result;
        db.close();
        if (!Array.isArray(val)) {
          resolve([]);
          return;
        }
        resolve(
          val.filter(
            (item): item is FeedbackDraftImage =>
              Boolean(item) &&
              typeof item === "object" &&
              typeof (item as FeedbackDraftImage).name === "string" &&
              typeof (item as FeedbackDraftImage).dataUrl === "string",
          ),
        );
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

/** Persist draft screenshot attachments to IndexedDB (or clear when empty). */
export async function saveFeedbackDraftImages(images: FeedbackDraftImage[]): Promise<void> {
  const db = await openDraftDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FEEDBACK_DRAFT_STORE, "readwrite");
      const store = tx.objectStore(FEEDBACK_DRAFT_STORE);
      if (images.length === 0) {
        store.delete(FEEDBACK_DRAFT_IMAGES_KEY);
      } else {
        store.put(images, FEEDBACK_DRAFT_IMAGES_KEY);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/** Clear both persisted draft metadata and stored screenshots. */
export async function clearFeedbackDraft(): Promise<void> {
  const storage = getLocalStorage();
  if (storage) {
    try {
      storage.removeItem(FEEDBACK_DRAFT_META_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
  await saveFeedbackDraftImages([]);
}
