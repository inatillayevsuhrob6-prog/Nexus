import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { handleFirestoreError, OperationType } from '../firestoreErrors';
import type { AppLang } from '../i18n';

export interface CloudChannel {
  chatId: number;
  title: string;
  username: string | null;
  canPostMessages: boolean;
  connected: boolean;
  connectedAt?: string;
}

export interface CloudDraft {
  id: number;
  channelTitle: string;
  preset: string;
  topic?: string;
  content: string;
  status: 'pending_approval' | 'published' | 'scheduled' | 'cancelled';
  approvedBy?: string;
  scheduledFor?: string;
  telegramLink?: string | null;
}

export interface CloudAuditEntry {
  id: number;
  time: string;
  actor: string;
  action: string;
  status: 'success' | 'denied';
}

function clamp(str: string, maxLen: number): string {
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function channelDocId(chatId: number): string {
  return chatId < 0 ? `ch_n${Math.abs(Math.trunc(chatId))}` : `ch_${Math.trunc(chatId)}`;
}

function draftDocId(postId: number): string {
  return `draft_${Math.abs(Math.trunc(postId))}`;
}

export function useCloudSync(telegramOwnerId: number) {
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudReady, setCloudReady] = useState<boolean>(false);
  const [cloudBusy, setCloudBusy] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudErrorCode, setCloudErrorCode] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const ensureWorkspaceRoot = useCallback(
    async (user: User) => {
      if (!user.emailVerified) return false;
      const rootPath = `users/${user.uid}`;
      const rootRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(rootRef);
        const displayName = clamp(
          (user.displayName || user.email || 'Admin').trim(),
          120
        );
        if (!snap.exists()) {
          await setDoc(rootRef, {
            ownerId: user.uid,
            displayName,
            telegramOwnerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(rootRef, {
            displayName,
            telegramOwnerId,
            updatedAt: serverTimestamp(),
          });
        }
        return true;
      } catch (err) {
        const info = handleFirestoreError(err, OperationType.WRITE, rootPath);
        setCloudError(info.error);
        return false;
      }
    },
    [telegramOwnerId]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setCloudUser(user);
      setCloudError(null);
      if (user && user.emailVerified) {
        await ensureWorkspaceRoot(user);
      }
      setCloudReady(true);
    });
    return () => unsub();
  }, [ensureWorkspaceRoot]);

  const connectCloudDb = useCallback(async () => {
    setCloudBusy(true);
    setCloudError(null);
    setCloudErrorCode(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified) {
        setCloudError('Google akkauntingiz email manzili tasdiqlanmagan.');
        await signOut(auth);
        return null;
      }
      await ensureWorkspaceRoot(cred.user);
      setCloudUser(cred.user);
      setLastSyncedAt(new Date().toTimeString().slice(0, 5));
      return cred.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        return null;
      }
      if (msg.includes('unauthorized-domain')) {
        setCloudErrorCode('unauthorized-domain');
        setCloudError(
          'Ushbu domen Firebase ruxsat berilgan domenlar ro‘yxatiga qo‘shilmagan (100% bepul sozlanadi).'
        );
      } else if (msg.includes('popup-blocked')) {
        setCloudErrorCode('popup-blocked');
        setCloudError(
          'Brauzer Google kirish oynasini blokladi. Pop-up ruxsatini yoqing va qayta urinib ko‘ring.'
        );
      } else {
        setCloudErrorCode('other');
        setCloudError(msg);
      }
      return null;
    } finally {
      setCloudBusy(false);
    }
  }, [ensureWorkspaceRoot]);

  const disconnectCloudDb = useCallback(async () => {
    setCloudBusy(true);
    setCloudError(null);
    setCloudErrorCode(null);
    try {
      await signOut(auth);
      setCloudUser(null);
      setLastSyncedAt(null);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const loadChannelsFromCloud = useCallback(async (): Promise<CloudChannel[]> => {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return [];
    const path = `users/${user.uid}/channels`;
    try {
      const q = query(
        collection(db, 'users', user.uid, 'channels'),
        where('ownerId', '==', user.uid),
        limit(50)
      );
      const snap = await getDocs(q);
      const list: CloudChannel[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.chatId === 'number' && typeof d.title === 'string') {
          list.push({
            chatId: d.chatId,
            title: d.title,
            username: typeof d.username === 'string' && d.username ? d.username : null,
            canPostMessages: Boolean(d.canPostMessages),
            connected: d.connected !== false,
            ...(typeof d.connectedAt === 'string' && d.connectedAt
              ? { connectedAt: d.connectedAt }
              : {}),
          });
        }
      });
      setLastSyncedAt(new Date().toTimeString().slice(0, 5));
      return list;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
      return [];
    }
  }, []);

  const saveChannelToCloud = useCallback(
    async (ch: CloudChannel): Promise<void> => {
      const user = auth.currentUser;
      if (!user || !user.emailVerified) return;
      const id = channelDocId(ch.chatId);
      const path = `users/${user.uid}/channels/${id}`;
      const ref = doc(db, 'users', user.uid, 'channels', id);
      try {
        const existingSnap = await getDoc(ref);
        const safeTitle = clamp((ch.title || `Channel ${ch.chatId}`).trim(), 256);
        const safeUsername = ch.username ? clamp(ch.username.replace(/^@/, '').trim(), 128) : '';
        const safeConnectedAt = ch.connectedAt ? clamp(ch.connectedAt.trim(), 64) : '';

        if (!existingSnap.exists()) {
          await setDoc(ref, {
            ownerId: user.uid,
            chatId: ch.chatId,
            title: safeTitle,
            ...(safeUsername ? { username: safeUsername } : {}),
            canPostMessages: Boolean(ch.canPostMessages),
            connected: ch.connected !== false,
            ...(safeConnectedAt ? { connectedAt: safeConnectedAt } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            title: safeTitle,
            ...(safeUsername ? { username: safeUsername } : {}),
            canPostMessages: Boolean(ch.canPostMessages),
            connected: ch.connected !== false,
            ...(safeConnectedAt ? { connectedAt: safeConnectedAt } : {}),
            updatedAt: serverTimestamp(),
          });
        }
        setLastSyncedAt(new Date().toTimeString().slice(0, 5));
      } catch (err) {
        const info = handleFirestoreError(err, OperationType.WRITE, path);
        setCloudError(info.error);
      }
    },
    []
  );

  const removeChannelFromCloud = useCallback(async (chatId: number): Promise<void> => {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const id = channelDocId(chatId);
    const path = `users/${user.uid}/channels/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'channels', id));
      setLastSyncedAt(new Date().toTimeString().slice(0, 5));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }, []);

  const loadDraftsFromCloud = useCallback(async (): Promise<CloudDraft[]> => {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return [];
    const path = `users/${user.uid}/drafts`;
    try {
      const q = query(
        collection(db, 'users', user.uid, 'drafts'),
        where('ownerId', '==', user.uid),
        limit(30)
      );
      const snap = await getDocs(q);
      const items: CloudDraft[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.postId === 'number' && typeof d.content === 'string') {
          items.push({
            id: d.postId,
            channelTitle: typeof d.channelTitle === 'string' ? d.channelTitle : 'Kanal',
            preset: typeof d.preset === 'string' ? d.preset : 'professional',
            ...(typeof d.topic === 'string' && d.topic ? { topic: d.topic } : {}),
            content: d.content,
            status:
              d.status === 'published' ||
              d.status === 'scheduled' ||
              d.status === 'cancelled'
                ? d.status
                : 'pending_approval',
            ...(typeof d.approvedBy === 'string' && d.approvedBy
              ? { approvedBy: d.approvedBy }
              : {}),
            ...(typeof d.scheduledFor === 'string' && d.scheduledFor
              ? { scheduledFor: d.scheduledFor }
              : {}),
            telegramLink:
              typeof d.telegramLink === 'string' && d.telegramLink
                ? d.telegramLink
                : null,
          });
        }
      });
      return items.sort((a, b) => b.id - a.id);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
      return [];
    }
  }, []);

  const saveDraftToCloud = useCallback(
    async (draft: CloudDraft, updateMode: 'edit' | 'status' = 'status'): Promise<void> => {
      const user = auth.currentUser;
      if (!user || !user.emailVerified) return;
      const id = draftDocId(draft.id);
      const path = `users/${user.uid}/drafts/${id}`;
      const ref = doc(db, 'users', user.uid, 'drafts', id);
      try {
        const existingSnap = await getDoc(ref);
        const safeTitle = clamp((draft.channelTitle || 'Kanal').trim(), 256);
        const safePreset = clamp((draft.preset || 'professional').trim(), 64);
        const safeContent = clamp((draft.content || ' ').trim() || ' ', 5000);
        const safeTopic = draft.topic ? clamp(draft.topic.trim(), 500) : '';
        const safeApprovedBy = draft.approvedBy ? clamp(draft.approvedBy.trim(), 200) : '';
        const safeScheduledFor = draft.scheduledFor ? clamp(draft.scheduledFor.trim(), 64) : '';
        const safeLink = draft.telegramLink ? clamp(draft.telegramLink.trim(), 300) : '';

        if (!existingSnap.exists()) {
          await setDoc(ref, {
            ownerId: user.uid,
            postId: draft.id,
            channelTitle: safeTitle,
            preset: safePreset,
            ...(safeTopic ? { topic: safeTopic } : {}),
            content: safeContent,
            status: draft.status,
            ...(safeApprovedBy ? { approvedBy: safeApprovedBy } : {}),
            ...(safeScheduledFor ? { scheduledFor: safeScheduledFor } : {}),
            ...(safeLink ? { telegramLink: safeLink } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const prevStatus = existingSnap.data().status;
          // Respect terminal state lock for non-admin updates
          if (prevStatus === 'published' || prevStatus === 'cancelled') return;
          if (updateMode === 'edit') {
            await updateDoc(ref, {
              content: safeContent,
              ...(safeTopic ? { topic: safeTopic } : {}),
              channelTitle: safeTitle,
              preset: safePreset,
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(ref, {
              status: draft.status,
              ...(safeApprovedBy ? { approvedBy: safeApprovedBy } : {}),
              ...(safeScheduledFor ? { scheduledFor: safeScheduledFor } : {}),
              ...(safeLink ? { telegramLink: safeLink } : {}),
              channelTitle: safeTitle,
              updatedAt: serverTimestamp(),
            });
          }
        }
        setLastSyncedAt(new Date().toTimeString().slice(0, 5));
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    []
  );

  const deleteDraftFromCloud = useCallback(async (postId: number): Promise<void> => {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const id = draftDocId(postId);
    const path = `users/${user.uid}/drafts/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'drafts', id));
      setLastSyncedAt(new Date().toTimeString().slice(0, 5));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }, []);

  const addAuditToCloud = useCallback(async (entry: CloudAuditEntry): Promise<void> => {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const id = `log_${Math.abs(Math.trunc(entry.id))}`;
    const path = `users/${user.uid}/auditLogs/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'auditLogs', id), {
        ownerId: user.uid,
        entryId: entry.id,
        time: clamp(entry.time || '00:00', 32),
        actor: clamp(entry.actor || 'ADMIN', 200),
        action: clamp(entry.action || '-', 500),
        status: entry.status,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }, []);

  const saveSettingsToCloud = useCallback(
    async (settings: { botLanguage: AppLang; selectedChannelId: string }): Promise<void> => {
      const user = auth.currentUser;
      if (!user || !user.emailVerified) return;
      const path = `users/${user.uid}/settings/studio`;
      const ref = doc(db, 'users', user.uid, 'settings', 'studio');
      try {
        const snap = await getDoc(ref);
        const safeChannelId = clamp(settings.selectedChannelId || '', 64);
        if (!snap.exists()) {
          await setDoc(ref, {
            ownerId: user.uid,
            botLanguage: settings.botLanguage,
            selectedChannelId: safeChannelId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            botLanguage: settings.botLanguage,
            selectedChannelId: safeChannelId,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    []
  );

  const loadSettingsFromCloud = useCallback(async (): Promise<{
    botLanguage?: AppLang;
    selectedChannelId?: string;
  } | null> => {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return null;
    const path = `users/${user.uid}/settings/studio`;
    try {
      const snap = await getDoc(doc(db, 'users', user.uid, 'settings', 'studio'));
      if (!snap.exists()) return null;
      const d = snap.data();
      return {
        botLanguage:
          d.botLanguage === 'uz' || d.botLanguage === 'ru' || d.botLanguage === 'en'
            ? d.botLanguage
            : undefined,
        selectedChannelId:
          typeof d.selectedChannelId === 'string' ? d.selectedChannelId : undefined,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
      return null;
    }
  }, []);

  return {
    cloudUser,
    cloudReady,
    cloudBusy,
    cloudError,
    cloudErrorCode,
    lastSyncedAt,
    connectCloudDb,
    disconnectCloudDb,
    loadChannelsFromCloud,
    saveChannelToCloud,
    removeChannelFromCloud,
    loadDraftsFromCloud,
    saveDraftToCloud,
    deleteDraftFromCloud,
    addAuditToCloud,
    saveSettingsToCloud,
    loadSettingsFromCloud,
  };
}
