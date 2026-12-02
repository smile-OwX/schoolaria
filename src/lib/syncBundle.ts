import {
  expandTeacherSubjectAllowlist,
  getPeriodLockDocId,
  isSubjectExcludedFromExamBlanc,
  normalizeSubjectKey,
} from '../types/school.ts';
import type {
  AcademicArchive,
  AttendanceEvent,
  BulletinRemark,
  Classroom,
  ClassroomMotif,
  CycleType,
  GradeRecord,
  Membership,
  MembershipRole,
  MessageItem,
  NotificationItem,
  PeriodLock,
  SchoolProfile,
  SchoolServerMode,
  Student,
  StudentLock,
  Subject,
  TimetableDay,
  TimetableSlot,
  UserRole,
} from '../types/school.ts';
import { normalizeSchoolTheme } from './schoolTheme.ts';
import type { SchoolUniformTheme } from './schoolTheme.ts';

export type SyncDirection = 'schoolaria_to_local' | 'local_to_schoolaria';

export interface SchoolSyncPayload {
  school: Omit<SchoolProfile, 'createdAt' | 'updatedAt'> & {
    createdAt?: string;
    updatedAt?: string;
  };
  classrooms: Array<Omit<Classroom, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  memberships: Array<Omit<Membership, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  students: Array<Omit<Student, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  studentLocks: Array<Omit<StudentLock, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  subjects: Array<Omit<Subject, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  grades: Array<Omit<GradeRecord, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  bulletinRemarks: Array<Omit<BulletinRemark, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  timetableSlots: Array<Omit<TimetableSlot, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  attendanceEvents: Array<Omit<AttendanceEvent, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  periodLocks: Array<Omit<PeriodLock, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  academicArchives: Array<Omit<AcademicArchive, 'createdAt'> & { createdAt?: string }>;
  messages: Array<Omit<MessageItem, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string }>;
  notifications: Array<
    Omit<NotificationItem, 'createdAt' | 'updatedAt' | 'expiresAt'> & {
      createdAt?: string;
      updatedAt?: string;
      expiresAt?: string | null;
    }
  >;
}

export interface SyncCollectionCounts {
  classrooms: number;
  memberships: number;
  students: number;
  studentLocks: number;
  subjects: number;
  grades: number;
  bulletinRemarks: number;
  timetableSlots: number;
  attendanceEvents: number;
  periodLocks: number;
  academicArchives: number;
  messages: number;
  notifications: number;
}

export interface SchoolSyncBundle {
  formatVersion: 1;
  app: 'Schoolaria';
  schoolId: string;
  schoolName: string;
  direction: SyncDirection;
  exportedAt: string;
  exportedByEmail: string;
  signatureMode: 'hmac-sha256' | 'sha256-code';
  payloadHash: string;
  signature: string;
  counts: SyncCollectionCounts;
  payload: SchoolSyncPayload;
}

export interface SyncMergeStats {
  totalIncoming: number;
  createdOrUpdated: number;
  duplicatesMerged: number;
  rejectedItems: number;
  rejectionReasons: string[];
}

export interface VerifiedBundleResult {
  valid: boolean;
  error?: string;
  payload?: SchoolSyncPayload;
  stats?: SyncMergeStats;
  payloadHash: string;
}

// ---------- Pure TypeScript SHA-256 & HMAC-SHA256 (HTTP LAN / Browser / Node / Electron / APK) ----------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8ToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function rotr(val: number, bits: number): number {
  return (val >>> bits) | (val << (32 - bits));
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  const l = data.length;
  const bitLenHi = Math.floor((l * 8) / 0x100000000);
  const bitLenLo = (l * 8) >>> 0;
  const totalLen = Math.ceil((l + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(data);
  padded[l] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, bitLenHi, false);
  view.setUint32(totalLen - 4, bitLenLo, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) {
    outView.setUint32(i * 4, h[i], false);
  }
  return out;
}

export function sha256Hex(input: string): string {
  return bytesToHex(sha256Bytes(utf8ToBytes(input)));
}

export function hmacSha256Hex(secretKey: string, message: string): string {
  const blockSize = 64;
  let keyBytes = utf8ToBytes(secretKey);
  if (keyBytes.length > blockSize) {
    keyBytes = sha256Bytes(keyBytes);
  }
  const paddedKey = new Uint8Array(blockSize);
  paddedKey.set(keyBytes);

  const oKeyPad = new Uint8Array(blockSize);
  const iKeyPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    oKeyPad[i] = paddedKey[i] ^ 0x5c;
    iKeyPad[i] = paddedKey[i] ^ 0x36;
  }

  const msgBytes = utf8ToBytes(message);
  const innerInput = new Uint8Array(blockSize + msgBytes.length);
  innerInput.set(iKeyPad);
  innerInput.set(msgBytes, blockSize);
  const innerHash = sha256Bytes(innerInput);

  const outerInput = new Uint8Array(blockSize + 32);
  outerInput.set(oKeyPad);
  outerInput.set(innerHash, blockSize);
  return bytesToHex(sha256Bytes(outerInput));
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const na = a.trim().toLowerCase();
  const nb = b.trim().toLowerCase();
  if (na.length === 0 || na.length !== nb.length) return false;
  let diff = 0;
  for (let i = 0; i < na.length; i++) {
    diff |= na.charCodeAt(i) ^ nb.charCodeAt(i);
  }
  return diff === 0;
}

// ---------- Canonical JSON & Anti-Pollution / Sanitization ----------

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SECRET_FIELD_NAMES = new Set([
  'password',
  'passwordhash',
  'passwordsalt',
  'salt',
  'token',
  'bearertoken',
  'secret',
  'apikey',
  'firebaseconfig',
  'privatekey',
  'serviceaccount',
]);

export function hasPrototypePollutionKeys(value: unknown, depth = 0): boolean {
  if (depth > 16 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasPrototypePollutionKeys(item, depth + 1));
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_PROTO_KEYS.has(key)) return true;
    if (SECRET_FIELD_NAMES.has(key.toLowerCase())) return true;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (desc && hasPrototypePollutionKeys(desc.value, depth + 1)) {
      return true;
    }
  }
  return false;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => !FORBIDDEN_PROTO_KEYS.has(k) && obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,250}$/;
const CONTROL_CHAR_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

export function isSafeEntityId(raw: unknown): raw is string {
  return typeof raw === 'string' && VALID_ID_RE.test(raw);
}

export function sanitizeIdSegment(raw: unknown, fallback = 'doc'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || fallback;
}

export function sanitizeSafeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(CONTROL_CHAR_RE, '').trim().slice(0, maxLen);
}

