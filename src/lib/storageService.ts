import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { buildStarterPages } from './seedData';
import {
  extractLinkedPageIds,
  extractPlainText,
  generateSafeId,
  sanitizeWikiHtml,
} from './wikiUtils';
import {
  BLUEPRINT_LIMITS,
  type PageKind,
  type PageRevision,
  type WikiPage,
  type WorkspaceProfile,
} from '../types/wiki';

const GUEST_STORAGE_KEY = 'codexia_guest_workspace_v1';
const GUEST_REVISIONS_KEY = 'codexia_guest_revisions_v1';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

function clampString(val: string, maxLen: number): string {
  return (val || '').slice(0, maxLen);
}

// ==========================================
// GUEST / LOCAL DEMO STORAGE
// ==========================================
export function loadGuestWorkspace(): { profile: WorkspaceProfile; pages: WikiPage[] } {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { profile: WorkspaceProfile; pages: WikiPage[] };
      if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fall through to seed
  }
  const now = Date.now();
  const profile: WorkspaceProfile = {
    ownerId: 'guest-local',
    workspaceName: 'Aethelgard Codex',
    seeded: true,
    createdAt: now,
    updatedAt: now,
  };
  const pages: WikiPage[] = buildStarterPages('guest-local').map((p) => ({
    ...p,
    createdAt: now,
    updatedAt: now,
  }));
  saveGuestWorkspace(profile, pages);
  return { profile, pages };
}

export function saveGuestWorkspace(profile: WorkspaceProfile, pages: WikiPage[]): void {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify({ profile, pages }));
  } catch {
    // ignore storage quota errors in demo mode
  }
}

