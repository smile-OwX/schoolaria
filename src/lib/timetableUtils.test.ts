import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectTimetableConflicts,
  findUpcomingTeacherTransition,
  isPeriodLockedForClass,
  summarizeAttendanceForStudent,
} from './timetableUtils.ts';
import {
  buildOfflineWorkspaceFallback,
  clearTimetableOfflineSnapshotForSchool,
  loadLocalTimetableNotifications,
  loadTimetableOfflineSnapshot,
  saveLocalTimetableNotification,
  saveTimetableOfflineSnapshot,
  updateLocalTimetableNotificationState,
  type StorageLike,
} from './timetableOffline.ts';
import type { AttendanceEvent, PeriodLock, TimetableSlot } from '../types/school.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, val) => {
      map.set(key, val);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

const baseSlot = (overrides: Partial<TimetableSlot>): TimetableSlot => ({
  id: 'slot_1',
  ownerId: 'owner1',
  schoolId: 'school1',
  classe: '6ème A',
  day: 'Lundi',
  startTime: '08:00',
  endTime: '10:00',
  subjectName: 'Mathématiques',
  teacherEmail: 'prof.math@ecole.tg',
  teacherName: 'M. Mensah',
  ...overrides,
});

test('detectTimetableConflicts detects teacher double-booking and class time overlaps', () => {
  const existing = [
    baseSlot({ id: 's1', classe: '6ème A', day: 'Lundi', startTime: '08:00', endTime: '10:00', teacherEmail: 'prof.math@ecole.tg' }),
  ];

  // Même prof à la même heure dans une autre classe
  const teacherConflict = detectTimetableConflicts(existing, {
    classe: '5ème A',
    day: 'Lundi',
    startTime: '09:00',
    endTime: '11:00',
    teacherEmail: 'prof.math@ecole.tg',
  });
  assert.equal(teacherConflict.hasConflict, true);
  assert.equal(teacherConflict.teacherConflicts.length, 1);
  assert.equal(teacherConflict.classConflicts.length, 0);

  // Même classe occupée par un autre prof à la même heure
  const classConflict = detectTimetableConflicts(existing, {
    classe: '6ème A',
    day: 'Lundi',
    startTime: '09:30',
    endTime: '10:30',
    teacherEmail: 'prof.fr@ecole.tg',
  });
  assert.equal(classConflict.hasConflict, true);
  assert.equal(classConflict.classConflicts.length, 1);

  // Créneau collé 10:00 -> 12:00 sans chevauchement
  const backToBack = detectTimetableConflicts(existing, {
    classe: '5ème A',
    day: 'Lundi',
    startTime: '10:00',
    endTime: '12:00',
    teacherEmail: 'prof.math@ecole.tg',
  });
  assert.equal(backToBack.hasConflict, false);
});

test('findUpcomingTeacherTransition defaults to 15 min before each class and exposes previous class', () => {
  const slots: TimetableSlot[] = [
    baseSlot({ id: 's1', classe: '6ème A', day: 'Lundi', startTime: '08:00', endTime: '10:00' }),
    baseSlot({ id: 's2', classe: '5ème B', day: 'Lundi', startTime: '10:00', endTime: '12:00', room: 'Salle 4' }),
  ];

  // Lundi 09:44 -> 16 min avant -> pas encore déclenché
  const monday944 = new Date(2026, 10, 30, 9, 44, 0);
  assert.equal(findUpcomingTeacherTransition(slots, 'prof.math@ecole.tg', monday944), null);

  // Lundi 09:45 -> exactement 15 minutes avant -> déclenché
  const monday945 = new Date(2026, 10, 30, 9, 45, 0);
  const hit15 = findUpcomingTeacherTransition(slots, 'prof.math@ecole.tg', monday945);
  assert.ok(hit15);
  assert.equal(hit15.nextSlot.id, 's2');
  assert.equal(hit15.previousSlot?.id, 's1');
  assert.equal(hit15.minutesUntilStart, 15);
  assert.equal(hit15.isExactTransition, false);
  assert.equal(hit15.triggerKey, '2026-11-30__s2');

  // Lundi 10:00 -> transition exacte
  const monday1000 = new Date(2026, 10, 30, 10, 0, 0);
  const exact = findUpcomingTeacherTransition(slots, 'prof.math@ecole.tg', monday1000);
  assert.ok(exact);
  assert.equal(exact.isExactTransition, true);

  // Paramètre explicite 5 min toujours supporté
  const monday952 = new Date(2026, 10, 30, 9, 52, 0);
  assert.equal(findUpcomingTeacherTransition(slots, 'prof.math@ecole.tg', monday952, 5), null);
});

