import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import appletConfig from '../../firebase-applet-config.json';

interface FirebaseConfigShape {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

const DEVICE_ID_KEY = 'creane_device_id_v1';

export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

function resolveFirebaseConfig(): FirebaseConfigShape {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  if (envApiKey && envProjectId) {
    return {
      apiKey: envApiKey,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${envProjectId}.firebasestorage.app`,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
      firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || undefined,
    };
  }

  const provisioned = appletConfig as Partial<FirebaseConfigShape>;
  return {
    apiKey: provisioned.apiKey || '',
    authDomain: provisioned.authDomain || `${provisioned.projectId || ''}.firebaseapp.com`,
    projectId: provisioned.projectId || '',
    storageBucket: provisioned.storageBucket || `${provisioned.projectId || ''}.firebasestorage.app`,
    messagingSenderId: provisioned.messagingSenderId || '',
    appId: provisioned.appId || '',
    firestoreDatabaseId: provisioned.firestoreDatabaseId || undefined,
  };
}

const resolvedConfig = resolveFirebaseConfig();

const appInstance: FirebaseApp = initializeApp(resolvedConfig);
const dbInstance: Firestore = resolvedConfig.firestoreDatabaseId
  ? getFirestore(appInstance, resolvedConfig.firestoreDatabaseId)
  : getFirestore(appInstance);
const authInstance: Auth = getAuth(appInstance);
const storageInstance: FirebaseStorage = getStorage(appInstance);

export const app = appInstance;
export const db = dbInstance;
export const auth = authInstance;
export const storage = storageInstance;

// Google Provider exclusively for Google Sheets Workspace OAuth token
const googleSheetsProvider = new GoogleAuthProvider();
googleSheetsProvider.addScope(SHEETS_SCOPE);
googleSheetsProvider.setCustomParameters({
  prompt: 'consent select_account',
});

// In-memory Google Sheets OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedSheetsAccessToken: string | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

function notifyTokenListeners(token: string | null) {
  tokenListeners.forEach((cb) => cb(token));
}

export function subscribeSheetsToken(cb: (token: string | null) => void): () => void {
  tokenListeners.add(cb);
  cb(cachedSheetsAccessToken);
  return () => {
    tokenListeners.delete(cb);
  };
}

export function getSheetsAccessToken(): string | null {
  return cachedSheetsAccessToken;
}

export function clearSheetsAccessToken(): void {
  cachedSheetsAccessToken = null;
  notifyTokenListeners(null);
}

export async function getFirebaseAdminIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export function initFirebaseAuthWatcher(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedSheetsAccessToken = null;
      notifyTokenListeners(null);
    }
    cb(user);
  });
}

export async function signInWithGoogleForApp(): Promise<{ user: User; accessToken: string }> {
  try {
    const result = await signInWithPopup(auth, googleSheetsProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google did not return a Sheets access token. Please allow Google Sheets permission on the consent screen and try again.'
      );
    }
    cachedSheetsAccessToken = credential.accessToken;
    notifyTokenListeners(cachedSheetsAccessToken);
    return { user: result.user, accessToken: cachedSheetsAccessToken };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'Sign-in popup was blocked by your browser. Please allow popups for this site and click Connect Google Sheets again.'
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google sign-in popup was closed before completing. Please try again.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'This domain is not authorized in Firebase Auth. Open the app from the AI Studio preview URL or add this domain in Firebase Console.'
      );
    }
    throw err;
  }
}

export function resolveAdminEmailFromUsername(usernameOrEmail: string): string {
  const cleaned = usernameOrEmail.trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned.includes('@')) return cleaned;
  return `${cleaned}@gmail.com`;
}

export async function signInSuperAdminWithEmailPassword(
  usernameOrEmail: string,
  password: string
): Promise<User> {
  const email = resolveAdminEmailFromUsername(usernameOrEmail);
  const result = await signInWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function registerSuperAdminWithEmailPassword(
  usernameOrEmail: string,
  password: string
): Promise<User> {
  const email = resolveAdminEmailFromUsername(usernameOrEmail);
  const result = await createUserWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function signOutFirebaseUser(): Promise<void> {
  cachedSheetsAccessToken = null;
  notifyTokenListeners(null);
  await signOut(auth);
}

export function getDeviceId(): string {
  try {
    let id = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      const rand = crypto.getRandomValues(new Uint32Array(3));
      id = `dev_${Array.from(rand, (n) => n.toString(36)).join('_')}`;
      window.localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return `dev_session_${Date.now().toString(36)}`;
  }
}

export function getDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser';
  const platform =
    ua.includes('Mac') ? 'macOS' :
    ua.includes('Win') ? 'Windows' :
    ua.includes('Android') ? 'Android' :
    ua.includes('iPhone') || ua.includes('iPad') ? 'iOS' :
    'Linux';
  const browser =
    ua.includes('Edg') ? 'Edge' :
    ua.includes('Chrome') ? 'Chrome' :
    ua.includes('Firefox') ? 'Firefox' :
    ua.includes('Safari') ? 'Safari' :
    'Web';
  return `${browser} on ${platform}`;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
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
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{ ok: boolean; message?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return { ok: false, message: 'Unable to reach school database. Please check your connection.' };
    }
    return { ok: true };
  }
}
