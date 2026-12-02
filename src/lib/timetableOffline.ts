import type {
  NotificationItem,
  TimetableSlot,
  UserRole,
  WorkspaceOption,
} from '../types/school.ts';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface TimetableOfflineSnapshot {
  version: 1;
  schoolId: string;
  schoolName: string;
  academicYear: string;
  ownerId: string;
  userUid: string;
  userEmail: string;
  userName: string;
  role: UserRole;
  theme?: WorkspaceOption['school']['theme'];
  serverMode?: WorkspaceOption['school']['serverMode'];
  slots: TimetableSlot[];
  savedAtIso: string;
}

function getDefaultStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit) return explicit;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getOfflineTimetableSnapshotKey(userUid: string): string {
  return `schoolaria_tt_offline_v1_${(userUid || 'anon').trim()}`;
}

export function getLocalTimetableNotifsKey(schoolId: string, userEmail: string): string {
  return `schoolaria_tt_local_notifs_v1_${schoolId}_${(userEmail || 'anon').trim().toLowerCase()}`;
}

export function saveTimetableOfflineSnapshot(
  snapshot: Omit<TimetableOfflineSnapshot, 'version' | 'savedAtIso'> & { savedAtIso?: string },
  storageOverride?: StorageLike | null
): void {
  const storage = getDefaultStorage(storageOverride);
  if (!storage || !snapshot.userUid || !snapshot.schoolId) return;

  const payload: TimetableOfflineSnapshot = {
    version: 1,
    schoolId: snapshot.schoolId,
    schoolName: snapshot.schoolName,
    academicYear: snapshot.academicYear,
    ownerId: snapshot.ownerId,
    userUid: snapshot.userUid,
    userEmail: snapshot.userEmail.trim().toLowerCase(),
    userName: snapshot.userName,
    role: snapshot.role,
    theme: snapshot.theme,
    serverMode: snapshot.serverMode,
    slots: snapshot.slots,
    savedAtIso: snapshot.savedAtIso ?? new Date().toISOString(),
  };

  try {
    storage.setItem(getOfflineTimetableSnapshotKey(snapshot.userUid), JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadTimetableOfflineSnapshot(
  userUid: string,
  expectedSchoolId?: string,
  expectedAcademicYear?: string,
  storageOverride?: StorageLike | null
): TimetableOfflineSnapshot | null {
  const storage = getDefaultStorage(storageOverride);
  if (!storage || !userUid) return null;

  try {
    const raw = storage.getItem(getOfflineTimetableSnapshotKey(userUid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TimetableOfflineSnapshot>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      !parsed.schoolId ||
      !parsed.academicYear ||
      !Array.isArray(parsed.slots)
    ) {
      return null;
    }

    if (expectedSchoolId && parsed.schoolId !== expectedSchoolId) {
      return null;
    }

    // Invalide automatiquement les créneaux mémorisés si l'école a changé d'année scolaire
    if (expectedAcademicYear && parsed.academicYear !== expectedAcademicYear) {
      if (!expectedSchoolId || parsed.schoolId === expectedSchoolId) {
        storage.removeItem(getOfflineTimetableSnapshotKey(userUid));
      }
      return null;
    }

    return parsed as TimetableOfflineSnapshot;
  } catch {
    return null;
  }
}

export function clearTimetableOfflineSnapshotForSchool(
  userUid: string,
  schoolId: string,
  storageOverride?: StorageLike | null
): void {
  const storage = getDefaultStorage(storageOverride);
  if (!storage || !userUid) return;
  try {
    const existing = loadTimetableOfflineSnapshot(userUid, undefined, undefined, storage);
    if (!existing || existing.schoolId === schoolId) {
      storage.removeItem(getOfflineTimetableSnapshotKey(userUid));
    }
  } catch {
    // Ignore storage errors
  }
}

export function buildOfflineWorkspaceFallback(snapshot: TimetableOfflineSnapshot): WorkspaceOption {
  const cleanEmail = snapshot.userEmail.trim().toLowerCase();
  return {
    key: `offline_${snapshot.schoolId}_${snapshot.role}`,
    school: {
      id: snapshot.schoolId,
      ownerId: snapshot.ownerId,
      schoolName: snapshot.schoolName,
      adminName: snapshot.userName || 'Établissement',
      academicYear: snapshot.academicYear,
      motto: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      registrationCode: '',
      theme: snapshot.theme ?? 'violet',
      serverMode: snapshot.serverMode ?? 'schoolaria',
      ownerEmail: snapshot.role === 'admin' ? cleanEmail : undefined,
      censeurEmails: snapshot.role === 'censeur' ? [cleanEmail] : [],
      teacherEmails: snapshot.role === 'teacher' ? [cleanEmail] : [],
      memberEmails: cleanEmail ? [cleanEmail] : [],
    },
    role: snapshot.role,
    membership:
      snapshot.role === 'admin'
        ? null
        : {
            id: `offline_mem_${snapshot.schoolId}_${snapshot.role}`,
            ownerId: snapshot.ownerId,
            schoolId: snapshot.schoolId,
            memberEmail: cleanEmail,
            memberName: snapshot.userName || cleanEmail,
            role: snapshot.role,
            assignedClasses: Array.from(new Set(snapshot.slots.map((s) => s.classe))),
            assignedSubject: '',
            assignedSubjects: [],
            childStudentIds: [],
          },
  };
}

export interface LocalTimetableNotificationRecord extends NotificationItem {
  academicYear: string;
}

export function loadLocalTimetableNotifications(
  schoolId: string,
  userEmail: string,
  academicYear?: string,
  nowMs: number = Date.now(),
  storageOverride?: StorageLike | null
): LocalTimetableNotificationRecord[] {
  const storage = getDefaultStorage(storageOverride);
  const cleanEmail = (userEmail || '').trim().toLowerCase();
  if (!storage || !schoolId || !cleanEmail) return [];

  try {
    const raw = storage.getItem(getLocalTimetableNotifsKey(schoolId, cleanEmail));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalTimetableNotificationRecord[];
    if (!Array.isArray(parsed)) return [];

    const kept = parsed.filter((item) => {
      if (!item || item.schoolId !== schoolId) return false;
      if (academicYear && item.academicYear && item.academicYear !== academicYear) return false;
      const expiresMs = item.expiresAt ? Date.parse(String(item.expiresAt)) : 0;
      if (expiresMs && expiresMs <= nowMs) return false;
      return true;
    });

    if (kept.length !== parsed.length) {
      storage.setItem(getLocalTimetableNotifsKey(schoolId, cleanEmail), JSON.stringify(kept));
    }
    return kept;
  } catch {
    return [];
  }
}

export function saveLocalTimetableNotification(
  params: {
    ownerId: string;
    schoolId: string;
    academicYear: string;
    userEmail: string;
    userName: string;
    userRole: UserRole;
    triggerKey: string;
    title: string;
    message: string;
    targetClasse: string;
    nowMs?: number;
  },
  storageOverride?: StorageLike | null
): LocalTimetableNotificationRecord {
  const nowMs = params.nowMs ?? Date.now();
  const cleanEmail = params.userEmail.trim().toLowerCase();
  const id = `local_tt_${params.triggerKey}`;
  const expiresAtIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();

  const record: LocalTimetableNotificationRecord = {
    id,
    ownerId: params.ownerId,
    schoolId: params.schoolId,
    academicYear: params.academicYear,
    type: 'timetable',
    title: params.title,
    message: params.message,
    targetClasse: params.targetClasse,
    audienceEmails: [cleanEmail],
    createdByEmail: cleanEmail,
    createdByName: params.userName,
    createdByRole: params.userRole,
    read: false,
    expiresAt: expiresAtIso,
    createdAt: new Date(nowMs).toISOString(),
  };

  const storage = getDefaultStorage(storageOverride);
  if (storage) {
    const existing = loadLocalTimetableNotifications(
      params.schoolId,
      cleanEmail,
      params.academicYear,
      nowMs,
      storage
    );
    const deduped = [record, ...existing.filter((item) => item.id !== id)].slice(0, 30);
    try {
      storage.setItem(getLocalTimetableNotifsKey(params.schoolId, cleanEmail), JSON.stringify(deduped));
    } catch {
      // Ignore storage error
    }
  }

  return record;
}

export function updateLocalTimetableNotificationState(
  schoolId: string,
  userEmail: string,
  action: { type: 'markRead'; id: string } | { type: 'dismiss'; id: string } | { type: 'clearSchool' },
  storageOverride?: StorageLike | null,
  nowMs: number = Date.now()
): void {
  const storage = getDefaultStorage(storageOverride);
  const cleanEmail = (userEmail || '').trim().toLowerCase();
  if (!storage || !schoolId || !cleanEmail) return;
  const key = getLocalTimetableNotifsKey(schoolId, cleanEmail);

  try {
    if (action.type === 'clearSchool') {
      storage.removeItem(key);
      return;
    }
    const existing = loadLocalTimetableNotifications(schoolId, cleanEmail, undefined, nowMs, storage);
    const next =
      action.type === 'markRead'
        ? existing.map((item) => (item.id === action.id ? { ...item, read: true } : item))
        : existing.filter((item) => item.id !== action.id);
    storage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockTimetableAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio context errors
  }
}

export function playClassChangeChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    // Double carillon distinct audible en salle / couloir
    playTone(659.25, 0, 0.26); // Mi5
    playTone(880, 0.18, 0.34); // La5
    playTone(1046.5, 0.42, 0.46); // Do6
  } catch {
    // Ignore autoplay / AudioContext blocks cleanly
  }
}

export async function sendDeviceTimetableNotification(
  title: string,
  body: string,
  tag?: string
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: tag || 'schoolaria-timetable-reminder',
    renotify: true,
    vibrate: [200, 100, 200],
  };

  if ('serviceWorker' in navigator) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    } catch {
      // Fallback to direct Notification API below
    }
  }

  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: options.tag,
    });
    return true;
  } catch {
    return false;
  }
}
