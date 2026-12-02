import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  DEFAULT_SUBJECTS_BY_CYCLE,
  doesTeacherMatchSubject,
  expandTeacherSubjectAllowlist,
  getCycleForClass,
  getISOWeekKey,
  getPeriodLockDocId,
  isExamClass,
  isSubjectExcludedFromExamBlanc,
} from '../types/school.ts';
import type {
  AcademicArchive,
  AttendanceEvent,
  AuditLogCategory,
  AuditLogEntry,
  AuditLogSeverity,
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
  Student,
  StudentArchiveSummary,
  StudentLock,
  Subject,
  TimetableDay,
  TimetableSlot,
  UserRole,
  WorkspaceOption,
} from '../types/school.ts';
import { resolveIdentifierToAuthEmail } from '../lib/phoneAuth.ts';
import {
  canNotifyParentsForRole,
  canSendMessageToRole,
} from '../lib/rolePermissions.ts';
import { normalizeSchoolTheme } from '../lib/schoolTheme.ts';
import type { SchoolUniformTheme } from '../lib/schoolTheme.ts';
import { detectTimetableConflicts } from '../lib/timetableUtils.ts';
import {
  buildSignedSyncBundle,
  sanitizeAndDedupeSyncPayload,
  verifyAndSanitizeSyncBundle,
} from '../lib/syncBundle.ts';
import type {
  SchoolSyncBundle,
  SchoolSyncPayload,
  SyncDirection,
  SyncMergeStats,
} from '../lib/syncBundle.ts';

export interface LocalUserRecord {
  uid: string;
  email: string;
  displayName: string;
  salt: string;
  passwordHash: string;
  mustChangePassword?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSessionUser {
  uid: string;
  email: string;
  displayName: string;
}

export interface LocalSchoolDatabase extends SchoolSyncPayload {
  auditLogs: AuditLogEntry[];
}

export type LocalMutationAction =
  | { type: 'updateSchoolProfile'; data: Partial<SchoolProfile> }
  | { type: 'updateSchoolTheme'; theme: SchoolUniformTheme }
  | { type: 'saveClassroom'; data: Partial<Classroom> & { id?: string } }
  | { type: 'deleteClassroom'; classroomId: string }
  | { type: 'saveMembership'; data: Partial<Membership> & { id?: string; memberEmail: string; memberName: string; role: MembershipRole } }
  | { type: 'deleteMembership'; membershipId: string }
  | { type: 'saveStudent'; data: Partial<Student> & { id?: string } }
  | { type: 'updateStudentClass'; studentId: string; newClasse: string; newCycle?: CycleType }
  | { type: 'deleteStudent'; studentId: string }
  | { type: 'saveSubject'; data: Partial<Subject> & { id?: string; name: string; cycle: CycleType; coef: number; facultatif?: boolean } }
  | { type: 'deleteSubject'; subjectId: string }
  | { type: 'saveGrade'; data: Omit<GradeRecord, 'id' | 'ownerId' | 'schoolId' | 'createdAt' | 'updatedAt'> & { id?: string } }
  | { type: 'saveBulletinRemark'; data: Omit<BulletinRemark, 'id' | 'ownerId' | 'schoolId' | 'createdAt' | 'updatedAt'> }
  | { type: 'saveTimetableSlot'; data: Omit<TimetableSlot, 'id' | 'ownerId' | 'schoolId' | 'createdAt' | 'updatedAt'> & { id?: string } }
  | { type: 'deleteTimetableSlot'; slotId: string }
  | { type: 'saveAttendanceEvent'; data: Omit<AttendanceEvent, 'id' | 'ownerId' | 'schoolId' | 'createdAt' | 'updatedAt'> }
  | { type: 'justifyAttendanceEvent'; eventId: string; justified: boolean }
  | { type: 'deleteAttendanceEvent'; eventId: string }
  | { type: 'setPeriodLock'; cycle: CycleType; trimester: 1 | 2 | 3; locked: boolean }
  | { type: 'sendMessage'; data: { recipientEmail: string; recipientName: string; recipientRole?: UserRole; studentId?: string; studentName?: string; classe?: string; subject: string; body: string } }
  | { type: 'markMessageRead'; messageId: string }
  | { type: 'deleteMessage'; messageId: string }
  | { type: 'createNotification'; data: { type: NotificationItem['type']; title: string; message: string; targetClasse?: string; studentId?: string; audienceEmails: string[]; expiresAtIso?: string | null } }
  | { type: 'markNotificationRead'; notificationId: string }
  | { type: 'dismissNotification'; notificationId: string }
  | { type: 'deleteNotification'; notificationId: string }
  | {
      type: 'academicYearTransition';
      newAcademicYear: string;
      endOfYearDate?: string;
      studentDecisions: Array<{
        studentId: string;
        decision: 'promote' | 'repeat' | 'graduate' | 'withdraw';
        nextClasse: string;
        nextCycle: CycleType;
        annualAverage: number | null;
      }>;
      archiveSummary: Omit<AcademicArchive, 'id' | 'ownerId' | 'schoolId' | 'createdAt'>;
    };

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RUNTIME_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getHmacSecret(): string {
  const fromEnv = (process.env.SCHOOLARIA_LOCAL_SECRET || '').trim();
  return fromEnv.length >= 16 ? fromEnv : RUNTIME_EPHEMERAL_SECRET;
}

export function getLocalDataBaseDir(): string {
  const override = (process.env.SCHOOLARIA_LOCAL_DATA_DIR || '').trim();
  return override ? path.resolve(override) : path.resolve(process.cwd(), 'data', 'local-schools');
}

function ensureConfinement(baseDir: string, targetPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Chemin d’accès local refusé (hors répertoire confiné).');
  }
  return resolvedTarget;
}

function assertSafeId(raw: string, label = 'identifiant'): string {
  if (!raw || !VALID_ID_RE.test(raw)) {
    throw new Error(`${label} invalide.`);
  }
  return raw;
}

function normalizeEmailLocal(raw?: string | null): string {
  const clean = (raw ?? '').trim();
  if (!clean) return '';
  const resolved = resolveIdentifierToAuthEmail(clean);
  return (resolved.authEmail || clean.toLowerCase()).slice(0, 120);
}

function safeEmailKeyLocal(email: string): string {
  return normalizeEmailLocal(email).replace(/[^a-z0-9_-]/g, '_');
}

function ensureDirs(): { baseDir: string; schoolsDir: string; backupsDir: string } {
  const baseDir = getLocalDataBaseDir();
  const schoolsDir = ensureConfinement(baseDir, path.join(baseDir, 'schools'));
  const backupsDir = ensureConfinement(baseDir, path.join(baseDir, 'backups'));
  fs.mkdirSync(schoolsDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });
  return { baseDir, schoolsDir, backupsDir };
}

function atomicWriteJson(targetPath: string, data: unknown): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpName = `.tmp_${process.pid}_${crypto.randomBytes(6).toString('hex')}.json`;
  const tmpPath = path.join(dir, tmpName);
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

function readJsonIfExists<T>(targetPath: string, fallback: T): T {
  try {
    if (!fs.existsSync(targetPath)) return fallback;
    const raw = fs.readFileSync(targetPath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ---------- Password Hashing & Stateless Signed Bearer Tokens ----------

export function hashLocalPassword(password: string, existingSalt?: string): { salt: string; passwordHash: string } {
  if (!password || password.length < 6) {
    throw new Error('Le mot de passe local doit contenir au moins 6 caractères.');
  }
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, passwordHash: derived };
}

export function verifyLocalPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!password || !salt || !expectedHash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function issueLocalSessionToken(user: LocalSessionUser, ttlSeconds = 86400): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payloadObj = {
    uid: user.uid,
    email: normalizeEmailLocal(user.email),
    displayName: user.displayName,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getHmacSecret())
    .update(payloadB64)
    .digest('base64url');
  return `scl_${payloadB64}.${sig}`;
}

export function verifyLocalSessionToken(token: string): LocalSessionUser {
  if (!token || !token.startsWith('scl_')) {
    throw new Error('Jeton de session Serveur Scolaire invalide.');
  }
  const raw = token.slice(4);
  const parts = raw.split('.');
  if (parts.length !== 2) {
    throw new Error('Format de jeton local invalide.');
  }
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getHmacSecret())
    .update(payloadB64)
    .digest();
  const actualSig = Buffer.from(sigB64, 'base64url');
  if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
    throw new Error('Signature de session Serveur Scolaire invalide.');
  }
  const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    uid?: string;
    email?: string;
    displayName?: string;
    exp?: number;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  if (!parsed.uid || !parsed.email || typeof parsed.exp !== 'number' || parsed.exp <= nowSec) {
    throw new Error('Session locale expirée. Veuillez vous reconnecter.');
  }
  return {
    uid: parsed.uid,
    email: normalizeEmailLocal(parsed.email),
    displayName: parsed.displayName || parsed.email,
  };
}

