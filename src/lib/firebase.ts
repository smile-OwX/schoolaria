import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  linkWithCredential,
  linkWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  User,
  UserCredential,
} from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { formatFirebaseAuthErrorDetails } from './authErrors.ts';
import { phoneToAuthEmail, resolveIdentifierToAuthEmail } from './phoneAuth.ts';

const app = initializeApp(firebaseConfig);

export function isEmbeddedFrame(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {
    // Fallback to global/protocol check
  }
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  };
  if (typeof win.Capacitor?.isNativePlatform === 'function') {
    return win.Capacitor.isNativePlatform();
  }
  const proto = window.location?.protocol || '';
  return proto === 'capacitor:' || proto === 'ionic:';
}

export function isElectronDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    __SCHOOLARIA_DESKTOP__?: boolean;
    process?: { versions?: { electron?: string } };
  };
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return (
    Boolean(win.__SCHOOLARIA_DESKTOP__) ||
    Boolean(win.process?.versions?.electron) ||
    /Electron/i.test(ua) ||
    window.location?.protocol === 'file:' ||
    window.location?.protocol === 'app:'
  );
}

export function isCompiledShell(): boolean {
  const buildTarget = (import.meta.env.VITE_APP_TARGET || '').toLowerCase();
  return (
    buildTarget === 'native' ||
    buildTarget === 'desktop' ||
    isCapacitorNative() ||
    isElectronDesktop()
  );
}

function createConfiguredDb(): Firestore {
  try {
    // Embedded preview iframes can clash on IndexedDB primary leases with an open PWA window;
    // keep persistent IndexedDB offline cache for standalone/top-level PC & Mobile app sessions.
    if (isEmbeddedFrame()) {
      return initializeFirestore(
        app,
        { localCache: memoryLocalCache() },
        firebaseConfig.firestoreDatabaseId
      );
    }
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createConfiguredDb();
export const auth = getAuth(app);
auth.languageCode = 'fr';
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function clearDesktopPersistedAuthStorage(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  try {
    if (window.sessionStorage.getItem('schoolaria_desktop_boot_clean') === '1') {
      return Promise.resolve();
    }
    window.sessionStorage.setItem('schoolaria_desktop_boot_clean', '1');
  } catch {
    // Continue cleanup even if sessionStorage is restricted
  }

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('firebase:') || k.startsWith('schoolaria_ws_'))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }

  if (typeof window.indexedDB === 'undefined') {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    try {
      const req = window.indexedDB.deleteDatabase('firebaseLocalStorageDb');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
      window.setTimeout(resolve, 600);
    } catch {
      resolve();
    }
  });
}

// Compiled desktop apps start unauthenticated per launch; Web/PWA & mobile keep local persistence
export const authInitReady: Promise<void> = (async () => {
  if (isElectronDesktop()) {
    await clearDesktopPersistedAuthStorage();
    await signOut(auth).catch(() => {});
    await setPersistence(auth, browserSessionPersistence).catch(() => {});
    return;
  }
  await setPersistence(auth, indexedDBLocalPersistence).catch(() =>
    setPersistence(auth, browserLocalPersistence).catch(() => {
      // Default persistence retained
    })
  );
})();

export async function processAuthRedirectResult(): Promise<UserCredential | null> {
  try {
    return await getRedirectResult(auth);
  } catch (err) {
    console.warn('Redirect auth result notice:', err);
    return null;
  }
}

export function formatFirebaseAuthError(
  error: unknown,
  context: 'email' | 'phone' = 'email'
): string {
  const errObj = error as { code?: string; message?: string } | null;
  const code = String(errObj?.code || '');
  const msg = String(errObj?.message || '');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return formatFirebaseAuthErrorDetails(code, msg, origin, context);
}

/**
 * While online, awaits server confirmation.
 * While offline (délestage / coupure réseau), lets Firestore persist into IndexedDB immediately
 * and resolves after a short local flush so the UI remains responsive and syncs later.
 */
export async function awaitWithOfflineQueue<T>(opPromise: Promise<T>): Promise<T | void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    opPromise.catch((err) => {
      console.warn('Écriture hors-ligne différée en erreur lors de la synchro :', err);
    });
    await Promise.race([
      opPromise,
      new Promise<void>((resolve) => setTimeout(resolve, 260)),
    ]);
    return;
  }
  return opPromise;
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

export function formatReadableFirestoreError(
  error: unknown,
  fallback = 'Une erreur est survenue.'
): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  let extracted = trimmed;
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: string; message?: string };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        extracted = parsed.error.trim();
      } else if (typeof parsed?.message === 'string' && parsed.message.trim()) {
        extracted = parsed.message.trim();
      }
    } catch {
      // Keep raw text if not valid JSON
    }
  }

  const lower = extracted.toLowerCase();
  if (
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied') ||
    lower.includes('insufficient permissions')
  ) {
    return "Permissions insuffisantes sur la base de données pour cette opération. Vérifiez votre rôle ou demandez à la Direction d'actualiser vos accès.";
  }

  return extracted || fallback;
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Veuillez vérifier votre configuration Firebase (client hors ligne).');
      return false;
    }
    return true;
  }
}

function isNativeSignInCancelled(err: unknown): boolean {
  const errObj = err as { code?: string | number; message?: string } | null;
  const code = String(errObj?.code ?? '');
  const msg = String(errObj?.message ?? '');
  return /cancel/i.test(code) || /cancel/i.test(msg) || code === '12501' || code === '16';
}

