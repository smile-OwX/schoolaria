import type {
  AcademicArchive,
  AttendanceEvent,
  AuditLogEntry,
  BulletinRemark,
  Classroom,
  GradeRecord,
  Membership,
  MessageItem,
  NotificationItem,
  PeriodLock,
  SchoolProfile,
  Student,
  Subject,
  TimetableSlot,
  UserRole,
  WorkspaceOption,
} from '../types/school.ts';
import type { LocalMutationAction } from '../server/localSchoolStore.ts';
import type { SchoolSyncBundle, SyncDirection, SyncMergeStats } from './syncBundle.ts';
import {
  LocalSessionInfo,
  clearLocalSession,
  localApiFetch,
  setActiveServerMode,
  setLocalSession,
} from './apiClient.ts';

export interface LocalNetworkInfo {
  ok: boolean;
  primaryUrl: string;
  lanUrls: string[];
  localhostUrl: string;
}

export interface LocalSchoolSnapshotResponse {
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
}

const dataRefreshListeners = new Set<() => void>();

export function subscribeLocalDataRefresh(cb: () => void): () => void {
  dataRefreshListeners.add(cb);
  return () => {
    dataRefreshListeners.delete(cb);
  };
}

export function notifyLocalDataChanged(): void {
  dataRefreshListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber error
    }
  });
}

async function parseJsonOrThrow<T>(resp: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await resp.json();
  } catch {
    payload = null;
  }
  if (!resp.ok) {
    const errMsg =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Erreur Serveur Scolaire (HTTP ${resp.status}).`;
    throw new Error(errMsg);
  }
  return payload as T;
}

export async function fetchLocalNetworkInfo(explicitBase?: string): Promise<LocalNetworkInfo> {
  const resp = await localApiFetch('/api/local/network-info', { method: 'GET' }, explicitBase);
  return parseJsonOrThrow<LocalNetworkInfo>(resp);
}

export async function registerLocalSchoolAccount(
  params: {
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
      theme?: SchoolProfile['theme'];
      showFacultativeOnBulletin?: boolean;
      localServerUrl?: string;
    };
  },
  explicitBase?: string
): Promise<{ user: LocalSessionInfo; school: SchoolProfile }> {
  const resp = await localApiFetch(
    '/api/local/auth/register-school',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    explicitBase
  );
  const data = await parseJsonOrThrow<{
    user: { uid: string; email: string; displayName: string };
    token: string;
    school: SchoolProfile;
  }>(resp);

  const session: LocalSessionInfo = {
    token: data.token,
    uid: data.user.uid,
    email: data.user.email,
    displayName: data.user.displayName,
    schoolId: data.school.id,
  };
  setActiveServerMode('school_local');
  setLocalSession(session);
  notifyLocalDataChanged();
  return { user: session, school: data.school };
}

export async function loginLocalServer(
  identifier: string,
  password: string,
  explicitBase?: string
): Promise<LocalSessionInfo> {
  const resp = await localApiFetch(
    '/api/local/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    },
    explicitBase
  );
  const data = await parseJsonOrThrow<{
    user: { uid: string; email: string; displayName: string };
    token: string;
  }>(resp);
  const session: LocalSessionInfo = {
    token: data.token,
    uid: data.user.uid,
    email: data.user.email,
    displayName: data.user.displayName,
  };
  setActiveServerMode('school_local');
  setLocalSession(session);
  notifyLocalDataChanged();
  return session;
}

export async function logoutLocalServer(explicitBase?: string): Promise<void> {
  try {
    await localApiFetch('/api/local/auth/logout', { method: 'POST' }, explicitBase);
  } catch {
    // Non-fatal
  } finally {
    clearLocalSession();
  }
}

export async function fetchLocalWorkspaces(explicitBase?: string): Promise<WorkspaceOption[]> {
  const resp = await localApiFetch('/api/local/workspaces', { method: 'GET' }, explicitBase);
  const data = await parseJsonOrThrow<{ workspaces: WorkspaceOption[] }>(resp);
  return data.workspaces || [];
}

export async function fetchLocalSchoolSnapshot(
  schoolId: string,
  role?: UserRole,
  explicitBase?: string
): Promise<LocalSchoolSnapshotResponse> {
  const queryStr = role ? `?role=${encodeURIComponent(role)}` : '';
  const resp = await localApiFetch(
    `/api/local/schools/${encodeURIComponent(schoolId)}/snapshot${queryStr}`,
    { method: 'GET' },
    explicitBase
  );
  return parseJsonOrThrow<LocalSchoolSnapshotResponse>(resp);
}

export async function mutateLocalServer(
  schoolId: string,
  mutation: LocalMutationAction,
  explicitBase?: string
): Promise<{ ok: boolean; id?: string }> {
  const resp = await localApiFetch(
    `/api/local/schools/${encodeURIComponent(schoolId)}/mutate`,
    {
      method: 'POST',
      body: JSON.stringify(mutation),
    },
    explicitBase
  );
  const res = await parseJsonOrThrow<{ ok: boolean; id?: string }>(resp);
  notifyLocalDataChanged();
  return res;
}

export async function provisionLocalUserAccount(
  schoolId: string,
  params: {
    emailOrPhone: string;
    password: string;
    displayName: string;
    mustChangePassword?: boolean;
  },
  explicitBase?: string
): Promise<{ ok: boolean; user: { uid: string; email: string; displayName: string } }> {
  const resp = await localApiFetch(
    `/api/local/schools/${encodeURIComponent(schoolId)}/accounts`,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    explicitBase
  );
  return parseJsonOrThrow<{ ok: boolean; user: { uid: string; email: string; displayName: string } }>(resp);
}


export async function exportBundleFromLocalServer(
  params: {
    schoolId: string;
    direction: SyncDirection;
    integrityKey: string;
  },
  explicitBase?: string
): Promise<SchoolSyncBundle> {
  const resp = await localApiFetch(
    '/api/local/sync/export',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    explicitBase
  );
  const data = await parseJsonOrThrow<{ bundle: SchoolSyncBundle }>(resp);
  return data.bundle;
}

export async function importBundleToLocalServer(
  params: {
    bundle: SchoolSyncBundle;
    integrityKey: string;
    expectedDirection?: SyncDirection;
    localServerUrl?: string;
    firebaseIdToken?: string;
    initialDirectorPassword?: string;
  },
  explicitBase?: string
): Promise<{
  ok: boolean;
  school: SchoolProfile;
  stats: SyncMergeStats;
  payloadHash: string;
  localToken?: string;
  localUser?: { uid: string; email: string; displayName: string };
}> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.firebaseIdToken) {
    headers.Authorization = `Bearer ${params.firebaseIdToken}`;
  }
  const resp = await localApiFetch(
    '/api/local/sync/import',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        bundle: params.bundle,
        integrityKey: params.integrityKey,
        expectedDirection: params.expectedDirection,
        localServerUrl: params.localServerUrl,
        initialDirectorPassword: params.initialDirectorPassword,
      }),
    },
    explicitBase
  );
  const data = await parseJsonOrThrow<{
    ok: boolean;
    school: SchoolProfile;
    stats: SyncMergeStats;
    payloadHash: string;
    localToken?: string;
    localUser?: { uid: string; email: string; displayName: string };
  }>(resp);
  if (data.localToken && data.localUser) {
    setLocalSession({
      token: data.localToken,
      uid: data.localUser.uid,
      email: data.localUser.email,
      displayName: data.localUser.displayName,
      schoolId: data.school.id,
    });
  }
  notifyLocalDataChanged();
  return data;
}