// ---------- Accounts Repository ----------

interface AccountsFile {
  accounts: Record<string, LocalUserRecord>;
}

function getAccountsPath(): string {
  const { baseDir } = ensureDirs();
  return ensureConfinement(baseDir, path.join(baseDir, 'accounts.json'));
}

function loadAccounts(): AccountsFile {
  return readJsonIfExists<AccountsFile>(getAccountsPath(), { accounts: {} });
}

function saveAccounts(file: AccountsFile): void {
  atomicWriteJson(getAccountsPath(), file);
}

export function upsertLocalUserAccount(params: {
  emailOrPhone: string;
  password: string;
  displayName: string;
  mustChangePassword?: boolean;
}): LocalSessionUser {
  const email = normalizeEmailLocal(params.emailOrPhone);
  if (!email || !email.includes('@')) {
    throw new Error('Identifiant (e-mail ou téléphone) invalide.');
  }
  const file = loadAccounts();
  const existing = file.accounts[email];
  const { salt, passwordHash } = hashLocalPassword(params.password);
  const nowIso = new Date().toISOString();
  const uid = existing?.uid || `loc_${safeEmailKeyLocal(email)}`.slice(0, 120);
  const record: LocalUserRecord = {
    uid,
    email,
    displayName: (params.displayName || existing?.displayName || email).trim().slice(0, 100),
    salt,
    passwordHash,
    mustChangePassword: params.mustChangePassword ?? false,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
  file.accounts[email] = record;
  saveAccounts(file);
  return { uid: record.uid, email: record.email, displayName: record.displayName };
}

export function authenticateLocalUser(emailOrPhone: string, password: string): {
  user: LocalSessionUser;
  token: string;
} {
  const email = normalizeEmailLocal(emailOrPhone);
  if (!email) {
    throw new Error('Identifiant requis.');
  }
  const file = loadAccounts();
  const rec = file.accounts[email];
  if (!rec || !verifyLocalPassword(password, rec.salt, rec.passwordHash)) {
    throw new Error('Identifiant ou mot de passe Serveur Scolaire incorrect.');
  }
  const user: LocalSessionUser = {
    uid: rec.uid,
    email: rec.email,
    displayName: rec.displayName,
  };
  return { user, token: issueLocalSessionToken(user) };
}

// ---------- Local School Storage ----------

function getSchoolFilePath(schoolId: string): string {
  const safeId = assertSafeId(schoolId, 'Identifiant établissement');
  const { baseDir, schoolsDir } = ensureDirs();
  return ensureConfinement(baseDir, path.join(schoolsDir, `${safeId}.json`));
}

export function loadLocalSchool(schoolId: string): LocalSchoolDatabase | null {
  const targetPath = getSchoolFilePath(schoolId);
  if (!fs.existsSync(targetPath)) return null;
  return readJsonIfExists<LocalSchoolDatabase | null>(targetPath, null);
}

export function saveLocalSchool(db: LocalSchoolDatabase): void {
  const targetPath = getSchoolFilePath(db.school.id);
  atomicWriteJson(targetPath, db);
}

function createBackupSnapshot(schoolId: string, db: LocalSchoolDatabase): void {
  const { baseDir, backupsDir } = ensureDirs();
  const safeId = assertSafeId(schoolId, 'Identifiant établissement');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = ensureConfinement(baseDir, path.join(backupsDir, `${safeId}_${stamp}.json`));
  atomicWriteJson(backupPath, db);
  try {
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith(`${safeId}_`) && f.endsWith('.json'))
      .sort()
      .reverse();
    for (const stale of files.slice(10)) {
      const p = ensureConfinement(backupsDir, path.join(backupsDir, stale));
      fs.unlinkSync(p);
    }
  } catch {
    // Non-fatal backup cleanup
  }
}

export function listAllLocalSchools(): LocalSchoolDatabase[] {
  const { schoolsDir } = ensureDirs();
  try {
    const files = fs.readdirSync(schoolsDir).filter((f) => f.endsWith('.json'));
    const result: LocalSchoolDatabase[] = [];
    for (const f of files) {
      const p = ensureConfinement(schoolsDir, path.join(schoolsDir, f));
      const parsed = readJsonIfExists<LocalSchoolDatabase | null>(p, null);
      if (parsed?.school?.id) {
        result.push(parsed);
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function getLanServerUrls(port: number): {
  primaryUrl: string;
  lanUrls: string[];
  localhostUrl: string;
} {
  const ifaces = os.networkInterfaces();
  const lanIps: string[] = [];
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal && addr.address) {
        lanIps.push(addr.address);
      }
    }
  }
  const uniqueIps = Array.from(new Set(lanIps));
  const lanUrls = uniqueIps.map((ip) => `http://${ip}:${port}`);
  const localhostUrl = `http://localhost:${port}`;
  return {
    primaryUrl: lanUrls[0] || localhostUrl,
    lanUrls,
    localhostUrl,
  };
}

// ---------- Role & RBAC Resolution ----------

export function resolveLocalUserRoles(
  db: LocalSchoolDatabase,
  user: LocalSessionUser
): {
  roles: UserRole[];
  isDirector: boolean;
  isLockedStudent: boolean;
  memberships: Membership[];
} {
  const email = normalizeEmailLocal(user.email);
  const isDirector =
    db.school.ownerId === user.uid ||
    (Boolean(db.school.ownerEmail) && normalizeEmailLocal(db.school.ownerEmail) === email);

  const isLockedStudent = db.studentLocks.some(
    (l) => normalizeEmailLocal(l.studentEmail) === email
  );

  const userMemberships = db.memberships.filter(
    (m) => normalizeEmailLocal(m.memberEmail) === email
  ) as Membership[];

  const rolesSet = new Set<UserRole>();
  if (isDirector) rolesSet.add('admin');

  for (const m of userMemberships) {
    if (m.role !== 'parent' && isLockedStudent) continue;
    rolesSet.add(m.role);
  }

  if (
    !isLockedStudent &&
    Array.isArray(db.school.censeurEmails) &&
    db.school.censeurEmails.some((e) => normalizeEmailLocal(e) === email)
  ) {
    rolesSet.add('censeur');
  }

  if (db.students.some((s) => normalizeEmailLocal(s.parentEmail) === email)) {
    rolesSet.add('parent');
  }

  return {
    roles: Array.from(rolesSet),
    isDirector,
    isLockedStudent,
    memberships: userMemberships,
  };
}

export function discoverLocalWorkspaces(user: LocalSessionUser): WorkspaceOption[] {
  const options: WorkspaceOption[] = [];
  const schools = listAllLocalSchools();

  for (const db of schools) {
    const resolved = resolveLocalUserRoles(db, user);
    const seen = new Set<string>();
    for (const role of resolved.roles) {
      const key = `${db.school.id}:${role}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const mem = resolved.memberships.find((m) => m.role === role) || null;
      options.push({
        key,
        school: db.school as SchoolProfile,
        role,
        membership: mem,
        studentLocked: role !== 'admin' && role !== 'parent' ? resolved.isLockedStudent : false,
      });
    }
  }
  return options;
}

export function createLocalSchoolWithDirector(params: {
  directorEmailOrPhone: string;
  directorName: string;
  password: string;
  schoolData: {
    schoolName: string;
    academicYear: string;
    endOfYearDate?: string;
    motto?: string;
    phone?: string;
    email?: string;
    address?: string;
    city?: string;
    registrationCode?: string;
    theme?: SchoolUniformTheme;
    showFacultativeOnBulletin?: boolean;
    localServerUrl?: string;
  };
}): {
  user: LocalSessionUser;
  token: string;
  school: SchoolProfile;
} {
  const schoolName = (params.schoolData.schoolName || '').trim();
  const academicYear = (params.schoolData.academicYear || '').trim();
  const directorName = (params.directorName || '').trim();
  if (schoolName.length < 2 || directorName.length < 2 || academicYear.length < 4) {
    throw new Error('Nom d’école, nom du directeur et année scolaire valides requis.');
  }

  const user = upsertLocalUserAccount({
    emailOrPhone: params.directorEmailOrPhone,
    password: params.password,
    displayName: directorName,
  });

  const slugName = schoolName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const schoolId = `${user.uid}_sch_${slugName || 'ecole'}_${crypto.randomBytes(3).toString('hex')}`.slice(0, 110);
  const nowIso = new Date().toISOString();

  const subjects: SchoolSyncPayload['subjects'] = [];
  (['Collège', 'Lycée'] as const).forEach((cycle) => {
    DEFAULT_SUBJECTS_BY_CYCLE[cycle].forEach((sub, idx) => {
      const prefix = cycle === 'Collège' ? 'col' : 'lyc';
      subjects.push({
        id: `sub_${schoolId}_${prefix}_${idx + 1}`,
        ownerId: user.uid,
        schoolId,
        name: sub.name,
        cycle,
        coef: sub.coef,
        memberEmails: [user.email],
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    });
  });

  const school: SchoolSyncPayload['school'] = {
    id: schoolId,
    ownerId: user.uid,
    schoolName,
    adminName: directorName,
    academicYear,
    endOfYearDate: params.schoolData.endOfYearDate?.trim() || undefined,
    motto: params.schoolData.motto?.trim() || undefined,
    phone: params.schoolData.phone?.trim() || undefined,
    email: normalizeEmailLocal(params.schoolData.email) || user.email,
    address: params.schoolData.address?.trim() || undefined,
    city: params.schoolData.city?.trim() || undefined,
    registrationCode: params.schoolData.registrationCode?.trim() || undefined,
    theme: normalizeSchoolTheme(params.schoolData.theme),
    showFacultativeOnBulletin:
      typeof params.schoolData.showFacultativeOnBulletin === 'boolean'
        ? params.schoolData.showFacultativeOnBulletin
        : undefined,
    serverMode: 'school_local',
    localServerLabel: `Serveur Scolaire (${schoolName})`,
    localServerUrl: params.schoolData.localServerUrl?.trim() || undefined,
    ownerEmail: user.email,
    censeurEmails: [],
    censeurNames: [],
    teacherEmails: [],
    staffEmails: [user.email],
    memberEmails: [user.email],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const db: LocalSchoolDatabase = {
    school,
    classrooms: [],
    memberships: [],
    students: [],
    studentLocks: [],
    subjects,
    grades: [],
    bulletinRemarks: [],
    timetableSlots: [],
    attendanceEvents: [],
    periodLocks: [],
    academicArchives: [],
    messages: [],
    notifications: [],
    auditLogs: [
      {
        id: `audit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        ownerId: user.uid,
        schoolId,
        weekKey: getISOWeekKey(),
        category: 'settings',
        severity: 'info',
        action: 'Création Serveur Scolaire local',
        details: `Établissement "${schoolName}" initialisé en mode Serveur Scolaire (${schoolName}).`,
        actorUid: user.uid,
        actorEmail: user.email,
        actorName: user.displayName,
        actorRole: 'admin',
        targetId: schoolId,
        createdAt: nowIso,
      },
    ],
  };

  saveLocalSchool(db);
  return {
    user,
    token: issueLocalSessionToken(user),
    school: school as SchoolProfile,
  };
}

