import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  MoreHorizontal,
  Printer,
  Download,
  ArrowUpDown,
  BookOpen,
  FileText,
  Save,
  Plus,
  Trash2,
  X,
  Search,
  CheckCircle2,
  BellRing,
  Sparkles,
  AlertCircle,
  UserCheck,
  Pencil,
  Lock,
  Clock,
  Check,
} from 'lucide-react';
import {
  AttendanceEvent,
  Classroom,
  GradeRecord,
  Membership,
  PeriodLock,
  SchoolProfile,
  Student,
  Subject,
  UserRole,
  canNotifyParents,
  computeMoyClasse,
  computeMoyMatiere,
  doesTeacherMatchSubject,
  getAutoAppreciation,
  getClassroomTheme,
  getCycleForClass,
  getEffectiveSubjectsForClass,
  getPeriodLabel,
  getPeriodShortLabel,
  getPeriodsForCycle,
  isExamClass,
  isSubjectExcludedFromExamBlanc,
} from '../types/school.ts';
import {
  createMembership,
  createNotification,
  createSubject,
  deleteAttendanceEvent,
  deleteClassroomCascade,
  deleteSubjectById,
  normalizeEmail,
  recordAttendanceEvent,
  toggleAttendanceEventJustified,
  updateClassroomTitulaire,
  updateSubject,
  upsertGrade,
} from '../lib/schoolService.ts';
import {
  getDateIsoLocal,
  isPeriodLockedForClass,
  summarizeAttendanceByStudent,
} from '../lib/timetableUtils.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { formatReadableFirestoreError } from '../lib/firebase.ts';

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmedStart = raw.replace(/^[\uFEFF\s]+/, '');
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

interface ClassRosterViewProps {
  ownerUid: string;
  actorEmail: string;
  actorName: string;
  actorRole?: UserRole;
  canManageSchool?: boolean;
  canManageClasses?: boolean;
  canEditGrades?: boolean;
  school: SchoolProfile;
  classe: string;
  classroom?: Classroom;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  memberships?: Membership[];
  attendanceEvents?: AttendanceEvent[];
  periodLocks?: PeriodLock[];
  onBack: () => void;
  onOpenBulletin: (studentId: string, trimester: 1 | 2 | 3) => void;
}

interface DraftScore {
  int1: string;
  int2: string;
  devoir: string;
  compo: string;
  appreciation: string;
}

