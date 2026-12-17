import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  onSnapshot,
  Timestamp,
  Unsubscribe
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { MessageType } from './types';

const app = initializeApp(firebaseConfig);

// Explicit Firestore database ID required by provisioned Enterprise instance
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-nakeicmensajeran-30cef25d-d9b3-437a-865a-b1e208ac29df';
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file'
] as const;

export const driveGoogleProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach(scope => driveGoogleProvider.addScope(scope));
driveGoogleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

const sanitizeDocId = (raw: string): string =>
  String(raw || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);

const randomIdToken = (prefix: string): string =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`.replace(/[^a-zA-Z0-9_\-]/g, '');

const timestampToMs = (val: unknown): number => {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
};

const ALLOWED_PUBLIC_USER_KEYS = new Set([
  'uid',
  'displayName',
  'username',
  'bio',
  'avatarUrl',
  'isOnline',
  'e2eePublicKey',
  'e2eeFingerprint',
  'updatedAt'
]);

let inFlightProfileSync: Promise<void> = Promise.resolve();

export function syncUserProfileToFirestore(profile: {
  uid: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
  email: string;
  phoneNumber?: string;
  e2eePublicKey?: string;
  e2eeFingerprint?: string;
}): Promise<void> {
  const nextSync = inFlightProfileSync.then(
    () => runSyncUserProfileToFirestore(profile),
    () => runSyncUserProfileToFirestore(profile)
  );
  inFlightProfileSync = nextSync.catch(() => {});
  return nextSync;
}

async function runSyncUserProfileToFirestore(profile: {
  uid: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
  email: string;
  phoneNumber?: string;
  e2eePublicKey?: string;
  e2eeFingerprint?: string;
}): Promise<void> {
  const current = auth.currentUser;
  if (!current || current.uid !== profile.uid || !current.emailVerified) {
    return;
  }

  const sanitizedUid = sanitizeDocId(profile.uid);
  const sanitizedDisplayName = (profile.displayName || 'Usuario NAKEIC').trim().slice(0, 80) || 'Usuario NAKEIC';
  const rawUsername = (profile.username || 'usuario_nakeic').replace(/[^a-zA-Z0-9_.]/g, '_');
  const sanitizedUsername = (rawUsername || 'usuario_nakeic').slice(0, 40);
  const sanitizedBio = (profile.bio || '').slice(0, 240);
  const sanitizedAvatar = (profile.avatarUrl || '').slice(0, 512);
  const sanitizedEmail = (profile.email || current.email || '').trim().slice(0, 160);
  const sanitizedPhone = (profile.phoneNumber || '').trim().slice(0, 32);
  const sanitizedE2eePub = profile.e2eePublicKey ? String(profile.e2eePublicKey).slice(0, 512) : '';
  const sanitizedE2eeFp = profile.e2eeFingerprint
    ? String(profile.e2eeFingerprint).toLowerCase().replace(/[^a-f0-9]/g, '').slice(0, 128)
    : '';

  const publicPath = `publicUsers/${sanitizedUid}`;
  const publicRef = doc(db, 'publicUsers', sanitizedUid);
  try {
    const publicCreateData: Record<string, unknown> = {
      uid: sanitizedUid,
      displayName: sanitizedDisplayName,
      username: sanitizedUsername,
      isOnline: true,
      updatedAt: serverTimestamp()
    };
    if (sanitizedBio) publicCreateData.bio = sanitizedBio;
    if (sanitizedAvatar) publicCreateData.avatarUrl = sanitizedAvatar;
    if (sanitizedE2eePub) publicCreateData.e2eePublicKey = sanitizedE2eePub;
    if (sanitizedE2eeFp) publicCreateData.e2eeFingerprint = sanitizedE2eeFp;

    const existingPublicSnap = await getDoc(publicRef);
    if (!existingPublicSnap.exists()) {
      await setDoc(publicRef, publicCreateData);
    } else {
      const existingData = existingPublicSnap.data() as Record<string, unknown>;
      const hasLegacyOrCorruptShape =
        existingData.uid !== sanitizedUid ||
        Object.keys(existingData).some(k => !ALLOWED_PUBLIC_USER_KEYS.has(k));

      if (hasLegacyOrCorruptShape) {
        await deleteDoc(publicRef);
        await setDoc(publicRef, publicCreateData);
      } else {
        const publicUpdates: Record<string, unknown> = {
          displayName: sanitizedDisplayName,
          username: sanitizedUsername,
          isOnline: true,
          updatedAt: serverTimestamp()
        };
        if (sanitizedBio || 'bio' in existingData) publicUpdates.bio = sanitizedBio;
        if (sanitizedAvatar || 'avatarUrl' in existingData) publicUpdates.avatarUrl = sanitizedAvatar;
        if (sanitizedE2eePub) publicUpdates.e2eePublicKey = sanitizedE2eePub;
        if (sanitizedE2eeFp) publicUpdates.e2eeFingerprint = sanitizedE2eeFp;
        await updateDoc(publicRef, publicUpdates);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  const privatePath = `users/${sanitizedUid}/private/account`;
  const privateRef = doc(db, 'users', sanitizedUid, 'private', 'account');
  try {
    const existing = await getDoc(privateRef);
    if (existing.exists()) {
      const updates: Record<string, unknown> = {
        email: sanitizedEmail,
        updatedAt: serverTimestamp()
      };
      if (sanitizedPhone) updates.phoneNumber = sanitizedPhone;
      await updateDoc(privateRef, updates);
    } else {
      const createData: Record<string, unknown> = {
        uid: sanitizedUid,
        email: sanitizedEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (sanitizedPhone) createData.phoneNumber = sanitizedPhone;
      await setDoc(privateRef, createData);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function setUserOnlinePresenceInFirestore(uid: string, isOnline: boolean): Promise<void> {
  const current = auth.currentUser;
  if (!current || current.uid !== uid || !current.emailVerified) return;
  const sanitizedUid = sanitizeDocId(uid);
  if (!sanitizedUid) return;
  try {
    await updateDoc(doc(db, 'publicUsers', sanitizedUid), {
      isOnline,
      updatedAt: serverTimestamp()
    });
  } catch {
    // Ignore if profile has not yet been created
  }
}

export interface PublicUserDirectoryEntry {
  uid: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
  isOnline: boolean;
  e2eePublicKey?: string;
  e2eeFingerprint?: string;
}

const mapPublicUserDoc = (data: Record<string, unknown>): PublicUserDirectoryEntry | null => {
  if (typeof data?.uid !== 'string' || typeof data?.displayName !== 'string') return null;
  return {
    uid: String(data.uid),
    displayName: String(data.displayName),
    username: String(data.username || ''),
    bio: typeof data.bio === 'string' ? data.bio : '',
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
    isOnline: Boolean(data.isOnline),
    e2eePublicKey: typeof data.e2eePublicKey === 'string' ? data.e2eePublicKey : undefined,
    e2eeFingerprint: typeof data.e2eeFingerprint === 'string' ? data.e2eeFingerprint : undefined
  };
};

export async function fetchPublicUsersDirectory(): Promise<PublicUserDirectoryEntry[]> {
  if (!auth.currentUser?.uid) {
    return [];
  }

  const path = 'publicUsers';
  try {
    const q = query(collection(db, 'publicUsers'), where('isOnline', 'in', [true, false]), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map(d => mapPublicUserDoc(d.data() as Record<string, unknown>))
      .filter((entry): entry is PublicUserDirectoryEntry => entry !== null);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribePublicUsersDirectory(
  onUsers: (users: PublicUserDirectoryEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  if (!auth.currentUser?.uid) {
    return () => {};
  }
  const path = 'publicUsers';
  const q = query(collection(db, 'publicUsers'), where('isOnline', 'in', [true, false]), limit(50));
  return onSnapshot(
    q,
    snapshot => {
      const list = snapshot.docs
        .map(d => mapPublicUserDoc(d.data() as Record<string, unknown>))
        .filter((entry): entry is PublicUserDirectoryEntry => entry !== null);
      onUsers(list);
    },
    error => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // already logged
      }
    }
  );
}

// --- Cross-Device Real-Time Direct Chats & Messages ---

export function getDeterministicDirectChatId(uid1: string, uid2: string): string {
  const a = sanitizeDocId(uid1);
  const b = sanitizeDocId(uid2);
  const [first, second] = [a, b].sort();
  return `dm_${first}_${second}`.slice(0, 128);
}

export interface FirestoreDirectChatEntry {
  chatId: string;
  uidA: string;
  uidB: string;
  nameA: string;
  nameB: string;
  avatarA: string;
  avatarB: string;
  lastMessageText: string;
  lastMessageSenderUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FirestoreDirectMessageEntry {
  id: string;
  chatId: string;
  senderUid: string;
  senderName: string;
  type: MessageType;
  text: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: string;
  durationSeconds?: number;
  replyToId?: string;
  replyToText?: string;
  isDeleted?: boolean;
  isEdited?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export async function ensureFirestoreDirectChat(
  me: { uid: string; displayName: string; avatarUrl?: string },
  peer: { uid: string; displayName: string; avatarUrl?: string }
): Promise<FirestoreDirectChatEntry> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) {
    throw new Error('Debes iniciar sesión con Google para abrir chats en la nube entre dispositivos.');
  }
  const myUid = sanitizeDocId(me.uid || current.uid);
  const peerUid = sanitizeDocId(peer.uid);
  if (!myUid || !peerUid || myUid === peerUid) {
    throw new Error('Identificador de participante inválido para chat directo.');
  }

  const chatId = getDeterministicDirectChatId(myUid, peerUid);
  const meIsA = myUid < peerUid;
  const uidA = meIsA ? myUid : peerUid;
  const uidB = meIsA ? peerUid : myUid;
  const nameA = ((meIsA ? me.displayName : peer.displayName) || 'Usuario NAKEIC').trim().slice(0, 80) || 'Usuario NAKEIC';
  const nameB = ((meIsA ? peer.displayName : me.displayName) || 'Usuario NAKEIC').trim().slice(0, 80) || 'Usuario NAKEIC';
  const avatarA = (meIsA ? me.avatarUrl : peer.avatarUrl)?.slice(0, 512) || '';
  const avatarB = (meIsA ? peer.avatarUrl : me.avatarUrl)?.slice(0, 512) || '';

  const chatRef = doc(db, 'directChats', chatId);
  const path = `directChats/${chatId}`;

  try {
    const snap = await getDoc(chatRef);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        chatId,
        uidA,
        uidB,
        nameA,
        nameB,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (avatarA) payload.avatarA = avatarA;
      if (avatarB) payload.avatarB = avatarB;
      await setDoc(chatRef, payload);
      return {
        chatId,
        uidA,
        uidB,
        nameA,
        nameB,
        avatarA,
        avatarB,
        lastMessageText: '',
        lastMessageSenderUid: '',
        createdAtMs: Date.now(),
        updatedAtMs: Date.now()
      };
    }

    const existingData = snap.data() as Record<string, unknown>;
    return {
      chatId,
      uidA: String(existingData.uidA || uidA),
      uidB: String(existingData.uidB || uidB),
      nameA: String(existingData.nameA || nameA),
      nameB: String(existingData.nameB || nameB),
      avatarA: typeof existingData.avatarA === 'string' ? existingData.avatarA : avatarA,
      avatarB: typeof existingData.avatarB === 'string' ? existingData.avatarB : avatarB,
      lastMessageText: typeof existingData.lastMessageText === 'string' ? existingData.lastMessageText : '',
      lastMessageSenderUid: typeof existingData.lastMessageSenderUid === 'string' ? existingData.lastMessageSenderUid : '',
      createdAtMs: timestampToMs(existingData.createdAt),
      updatedAtMs: timestampToMs(existingData.updatedAt)
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeFirestoreDirectChats(
  myUid: string,
  onChats: (chats: FirestoreDirectChatEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const sanitizedUid = sanitizeDocId(myUid);
  if (!auth.currentUser?.uid || !sanitizedUid) {
    return () => {};
  }
  const path = 'directChats';
  const chatsMapA = new Map<string, FirestoreDirectChatEntry>();
  const chatsMapB = new Map<string, FirestoreDirectChatEntry>();

  const parseChatDoc = (id: string, data: Record<string, unknown>): FirestoreDirectChatEntry => ({
    chatId: String(data.chatId || id),
    uidA: String(data.uidA || ''),
    uidB: String(data.uidB || ''),
    nameA: String(data.nameA || 'Usuario NAKEIC'),
    nameB: String(data.nameB || 'Usuario NAKEIC'),
    avatarA: typeof data.avatarA === 'string' ? data.avatarA : '',
    avatarB: typeof data.avatarB === 'string' ? data.avatarB : '',
    lastMessageText: typeof data.lastMessageText === 'string' ? data.lastMessageText : '',
    lastMessageSenderUid: typeof data.lastMessageSenderUid === 'string' ? data.lastMessageSenderUid : '',
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt)
  });

  const emitMerged = () => {
    const merged = new Map<string, FirestoreDirectChatEntry>();
    chatsMapA.forEach((v, k) => merged.set(k, v));
    chatsMapB.forEach((v, k) => merged.set(k, v));
    onChats(Array.from(merged.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs));
  };

  const handleListenerError = (error: unknown) => {
    if (onError) onError(error);
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // logged
    }
  };

  const qA = query(collection(db, 'directChats'), where('uidA', '==', sanitizedUid), limit(50));
  const qB = query(collection(db, 'directChats'), where('uidB', '==', sanitizedUid), limit(50));

  const unsubA = onSnapshot(
    qA,
    snapshot => {
      chatsMapA.clear();
      snapshot.docs.forEach(d => {
        const entry = parseChatDoc(d.id, d.data() as Record<string, unknown>);
        chatsMapA.set(entry.chatId, entry);
      });
      emitMerged();
    },
    handleListenerError
  );

  const unsubB = onSnapshot(
    qB,
    snapshot => {
      chatsMapB.clear();
      snapshot.docs.forEach(d => {
        const entry = parseChatDoc(d.id, d.data() as Record<string, unknown>);
        chatsMapB.set(entry.chatId, entry);
      });
      emitMerged();
    },
    handleListenerError
  );

  return () => {
    unsubA();
    unsubB();
  };
}

export function subscribeFirestoreDirectMessages(
  chatId: string,
  onMessages: (messages: FirestoreDirectMessageEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const safeChatId = sanitizeDocId(chatId);
  if (!auth.currentUser?.uid || !safeChatId) {
    return () => {};
  }
  const path = `directChats/${safeChatId}/messages`;
  const q = query(collection(db, 'directChats', safeChatId, 'messages'), orderBy('createdAt', 'asc'), limit(100));
  return onSnapshot(
    q,
    snapshot => {
      const list: FirestoreDirectMessageEntry[] = snapshot.docs.map(d => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: String(data.id || d.id),
          chatId: String(data.chatId || safeChatId),
          senderUid: String(data.senderUid || ''),
          senderName: String(data.senderName || 'Usuario NAKEIC'),
          type: (typeof data.type === 'string' ? data.type : 'text') as MessageType,
          text: String(data.text || ''),
          mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : undefined,
          fileName: typeof data.fileName === 'string' ? data.fileName : undefined,
          fileSize: typeof data.fileSize === 'string' ? data.fileSize : undefined,
          durationSeconds: typeof data.durationSeconds === 'number' ? data.durationSeconds : undefined,
          replyToId: typeof data.replyToId === 'string' ? data.replyToId : undefined,
          replyToText: typeof data.replyToText === 'string' ? data.replyToText : undefined,
          isDeleted: Boolean(data.isDeleted),
          isEdited: Boolean(data.isEdited),
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt)
        };
      });
      onMessages(list);
    },
    error => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // logged
      }
    }
  );
}

export async function sendFirestoreDirectMessage(
  chatId: string,
  payload: {
    messageId?: string;
    senderName: string;
    type: MessageType;
    text: string;
    previewText?: string;
    mediaUrl?: string;
    fileName?: string;
    fileSize?: string;
    durationSeconds?: number;
    replyToId?: string;
    replyToText?: string;
  }
): Promise<string> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) {
    throw new Error('Debes iniciar sesión con Google para enviar mensajes en tiempo real entre dispositivos.');
  }

  const safeChatId = sanitizeDocId(chatId);
  const messageId = sanitizeDocId(payload.messageId || randomIdToken('msg'));
  const senderUid = sanitizeDocId(current.uid);
  const senderName = (payload.senderName || current.displayName || 'Usuario NAKEIC').trim().slice(0, 80) || 'Usuario NAKEIC';
  const safeText = String(payload.text || '').slice(0, 8192);

  const msgData: Record<string, unknown> = {
    id: messageId,
    chatId: safeChatId,
    senderUid,
    senderName,
    type: payload.type || 'text',
    text: safeText,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  if (payload.mediaUrl && payload.mediaUrl.length <= 2048 && !payload.mediaUrl.startsWith('data:')) {
    msgData.mediaUrl = payload.mediaUrl;
  }
  if (payload.fileName) msgData.fileName = String(payload.fileName).slice(0, 255);
  if (payload.fileSize) msgData.fileSize = String(payload.fileSize).slice(0, 64);
  if (typeof payload.durationSeconds === 'number' && Number.isFinite(payload.durationSeconds)) {
    msgData.durationSeconds = Math.max(0, Math.min(36000, Math.round(payload.durationSeconds)));
  }
  if (payload.replyToId) msgData.replyToId = sanitizeDocId(payload.replyToId);
  if (payload.replyToText) msgData.replyToText = String(payload.replyToText).slice(0, 500);

  const msgPath = `directChats/${safeChatId}/messages/${messageId}`;
  try {
    await setDoc(doc(db, 'directChats', safeChatId, 'messages', messageId), msgData);
    const previewCandidate = payload.previewText
      ? String(payload.previewText).slice(0, 500)
      : (safeText || (payload.type !== 'text' ? `[${payload.type}]` : 'Mensaje')).slice(0, 500);
    await updateDoc(doc(db, 'directChats', safeChatId), {
      lastMessageText: previewCandidate,
      lastMessageSenderUid: senderUid,
      updatedAt: serverTimestamp()
    });
    return messageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }
}

export async function editFirestoreDirectMessage(chatId: string, messageId: string, newText: string): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) return;
  const safeChatId = sanitizeDocId(chatId);
  const safeMsgId = sanitizeDocId(messageId);
  const path = `directChats/${safeChatId}/messages/${safeMsgId}`;
  try {
    await updateDoc(doc(db, 'directChats', safeChatId, 'messages', safeMsgId), {
      text: String(newText || '').slice(0, 8192),
      isEdited: true,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function softDeleteFirestoreDirectMessage(chatId: string, messageId: string): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) return;
  const safeChatId = sanitizeDocId(chatId);
  const safeMsgId = sanitizeDocId(messageId);
  const path = `directChats/${safeChatId}/messages/${safeMsgId}`;
  try {
    await updateDoc(doc(db, 'directChats', safeChatId, 'messages', safeMsgId), {
      text: 'Este mensaje fue eliminado.',
      isDeleted: true,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Cross-Device Real-Time WebRTC Call Signaling ---

export interface FirestoreCallSignalEntry {
  callId: string;
  callerUid: string;
  calleeUid: string;
  callerName: string;
  callerAvatar: string;
  calleeName: string;
  isVideo: boolean;
  status: 'ringing' | 'answered' | 'rejected' | 'ended';
  offerSdp: RTCSessionDescriptionInit;
  answerSdp?: RTCSessionDescriptionInit;
  callerE2eePubKey?: string;
  calleeE2eePubKey?: string;
  callerFrameE2ee?: boolean;
  calleeFrameE2ee?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export async function createFirestoreCallSignal(params: {
  calleeUid: string;
  callerName: string;
  callerAvatar?: string;
  calleeName?: string;
  isVideo: boolean;
  offerSdp: RTCSessionDescriptionInit;
  callerE2eePubKey?: string;
  callerFrameE2ee?: boolean;
}): Promise<string> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) {
    throw new Error('Debes iniciar sesión con Google para llamar a otro dispositivo.');
  }
  const callerUid = sanitizeDocId(current.uid);
  const calleeUid = sanitizeDocId(params.calleeUid);
  if (!callerUid || !calleeUid || callerUid === calleeUid) {
    throw new Error('Destinatario de llamada inválido.');
  }

  const callId = randomIdToken('call');
  const offerJson = JSON.stringify(params.offerSdp);
  if (offerJson.length > 16384) {
    throw new Error('La señal WebRTC excede el límite permitido.');
  }

  const payload: Record<string, unknown> = {
    callId,
    callerUid,
    calleeUid,
    callerName: (params.callerName || current.displayName || 'Usuario NAKEIC').trim().slice(0, 80) || 'Usuario NAKEIC',
    isVideo: Boolean(params.isVideo),
    status: 'ringing',
    offerSdp: offerJson,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  if (params.callerAvatar) payload.callerAvatar = String(params.callerAvatar).slice(0, 512);
  if (params.calleeName) payload.calleeName = String(params.calleeName).trim().slice(0, 80);
  if (params.callerE2eePubKey) payload.callerE2eePubKey = String(params.callerE2eePubKey).slice(0, 512);
  if (typeof params.callerFrameE2ee === 'boolean') payload.callerFrameE2ee = params.callerFrameE2ee;

  const path = `callSignals/${callId}`;
  try {
    await setDoc(doc(db, 'callSignals', callId), payload);
    return callId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function answerFirestoreCallSignal(
  callId: string,
  answerSdp: RTCSessionDescriptionInit,
  calleeE2eePubKey?: string,
  calleeFrameE2ee?: boolean
): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) return;
  const safeCallId = sanitizeDocId(callId);
  const path = `callSignals/${safeCallId}`;
  try {
    const updatePayload: Record<string, unknown> = {
      status: 'answered',
      answerSdp: JSON.stringify(answerSdp).slice(0, 16384),
      updatedAt: serverTimestamp()
    };
    if (calleeE2eePubKey) updatePayload.calleeE2eePubKey = String(calleeE2eePubKey).slice(0, 512);
    if (typeof calleeFrameE2ee === 'boolean') updatePayload.calleeFrameE2ee = calleeFrameE2ee;
    await updateDoc(doc(db, 'callSignals', safeCallId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFirestoreCallStatus(callId: string, status: 'rejected' | 'ended'): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified || !callId) return;
  const safeCallId = sanitizeDocId(callId);
  const path = `callSignals/${safeCallId}`;
  try {
    await updateDoc(doc(db, 'callSignals', safeCallId), {
      status,
      updatedAt: serverTimestamp()
    });
  } catch {
    // Ignore if call already cleaned up
  }
}

export async function addFirestoreCallCandidate(
  callId: string,
  candidate: RTCIceCandidateInit
): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified || !callId) return;
  const safeCallId = sanitizeDocId(callId);
  const candId = randomIdToken('cand');
  const candidateJson = JSON.stringify(candidate);
  if (candidateJson.length > 4096) return;
  const path = `callSignals/${safeCallId}/candidates/${candId}`;
  try {
    await setDoc(doc(db, 'callSignals', safeCallId, 'candidates', candId), {
      id: candId,
      senderUid: sanitizeDocId(current.uid),
      candidateJson,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

const parseCallSignalDoc = (data: Record<string, unknown>, id: string): FirestoreCallSignalEntry | null => {
  try {
    const offerSdp = JSON.parse(String(data.offerSdp || '{}')) as RTCSessionDescriptionInit;
    const answerSdp = data.answerSdp ? (JSON.parse(String(data.answerSdp)) as RTCSessionDescriptionInit) : undefined;
    return {
      callId: String(data.callId || id),
      callerUid: String(data.callerUid || ''),
      calleeUid: String(data.calleeUid || ''),
      callerName: String(data.callerName || 'Usuario NAKEIC'),
      callerAvatar: typeof data.callerAvatar === 'string' ? data.callerAvatar : '',
      calleeName: typeof data.calleeName === 'string' ? data.calleeName : '',
      isVideo: Boolean(data.isVideo),
      status: (data.status as FirestoreCallSignalEntry['status']) || 'ringing',
      offerSdp,
      answerSdp,
      callerE2eePubKey: typeof data.callerE2eePubKey === 'string' ? data.callerE2eePubKey : undefined,
      calleeE2eePubKey: typeof data.calleeE2eePubKey === 'string' ? data.calleeE2eePubKey : undefined,
      callerFrameE2ee: typeof data.callerFrameE2ee === 'boolean' ? data.callerFrameE2ee : undefined,
      calleeFrameE2ee: typeof data.calleeFrameE2ee === 'boolean' ? data.calleeFrameE2ee : undefined,
      createdAtMs: timestampToMs(data.createdAt),
      updatedAtMs: timestampToMs(data.updatedAt)
    };
  } catch {
    return null;
  }
};

export function subscribeIncomingFirestoreCalls(
  myUid: string,
  onIncomingCall: (call: FirestoreCallSignalEntry) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const sanitizedUid = sanitizeDocId(myUid);
  if (!auth.currentUser?.uid || !sanitizedUid) return () => {};
  const path = 'callSignals';
  const q = query(collection(db, 'callSignals'), where('calleeUid', '==', sanitizedUid), limit(15));
  const seenCallIds = new Set<string>();

  return onSnapshot(
    q,
    snapshot => {
      const now = Date.now();
      snapshot.docChanges().forEach(change => {
        if (change.type !== 'added' && change.type !== 'modified') return;
        const parsed = parseCallSignalDoc(change.doc.data() as Record<string, unknown>, change.doc.id);
        if (!parsed) return;
        if (parsed.status === 'ringing' && !seenCallIds.has(parsed.callId)) {
          // Ignore stale ringing signals older than 90 seconds
          if (now - parsed.createdAtMs <= 90_000) {
            seenCallIds.add(parsed.callId);
            onIncomingCall(parsed);
          }
        }
      });
    },
    error => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // logged
      }
    }
  );
}

export function subscribeFirestoreCallSignal(
  callId: string,
  onUpdate: (call: FirestoreCallSignalEntry) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const safeCallId = sanitizeDocId(callId);
  if (!auth.currentUser?.uid || !safeCallId) return () => {};
  const path = `callSignals/${safeCallId}`;
  return onSnapshot(
    doc(db, 'callSignals', safeCallId),
    snap => {
      if (!snap.exists()) return;
      const parsed = parseCallSignalDoc(snap.data() as Record<string, unknown>, snap.id);
      if (parsed) onUpdate(parsed);
    },
    error => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // logged
      }
    }
  );
}

export function subscribeFirestoreCallCandidates(
  callId: string,
  myUid: string,
  onRemoteCandidate: (candidate: RTCIceCandidateInit) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const safeCallId = sanitizeDocId(callId);
  const safeMyUid = sanitizeDocId(myUid);
  if (!auth.currentUser?.uid || !safeCallId || !safeMyUid) return () => {};
  const path = `callSignals/${safeCallId}/candidates`;
  const processedIds = new Set<string>();
  const q = query(collection(db, 'callSignals', safeCallId, 'candidates'), limit(50));
  return onSnapshot(
    q,
    snapshot => {
      snapshot.docChanges().forEach(change => {
        if (change.type !== 'added') return;
        const id = change.doc.id;
        if (processedIds.has(id)) return;
        processedIds.add(id);
        const data = change.doc.data() as Record<string, unknown>;
        if (data.senderUid === safeMyUid) return;
        try {
          const cand = JSON.parse(String(data.candidateJson || '{}')) as RTCIceCandidateInit;
          if (cand && typeof cand.candidate === 'string') {
            onRemoteCandidate(cand);
          }
        } catch {
          // skip malformed candidate
        }
      });
    },
    error => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // logged
      }
    }
  );
}
