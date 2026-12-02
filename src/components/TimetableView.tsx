import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  Classroom,
  Membership,
  SchoolProfile,
  Student,
  Subject,
  TIMETABLE_DAYS,
  TimetableDay,
  TimetableSlot,
  UserRole,
  getEffectiveSubjectsForClass,
  sortClassrooms,
} from '../types/school.ts';
import {
  detectTimetableConflicts,
  findUpcomingTeacherTransition,
  getTimetableDayFromDate,
  sortTimetableSlots,
} from '../lib/timetableUtils.ts';
import {
  createTimetableSlot,
  deleteTimetableSlot,
  normalizeEmail,
  updateTimetableSlot,
} from '../lib/schoolService.ts';
import { formatReadableFirestoreError } from '../lib/firebase.ts';
import { formatAuthIdentifierForDisplay } from '../lib/phoneAuth.ts';

interface TimetableViewProps {
  ownerUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: UserRole;
  canEditTimetable: boolean;
  school: SchoolProfile;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  memberships: Membership[];
  slots: TimetableSlot[];
  soundMuted: boolean;
  isOnline?: boolean;
  offlineSavedAtIso?: string | null;
  onToggleSoundMuted: () => void;
  onTestTransitionAlert: () => void;
}

type FilterMode = 'mine' | 'class' | 'teacher';