export function neutralizeSpreadsheetFormula(raw: string): string {
  const s = sanitizeSafeText(raw, 500);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export function sanitizeEmailString(raw: unknown): string {
  const cleaned = sanitizeSafeText(raw, 120).toLowerCase();
  if (!cleaned || cleaned.length < 3 || !cleaned.includes('@')) return '';
  return cleaned;
}

export function sanitizeEmailArray(raw: unknown, maxSize: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const item of raw) {
    const email = sanitizeEmailString(item);
    if (email) out.add(email);
    if (out.size >= maxSize) break;
  }
  return Array.from(out);
}

export function sanitizeStringArray(raw: unknown, maxSize: number, maxLen = 80): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const item of raw) {
    const clean = sanitizeSafeText(item, maxLen);
    if (clean) out.add(clean);
    if (out.size >= maxSize) break;
  }
  return Array.from(out);
}

export function toIsoStringSafe(raw: unknown, fallbackIso: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const d = new Date(trimmed);
    if (trimmed && !Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (raw && typeof raw === 'object' && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
    try {
      return (raw as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallbackIso;
    }
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString();
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw).toISOString();
  }
  return fallbackIso;
}

function clampGradeScore(val: unknown): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return null;
  if (n < 0 || n > 20) return undefined;
  return Math.round(n * 100) / 100;
}