// ---------- Scoped Snapshot Query ----------

export function getLocalSchoolSnapshot(
  schoolId: string,
  user: LocalSessionUser,
  requestedRole?: UserRole
): {
  role: UserRole;
  activeMembership: Membership | null;
  school: SchoolProfile;
  classrooms: Classroom[];
  memberships: Membership[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  remarks: BulletinRemark[];
  messages: MessageItem[];
  notifications: NotificationItem[];
  archives: AcademicArchive[];
  auditLogs: AuditLogEntry[];
  timetableSlots: TimetableSlot[];
  attendanceEvents: AttendanceEvent[];
  periodLocks: PeriodLock[];
} {
  const db = loadLocalSchool(schoolId);
  if (!db) {
    throw new Error('Établissement introuvable sur ce Serveur Scolaire.');
  }

  const resolved = resolveLocalUserRoles(db, user);
  if (resolved.roles.length === 0) {
    throw new Error('Accès refusé à cet établissement.');
  }

  const activeRole: UserRole =
    requestedRole && resolved.roles.includes(requestedRole)
      ? requestedRole
      : resolved.roles[0];

  const activeMembership =
    resolved.memberships.find((m) => m.role === activeRole) || null;
  const email = normalizeEmailLocal(user.email);
  const isStaffWide =
    activeRole === 'admin' || activeRole === 'censeur' || activeRole === 'secretaire';

  const childStudentIds = new Set<string>();
  if (activeRole === 'parent') {
    for (const s of db.students) {
      if (normalizeEmailLocal(s.parentEmail) === email) {
        childStudentIds.add(s.id);
      }
    }
    if (activeMembership?.childStudentIds) {
      for (const cid of activeMembership.childStudentIds) {
        childStudentIds.add(cid);
      }
    }
  }

  const assignedClasses = new Set(activeMembership?.assignedClasses || []);

  const students = (isStaffWide
    ? db.students
    : activeRole === 'teacher'
    ? db.students.filter(
        (s) =>
          assignedClasses.has(s.classe) ||
          (s.teacherEmails || []).some((e) => normalizeEmailLocal(e) === email)
      )
    : db.students.filter((s) => childStudentIds.has(s.id))) as Student[];

  const visibleStudentIds = new Set(students.map((s) => s.id));
  const visibleClasses = new Set(students.map((s) => s.classe));

  const classrooms = (isStaffWide
    ? db.classrooms
    : activeRole === 'teacher'
    ? db.classrooms.filter(
        (c) =>
          assignedClasses.has(c.name) ||
          (c.teacherEmails || []).some((e) => normalizeEmailLocal(e) === email)
      )
    : db.classrooms.filter((c) => visibleClasses.has(c.name))) as Classroom[];

  const memberships = (isStaffWide
    ? db.memberships
    : db.memberships.filter((m) => normalizeEmailLocal(m.memberEmail) === email)) as Membership[];

  const grades = (isStaffWide
    ? db.grades
    : activeRole === 'teacher'
    ? db.grades.filter(
        (g) =>
          assignedClasses.has(g.classe) ||
          visibleStudentIds.has(g.studentId)
      )
    : db.grades.filter((g) => visibleStudentIds.has(g.studentId))) as GradeRecord[];

  const remarks = (isStaffWide
    ? db.bulletinRemarks
    : db.bulletinRemarks.filter((r) => visibleStudentIds.has(r.studentId))) as BulletinRemark[];

  const timetableSlots = (isStaffWide || activeRole === 'teacher'
    ? db.timetableSlots
    : db.timetableSlots.filter((t) => visibleClasses.has(t.classe))) as TimetableSlot[];

  const attendanceEvents = (isStaffWide
    ? db.attendanceEvents
    : db.attendanceEvents.filter((a) => visibleStudentIds.has(a.studentId))) as AttendanceEvent[];

  const messages = (activeRole === 'admin' || activeRole === 'censeur'
    ? db.messages
    : db.messages.filter(
        (m) =>
          normalizeEmailLocal(m.senderEmail) === email ||
          normalizeEmailLocal(m.recipientEmail) === email
      )) as MessageItem[];

  const notifications = (isStaffWide
    ? db.notifications
    : db.notifications.filter(
        (n) =>
          n.audienceEmails.some((e) => normalizeEmailLocal(e) === email) ||
          normalizeEmailLocal(n.createdByEmail) === email
      )) as NotificationItem[];

  const archives = (isStaffWide ? db.academicArchives : []) as AcademicArchive[];
  const auditLogs = (activeRole === 'admin' ? db.auditLogs : []) as AuditLogEntry[];

  return {
    role: activeRole,
    activeMembership,
    school: db.school as SchoolProfile,
    classrooms,
    memberships,
    students,
    subjects: db.subjects as Subject[],
    grades,
    remarks,
    messages,
    notifications,
    archives,
    auditLogs,
    timetableSlots,
    attendanceEvents,
    periodLocks: db.periodLocks as PeriodLock[],
  };
}

// ---------- Server-Side RBAC Mutation Engine ----------

function appendAuditLog(
  db: LocalSchoolDatabase,
  user: LocalSessionUser,
  actorRole: UserRole,
  category: AuditLogCategory,
  severity: AuditLogSeverity,
  action: string,
  details: string,
  targetId?: string
): void {
  const nowIso = new Date().toISOString();
  db.auditLogs.unshift({
    id: `audit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    ownerId: db.school.ownerId,
    schoolId: db.school.id,
    weekKey: getISOWeekKey(),
    category,
    severity,
    action: action.slice(0, 100),
    details: details.slice(0, 500),
    actorUid: user.uid,
    actorEmail: normalizeEmailLocal(user.email),
    actorName: user.displayName,
    actorRole,
    targetId: targetId?.slice(0, 128),
    createdAt: nowIso,
  });
  if (db.auditLogs.length > 800) {
    db.auditLogs = db.auditLogs.slice(0, 800);
  }
}

function recomputeSchoolAccessLists(db: LocalSchoolDatabase): void {
  const censeurs = db.memberships.filter((m) => m.role === 'censeur');
  const teachers = db.memberships.filter((m) => m.role === 'teacher');
  const allMembers = db.memberships.map((m) => normalizeEmailLocal(m.memberEmail));
  const staff = db.memberships
    .filter((m) => m.role === 'censeur' || m.role === 'secretaire' || m.role === 'teacher')
    .map((m) => normalizeEmailLocal(m.memberEmail));
  if (db.school.ownerEmail) {
    const dir = normalizeEmailLocal(db.school.ownerEmail);
    staff.push(dir);
    allMembers.push(dir);
  }
  db.school.censeurEmails = Array.from(new Set(censeurs.map((c) => normalizeEmailLocal(c.memberEmail)))).slice(0, 20);
  db.school.censeurNames = Array.from(new Set(censeurs.map((c) => c.memberName))).slice(0, 20);
  db.school.teacherEmails = Array.from(new Set(teachers.map((t) => normalizeEmailLocal(t.memberEmail)))).slice(0, 100);
  db.school.staffEmails = Array.from(new Set(staff.filter(Boolean))).slice(0, 100);
  db.school.memberEmails = Array.from(new Set(allMembers.filter(Boolean))).slice(0, 100);

  for (const cls of db.classrooms) {
    cls.teacherEmails = db.memberships
      .filter((m) => m.role === 'teacher' && (m.assignedClasses || []).includes(cls.name))
      .map((m) => normalizeEmailLocal(m.memberEmail))
      .slice(0, 25);
  }
}

export function applyLocalMutation(
  schoolId: string,
  user: LocalSessionUser,
  mutation: LocalMutationAction
): { ok: true; id?: string } {
  const db = loadLocalSchool(schoolId);
  if (!db) {
    throw new Error('Établissement introuvable sur ce Serveur Scolaire.');
  }

  const resolved = resolveLocalUserRoles(db, user);
  if (resolved.roles.length === 0) {
    throw new Error('Accès refusé.');
  }

  const roles = resolved.roles;
  const hasRole = (...allowed: UserRole[]) => allowed.some((r) => roles.includes(r));
  const email = normalizeEmailLocal(user.email);
  const nowIso = new Date().toISOString();
  const primaryRole: UserRole = roles.includes('admin')
    ? 'admin'
    : roles.includes('censeur')
    ? 'censeur'
    : roles[0];

  switch (mutation.type) {
    case 'updateSchoolProfile': {
      if (!hasRole('admin')) throw new Error('Seul le Directeur peut modifier la configuration de l’école.');
      const d = mutation.data;
      if (typeof d.schoolName === 'string' && d.schoolName.trim().length >= 2) db.school.schoolName = d.schoolName.trim().slice(0, 120);
      if (typeof d.adminName === 'string' && d.adminName.trim().length >= 2) db.school.adminName = d.adminName.trim().slice(0, 100);
      if (typeof d.academicYear === 'string' && d.academicYear.trim().length >= 4) db.school.academicYear = d.academicYear.trim().slice(0, 20);
      if (d.endOfYearDate !== undefined) db.school.endOfYearDate = String(d.endOfYearDate || '').slice(0, 20);
      if (d.motto !== undefined) db.school.motto = String(d.motto || '').slice(0, 160);
      if (d.phone !== undefined) db.school.phone = String(d.phone || '').slice(0, 30);
      if (d.email !== undefined) db.school.email = normalizeEmailLocal(d.email);
      if (d.address !== undefined) db.school.address = String(d.address || '').slice(0, 160);
      if (d.city !== undefined) db.school.city = String(d.city || '').slice(0, 80);
      if (d.registrationCode !== undefined) db.school.registrationCode = String(d.registrationCode || '').slice(0, 60);
      if (d.theme) db.school.theme = normalizeSchoolTheme(d.theme);
      if (typeof d.showFacultativeOnBulletin === 'boolean') {
        db.school.showFacultativeOnBulletin = d.showFacultativeOnBulletin;
      }
      if (d.serverMode === 'schoolaria' || d.serverMode === 'school_local') {
        db.school.serverMode = d.serverMode;
      }
      if (d.localServerLabel !== undefined) db.school.localServerLabel = String(d.localServerLabel || '').slice(0, 120);
      if (d.localServerUrl !== undefined) db.school.localServerUrl = String(d.localServerUrl || '').slice(0, 200);
      db.school.updatedAt = nowIso;
      appendAuditLog(db, user, 'admin', 'settings', 'info', 'Mise à jour profil établissement', db.school.schoolName, schoolId);
      saveLocalSchool(db);
      return { ok: true, id: schoolId };
    }

    case 'updateSchoolTheme': {
      if (!hasRole('admin')) throw new Error('Seul le Directeur peut modifier le thème.');
      db.school.theme = normalizeSchoolTheme(mutation.theme);
      db.school.updatedAt = nowIso;
      saveLocalSchool(db);
      return { ok: true, id: schoolId };
    }

    case 'saveClassroom': {
      if (!hasRole('admin', 'censeur', 'secretaire')) {
        throw new Error('Droits insuffisants pour gérer les classes.');
      }
      const d = mutation.data;
      const name = String(d.name || '').trim().slice(0, 40);
      const level = String(d.level || name.split(' ')[0] || '').trim().slice(0, 30);
      const cycle: CycleType = d.cycle === 'Lycée' ? 'Lycée' : getCycleForClass(name);
      if (!name || !level) throw new Error('Nom et niveau de classe obligatoires.');

      const existingIdx = d.id
        ? db.classrooms.findIndex((c) => c.id === d.id)
        : db.classrooms.findIndex((c) => c.name.toLowerCase() === name.toLowerCase());
      const clsId = (existingIdx >= 0 ? db.classrooms[existingIdx].id : d.id) || `cls_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const prev = existingIdx >= 0 ? db.classrooms[existingIdx] : undefined;

      const canTitulaire = hasRole('censeur', 'secretaire');
      const nextCls: SchoolSyncPayload['classrooms'][number] = {
        id: clsId,
        ownerId: db.school.ownerId,
        schoolId,
        name,
        level,
        cycle,
        series: (d.series ?? prev?.series ?? '').slice(0, 40) || undefined,
        motif: (d.motif || prev?.motif || 'general') as ClassroomMotif,
        accentColor: (d.accentColor || prev?.accentColor || '#6d28d9').slice(0, 30),
        room: (d.room ?? prev?.room ?? '').slice(0, 40) || undefined,
        headTeacher: canTitulaire ? (d.headTeacher ?? prev?.headTeacher ?? '').slice(0, 80) : prev?.headTeacher,
        headTeacherEmail: canTitulaire ? normalizeEmailLocal(d.headTeacherEmail ?? prev?.headTeacherEmail) : prev?.headTeacherEmail,
        slogan: (d.slogan ?? prev?.slogan ?? '').slice(0, 140) || undefined,
        closingDate: (d.closingDate ?? prev?.closingDate ?? '').slice(0, 20) || undefined,
        teacherEmails: prev?.teacherEmails || [],
        memberEmails: prev?.memberEmails || [],
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (existingIdx >= 0) db.classrooms[existingIdx] = nextCls;
      else db.classrooms.push(nextCls);
      recomputeSchoolAccessLists(db);
      appendAuditLog(db, user, primaryRole, 'classroom', 'info', 'Classe enregistrée', name, clsId);
      saveLocalSchool(db);
      return { ok: true, id: clsId };
    }

    case 'deleteClassroom': {
      if (!hasRole('admin', 'censeur', 'secretaire')) {
        throw new Error('Droits insuffisants pour supprimer une classe.');
      }
      db.classrooms = db.classrooms.filter((c) => c.id !== mutation.classroomId);
      recomputeSchoolAccessLists(db);
      appendAuditLog(db, user, primaryRole, 'classroom', 'warning', 'Classe supprimée', mutation.classroomId, mutation.classroomId);
      saveLocalSchool(db);
      return { ok: true, id: mutation.classroomId };
    }

    case 'saveMembership': {
      const targetRole = mutation.data.role;
      if (targetRole === 'censeur' && !hasRole('admin')) {
        throw new Error('Seul le Directeur peut nommer un Censeur.');
      }
      if ((targetRole === 'secretaire' || targetRole === 'teacher') && !hasRole('admin', 'censeur')) {
        throw new Error('Seul le Directeur ou le Censeur peut gérer le personnel.');
      }
      if (targetRole === 'parent' && !hasRole('admin', 'censeur', 'secretaire')) {
        throw new Error('Droits insuffisants pour gérer un parent.');
      }
      const memberEmail = normalizeEmailLocal(mutation.data.memberEmail);
      const memberName = (mutation.data.memberName || '').trim().slice(0, 100);
      if (!memberEmail || memberName.length < 2) {
        throw new Error('Identifiant et nom complet du membre requis.');
      }
      if (targetRole !== 'parent' && db.studentLocks.some((l) => normalizeEmailLocal(l.studentEmail) === memberEmail)) {
        throw new Error('Sécurité RBAC : un compte verrouillé comme élève ne peut pas recevoir un rôle personnel.');
      }

      const memId = `mem_${schoolId}_${targetRole}_${safeEmailKeyLocal(memberEmail)}`.slice(0, 250);
      const idx = db.memberships.findIndex((m) => m.id === memId || m.id === mutation.data.id);
      const prev = idx >= 0 ? db.memberships[idx] : undefined;

      const assignedSubjects =
        targetRole === 'teacher'
          ? expandTeacherSubjectAllowlist(
              mutation.data.assignedSubject,
              mutation.data.assignedSubjects
            )
          : undefined;

      const nextMem: SchoolSyncPayload['memberships'][number] = {
        id: memId,
        ownerId: db.school.ownerId,
        schoolId,
        memberEmail,
        memberName,
        role: targetRole,
        assignedClasses:
          targetRole === 'teacher'
            ? Array.from(new Set((mutation.data.assignedClasses || []).map((c) => c.trim()).filter(Boolean))).slice(0, 25)
            : undefined,
        assignedSubject:
          targetRole === 'teacher'
            ? (mutation.data.assignedSubject || '').trim().slice(0, 80)
            : undefined,
        assignedSubjects,
        childStudentIds:
          targetRole === 'parent'
            ? Array.from(new Set(mutation.data.childStudentIds || prev?.childStudentIds || [])).slice(0, 15)
            : undefined,
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (idx >= 0) db.memberships[idx] = nextMem;
      else db.memberships.push(nextMem);
      recomputeSchoolAccessLists(db);
      appendAuditLog(db, user, primaryRole, 'rbac', 'info', `Accès ${targetRole} enregistré`, `${memberName} (${memberEmail})`, memId);
      saveLocalSchool(db);
      return { ok: true, id: memId };
    }

    case 'deleteMembership': {
      const existing = db.memberships.find((m) => m.id === mutation.membershipId);
      if (!existing) return { ok: true };
      if (existing.role === 'censeur' && !hasRole('admin')) {
        throw new Error('Seul le Directeur peut révoquer un Censeur.');
      }
      if (!hasRole('admin', 'censeur')) {
        throw new Error('Droits insuffisants pour révoquer un membre.');
      }
      db.memberships = db.memberships.filter((m) => m.id !== mutation.membershipId);
      recomputeSchoolAccessLists(db);
      appendAuditLog(db, user, primaryRole, 'rbac', 'warning', 'Accès révoqué', existing.memberEmail, existing.id);
      saveLocalSchool(db);
      return { ok: true, id: mutation.membershipId };
    }

    case 'saveStudent': {
      if (!hasRole('admin', 'secretaire')) {
        throw new Error('Seule la Secrétaire ou le Directeur peut inscrire ou modifier la fiche élève.');
      }
      const d = mutation.data;
      const stuId = d.id && VALID_ID_RE.test(d.id) ? d.id : `stu_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const idx = db.students.findIndex((s) => s.id === stuId);
      const prev = idx >= 0 ? db.students[idx] : undefined;

      const nom = String(d.nom ?? prev?.nom ?? '').trim().slice(0, 80);
      const prenoms = String(d.prenoms ?? prev?.prenoms ?? '').trim().slice(0, 100);
      const matricule = String(d.matricule ?? prev?.matricule ?? '').trim().slice(0, 30);
      const classe = String(d.classe ?? prev?.classe ?? '').trim().slice(0, 40);
      if (!nom || !prenoms || matricule.length < 2 || !classe) {
        throw new Error('Matricule, nom, prénoms et classe sont obligatoires.');
      }
      const cycle = d.cycle || getCycleForClass(classe, db.classrooms as Classroom[]);
      const parentEmail = normalizeEmailLocal(d.parentEmail ?? prev?.parentEmail);
      const studentEmail = normalizeEmailLocal(d.studentEmail ?? prev?.studentEmail);
      const clsTeachers = db.classrooms.find((c) => c.name === classe)?.teacherEmails || [];

      const nextStu: SchoolSyncPayload['students'][number] = {
        id: stuId,
        ownerId: db.school.ownerId,
        schoolId,
        matricule,
        nom,
        prenoms,
        sexe: d.sexe === 'F' ? 'F' : prev?.sexe || 'M',
        age: Math.max(3, Math.min(30, Math.round(Number(d.age ?? prev?.age ?? 12)))),
        cycle,
        classe,
        guardianName: (d.guardianName ?? prev?.guardianName ?? '').slice(0, 100) || undefined,
        guardianPhone: (d.guardianPhone ?? prev?.guardianPhone ?? '').slice(0, 30) || undefined,
        parentEmail: parentEmail || undefined,
        studentEmail: studentEmail || undefined,
        teacherEmails: clsTeachers.slice(0, 25),
        status: d.status === 'archive' ? 'archive' : 'actif',
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (idx >= 0) db.students[idx] = nextStu;
      else db.students.push(nextStu);

      if (studentEmail) {
        const lockId = `stulock_${schoolId}_${safeEmailKeyLocal(studentEmail)}`.slice(0, 250);
        const lockIdx = db.studentLocks.findIndex((l) => l.id === lockId);
        const lockObj = {
          id: lockId,
          ownerId: db.school.ownerId,
          schoolId,
          studentId: stuId,
          studentEmail,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        if (lockIdx >= 0) db.studentLocks[lockIdx] = lockObj;
        else db.studentLocks.push(lockObj);
      }
      appendAuditLog(db, user, primaryRole, 'student', 'info', 'Dossier élève enregistré', `${nom} ${prenoms} (${classe})`, stuId);
      saveLocalSchool(db);
      return { ok: true, id: stuId };
    }

    case 'updateStudentClass': {
      if (!hasRole('admin', 'secretaire', 'censeur')) {
        throw new Error('Droits insuffisants pour changer la classe d’un élève.');
      }
      const stu = db.students.find((s) => s.id === mutation.studentId);
      if (!stu) throw new Error('Élève introuvable.');
      stu.classe = mutation.newClasse.trim().slice(0, 40);
      stu.cycle = mutation.newCycle || getCycleForClass(stu.classe, db.classrooms as Classroom[]);
      stu.teacherEmails = db.classrooms.find((c) => c.name === stu.classe)?.teacherEmails || [];
      stu.updatedAt = nowIso;
      appendAuditLog(db, user, primaryRole, 'student', 'info', 'Changement de classe', `${stu.nom} → ${stu.classe}`, stu.id);
      saveLocalSchool(db);
      return { ok: true, id: stu.id };
    }

    case 'deleteStudent': {
      if (!hasRole('admin', 'secretaire', 'censeur')) {
        throw new Error('Droits insuffisants pour supprimer un élève.');
      }
      db.students = db.students.filter((s) => s.id !== mutation.studentId);
      db.studentLocks = db.studentLocks.filter((l) => l.studentId !== mutation.studentId);
      db.grades = db.grades.filter((g) => g.studentId !== mutation.studentId);
      db.bulletinRemarks = db.bulletinRemarks.filter((r) => r.studentId !== mutation.studentId);
      appendAuditLog(db, user, primaryRole, 'student', 'warning', 'Élève supprimé', mutation.studentId, mutation.studentId);
      saveLocalSchool(db);
      return { ok: true, id: mutation.studentId };
    }

    case 'saveSubject': {
      if (!hasRole('admin', 'censeur')) {
        throw new Error('Seul le Censeur ou le Directeur peut gérer les matières.');
      }
      const d = mutation.data;
      const subId = d.id && VALID_ID_RE.test(d.id) ? d.id : `sub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const idx = db.subjects.findIndex((s) => s.id === subId);
      const prev = idx >= 0 ? db.subjects[idx] : undefined;
      const coef = Math.max(1, Math.min(10, Number(d.coef || 1)));
      const nextSub: SchoolSyncPayload['subjects'][number] = {
        id: subId,
        ownerId: db.school.ownerId,
        schoolId,
        name: d.name.trim().slice(0, 80),
        cycle: d.cycle === 'Lycée' ? 'Lycée' : 'Collège',
        coef,
        facultatif: Boolean(d.facultatif),
        teacherName: (d.teacherName ?? prev?.teacherName ?? '').slice(0, 80) || undefined,
        memberEmails: db.school.staffEmails || [],
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (idx >= 0) db.subjects[idx] = nextSub;
      else db.subjects.push(nextSub);
      appendAuditLog(db, user, primaryRole, 'subject', 'info', 'Matière enregistrée', `${nextSub.name} (coef ${nextSub.coef})`, subId);
      saveLocalSchool(db);
      return { ok: true, id: subId };
    }

    case 'deleteSubject': {
      if (!hasRole('admin', 'censeur')) {
        throw new Error('Seul le Censeur ou le Directeur peut supprimer une matière.');
      }
      db.subjects = db.subjects.filter((s) => s.id !== mutation.subjectId);
      appendAuditLog(db, user, primaryRole, 'subject', 'warning', 'Matière supprimée', mutation.subjectId, mutation.subjectId);
      saveLocalSchool(db);
      return { ok: true, id: mutation.subjectId };
    }

    case 'saveGrade': {
      if (!hasRole('censeur', 'teacher')) {
        throw new Error('Seul le Censeur ou un Professeur assigné peut saisir/modifier les notes.');
      }
      const d = mutation.data;
      const stu = db.students.find((s) => s.id === d.studentId);
      if (!stu) throw new Error('Élève introuvable.');
      const cls = db.classrooms.find((c) => c.name === stu.classe);
      const cycle = getCycleForClass(stu.classe, db.classrooms as Classroom[]);
      const isPeriodLocked = db.periodLocks.some(
        (l) => l.cycle === cycle && l.trimester === d.trimester && l.locked
      );
      if (isPeriodLocked && !roles.includes('censeur')) {
        throw new Error('Cette période est clôturée : seul le Censeur peut encore intervenir.');
      }

      if (!roles.includes('censeur')) {
        const teacherMem = resolved.memberships.find((m) => m.role === 'teacher');
        const allowedClasses = teacherMem?.assignedClasses || [];
        if (!teacherMem || !allowedClasses.includes(stu.classe) || !doesTeacherMatchSubject(teacherMem, d.subjectName)) {
          throw new Error(
            `Sécurité RBAC : saisie refusée. Vous n’êtes pas assigné à ${d.subjectName} en ${stu.classe}.`
          );
        }
      }

      let examBlancMode = d.examBlancMode;
      if (examBlancMode && examBlancMode !== 'none') {
        if (!isExamClass(stu.classe, cls as Classroom | undefined)) {
          throw new Error('Les examens blancs sont réservés aux classes d’examen (3e, 1re, Tle).');
        }
        if (isSubjectExcludedFromExamBlanc(d.subjectName)) {
          throw new Error('EPS et AM sont strictement exclus des compositions d’examen blanc.');
        }
      }

      const checkScore = (v: number | null) => {
        if (v === null) return null;
        if (!Number.isFinite(v) || v < 0 || v > 20) {
          throw new Error('Toutes les notes doivent être comprises entre 0 et 20.');
        }
        return Math.round(v * 100) / 100;
      };

      const gradeId = `${d.studentId}_${d.subjectId}_T${d.trimester}`.slice(0, 250);
      const idx = db.grades.findIndex((g) => g.id === gradeId);
      const prev = idx >= 0 ? db.grades[idx] : undefined;
      const nextGrade: SchoolSyncPayload['grades'][number] = {
        id: gradeId,
        ownerId: db.school.ownerId,
        schoolId,
        studentId: d.studentId,
        classe: stu.classe,
        subjectId: d.subjectId,
        subjectName: d.subjectName.trim().slice(0, 80),
        coef: Math.max(1, Math.min(10, Number(d.coef))),
        trimester: d.trimester,
        int1: checkScore(d.int1),
        int2: checkScore(d.int2),
        devoir: checkScore(d.devoir),
        compo: checkScore(d.compo),
        examBlancMode: examBlancMode || 'none',
        appreciation: d.appreciation ? String(d.appreciation).slice(0, 200) : undefined,
        parentEmail: stu.parentEmail,
        teacherEmails: Array.from(new Set([...(cls?.teacherEmails || []), email])).slice(0, 25),
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (idx >= 0) db.grades[idx] = nextGrade;
      else db.grades.push(nextGrade);
      appendAuditLog(db, user, roles.includes('censeur') ? 'censeur' : 'teacher', 'grade', 'info', 'Note enregistrée', `${stu.nom} · ${d.subjectName} T${d.trimester}`, gradeId);
      saveLocalSchool(db);
      return { ok: true, id: gradeId };
    }

    case 'saveBulletinRemark': {
      if (!hasRole('censeur', 'teacher')) {
        throw new Error('Seul le Censeur ou le Professeur peut modifier l’appréciation du bulletin.');
      }
      const d = mutation.data;
      const stu = db.students.find((s) => s.id === d.studentId);
      if (!stu) throw new Error('Élève introuvable.');
      const remarkId = `${d.studentId}_T${d.trimester}`.slice(0, 250);
      const idx = db.bulletinRemarks.findIndex((r) => r.id === remarkId);
      const prev = idx >= 0 ? db.bulletinRemarks[idx] : undefined;
      const nextRemark: SchoolSyncPayload['bulletinRemarks'][number] = {
        id: remarkId,
        ownerId: db.school.ownerId,
        schoolId,
        studentId: d.studentId,
        trimester: d.trimester,
        absences: Math.max(0, Math.min(365, Math.round(d.absences || 0))),
        conduite: (d.conduite || '').slice(0, 60),
        decision: (d.decision || '').slice(0, 80),
        generalRemark: (d.generalRemark || '').slice(0, 400),
        parentEmail: stu.parentEmail,
        teacherEmails: stu.teacherEmails || [],
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (idx >= 0) db.bulletinRemarks[idx] = nextRemark;
      else db.bulletinRemarks.push(nextRemark);
      saveLocalSchool(db);
      return { ok: true, id: remarkId };
    }

    case 'saveTimetableSlot': {
      if (!roles.includes('censeur')) {
        throw new Error('Sécurité RBAC : seul le Censeur est autorisé à modifier l’emploi du temps.');
      }
      const d = mutation.data;
      const conflictCheck = detectTimetableConflicts(db.timetableSlots as TimetableSlot[], {
        id: d.id,
        classe: d.classe,
        day: d.day as TimetableDay,
        startTime: d.startTime,
        endTime: d.endTime,
        teacherEmail: d.teacherEmail,
      });
      if (!conflictCheck.validRange) {
        throw new Error('Plage horaire invalide (heure fin <= heure début).');
      }
      if (conflictCheck.hasConflict) {
        throw new Error('Conflit d’emploi du temps détecté (classe ou enseignant déjà occupé sur ce créneau).');
      }
      const slotId = d.id && VALID_ID_RE.test(d.id) ? d.id : `edt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const idx = db.timetableSlots.findIndex((t) => t.id === slotId);
      const prev = idx >= 0 ? db.timetableSlots[idx] : undefined;
      const tEmail = normalizeEmailLocal(d.teacherEmail);
      const nextSlot: SchoolSyncPayload['timetableSlots'][number] = {
        id: slotId,
        ownerId: db.school.ownerId,
        schoolId,
        classe: d.classe.trim().slice(0, 40),
        day: d.day,
        startTime: d.startTime,
        endTime: d.endTime,
        subjectName: d.subjectName.trim().slice(0, 80),
        teacherEmail: tEmail,
        teacherName: d.teacherName.trim().slice(0, 100),
        room: d.room ? d.room.trim().slice(0, 40) : undefined,
        teacherEmails: [tEmail],
        memberEmails: db.school.memberEmails || [],
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (idx >= 0) db.timetableSlots[idx] = nextSlot;
      else db.timetableSlots.push(nextSlot);
      appendAuditLog(db, user, 'censeur', 'timetable', 'info', 'Créneau EDT enregistré', `${nextSlot.classe} · ${nextSlot.day} ${nextSlot.startTime}`, slotId);
      saveLocalSchool(db);
      return { ok: true, id: slotId };
    }

    case 'deleteTimetableSlot': {
      if (!roles.includes('censeur')) {
        throw new Error('Seul le Censeur peut supprimer un créneau d’emploi du temps.');
      }
      db.timetableSlots = db.timetableSlots.filter((t) => t.id !== mutation.slotId);
      appendAuditLog(db, user, 'censeur', 'timetable', 'warning', 'Créneau EDT supprimé', mutation.slotId, mutation.slotId);
      saveLocalSchool(db);
      return { ok: true, id: mutation.slotId };
    }

    case 'saveAttendanceEvent': {
      if (!hasRole('admin', 'censeur', 'teacher')) {
        throw new Error('Droits insuffisants pour signaler une absence ou un retard.');
      }
      const d = mutation.data;
      const stu = db.students.find((s) => s.id === d.studentId);
      if (!stu) throw new Error('Élève introuvable.');
      const evId = `att_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const tEmail = normalizeEmailLocal(d.teacherEmail || email);
      const nextEv: SchoolSyncPayload['attendanceEvents'][number] = {
        id: evId,
        ownerId: db.school.ownerId,
        schoolId,
        studentId: stu.id,
        studentName: d.studentName || `${stu.nom} ${stu.prenoms}`,
        classe: stu.classe,
        trimester: d.trimester,
        type: d.type,
        hours: Math.max(0, Math.min(24, Math.round(d.hours || 0))),
        subjectName: d.subjectName.trim().slice(0, 80),
        teacherEmail: tEmail,
        teacherName: d.teacherName || user.displayName,
        dateIso: d.dateIso,
        justified: Boolean(d.justified),
        note: d.note ? d.note.slice(0, 240) : undefined,
        parentEmail: stu.parentEmail,
        teacherEmails: Array.from(new Set([...(stu.teacherEmails || []), tEmail])).slice(0, 25),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.attendanceEvents.push(nextEv);
      appendAuditLog(db, user, primaryRole, 'attendance', 'info', `${d.type} signalé(e)`, `${stu.nom} (${stu.classe})`, evId);
      saveLocalSchool(db);
      return { ok: true, id: evId };
    }

    case 'justifyAttendanceEvent': {
      if (!hasRole('admin', 'censeur', 'teacher')) {
        throw new Error('Droits insuffisants pour modifier la justification.');
      }
      const ev = db.attendanceEvents.find((a) => a.id === mutation.eventId);
      if (!ev) throw new Error('Signalement introuvable.');
      ev.justified = Boolean(mutation.justified);
      ev.updatedAt = nowIso;
      saveLocalSchool(db);
      return { ok: true, id: ev.id };
    }

    case 'deleteAttendanceEvent': {
      if (!hasRole('admin', 'censeur', 'teacher')) {
        throw new Error('Droits insuffisants.');
      }
      db.attendanceEvents = db.attendanceEvents.filter((a) => a.id !== mutation.eventId);
      saveLocalSchool(db);
      return { ok: true, id: mutation.eventId };
    }

    case 'setPeriodLock': {
      if (!hasRole('admin', 'censeur')) {
        throw new Error('Seul le Directeur ou le Censeur peut verrouiller une période.');
      }
      const lockId = getPeriodLockDocId(schoolId, mutation.cycle, mutation.trimester);
      const idx = db.periodLocks.findIndex((l) => l.id === lockId);
      const prev = idx >= 0 ? db.periodLocks[idx] : undefined;
      const nextLock: SchoolSyncPayload['periodLocks'][number] = {
        id: lockId,
        ownerId: db.school.ownerId,
        schoolId,
        cycle: mutation.cycle,
        trimester: mutation.trimester,
        locked: Boolean(mutation.locked),
        lockedByEmail: email,
        lockedByName: user.displayName,
        lockedAtIso: nowIso,
        memberEmails: db.school.memberEmails || [],
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (idx >= 0) db.periodLocks[idx] = nextLock;
      else db.periodLocks.push(nextLock);
      appendAuditLog(db, user, primaryRole, 'period_lock', 'info', mutation.locked ? 'Période verrouillée' : 'Période déverrouillée', `${mutation.cycle} T${mutation.trimester}`, lockId);
      saveLocalSchool(db);
      return { ok: true, id: lockId };
    }

    case 'sendMessage': {
      const d = mutation.data;
      const targetEmail = normalizeEmailLocal(d.recipientEmail);
      const inferredRole: UserRole =
        d.recipientRole ||
        (normalizeEmailLocal(db.school.ownerEmail) === targetEmail
          ? 'admin'
          : (db.memberships.find((m) => normalizeEmailLocal(m.memberEmail) === targetEmail)?.role || 'censeur'));
      if (!roles.some((r) => canSendMessageToRole(r, inferredRole))) {
        throw new Error('Sécurité RBAC : votre rôle ne peut pas écrire à ce destinataire.');
      }
      const msgId = `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      db.messages.unshift({
        id: msgId,
        ownerId: db.school.ownerId,
        schoolId,
        senderId: user.uid,
        senderUid: user.uid,
        senderEmail: email,
        senderName: user.displayName,
        senderRole: primaryRole,
        recipientEmail: targetEmail,
        recipientName: d.recipientName.trim().slice(0, 100),
        studentId: d.studentId,
        studentName: d.studentName,
        classe: d.classe,
        subject: d.subject.trim().slice(0, 140),
        body: d.body.trim().slice(0, 2000),
        read: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      saveLocalSchool(db);
      return { ok: true, id: msgId };
    }

    case 'markMessageRead': {
      const msg = db.messages.find((m) => m.id === mutation.messageId);
      if (msg && normalizeEmailLocal(msg.recipientEmail) === email) {
        msg.read = true;
        msg.updatedAt = nowIso;
        saveLocalSchool(db);
      }
      return { ok: true, id: mutation.messageId };
    }

    case 'deleteMessage': {
      const msg = db.messages.find((m) => m.id === mutation.messageId);
      if (!msg) return { ok: true };
      const isAuthor = normalizeEmailLocal(msg.senderEmail) === email || normalizeEmailLocal(msg.recipientEmail) === email;
      if (!hasRole('admin', 'censeur') && !isAuthor) {
        throw new Error('Droits insuffisants pour supprimer ce message.');
      }
      db.messages = db.messages.filter((m) => m.id !== mutation.messageId);
      saveLocalSchool(db);
      return { ok: true, id: mutation.messageId };
    }

    case 'createNotification': {
      const d = mutation.data;
      const allowedTarget = roles.some((r) => canNotifyParentsForRole(r)) || d.type === 'timetable' || d.audienceEmails.every((e) => {
        const em = normalizeEmailLocal(e);
        return em === normalizeEmailLocal(db.school.ownerEmail) || (db.school.censeurEmails || []).includes(em);
      });
      if (!allowedTarget && !hasRole('admin', 'censeur', 'secretaire')) {
        throw new Error('Sécurité RBAC : diffusion non autorisée vers ces destinataires.');
      }
      const notifId = `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      db.notifications.unshift({
        id: notifId,
        ownerId: db.school.ownerId,
        schoolId,
        authorId: user.uid,
        type: d.type,
        title: d.title.trim().slice(0, 140),
        message: d.message.trim().slice(0, 600),
        targetClasse: d.targetClasse,
        studentId: d.studentId,
        audienceEmails: Array.from(new Set(d.audienceEmails.map((e) => normalizeEmailLocal(e)).filter(Boolean))).slice(0, 100),
        dismissedByEmails: [],
        createdByEmail: email,
        createdByName: user.displayName,
        createdByRole: primaryRole,
        read: false,
        expiresAt: d.expiresAtIso || null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      saveLocalSchool(db);
      return { ok: true, id: notifId };
    }

    case 'markNotificationRead': {
      const n = db.notifications.find((item) => item.id === mutation.notificationId);
      if (n) {
        n.read = true;
        n.updatedAt = nowIso;
        saveLocalSchool(db);
      }
      return { ok: true, id: mutation.notificationId };
    }

    case 'dismissNotification': {
      const n = db.notifications.find((item) => item.id === mutation.notificationId);
      if (n) {
        n.dismissedByEmails = Array.from(new Set([...(n.dismissedByEmails || []), email])).slice(0, 100);
        n.updatedAt = nowIso;
        saveLocalSchool(db);
      }
      return { ok: true, id: mutation.notificationId };
    }

    case 'deleteNotification': {
      const n = db.notifications.find((item) => item.id === mutation.notificationId);
      if (!n) return { ok: true };
      if (!hasRole('admin', 'censeur') && normalizeEmailLocal(n.createdByEmail) !== email) {
        throw new Error('Droits insuffisants pour supprimer cette notification.');
      }
      db.notifications = db.notifications.filter((item) => item.id !== mutation.notificationId);
      saveLocalSchool(db);
      return { ok: true, id: mutation.notificationId };
    }

    case 'academicYearTransition': {
      if (!hasRole('admin')) {
        throw new Error('Seul le Directeur peut clôturer l’année scolaire.');
      }
      createBackupSnapshot(schoolId, db);
      const archId = `arch_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      db.academicArchives.unshift({
        id: archId,
        ownerId: db.school.ownerId,
        schoolId,
        ...mutation.archiveSummary,
        createdAt: nowIso,
      } as SchoolSyncPayload['academicArchives'][number]);

      const decisionMap = new Map(mutation.studentDecisions.map((d) => [d.studentId, d]));
      for (const stu of db.students) {
        const dec = decisionMap.get(stu.id);
        if (!dec) continue;
        if (dec.decision === 'graduate' || dec.decision === 'withdraw') {
          stu.status = 'archive';
        } else if (dec.decision === 'promote') {
          stu.classe = dec.nextClasse;
          stu.cycle = dec.nextCycle;
        }
        stu.updatedAt = nowIso;
      }

      db.grades = [];
      db.bulletinRemarks = [];
      db.periodLocks = [];
      db.attendanceEvents = [];
      db.timetableSlots = [];
      db.school.academicYear = mutation.newAcademicYear.trim().slice(0, 20);
      if (mutation.endOfYearDate !== undefined) {
        db.school.endOfYearDate = mutation.endOfYearDate.trim().slice(0, 20);
      }
      db.school.updatedAt = nowIso;
      appendAuditLog(db, user, 'admin', 'archive', 'info', 'Clôture d’année scolaire', `Passage vers ${db.school.academicYear}`, archId);
      saveLocalSchool(db);
      return { ok: true, id: archId };
    }
  }
}

// ---------- Sync Export & Verified Idempotent Import ----------

export function exportSchoolSyncBundleFromLocal(params: {
  schoolId: string;
  user: LocalSessionUser;
  direction: SyncDirection;
  integrityKey: string;
}): SchoolSyncBundle {
  const db = loadLocalSchool(params.schoolId);
  if (!db) {
    throw new Error('Établissement introuvable sur ce Serveur Scolaire.');
  }
  const resolved = resolveLocalUserRoles(db, params.user);
  if (!resolved.isDirector) {
    throw new Error('Sécurité RBAC : seul le Directeur peut exporter un instantané complet de l’établissement.');
  }
  const { auditLogs: _omitAudit, ...syncPayload } = db;
  return buildSignedSyncBundle({
    rawPayload: syncPayload,
    direction: params.direction,
    exportedByEmail: params.user.email,
    integrityKey: params.integrityKey,
    signatureMode: 'hmac-sha256',
  });
}

function mergeByIdWithNewer<T extends { id: string; updatedAt?: string; createdAt?: string }>(
  existing: T[],
  incoming: T[]
): T[] {
  const map = new Map<string, T>();
  for (const item of existing) map.set(item.id, item);
  for (const item of incoming) {
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else {
      const prevMs = Date.parse(String(prev.updatedAt || prev.createdAt || '')) || 0;
      const nextMs = Date.parse(String(item.updatedAt || item.createdAt || '')) || 0;
      map.set(item.id, nextMs >= prevMs ? item : prev);
    }
  }
  return Array.from(map.values());
}

export function importSchoolSyncBundleToLocal(params: {
  user: LocalSessionUser;
  rawBundle: unknown;
  integrityKey: string;
  expectedDirection?: SyncDirection;
  localServerUrl?: string;
}): {
  school: SchoolProfile;
  stats: SyncMergeStats;
  payloadHash: string;
} {
  const rawBundleObj = params.rawBundle as { schoolId?: string } | undefined;
  const targetSchoolId = rawBundleObj?.schoolId || '';
  if (!targetSchoolId || !VALID_ID_RE.test(targetSchoolId)) {
    throw new Error('Identifiant établissement invalide dans le paquet.');
  }

  const existingDb = loadLocalSchool(targetSchoolId);
  if (existingDb) {
    const resolved = resolveLocalUserRoles(existingDb, params.user);
    if (!resolved.isDirector) {
      throw new Error('Sécurité RBAC : seul le Directeur de cet établissement peut importer un paquet de synchronisation.');
    }
    createBackupSnapshot(targetSchoolId, existingDb);
  }

  const verified = verifyAndSanitizeSyncBundle({
    rawBundle: params.rawBundle,
    integrityKey: params.integrityKey,
    expectedDirection: params.expectedDirection,
    targetSchoolId,
    targetOwnerId: existingDb?.school.ownerId || params.user.uid,
    targetServerMode: 'school_local',
  });

  if (!verified.valid || !verified.payload) {
    throw new Error(verified.error || 'Vérification du paquet échouée.');
  }

  const inc = verified.payload;
  const nowIso = new Date().toISOString();

  // Enforce Director ownership integrity (ownerEmail must match importing Director if newly imported)
  if (!existingDb && inc.school.ownerEmail && normalizeEmailLocal(inc.school.ownerEmail) !== normalizeEmailLocal(params.user.email)) {
    throw new Error(
      `Sécurité RBAC : ce paquet appartient au Directeur ${inc.school.ownerEmail}, différent de votre session (${params.user.email}).`
    );
  }

  const mergedDb: LocalSchoolDatabase = existingDb
    ? {
        school: {
          ...inc.school,
          ownerId: existingDb.school.ownerId,
          ownerEmail: existingDb.school.ownerEmail || params.user.email,
          serverMode: 'school_local',
          localServerLabel: `Serveur Scolaire (${inc.school.schoolName})`,
          localServerUrl: params.localServerUrl || inc.school.localServerUrl || existingDb.school.localServerUrl,
          lastSyncAtIso: nowIso,
          lastSyncDirection: 'schoolaria_to_local',
          updatedAt: nowIso,
        },
        classrooms: mergeByIdWithNewer(existingDb.classrooms, inc.classrooms),
        memberships: mergeByIdWithNewer(existingDb.memberships, inc.memberships),
        students: mergeByIdWithNewer(existingDb.students, inc.students),
        studentLocks: mergeByIdWithNewer(existingDb.studentLocks, inc.studentLocks),
        subjects: mergeByIdWithNewer(existingDb.subjects, inc.subjects),
        grades: mergeByIdWithNewer(existingDb.grades, inc.grades),
        bulletinRemarks: mergeByIdWithNewer(existingDb.bulletinRemarks, inc.bulletinRemarks),
        timetableSlots: mergeByIdWithNewer(existingDb.timetableSlots, inc.timetableSlots),
        attendanceEvents: mergeByIdWithNewer(existingDb.attendanceEvents, inc.attendanceEvents),
        periodLocks: mergeByIdWithNewer(existingDb.periodLocks, inc.periodLocks),
        academicArchives: mergeByIdWithNewer(existingDb.academicArchives, inc.academicArchives),
        messages: mergeByIdWithNewer(existingDb.messages, inc.messages),
        notifications: mergeByIdWithNewer(existingDb.notifications, inc.notifications),
        auditLogs: existingDb.auditLogs,
      }
    : {
        ...inc,
        school: {
          ...inc.school,
          ownerId: params.user.uid,
          ownerEmail: params.user.email,
          serverMode: 'school_local',
          localServerLabel: `Serveur Scolaire (${inc.school.schoolName})`,
          localServerUrl: params.localServerUrl || inc.school.localServerUrl,
          lastSyncAtIso: nowIso,
          lastSyncDirection: 'schoolaria_to_local',
          updatedAt: nowIso,
        },
        auditLogs: [],
      };

  // Re-verify student locks against memberships post-merge
  const lockedEmails = new Set(mergedDb.studentLocks.map((l) => normalizeEmailLocal(l.studentEmail)));
  mergedDb.memberships = mergedDb.memberships.filter(
    (m) => m.role === 'parent' || !lockedEmails.has(normalizeEmailLocal(m.memberEmail))
  );
  recomputeSchoolAccessLists(mergedDb);
  appendAuditLog(
    mergedDb,
    params.user,
    'admin',
    'export',
    'info',
    'Synchronisation Cloud → Serveur Scolaire importée',
    `Empreinte ${verified.payloadHash.slice(0, 12)} · ${verified.stats?.createdOrUpdated ?? 0} éléments vérifiés.`,
    targetSchoolId
  );
  saveLocalSchool(mergedDb);

  return {
    school: mergedDb.school as SchoolProfile,
    stats: verified.stats || {
      totalIncoming: 0,
      createdOrUpdated: 0,
      duplicatesMerged: 0,
      rejectedItems: 0,
      rejectionReasons: [],
    },
    payloadHash: verified.payloadHash,
  };
}

export function sanitizeLocalPayloadForDirectSync(
  rawPayload: unknown,
  schoolId: string,
  ownerId: string
): SchoolSyncPayload {
  const res = sanitizeAndDedupeSyncPayload(rawPayload, {
    targetSchoolId: schoolId,
    targetOwnerId: ownerId,
    targetServerMode: 'school_local',
  });
  if (!res.valid || !res.payload) {
    throw new Error(res.error || 'Données invalides.');
  }
  return res.payload;
}
