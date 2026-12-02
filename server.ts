import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { isAllowedCorsOrigin } from './src/lib/apiUrl.ts';
import {
  applyLocalMutation,
  authenticateLocalUser,
  createLocalSchoolWithDirector,
  discoverLocalWorkspaces,
  exportSchoolSyncBundleFromLocal,
  getLanServerUrls,
  getLocalSchoolSnapshot,
  importSchoolSyncBundleToLocal,
  issueLocalSessionToken,
  loadLocalSchool,
  resolveLocalUserRoles,
  upsertLocalUserAccount,
  verifyLocalSessionToken,
} from './src/server/localSchoolStore.ts';
import type { LocalMutationAction, LocalSessionUser } from './src/server/localSchoolStore.ts';
import type { SyncDirection } from './src/lib/syncBundle.ts';
import type { SchoolProfile, UserRole } from './src/types/school.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
const PORT = Number(process.env.PORT) || 3000;

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' https://apis.google.com https://accounts.google.com https://www.gstatic.com; frame-src 'self' https://accounts.google.com https://*.firebaseapp.com; connect-src 'self' http://localhost:* http://127.0.0.1:* http://192.168.*:* http://10.*:* http://*.local:* https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://apis.google.com https://www.googleapis.com; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
    );
  }
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (origin && isAllowedCorsOrigin(origin, process.env)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

app.use(express.json({ limit: '12mb' }));

// Load Firebase Project ID for ID Token verification (supports local dev & Vercel serverless paths)
function resolveFirebaseProjectId(): string {
  const candidatePaths = [
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidatePaths) {
    try {
      if (fs.existsSync(cfgPath)) {
        const rawCfg = fs.readFileSync(cfgPath, 'utf8');
        const parsedCfg = JSON.parse(rawCfg) as { projectId?: string };
        if (parsedCfg.projectId?.trim()) {
          return parsedCfg.projectId.trim();
        }
      }
    } catch {
      // Try next path or env fallback
    }
  }
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'gen-lang-client-0572045736'
  ).trim();
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();

// Cache Google public X.509 certificates for Firebase Auth ID tokens
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Impossible de récupérer les certificats Firebase Auth.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseToken {
  uid: string;
  email: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: VerifiedFirebaseToken;
  localUser?: LocalSessionUser;
}

function decodeBase64Url(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad === 0 ? normalized : normalized + '='.repeat(4 - pad);
  return Buffer.from(padded, 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseToken> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Configuration Firebase manquante sur le serveur.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Jeton JWT invalide.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Algorithme JWT non supporté.');
  }

  let certs = await getFirebasePublicCerts();
  let cert = certs[header.kid];
  if (!cert) {
    certs = await getFirebasePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error('Clé de signature inconnue.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureOk = verifier.verify(cert, decodeBase64Url(sigB64));
  if (!signatureOk) {
    throw new Error('Signature du jeton invalide.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIssuer) {
    throw new Error('Émetteur ou audience du jeton invalide.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Identifiant utilisateur manquant dans le jeton.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Session expirée. Veuillez vous reconnecter.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Horodatage du jeton invalide.');
  }
  const normalizedEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const isPhoneAccount = /^tel\.[0-9]{7,15}@tel\.schoolaria\.app$/.test(normalizedEmail);
  if ((!payload.email_verified && !isPhoneAccount) || !normalizedEmail) {
    throw new Error('Adresse email non vérifiée.');
  }

  return {
    uid: payload.sub,
    email: normalizedEmail,
  };
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Authentification requise.');
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new Error('Jeton manquant.');
  }
  return token;
}

async function requireAnyAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (token.startsWith('scl_')) {
      const localUser = verifyLocalSessionToken(token);
      req.localUser = localUser;
      req.authUser = { uid: localUser.uid, email: localUser.email };
      return next();
    }
    const fbUser = await verifyFirebaseIdToken(token);
    req.authUser = fbUser;
    req.localUser = { uid: fbUser.uid, email: fbUser.email, displayName: fbUser.email };
    return next();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Accès refusé.';
    return res.status(401).json({ error: msg });
  }
}

function requireLocalAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    const localUser = verifyLocalSessionToken(token);
    req.localUser = localUser;
    req.authUser = { uid: localUser.uid, email: localUser.email };
    return next();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Session Serveur Scolaire invalide.';
    return res.status(401).json({ error: msg });
  }
}

// Per-UID sliding window rate limiter with bounded memory cleanup
const rateBuckets = new Map<string, number[]>();
let rateCheckCount = 0;

function createRateLimiter(maxRequests: number, windowMs: number, scope: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const key = `${scope}:${req.authUser?.uid || req.ip || 'anon'}`;
    const now = Date.now();
    rateCheckCount++;
    if (rateCheckCount % 100 === 0 || rateBuckets.size > 1000) {
      for (const [bKey, timestamps] of rateBuckets.entries()) {
        const active = timestamps.filter((ts) => now - ts < windowMs);
        if (active.length === 0) rateBuckets.delete(bKey);
        else rateBuckets.set(bKey, active);
      }
      if (rateBuckets.size > 2000) {
        const excess = rateBuckets.size - 2000;
        let removed = 0;
        for (const oldestKey of rateBuckets.keys()) {
          rateBuckets.delete(oldestKey);
          removed++;
          if (removed >= excess) break;
        }
      }
    }
    const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      return res.status(429).json({
        error: 'Trop de requêtes en peu de temps. Patientez quelques instants.',
      });
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    return next();
  };
}

