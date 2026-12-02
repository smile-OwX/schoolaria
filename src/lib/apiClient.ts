import type { SchoolServerMode } from '../types/school.ts';
import { isCompiledShell } from './firebase.ts';
import {
  buildApiUrlFromBase,
  enforceServerBaseUrl,
  isPrivateLanHostname,
  normalizeBaseUrl,
  requiresExternalApiUrlForTarget,
  resolveApiBaseUrl,
} from './apiUrl.ts';

const API_BASE_STORAGE_KEY = 'schoolaria_api_base_url';
const ACTIVE_SERVER_MODE_KEY = 'schoolaria_active_server_mode';
const LOCAL_SERVER_URL_KEY = 'schoolaria_local_server_url';

export interface LocalSessionInfo {
  token: string;
  uid: string;
  email: string;
  displayName: string;
  schoolId?: string;
}

// Keep sensitive Bearer session token strictly in JS memory (never localStorage/sessionStorage)
let inMemoryLocalSession: LocalSessionInfo | null = null;
const localSessionListeners = new Set<(session: LocalSessionInfo | null) => void>();

export { isPrivateLanHostname, normalizeBaseUrl };

function enforceSecureApiBaseUrl(raw?: string | null): string {
  return enforceServerBaseUrl(raw, false);
}

export function getSavedApiBaseUrl(): string {
  try {
    if (typeof window === 'undefined') return '';
    return enforceSecureApiBaseUrl(window.localStorage.getItem(API_BASE_STORAGE_KEY));
  } catch {
    return '';
  }
}

export function setSavedApiBaseUrl(url: string): string {
  const normalized = enforceSecureApiBaseUrl(url);
  try {
    if (typeof window !== 'undefined') {
      if (normalized) {
        window.localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(API_BASE_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage restriction
  }
  return normalized;
}

export function getActiveServerMode(): SchoolServerMode {
  try {
    if (typeof window === 'undefined') return 'schoolaria';
    const raw = window.localStorage.getItem(ACTIVE_SERVER_MODE_KEY);
    return raw === 'school_local' ? 'school_local' : 'schoolaria';
  } catch {
    return 'schoolaria';
  }
}

export function setActiveServerMode(mode: SchoolServerMode): SchoolServerMode {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ACTIVE_SERVER_MODE_KEY, mode);
    }
  } catch {
    // Ignore storage restriction
  }
  return mode;
}

export function getSavedLocalServerUrl(): string {
  try {
    if (typeof window === 'undefined') return '';
    return enforceServerBaseUrl(window.localStorage.getItem(LOCAL_SERVER_URL_KEY), true);
  } catch {
    return '';
  }
}

export function setSavedLocalServerUrl(url: string): string {
  const normalized = enforceServerBaseUrl(url, true);
  try {
    if (typeof window !== 'undefined') {
      if (normalized) {
        window.localStorage.setItem(LOCAL_SERVER_URL_KEY, normalized);
      } else {
        window.localStorage.removeItem(LOCAL_SERVER_URL_KEY);
      }
    }
  } catch {
    // Ignore storage restriction
  }
  return normalized;
}

export function getLocalServerBaseUrl(): string {
  const saved = getSavedLocalServerUrl();
  if (saved) return saved;
  if (typeof window !== 'undefined') {
    const proto = (window.location?.protocol || '').toLowerCase();
    const host = window.location?.hostname || '';
    if ((proto === 'http:' || proto === 'https:') && isPrivateLanHostname(host)) {
      return '';
    }
  }
  return getApiBaseUrl();
}

export function getLocalSession(): LocalSessionInfo | null {
  return inMemoryLocalSession;
}

export function setLocalSession(session: LocalSessionInfo | null): void {
  inMemoryLocalSession = session;
  localSessionListeners.forEach((cb) => {
    try {
      cb(session);
    } catch {
      // Ignore subscriber error
    }
  });
}

export function clearLocalSession(): void {
  setLocalSession(null);
}

export function subscribeLocalSession(cb: (session: LocalSessionInfo | null) => void): () => void {
  localSessionListeners.add(cb);
  return () => {
    localSessionListeners.delete(cb);
  };
}

export function getApiBaseUrl(): string {
  return resolveApiBaseUrl({
    savedUrl: getSavedApiBaseUrl(),
    envUrl: enforceSecureApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
  });
}

export function requiresExternalApiUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return requiresExternalApiUrlForTarget({
    protocol: window.location?.protocol || '',
    isCompiledShell: isCompiledShell(),
    resolvedBaseUrl: getApiBaseUrl(),
  });
}

export function buildApiUrl(path: string, explicitBase?: string): string {
  const base = explicitBase !== undefined ? explicitBase : getApiBaseUrl();
  return buildApiUrlFromBase(path, base);
}

export function buildLocalApiUrl(path: string, explicitBase?: string): string {
  const base = explicitBase !== undefined ? enforceServerBaseUrl(explicitBase, true) : getLocalServerBaseUrl();
  return buildApiUrlFromBase(path, base);
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (requiresExternalApiUrl()) {
    throw new Error(
      "Aucune URL de serveur Vercel / Node.js n'est configurée pour cette application compilée. Renseignez l'URL de votre site Vercel (ex : https://mon-ecole.vercel.app) dans Établissement → Serveur Cloud Node.js."
    );
  }

  const url = buildApiUrl(path);
  try {
    const response = await fetch(url, init);
    const contentType = response.headers.get('content-type') || '';
    if ((response.status === 404 || response.status === 405) && contentType.includes('text/html')) {
      throw new Error(
        `Le serveur cible (${url}) n'expose pas la route API attendue (réponse HTML ${response.status}). Vérifiez l'URL Vercel dans Établissement → Serveur Cloud Node.js.`
      );
    }
    return response;
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Serveur Cloud Node.js')) {
      throw err;
    }
    const detail = err instanceof Error ? err.message : '';
    throw new Error(
      `Impossible de joindre le serveur Schoolaria (${url}). Vérifiez votre connexion Internet ou l'URL Vercel configurée${detail ? ` (${detail})` : ''}.`
    );
  }
}

export async function localApiFetch(
  path: string,
  init?: RequestInit,
  explicitBase?: string
): Promise<Response> {
  const base = explicitBase !== undefined ? enforceServerBaseUrl(explicitBase, true) : getLocalServerBaseUrl();
  if (typeof window !== 'undefined' && isCompiledShell() && !base) {
    throw new Error(
      "Indiquez l'adresse du Serveur Scolaire de l'établissement (ex : http://192.168.1.25:3000) pour joindre le PC principal."
    );
  }
  const url = buildApiUrlFromBase(path, base);
  const headers = new Headers(init?.headers || {});
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Authorization') && inMemoryLocalSession?.token) {
    headers.set('Authorization', `Bearer ${inMemoryLocalSession.token}`);
  }
  try {
    const response = await fetch(url, { ...init, headers });
    const contentType = response.headers.get('content-type') || '';
    if ((response.status === 404 || response.status === 405) && contentType.includes('text/html')) {
      throw new Error(
        `Le serveur local (${url}) ne répond pas sur la route API Schoolaria. Vérifiez que le Serveur Scolaire Node.js est démarré sur le port 3000.`
      );
    }
    return response;
  } catch (err: unknown) {
    if (err instanceof Error && (err.message.includes('Serveur Scolaire') || err.message.includes('serveur local'))) {
      throw err;
    }
    const detail = err instanceof Error ? err.message : '';
    throw new Error(
      `Serveur Scolaire PC injoignable (${url}). Vérifiez que le PC serveur est allumé sur le réseau local${detail ? ` (${detail})` : ''}.`
    );
  }
}