export function TimetableView({
  ownerUid,
  actorEmail,
  actorName,
  actorRole,
  canEditTimetable,
  school,
  classrooms,
  students,
  subjects,
  memberships,
  slots,
  soundMuted,
  isOnline = true,
  offlineSavedAtIso = null,
  onToggleSoundMuted,
  onTestTransitionAlert,
}: TimetableViewProps) {
  const cleanActor = normalizeEmail(actorEmail);
  const sortedClassrooms = useMemo(() => sortClassrooms(classrooms), [classrooms]);

  const teacherOptions = useMemo(() => {
    const map = new Map<string, { email: string; name: string; subjectHint?: string }>();
    for (const m of memberships) {
      if (m.role !== 'teacher' && m.role !== 'censeur') continue;
      const em = normalizeEmail(m.memberEmail);
      if (!em || map.has(em)) continue;
      map.set(em, {
        email: em,
        name: m.memberName || em,
        subjectHint: m.assignedSubject || (m.role === 'censeur' ? 'Censeur' : ''),
      });
    }
    for (const s of slots) {
      const em = normalizeEmail(s.teacherEmail);
      if (em && !map.has(em)) {
        map.set(em, { email: em, name: s.teacherName || em });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [memberships, slots]);

  const parentChildClasses = useMemo(
    () => Array.from(new Set(students.filter((s) => s.status === 'actif').map((s) => s.classe))),
    [students]
  );

  const visibleClassOptions = useMemo(() => {
    if (actorRole === 'parent' && parentChildClasses.length > 0) {
      const filtered = sortedClassrooms.filter((c) => parentChildClasses.includes(c.name));
      return filtered.length > 0 ? filtered.map((c) => c.name) : parentChildClasses;
    }
    return sortedClassrooms.map((c) => c.name);
  }, [actorRole, parentChildClasses, sortedClassrooms]);

  const hasMyTeacherSlots = useMemo(
    () => slots.some((s) => normalizeEmail(s.teacherEmail) === cleanActor),
    [slots, cleanActor]
  );

  const [filterMode, setFilterMode] = useState<FilterMode>(() =>
    actorRole === 'teacher' ? 'mine' : 'class'
  );
  const [selectedClass, setSelectedClass] = useState<string>(
    () => visibleClassOptions[0] ?? ''
  );
  const [selectedTeacherEmail, setSelectedTeacherEmail] = useState<string>(
    () => (hasMyTeacherSlots ? cleanActor : teacherOptions[0]?.email ?? '')
  );
  const [mobileDay, setMobileDay] = useState<TimetableDay>(
    () => getTimetableDayFromDate(new Date()) ?? 'Lundi'
  );

  const effectiveClass = visibleClassOptions.includes(selectedClass)
    ? selectedClass
    : visibleClassOptions[0] ?? '';

  const effectiveTeacherEmail =
    teacherOptions.some((t) => t.email === selectedTeacherEmail)
      ? selectedTeacherEmail
      : teacherOptions[0]?.email ?? cleanActor;

  const filteredSlots = useMemo(() => {
    const list = slots.filter((s) => {
      if (filterMode === 'mine') {
        if (actorRole === 'parent') {
          return parentChildClasses.includes(s.classe);
        }
        return normalizeEmail(s.teacherEmail) === cleanActor;
      }
      if (filterMode === 'teacher') {
        return normalizeEmail(s.teacherEmail) === normalizeEmail(effectiveTeacherEmail);
      }
      return effectiveClass ? s.classe === effectiveClass : true;
    });
    return sortTimetableSlots(list);
  }, [
    slots,
    filterMode,
    actorRole,
    parentChildClasses,
    cleanActor,
    effectiveTeacherEmail,
    effectiveClass,
  ]);

  const slotsByDay = useMemo(() => {
    const map: Record<TimetableDay, TimetableSlot[]> = {
      Lundi: [],
      Mardi: [],
      Mercredi: [],
      Jeudi: [],
      Vendredi: [],
      Samedi: [],
    };
    for (const slot of filteredSlots) {
      if (map[slot.day]) {
        map[slot.day].push(slot);
      }
    }
    return map;
  }, [filteredSlots]);

  const upcomingTransition = useMemo(
    () => findUpcomingTeacherTransition(slots, cleanActor, new Date(), 60),
    [slots, cleanActor]
  );

  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
      if (res === 'granted') {
        setFeedback({
          type: 'success',
          text: 'Notifications appareil activées : vous recevrez le rappel 15 min avant chaque cours, même hors connexion.',
        });
      } else if (res === 'denied') {
        setFeedback({
          type: 'error',
          text: 'Notifications appareil refusées dans le navigateur. Réactivez-les dans les réglages du site pour recevoir l’alerte hors écran.',
        });
      }
    } catch {
      // Ignore permission rejection
    }
  };

  // Modal state (Censeur only)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);
  const [formClasse, setFormClasse] = useState<string>('');
  const [formDay, setFormDay] = useState<TimetableDay>('Lundi');
  const [formStartTime, setFormStartTime] = useState<string>('08:00');
  const [formEndTime, setFormEndTime] = useState<string>('09:00');
  const [formSubject, setFormSubject] = useState<string>('');
  const [formTeacherEmail, setFormTeacherEmail] = useState<string>('');
  const [formTeacherName, setFormTeacherName] = useState<string>('');
  const [formRoom, setFormRoom] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const modalSubjects = useMemo(() => {
    const targetCls = formClasse || effectiveClass;
    if (!targetCls) return subjects;
    const clsObj = classrooms.find((c) => c.name === targetCls);
    return getEffectiveSubjectsForClass(targetCls, subjects, clsObj);
  }, [formClasse, effectiveClass, classrooms, subjects]);

  const conflictCheck = useMemo(() => {
    if (!modalOpen) return null;
    return detectTimetableConflicts(slots, {
      id: editingSlot?.id,
      classe: formClasse,
      day: formDay,
      startTime: formStartTime,
      endTime: formEndTime,
      teacherEmail: formTeacherEmail,
    });
  }, [
    modalOpen,
    slots,
    editingSlot?.id,
    formClasse,
    formDay,
    formStartTime,
    formEndTime,
    formTeacherEmail,
  ]);

  const openCreateModal = (presetDay?: TimetableDay) => {
    if (!canEditTimetable) return;
    const defaultClasse =
      filterMode === 'class' && effectiveClass
        ? effectiveClass
        : visibleClassOptions[0] ?? '6ème A';
    const defaultTeacher =
      filterMode === 'teacher' && effectiveTeacherEmail
        ? teacherOptions.find((t) => t.email === effectiveTeacherEmail) ?? teacherOptions[0]
        : teacherOptions[0];

    const clsObj = classrooms.find((c) => c.name === defaultClasse);
    const defaultSubs = getEffectiveSubjectsForClass(defaultClasse, subjects, clsObj);

    setEditingSlot(null);
    setFormClasse(defaultClasse);
    setFormDay(presetDay ?? 'Lundi');
    setFormStartTime('08:00');
    setFormEndTime('09:00');
    setFormSubject(defaultSubs[0]?.name ?? 'Mathématiques');
    setFormTeacherEmail(defaultTeacher?.email ?? cleanActor);
    setFormTeacherName(defaultTeacher?.name ?? actorName);
    setFormRoom(clsObj?.room ?? '');
    setFeedback(null);
    setModalOpen(true);
  };

  const openEditModal = (slot: TimetableSlot) => {
    if (!canEditTimetable) return;
    setEditingSlot(slot);
    setFormClasse(slot.classe);
    setFormDay(slot.day);
    setFormStartTime(slot.startTime);
    setFormEndTime(slot.endTime);
    setFormSubject(slot.subjectName);
    setFormTeacherEmail(slot.teacherEmail);
    setFormTeacherName(slot.teacherName);
    setFormRoom(slot.room ?? '');
    setFeedback(null);
    setModalOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditTimetable) return;
    setFeedback(null);

    const check = detectTimetableConflicts(slots, {
      id: editingSlot?.id,
      classe: formClasse,
      day: formDay,
      startTime: formStartTime,
      endTime: formEndTime,
      teacherEmail: formTeacherEmail,
    });

    if (!check.validRange) {
      setFeedback({
        type: 'error',
        text: "L'heure de fin doit être strictement postérieure à l'heure de début.",
      });
      return;
    }

    if (check.teacherConflicts.length > 0) {
      const c = check.teacherConflicts[0];
      setFeedback({
        type: 'error',
        text: `Conflit professeur : ${c.teacherName} a déjà cours en ${c.classe} (${c.day} ${c.startTime}–${c.endTime}).`,
      });
      return;
    }

    if (check.classConflicts.length > 0) {
      const c = check.classConflicts[0];
      setFeedback({
        type: 'error',
        text: `Conflit classe : ${c.classe} a déjà ${c.subjectName} sur ce créneau (${c.day} ${c.startTime}–${c.endTime}).`,
      });
      return;
    }

    setSaving(true);
    try {
      const resolvedTeacherName =
        formTeacherName.trim() ||
        teacherOptions.find((t) => t.email === normalizeEmail(formTeacherEmail))?.name ||
        formTeacherEmail;
      if (editingSlot) {
        await updateTimetableSlot(editingSlot.id, ownerUid, school.id, {
          classe: formClasse,
          day: formDay,
          startTime: formStartTime,
          endTime: formEndTime,
          subjectName: formSubject,
          teacherEmail: formTeacherEmail,
          teacherName: resolvedTeacherName,
          room: formRoom,
          memberEmails: school.memberEmails ?? [],
        });
        setFeedback({ type: 'success', text: 'Créneau mis à jour dans l’emploi du temps.' });
      } else {
        await createTimetableSlot(ownerUid, school.id, {
          classe: formClasse,
          day: formDay,
          startTime: formStartTime,
          endTime: formEndTime,
          subjectName: formSubject,
          teacherEmail: formTeacherEmail,
          teacherName: resolvedTeacherName,
          room: formRoom,
          memberEmails: school.memberEmails ?? [],
        });
        setFeedback({ type: 'success', text: 'Créneau ajouté à l’emploi du temps.' });
      }
      setModalOpen(false);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: formatReadableFirestoreError(err, "Erreur lors de l'enregistrement du créneau."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = async (slot: TimetableSlot) => {
    if (!canEditTimetable) return;
    setDeletingId(slot.id);
    setFeedback(null);
    try {
      await deleteTimetableSlot(
        slot.id,
        ownerUid,
        school.id,
        `${slot.classe} · ${slot.day} ${slot.startTime}-${slot.endTime} · ${slot.subjectName}`
      );
      setFeedback({ type: 'success', text: 'Créneau supprimé.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: formatReadableFirestoreError(err, 'Erreur lors de la suppression du créneau.'),
      });
    } finally {
      setDeletingId(null);
    }
  };

  const activeScopeTitle =
    filterMode === 'mine'
      ? actorRole === 'parent'
        ? `Emploi du temps de mes enfants (${parentChildClasses.join(', ') || '—'})`
        : `Mon emploi du temps · ${actorName}`
      : filterMode === 'teacher'
      ? `Emploi du temps · ${teacherOptions.find((t) => t.email === effectiveTeacherEmail)?.name ?? effectiveTeacherEmail}`
      : `Emploi du temps · Classe ${effectiveClass || '—'}`;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="no-print rounded-2xl theme-surface-header p-5 sm:p-6 shadow-md border space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold theme-header-subtext">
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span>
                Emplois du temps · {school.schoolName} · {school.academicYear}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1">
              Emploi du temps permanent & Rappels 15 min
            </h1>
            <p className="text-xs theme-header-subtext mt-0.5">
              {canEditTimetable
                ? `Actif toute l’année scolaire ${school.academicYear} (réinitialisé à la clôture) · Modifiable à tout moment par le Censeur avec contrôle des conflits.`
                : `Actif toute l’année scolaire ${school.academicYear} · Modifiable par le Censeur uniquement · Rappels 15 min avant chaque cours, même sans connexion.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleSoundMuted}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border theme-header-chip text-xs font-semibold transition-colors whitespace-nowrap"
              title={soundMuted ? 'Activer le signal sonore' : 'Couper le signal sonore'}
            >
              {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{soundMuted ? 'Son coupé' : 'Sonnerie active'}</span>
            </button>

            {notifPerm !== 'unsupported' && notifPerm !== 'granted' && (
              <button
                type="button"
                onClick={handleRequestBrowserNotifications}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border theme-header-chip text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Bell className="w-4 h-4" />
                <span>Activer notifs appareil</span>
              </button>
            )}

            {(hasMyTeacherSlots || actorRole === 'teacher' || canEditTimetable) && (
              <button
                type="button"
                onClick={onTestTransitionAlert}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border theme-header-chip text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <BellRing className="w-4 h-4" />
                <span>Tester le rappel (15 min)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              disabled={filteredSlots.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border theme-header-chip text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimer</span>
            </button>

            {canEditTimetable && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl theme-nav-active text-xs font-bold shadow-xs transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Ajouter un créneau</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Bar */}
        <div className="pt-3 border-t border-current/15 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl theme-header-chip border gap-1">
            {(actorRole === 'teacher' || actorRole === 'parent' || hasMyTeacherSlots) && (
              <button
                type="button"
                onClick={() => setFilterMode('mine')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  filterMode === 'mine' ? 'theme-nav-active shadow-xs' : 'theme-nav-inactive'
                }`}
              >
                {actorRole === 'parent' ? 'Mes enfants' : 'Mon emploi du temps'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterMode('class')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                filterMode === 'class' ? 'theme-nav-active shadow-xs' : 'theme-nav-inactive'
              }`}
            >
              Par classe
            </button>
            {actorRole !== 'parent' && (
              <button
                type="button"
                onClick={() => setFilterMode('teacher')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  filterMode === 'teacher' ? 'theme-nav-active shadow-xs' : 'theme-nav-inactive'
                }`}
              >
                Par professeur
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filterMode === 'class' && (
              <select
                value={effectiveClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="theme-input px-3 py-2 rounded-xl bg-white border border-zinc-200 text-zinc-900 text-xs font-bold min-w-[160px]"
              >
                {visibleClassOptions.map((c) => (
                  <option key={c} value={c}>
                    Classe : {c}
                  </option>
                ))}
              </select>
            )}
            {filterMode === 'teacher' && (
              <select
                value={effectiveTeacherEmail}
                onChange={(e) => setSelectedTeacherEmail(e.target.value)}
                className="theme-input px-3 py-2 rounded-xl bg-white border border-zinc-200 text-zinc-900 text-xs font-bold min-w-[210px]"
              >
                {teacherOptions.map((t) => (
                  <option key={t.email} value={t.email}>
                    {t.name} {t.subjectHint ? `(${t.subjectHint})` : ''}
                  </option>
                ))}
              </select>
            )}

            {!canEditTimetable && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl theme-header-chip border text-[11px] font-semibold">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Lecture seule (Censeur uniquement)</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Offline & 15-min Reminder Readiness Strip */}
      <div className="no-print bg-white/95 border theme-border-soft rounded-2xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-700">
          <span className="font-bold text-zinc-900">
            Mémoire hors connexion ({school.academicYear})
          </span>
          <span aria-hidden="true" className="text-zinc-300">·</span>
          <span className="font-mono-nums">
            {slots.length} créneau{slots.length > 1 ? 'x' : ''} enregistré{slots.length > 1 ? 's' : ''} sur cet appareil
          </span>
          {offlineSavedAtIso && (
            <>
              <span aria-hidden="true" className="text-zinc-300">·</span>
              <span className="text-zinc-500 font-mono-nums">
                Synchro locale {new Date(offlineSavedAtIso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-600">
          <span className={isOnline ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
            {isOnline ? 'En ligne' : 'Hors connexion — alertes locales actives'}
          </span>
          <span aria-hidden="true" className="text-zinc-300">·</span>
          <span>Rappel 15 min avant chaque cours</span>
          <span aria-hidden="true" className="text-zinc-300">·</span>
          <span>
            Notif appareil :{' '}
            <strong className={notifPerm === 'granted' ? 'text-emerald-700' : 'text-zinc-800'}>
              {notifPerm === 'granted'
                ? 'Autorisée'
                : notifPerm === 'denied'
                ? 'Bloquée'
                : notifPerm === 'unsupported'
                ? 'Indisponible'
                : 'À activer'}
            </strong>
          </span>
        </div>
      </div>

      {/* Live Teacher Transition Status */}
      {(hasMyTeacherSlots || actorRole === 'teacher') && upcomingTransition && (
        <div className="no-print bg-white/95 border theme-border-soft rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl theme-btn-primary flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-extrabold theme-text-ink">
                {upcomingTransition.isExactTransition
                  ? `Cours en démarrage maintenant · ${upcomingTransition.nextSlot.classe}`
                  : `Prochain cours dans ${upcomingTransition.minutesUntilStart} min · ${upcomingTransition.nextSlot.classe}`}
              </p>
              <p className="text-xs text-zinc-600 mt-0.5 font-mono-nums">
                {upcomingTransition.nextSlot.startTime} – {upcomingTransition.nextSlot.endTime} ·{' '}
                <strong>{upcomingTransition.nextSlot.subjectName}</strong>
                {upcomingTransition.nextSlot.room ? ` · Salle ${upcomingTransition.nextSlot.room}` : ''}
                {upcomingTransition.previousSlot
                  ? ` (après ${upcomingTransition.previousSlot.classe} à ${upcomingTransition.previousSlot.endTime})`
                  : ''}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold theme-text-accent shrink-0 font-mono-nums">
            {upcomingTransition.minutesUntilStart <= 15
              ? 'Rappel 15 min déclenché'
              : 'Rappel automatique à T-15 min'}
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`no-print px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="font-bold hover:underline">
            Fermer
          </button>
        </div>
      )}

      {/* Printable & Interactive Weekly Schedule */}
      <div className="print-only-container bg-white/95 border theme-border-soft rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b theme-border-soft theme-pill-soft flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold theme-text-accent">
              {school.schoolName} · {school.academicYear}
            </p>
            <h2 className="text-base font-extrabold text-zinc-900">{activeScopeTitle}</h2>
          </div>
          <span className="text-xs font-mono-nums font-bold text-zinc-600">
            {filteredSlots.length} créneau{filteredSlots.length > 1 ? 'x' : ''} / semaine
          </span>
        </div>

        {/* Mobile Day Selector */}
        <div className="no-print md:hidden p-3 border-b border-zinc-100 flex items-center gap-1.5 overflow-x-auto">
          {TIMETABLE_DAYS.map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => setMobileDay(day)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap border transition-colors ${
                mobileDay === day
                  ? 'theme-btn-primary border-transparent'
                  : 'bg-white text-zinc-600 border-zinc-200'
              }`}
            >
              {day.slice(0, 3)} ({slotsByDay[day].length})
            </button>
          ))}
        </div>

        {/* Desktop 6-day column grid + print */}
        <div className="p-4">
          {filteredSlots.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <CalendarDays className="w-10 h-10 mx-auto text-zinc-300" />
              <div>
                <p className="text-sm font-bold text-zinc-900">Aucun cours planifié pour cette sélection</p>
                <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                  {canEditTimetable
                    ? 'Ajoutez les créneaux horaires des professeurs et classes pour activer les notifications automatiques de changement de classe.'
                    : 'Le Censeur n’a pas encore publié de créneau horaire pour cette vue.'}
                </p>
              </div>
              {canEditTimetable && (
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="no-print inline-flex items-center gap-1.5 px-4 py-2 rounded-xl theme-btn-primary text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Planifier un premier cours
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {TIMETABLE_DAYS.map((day) => {
                const dayList = slotsByDay[day];
                const hiddenOnMobile = mobileDay !== day ? 'hidden md:flex' : 'flex';
                return (
                  <div
                    key={day}
                    className={`${hiddenOnMobile} print:flex flex-col border border-zinc-200 rounded-xl bg-zinc-50/50 overflow-hidden`}
                  >
                    <div className="px-3 py-2.5 bg-zinc-100/90 border-b border-zinc-200 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-zinc-900 uppercase tracking-wide">
                        {day}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-mono-nums text-zinc-500">
                          {dayList.length}
                        </span>
                        {canEditTimetable && (
                          <button
                            type="button"
                            onClick={() => openCreateModal(day)}
                            title={`Ajouter un cours le ${day}`}
                            className="no-print p-1 rounded-md hover:bg-white text-zinc-600 hover:text-zinc-900"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-2.5 space-y-2 flex-1">
                      {dayList.length === 0 ? (
                        <p className="text-[11px] text-zinc-400 italic py-4 text-center">Libre</p>
                      ) : (
                        dayList.map((slot) => (
                          <div
                            key={slot.id}
                            className="bg-white border theme-border-soft rounded-xl p-2.5 space-y-1.5 shadow-2xs"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold font-mono-nums theme-text-accent">
                                <Clock className="w-3 h-3 shrink-0" />
                                {slot.startTime}–{slot.endTime}
                              </span>
                              <span className="text-[11px] font-extrabold text-zinc-900 bg-zinc-100 px-1.5 py-0.5 rounded">
                                {slot.classe}
                              </span>
                            </div>

                            <p className="text-xs font-bold text-zinc-900 leading-snug">
                              {slot.subjectName}
                            </p>

                            <div className="text-[11px] text-zinc-600 space-y-0.5">
                              <p className="inline-flex items-center gap-1 truncate max-w-full">
                                <User className="w-3 h-3 shrink-0 text-zinc-400" />
                                <span className="truncate">{slot.teacherName}</span>
                              </p>
                              {slot.room && (
                                <p className="inline-flex items-center gap-1 text-zinc-500 ml-2">
                                  <MapPin className="w-3 h-3 shrink-0 text-zinc-400" />
                                  <span>{slot.room}</span>
                                </p>
                              )}
                            </div>

                            {canEditTimetable && (
                              <div className="no-print pt-1.5 border-t border-zinc-100 flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(slot)}
                                  className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100"
                                  title="Modifier ce créneau"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === slot.id}
                                  onClick={() => handleDeleteSlot(slot)}
                                  className="p-1 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                  title="Supprimer ce créneau"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Modal (Censeur ONLY) */}
      {canEditTimetable &&
        modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-zinc-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full max-h-[92dvh] overflow-y-auto p-5 sm:p-6 border theme-border-soft shadow-xl space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-zinc-900">
                    {editingSlot ? 'Modifier le créneau horaire' : 'Ajouter un cours à l’emploi du temps'}
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Permanent sur l’année {school.academicYear}. Le professeur est prévenu 15 min avant ce cours, même sans connexion.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {conflictCheck && conflictCheck.hasConflict && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1">
                  {!conflictCheck.validRange && (
                    <p className="font-bold">L’heure de fin doit être après l’heure de début.</p>
                  )}
                  {conflictCheck.teacherConflicts.map((c) => (
                    <p key={c.id}>
                      <strong>Chevauchement prof :</strong> {c.teacherName} enseigne déjà en{' '}
                      <strong>{c.classe}</strong> ({c.startTime}–{c.endTime}).
                    </p>
                  ))}
                  {conflictCheck.classConflicts.map((c) => (
                    <p key={c.id}>
                      <strong>Chevauchement classe :</strong> {c.classe} a déjà{' '}
                      <strong>{c.subjectName}</strong> ({c.startTime}–{c.endTime}).
                    </p>
                  ))}
                </div>
              )}

              <form onSubmit={handleSaveSlot} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Classe *</label>
                    <select
                      required
                      value={formClasse}
                      onChange={(e) => setFormClasse(e.target.value)}
                      className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white font-semibold outline-none"
                    >
                      {sortedClassrooms.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} ({c.cycle})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Jour *</label>
                    <select
                      required
                      value={formDay}
                      onChange={(e) => setFormDay(e.target.value as TimetableDay)}
                      className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white font-semibold outline-none"
                    >
                      {TIMETABLE_DAYS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Début *</label>
                    <input
                      type="time"
                      required
                      value={formStartTime}
                      onChange={(e) => setFormStartTime(e.target.value)}
                      className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 font-mono-nums outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Fin *</label>
                    <input
                      type="time"
                      required
                      value={formEndTime}
                      onChange={(e) => setFormEndTime(e.target.value)}
                      className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 font-mono-nums outline-none"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block font-semibold text-zinc-700 mb-1">Salle</label>
                    <input
                      type="text"
                      value={formRoom}
                      onChange={(e) => setFormRoom(e.target.value)}
                      placeholder="Ex : Salle 4"
                      className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Matière *</label>
                  <input
                    type="text"
                    required
                    list="timetable-subject-suggestions"
                    value={formSubject}
                    onChange={(e) => setFormSubject(e.target.value)}
                    placeholder="Ex : Mathématiques"
                    className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 outline-none"
                  />
                  <datalist id="timetable-subject-suggestions">
                    {modalSubjects.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">
                      Professeur (compte connecté) *
                    </label>
                    <select
                      value={
                        teacherOptions.some((t) => t.email === normalizeEmail(formTeacherEmail))
                          ? normalizeEmail(formTeacherEmail)
                          : '__custom__'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          setFormTeacherEmail('');
                          setFormTeacherName('');
                        } else {
                          const found = teacherOptions.find((t) => t.email === val);
                          setFormTeacherEmail(val);
                          if (found) setFormTeacherName(found.name);
                        }
                      }}
                      className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white font-semibold outline-none"
                    >
                      {teacherOptions.map((t) => (
                        <option key={t.email} value={t.email}>
                          {t.name} ({formatAuthIdentifierForDisplay(t.email)})
                        </option>
                      ))}
                      <option value="__custom__">Autre e-mail / téléphone...</option>
                    </select>
                  </div>

                  {!teacherOptions.some((t) => t.email === normalizeEmail(formTeacherEmail)) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-zinc-700 mb-1">
                          E-mail ou téléphone du prof *
                        </label>
                        <input
                          type="text"
                          required
                          value={formTeacherEmail}
                          onChange={(e) => setFormTeacherEmail(e.target.value)}
                          placeholder="prof@ecole.com ou 90123456"
                          className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-zinc-700 mb-1">Nom affiché *</label>
                        <input
                          type="text"
                          required
                          value={formTeacherName}
                          onChange={(e) => setFormTeacherName(e.target.value)}
                          placeholder="Prof. Kossi"
                          className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-zinc-200 font-semibold text-zinc-600 hover:bg-zinc-50"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={saving || Boolean(conflictCheck?.hasConflict)}
                    className="theme-btn-primary px-5 py-2 rounded-xl font-bold disabled:opacity-50"
                  >
                    {saving
                      ? 'Enregistrement...'
                      : editingSlot
                      ? 'Mettre à jour'
                      : 'Enregistrer le créneau'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