const logRateLimit = createRateLimiter(60, 60_000, 'logs');
const localAuthRateLimit = createRateLimiter(25, 60_000, 'local_auth');
const localWriteRateLimit = createRateLimiter(200, 60_000, 'local_write');

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    localServerAvailable: true,
    firebaseProjectConfigured: Boolean(FIREBASE_PROJECT_ID),
  });
});

// ---------- Serveur Scolaire (Local PC & LAN Embedded Engine) ----------

app.get('/api/local/network-info', (_req, res) => {
  res.json({
    ok: true,
    ...getLanServerUrls(PORT),
  });
});

app.post('/api/local/auth/register-school', localAuthRateLimit, (req: Request, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const directorEmailOrPhone = String(body.directorEmailOrPhone || '');
    const directorName = String(body.directorName || '');
    const password = String(body.password || '');
    const schoolData = (body.schoolData && typeof body.schoolData === 'object'
      ? body.schoolData
      : {}) as Record<string, unknown>;

    const result = createLocalSchoolWithDirector({
      directorEmailOrPhone,
      directorName,
      password,
      schoolData: {
        schoolName: String(schoolData.schoolName || ''),
        academicYear: String(schoolData.academicYear || ''),
        endOfYearDate: typeof schoolData.endOfYearDate === 'string' ? schoolData.endOfYearDate : undefined,
        motto: typeof schoolData.motto === 'string' ? schoolData.motto : undefined,
        phone: typeof schoolData.phone === 'string' ? schoolData.phone : undefined,
        email: typeof schoolData.email === 'string' ? schoolData.email : undefined,
        address: typeof schoolData.address === 'string' ? schoolData.address : undefined,
        city: typeof schoolData.city === 'string' ? schoolData.city : undefined,
        registrationCode: typeof schoolData.registrationCode === 'string' ? schoolData.registrationCode : undefined,
        theme: typeof schoolData.theme === 'string' ? (schoolData.theme as SchoolProfile['theme']) : undefined,
        localServerUrl: typeof schoolData.localServerUrl === 'string' ? schoolData.localServerUrl : undefined,
      },
    });
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur création Serveur Scolaire.';
    return res.status(400).json({ error: msg });
  }
});

app.post('/api/local/auth/login', localAuthRateLimit, (req: Request, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const identifier = String(body.identifier || '');
    const password = String(body.password || '');
    const result = authenticateLocalUser(identifier, password);
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Connexion locale refusée.';
    return res.status(401).json({ error: msg });
  }
});

app.post('/api/local/auth/logout', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/local/auth/me', requireLocalAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.localUser });
});

app.get('/api/local/workspaces', requireLocalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const workspaces = discoverLocalWorkspaces(req.localUser!);
    return res.json({ workspaces });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur lecture des établissements locaux.';
    return res.status(400).json({ error: msg });
  }
});

app.get('/api/local/schools/:schoolId/snapshot', requireLocalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolId = String(req.params.schoolId || '');
    const requestedRole =
      typeof req.query.role === 'string' ? (req.query.role as UserRole) : undefined;
    const snapshot = getLocalSchoolSnapshot(schoolId, req.localUser!, requestedRole);
    return res.json(snapshot);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Snapshot local inaccessible.';
    return res.status(403).json({ error: msg });
  }
});

app.post('/api/local/schools/:schoolId/mutate', requireLocalAuth, localWriteRateLimit, (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolId = String(req.params.schoolId || '');
    const mutation = req.body as LocalMutationAction;
    if (!mutation || typeof mutation !== 'object' || typeof mutation.type !== 'string') {
      return res.status(400).json({ error: 'Action invalide.' });
    }
    const result = applyLocalMutation(schoolId, req.localUser!, mutation);
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Opération refusée.';
    return res.status(403).json({ error: msg });
  }
});

app.post('/api/local/schools/:schoolId/accounts', requireLocalAuth, localWriteRateLimit, (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolId = String(req.params.schoolId || '');
    const db = loadLocalSchool(schoolId);
    if (!db) {
      return res.status(404).json({ error: 'Établissement introuvable.' });
    }
    const resolved = resolveLocalUserRoles(db, req.localUser!);
    if (!resolved.isDirector && !resolved.roles.includes('censeur')) {
      return res.status(403).json({ error: 'Seul le Directeur ou le Censeur peut gérer les accès locaux.' });
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const emailOrPhone = String(body.emailOrPhone || '');
    const password = String(body.password || '');
    const displayName = String(body.displayName || emailOrPhone);
    const created = upsertLocalUserAccount({
      emailOrPhone,
      password,
      displayName,
      mustChangePassword: Boolean(body.mustChangePassword),
    });
    return res.json({ ok: true, user: created });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur création compte local.';
    return res.status(400).json({ error: msg });
  }
});