test('offline timetable snapshot persists across sessions and invalidates when academic year changes', () => {
  const storage = createMemoryStorage();
  const slots = [baseSlot({ id: 's1', classe: '3ème A', startTime: '14:00', endTime: '16:00' })];

  saveTimetableOfflineSnapshot(
    {
      schoolId: 'school1',
      schoolName: 'CEG Lomé',
      academicYear: '2026-2027',
      ownerId: 'owner1',
      userUid: 'uid_prof',
      userEmail: 'prof.math@ecole.tg',
      userName: 'M. Mensah',
      role: 'teacher',
      slots,
      savedAtIso: '2026-11-30T07:00:00.000Z',
    },
    storage
  );

  // Hydratation sur la même année scolaire
  const loaded = loadTimetableOfflineSnapshot('uid_prof', 'school1', '2026-2027', storage);
  assert.ok(loaded);
  assert.equal(loaded.slots.length, 1);
  assert.equal(loaded.slots[0].classe, '3ème A');

  // Reconstruction d'un workspace de secours hors ligne
  const fallbackWs = buildOfflineWorkspaceFallback(loaded);
  assert.equal(fallbackWs.school.id, 'school1');
  assert.equal(fallbackWs.school.academicYear, '2026-2027');
  assert.equal(fallbackWs.role, 'teacher');

  // Passage à une nouvelle année scolaire -> cache invalidé et purgé
  const nextYearLoaded = loadTimetableOfflineSnapshot('uid_prof', 'school1', '2027-2028', storage);
  assert.equal(nextYearLoaded, null);
  assert.equal(loadTimetableOfflineSnapshot('uid_prof', 'school1', '2026-2027', storage), null);

  // Suppression manuelle lors de la clôture
  saveTimetableOfflineSnapshot(
    {
      schoolId: 'school1',
      schoolName: 'CEG Lomé',
      academicYear: '2026-2027',
      ownerId: 'owner1',
      userUid: 'uid_prof',
      userEmail: 'prof.math@ecole.tg',
      userName: 'M. Mensah',
      role: 'teacher',
      slots,
    },
    storage
  );
  clearTimetableOfflineSnapshotForSchool('uid_prof', 'school1', storage);
  assert.equal(loadTimetableOfflineSnapshot('uid_prof', 'school1', '2026-2027', storage), null);
});

