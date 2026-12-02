import {
  TIMETABLE_DAYS,
  getCycleForClass,
} from '../types/school.ts';
import type {
  AttendanceEvent,
  Classroom,
  CycleType,
  PeriodLock,
  TimetableDay,
  TimetableSlot,
} from '../types/school.ts';

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((hhmm ?? '').trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatMinutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getTimetableDayFromDate(date: Date): TimetableDay | null {
  const jsDay = date.getDay(); // 0=Dim, 1=Lun .. 6=Sam
  if (jsDay >= 1 && jsDay <= 6) {
    return TIMETABLE_DAYS[jsDay - 1];
  }
  return null;
}

export function getDateIsoLocal(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export interface TimetableConflictCheck {
  validRange: boolean;
  teacherConflicts: TimetableSlot[];
  classConflicts: TimetableSlot[];
  hasConflict: boolean;
}

export function detectTimetableConflicts(
  existingSlots: readonly TimetableSlot[],
  candidate: {
    id?: string;
    classe: string;
    day: TimetableDay;
    startTime: string;
    endTime: string;
    teacherEmail: string;
  }
): TimetableConflictCheck {
  const startMin = parseTimeToMinutes(candidate.startTime);
  const endMin = parseTimeToMinutes(candidate.endTime);

  if (startMin === null || endMin === null || endMin <= startMin) {
    return {
      validRange: false,
      teacherConflicts: [],
      classConflicts: [],
      hasConflict: true,
    };
  }

  const targetEmail = (candidate.teacherEmail ?? '').trim().toLowerCase();
  const targetClass = (candidate.classe ?? '').trim();

  const teacherConflicts: TimetableSlot[] = [];
  const classConflicts: TimetableSlot[] = [];

  for (const slot of existingSlots) {
    if (candidate.id && slot.id === candidate.id) continue;
    if (slot.day !== candidate.day) continue;

    const sMin = parseTimeToMinutes(slot.startTime);
    const eMin = parseTimeToMinutes(slot.endTime);
    if (sMin === null || eMin === null) continue;

    const overlaps = startMin < eMin && endMin > sMin;
    if (!overlaps) continue;

    if (targetEmail && slot.teacherEmail.trim().toLowerCase() === targetEmail) {
      teacherConflicts.push(slot);
    }
    if (targetClass && slot.classe.trim() === targetClass) {
      classConflicts.push(slot);
    }
  }

  return {
    validRange: true,
    teacherConflicts,
    classConflicts,
    hasConflict: teacherConflicts.length > 0 || classConflicts.length > 0,
  };
}

export interface UpcomingTeacherTransition {
  nextSlot: TimetableSlot;
  previousSlot: TimetableSlot | null;
  minutesUntilStart: number;
  isExactTransition: boolean;
  dateIso: string;
  triggerKey: string;
}

/**
 * Détecte pour un professeur donné si un cours ou un changement de classe
 * arrive dans les 15 prochaines minutes (paramétrable) ou vient tout juste de démarrer (dans la minute).
 */
export function findUpcomingTeacherTransition(
  slots: readonly TimetableSlot[],
  teacherEmail: string,
  now: Date = new Date(),
  leadMinutes = 15
): UpcomingTeacherTransition | null {
  const cleanEmail = (teacherEmail ?? '').trim().toLowerCase();
  if (!cleanEmail) return null;

  const todayName = getTimetableDayFromDate(now);
  if (!todayName) return null;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const dateIso = getDateIsoLocal(now);

  const daySlots = slots
    .filter(
      (s) =>
        s.day === todayName &&
        s.teacherEmail.trim().toLowerCase() === cleanEmail &&
        parseTimeToMinutes(s.startTime) !== null &&
        parseTimeToMinutes(s.endTime) !== null
    )
    .sort(
      (a, b) =>
        (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0)
    );

  if (daySlots.length === 0) return null;

  for (let i = 0; i < daySlots.length; i++) {
    const slot = daySlots[i];
    const startMin = parseTimeToMinutes(slot.startTime)!;
    const diff = startMin - currentMinutes;
    if (diff >= -1 && diff <= leadMinutes) {
      const prev = i > 0 ? daySlots[i - 1] : null;
      return {
        nextSlot: slot,
        previousSlot: prev,
        minutesUntilStart: diff,
        isExactTransition: diff <= 0,
        dateIso,
        triggerKey: `${dateIso}__${slot.id}`,
      };
    }
  }

  return null;
}

export function sortTimetableSlots(slots: readonly TimetableSlot[]): TimetableSlot[] {
  return [...slots].sort((a, b) => {
    const dayDiff = TIMETABLE_DAYS.indexOf(a.day) - TIMETABLE_DAYS.indexOf(b.day);
    if (dayDiff !== 0) return dayDiff;
    const startA = parseTimeToMinutes(a.startTime) ?? 0;
    const startB = parseTimeToMinutes(b.startTime) ?? 0;
    if (startA !== startB) return startA - startB;
    return a.classe.localeCompare(b.classe, 'fr');
  });
}

export interface StudentAttendanceSummary {
  absenceHours: number;
  justifiedAbsenceHours: number;
  unjustifiedAbsenceHours: number;
  absenceCount: number;
  retardCount: number;
  justifiedRetardCount: number;
}

export function summarizeAttendanceForStudent(
  events: readonly AttendanceEvent[],
  studentId: string,
  trimester?: 1 | 2 | 3
): StudentAttendanceSummary {
  let absenceHours = 0;
  let justifiedAbsenceHours = 0;
  let unjustifiedAbsenceHours = 0;
  let absenceCount = 0;
  let retardCount = 0;
  let justifiedRetardCount = 0;

  for (const ev of events) {
    if (ev.studentId !== studentId) continue;
    if (trimester !== undefined && ev.trimester !== trimester) continue;
    if (ev.type === 'absence') {
      const h = Math.max(0, Math.round(ev.hours || 0));
      absenceHours += h;
      absenceCount += 1;
      if (ev.justified) justifiedAbsenceHours += h;
      else unjustifiedAbsenceHours += h;
    } else if (ev.type === 'retard') {
      retardCount += 1;
      if (ev.justified) justifiedRetardCount += 1;
    }
  }

  return {
    absenceHours,
    justifiedAbsenceHours,
    unjustifiedAbsenceHours,
    absenceCount,
    retardCount,
    justifiedRetardCount,
  };
}

export function summarizeAttendanceByStudent(
  events: readonly AttendanceEvent[],
  trimester?: 1 | 2 | 3
): Record<string, StudentAttendanceSummary> {
  const map: Record<string, StudentAttendanceSummary> = {};
  for (const ev of events) {
    if (trimester !== undefined && ev.trimester !== trimester) continue;
    if (!map[ev.studentId]) {
      map[ev.studentId] = {
        absenceHours: 0,
        justifiedAbsenceHours: 0,
        unjustifiedAbsenceHours: 0,
        absenceCount: 0,
        retardCount: 0,
        justifiedRetardCount: 0,
      };
    }
    const target = map[ev.studentId];
    if (ev.type === 'absence') {
      const h = Math.max(0, Math.round(ev.hours || 0));
      target.absenceHours += h;
      target.absenceCount += 1;
      if (ev.justified) target.justifiedAbsenceHours += h;
      else target.unjustifiedAbsenceHours += h;
    } else if (ev.type === 'retard') {
      target.retardCount += 1;
      if (ev.justified) target.justifiedRetardCount += 1;
    }
  }
  return map;
}

export function isPeriodLockedForClass(
  periodLocks: readonly PeriodLock[],
  classe: string,
  trimester: 1 | 2 | 3,
  classrooms: readonly Classroom[] = []
): boolean {
  const cycle: CycleType = getCycleForClass(classe, classrooms as Classroom[]);
  return isPeriodLockedForCycle(periodLocks, cycle, trimester);
}

export function isPeriodLockedForCycle(
  periodLocks: readonly PeriodLock[],
  cycle: CycleType,
  trimester: 1 | 2 | 3
): boolean {
  const found = periodLocks.find((l) => l.cycle === cycle && l.trimester === trimester);
  return Boolean(found?.locked);
}