app.post('/api/local/sync/export', requireLocalAuth, localWriteRateLimit, (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const schoolId = String(body.schoolId || '');
    const direction: SyncDirection =
      body.direction === 'schoolaria_to_local' ? 'schoolaria_to_local' : 'local_to_schoolaria';
    const integrityKey = String(body.integrityKey || '');
    const bundle = exportSchoolSyncBundleFromLocal({
      schoolId,
      user: req.localUser!,
      direction,
      integrityKey,
    });
    return res.json({ bundle });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Exportation refusée.';
    return res.status(403).json({ error: msg });
  }
});

app.post('/api/local/sync/import', requireAnyAuth, localWriteRateLimit, (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const integrityKey = String(body.integrityKey || '');
    const expectedDirection =
      body.expectedDirection === 'schoolaria_to_local' || body.expectedDirection === 'local_to_schoolaria'
        ? (body.expectedDirection as SyncDirection)
        : undefined;
    const localServerUrl = typeof body.localServerUrl === 'string' ? body.localServerUrl : undefined;
    const initialDirectorPassword =
      typeof body.initialDirectorPassword === 'string' ? body.initialDirectorPassword : '';

    let sessionUser = req.localUser!;
    let localToken: string | undefined;
    if (initialDirectorPassword) {
      sessionUser = upsertLocalUserAccount({
        emailOrPhone: sessionUser.email,
        password: initialDirectorPassword,
        displayName: sessionUser.displayName || sessionUser.email,
      });
      localToken = issueLocalSessionToken(sessionUser);
    } else if (!extractBearerToken(req).startsWith('scl_')) {
      localToken = issueLocalSessionToken(sessionUser);
    }

    const result = importSchoolSyncBundleToLocal({
      user: sessionUser,
      rawBundle: body.bundle,
      integrityKey,
      expectedDirection,
      localServerUrl,
    });

    return res.json({
      ok: true,
      ...result,
      localUser: sessionUser,
      localToken,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Importation refusée.';
    return res.status(400).json({ error: msg });
  }
});

// Archive weekly audit logs locally as a .txt file (useful for school PC deployment)
app.post('/api/logs/archive', requireAnyAuth, logRateLimit, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { weekKey, schoolId, content } = body as {
      weekKey?: string;
      schoolId?: string;
      content?: string;
    };

    if (!weekKey || !/^[0-9]{4}-W[0-9]{2}$/.test(weekKey)) {
      return res.status(400).json({ error: 'Identifiant de semaine invalide.' });
    }
    if (!schoolId || !/^[a-zA-Z0-9_-]{1,128}$/.test(schoolId)) {
      return res.status(400).json({ error: 'Identifiant établissement invalide.' });
    }
    const safeUid = req.authUser?.uid ? req.authUser.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) : '';
    const isLocalMatch = (() => {
      const localDb = loadLocalSchool(schoolId);
      return Boolean(localDb && localDb.school.ownerId === req.authUser?.uid);
    })();
    if (!safeUid || (!isLocalMatch && schoolId !== safeUid && !schoolId.startsWith(`${safeUid}_sch_`))) {
      return res.status(403).json({ error: 'Seul le propriétaire de l’établissement peut archiver ce journal.' });
    }
    if (typeof content !== 'string' || content.length === 0 || content.length > 1_000_000) {
      return res.status(400).json({ error: 'Contenu du journal invalide.' });
    }

    const logsDir = path.resolve(__dirname, 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const fileName = `Journal_Hebdo_${weekKey}_${schoolId}.txt`;
    const targetPath = path.resolve(logsDir, fileName);
    if (!targetPath.startsWith(logsDir + path.sep)) {
      return res.status(400).json({ error: 'Chemin de fichier refusé.' });
    }

    fs.writeFileSync(targetPath, content, 'utf8');
    try {
      const archivedFiles = fs
        .readdirSync(logsDir)
        .filter((name) => name.endsWith('.txt'))
        .map((name) => ({
          name,
          mtimeMs: fs.statSync(path.join(logsDir, name)).mtimeMs,
        }))
        .sort((a, b) => b.mtimeMs - a.mtimeMs);
      for (const stale of archivedFiles.slice(200)) {
        fs.unlinkSync(path.join(logsDir, stale.name));
      }
    } catch {
      // Non-fatal log retention cleanup failure
    }
    return res.json({ archived: true, fileName: `logs/${fileName}` });
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.message : 'Système de fichiers non accessible en écriture.';
    return res.json({ archived: false, reason });
  }
});

async function startServer() {
  const httpServer = createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const isHmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: isHmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.all('/api/*', (_req, res) => {
      res.status(404).json({ error: 'Route API introuvable.' });
    });
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Schoolaria server listening on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL && !process.env.SCHOOLARIA_NO_LISTEN) {
  void startServer();
}

export { app };
export default app;