test('local offline timetable notifications save, mark read, and clear cleanly', () => {
  const storage = createMemoryStorage();
  const baseMs = Date.UTC(2026, 10, 30, 9, 45, 0);

  const saved = saveLocalTimetableNotification(
    {
      ownerId: 'owner1',
      schoolId: 'school1',
      academicYear: '2026-2027',
      userEmail: 'prof.math@ecole.tg',
      userName: 'M. Mensah',
      userRole: 'teacher',
      triggerKey: '2026-11-30__s2',
      title: 'Cours imminent · 5ème B',
      message: 'Dans 15 min (10:00) — Mathématiques · Salle 4',
      targetClasse: '5ème B',
      nowMs: baseMs,
    },
    storage
  );
  assert.equal(saved.id, 'local_tt_2026-11-30__s2');
  assert.equal(saved.read, false);

  let list = loadLocalTimetableNotifications('school1', 'prof.math@ecole.tg', '2026-2027', baseMs + 1000, storage);
  assert.equal(list.length, 1);

  updateLocalTimetableNotificationState('school1', 'prof.math@ecole.tg', { type: 'markRead', id: saved.id }, storage, baseMs + 1500);
  list = loadLocalTimetableNotifications('school1', 'prof.math@ecole.tg', '2026-2027', baseMs + 2000, storage);
  assert.equal(list[0].read, true);

  // Changement d'année scolaire -> ignoré
  assert.equal(
    loadLocalTimetableNotifications('school1', 'prof.math@ecole.tg', '2027-2028', baseMs + 2000, storage).length,
    0
  );

  updateLocalTimetableNotificationState('school1', 'prof.math@ecole.tg', { type: 'dismiss', id: saved.id }, storage, baseMs + 2500);
  assert.equal(
    loadLocalTimetableNotifications('school1', 'prof.math@ecole.tg', '2026-2027', baseMs + 3000, storage).length,
    0
  );
});

test('summarizeAttendanceForStudent tracks cumulative absence hours and lateness counts separately per period', () => {
  const events: AttendanceEvent[] = [
    {
      id: 'e1',
      ownerId: 'o1',
      schoolId: 'sc1',
      studentId: 'stu1',
      studentName: 'Koffi',
      classe: '6ème A',
      trimester: 1,
      type: 'absence',
      hours: 2,
      subjectName: 'Maths',
      teacherEmail: 'p@ecole.tg',
      teacherName: 'Prof',
      dateIso: '2026-11-10',
      justified: false,
    },
    {
      id: 'e2',
      ownerId: 'o1',
      schoolId: 'sc1',
      studentId: 'stu1',
      studentName: 'Koffi',
      classe: '6ème A',
      trimester: 1,
      type: 'retard',
      hours: 0,
      subjectName: 'Français',
      teacherEmail: 'p@ecole.tg',
      teacherName: 'Prof',
      dateIso: '2026-11-11',
      justified: false,
    },
    {
      id: 'e3',
      ownerId: 'o1',
      schoolId: 'sc1',
      studentId: 'stu1',
      studentName: 'Koffi',
      classe: '6ème A',
      trimester: 1,
      type: 'retard',
      hours: 0,
      subjectName: 'Anglais',
      teacherEmail: 'p@ecole.tg',
      teacherName: 'Prof',
      dateIso: '2026-11-12',
      justified: true,
    },
    {
      id: 'e4',
      ownerId: 'o1',
      schoolId: 'sc1',
      studentId: 'stu1',
      studentName: 'Koffi',
      classe: '6ème A',
      trimester: 2,
      type: 'absence',
      hours: 1,
      subjectName: 'SVT',
      teacherEmail: 'p@ecole.tg',
      teacherName: 'Prof',
      dateIso: '2027-01-12',
      justified: true,
    },
  ];

  const t1 = summarizeAttendanceForStudent(events, 'stu1', 1);
  assert.equal(t1.absenceHours, 2);
  assert.equal(t1.absenceCount, 1);
  assert.equal(t1.retardCount, 2);
  assert.equal(t1.justifiedRetardCount, 1);
});

test('isPeriodLockedForClass checks cycle and period lock accurately', () => {
  const locks: PeriodLock[] = [
    {
      id: 'plock_s1_college_T1',
      ownerId: 'o1',
      schoolId: 's1',
      cycle: 'Collège',
      trimester: 1,
      locked: true,
      lockedByEmail: 'c@ecole.tg',
      lockedByName: 'Censeur',
      lockedAtIso: '2026-11-29T10:00:00Z',
    },
  ];
  assert.equal(isPeriodLockedForClass(locks, '6ème A', 1), true);
  assert.equal(isPeriodLockedForClass(locks, '6ème A', 2), false);
  assert.equal(isPeriodLockedForClass(locks, 'Tle D', 1), false);
});