export function ClassRosterView({
  ownerUid,
  actorEmail,
  actorName,
  actorRole = 'censeur',
  canManageSchool = true,
  canManageClasses,
  canEditGrades = true,
  school,
  classe,
  classroom,
  classrooms,
  students,
  subjects,
  grades,
  memberships = [],
  attendanceEvents = [],
  periodLocks = [],
  onBack,
  onOpenBulletin,
}: ClassRosterViewProps) {
  const allowTitulaireEdit = canManageClasses ?? canManageSchool;
  const teacherMemberships = useMemo(
    () => memberships.filter((m) => m.role === 'teacher').sort((a, b) => a.memberName.localeCompare(b.memberName)),
    [memberships]
  );
  const cycle = getCycleForClass(classe, classrooms);
  const availablePeriods = useMemo(() => getPeriodsForCycle(cycle), [cycle]);
  const theme = getClassroomTheme(classe, classroom);
  const cycleSubjects = useMemo(
    () =>
      getEffectiveSubjectsForClass(
        classe,
        subjects,
        classroom,
        grades.filter((g) => g.classe === classe)
      ),
    [classe, subjects, classroom, grades]
  );

  const [trimester, setTrimester] = useState<1 | 2 | 3>(1);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    () => cycleSubjects[0]?.id ?? ''
  );
  const [sortMode, setSortMode] = useState<'alpha' | 'rank'>('alpha');
  const [searchTerm, setSearchTerm] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, DraftScore>>({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [notifyingStudentId, setNotifyingStudentId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [attendanceModalStudent, setAttendanceModalStudent] = useState<Student | null>(null);
  const [attType, setAttType] = useState<'absence' | 'retard'>('absence');
  const [attHours, setAttHours] = useState<number>(2);
  const [attDateIso, setAttDateIso] = useState<string>(() => getDateIsoLocal());
  const [attJustified, setAttJustified] = useState<boolean>(false);
  const [attNote, setAttNote] = useState<string>('');
  const [savingAttendance, setSavingAttendance] = useState<boolean>(false);
  const [updatingAttEventId, setUpdatingAttEventId] = useState<string | null>(null);

  const [showSubjectsModal, setShowSubjectsModal] = useState(false);
  const [newSubName, setNewSubName] = useState('');
  const [newSubCoef, setNewSubCoef] = useState(2);
  const [newSubTeacher, setNewSubTeacher] = useState('');
  const [newSubTeacherMode, setNewSubTeacherMode] = useState<'none' | 'existing' | 'new' | 'manual'>('none');
  const [newSubTeacherEmail, setNewSubTeacherEmail] = useState('');
  const [newSubTeacherIdentifier, setNewSubTeacherIdentifier] = useState('');
  const [newSubFacultatif, setNewSubFacultatif] = useState(false);
  const [savingNewSubject, setSavingNewSubject] = useState(false);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editSubName, setEditSubName] = useState('');
  const [editSubCoef, setEditSubCoef] = useState(1);
  const [editSubTeacher, setEditSubTeacher] = useState('');
  const [editSubFacultatif, setEditSubFacultatif] = useState(false);
  const [savingSubjectEdit, setSavingSubjectEdit] = useState(false);

  const [showTitulaireModal, setShowTitulaireModal] = useState(false);
  const [titulaireMode, setTitulaireMode] = useState<'none' | 'teacher' | 'manual'>('none');
  const [titulaireName, setTitulaireName] = useState('');
  const [titulaireEmail, setTitulaireEmail] = useState('');
  const [savingTitulaire, setSavingTitulaire] = useState(false);

  const [showDeleteClassModal, setShowDeleteClassModal] = useState(false);
  const [deleteClassMode, setDeleteClassMode] = useState<'transfer' | 'delete-students'>('transfer');
  const [transferTargetClass, setTransferTargetClass] = useState('');
  const [deletingClass, setDeletingClass] = useState(false);
  const [deleteClassError, setDeleteClassError] = useState<string | null>(null);

  const periodLocked = useMemo(
    () => isPeriodLockedForClass(periodLocks, classe, trimester, classrooms),
    [periodLocks, classe, trimester, classrooms]
  );

  const teacherMembership = useMemo(
    () =>
      memberships.find(
        (m) =>
          m.role === 'teacher' &&
          normalizeEmail(m.memberEmail) === normalizeEmail(actorEmail)
      ) ?? null,
    [memberships, actorEmail]
  );

  const isTeacherRole = actorRole === 'teacher';
  const canTeacherEditClass =
    !isTeacherRole ||
    Boolean(teacherMembership && (teacherMembership.assignedClasses ?? []).includes(classe));

  const [examBlancMode, setExamBlancMode] = useState<'none' | 'devoir' | 'compo'>('none');

  const attendanceByStudent = useMemo(
    () => summarizeAttendanceByStudent(attendanceEvents, trimester),
    [attendanceEvents, trimester]
  );

  const modalStudentEvents = useMemo(() => {
    if (!attendanceModalStudent) return [];
    return attendanceEvents
      .filter((e) => e.studentId === attendanceModalStudent.id && e.trimester === trimester)
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso) || b.id.localeCompare(a.id));
  }, [attendanceEvents, attendanceModalStudent, trimester]);

  const activeSubject = useMemo(
    () => cycleSubjects.find((s) => s.id === selectedSubjectId) ?? cycleSubjects[0] ?? null,
    [cycleSubjects, selectedSubjectId]
  );

  const canTeacherEditSubject =
    !isTeacherRole ||
    Boolean(
      activeSubject &&
        teacherMembership &&
        doesTeacherMatchSubject(teacherMembership, activeSubject.name)
    );

  const effectiveCanEditGrades =
    canEditGrades &&
    (!periodLocked || actorRole === 'censeur' || actorRole === 'admin') &&
    canTeacherEditClass &&
    canTeacherEditSubject;

  const isExamLevel = useMemo(
    () => isExamClass(classe, classroom),
    [classe, classroom]
  );
  const examBlancExcluded = Boolean(
    activeSubject && isSubjectExcludedFromExamBlanc(activeSubject.name, activeSubject.facultatif)
  );
  const effectiveExamBlancMode: 'none' | 'devoir' | 'compo' =
    isExamLevel && !examBlancExcluded ? examBlancMode : 'none';

  // Sync selected subject when switching classes/cycles, preferring the teacher's assigned subject first
  useEffect(() => {
    if (cycleSubjects.length === 0) return;
    if (isTeacherRole && teacherMembership) {
      const currentAssigned =
        selectedSubjectId &&
        cycleSubjects.some(
          (s) => s.id === selectedSubjectId && doesTeacherMatchSubject(teacherMembership, s.name)
        );
      if (!currentAssigned) {
        const firstAssigned = cycleSubjects.find((s) =>
          doesTeacherMatchSubject(teacherMembership, s.name)
        );
        if (firstAssigned) {
          setSelectedSubjectId(firstAssigned.id);
          return;
        }
      }
    }
    if (!cycleSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(cycleSubjects[0].id);
    }
  }, [cycleSubjects, selectedSubjectId, isTeacherRole, teacherMembership]);

  // Clamp Lycée classes to Semestre 1 or 2
  useEffect(() => {
    if (cycle === 'Lycée' && trimester === 3) {
      setTrimester(2);
    }
  }, [cycle, trimester]);

  // Prevent stale unsaved draft notes from bleeding across trimesters, subjects, or classes
  useEffect(() => {
    setDrafts({});
    setErrorMsg(null);
  }, [classe, trimester, activeSubject?.id]);

  const deferredSearchTerm = useDeferredValue(searchTerm);
  const classStudents = useMemo(() => {
    const q = deferredSearchTerm.trim().toLowerCase();
    return students
      .filter((s) => s.classe === classe && s.status === 'actif')
      .filter((s) => {
        if (!q) return true;
        return (
          s.nom.toLowerCase().includes(q) ||
          s.prenoms.toLowerCase().includes(q) ||
          s.matricule.toLowerCase().includes(q)
        );
      });
  }, [students, classe, deferredSearchTerm]);

  const gradeByStudent = useMemo(() => {
    const map: Record<string, GradeRecord> = {};
    if (!activeSubject) return map;
    for (const g of grades) {
      if (g.subjectId === activeSubject.id && g.trimester === trimester) {
        map[g.studentId] = g;
      }
    }
    return map;
  }, [grades, activeSubject, trimester]);

  useEffect(() => {
    if (!isExamLevel || examBlancExcluded) {
      setExamBlancMode('none');
      return;
    }
    const savedModes = Object.values(gradeByStudent)
      .map((g) => g.examBlancMode)
      .filter((m): m is 'devoir' | 'compo' => m === 'devoir' || m === 'compo');
    if (savedModes.length > 0) {
      setExamBlancMode(savedModes[0]);
    } else {
      setExamBlancMode('none');
    }
  }, [classe, trimester, activeSubject?.id, isExamLevel, examBlancExcluded]);

  const sortedStudents = useMemo(() => {
    const list = [...classStudents];
    if (sortMode === 'alpha') {
      list.sort((a, b) => a.nom.localeCompare(b.nom) || a.prenoms.localeCompare(b.prenoms));
    } else {
      list.sort((a, b) => {
        const avgA = gradeByStudent[a.id] ? computeMoyMatiere(gradeByStudent[a.id]) ?? -1 : -1;
        const avgB = gradeByStudent[b.id] ? computeMoyMatiere(gradeByStudent[b.id]) ?? -1 : -1;
        return avgB - avgA;
      });
    }
    return list;
  }, [classStudents, sortMode, gradeByStudent]);

  const getFieldVal = (studentId: string, field: keyof DraftScore): string => {
    const draft = drafts[studentId];
    if (draft) return draft[field];
    const g = gradeByStudent[studentId];
    if (!g) return '';
    if (field === 'appreciation') return g.appreciation ?? '';
    const num = g[field];
    return num !== null && num !== undefined ? String(num) : '';
  };

  const handleDraftChange = (studentId: string, field: keyof DraftScore, value: string) => {
    const existing = drafts[studentId] ?? {
      int1: getFieldVal(studentId, 'int1'),
      int2: getFieldVal(studentId, 'int2'),
      devoir: getFieldVal(studentId, 'devoir'),
      compo: getFieldVal(studentId, 'compo'),
      appreciation: getFieldVal(studentId, 'appreciation'),
    };
    setDrafts((prev) => ({
      ...prev,
      [studentId]: { ...existing, [field]: value },
    }));
  };

  const parseScoreInput = (raw: string): number | null => {
    const clean = raw.trim().replace(',', '.');
    if (clean === '') return null;
    const n = Number(clean);
    if (Number.isNaN(n)) return null;
    return Math.min(20, Math.max(0, n));
  };

  const handleSaveRow = async (student: Student): Promise<boolean> => {
    if (!activeSubject || !effectiveCanEditGrades) return false;
    setSavingStudentId(student.id);
    setErrorMsg(null);
    try {
      const int1 = parseScoreInput(getFieldVal(student.id, 'int1'));
      const int2 = parseScoreInput(getFieldVal(student.id, 'int2'));
      const devoir = parseScoreInput(getFieldVal(student.id, 'devoir'));
      const compo = parseScoreInput(getFieldVal(student.id, 'compo'));
      const moy = computeMoyMatiere({ int1, int2, devoir, compo });
      const customApp = getFieldVal(student.id, 'appreciation').trim();
      const appreciation = customApp || getAutoAppreciation(moy);
      const resolvedTeacherEmails =
        student.teacherEmails && student.teacherEmails.length > 0
          ? student.teacherEmails
          : classroom?.teacherEmails ?? [];

      await upsertGrade(
        ownerUid,
        school.id,
        gradeByStudent[student.id],
        {
          studentId: student.id,
          classe,
          subjectId: activeSubject.id,
          subjectName: activeSubject.name,
          coef: activeSubject.coef,
          trimester,
          int1,
          int2,
          devoir,
          compo,
          examBlancMode: effectiveExamBlancMode,
          appreciation,
          parentEmail: student.parentEmail,
          teacherEmails: resolvedTeacherEmails,
        },
        {
          email: actorEmail,
          name: actorName,
          role: actorRole,
          studentName: `${student.nom} ${student.prenoms}`,
          moyMat: moy,
        }
      );

      setDrafts((prev) => {
        const next = { ...prev };
        delete next[student.id];
        return next;
      });
      setStatusMsg(
        student.parentEmail && canNotifyParents(actorRole)
          ? `Notes enregistrées pour ${student.nom} ${student.prenoms} et notification envoyée au parent.`
          : `Notes enregistrées pour ${student.nom} ${student.prenoms}.`
      );
      return true;
    } catch (err: unknown) {
      setErrorMsg(formatReadableFirestoreError(err, 'Erreur lors de la sauvegarde des notes.'));
      return false;
    } finally {
      setSavingStudentId(null);
    }
  };

  const openAttendanceModal = (student: Student) => {
    setAttendanceModalStudent(student);
    setAttType('absence');
    setAttHours(2);
    setAttDateIso(getDateIsoLocal());
    setAttJustified(false);
    setAttNote('');
    setErrorMsg(null);
  };

  const handleSubmitAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attendanceModalStudent) return;
    const targetStudent = attendanceModalStudent;
    setSavingAttendance(true);
    setNotifyingStudentId(targetStudent.id);
    setErrorMsg(null);
    try {
      await recordAttendanceEvent(ownerUid, school.id, {
        student: targetStudent,
        trimester,
        type: attType,
        hours: attType === 'retard' ? 0 : attHours,
        subjectName: activeSubject?.name ?? 'Cours',
        teacherEmail: actorEmail,
        teacherName: actorName,
        dateIso: attDateIso || getDateIsoLocal(),
        justified: attJustified,
        note: attNote,
      });

      const isRetard = attType === 'retard';
      const subjectLabel = activeSubject?.name ?? 'classe';

      let audience: string[] = [];
      let feedbackNote = isRetard
        ? `Retard enregistré pour ${targetStudent.nom} ${targetStudent.prenoms}.`
        : `Absence (${attHours}h) enregistrée pour ${targetStudent.nom} ${targetStudent.prenoms}.`;

      if (actorRole === 'teacher') {
        audience = Array.from(
          new Set(
            [
              ...(school.censeurEmails ?? []).map((em) => normalizeEmail(em)),
              ...(school.ownerEmail ? [normalizeEmail(school.ownerEmail)] : []),
            ].filter(Boolean)
          )
        );
        if (audience.length > 0) {
          await createNotification(ownerUid, school.id, {
            type: 'absence',
            title: `${isRetard ? 'Retard signalé' : `Absence signalée (${attHours}h)`} · ${targetStudent.nom} ${targetStudent.prenoms} (${classe})`,
            message: `${targetStudent.nom} ${targetStudent.prenoms} a été signalé(e) ${isRetard ? 'en retard' : `absent(e) (${attHours}h)`} au cours de ${subjectLabel} le ${attDateIso || getDateIsoLocal()}.${attNote.trim() ? ` Motif : ${attNote.trim()}` : ''}`,
            targetClasse: classe,
            studentId: targetStudent.id,
            audienceEmails: audience,
            createdByEmail: actorEmail,
            createdByName: actorName,
            createdByRole: actorRole,
          });
          feedbackNote = `${isRetard ? 'Retard' : `Absence (${attHours}h)`} de ${targetStudent.nom} ${targetStudent.prenoms} enregistré(e) et signalé(e) au Censeur / Directeur.`;
        }
      } else if (canNotifyParents(actorRole)) {
        audience = Array.from(
          new Set(
            [
              targetStudent.parentEmail ?? '',
              ...(classroom?.teacherEmails ?? []),
              actorEmail,
            ]
              .map((em) => normalizeEmail(em))
              .filter(Boolean)
          )
        );
        if (audience.length > 0) {
          await createNotification(ownerUid, school.id, {
            type: 'absence',
            title: `${isRetard ? 'Retard signalé' : `Absence signalée (${attHours}h)`} · ${targetStudent.nom} ${targetStudent.prenoms} (${classe})`,
            message: `${targetStudent.nom} ${targetStudent.prenoms} a été noté(e) ${isRetard ? 'en retard' : `absent(e) (${attHours}h)`} en ${subjectLabel} le ${attDateIso || getDateIsoLocal()}.${attNote.trim() ? ` ${attNote.trim()}` : ''}`,
            targetClasse: classe,
            studentId: targetStudent.id,
            audienceEmails: audience,
            createdByEmail: actorEmail,
            createdByName: actorName,
            createdByRole: actorRole,
          });
        }
      }

      setStatusMsg(feedbackNote);
      setAttNote('');
      setAttendanceModalStudent(null);
    } catch (err: unknown) {
      setErrorMsg(formatReadableFirestoreError(err, "Erreur lors de l'enregistrement de l'assiduité."));
    } finally {
      setSavingAttendance(false);
      setNotifyingStudentId(null);
    }
  };

  const handleToggleAttJustified = async (ev: AttendanceEvent) => {
    setUpdatingAttEventId(ev.id);
    setErrorMsg(null);
    try {
      await toggleAttendanceEventJustified(ev.id, !ev.justified);
    } catch (err: unknown) {
      setErrorMsg(formatReadableFirestoreError(err, 'Impossible de modifier le justificatif.'));
    } finally {
      setUpdatingAttEventId(null);
    }
  };

  const handleDeleteAttEvent = async (ev: AttendanceEvent) => {
    setUpdatingAttEventId(ev.id);
    setErrorMsg(null);
    try {
      await deleteAttendanceEvent(ev.id);
    } catch (err: unknown) {
      setErrorMsg(formatReadableFirestoreError(err, 'Impossible de supprimer ce signalement.'));
    } finally {
      setUpdatingAttEventId(null);
    }
  };

  const handleSaveAllModified = async () => {
    const modifiedIds = Object.keys(drafts);
    if (modifiedIds.length === 0) return;
    let savedCount = 0;
    let failedCount = 0;
    for (const sid of modifiedIds) {
      const stu = students.find((s) => s.id === sid && s.classe === classe && s.status === 'actif');
      if (stu) {
        const ok = await handleSaveRow(stu);
        if (ok) savedCount++;
        else failedCount++;
      }
    }
    if (failedCount === 0 && savedCount > 0) {
      setStatusMsg(`${savedCount} ligne(s) sauvegardée(s) avec succès.`);
    } else if (savedCount > 0 && failedCount > 0) {
      setStatusMsg(`${savedCount} ligne(s) sauvegardée(s), ${failedCount} en erreur.`);
    }
  };

  const handleExportCsv = () => {
    const headers = ['No', 'Matricule', 'Nom', 'Prenoms', 'Sexe', 'Int1', 'Int2', 'Devoir', 'MoyClasse', 'Compo', 'MoyMatiere', 'Appreciation'];
    const rows = sortedStudents.map((s, idx) => {
      const g = gradeByStudent[s.id];
      const int1 = parseScoreInput(getFieldVal(s.id, 'int1'));
      const int2 = parseScoreInput(getFieldVal(s.id, 'int2'));
      const devoir = parseScoreInput(getFieldVal(s.id, 'devoir'));
      const compo = parseScoreInput(getFieldVal(s.id, 'compo'));
      const moyCl = computeMoyClasse({ int1, int2, devoir });
      const moyMat = computeMoyMatiere({ int1, int2, devoir, compo });
      return [
        csvSafeCell(idx + 1),
        csvSafeCell(s.matricule),
        csvSafeCell(s.nom),
        csvSafeCell(s.prenoms),
        csvSafeCell(s.sexe),
        csvSafeCell(int1 ?? ''),
        csvSafeCell(int2 ?? ''),
        csvSafeCell(devoir ?? ''),
        csvSafeCell(moyCl ?? ''),
        csvSafeCell(compo ?? ''),
        csvSafeCell(moyMat ?? ''),
        csvSafeCell(g?.appreciation ?? getAutoAppreciation(moyMat)),
      ].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Liste_${classe}_${activeSubject?.name ?? 'Notes'}_${getPeriodShortLabel(cycle, trimester)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setMenuOpen(false);
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubName = newSubName.trim();
    if (!cleanSubName || !canManageSchool) return;
    if (newSubTeacherMode === 'new' && (!newSubTeacher.trim() || !newSubTeacherIdentifier.trim())) {
      setErrorMsg('Indiquez le nom et le numéro de téléphone ou e-mail du nouveau professeur.');
      return;
    }

    setSavingNewSubject(true);
    setErrorMsg(null);
    try {
      const resolvedTeacherName =
        newSubTeacherMode === 'none' ? '' : newSubTeacher.trim();

      let extraMemberEmail: string | null = null;
      if (newSubTeacherMode === 'existing' && newSubTeacherEmail) {
        const existingTeacher = teacherMemberships.find(
          (t) => t.memberEmail === newSubTeacherEmail
        );
        if (existingTeacher) {
          extraMemberEmail = existingTeacher.memberEmail;
          const prevSubjects = Array.from(
            new Set([
              ...(existingTeacher.assignedSubject
                ? existingTeacher.assignedSubject
                    .split(/[,;&+|•·]+|\s+\/\s+/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                : []),
              cleanSubName,
            ])
          );
          const prevClasses = Array.from(
            new Set([...(existingTeacher.assignedClasses ?? []), classe])
          );
          await createMembership(ownerUid, school.id, {
            memberEmail: existingTeacher.memberEmail,
            memberName: existingTeacher.memberName,
            role: 'teacher',
            assignedClasses: prevClasses,
            assignedSubject: prevSubjects.join(' · '),
            assignedSubjects: prevSubjects,
          });
        }
      } else if (newSubTeacherMode === 'new') {
        const cleanId = normalizeEmail(newSubTeacherIdentifier);
        extraMemberEmail = cleanId;
        await createMembership(ownerUid, school.id, {
          memberEmail: cleanId,
          memberName: resolvedTeacherName,
          role: 'teacher',
          assignedClasses: [classe],
          assignedSubject: cleanSubName,
          assignedSubjects: [cleanSubName],
        });
      }

      const memberList = Array.from(
        new Set([...(school.memberEmails ?? []), ...(extraMemberEmail ? [extraMemberEmail] : [])])
      );

      await createSubject(ownerUid, school.id, {
        name: cleanSubName,
        cycle,
        coef: Math.min(10, Math.max(1, Number(newSubCoef) || 1)),
        facultatif: newSubFacultatif,
        teacherName: resolvedTeacherName,
        memberEmails: memberList,
      });

      setStatusMsg(
        newSubTeacherMode === 'new'
          ? `Matière « ${cleanSubName} » ajoutée et professeur ${resolvedTeacherName} créé avec accès à ${classe}.`
          : `Matière « ${cleanSubName} » ajoutée (${cycle}).`
      );
      setNewSubName('');
      setNewSubCoef(2);
      setNewSubTeacher('');
      setNewSubTeacherMode('none');
      setNewSubTeacherEmail('');
      setNewSubTeacherIdentifier('');
      setNewSubFacultatif(false);
    } catch (err: unknown) {
      setErrorMsg(formatReadableFirestoreError(err, "Erreur lors de l'ajout de la matière."));
    } finally {
      setSavingNewSubject(false);
    }
  };

  const startEditSubject = (sub: Subject) => {
    setEditingSubId(sub.id);
    setEditSubName(sub.name);
    setEditSubCoef(sub.coef);
    setEditSubTeacher(sub.teacherName ?? '');
    setEditSubFacultatif(Boolean(sub.facultatif));
    setErrorMsg(null);
  };

  const handleSaveEditSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubId || !editSubName.trim() || !canManageSchool) return;
    setSavingSubjectEdit(true);
    setErrorMsg(null);
    try {
      await updateSubject(ownerUid, school.id, editingSubId, {
        name: editSubName,
        cycle,
        coef: Math.min(10, Math.max(1, Number(editSubCoef) || 1)),
        facultatif: editSubFacultatif,
        teacherName: editSubTeacher,
      });
      setEditingSubId(null);
    } catch (err: unknown) {
      setErrorMsg(formatReadableFirestoreError(err, 'Impossible de modifier la matière.'));
    } finally {
      setSavingSubjectEdit(false);
    }
  };

  const modifiedCount = Object.keys(drafts).length;

  const openTitulaireModal = () => {
    const htName = classroom?.headTeacher ?? '';
    const htEmail = classroom?.headTeacherEmail ?? '';
    const matched = teacherMemberships.find(
      (t) =>
        (htEmail && t.memberEmail.toLowerCase() === htEmail.toLowerCase()) ||
        (htName && t.memberName.trim().toLowerCase() === htName.trim().toLowerCase())
    );
    if (matched) {
      setTitulaireMode('teacher');
      setTitulaireName(matched.memberName);
      setTitulaireEmail(matched.memberEmail);
    } else if (htName.trim()) {
      setTitulaireMode('manual');
      setTitulaireName(htName);
      setTitulaireEmail('');
    } else {
      setTitulaireMode('none');
      setTitulaireName('');
      setTitulaireEmail('');
    }
    setShowTitulaireModal(true);
    setMenuOpen(false);
  };

  const handleSaveTitulaire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowTitulaireEdit) return;
    setSavingTitulaire(true);
    setErrorMsg(null);
    try {
      const targetClassroom: Classroom = classroom ?? {
        id: `fallback_${classe}`,
        ownerId: ownerUid,
        schoolId: school.id,
        name: classe,
        level: classe,
        cycle,
        series: theme.series,
        motif: theme.motif,
        accentColor: theme.accentColor,
      };
      await updateClassroomTitulaire(
        ownerUid,
        school.id,
        targetClassroom,
        titulaireMode === 'none' ? '' : titulaireName,
        titulaireMode === 'teacher' ? titulaireEmail : ''
      );
      setStatusMsg(
        titulaireMode === 'none' || !titulaireName.trim()
          ? `Titulaire retiré pour la classe ${classe}.`
          : `${titulaireName.trim()} désigné(e) Titulaire de la classe ${classe}.`
      );
      setShowTitulaireModal(false);
    } catch (err: unknown) {
      setErrorMsg(formatReadableFirestoreError(err, 'Erreur lors de la mise à jour du titulaire.'));
    } finally {
      setSavingTitulaire(false);
    }
  };

  const allowClassDelete = Boolean(
    (canManageClasses ?? canManageSchool) && classroom && !classroom.id.startsWith('fallback_')
  );
  const activeClassStudentsCount = useMemo(
    () => students.filter((s) => s.classe === classe && s.status === 'actif').length,
    [students, classe]
  );
  const otherClassrooms = useMemo(
    () => classrooms.filter((c) => c.name !== classe && (!classroom || c.id !== classroom.id)),
    [classrooms, classe, classroom]
  );

  const openDeleteClassModal = () => {
    setDeleteClassError(null);
    setTransferTargetClass(otherClassrooms[0]?.name ?? '');
    setDeleteClassMode(otherClassrooms.length > 0 ? 'transfer' : 'delete-students');
    setMenuOpen(false);
    setShowDeleteClassModal(true);
  };

  const handleConfirmDeleteClass = async () => {
    if (!classroom || !allowClassDelete) return;
    const effectiveMode = activeClassStudentsCount === 0 ? 'delete-students' : deleteClassMode;
    setDeletingClass(true);
    setDeleteClassError(null);
    try {
      await deleteClassroomCascade(
        ownerUid,
        school.id,
        classroom,
        effectiveMode,
        transferTargetClass
      );
      setShowDeleteClassModal(false);
      onBack();
    } catch (err: unknown) {
      setDeleteClassError(
        formatReadableFirestoreError(err, 'Erreur lors de la suppression de la classe.')
      );
    } finally {
      setDeletingClass(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Personalized Classroom Banner (especially distinct for Lycée classes) */}
      <div
        className={`no-print relative overflow-hidden rounded-2xl bg-gradient-to-r ${theme.gradientClass} text-white p-5 sm:p-6 shadow-sm`}
      >
        <div
          aria-hidden="true"
          className="absolute right-4 top-2 flex items-center gap-4 text-3xl sm:text-5xl font-bold opacity-15 select-none pointer-events-none"
        >
          {theme.symbols.map((sym, i) => (
            <span key={i}>{sym}</span>
          ))}
        </div>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Classes
            </button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">{classe}</h1>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-white/90 bg-white/15 px-2.5 py-0.5 rounded-lg">
                  <Sparkles className="w-3 h-3" />
                  {theme.badgeLabel}
                </span>
              </div>
              <p className="text-xs text-white/85 mt-1">
                {theme.series ? `${theme.series} · ` : `${cycle} · `}
                {theme.slogan}
                {classroom?.room ? ` · Salle ${classroom.room}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 border border-white/20 text-xs font-semibold text-white">
                  <UserCheck className="w-3.5 h-3.5" />
                  Titulaire : {classroom?.headTeacher ? classroom.headTeacher : 'Non assigné'}
                </span>
                {allowTitulaireEdit && (
                  <button
                    type="button"
                    onClick={openTitulaireModal}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-zinc-900 hover:bg-zinc-100 text-[11px] font-bold transition-colors shadow-xs"
                  >
                    <Pencil className="w-3 h-3" />
                    {classroom?.headTeacher ? 'Changer' : 'Désigner le titulaire'}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 relative shrink-0">
            {effectiveCanEditGrades && modifiedCount > 0 && (
              <button
                type="button"
                onClick={handleSaveAllModified}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Tout enregistrer ({modifiedCount})
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer PDF
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Menu options classe"
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {menuOpen && (
              <>
                <button
                  type="button"
                  aria-label="Fermer le menu"
                  onClick={() => setMenuOpen(false)}
                  className="fixed inset-0 z-20 cursor-default"
                />
                <div className="absolute right-0 top-11 w-60 max-w-[calc(100vw-2rem)] bg-white border theme-border-soft rounded-xl shadow-lg py-1.5 z-30 text-xs text-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setSortMode(sortMode === 'alpha' ? 'rank' : 'alpha');
                    setMenuOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-zinc-50 flex items-center gap-2.5 text-zinc-700 font-medium"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 theme-text-accent" />
                  {sortMode === 'alpha' ? 'Trier par Moyenne / Rang' : 'Trier par Nom (A-Z)'}
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="w-full px-4 py-2.5 text-left hover:bg-zinc-50 flex items-center gap-2.5 text-zinc-700 font-medium"
                >
                  <Download className="w-3.5 h-3.5 theme-text-accent" />
                  Exporter liste (CSV / Excel)
                </button>
                {allowTitulaireEdit && (
                  <button
                    type="button"
                    onClick={openTitulaireModal}
                    className="w-full px-4 py-2.5 text-left hover:bg-zinc-50 flex items-center gap-2.5 text-zinc-700 font-medium"
                  >
                    <UserCheck className="w-3.5 h-3.5 theme-text-accent" />
                    Désigner le Titulaire de classe
                  </button>
                )}
                {canManageSchool && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSubjectsModal(true);
                      setMenuOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-zinc-50 flex items-center gap-2.5 text-zinc-700 font-medium"
                  >
                    <BookOpen className="w-3.5 h-3.5 theme-text-accent" />
                    Gérer les matières ({cycle})
                  </button>
                )}
                {allowClassDelete && (
                  <button
                    type="button"
                    onClick={openDeleteClassModal}
                    className="w-full px-4 py-2.5 text-left hover:bg-rose-50 flex items-center gap-2.5 text-rose-600 font-semibold border-t border-zinc-100 mt-1 pt-2.5"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                    Supprimer la classe
                  </button>
                )}
              </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="no-print bg-white/95 border theme-border-soft rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 rounded-full theme-pill-soft border">
            {availablePeriods.map((t) => {
              const active = trimester === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTrimester(t)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                    active ? 'theme-text-ink' : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="roster-trimester-pill"
                      transition={{ type: 'spring', stiffness: 480, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{getPeriodLabel(cycle, t)}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-zinc-600">Matière :</label>
            <select
              value={activeSubject?.id ?? ''}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="theme-input px-3 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-800 outline-none"
            >
              {cycleSubjects.map((sub) => {
                const lockedSub =
                  isTeacherRole && !doesTeacherMatchSubject(teacherMembership, sub.name);
                return (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} (Coef {sub.coef}{sub.facultatif ? ' · Facultatif' : ''}){lockedSub ? ' — Lecture seule' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filtrer dans la classe..."
            className="theme-input w-full pl-8 pr-3 py-1.5 rounded-xl border border-zinc-200 text-xs outline-none"
          />
        </div>
      </div>

      {isExamLevel && activeSubject && (
        <div
          className={`no-print px-4 py-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            examBlancExcluded
              ? 'bg-zinc-50 border-zinc-200 text-zinc-700'
              : 'theme-pill-soft theme-border-soft'
          }`}
        >
          <div>
            <p className="font-bold theme-text-ink">
              Classe d’examen ({classe}) · Compositions d’Examen Blanc
            </p>
            <p className="text-[11px] text-zinc-600 mt-0.5">
              {examBlancExcluded
                ? 'EPS et AM sont strictement exclues : aucune composition d’examen blanc n’est comptabilisée dans ces deux matières.'
                : 'Choisissez si l’examen blanc de cette matière est comptabilisé comme note de Devoir ou de Composition.'}
            </p>
          </div>
          {!examBlancExcluded ? (
            <div className="inline-flex flex-wrap items-center gap-1.5 shrink-0">
              {(
                [
                  { id: 'none', label: 'Standard' },
                  { id: 'devoir', label: 'Ex. blanc → Devoir' },
                  { id: 'compo', label: 'Ex. blanc → Compo' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!effectiveCanEditGrades}
                  onClick={() => setExamBlancMode(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors disabled:opacity-60 ${
                    examBlancMode === opt.id
                      ? 'theme-btn-primary border-transparent shadow-xs'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-200/70 text-[11px] font-bold text-zinc-700 shrink-0">
              <Lock className="w-3 h-3" />
              Exclue (EPS / AM)
            </span>
          )}
        </div>
      )}

      {isTeacherRole && canEditGrades && (!canTeacherEditClass || !canTeacherEditSubject) && (
        <div className="no-print px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            {!canTeacherEditClass
              ? `Classe non assignée (${classe}) : vous pouvez consulter la liste en lecture seule, mais la saisie de notes est verrouillée aux classes attribuées par la direction.`
              : `Matière non assignée (${activeSubject?.name ?? ''}) : votre compte enseignant (${teacherMembership?.assignedSubject || 'aucune matière attribuée'}) ne peut saisir et modifier les notes que dans ses matières assignées.`}
          </span>
        </div>
      )}

      {periodLocked && (
        <div className="no-print px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            {actorRole === 'censeur' || actorRole === 'admin'
              ? `Période clôturée (${getPeriodLabel(cycle, trimester)}) : les enseignants ne peuvent plus modifier les notes. Seule la direction peut encore ajuster ou rouvrir depuis Proclamation & Conseil.`
              : `Période clôturée par la direction (${getPeriodLabel(cycle, trimester)}) : la modification des notes est verrouillée.`}
          </span>
        </div>
      )}

      {activeSubject?.facultatif && (
        <div className="no-print px-4 py-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
          <BookOpen className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>Matière facultative ({activeSubject.name} · Coef {activeSubject.coef}) :</strong>{' '}
            saisie souple pour les devoirs et compositions — laissez les cases vides pour les élèves non inscrits à cette option (aucun blocage). Seuls les points au-dessus de 10/20 comptent en bonus sans alourdir le total des coefficients.
          </span>
        </div>
      )}

      {statusMsg && (
        <div className="no-print px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {statusMsg}
          </span>
          <button type="button" onClick={() => setStatusMsg(null)} className="text-emerald-700 hover:underline">
            Fermer
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="no-print px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-700 hover:underline">
            Fermer
          </button>
        </div>
      )}

      {/* Printable Roster & Grade Sheet */}
      <div className="print-only-container bg-white/95 border theme-border-soft rounded-2xl overflow-hidden shadow-xs">
        <div className="p-5 border-b theme-border-soft flex flex-wrap items-center justify-between gap-4 theme-pill-soft">
          <div>
            <p className="text-xs font-semibold theme-text-accent">{school.schoolName} · {school.academicYear}</p>
            <h2 className="text-base font-bold text-zinc-900">
              Liste & Relevé de notes — Classe de {classe} · {getPeriodLabel(cycle, trimester)}
              {(!effectiveCanEditGrades || periodLocked) && (
                <span className="ml-2 text-xs font-semibold theme-pill-soft border px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  {periodLocked ? 'Période clôturée' : 'Lecture seule notes'}
                </span>
              )}
            </h2>
          </div>
          <div className="text-xs text-zinc-600 font-mono-nums">
            {classroom?.headTeacher ? (
              <>
                Titulaire : <strong>{classroom.headTeacher}</strong> ·{' '}
              </>
            ) : null}
            Matière : <strong>{activeSubject?.name ?? '—'}</strong> (Coef {activeSubject?.coef ?? 1}
            {activeSubject?.facultatif ? ' · Facultatif' : ''}) · Effectif : <strong>{sortedStudents.length}</strong>
          </div>
        </div>

        {sortedStudents.length === 0 ? (
          <div className="p-12 text-center text-sm text-zinc-500">
            Aucun élève inscrit en <strong>{classe}</strong> pour le moment. Rendez-vous dans le module <strong>Inscription</strong> pour inscrire vos élèves.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-600 uppercase tracking-wider">
                  <th className="py-3 px-3 text-center w-10">N°</th>
                  <th className="py-3 px-3">Nom</th>
                  <th className="py-3 px-3">Prénoms</th>
                  <th className="py-3 px-2 text-center">Sexe</th>
                  <th className="py-3 px-2 text-center">Int. 1</th>
                  <th className="py-3 px-2 text-center">Int. 2</th>
                  <th className="py-3 px-2 text-center">
                    {effectiveExamBlancMode === 'devoir' ? 'Devoir · Ex. blanc' : 'Devoir'}
                  </th>
                  <th className="py-3 px-2 text-center theme-pill-soft">Moy. Cl.</th>
                  <th className="py-3 px-2 text-center">
                    {effectiveExamBlancMode === 'compo' ? 'Compo · Ex. blanc' : 'Compo'}
                  </th>
                  <th className="py-3 px-2 text-center theme-pill-soft">Moy. /20</th>
                  <th className="py-3 px-3">Appréciation</th>
                  <th className="no-print py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs">
                {sortedStudents.map((student, index) => {
                  const int1 = parseScoreInput(getFieldVal(student.id, 'int1'));
                  const int2 = parseScoreInput(getFieldVal(student.id, 'int2'));
                  const devoir = parseScoreInput(getFieldVal(student.id, 'devoir'));
                  const compo = parseScoreInput(getFieldVal(student.id, 'compo'));
                  const moyCl = computeMoyClasse({ int1, int2, devoir });
                  const moyMat = computeMoyMatiere({ int1, int2, devoir, compo });
                  const isDirty = Boolean(drafts[student.id]);
                  const attSummary = attendanceByStudent[student.id];

                  return (
                    <tr key={student.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-2 px-3 text-center font-mono-nums text-zinc-400">{index + 1}</td>
                      <td className="py-2 px-3 font-bold text-zinc-900">{student.nom}</td>
                      <td className="py-2 px-3 text-zinc-700">
                        <span>{student.prenoms}</span>
                        {attSummary && (attSummary.absenceHours > 0 || attSummary.retardCount > 0) && (
                          <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-100 text-[10px] font-mono-nums text-zinc-600">
                            {attSummary.absenceHours > 0 ? `${attSummary.absenceHours}h abs` : ''}
                            {attSummary.absenceHours > 0 && attSummary.retardCount > 0 ? ' · ' : ''}
                            {attSummary.retardCount > 0 ? `${attSummary.retardCount} ret.` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-center font-mono-nums text-zinc-600">{student.sexe}</td>

                      {(['int1', 'int2', 'devoir'] as const).map((field) => (
                        <td key={field} className="py-1.5 px-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            max={20}
                            step={0.25}
                            disabled={!effectiveCanEditGrades}
                            value={getFieldVal(student.id, field)}
                            onChange={(e) => handleDraftChange(student.id, field, e.target.value)}
                            placeholder="—"
                            className="theme-input w-14 text-center py-1 px-1 rounded-lg border border-zinc-200 focus:bg-white bg-zinc-50/50 font-mono-nums outline-none disabled:opacity-75 disabled:cursor-not-allowed"
                          />
                        </td>
                      ))}

                      <td className="py-2 px-2 text-center font-mono-nums font-semibold theme-text-ink bg-zinc-50/70">
                        {moyCl !== null ? moyCl.toFixed(2) : '—'}
                      </td>

                      <td className="py-1.5 px-1.5 text-center">
                        <input
                          type="number"
                          min={0}
                          max={20}
                          step={0.25}
                          disabled={!effectiveCanEditGrades}
                          value={getFieldVal(student.id, 'compo')}
                          onChange={(e) => handleDraftChange(student.id, 'compo', e.target.value)}
                          placeholder="—"
                          className="theme-input w-14 text-center py-1 px-1 rounded-lg border border-zinc-200 focus:bg-white bg-zinc-50/50 font-mono-nums outline-none disabled:opacity-75 disabled:cursor-not-allowed"
                        />
                      </td>

                      <td
                        className={`py-2 px-2 text-center font-mono-nums font-bold bg-zinc-50/90 ${
                          moyMat === null
                            ? 'text-zinc-400'
                            : moyMat >= 10
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                        }`}
                      >
                        {moyMat !== null ? moyMat.toFixed(2) : '—'}
                      </td>

                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          disabled={!effectiveCanEditGrades}
                          value={getFieldVal(student.id, 'appreciation')}
                          onChange={(e) => handleDraftChange(student.id, 'appreciation', e.target.value)}
                          placeholder={getAutoAppreciation(moyMat)}
                          className="theme-input w-32 py-1 px-2 rounded-lg border border-transparent hover:border-zinc-200 bg-transparent focus:bg-white outline-none text-zinc-700 disabled:cursor-not-allowed"
                        />
                      </td>

                      <td className="no-print py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {effectiveCanEditGrades && (
                            <button
                              type="button"
                              onClick={() => handleSaveRow(student)}
                              disabled={savingStudentId === student.id}
                              title="Enregistrer les notes"
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                                isDirty
                                  ? 'theme-btn-primary'
                                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                              }`}
                            >
                              {savingStudentId === student.id ? '...' : 'Sauver'}
                            </button>
                          )}

                          {(canNotifyParents(actorRole) || actorRole === 'teacher') && (
                            <button
                              type="button"
                              onClick={() => openAttendanceModal(student)}
                              disabled={notifyingStudentId === student.id}
                              title="Signaler une absence ou un retard"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 text-[11px] font-semibold transition-colors"
                            >
                              <Clock className="w-3 h-3" />
                              Assiduité
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onOpenBulletin(student.id, trimester)}
                            title="Voir le bulletin"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg theme-pill-soft border text-[11px] font-semibold transition-colors"
                          >
                            <FileText className="w-3 h-3" />
                            Bulletin
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Subject Manager */}
      {showSubjectsModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-zinc-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 border border-zinc-200 shadow-xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  Matières de {classe} ({cycle})
                </h3>
                <p className="text-[11px] theme-text-accent mt-0.5">
                  Choisissez ce qui est <strong>Obligatoire pour toute la classe</strong> (ex : EPS, Français) ou <strong>Facultative selon l’élève</strong> (ex : Espagnol, Musique · coef 1 par défaut).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSubjectsModal(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(['Espagnol', 'Musique'] as const).some(
              (preset) => !cycleSubjects.some((s) => s.name.trim().toLowerCase() === preset.toLowerCase())
            ) && (
              <div className="flex flex-wrap items-center gap-1.5 bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 text-[11px]">
                <span className="font-semibold text-amber-900 mr-1">Options rapides :</span>
                {(['Espagnol', 'Musique'] as const).map((preset) => {
                  const exists = cycleSubjects.some(
                    (s) => s.name.trim().toLowerCase() === preset.toLowerCase()
                  );
                  if (exists) return null;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setNewSubName(preset);
                        setNewSubCoef(1);
                        setNewSubFacultatif(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      {preset} (Fac. coef 1)
                    </button>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleAddSubject} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                required
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                placeholder="Nom (ex: Espagnol, Musique)"
                className="theme-input sm:col-span-5 px-3 py-2 rounded-xl border border-zinc-200 text-xs outline-none"
              />
              <input
                type="number"
                min={1}
                max={10}
                value={newSubCoef}
                onChange={(e) => setNewSubCoef(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                placeholder="Coef"
                title="Coefficient de la matière (1 par défaut pour une matière facultative, modifiable)"
                className="theme-input sm:col-span-2 px-3 py-2 rounded-xl border border-zinc-200 text-xs font-mono-nums outline-none"
              />
              <select
                value={
                  newSubTeacherMode === 'none'
                    ? '__none__'
                    : newSubTeacherMode === 'manual'
                    ? '__manual__'
                    : newSubTeacherMode === 'new'
                    ? '__new__'
                    : newSubTeacherEmail || '__none__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__none__') {
                    setNewSubTeacherMode('none');
                    setNewSubTeacher('');
                    setNewSubTeacherEmail('');
                  } else if (val === '__manual__') {
                    setNewSubTeacherMode('manual');
                    setNewSubTeacherEmail('');
                  } else if (val === '__new__') {
                    setNewSubTeacherMode('new');
                    setNewSubTeacher('');
                    setNewSubTeacherEmail('');
                    setNewSubTeacherIdentifier('');
                  } else {
                    const found = teacherMemberships.find((t) => t.memberEmail === val);
                    if (found) {
                      setNewSubTeacherMode('existing');
                      setNewSubTeacher(found.memberName);
                      setNewSubTeacherEmail(found.memberEmail);
                    }
                  }
                }}
                className="theme-input sm:col-span-5 px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs outline-none"
              >
                <option value="__none__">— Professeur (optionnel) —</option>
                {teacherMemberships.map((t) => (
                  <option key={t.id} value={t.memberEmail}>
                    {t.memberName} {t.assignedSubject ? `(${t.assignedSubject})` : ''}
                  </option>
                ))}
                <option value="__new__">+ Ajouter un nouveau professeur...</option>
                <option value="__manual__">Saisie libre (nom uniquement)...</option>
              </select>

              {newSubTeacherMode === 'manual' && (
                <input
                  type="text"
                  value={newSubTeacher}
                  onChange={(e) => setNewSubTeacher(e.target.value)}
                  placeholder="Nom du professeur (ex: M. Lawson)"
                  className="theme-input sm:col-span-12 px-3 py-2 rounded-xl border border-zinc-200 text-xs outline-none"
                />
              )}

              {newSubTeacherMode === 'new' && (
                <div className="sm:col-span-12 grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-zinc-50 border border-zinc-200">
                  <input
                    type="text"
                    required
                    value={newSubTeacher}
                    onChange={(e) => setNewSubTeacher(e.target.value)}
                    placeholder="Nom du nouveau professeur *"
                    className="theme-input px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={newSubTeacherIdentifier}
                    onChange={(e) => setNewSubTeacherIdentifier(e.target.value)}
                    placeholder="N° tél. ou E-mail du professeur *"
                    className="theme-input px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs outline-none"
                  />
                  <p className="sm:col-span-2 text-[10px] text-zinc-500">
                    Ce professeur recevra automatiquement l&apos;accès pour saisir les notes de cette matière en {classe}.
                  </p>
                </div>
              )}

              <div className="sm:col-span-12 space-y-1.5 pt-1">
                <span className="block text-[11px] font-bold text-zinc-700">
                  Statut de la matière dans l’école :
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewSubFacultatif(false)}
                    className={`text-left px-3 py-2 rounded-xl border text-xs transition-all ${
                      !newSubFacultatif
                        ? 'theme-pill-soft border-[var(--theme-accent)] font-bold shadow-xs'
                        : 'bg-white border-zinc-200 text-zinc-600 hover:border-zinc-300'
                    }`}
                  >
                    <span className="block font-bold">Obligatoire (toute la classe)</span>
                    <span className="block text-[10px] opacity-80 font-normal">
                      Ex : Français, Maths, EPS · pour tous les élèves
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewSubFacultatif(true);
                      setNewSubCoef(1);
                    }}
                    className={`text-left px-3 py-2 rounded-xl border text-xs transition-all ${
                      newSubFacultatif
                        ? 'bg-amber-50 border-amber-400 text-amber-950 font-bold shadow-xs'
                        : 'bg-white border-zinc-200 text-zinc-600 hover:border-zinc-300'
                    }`}
                  >
                    <span className="block font-bold">Facultative (selon l’élève)</span>
                    <span className="block text-[10px] opacity-80 font-normal">
                      Ex : Espagnol, Musique · coef 1, saisie libre
                    </span>
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingNewSubject}
                className="theme-btn-primary sm:col-span-12 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                {savingNewSubject ? 'Enregistrement...' : 'Ajouter la matière'}
              </button>
            </form>

            <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 border border-zinc-100 rounded-xl">
              {cycleSubjects.map((sub) =>
                editingSubId === sub.id ? (
                  <form key={sub.id} onSubmit={handleSaveEditSubject} className="p-3 bg-zinc-50/80 space-y-2 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        required
                        value={editSubName}
                        onChange={(e) => setEditSubName(e.target.value)}
                        placeholder="Nom"
                        className="theme-input sm:col-span-6 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs outline-none"
                      />
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={editSubCoef}
                        onChange={(e) => setEditSubCoef(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                        className="theme-input sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-mono-nums outline-none"
                      />
                      <input
                        type="text"
                        value={editSubTeacher}
                        onChange={(e) => setEditSubTeacher(e.target.value)}
                        placeholder="Professeur"
                        className="theme-input sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setEditSubFacultatif(false)}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                            !editSubFacultatif
                              ? 'theme-btn-primary'
                              : 'text-zinc-600 hover:text-zinc-900'
                          }`}
                        >
                          Obligatoire
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditSubFacultatif(true);
                            if (editSubCoef > 1) setEditSubCoef(1);
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                            editSubFacultatif
                              ? 'bg-amber-100 text-amber-900 font-bold'
                              : 'text-zinc-600 hover:text-zinc-900'
                          }`}
                        >
                          Facultative (bonus &gt; 10)
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingSubId(null)}
                          className="px-2.5 py-1 rounded-lg border border-zinc-200 bg-white text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100"
                        >
                          Annuler
                        </button>
                        <button
                          type="submit"
                          disabled={savingSubjectEdit}
                          className="theme-btn-primary px-3 py-1 rounded-lg text-[11px] font-semibold disabled:opacity-60"
                        >
                          {savingSubjectEdit ? '...' : 'Enregistrer'}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div key={sub.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-zinc-900">{sub.name}</span>
                      <span className="text-zinc-500"> · Coef {sub.coef}</span>
                      {sub.facultatif && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                          Facultatif (bonus &gt; 10)
                        </span>
                      )}
                      {sub.teacherName && <span className="text-zinc-400"> · {sub.teacherName}</span>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditSubject(sub)}
                        title="Modifier la matière ou son coefficient"
                        className="p-1 text-zinc-400 hover:text-zinc-800"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg(null);
                          try {
                            await deleteSubjectById(sub.id);
                          } catch (err) {
                            setErrorMsg(
                              formatReadableFirestoreError(err, 'Impossible de supprimer la matière.')
                            );
                          }
                        }}
                        title="Supprimer la matière"
                        className="p-1 text-zinc-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Designate Titulaire */}
      {showTitulaireModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-zinc-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 border theme-border-soft shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  Titulaire de la classe {classe}
                </h3>
                <p className="text-xs text-zinc-500">
                  Le Professeur Principal / Titulaire apparaît sur les listes et bulletins officiels.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTitulaireModal(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTitulaire} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Choisir un enseignant
                </label>
                <select
                  value={
                    titulaireMode === 'none'
                      ? '__none__'
                      : titulaireMode === 'manual'
                      ? '__manual__'
                      : titulaireEmail || '__manual__'
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__none__') {
                      setTitulaireMode('none');
                      setTitulaireName('');
                      setTitulaireEmail('');
                    } else if (val === '__manual__') {
                      setTitulaireMode('manual');
                      setTitulaireEmail('');
                    } else {
                      const found = teacherMemberships.find((t) => t.memberEmail === val);
                      if (found) {
                        setTitulaireMode('teacher');
                        setTitulaireName(found.memberName);
                        setTitulaireEmail(found.memberEmail);
                      }
                    }
                  }}
                  className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs outline-none bg-white"
                >
                  <option value="__none__">— Aucun titulaire assigné —</option>
                  {teacherMemberships.map((t) => (
                    <option key={t.id} value={t.memberEmail}>
                      {t.memberName} {t.assignedSubject ? `(${t.assignedSubject})` : ''}
                    </option>
                  ))}
                  <option value="__manual__">Autre / Saisie libre...</option>
                </select>
              </div>

              {titulaireMode === 'manual' && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Nom du Titulaire *
                  </label>
                  <input
                    type="text"
                    required
                    value={titulaireName}
                    onChange={(e) => setTitulaireName(e.target.value)}
                    placeholder="Ex : Prof. Houngbédji"
                    className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTitulaireModal(false)}
                  className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingTitulaire}
                  className="theme-btn-primary px-5 py-2 rounded-xl text-xs font-semibold disabled:opacity-60"
                >
                  {savingTitulaire ? 'Enregistrement...' : 'Enregistrer le titulaire'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <ConfirmModal
        open={showDeleteClassModal}
        title={`Supprimer la classe « ${classe} » ?`}
        description={
          activeClassStudentsCount > 0
            ? `Cette classe contient actuellement ${activeClassStudentsCount} élève(s). Choisissez comment traiter ces élèves avant de confirmer.`
            : `Voulez-vous vraiment supprimer cette classe vide ? Cette action retirera la division de votre établissement.`
        }
        confirmLabel="Confirmer la suppression"
        tone="danger"
        loading={deletingClass}
        error={deleteClassError}
        onCancel={() => !deletingClass && setShowDeleteClassModal(false)}
        onConfirm={handleConfirmDeleteClass}
      >
        {activeClassStudentsCount > 0 && (
          <div className="space-y-2.5 bg-zinc-50 border border-zinc-200 rounded-xl p-3 text-xs">
            {otherClassrooms.length > 0 && (
              <>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="roster-class-delete-mode"
                    checked={deleteClassMode === 'transfer'}
                    onChange={() => setDeleteClassMode('transfer')}
                    className="mt-0.5 accent-[var(--theme-accent)]"
                  />
                  <span className="font-semibold text-zinc-800">
                    Transférer les élèves vers une autre classe
                  </span>
                </label>
                {deleteClassMode === 'transfer' && (
                  <select
                    value={transferTargetClass}
                    onChange={(e) => setTransferTargetClass(e.target.value)}
                    className="theme-input w-full px-3 py-2 rounded-lg border theme-border-soft bg-white text-xs font-bold theme-text-ink outline-none"
                  >
                    {otherClassrooms.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name} ({c.cycle})
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}
            <label className="flex items-start gap-2 cursor-pointer pt-1">
              <input
                type="radio"
                name="roster-class-delete-mode"
                checked={deleteClassMode === 'delete-students'}
                onChange={() => setDeleteClassMode('delete-students')}
                className="mt-0.5 text-rose-600"
              />
              <span className="font-semibold text-rose-700">
                Supprimer la classe ainsi que ses élèves et notes
              </span>
            </label>
          </div>
        )}
      </ConfirmModal>

      {/* Modal: Absence & Retard Tracker */}
      {attendanceModalStudent &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-zinc-900/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 border theme-border-soft shadow-xl space-y-5 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-zinc-900">
                    Assiduité · {attendanceModalStudent.nom} {attendanceModalStudent.prenoms}
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Classe {classe} · {getPeriodLabel(cycle, trimester)} · Matière :{' '}
                    <strong>{activeSubject?.name ?? 'Cours'}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAttendanceModalStudent(null)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100"
                  aria-label="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitAttendance} className="space-y-4">
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-zinc-100">
                  <button
                    type="button"
                    onClick={() => setAttType('absence')}
                    className={`py-2 px-3 rounded-lg font-bold transition-colors ${
                      attType === 'absence'
                        ? 'theme-btn-primary shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    Signaler une absence
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttType('retard')}
                    className={`py-2 px-3 rounded-lg font-bold transition-colors ${
                      attType === 'retard'
                        ? 'theme-btn-primary shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    Signaler un retard (+1)
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Date *</label>
                    <input
                      type="date"
                      required
                      value={attDateIso}
                      onChange={(e) => setAttDateIso(e.target.value)}
                      className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 font-mono-nums outline-none"
                    />
                  </div>

                  {attType === 'absence' && (
                    <div>
                      <label className="block font-semibold text-zinc-700 mb-1">
                        Durée (heures) *
                      </label>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 4].map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => setAttHours(h)}
                            className={`px-2.5 py-2 rounded-lg font-bold border font-mono-nums ${
                              attHours === h
                                ? 'theme-pill-soft border-transparent'
                                : 'bg-white border-zinc-200 text-zinc-600'
                            }`}
                          >
                            {h}h
                          </button>
                        ))}
                        <input
                          type="number"
                          min={1}
                          max={24}
                          required
                          value={attHours}
                          onChange={(e) =>
                            setAttHours(Math.min(24, Math.max(1, Math.round(Number(e.target.value) || 1))))
                          }
                          className="theme-input w-16 px-2 py-2 rounded-xl border border-zinc-200 font-mono-nums text-center outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Observation (optionnel)
                  </label>
                  <input
                    type="text"
                    value={attNote}
                    onChange={(e) => setAttNote(e.target.value)}
                    placeholder={
                      attType === 'retard'
                        ? 'Ex : Arrivé 15 min après le début du cours'
                        : 'Ex : Absent au cours du matin'
                    }
                    className="theme-input w-full px-3 py-2 rounded-xl border border-zinc-200 outline-none"
                  />
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-700 font-medium">
                  <input
                    type="checkbox"
                    checked={attJustified}
                    onChange={(e) => setAttJustified(e.target.checked)}
                    className="rounded accent-[var(--theme-accent)]"
                  />
                  <span>Motif déjà justifié par les parents / billet</span>
                </label>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAttendanceModalStudent(null)}
                    className="px-4 py-2 rounded-xl border border-zinc-200 font-semibold text-zinc-600 hover:bg-zinc-50"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={savingAttendance}
                    className="theme-btn-primary px-5 py-2 rounded-xl font-bold disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    {savingAttendance
                      ? 'Enregistrement...'
                      : attType === 'retard'
                      ? 'Enregistrer le retard'
                      : 'Enregistrer l’absence'}
                  </button>
                </div>
              </form>

              <div className="pt-3 border-t border-zinc-200 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-zinc-900">
                    Historique sur la période ({modalStudentEvents.length})
                  </h4>
                  {attendanceByStudent[attendanceModalStudent.id] && (
                    <span className="font-mono-nums text-[11px] font-bold text-zinc-600">
                      {attendanceByStudent[attendanceModalStudent.id].absenceHours}h abs ·{' '}
                      {attendanceByStudent[attendanceModalStudent.id].retardCount} retard(s)
                    </span>
                  )}
                </div>

                {modalStudentEvents.length === 0 ? (
                  <p className="text-zinc-400 italic py-2">
                    Aucune absence ni retard signalé sur cette période.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-zinc-100 border border-zinc-200 rounded-xl">
                    {modalStudentEvents.map((ev) => {
                      const canManageEvent =
                        actorRole === 'censeur' ||
                        actorRole === 'admin' ||
                        normalizeEmail(ev.teacherEmail) === normalizeEmail(actorEmail);
                      return (
                        <div key={ev.id} className="p-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                                  ev.type === 'retard'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {ev.type === 'retard' ? 'Retard' : `Absence ${ev.hours}h`}
                              </span>
                              <span className="font-mono-nums text-zinc-600">{ev.dateIso}</span>
                              <span className="text-zinc-500">· {ev.subjectName}</span>
                              {ev.justified && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                                  Justifié
                                </span>
                              )}
                            </div>
                            {ev.note && (
                              <p className="text-[11px] text-zinc-500 truncate mt-0.5">{ev.note}</p>
                            )}
                          </div>

                          {canManageEvent && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={updatingAttEventId === ev.id}
                                onClick={() => handleToggleAttJustified(ev)}
                                title={ev.justified ? 'Marquer non justifié' : 'Marquer justifié'}
                                className="px-2 py-1 rounded border border-zinc-200 hover:bg-zinc-50 text-[10px] font-semibold text-zinc-700 inline-flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" />
                                {ev.justified ? 'Justifié' : 'Justifier'}
                              </button>
                              <button
                                type="button"
                                disabled={updatingAttEventId === ev.id}
                                onClick={() => handleDeleteAttEvent(ev)}
                                title="Supprimer ce signalement"
                                className="p-1 rounded text-zinc-400 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