export async function signInWithGoogle() {
  // Native Capacitor Android/iOS: use native Google Sign-In UI (avoids Chrome redirect loops & WebView 403)
  if (isCapacitorNative()) {
    try {
      let result;
      try {
        result = await FirebaseAuthentication.signInWithGoogle();
      } catch (credMgrErr: unknown) {
        if (isNativeSignInCancelled(credMgrErr)) {
          throw credMgrErr;
        }
        // Fallback to classic Google Play Services Sign-In Intent on older Android devices
        result = await FirebaseAuthentication.signInWithGoogle({
          useCredentialManager: false,
        });
      }

      const idToken = result?.credential?.idToken;
      if (!idToken) {
        throw new Error(
          'Jeton Google (idToken) introuvable. Vérifiez google-services.json et votre SHA-1 dans Firebase Console.'
        );
      }
      const credential = GoogleAuthProvider.credential(idToken);
      return await signInWithCredential(auth, credential);
    } catch (err: unknown) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }

  // Local file:// Electron shells often reject popups; fall back to redirect when file://
  const shouldPreferRedirect =
    typeof window !== 'undefined' && window.location.protocol === 'file:';

  if (shouldPreferRedirect) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }

  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (
      !isEmbeddedFrame() &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported')
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function completeDesktopBrowserPopup(): Promise<{
  idToken: string | null;
  accessToken: string | null;
  email: string;
}> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    const idToken = cred?.idToken || null;
    const accessToken = cred?.accessToken || null;
    if (!idToken && !accessToken) {
      throw new Error('Impossible de récupérer les identifiants OAuth Google.');
    }
    return {
      idToken,
      accessToken,
      email: result.user.email || '',
    };
  } catch (err: unknown) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithDesktopToken(
  idToken: string | null,
  accessToken: string | null
) {
  if (!idToken && !accessToken) {
    throw new Error('Jeton Google manquant pour la connexion desktop.');
  }
  const credential = GoogleAuthProvider.credential(
    idToken || undefined,
    accessToken || undefined
  );
  return signInWithCredential(auth, credential);
}

export interface EmailRegistrationResult {
  user: User;
  verificationEmailSent: boolean;
  verificationError?: string;
}

export async function registerWithEmailPassword(
  fullName: string,
  email: string,
  password: string
): Promise<EmailRegistrationResult> {
  try {
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    }
    let verificationEmailSent = true;
    let verificationError: string | undefined;
    try {
      await sendEmailVerification(cred.user);
    } catch (err: unknown) {
      verificationEmailSent = false;
      verificationError = formatFirebaseAuthError(err);
      console.warn('Envoi email vérification impossible:', err);
    }
    return {
      user: cred.user,
      verificationEmailSent,
      verificationError,
    };
  } catch (err: unknown) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<User> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    return cred.user;
  } catch (err: unknown) {
    throw new Error(formatFirebaseAuthError(err, 'email'));
  }
}

export async function registerWithPhonePassword(
  fullName: string,
  phone: string,
  password: string,
  countryCode = '228'
): Promise<User> {
  const cleanName = fullName.trim();
  const authEmail = phoneToAuthEmail(phone, countryCode);
  if (!authEmail) {
    throw new Error('Numéro de téléphone invalide. Saisissez un numéro valide (ex : 90 12 34 56).');
  }
  try {
    const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    }
    return cred.user;
  } catch (err: unknown) {
    throw new Error(formatFirebaseAuthError(err, 'phone'));
  }
}

export async function signInWithPhoneOrEmailPassword(
  identifier: string,
  password: string,
  countryCode = '228'
): Promise<{ user: User; isPhone: boolean }> {
  const resolved = resolveIdentifierToAuthEmail(identifier, countryCode);
  if (!resolved.authEmail) {
    throw new Error(
      resolved.isPhone
        ? 'Numéro de téléphone invalide. Saisissez un numéro valide (ex : 90 12 34 56).'
        : 'Veuillez saisir un numéro de téléphone ou une adresse e-mail valide.'
    );
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, resolved.authEmail, password);
    return { user: cred.user, isPhone: resolved.isPhone };
  } catch (err: unknown) {
    throw new Error(formatFirebaseAuthError(err, resolved.isPhone ? 'phone' : 'email'));
  }
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Aucun utilisateur connecté.');
  }
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (err: unknown) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function reloadCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await reload(auth.currentUser);
  await auth.currentUser.getIdToken(true).catch(() => '');
  return auth.currentUser;
}

export async function sendPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  } catch (err: unknown) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export function getLinkedProviders(user: User | null): string[] {
  if (!user?.providerData) return [];
  return user.providerData.map((p) => p.providerId).filter(Boolean);
}

export async function linkGoogleAccountToCurrentUser(): Promise<User> {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Connectez-vous d’abord avant de lier un compte Google.');
  }
  try {
    if (isCapacitorNative()) {
      const result = await FirebaseAuthentication.signInWithGoogle();
      const idToken = result?.credential?.idToken;
      if (!idToken) {
        throw new Error('Jeton Google introuvable sur Android.');
      }
      const credential = GoogleAuthProvider.credential(idToken);
      const linked = await linkWithCredential(current, credential);
      return linked.user;
    }
    const linked = await linkWithPopup(current, googleProvider);
    return linked.user;
  } catch (err: unknown) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signOutUser() {
  if (isCapacitorNative()) {
    await FirebaseAuthentication.signOut().catch(() => {});
  }
  return signOut(auth);
}

export async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken(forceRefresh);
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch (err) {
      console.warn('Impossible de récupérer le jeton d’authentification :', err);
    }
  }
  return headers;
}