function safeSafeEmailKeyLocal(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

function isValidCycle(raw: unknown): raw is CycleType {
  return raw === 'Collège' || raw === 'Lycée';
}

function isValidMotif(raw: unknown): raw is ClassroomMotif {
  return raw === 'maths-physique' || raw === 'lettres-philo' || raw === 'sciences-nat' || raw === 'general';
}

function isValidRole(raw: unknown): raw is UserRole {
  return raw === 'admin' || raw === 'censeur' || raw === 'secretaire' || raw === 'teacher' || raw === 'parent';
}

function isValidMembershipRole(raw: unknown): raw is MembershipRole {
  return raw === 'censeur' || raw === 'secretaire' || raw === 'teacher' || raw === 'parent';
}

function parseTimestampMs(raw: unknown): number {
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function preferNewer<T extends { updatedAt?: string; createdAt?: string }>(existing: T, candidate: T): T {
  const existingTs = parseTimestampMs(existing.updatedAt || existing.createdAt);
  const candidateTs = parseTimestampMs(candidate.updatedAt || candidate.createdAt);
  return candidateTs >= existingTs ? candidate : existing;
}

// ---------- Strict Allowlist Payload Sanitization + Deduplication ----------

export function sanitizeAndDedupeSyncPayload(
  rawPayload: unknown,
  options?: {
    targetSchoolId?: string;
    targetOwnerId?: string;
    targetServerMode?: SchoolServerMode;
  }
): {
  valid: boolean;
  error?: string;
  payload?: SchoolSyncPayload;
  stats: SyncMergeStats;
} {
  const stats: SyncMergeStats = {
    totalIncoming: 0,
    createdOrUpdated: 0,
    duplicatesMerged: 0,
    rejectedItems: 0,
    rejectionReasons: [],
  };

  const reject = (reason: string) => {
    stats.rejectedItems += 1;
    if (stats.rejectionReasons.length < 25) {
      stats.rejectionReasons.push(reason);
    }
  };

  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    return { valid: false, error: 'Contenu du paquet de synchronisation invalide.', stats };
  }
  if (hasPrototypePollutionKeys(rawPayload)) {
    return {
      valid: false,
      error: 'Paquet rejeté : clés système ou champs sensibles interdits détectés.',
      stats,
    };
  }

  const raw = rawPayload as Record<string, unknown>;
  const rawSchool = raw.school as Record<string, unknown> | undefined;
  if (!rawSchool || typeof rawSchool !== 'object') {
    return { valid: false, error: 'Profil établissement manquant dans le paquet.', stats };
  }

  const nowIso = new Date().toISOString();
  const schoolId = sanitizeIdSegment(options?.targetSchoolId || rawSchool.id, '');
  const ownerId = sanitizeIdSegment(options?.targetOwnerId || rawSchool.ownerId, '');
  const schoolName = sanitizeSafeText(rawSchool.schoolName, 120);
  const adminName = sanitizeSafeText(rawSchool.adminName, 100);
  const academicYear = sanitizeSafeText(rawSchool.academicYear, 20);

  if (!schoolId || !ownerId || schoolName.length < 2 || adminName.length < 2 || academicYear.length < 4) {
    return { valid: false, error: 'Champs obligatoires du profil établissement invalides ou incomplets.', stats };
  }

  const resolvedMode: SchoolServerMode =
    options?.targetServerMode ||
    (rawSchool.serverMode === 'school_local' ? 'school_local' : 'schoolaria');

  const safeTheme: SchoolUniformTheme = normalizeSchoolTheme(
    typeof rawSchool.theme === 'string' ? rawSchool.theme : undefined
  );

  const sanitizedSchool: SchoolSyncPayload['school'] = {
    id: schoolId,
    ownerId,
    schoolName,
    adminName,
    academicYear,
    endOfYearDate: sanitizeSafeText(rawSchool.endOfYearDate, 20) || undefined,
    motto: sanitizeSafeText(rawSchool.motto, 160) || undefined,
    phone: sanitizeSafeText(rawSchool.phone, 30) || undefined,
    email: sanitizeEmailString(rawSchool.email) || undefined,
    address: sanitizeSafeText(rawSchool.address, 160) || undefined,
    city: sanitizeSafeText(rawSchool.city, 80) || undefined,
    registrationCode: sanitizeSafeText(rawSchool.registrationCode, 60) || undefined,
    theme: safeTheme,
    serverMode: resolvedMode,
    localServerLabel:
      resolvedMode === 'school_local'
        ? sanitizeSafeText(rawSchool.localServerLabel, 120) || `Serveur Scolaire (${schoolName})`
        : undefined,
    localServerUrl: sanitizeSafeText(rawSchool.localServerUrl, 200) || undefined,
    lastSyncAtIso: nowIso,
    lastSyncDirection:
      rawSchool.lastSyncDirection === 'local_to_schoolaria' || rawSchool.lastSyncDirection === 'schoolaria_to_local'
        ? rawSchool.lastSyncDirection
        : undefined,
    showFacultativeOnBulletin:
      typeof rawSchool.showFacultativeOnBulletin === 'boolean'
        ? rawSchool.showFacultativeOnBulletin
        : undefined,
    ownerEmail: sanitizeEmailString(rawSchool.ownerEmail) || undefined,
    censeurEmails: sanitizeEmailArray(rawSchool.censeurEmails, 20),
    censeurNames: sanitizeStringArray(rawSchool.censeurNames, 20, 100),
    teacherEmails: sanitizeEmailArray(rawSchool.teacherEmails, 100),
    memberEmails: sanitizeEmailArray(rawSchool.memberEmails, 100),
    staffEmails: sanitizeEmailArray(rawSchool.staffEmails, 100),
    createdAt: toIsoStringSafe(rawSchool.createdAt, nowIso),
    updatedAt: toIsoStringSafe(rawSchool.updatedAt, nowIso),
  };

  // 1. StudentLocks (anti-privilege escalation built first)
  const studentLockById = new Map<string, SchoolSyncPayload['studentLocks'][number]>();
  const lockedStudentEmails = new Set<string>();
  const rawLocks = Array.isArray(raw.studentLocks) ? raw.studentLocks : [];
  stats.totalIncoming += rawLocks.length;
  for (const item of rawLocks) {
    if (!item || typeof item !== 'object') {
      reject('Verrou élève invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const studentId = sanitizeIdSegment(r.studentId, '');
    const studentEmail = sanitizeEmailString(r.studentEmail);
    if (!studentId || !studentEmail) {
      reject('Verrou élève sans studentId/studentEmail valide');
      continue;
    }
    const canonicalLockId = `stulock_${schoolId}_${safeSafeEmailKeyLocal(studentEmail)}`.slice(0, 250);
    const cleanLock = {
      id: canonicalLockId,
      ownerId,
      schoolId,
      studentId,
      studentEmail,
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };
    lockedStudentEmails.add(studentEmail);
    if (studentLockById.has(canonicalLockId)) {
      stats.duplicatesMerged += 1;
      studentLockById.set(canonicalLockId, preferNewer(studentLockById.get(canonicalLockId)!, cleanLock));
    } else {
      studentLockById.set(canonicalLockId, cleanLock);
    }
  }

  // 2. Students + implicit studentEmail lock check
  const studentsById = new Map<string, SchoolSyncPayload['students'][number]>();
  const studentIdByMatricule = new Map<string, string>();
  const studentIdRemap = new Map<string, string>();
  const rawStudents = Array.isArray(raw.students) ? raw.students : [];
  stats.totalIncoming += rawStudents.length;

  for (const item of rawStudents) {
    if (!item || typeof item !== 'object') {
      reject('Élève invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const id = sanitizeIdSegment(r.id, '');
    const matricule = sanitizeSafeText(r.matricule, 30);
    const nom = sanitizeSafeText(r.nom, 80);
    const prenoms = sanitizeSafeText(r.prenoms, 100);
    const sexe = r.sexe === 'M' || r.sexe === 'F' ? r.sexe : null;
    const ageNum = typeof r.age === 'number' ? Math.round(r.age) : Number(r.age);
    const cycle = isValidCycle(r.cycle) ? r.cycle : null;
    const classe = sanitizeSafeText(r.classe, 40);
    const status = r.status === 'actif' || r.status === 'archive' ? r.status : 'actif';

    if (!id || matricule.length < 2 || !nom || !prenoms || !sexe || !cycle || !classe || !Number.isFinite(ageNum) || ageNum < 3 || ageNum > 30) {
      reject(`Élève rejeté (${matricule || id || 'inconnu'}): champs invalides`);
      continue;
    }

    const stuEmail = sanitizeEmailString(r.studentEmail);
    if (stuEmail) {
      lockedStudentEmails.add(stuEmail);
      const lockId = `stulock_${schoolId}_${safeSafeEmailKeyLocal(stuEmail)}`.slice(0, 250);
      if (!studentLockById.has(lockId)) {
        studentLockById.set(lockId, {
          id: lockId,
          ownerId,
          schoolId,
          studentId: id,
          studentEmail: stuEmail,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }

    const matKey = `${classe.toLowerCase()}::${matricule.toLowerCase()}`;
    const existingMappedId = studentIdByMatricule.get(matKey);
    const finalId = existingMappedId || id;
    if (existingMappedId && existingMappedId !== id) {
      studentIdRemap.set(id, existingMappedId);
    } else {
      studentIdByMatricule.set(matKey, finalId);
    }

    const cleanStudent: SchoolSyncPayload['students'][number] = {
      id: finalId,
      ownerId,
      schoolId,
      matricule,
      nom,
      prenoms,
      sexe,
      age: ageNum,
      cycle,
      classe,
      guardianName: sanitizeSafeText(r.guardianName, 100) || undefined,
      guardianPhone: sanitizeSafeText(r.guardianPhone, 30) || undefined,
      parentEmail: sanitizeEmailString(r.parentEmail) || undefined,
      studentEmail: stuEmail || undefined,
      teacherEmails: sanitizeEmailArray(r.teacherEmails, 25),
      status,
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };

    if (studentsById.has(finalId)) {
      stats.duplicatesMerged += 1;
      studentsById.set(finalId, preferNewer(studentsById.get(finalId)!, cleanStudent));
    } else {
      studentsById.set(finalId, cleanStudent);
    }
  }

  // 3. Classrooms (deduped by lowercase name)
  const classroomsById = new Map<string, SchoolSyncPayload['classrooms'][number]>();
  const classroomIdByName = new Map<string, string>();
  const rawClassrooms = Array.isArray(raw.classrooms) ? raw.classrooms : [];
  stats.totalIncoming += rawClassrooms.length;
  for (const item of rawClassrooms) {
    if (!item || typeof item !== 'object') {
      reject('Classe invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const id = sanitizeIdSegment(r.id, '');
    const name = sanitizeSafeText(r.name, 40);
    const level = sanitizeSafeText(r.level, 30);
    const cycle = isValidCycle(r.cycle) ? r.cycle : null;
    const motif = isValidMotif(r.motif) ? r.motif : 'general';
    const accentColor = sanitizeSafeText(r.accentColor, 30) || '#6d28d9';

    if (!id || !name || !level || !cycle) {
      reject(`Classe rejetée (${name || 'inconnue'})`);
      continue;
    }

    const nameKey = name.toLowerCase();
    const mappedId = classroomIdByName.get(nameKey) || id;
    classroomIdByName.set(nameKey, mappedId);

    const cleanClass: SchoolSyncPayload['classrooms'][number] = {
      id: mappedId,
      ownerId,
      schoolId,
      name,
      level,
      cycle,
      series: sanitizeSafeText(r.series, 40) || undefined,
      motif,
      accentColor,
      room: sanitizeSafeText(r.room, 40) || undefined,
      headTeacher: sanitizeSafeText(r.headTeacher, 80) || undefined,
      headTeacherEmail: sanitizeEmailString(r.headTeacherEmail) || undefined,
      slogan: sanitizeSafeText(r.slogan, 140) || undefined,
      closingDate: sanitizeSafeText(r.closingDate, 20) || undefined,
      teacherEmails: sanitizeEmailArray(r.teacherEmails, 25),
      memberEmails: sanitizeEmailArray(r.memberEmails, 100),
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };

    if (classroomsById.has(mappedId)) {
      stats.duplicatesMerged += 1;
      classroomsById.set(mappedId, preferNewer(classroomsById.get(mappedId)!, cleanClass));
    } else {
      classroomsById.set(mappedId, cleanClass);
    }
  }

  // 4. Subjects (deduped by cycle + normalizeSubjectKey(name))
  const subjectsById = new Map<string, SchoolSyncPayload['subjects'][number]>();
  const subjectIdByKey = new Map<string, string>();
  const subjectIdRemap = new Map<string, string>();
  const rawSubjects = Array.isArray(raw.subjects) ? raw.subjects : [];
  stats.totalIncoming += rawSubjects.length;

  for (const item of rawSubjects) {
    if (!item || typeof item !== 'object') {
      reject('Matière invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const id = sanitizeIdSegment(r.id, '');
    const name = sanitizeSafeText(r.name, 80);
    const cycle = isValidCycle(r.cycle) ? r.cycle : null;
    const coef = typeof r.coef === 'number' ? r.coef : Number(r.coef);
    if (!id || !name || !cycle || !Number.isFinite(coef) || coef < 1 || coef > 10) {
      reject(`Matière rejetée (${name || id})`);
      continue;
    }

    const facultatif = Boolean(r.facultatif);
    const subKey = facultatif
      ? `${cycle}::fac::${name.toLowerCase()}`
      : `${cycle}::${normalizeSubjectKey(name)}`;
    const existingSubId = subjectIdByKey.get(subKey);
    const finalId = existingSubId || id;
    if (existingSubId && existingSubId !== id) {
      subjectIdRemap.set(id, existingSubId);
    } else {
      subjectIdByKey.set(subKey, finalId);
    }

    const cleanSub: SchoolSyncPayload['subjects'][number] = {
      id: finalId,
      ownerId,
      schoolId,
      name,
      cycle,
      coef: Math.round(coef * 100) / 100,
      ...(facultatif ? { facultatif: true } : {}),
      teacherName: sanitizeSafeText(r.teacherName, 80) || undefined,
      memberEmails: sanitizeEmailArray(r.memberEmails, 100),
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };

    if (subjectsById.has(finalId)) {
      stats.duplicatesMerged += 1;
      subjectsById.set(finalId, preferNewer(subjectsById.get(finalId)!, cleanSub));
    } else {
      subjectsById.set(finalId, cleanSub);
    }
  }

  // 5. Memberships (strict anti-escalation against studentLocks + canonical ID mem_<schoolId>_<role>_<emailKey>)
  const membershipsById = new Map<string, SchoolSyncPayload['memberships'][number]>();
  const rawMemberships = Array.isArray(raw.memberships) ? raw.memberships : [];
  stats.totalIncoming += rawMemberships.length;

  for (const item of rawMemberships) {
    if (!item || typeof item !== 'object') {
      reject('Accès membre invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const memberEmail = sanitizeEmailString(r.memberEmail);
    const memberName = sanitizeSafeText(r.memberName, 100);
    const role = isValidMembershipRole(r.role) ? r.role : null;

    if (!memberEmail || memberName.length < 2 || !role) {
      reject(`Rattachement rejeté (${memberEmail || 'inconnu'})`);
      continue;
    }
    if (role !== 'parent' && lockedStudentEmails.has(memberEmail)) {
      reject(`Élévation bloquée : ${memberEmail} est verrouillé comme élève`);
      continue;
    }

    const canonicalId = `mem_${schoolId}_${role}_${safeSafeEmailKeyLocal(memberEmail)}`.slice(0, 250);
    const remappedChildren = sanitizeStringArray(r.childStudentIds, 15, 128).map(
      (cid) => studentIdRemap.get(cid) || cid
    );

    const rawAssignedSubjects = sanitizeStringArray(r.assignedSubjects, 25, 80);
    const assignedSubjectSingle =
      sanitizeSafeText(r.assignedSubject, 80) || rawAssignedSubjects[0] || undefined;
    const normalizedAllowlist =
      role === 'teacher'
        ? expandTeacherSubjectAllowlist(assignedSubjectSingle, rawAssignedSubjects)
        : undefined;

    const cleanMem: SchoolSyncPayload['memberships'][number] = {
      id: canonicalId,
      ownerId,
      schoolId,
      memberEmail,
      memberName,
      role,
      assignedClasses: role === 'teacher' ? sanitizeStringArray(r.assignedClasses, 25, 40) : undefined,
      assignedSubject: role === 'teacher' ? assignedSubjectSingle : undefined,
      assignedSubjects:
        role === 'teacher' && normalizedAllowlist && normalizedAllowlist.length > 0
          ? normalizedAllowlist
          : undefined,
      childStudentIds: role === 'parent' ? Array.from(new Set(remappedChildren)) : undefined,
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };

    if (membershipsById.has(canonicalId)) {
      stats.duplicatesMerged += 1;
      membershipsById.set(canonicalId, preferNewer(membershipsById.get(canonicalId)!, cleanMem));
    } else {
      membershipsById.set(canonicalId, cleanMem);
    }
  }

  // 6. Grades (bounds 0..20, trimester 1..3, EPS/AM excluded from Examens Blancs, deterministic key studentId_subjectId_Ttrimester)
  const gradesById = new Map<string, SchoolSyncPayload['grades'][number]>();
  const rawGrades = Array.isArray(raw.grades) ? raw.grades : [];
  stats.totalIncoming += rawGrades.length;

  for (const item of rawGrades) {
    if (!item || typeof item !== 'object') {
      reject('Note invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const rawStuId = sanitizeIdSegment(r.studentId, '');
    const rawSubId = sanitizeIdSegment(r.subjectId, '');
    const studentId = studentIdRemap.get(rawStuId) || rawStuId;
    const subjectId = subjectIdRemap.get(rawSubId) || rawSubId;
    const classe = sanitizeSafeText(r.classe, 40);
    const subjectName = sanitizeSafeText(r.subjectName, 80);
    const coef = typeof r.coef === 'number' ? r.coef : Number(r.coef);
    const trimesterRaw = typeof r.trimester === 'number' ? Math.round(r.trimester) : Number(r.trimester);
    if (
      !studentId ||
      !subjectId ||
      !classe ||
      !subjectName ||
      !Number.isFinite(coef) ||
      coef < 1 ||
      coef > 10 ||
      (trimesterRaw !== 1 && trimesterRaw !== 2 && trimesterRaw !== 3)
    ) {
      reject(`Note rejetée (${subjectName || subjectId})`);
      continue;
    }

    const int1 = clampGradeScore(r.int1);
    const int2 = clampGradeScore(r.int2);
    const devoir = clampGradeScore(r.devoir);
    const compo = clampGradeScore(r.compo);
    if (
      (r.int1 !== undefined && r.int1 !== null && int1 === undefined) ||
      (r.int2 !== undefined && r.int2 !== null && int2 === undefined) ||
      (r.devoir !== undefined && r.devoir !== null && devoir === undefined) ||
      (r.compo !== undefined && r.compo !== null && compo === undefined)
    ) {
      reject(`Note hors bornes [0..20] (${subjectName})`);
      continue;
    }

    let examBlancMode: 'none' | 'devoir' | 'compo' | undefined =
      r.examBlancMode === 'devoir' || r.examBlancMode === 'compo' || r.examBlancMode === 'none'
        ? r.examBlancMode
        : undefined;
    if (examBlancMode && examBlancMode !== 'none' && isSubjectExcludedFromExamBlanc(subjectName)) {
      examBlancMode = 'none';
    }

    const canonicalGradeId = `${studentId}_${subjectId}_T${trimesterRaw}`.slice(0, 250);
    const cleanGrade: SchoolSyncPayload['grades'][number] = {
      id: canonicalGradeId,
      ownerId,
      schoolId,
      studentId,
      classe,
      subjectId,
      subjectName,
      coef: Math.round(coef * 100) / 100,
      trimester: trimesterRaw,
      int1: int1 ?? null,
      int2: int2 ?? null,
      devoir: devoir ?? null,
      compo: compo ?? null,
      examBlancMode,
      appreciation: sanitizeSafeText(r.appreciation, 200) || undefined,
      parentEmail: sanitizeEmailString(r.parentEmail) || undefined,
      teacherEmails: sanitizeEmailArray(r.teacherEmails, 25),
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };

    if (gradesById.has(canonicalGradeId)) {
      stats.duplicatesMerged += 1;
      gradesById.set(canonicalGradeId, preferNewer(gradesById.get(canonicalGradeId)!, cleanGrade));
    } else {
      gradesById.set(canonicalGradeId, cleanGrade);
    }
  }

  // 7. BulletinRemarks
  const remarksById = new Map<string, SchoolSyncPayload['bulletinRemarks'][number]>();
  const rawRemarks = Array.isArray(raw.bulletinRemarks) ? raw.bulletinRemarks : [];
  stats.totalIncoming += rawRemarks.length;
  for (const item of rawRemarks) {
    if (!item || typeof item !== 'object') {
      reject('Appréciation bulletin invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const rawStuId = sanitizeIdSegment(r.studentId, '');
    const studentId = studentIdRemap.get(rawStuId) || rawStuId;
    const trimester = typeof r.trimester === 'number' ? Math.round(r.trimester) : Number(r.trimester);
    const absences = typeof r.absences === 'number' ? Math.round(r.absences) : Number(r.absences ?? 0);
    if (!studentId || (trimester !== 1 && trimester !== 2 && trimester !== 3) || !Number.isFinite(absences) || absences < 0 || absences > 365) {
      reject('Appréciation bulletin hors bornes');
      continue;
    }
    const canonicalRemarkId = `${studentId}_T${trimester}`.slice(0, 250);
    const cleanRemark: SchoolSyncPayload['bulletinRemarks'][number] = {
      id: canonicalRemarkId,
      ownerId,
      schoolId,
      studentId,
      trimester,
      absences,
      conduite: sanitizeSafeText(r.conduite, 60),
      decision: sanitizeSafeText(r.decision, 80),
      generalRemark: sanitizeSafeText(r.generalRemark, 400),
      parentEmail: sanitizeEmailString(r.parentEmail) || undefined,
      teacherEmails: sanitizeEmailArray(r.teacherEmails, 25),
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };
    if (remarksById.has(canonicalRemarkId)) {
      stats.duplicatesMerged += 1;
      remarksById.set(canonicalRemarkId, preferNewer(remarksById.get(canonicalRemarkId)!, cleanRemark));
    } else {
      remarksById.set(canonicalRemarkId, cleanRemark);
    }
  }

  // 8. TimetableSlots (deduped by classe + day + startTime + endTime)
  const slotsById = new Map<string, SchoolSyncPayload['timetableSlots'][number]>();
  const slotDedupeKeyMap = new Map<string, string>();
  const rawSlots = Array.isArray(raw.timetableSlots) ? raw.timetableSlots : [];
  stats.totalIncoming += rawSlots.length;
  const validDays = new Set<TimetableDay>(['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']);
  const hhmmRe = /^([01]\d|2[0-3]):[0-5]\d$/;

  for (const item of rawSlots) {
    if (!item || typeof item !== 'object') {
      reject('Créneau emploi du temps invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const id = sanitizeIdSegment(r.id, '');
    const classe = sanitizeSafeText(r.classe, 40);
    const day = typeof r.day === 'string' && validDays.has(r.day as TimetableDay) ? (r.day as TimetableDay) : null;
    const startTime = sanitizeSafeText(r.startTime, 5);
    const endTime = sanitizeSafeText(r.endTime, 5);
    const subjectName = sanitizeSafeText(r.subjectName, 80);
    const teacherEmail = sanitizeEmailString(r.teacherEmail);
    const teacherName = sanitizeSafeText(r.teacherName, 100);
    if (!id || !classe || !day || !hhmmRe.test(startTime) || !hhmmRe.test(endTime) || endTime <= startTime || !subjectName || !teacherEmail || !teacherName) {
      reject(`Créneau EDT rejeté (${classe || 'inconnu'})`);
      continue;
    }
    const slotKey = `${classe.toLowerCase()}::${day}::${startTime}::${endTime}`;
    const finalId = slotDedupeKeyMap.get(slotKey) || id;
    slotDedupeKeyMap.set(slotKey, finalId);

    const cleanSlot: SchoolSyncPayload['timetableSlots'][number] = {
      id: finalId,
      ownerId,
      schoolId,
      classe,
      day,
      startTime,
      endTime,
      subjectName,
      teacherEmail,
      teacherName,
      room: sanitizeSafeText(r.room, 40) || undefined,
      teacherEmails: sanitizeEmailArray(r.teacherEmails, 25),
      memberEmails: sanitizeEmailArray(r.memberEmails, 100),
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };
    if (slotsById.has(finalId)) {
      stats.duplicatesMerged += 1;
      slotsById.set(finalId, preferNewer(slotsById.get(finalId)!, cleanSlot));
    } else {
      slotsById.set(finalId, cleanSlot);
    }
  }

  // 9. AttendanceEvents
  const attendanceById = new Map<string, SchoolSyncPayload['attendanceEvents'][number]>();
  const rawAttendance = Array.isArray(raw.attendanceEvents) ? raw.attendanceEvents : [];
  stats.totalIncoming += rawAttendance.length;
  for (const item of rawAttendance) {
    if (!item || typeof item !== 'object') {
      reject('Événement assiduité invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const id = sanitizeIdSegment(r.id, '');
    const rawStuId = sanitizeIdSegment(r.studentId, '');
    const studentId = studentIdRemap.get(rawStuId) || rawStuId;
    const studentName = sanitizeSafeText(r.studentName, 120);
    const classe = sanitizeSafeText(r.classe, 40);
    const trimester = typeof r.trimester === 'number' ? Math.round(r.trimester) : Number(r.trimester);
    const type = r.type === 'absence' || r.type === 'retard' ? r.type : null;
    const hours = typeof r.hours === 'number' ? Math.round(r.hours) : Number(r.hours ?? 0);
    const subjectName = sanitizeSafeText(r.subjectName, 80);
    const teacherEmail = sanitizeEmailString(r.teacherEmail);
    const teacherName = sanitizeSafeText(r.teacherName, 100);
    const dateIso = sanitizeSafeText(r.dateIso, 20);
    if (!id || !studentId || !studentName || !classe || (trimester !== 1 && trimester !== 2 && trimester !== 3) || !type || !Number.isFinite(hours) || hours < 0 || hours > 24 || !subjectName || !teacherEmail || !teacherName || dateIso.length < 8) {
      reject('Événement assiduité hors schéma');
      continue;
    }
    const cleanAtt: SchoolSyncPayload['attendanceEvents'][number] = {
      id,
      ownerId,
      schoolId,
      studentId,
      studentName,
      classe,
      trimester,
      type,
      hours,
      subjectName,
      teacherEmail,
      teacherName,
      dateIso,
      justified: Boolean(r.justified),
      note: sanitizeSafeText(r.note, 240) || undefined,
      parentEmail: sanitizeEmailString(r.parentEmail) || undefined,
      teacherEmails: sanitizeEmailArray(r.teacherEmails, 25),
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };
    if (attendanceById.has(id)) {
      stats.duplicatesMerged += 1;
      attendanceById.set(id, preferNewer(attendanceById.get(id)!, cleanAtt));
    } else {
      attendanceById.set(id, cleanAtt);
    }
  }

  // 10. PeriodLocks (canonical ID plock_<schoolId>_<slug>_T<trimester>)
  const periodLocksById = new Map<string, SchoolSyncPayload['periodLocks'][number]>();
  const rawPeriodLocks = Array.isArray(raw.periodLocks) ? raw.periodLocks : [];
  stats.totalIncoming += rawPeriodLocks.length;
  for (const item of rawPeriodLocks) {
    if (!item || typeof item !== 'object') {
      reject('Verrou de période invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const cycle = isValidCycle(r.cycle) ? r.cycle : null;
    const trimester = typeof r.trimester === 'number' ? Math.round(r.trimester) : Number(r.trimester);
    const lockedByEmail = sanitizeEmailString(r.lockedByEmail);
    const lockedByName = sanitizeSafeText(r.lockedByName, 100);
    const lockedAtIso = sanitizeSafeText(r.lockedAtIso, 40) || nowIso;
    if (!cycle || (trimester !== 1 && trimester !== 2 && trimester !== 3) || !lockedByEmail || !lockedByName) {
      reject('Verrou de période incomplet');
      continue;
    }
    const canonicalLockId = getPeriodLockDocId(schoolId, cycle, trimester);
    const cleanLock: SchoolSyncPayload['periodLocks'][number] = {
      id: canonicalLockId,
      ownerId,
      schoolId,
      cycle,
      trimester,
      locked: Boolean(r.locked),
      lockedByEmail,
      lockedByName,
      lockedAtIso,
      memberEmails: sanitizeEmailArray(r.memberEmails, 100),
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };
    if (periodLocksById.has(canonicalLockId)) {
      stats.duplicatesMerged += 1;
      periodLocksById.set(canonicalLockId, preferNewer(periodLocksById.get(canonicalLockId)!, cleanLock));
    } else {
      periodLocksById.set(canonicalLockId, cleanLock);
    }
  }

  // 11. AcademicArchives
  const archivesById = new Map<string, SchoolSyncPayload['academicArchives'][number]>();
  const rawArchives = Array.isArray(raw.academicArchives) ? raw.academicArchives : [];
  stats.totalIncoming += rawArchives.length;
  for (const item of rawArchives) {
    if (!item || typeof item !== 'object') {
      reject('Archive annuelle invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const id = sanitizeIdSegment(r.id, '');
    const yr = sanitizeSafeText(r.academicYear, 20);
    const closedAtIso = sanitizeSafeText(r.closedAtIso, 40);
    const closedByEmail = sanitizeEmailString(r.closedByEmail);
    const closedByName = sanitizeSafeText(r.closedByName, 100);
    if (!id || yr.length < 4 || closedAtIso.length < 4 || !closedByEmail || !closedByName) {
      reject('Archive annuelle incomplète');
      continue;
    }
    const rawSummaries = Array.isArray(r.classSummaries) ? r.classSummaries.slice(0, 100) : [];
    const classSummaries = rawSummaries
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s) => ({
        classe: sanitizeSafeText(s.classe, 40) || 'Classe',
        cycle: isValidCycle(s.cycle) ? s.cycle : ('Collège' as CycleType),
        effectif: Math.max(0, Math.min(5000, Math.round(Number(s.effectif) || 0))),
        average:
          s.average === null || s.average === undefined
            ? null
            : Math.max(0, Math.min(20, Math.round(Number(s.average) * 100) / 100)),
      }));
    const rawRecords = Array.isArray(r.studentRecords) ? r.studentRecords.slice(0, 3000) : [];
    const studentRecords = rawRecords
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s) => {
        const dec =
          s.decision === 'promote' || s.decision === 'repeat' || s.decision === 'graduate' || s.decision === 'withdraw'
            ? s.decision
            : 'promote';
        return {
          studentId: sanitizeIdSegment(s.studentId, 'stu'),
          matricule: sanitizeSafeText(s.matricule, 30),
          fullName: sanitizeSafeText(s.fullName, 140),
          classe: sanitizeSafeText(s.classe, 40),
          cycle: isValidCycle(s.cycle) ? s.cycle : ('Collège' as CycleType),
          sexe: (s.sexe === 'F' ? 'F' : 'M') as 'M' | 'F',
          annualAverage:
            s.annualAverage === null || s.annualAverage === undefined
              ? null
              : Math.max(0, Math.min(20, Math.round(Number(s.annualAverage) * 100) / 100)),
          decision: dec as 'promote' | 'repeat' | 'graduate' | 'withdraw',
          nextClasse: sanitizeSafeText(s.nextClasse, 60),
        };
      });

    archivesById.set(id, {
      id,
      ownerId,
      schoolId,
      academicYear: yr,
      closedAtIso,
      endOfYearDate: sanitizeSafeText(r.endOfYearDate, 20) || undefined,
      closedByEmail,
      closedByName,
      totalStudents: Math.max(0, Math.min(5000, Math.round(Number(r.totalStudents) || 0))),
      promotedCount: Math.max(0, Math.min(5000, Math.round(Number(r.promotedCount) || 0))),
      repeatedCount: Math.max(0, Math.min(5000, Math.round(Number(r.repeatedCount) || 0))),
      graduatedCount: Math.max(0, Math.min(5000, Math.round(Number(r.graduatedCount) || 0))),
      withdrawnCount: Math.max(0, Math.min(5000, Math.round(Number(r.withdrawnCount) || 0))),
      classSummaries,
      studentRecords,
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
    });
  }

  // 12. Messages
  const messagesById = new Map<string, SchoolSyncPayload['messages'][number]>();
  const rawMessages = Array.isArray(raw.messages) ? raw.messages : [];
  stats.totalIncoming += rawMessages.length;
  for (const item of rawMessages) {
    if (!item || typeof item !== 'object') {
      reject('Message invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const id = sanitizeIdSegment(r.id, '');
    const senderUid = sanitizeIdSegment(r.senderUid || ownerId, ownerId);
    const senderEmail = sanitizeEmailString(r.senderEmail);
    const senderName = sanitizeSafeText(r.senderName, 100);
    const senderRole = isValidRole(r.senderRole) ? r.senderRole : null;
    const recipientEmail = sanitizeEmailString(r.recipientEmail);
    const recipientName = sanitizeSafeText(r.recipientName, 100);
    const subject = sanitizeSafeText(r.subject, 140);
    const body = sanitizeSafeText(r.body, 2000);
    if (!id || !senderEmail || !senderName || !senderRole || !recipientEmail || !recipientName || !subject || !body) {
      reject('Message incomplet');
      continue;
    }
    const cleanMsg: SchoolSyncPayload['messages'][number] = {
      id,
      ownerId,
      schoolId,
      senderId: sanitizeIdSegment(r.senderId || senderUid, senderUid),
      senderUid,
      senderEmail,
      senderName,
      senderRole,
      recipientEmail,
      recipientName,
      studentId: r.studentId ? (studentIdRemap.get(String(r.studentId)) || sanitizeIdSegment(r.studentId, '')) : undefined,
      studentName: sanitizeSafeText(r.studentName, 120) || undefined,
      classe: sanitizeSafeText(r.classe, 40) || undefined,
      subject,
      body,
      read: Boolean(r.read),
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };
    if (messagesById.has(id)) {
      stats.duplicatesMerged += 1;
      messagesById.set(id, preferNewer(messagesById.get(id)!, cleanMsg));
    } else {
      messagesById.set(id, cleanMsg);
    }
  }

  // 13. Notifications
  const notificationsById = new Map<string, SchoolSyncPayload['notifications'][number]>();
  const rawNotifications = Array.isArray(raw.notifications) ? raw.notifications : [];
  stats.totalIncoming += rawNotifications.length;
  for (const item of rawNotifications) {
    if (!item || typeof item !== 'object') {
      reject('Notification invalide');
      continue;
    }
    const r = item as Record<string, unknown>;
    const id = sanitizeIdSegment(r.id, '');
    const type =
      r.type === 'grade' || r.type === 'absence' || r.type === 'announcement' || r.type === 'timetable'
        ? r.type
        : null;
    const title = sanitizeSafeText(r.title, 140);
    const message = sanitizeSafeText(r.message, 600);
    const createdByEmail = sanitizeEmailString(r.createdByEmail);
    const createdByName = sanitizeSafeText(r.createdByName, 100);
    if (!id || !type || !title || !message || !createdByEmail || !createdByName) {
      reject('Notification incomplète');
      continue;
    }
    const cleanNotif: SchoolSyncPayload['notifications'][number] = {
      id,
      ownerId,
      schoolId,
      authorId: sanitizeIdSegment(r.authorId || ownerId, ownerId),
      type,
      title,
      message,
      targetClasse: sanitizeSafeText(r.targetClasse, 40) || undefined,
      studentId: r.studentId ? (studentIdRemap.get(String(r.studentId)) || sanitizeIdSegment(r.studentId, '')) : undefined,
      audienceEmails: sanitizeEmailArray(r.audienceEmails, 100),
      dismissedByEmails: sanitizeEmailArray(r.dismissedByEmails, 100),
      createdByEmail,
      createdByName,
      createdByRole: isValidRole(r.createdByRole) ? r.createdByRole : undefined,
      read: Boolean(r.read),
      expiresAt: r.expiresAt ? toIsoStringSafe(r.expiresAt, nowIso) : null,
      createdAt: toIsoStringSafe(r.createdAt, nowIso),
      updatedAt: toIsoStringSafe(r.updatedAt, nowIso),
    };
    if (notificationsById.has(id)) {
      stats.duplicatesMerged += 1;
      notificationsById.set(id, preferNewer(notificationsById.get(id)!, cleanNotif));
    } else {
      notificationsById.set(id, cleanNotif);
    }
  }

  const cleanPayload: SchoolSyncPayload = {
    school: sanitizedSchool,
    classrooms: Array.from(classroomsById.values()),
    memberships: Array.from(membershipsById.values()),
    students: Array.from(studentsById.values()),
    studentLocks: Array.from(studentLockById.values()),
    subjects: Array.from(subjectsById.values()),
    grades: Array.from(gradesById.values()),
    bulletinRemarks: Array.from(remarksById.values()),
    timetableSlots: Array.from(slotsById.values()),
    attendanceEvents: Array.from(attendanceById.values()),
    periodLocks: Array.from(periodLocksById.values()),
    academicArchives: Array.from(archivesById.values()),
    messages: Array.from(messagesById.values()),
    notifications: Array.from(notificationsById.values()),
  };

  stats.createdOrUpdated =
    cleanPayload.classrooms.length +
    cleanPayload.memberships.length +
    cleanPayload.students.length +
    cleanPayload.studentLocks.length +
    cleanPayload.subjects.length +
    cleanPayload.grades.length +
    cleanPayload.bulletinRemarks.length +
    cleanPayload.timetableSlots.length +
    cleanPayload.attendanceEvents.length +
    cleanPayload.periodLocks.length +
    cleanPayload.academicArchives.length +
    cleanPayload.messages.length +
    cleanPayload.notifications.length;

  return { valid: true, payload: cleanPayload, stats };
}

export function computeBundleCounts(payload: SchoolSyncPayload): SyncCollectionCounts {
  return {
    classrooms: payload.classrooms.length,
    memberships: payload.memberships.length,
    students: payload.students.length,
    studentLocks: payload.studentLocks.length,
    subjects: payload.subjects.length,
    grades: payload.grades.length,
    bulletinRemarks: payload.bulletinRemarks.length,
    timetableSlots: payload.timetableSlots.length,
    attendanceEvents: payload.attendanceEvents.length,
    periodLocks: payload.periodLocks.length,
    academicArchives: payload.academicArchives.length,
    messages: payload.messages.length,
    notifications: payload.notifications.length,
  };
}

export function buildSignedSyncBundle(params: {
  rawPayload: SchoolSyncPayload;
  direction: SyncDirection;
  exportedByEmail: string;
  integrityKey: string;
  signatureMode?: 'hmac-sha256' | 'sha256-code';
}): SchoolSyncBundle {
  const checked = sanitizeAndDedupeSyncPayload(params.rawPayload);
  if (!checked.valid || !checked.payload) {
    throw new Error(checked.error || 'Données invalides pour l’exportation du paquet signé.');
  }

  const cleanKey = (params.integrityKey || '').trim();
  if (cleanKey.length < 6) {
    throw new Error('La clé / le code de signature doit contenir au moins 6 caractères.');
  }

  const payload = checked.payload;
  const exportedAt = new Date().toISOString();
  const payloadHash = sha256Hex(canonicalJson(payload));
  const signingEnvelope = `${payload.school.id}|${params.direction}|${exportedAt}|${payloadHash}`;
  const signature = hmacSha256Hex(cleanKey, signingEnvelope);

  return {
    formatVersion: 1,
    app: 'Schoolaria',
    schoolId: payload.school.id,
    schoolName: payload.school.schoolName,
    direction: params.direction,
    exportedAt,
    exportedByEmail: sanitizeEmailString(params.exportedByEmail) || payload.school.ownerEmail || 'director@schoolaria.local',
    signatureMode: params.signatureMode ?? 'sha256-code',
    payloadHash,
    signature,
    counts: computeBundleCounts(payload),
    payload,
  };
}

export function verifyAndSanitizeSyncBundle(params: {
  rawBundle: unknown;
  integrityKey: string;
  expectedDirection?: SyncDirection;
  targetSchoolId?: string;
  targetOwnerId?: string;
  targetServerMode?: SchoolServerMode;
}): VerifiedBundleResult {
  const { rawBundle, integrityKey, expectedDirection } = params;
  if (!rawBundle || typeof rawBundle !== 'object' || Array.isArray(rawBundle)) {
    return { valid: false, error: 'Format de paquet invalide (objet JSON attendu).', payloadHash: '' };
  }
  if (hasPrototypePollutionKeys(rawBundle)) {
    return {
      valid: false,
      error: 'Sécurité : clés de prototype ou secrets non autorisés détectés dans le paquet.',
      payloadHash: '',
    };
  }

  const bundle = rawBundle as Record<string, unknown>;
  if (bundle.formatVersion !== 1 || bundle.app !== 'Schoolaria') {
    return { valid: false, error: 'Version ou entête de paquet Schoolaria incompatible.', payloadHash: '' };
  }
  if (expectedDirection && bundle.direction !== expectedDirection) {
    return { valid: false, error: 'Sens de synchronisation du paquet incohérent.', payloadHash: '' };
  }
  const cleanKey = (integrityKey || '').trim();
  if (cleanKey.length < 6) {
    return { valid: false, error: 'Code de vérification / clé d’intégrité manquant ou trop court.', payloadHash: '' };
  }

  // First compute hash on canonical raw payload exactly as exported, then sanitize & dedupe
  if (!bundle.payload || typeof bundle.payload !== 'object') {
    return { valid: false, error: 'Charge utile absente du paquet.', payloadHash: '' };
  }

  const rawPayloadHash = sha256Hex(canonicalJson(bundle.payload));
  const declaredHash = typeof bundle.payloadHash === 'string' ? bundle.payloadHash : '';
  if (!timingSafeHexEqual(rawPayloadHash, declaredHash)) {
    return {
      valid: false,
      error: 'Intégrité compromise : l’empreinte SHA-256 du paquet ne correspond pas (fichier modifié ou corrompu).',
      payloadHash: rawPayloadHash,
    };
  }

  const schoolIdStr = typeof bundle.schoolId === 'string' ? bundle.schoolId : '';
  const directionStr = typeof bundle.direction === 'string' ? bundle.direction : '';
  const exportedAtStr = typeof bundle.exportedAt === 'string' ? bundle.exportedAt : '';
  const declaredSig = typeof bundle.signature === 'string' ? bundle.signature : '';

  const expectedSig = hmacSha256Hex(
    cleanKey,
    `${schoolIdStr}|${directionStr}|${exportedAtStr}|${rawPayloadHash}`
  );
  if (!timingSafeHexEqual(expectedSig, declaredSig)) {
    return {
      valid: false,
      error: 'Signature HMAC invalide : vérifiez le code de transfert ou l’authenticité du paquet.',
      payloadHash: rawPayloadHash,
    };
  }

  const sanitized = sanitizeAndDedupeSyncPayload(bundle.payload, {
    targetSchoolId: params.targetSchoolId,
    targetOwnerId: params.targetOwnerId,
    targetServerMode: params.targetServerMode,
  });
  if (!sanitized.valid || !sanitized.payload) {
    return {
      valid: false,
      error: sanitized.error || 'Échec de validation stricte du schéma.',
      payloadHash: rawPayloadHash,
      stats: sanitized.stats,
    };
  }

  return {
    valid: true,
    payload: sanitized.payload,
    stats: sanitized.stats,
    payloadHash: rawPayloadHash,
  };
}
