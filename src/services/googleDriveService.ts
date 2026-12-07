import {
  GoogleAuthProvider,
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import {
  DRIVE_SCOPES,
  FirebaseAuthServiceError,
  auth,
  googleProvider,
} from './firebase';

export { DRIVE_SCOPES };

// Token cache kept strictly in memory (never in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  iconLink?: string;
  parents?: string[];
}

export const initDriveAuth = (
  onAuthSuccess?: (user: FirebaseUser, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: FirebaseUser | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleDriveSignIn = async (): Promise<{
  user: FirebaseUser;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Impossible d'obtenir le jeton d'accès Google Drive.");
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    if (err instanceof FirebaseAuthServiceError) {
      throw err;
    }
    throw new FirebaseAuthServiceError(err);
  } finally {
    isSigningIn = false;
  }
};

export const getDriveAccessToken = (): string | null => cachedAccessToken;

export const getCurrentGoogleUser = (): FirebaseUser | null => auth.currentUser;

export const googleDriveSignOut = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Session Google Drive expirée. Veuillez vous reconnecter.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getDriveAccessToken();
  if (!token) {
    throw new DriveAuthExpiredError();
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, { ...init, headers });
  if (response.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthExpiredError();
  }

  if (!response.ok) {
    let message = `Erreur Google Drive (${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // Ignore JSON parsing failure on error body
    }
    throw new Error(message);
  }

  return response;
}

export async function listDriveFiles(options: {
  searchQuery?: string;
  folderId?: string;
  mimeFilter?: 'all' | 'folders' | 'json' | 'spreadsheets' | 'documents';
}): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];

  if (options.folderId && !options.searchQuery?.trim()) {
    clauses.push(`'${options.folderId.replace(/'/g, "\\'")}' in parents`);
  }

  if (options.searchQuery?.trim()) {
    const escaped = options.searchQuery.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${escaped}'`);
  }

  if (options.mimeFilter === 'folders') {
    clauses.push("mimeType = 'application/vnd.google-apps.folder'");
  } else if (options.mimeFilter === 'json') {
    clauses.push("(mimeType = 'application/json' or name contains '.json')");
  } else if (options.mimeFilter === 'spreadsheets') {
    clauses.push(
      "(mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'text/csv' or name contains '.csv')"
    );
  } else if (options.mimeFilter === 'documents') {
    clauses.push(
      "(mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/pdf')"
    );
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields:
      'files(id,name,mimeType,modifiedTime,size,webViewLink,iconLink,parents)',
    orderBy: 'folder,modifiedTime desc',
    pageSize: '50',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

export async function createDriveFolder(
  name: string,
  parentId?: string
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: name.trim(),
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId && parentId !== 'root') {
    metadata.parents = [parentId];
  }

  const res = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    }
  );
  return (await res.json()) as DriveFileItem;
}

export async function uploadDriveFile(options: {
  name: string;
  content: string | Blob;
  mimeType: string;
  parentId?: string;
  existingFileId?: string;
}): Promise<DriveFileItem> {
  const boundary = `drive_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metadata: Record<string, unknown> = {
    name: options.name.trim(),
    mimeType: options.mimeType,
  };

  if (!options.existingFileId && options.parentId && options.parentId !== 'root') {
    metadata.parents = [options.parentId];
  }

  const contentBlob =
    options.content instanceof Blob
      ? options.content
      : new Blob([options.content], { type: options.mimeType });

  const multipartBody = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(metadata),
    `\r\n--${boundary}\r\nContent-Type: ${options.mimeType}\r\n\r\n`,
    contentBlob,
    `\r\n--${boundary}--`,
  ]);

  const url = options.existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        options.existingFileId
      )}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink';

  const res = await driveFetch(url, {
    method: options.existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  return (await res.json()) as DriveFileItem;
}

export async function downloadDriveFileText(fileId: string): Promise<string> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
  );
  return res.text();
}

export async function renameDriveFile(
  fileId: string,
  newName: string
): Promise<DriveFileItem> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
  return (await res.json()) as DriveFileItem;
}

export async function trashDriveFile(fileId: string): Promise<void> {
  await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}
