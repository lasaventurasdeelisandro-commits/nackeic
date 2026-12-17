import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, User } from 'firebase/auth';
import { auth, driveGoogleProvider } from '../firebase';

export interface DriveUploadedFile {
  id: string;
  name: string;
  webViewLink?: string;
  webContentLink?: string;
  size?: string;
  modifiedTime?: string;
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedDriveUser: User | null = auth.currentUser;

export const initDriveAuth = (
  onAuthReady?: (user: User, token: string) => void,
  onAuthCleared?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    cachedDriveUser = user;
    if (user && cachedAccessToken) {
      onAuthReady?.(user, cachedAccessToken);
    } else if (!user) {
      cachedAccessToken = null;
      if (!isSigningIn) {
        onAuthCleared?.();
      }
    } else if (!isSigningIn) {
      onAuthCleared?.();
    }
  });
};

export const getCachedDriveAccessToken = (): string | null => cachedAccessToken;
export const getCachedDriveUser = (): User | null => cachedDriveUser || auth.currentUser;

export const clearDriveAccessToken = () => {
  cachedAccessToken = null;
};

export const connectGoogleDrive = async (): Promise<{ user: User; accessToken: string }> => {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, driveGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('No se recibió el token de acceso para Google Drive. Intenta de nuevo.');
    }
    cachedAccessToken = credential.accessToken;
    cachedDriveUser = result.user;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

const handleUnauthorizedError = (status: number) => {
  if (status === 401) {
    cachedAccessToken = null;
    throw new Error('Tu sesión de Google Drive expiró. Vuelve a conectar tu cuenta.');
  }
};

export const listUploadedNakeicApks = async (accessToken: string): Promise<DriveUploadedFile[]> => {
  const query = encodeURIComponent("name contains 'NAKEIC' and trashed = false");
  const fields = encodeURIComponent('files(id,name,webViewLink,webContentLink,size,modifiedTime)');
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime%20desc&pageSize=10&fields=${fields}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }
  );
  handleUnauthorizedError(res.status);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || 'No se pudieron consultar tus archivos en Google Drive.');
  }
  return Array.isArray(data.files) ? data.files : [];
};

export const uploadApkToGoogleDrive = async (
  accessToken: string,
  options?: {
    apkUrl?: string;
    fileName?: string;
    onProgressStage?: (stage: 'fetching' | 'uploading') => void;
  }
): Promise<DriveUploadedFile> => {
  const apkUrl = options?.apkUrl || '/download/NAKEIC.apk';
  const fileName = options?.fileName || 'NAKEIC-v2.5.0.apk';

  options?.onProgressStage?.('fetching');
  const apkResponse = await fetch(apkUrl, { cache: 'no-store' });
  if (!apkResponse.ok) {
    throw new Error('No se pudo obtener el archivo NAKEIC.apk del servidor.');
  }
  const apkBlob = await apkResponse.blob();
  if (!apkBlob || apkBlob.size < 1024) {
    throw new Error('El archivo APK obtenido no es válido o está vacío.');
  }

  options?.onProgressStage?.('uploading');
  const boundary = `nakeic_drive_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/vnd.android.package-archive',
    description: 'Instalador oficial de NAKEIC para Android'
  });

  const multipartBody = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
      `--${boundary}\r\nContent-Type: application/vnd.android.package-archive\r\n\r\n`,
      apkBlob,
      `\r\n--${boundary}--`
    ],
    { type: `multipart/related; boundary=${boundary}` }
  );

  const fields = encodeURIComponent('id,name,webViewLink,webContentLink,size,modifiedTime');
  const uploadRes = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${fields}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`
      },
      body: multipartBody
    }
  );

  handleUnauthorizedError(uploadRes.status);
  const uploaded = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploaded.id) {
    throw new Error(uploaded?.error?.message || 'Error al subir NAKEIC.apk a Google Drive.');
  }
  return uploaded as DriveUploadedFile;
};

export const deleteDriveApkFile = async (accessToken: string, fileId: string): Promise<void> => {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });
  handleUnauthorizedError(res.status);
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error?.message || 'No se pudo eliminar el archivo de Google Drive.');
  }
};
