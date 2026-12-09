import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Explicit Firestore database ID required by provisioned Enterprise instance
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

export async function syncUserProfileToFirestore(profile: {
  uid: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
  email: string;
  phoneNumber?: string;
}): Promise<void> {
  const current = auth.currentUser;
  if (!current || current.uid !== profile.uid || !current.emailVerified) {
    return;
  }

  const sanitizedUid = profile.uid.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const sanitizedDisplayName = (profile.displayName || 'Usuario NAKEIC').trim().slice(0, 80);
  const rawUsername = (profile.username || 'usuario_nakeic').replace(/[^a-zA-Z0-9_.]/g, '_');
  const sanitizedUsername = (rawUsername || 'usuario_nakeic').slice(0, 40);
  const sanitizedBio = (profile.bio || '').slice(0, 240);
  const sanitizedAvatar = (profile.avatarUrl || '').slice(0, 512);
  const sanitizedEmail = (profile.email || current.email || '').trim().slice(0, 160);
  const sanitizedPhone = (profile.phoneNumber || '').trim().slice(0, 32);

  const publicPath = `publicUsers/${sanitizedUid}`;
  const publicRef = doc(db, 'publicUsers', sanitizedUid);
  try {
    const publicData: Record<string, any> = {
      uid: sanitizedUid,
      displayName: sanitizedDisplayName,
      username: sanitizedUsername,
      isOnline: true,
      updatedAt: serverTimestamp()
    };
    if (sanitizedBio) publicData.bio = sanitizedBio;
    if (sanitizedAvatar) publicData.avatarUrl = sanitizedAvatar;
    await setDoc(publicRef, publicData);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  const privatePath = `users/${sanitizedUid}/private/account`;
  const privateRef = doc(db, 'users', sanitizedUid, 'private', 'account');
  try {
    const existing = await getDoc(privateRef);
    if (existing.exists()) {
      const updates: Record<string, any> = {
        email: sanitizedEmail,
        updatedAt: serverTimestamp()
      };
      if (sanitizedPhone) updates.phoneNumber = sanitizedPhone;
      await updateDoc(privateRef, updates);
    } else {
      const createData: Record<string, any> = {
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