export function loadGuestRevisions(pageId: string): PageRevision[] {
  try {
    const raw = localStorage.getItem(GUEST_REVISIONS_KEY);
    if (!raw) return [];
    const all = JSON.parse(raw) as Record<string, PageRevision[]>;
    return (all[pageId] || []).sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export function saveGuestRevision(revision: PageRevision): PageRevision[] {
  try {
    const raw = localStorage.getItem(GUEST_REVISIONS_KEY);
    const all: Record<string, PageRevision[]> = raw ? JSON.parse(raw) : {};
    const list = [revision, ...(all[revision.pageId] || [])].slice(0, 30);
    all[revision.pageId] = list;
    localStorage.setItem(GUEST_REVISIONS_KEY, JSON.stringify(all));
    return list;
  } catch {
    return [revision];
  }
}

// ==========================================
// CLOUD FIRESTORE REAL-TIME STORAGE
// ==========================================
export async function ensureCloudWorkspaceSeeded(
  userId: string,
  displayName?: string | null
): Promise<WorkspaceProfile> {
  const userDocPath = `users/${userId}`;
  const userRef = doc(db, 'users', userId);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        ownerId: String(data.ownerId || userId),
        workspaceName: String(data.workspaceName || 'My Worldbuilding Wiki'),
        seeded: Boolean(data.seeded),
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    }

    const defaultWorkspaceName = clampString(
      displayName ? `${displayName.split(' ')[0]}'s Codex` : 'Aethelgard Codex',
      BLUEPRINT_LIMITS.MAX_WORKSPACE_NAME_LEN
    );

    // Atomic batch: create workspace profile + starter fantasy worldbuilding pages
    const batch = writeBatch(db);
    batch.set(userRef, {
      ownerId: userId,
      workspaceName: defaultWorkspaceName,
      seeded: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const starterPages = buildStarterPages(userId);
    for (const p of starterPages) {
      const pageRef = doc(db, 'users', userId, 'pages', p.id);
      batch.set(pageRef, {
        id: p.id,
        ownerId: userId,
        title: clampString(p.title, BLUEPRINT_LIMITS.MAX_TITLE_LEN),
        icon: clampString(p.icon, BLUEPRINT_LIMITS.MAX_ICON_LEN),
        kind: p.kind,
        parentId: p.parentId,
        order: p.order,
        contentHtml: sanitizeWikiHtml(p.contentHtml),
        plainText: extractPlainText(p.contentHtml),
        linkedPageIds: extractLinkedPageIds(p.contentHtml),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    const now = Date.now();
    return {
      ownerId: userId,
      workspaceName: defaultWorkspaceName,
      seeded: true,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userDocPath);
  }
}

export function subscribeCloudPages(
  userId: string,
  onUpdate: (pages: WikiPage[]) => void,
  onError: (err: Error) => void
): () => void {
  const pagesPath = `users/${userId}/pages`;
  const q = query(collection(db, 'users', userId, 'pages'), where('ownerId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const pages: WikiPage[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          ownerId: String(d.ownerId || userId),
          title: String(d.title || 'Untitled'),
          icon: String(d.icon ?? '📄'),
          kind: d.kind === 'collection' ? 'collection' : 'page',
          parentId: typeof d.parentId === 'string' ? d.parentId : '',
          order: typeof d.order === 'number' ? d.order : 0,
          contentHtml: String(d.contentHtml || ''),
          plainText: String(d.plainText || ''),
          linkedPageIds: Array.isArray(d.linkedPageIds)
            ? d.linkedPageIds.filter((x): x is string => typeof x === 'string')
            : [],
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
        };
      });
      onUpdate(pages);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, pagesPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCloudPage(
  userId: string,
  params: {
    id?: string;
    title: string;
    icon: string;
    kind: PageKind;
    parentId: string;
    order: number;
    contentHtml: string;
  }
): Promise<string> {
  const id = params.id && BLUEPRINT_LIMITS.ID_PATTERN.test(params.id)
    ? params.id
    : generateSafeId(params.kind === 'collection' ? 'col' : 'page');
  const pagePath = `users/${userId}/pages/${id}`;
  const cleanHtml = sanitizeWikiHtml(params.contentHtml);
  const cleanTitle = clampString(params.title.trim() || 'Untitled Page', BLUEPRINT_LIMITS.MAX_TITLE_LEN);

  try {
    await setDoc(doc(db, 'users', userId, 'pages', id), {
      id,
      ownerId: userId,
      title: cleanTitle,
      icon: clampString(params.icon || '📄', BLUEPRINT_LIMITS.MAX_ICON_LEN),
      kind: params.kind,
      parentId: params.parentId && BLUEPRINT_LIMITS.ID_PATTERN.test(params.parentId) ? params.parentId : '',
      order: Math.max(0, Math.min(1000000, Math.floor(params.order))),
      contentHtml: cleanHtml,
      plainText: extractPlainText(cleanHtml),
      linkedPageIds: extractLinkedPageIds(cleanHtml),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, pagePath);
  }
}

export async function updateCloudPageContent(
  userId: string,
  pageId: string,
  updates: {
    title?: string;
    icon?: string;
    contentHtml?: string;
  }
): Promise<void> {
  const pagePath = `users/${userId}/pages/${pageId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.title !== undefined) {
    payload.title = clampString(updates.title.trim() || 'Untitled Page', BLUEPRINT_LIMITS.MAX_TITLE_LEN);
  }
  if (updates.icon !== undefined) {
    payload.icon = clampString(updates.icon, BLUEPRINT_LIMITS.MAX_ICON_LEN);
  }
  if (updates.contentHtml !== undefined) {
    const cleanHtml = sanitizeWikiHtml(updates.contentHtml);
    payload.contentHtml = cleanHtml;
    payload.plainText = extractPlainText(cleanHtml);
    payload.linkedPageIds = extractLinkedPageIds(cleanHtml);
  }

  try {
    await updateDoc(doc(db, 'users', userId, 'pages', pageId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, pagePath);
  }
}

export async function reorderCloudPages(
  userId: string,
  moves: Array<{ pageId: string; parentId: string; order: number }>
): Promise<void> {
  if (moves.length === 0) return;
  const path = `users/${userId}/pages`;
  try {
    const batch = writeBatch(db);
    for (const m of moves) {
      const ref = doc(db, 'users', userId, 'pages', m.pageId);
      batch.update(ref, {
        parentId: m.parentId && BLUEPRINT_LIMITS.ID_PATTERN.test(m.parentId) ? m.parentId : '',
        order: Math.max(0, Math.min(1000000, Math.floor(m.order))),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudPageTree(userId: string, pageIdsToDelete: string[]): Promise<void> {
  if (pageIdsToDelete.length === 0) return;
  const path = `users/${userId}/pages`;
  try {
    // Delete revisions for each page, then delete pages
    const batch = writeBatch(db);
    for (const pid of pageIdsToDelete) {
      const revQuery = query(
        collection(db, 'users', userId, 'pages', pid, 'revisions'),
        where('ownerId', '==', userId)
      );
      const revSnaps = await getDocs(revQuery);
      for (const revDoc of revSnaps.docs) {
        batch.delete(revDoc.ref);
      }
      batch.delete(doc(db, 'users', userId, 'pages', pid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudRevision(
  userId: string,
  pageId: string,
  title: string,
  contentHtml: string,
  summary: string
): Promise<void> {
  const revId = generateSafeId('rev');
  const revPath = `users/${userId}/pages/${pageId}/revisions/${revId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'pages', pageId, 'revisions', revId), {
      id: revId,
      pageId,
      ownerId: userId,
      title: clampString(title.trim() || 'Untitled Page', BLUEPRINT_LIMITS.MAX_TITLE_LEN),
      contentHtml: sanitizeWikiHtml(contentHtml),
      summary: clampString(summary.trim() || 'Saved snapshot', BLUEPRINT_LIMITS.MAX_REVISION_SUMMARY_LEN),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, revPath);
  }
}

export function subscribeCloudRevisions(
  userId: string,
  pageId: string,
  onUpdate: (revisions: PageRevision[]) => void,
  onError: (err: Error) => void
): () => void {
  const revPath = `users/${userId}/pages/${pageId}/revisions`;
  const q = query(
    collection(db, 'users', userId, 'pages', pageId, 'revisions'),
    where('ownerId', '==', userId),
    orderBy('createdAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const revisions: PageRevision[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          pageId: String(d.pageId || pageId),
          ownerId: String(d.ownerId || userId),
          title: String(d.title || 'Untitled'),
          contentHtml: String(d.contentHtml || ''),
          summary: String(d.summary || 'Snapshot'),
          createdAt: toMillis(d.createdAt),
        };
      });
      onUpdate(revisions);
    },
    (error) => {
      // Fallback if composite index isn't built yet: retry without orderBy and sort client-side
      if (error instanceof Error && error.message.toLowerCase().includes('index')) {
        const fallbackQ = query(
          collection(db, 'users', userId, 'pages', pageId, 'revisions'),
          where('ownerId', '==', userId)
        );
        onSnapshot(
          fallbackQ,
          (snap) => {
            const revs: PageRevision[] = snap.docs
              .map((docSnap) => {
                const d = docSnap.data();
                return {
                  id: String(d.id || docSnap.id),
                  pageId: String(d.pageId || pageId),
                  ownerId: String(d.ownerId || userId),
                  title: String(d.title || 'Untitled'),
                  contentHtml: String(d.contentHtml || ''),
                  summary: String(d.summary || 'Snapshot'),
                  createdAt: toMillis(d.createdAt),
                };
              })
              .sort((a, b) => b.createdAt - a.createdAt);
            onUpdate(revs);
          },
          (fallbackErr) => {
            try {
              handleFirestoreError(fallbackErr, OperationType.LIST, revPath);
            } catch (wrapped) {
              onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
            }
          }
        );
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, revPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateCloudWorkspaceName(userId: string, workspaceName: string): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      workspaceName: clampString(workspaceName.trim() || 'My Codex', BLUEPRINT_LIMITS.MAX_WORKSPACE_NAME_LEN),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSingleCloudRevision(
  userId: string,
  pageId: string,
  revisionId: string
): Promise<void> {
  const path = `users/${userId}/pages/${pageId}/revisions/${revisionId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'pages', pageId, 'revisions', revisionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
