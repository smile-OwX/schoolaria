import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Printer,
  FileDown,
  Save,
  TrendingUp,
  Award,
  Layers,
  User,
  FileText,
  CheckCircle2,
  AlertCircle,
  Lock,
} from 'lucide-react';
import {
  AttendanceEvent,
  BulletinRemark,
  Classroom,
  GradeRecord,
  PeriodLock,
  SchoolProfile,
  Student,
  Subject,
  UserRole,
  canNotifyParents,
  compareClassNames,
  formatRank,
  getCycleForClass,
  getPeriodLabel,
  getPeriodShortLabel,
  getPeriodsForCycle,
  getSchoolBulletinFacultativeDefault,
} from '../types/school.ts';
import {
  createNotification,
  recordAuditLog,
  upsertBulletinRemark,
} from '../lib/schoolService.ts';
import { formatReadableFirestoreError } from '../lib/firebase.ts';
import {
  ComputedStudentBulletin,
  computeClassroomBulletins,
  computeStudentGeneralAverage,
  generateBulletinsPdf,
} from '../lib/bulletinPdf.ts';
import {
  isPeriodLockedForClass,
  summarizeAttendanceForStudent,
} from '../lib/timetableUtils.ts';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface BulletinViewProps {
  ownerUid: string;
  actorEmail: string;
  actorName: string;
  actorRole?: UserRole;
  readOnly?: boolean;
  allowBatchPrint?: boolean;
  school: SchoolProfile;
  classrooms?: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  remarks: BulletinRemark[];
  attendanceEvents?: AttendanceEvent[];
  periodLocks?: PeriodLock[];
  initialStudentId?: string | null;
  initialTrimester?: 1 | 2 | 3;
}

export function BulletinView({
  ownerUid,
  actorEmail,
  actorName,
  actorRole = 'censeur',
  readOnly = false,
  allowBatchPrint,
  school,
  classrooms = [],
  students,
  subjects,
  grades,
  remarks,
  attendanceEvents = [],
  periodLocks = [],
  initialStudentId,
  initialTrimester = 1,
}: BulletinViewProps) {
  const canBatchPrint = allowBatchPrint ?? !readOnly;

  const activeStudents = useMemo(
    () =>
      [...students]
        .filter((s) => s.status === 'actif' && (s.cycle === 'Collège' || s.cycle === 'Lycée'))
        .sort((a, b) => compareClassNames(a.classe, b.classe) || a.nom.localeCompare(b.nom)),
    [students]
  );

  const availableClasses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of activeStudents) {
      counts.set(s.classe, (counts.get(s.classe) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => compareClassNames(a.name, b.name));
  }, [activeStudents]);

  const [viewMode, setViewMode] = useState<'single' | 'batch'>('single');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => initialStudentId || activeStudents[0]?.id || ''
  );
  const [selectedBatchClass, setSelectedBatchClass] = useState<string>(
    () => availableClasses[0]?.name || ''
  );
  const [trimester, setTrimester] = useState<1 | 2 | 3>(initialTrimester);
  const [includeFacultative, setIncludeFacultative] = useState<boolean>(() =>
    getSchoolBulletinFacultativeDefault(school)
  );

  useEffect(() => {
    setIncludeFacultative(getSchoolBulletinFacultativeDefault(school));
  }, [school.id, school.showFacultativeOnBulletin]);

  const hasFacultativeSubjects = useMemo(
    () => subjects.some((s) => Boolean(s.facultatif)),
    [subjects]
  );

  useEffect(() => {
    if (initialStudentId) {
      setSelectedStudentId(initialStudentId);
      setViewMode('single');
    }
  }, [initialStudentId]);

  useEffect(() => {
    if (!selectedStudentId && activeStudents.length > 0) {
      setSelectedStudentId(activeStudents[0].id);
    }
  }, [activeStudents, selectedStudentId]);

  const student = useMemo(
    () => activeStudents.find((s) => s.id === selectedStudentId) ?? activeStudents[0] ?? null,
    [activeStudents, selectedStudentId]
  );

  const activeCycle = useMemo(() => {
    if (viewMode === 'batch' && selectedBatchClass) {
      return getCycleForClass(selectedBatchClass, classrooms);
    }
    return student?.cycle ?? 'Collège';
  }, [viewMode, selectedBatchClass, classrooms, student?.cycle]);

  const availablePeriods = useMemo(() => getPeriodsForCycle(activeCycle), [activeCycle]);
  const effectiveTrimester: 1 | 2 | 3 =
    activeCycle === 'Lycée' && trimester === 3 ? 2 : trimester;

  useEffect(() => {
    if (activeCycle === 'Lycée' && trimester === 3) {
      setTrimester(2);
    }
  }, [activeCycle, trimester]);

  useEffect(() => {
    if (availableClasses.length === 0) {
      setSelectedBatchClass('');
      return;
    }
    const stillValid = availableClasses.some((c) => c.name === selectedBatchClass);
    if (!stillValid) {
      setSelectedBatchClass(student?.classe || availableClasses[0].name);
    }
  }, [availableClasses, selectedBatchClass, student?.classe]);

  const existingRemark = useMemo(
    () =>
      student
        ? remarks.find((r) => r.studentId === student.id && r.trimester === effectiveTrimester)
        : undefined,
    [remarks, student, effectiveTrimester]
  );

  const attSummary = useMemo(
    () =>
      student
        ? summarizeAttendanceForStudent(attendanceEvents, student.id, effectiveTrimester)
        : null,
    [attendanceEvents, student, effectiveTrimester]
  );

  const periodLocked = useMemo(
    () =>
      student
        ? isPeriodLockedForClass(periodLocks, student.classe, effectiveTrimester, classrooms)
        : false,
    [periodLocks, student, effectiveTrimester, classrooms]
  );

  const effectiveReadOnly =
    readOnly || (periodLocked && actorRole !== 'censeur' && actorRole !== 'admin');

  const [absences, setAbsences] = useState<number>(0);
  const [conduite, setConduite] = useState<string>('Bonne');
  const [decision, setDecision] = useState<string>('');
  const [generalRemark, setGeneralRemark] = useState<string>('');
  const [savingRemark, setSavingRemark] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    const mergedAbsences = Math.max(
      existingRemark?.absences ?? 0,
      attSummary?.absenceHours ?? 0
    );
    setAbsences(mergedAbsences);
    setConduite(existingRemark?.conduite ?? 'Bonne');
    setDecision(existingRemark?.decision ?? '');
    setGeneralRemark(existingRemark?.generalRemark ?? '');
  }, [existingRemark, attSummary?.absenceHours, student?.id, effectiveTrimester]);

  const singleClassBulletins = useMemo(() => {
    if (!student) return [];
    return computeClassroomBulletins({
      classroomName: student.classe,
      trimester: effectiveTrimester,
      students: activeStudents,
      classrooms,
      subjects,
      grades,
      remarks,
      attendanceEvents,
      includeFacultative,
    });
  }, [
    student,
    effectiveTrimester,
    activeStudents,
    classrooms,
    subjects,
    grades,
    remarks,
    attendanceEvents,
    includeFacultative,
  ]);

  const singleComputed: ComputedStudentBulletin | null = useMemo(() => {
    if (!student) return null;
    return singleClassBulletins.find((b) => b.student.id === student.id) ?? null;
  }, [singleClassBulletins, student]);

  const batchBulletins = useMemo(() => {
    if (!canBatchPrint || !selectedBatchClass) return [];
    return computeClassroomBulletins({
      classroomName: selectedBatchClass,
      trimester: effectiveTrimester,
      students: activeStudents,
      classrooms,
      subjects,
      grades,
      remarks,
      attendanceEvents,
      includeFacultative,
    });
  }, [
    canBatchPrint,
    selectedBatchClass,
    effectiveTrimester,
    activeStudents,
    classrooms,
    subjects,
    grades,
    remarks,
    attendanceEvents,
    includeFacultative,
  ]);

  // Multi-period progression for "Suivi des notes" (2 semestres Lycée / 3 trimestres Collège)
  const trimesterHistory = useMemo(() => {
    if (!student) return [];
    return getPeriodsForCycle(student.cycle).map((t) => {
      const res = computeStudentGeneralAverage(student, t, subjects, grades, classrooms, {
        includeFacultative,
      });
      return { trimester: t, average: res.average };
    });
  }, [student, subjects, grades, classrooms, includeFacultative]);

  const handleSaveRemark = async () => {
    if (!student || effectiveReadOnly || !singleComputed) return;
    setSavingRemark(true);
    setSavedNotice(null);
    setErrorNotice(null);
    try {
      const prevAbsences = existingRemark?.absences ?? 0;
      const safeAbsences = Math.min(365, Math.max(0, Math.round(Number(absences) || 0)));
      await upsertBulletinRemark(ownerUid, school.id, existingRemark, {
        studentId: student.id,
        trimester: effectiveTrimester,
        absences: safeAbsences,
        conduite,
        decision: decision || singleComputed.mention.label,
        generalRemark,
        parentEmail: student.parentEmail,
        teacherEmails: student.teacherEmails,
      });
      if (safeAbsences > prevAbsences && student.parentEmail && canNotifyParents(actorRole)) {
        const periodTxt = getPeriodLabel(student.cycle, effectiveTrimester);
        await createNotification(ownerUid, school.id, {
          type: 'absence',
          title: `Mise à jour des absences · ${student.nom} ${student.prenoms}`,
          message: `Le total des absences pour le ${periodTxt} en ${student.classe} est désormais de ${safeAbsences} heure(s).`,
          targetClasse: student.classe,
          studentId: student.id,
          audienceEmails: [student.parentEmail],
          createdByEmail: actorEmail,
          createdByName: actorName,
          createdByRole: actorRole,
        });
      }
      setSavedNotice('Appréciations du bulletin enregistrées.');
    } catch (err: unknown) {
      setErrorNotice(formatReadableFirestoreError(err, "Erreur lors de l'enregistrement."));
    } finally {
      setSavingRemark(false);
    }
  };

  const handleDownloadSinglePdf = () => {
    if (!student || !singleComputed) return;
    setGeneratingPdf(true);
    setErrorNotice(null);
    setBatchNotice(null);
    try {
      const overrideBulletin: ComputedStudentBulletin = {
        ...singleComputed,
        absences,
        retardCount: attSummary?.retardCount ?? singleComputed.retardCount ?? 0,
        conduite,
        decision: decision || singleComputed.mention.label,
        generalRemark,
      };
      const fileName = generateBulletinsPdf({
        school,
        trimester: effectiveTrimester,
        bulletins: [overrideBulletin],
        filenameLabel: `${student.nom}_${student.prenoms}_${student.classe}`,
      });
      setBatchNotice(`PDF téléchargé : ${fileName}`);
    } catch (err: unknown) {
      setErrorNotice(formatReadableFirestoreError(err, 'Impossible de générer le PDF.'));
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleDownloadBatchPdf = () => {
    if (!canBatchPrint || batchBulletins.length === 0 || !selectedBatchClass) return;
    setGeneratingPdf(true);
    setErrorNotice(null);
    setBatchNotice(null);
    try {
      const fileName = generateBulletinsPdf({
        school,
        trimester: effectiveTrimester,
        bulletins: batchBulletins,
        filenameLabel: selectedBatchClass,
      });
      setBatchNotice(
        `Grand PDF généré (${batchBulletins.length} bulletins A4) : ${fileName}`
      );
      recordAuditLog({
        ownerId: ownerUid,
        schoolId: school.id,
        category: 'bulletin',
        severity: 'info',
        action: `Génération grand PDF classe ${selectedBatchClass}`,
        details: `${batchBulletins.length} bulletins · ${getPeriodLabel(activeCycle, effectiveTrimester)}`,
        actorName,
      }).catch(() => {});
    } catch (err: unknown) {
      setErrorNotice(formatReadableFirestoreError(err, 'Impossible de générer le grand PDF.'));
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handlePrintBatch = () => {
    if (!canBatchPrint || batchBulletins.length === 0) return;
    setBatchNotice(null);
    setErrorNotice(null);
    if (viewMode !== 'batch') {
      setViewMode('batch');
      requestAnimationFrame(() => {
        setTimeout(() => window.print(), 120);
      });
    } else {
      window.print();
    }
  };

  const handleDownloadEditableDoc = () => {
    if (!student || !singleComputed) return;
    const isLycee = student.cycle === 'Lycée';
    const docTitle = isLycee
      ? `BULLETIN SEMESTRIEL N°${effectiveTrimester}`
      : `BULLETIN TRIMESTRIEL N°${effectiveTrimester}`;
    const pCode = getPeriodShortLabel(student.cycle, effectiveTrimester);
    const rowsHtml = singleComputed.subjectRows
      .map(
        (r) => `
      <tr>
        <td style="padding:6px;border:1px solid #d4d4d8;">${escapeHtml(r.subject.name)}${r.subject.facultatif ? ' <em>(Fac.)</em>' : ''}</td>
        <td style="padding:6px;border:1px solid #d4d4d8;text-align:center;">${escapeHtml(r.subject.coef)}</td>
        <td style="padding:6px;border:1px solid #d4d4d8;text-align:center;">${escapeHtml(r.moyCl ?? '—')}</td>
        <td style="padding:6px;border:1px solid #d4d4d8;text-align:center;">${escapeHtml(r.compo ?? '—')}</td>
        <td style="padding:6px;border:1px solid #d4d4d8;text-align:center;"><strong>${escapeHtml(r.moyMat ?? '—')}</strong></td>
        <td style="padding:6px;border:1px solid #d4d4d8;text-align:center;">${r.weighted !== null ? (r.subject.facultatif ? (r.weighted > 0 ? `+${r.weighted.toFixed(2)}` : '0.00') : r.weighted.toFixed(2)) : '—'}</td>
        <td style="padding:6px;border:1px solid #d4d4d8;text-align:center;">${r.rank > 0 ? `${r.rank}e` : '—'}</td>
        <td style="padding:6px;border:1px solid #d4d4d8;">${escapeHtml(r.appreciation)}</td>
      </tr>`
      )
      .join('');

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bulletin ${escapeHtml(student.nom)} ${escapeHtml(student.prenoms)}</title></head><body style="font-family:Arial,sans-serif;padding:24px;color:#18181b;">
      <div style="display:flex;justify-content:space-between;border-bottom:2px solid #1e293b;padding-bottom:12px;margin-bottom:16px;">
        <div><h2 style="margin:0;color:#0f172a;">${escapeHtml(school.schoolName)}</h2><p style="margin:4px 0 0;font-size:12px;">${escapeHtml(school.motto || '')} · ${escapeHtml(school.address || '')}</p></div>
        <div style="text-align:right;"><h3 style="margin:0;">${docTitle}</h3><p style="margin:4px 0 0;font-size:12px;">Année scolaire : ${escapeHtml(school.academicYear)}</p></div>
      </div>
      <p><strong>Élève :</strong> ${escapeHtml(student.nom)} ${escapeHtml(student.prenoms)} | <strong>Matricule :</strong> ${escapeHtml(student.matricule)} | <strong>Classe :</strong> ${escapeHtml(student.classe)} | <strong>Sexe :</strong> ${escapeHtml(student.sexe)} | <strong>Âge :</strong> ${escapeHtml(student.age)} ans${singleComputed.classroom?.headTeacher ? ` | <strong>Titulaire :</strong> ${escapeHtml(singleComputed.classroom.headTeacher)}` : ''}</p>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:12px;">
        <thead><tr style="background:#f1f5f9;">
          <th style="padding:8px;border:1px solid #d4d4d8;text-align:left;">Matière</th>
          <th style="padding:8px;border:1px solid #d4d4d8;">Coef</th>
          <th style="padding:8px;border:1px solid #d4d4d8;">Moy. Cl.</th>
          <th style="padding:8px;border:1px solid #d4d4d8;">Compo</th>
          <th style="padding:8px;border:1px solid #d4d4d8;">Moy. /20</th>
          <th style="padding:8px;border:1px solid #d4d4d8;">Moy×Coef</th>
          <th style="padding:8px;border:1px solid #d4d4d8;">Rang</th>
          <th style="padding:8px;border:1px solid #d4d4d8;text-align:left;">Appréciation</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div style="margin-top:16px;padding:12px;border:1px solid #d4d4d8;background:#f8fafc;">
        <p style="margin:4px 0;"><strong>Moyenne Générale :</strong> ${escapeHtml(singleComputed.studentAvg ?? '—')} / 20 | <strong>Rang :</strong> ${escapeHtml(formatRank(singleComputed.rank, singleComputed.totalStudents))} | <strong>Moyenne de classe :</strong> ${escapeHtml(singleComputed.classAvg ?? '—')}/20</p>
        <p style="margin:4px 0;"><strong>Absences :</strong> ${escapeHtml(absences)} h | <strong>Retards :</strong> ${escapeHtml(attSummary?.retardCount ?? 0)} | <strong>Conduite :</strong> ${escapeHtml(conduite)} | <strong>Décision :</strong> ${escapeHtml(decision || singleComputed.mention.label)}</p>
        <p style="margin:8px 0 0;"><strong>Appréciation du conseil :</strong> ${escapeHtml(generalRemark || '—')}</p>
      </div>
      <div style="margin-top:28px;display:flex;justify-content:space-between;font-size:12px;">
        <div><strong>Visa des Parents / Tuteur</strong></div>
        <div><strong>Le Titulaire · ${escapeHtml(singleComputed.classroom?.headTeacher || 'Prof. Principal')}</strong></div>
        <div><strong>Le Directeur · ${escapeHtml(school.adminName)}</strong></div>
      </div>
    </body></html>`;

    const blob = new Blob([html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bulletin_Modifiable_${student.nom}_${student.classe}_${pCode}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (activeStudents.length === 0) {
    return (
      <div className="bg-white/95 border theme-border-soft rounded-2xl p-12 text-center">
        <Award className="w-10 h-10 theme-text-accent opacity-45 mx-auto mb-3" />
        <h2 className="text-base font-bold text-zinc-900">Aucun élève disponible</h2>
        <p className="text-sm text-zinc-500 mt-1">
          Inscrivez des élèves et saisissez leurs notes pour générer leurs bulletins scolaires.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Control Toolbar */}
      <div className="no-print rounded-2xl theme-surface-header border p-4 sm:p-5 space-y-4 shadow-md">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {canBatchPrint && availableClasses.length > 0 && (
              <div className="inline-flex p-1 rounded-full theme-header-chip border">
                <button
                  type="button"
                  onClick={() => setViewMode('single')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    viewMode === 'single'
                      ? 'theme-nav-active shadow-xs'
                      : 'theme-nav-inactive'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Fiche élève</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (student?.classe && selectedBatchClass !== student.classe) {
                      setSelectedBatchClass(student.classe);
                    }
                    setViewMode('batch');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    viewMode === 'batch'
                      ? 'theme-nav-active shadow-xs'
                      : 'theme-nav-inactive'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Lot Classe (PDF)</span>
                </button>
              </div>
            )}

            {viewMode === 'single' ? (
              <select
                value={student?.id ?? ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="theme-input px-3.5 py-2 rounded-xl border border-zinc-200 bg-white text-sm font-semibold text-zinc-900 outline-none max-w-xs"
              >
                {activeStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.classe}] {s.nom} {s.prenoms}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={selectedBatchClass}
                onChange={(e) => setSelectedBatchClass(e.target.value)}
                className="theme-input px-3.5 py-2 rounded-xl border border-zinc-200 bg-white text-sm font-semibold text-zinc-900 outline-none"
              >
                {availableClasses.map((c) => (
                  <option key={c.name} value={c.name}>
                    Classe {c.name} ({c.count} élève{c.count > 1 ? 's' : ''})
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex p-1 rounded-full theme-header-chip border">
              {availablePeriods.map((t) => {
                const active = effectiveTrimester === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTrimester(t)}
                    className={`relative px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors whitespace-nowrap ${
                      active ? 'text-[var(--theme-nav-active-fg)]' : 'theme-nav-inactive'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="bulletin-trimester-pill"
                        transition={{ type: 'spring', stiffness: 480, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-[var(--theme-nav-active-bg)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{getPeriodLabel(activeCycle, t)}</span>
                  </button>
                );
              })}
            </div>

            {hasFacultativeSubjects && (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full theme-header-chip border"
                title="Choisir si les matières facultatives apparaissent sur le bulletin (aperçu, impression, PDF et Word)"
              >
                <span className="text-[11px] font-semibold whitespace-nowrap opacity-90">
                  Matières fac. :
                </span>
                <div className="inline-flex rounded-full bg-black/15 p-0.5">
                  <button
                    type="button"
                    onClick={() => setIncludeFacultative(true)}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-colors ${
                      includeFacultative ? 'theme-nav-active shadow-xs' : 'theme-nav-inactive'
                    }`}
                  >
                    Oui
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncludeFacultative(false)}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-colors ${
                      !includeFacultative ? 'theme-nav-active shadow-xs' : 'theme-nav-inactive'
                    }`}
                  >
                    Non
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'single' ? (
              <>
                <button
                  type="button"
                  onClick={handleDownloadEditableDoc}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border theme-header-chip text-xs font-semibold transition-colors"
                >
                  <FileDown className="w-4 h-4" />
                  <span>Modifiable (.doc)</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSinglePdf}
                  disabled={generatingPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border theme-header-chip text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  <FileText className="w-4 h-4" />
                  <span>{generatingPdf ? 'PDF...' : 'Télécharger PDF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl theme-nav-active text-xs font-bold transition-colors shadow-xs"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimer</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleDownloadBatchPdf}
                  disabled={generatingPdf || batchBulletins.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-emerald-950 text-xs font-extrabold transition-colors shadow-xs disabled:opacity-60"
                >
                  <FileDown className="w-4 h-4" />
                  <span>
                    {generatingPdf
                      ? 'Génération du grand PDF...'
                      : `Télécharger Grand PDF (${batchBulletins.length} élèves)`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintBatch}
                  disabled={batchBulletins.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl theme-nav-active text-xs font-bold transition-colors shadow-xs disabled:opacity-60"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimer toute la classe ({batchBulletins.length})</span>
                </button>
              </>
            )}
          </div>
        </div>

        {(batchNotice || (errorNotice && viewMode === 'batch')) && (
          <div
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold flex items-center gap-2 ${
              errorNotice
                ? 'bg-rose-500/20 border border-rose-300/40 text-rose-100'
                : 'bg-emerald-500/20 border border-emerald-300/40 text-emerald-50'
            }`}
          >
            {errorNotice ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{errorNotice || batchNotice}</span>
          </div>
        )}

        {hasFacultativeSubjects && (
          <p className="text-[11px] theme-header-subtext">
            {includeFacultative
              ? 'Affichage bulletin : matières facultatives incluses pour les élèves notés (points bonus > 10 comptabilisés).'
              : 'Affichage bulletin : matières facultatives masquées (seules les matières obligatoires figurent et comptent dans la moyenne).'}
          </p>
        )}
      </div>

      {/* SINGLE STUDENT MODE */}
      {viewMode === 'single' && student && singleComputed && (
        <>
          {/* Suivi des notes (Multi-trimester Evolution Strip) */}
          <div className="no-print bg-white/95 border theme-border-soft rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl theme-pill-soft border flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-900">
                  Suivi annuel de {student.nom} {student.prenoms}
                </h3>
                <p className="text-xs text-zinc-500">
                  Évolution des moyennes {student.cycle === 'Lycée' ? 'semestrielles' : 'trimestrielles'} sur 20
                </p>
              </div>
            </div>

            <div className={`grid gap-3 ${student.cycle === 'Lycée' ? 'grid-cols-2 sm:w-64' : 'grid-cols-3 sm:w-96'}`}>
              {trimesterHistory.map((item) => (
                <button
                  key={item.trimester}
                  type="button"
                  onClick={() => setTrimester(item.trimester)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    effectiveTrimester === item.trimester
                      ? 'theme-pill-soft shadow-xs'
                      : 'border-zinc-200 bg-zinc-50/40 hover:border-zinc-300'
                  }`}
                >
                  <p className="text-[11px] font-medium text-zinc-500">
                    {getPeriodLabel(student.cycle, item.trimester)}
                  </p>
                  <p className="text-base font-bold font-mono-nums text-zinc-900 mt-0.5">
                    {item.average !== null ? `${item.average.toFixed(2)}` : '—'}
                    <span className="text-[11px] font-normal text-zinc-400"> /20</span>
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Official Printable A4 Bulletin */}
          <div className="print-only-container bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 theme-border-soft pb-5">
              <div>
                <h2 className="text-xl font-extrabold theme-text-ink uppercase tracking-tight">
                  {school.schoolName}
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {school.motto || 'Discipline · Travail · Succès'}
                  {school.address ? ` · ${school.address}` : ''}
                  {school.phone ? ` · Tél : ${school.phone}` : ''}
                </p>
              </div>

              <div className="sm:text-right">
                <p className="text-sm font-extrabold text-zinc-900 uppercase">
                  Bulletin de Notes · {getPeriodLabel(student.cycle, effectiveTrimester)}
                </p>
                <p className="text-xs text-zinc-500 font-mono-nums mt-0.5">
                  Année scolaire : {school.academicYear}
                </p>
              </div>
            </div>

            {/* Student Info Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 theme-pill-soft border rounded-xl p-4 text-xs">
              <div>
                <span className="text-zinc-500 block">Nom & Prénoms</span>
                <strong className="text-zinc-900 text-sm">
                  {student.nom} {student.prenoms}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 block">Matricule</span>
                <strong className="text-zinc-900 font-mono-nums">{student.matricule}</strong>
              </div>
              <div>
                <span className="text-zinc-500 block">Classe · Cycle</span>
                <strong className="theme-text-ink">{student.classe} ({student.cycle})</strong>
                {singleComputed.classroom?.headTeacher && (
                  <span className="block text-[11px] text-zinc-600 mt-0.5">
                    Titulaire : <strong>{singleComputed.classroom.headTeacher}</strong>
                  </span>
                )}
              </div>
              <div>
                <span className="text-zinc-500 block">Sexe · Âge · Effectif</span>
                <strong className="text-zinc-900 font-mono-nums">
                  {student.sexe} · {student.age} ans · {singleComputed.totalStudents} élèves
                </strong>
              </div>
            </div>

            {/* Subjects Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse border border-zinc-200 text-xs">
                <thead>
                  <tr className="theme-pill-soft font-bold uppercase text-[11px]">
                    <th className="py-2.5 px-3 border border-zinc-200">Matière</th>
                    <th className="py-2.5 px-2 border border-zinc-200 text-center">Coef</th>
                    <th className="py-2.5 px-2 border border-zinc-200 text-center">Moy. Cl.</th>
                    <th className="py-2.5 px-2 border border-zinc-200 text-center">Compo</th>
                    <th className="py-2.5 px-2 border border-zinc-200 text-center">Moy. /20</th>
                    <th className="py-2.5 px-2 border border-zinc-200 text-center">Moy × Coef</th>
                    <th className="py-2.5 px-2 border border-zinc-200 text-center">Rang</th>
                    <th className="py-2.5 px-3 border border-zinc-200">Appréciation</th>
                  </tr>
                </thead>
                <tbody>
                  {singleComputed.subjectRows.map((row) => (
                    <tr key={row.subject.id}>
                      <td className="py-2 px-3 border border-zinc-200 font-semibold text-zinc-900">
                        <span>{row.subject.name}</span>
                        {row.subject.facultatif && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                            Fac.
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 border border-zinc-200 text-center font-mono-nums">
                        {row.subject.coef}
                      </td>
                      <td className="py-2 px-2 border border-zinc-200 text-center font-mono-nums text-zinc-600">
                        {row.moyCl !== null ? row.moyCl.toFixed(2) : '—'}
                      </td>
                      <td className="py-2 px-2 border border-zinc-200 text-center font-mono-nums text-zinc-600">
                        {row.compo !== null ? row.compo.toFixed(2) : '—'}
                      </td>
                      <td
                        className={`py-2 px-2 border border-zinc-200 text-center font-mono-nums font-bold ${
                          row.moyMat === null
                            ? 'text-zinc-400'
                            : row.moyMat >= 10
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                        }`}
                      >
                        {row.moyMat !== null ? row.moyMat.toFixed(2) : '—'}
                      </td>
                      <td className="py-2 px-2 border border-zinc-200 text-center font-mono-nums">
                        {row.weighted !== null
                          ? row.subject.facultatif
                            ? row.weighted > 0
                              ? `+${row.weighted.toFixed(2)}`
                              : '0.00'
                            : row.weighted.toFixed(2)
                          : '—'}
                      </td>
                      <td className="py-2 px-2 border border-zinc-200 text-center font-mono-nums text-zinc-600">
                        {row.rank > 0 ? `${row.rank}e` : '—'}
                      </td>
                      <td className="py-2 px-3 border border-zinc-200 text-zinc-700">
                        {row.appreciation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Summary & Council Box */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-zinc-200 rounded-xl p-4 space-y-2 text-xs">
                <h4 className="font-bold text-zinc-900 uppercase text-[11px] tracking-wider">
                  {student.cycle === 'Lycée' ? 'Bilan Semestriel' : 'Bilan Trimestriel'}
                </h4>
                <div className="flex justify-between py-1 border-b border-zinc-100">
                  <span className="text-zinc-500">Total Points / Total Coefs</span>
                  <strong className="font-mono-nums text-zinc-900">
                    {singleComputed.totalWeighted.toFixed(2)} / {singleComputed.totalCoef}
                  </strong>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-100">
                  <span className="text-zinc-500">Moyenne Générale</span>
                  <strong className="font-mono-nums text-base theme-text-accent">
                    {singleComputed.studentAvg !== null
                      ? `${singleComputed.studentAvg.toFixed(2)} / 20`
                      : '—'}
                  </strong>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-100">
                  <span className="text-zinc-500">Rang dans la classe</span>
                  <strong className="font-mono-nums text-zinc-900">
                    {formatRank(singleComputed.rank, singleComputed.totalStudents)}
                  </strong>
                </div>
                <div className="flex justify-between py-1 text-zinc-500 font-mono-nums">
                  <span>Classe : Moy {singleComputed.classAvg ?? '—'}</span>
                  <span>
                    Max {singleComputed.highestAvg ?? '—'} · Min {singleComputed.lowestAvg ?? '—'}
                  </span>
                </div>
              </div>

              <div className="border border-zinc-200 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-zinc-900 uppercase text-[11px] tracking-wider">
                    Conseil de Classe {effectiveReadOnly ? '' : '(Modifiable)'}
                  </h4>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 text-[10px] font-semibold font-mono-nums">
                      Retards : {attSummary?.retardCount ?? 0}
                    </span>
                    {periodLocked && (
                      <span className="no-print inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                        <Lock className="w-3 h-3" />
                        Période clôturée
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-zinc-500 block mb-1">Absences (heures)</label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      readOnly={effectiveReadOnly}
                      value={absences}
                      onChange={(e) =>
                        setAbsences(Math.min(365, Math.max(0, Math.round(Number(e.target.value) || 0))))
                      }
                      className="theme-input w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 font-mono-nums outline-none read-only:bg-zinc-50"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-500 block mb-1">Conduite</label>
                    <input
                      type="text"
                      readOnly={effectiveReadOnly}
                      value={conduite}
                      onChange={(e) => setConduite(e.target.value)}
                      className="theme-input w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 outline-none read-only:bg-zinc-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-zinc-500 block mb-1">Décision / Mention</label>
                  <input
                    type="text"
                    readOnly={effectiveReadOnly}
                    value={decision}
                    onChange={(e) => setDecision(e.target.value)}
                    placeholder={singleComputed.mention.label}
                    className="theme-input w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 font-semibold text-zinc-900 outline-none read-only:bg-zinc-50"
                  />
                </div>

                <div>
                  <label className="text-zinc-500 block mb-1">Appréciation générale</label>
                  <textarea
                    rows={2}
                    readOnly={effectiveReadOnly}
                    value={generalRemark}
                    onChange={(e) => setGeneralRemark(e.target.value)}
                    placeholder="Observations de la direction..."
                    className="theme-input w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 outline-none resize-none read-only:bg-zinc-50"
                  />
                </div>

                {!effectiveReadOnly && (
                  <div className="no-print flex items-center justify-between pt-1 gap-2">
                    <span className={`text-[11px] font-medium ${errorNotice ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {errorNotice || savedNotice}
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveRemark}
                      disabled={savingRemark}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg theme-btn-primary font-semibold"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingRemark ? 'Sauvegarde...' : 'Enregistrer'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Signature Footer */}
            <div className="pt-6 grid grid-cols-3 gap-6 text-xs text-zinc-600">
              <div>
                <p className="font-semibold">Visa des Parents / Tuteur</p>
                <div className="h-12 border-b border-dashed border-zinc-300 mt-4" />
              </div>
              <div className="text-center">
                <p className="font-semibold">
                  Le Titulaire · {singleComputed.classroom?.headTeacher || 'Prof. Principal'}
                </p>
                <div className="h-12 border-b border-dashed border-zinc-300 mt-4" />
              </div>
              <div className="text-right">
                <p className="font-semibold">Le Directeur · {school.adminName}</p>
                <div className="h-12 border-b border-dashed border-zinc-300 mt-4" />
              </div>
            </div>
          </div>
        </>
      )}

      {/* BATCH CLASSROOM MODE (1 bulletin per A4 page, ready for single giant PDF & batch print) */}
      {viewMode === 'batch' && canBatchPrint && (
        <div className="space-y-6">
          <div className="no-print theme-pill-soft border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold theme-text-ink">
                Aperçu du lot · Classe {selectedBatchClass} · {getPeriodLabel(activeCycle, effectiveTrimester)}
              </h3>
              <p className="text-xs text-zinc-600 mt-0.5">
                {batchBulletins.length} bulletin(s) A4 prêts à être exportés dans un seul fichier PDF ou imprimés en série (1 élève par page).
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-white border theme-border-soft text-xs font-extrabold theme-text-ink shrink-0">
              {batchBulletins.length} page{batchBulletins.length > 1 ? 's' : ''} A4
            </span>
          </div>

          {batchBulletins.map((item, idx) => (
            <div
              key={item.student.id}
              className="print-only-container print-bulletin-page bg-white border border-zinc-200 rounded-2xl p-6 sm:p-7 space-y-4 print:space-y-3"
            >
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b-2 theme-border-soft pb-4 print:pb-3">
                <div>
                  <h2 className="text-lg font-extrabold theme-text-ink uppercase tracking-tight">
                    {school.schoolName}
                  </h2>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    {school.motto || 'Discipline · Travail · Succès'}
                    {school.address ? ` · ${school.address}` : ''}
                    {school.phone ? ` · Tél : ${school.phone}` : ''}
                  </p>
                </div>

                <div className="sm:text-right">
                  <p className="text-xs font-extrabold text-zinc-900 uppercase">
                    Bulletin de Notes · {getPeriodLabel(item.student.cycle, effectiveTrimester)}
                  </p>
                  <p className="text-[11px] text-zinc-500 font-mono-nums mt-0.5">
                    Année : {school.academicYear} · Page {idx + 1}/{batchBulletins.length}
                  </p>
                </div>
              </div>

              {/* Student Info Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 theme-pill-soft border rounded-xl p-3 text-xs">
                <div>
                  <span className="text-zinc-500 block text-[11px]">Nom & Prénoms</span>
                  <strong className="text-zinc-900">
                    {item.student.nom} {item.student.prenoms}
                  </strong>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">Matricule</span>
                  <strong className="text-zinc-900 font-mono-nums">{item.student.matricule}</strong>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">Classe · Cycle</span>
                  <strong className="theme-text-ink">
                    {item.student.classe} ({item.student.cycle})
                  </strong>
                  {item.classroom?.headTeacher && (
                    <span className="block text-[10px] text-zinc-600 mt-0.5">
                      Titulaire : <strong>{item.classroom.headTeacher}</strong>
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">Sexe · Âge · Effectif</span>
                  <strong className="text-zinc-900 font-mono-nums">
                    {item.student.sexe} · {item.student.age} ans · {item.totalStudents} élèves
                  </strong>
                </div>
              </div>

              {/* Subjects Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse border border-zinc-200 text-[11px]">
                  <thead>
                    <tr className="theme-pill-soft font-bold uppercase text-[10px]">
                      <th className="py-1.5 px-2.5 border border-zinc-200">Matière</th>
                      <th className="py-1.5 px-1.5 border border-zinc-200 text-center">Coef</th>
                      <th className="py-1.5 px-1.5 border border-zinc-200 text-center">Moy. Cl.</th>
                      <th className="py-1.5 px-1.5 border border-zinc-200 text-center">Compo</th>
                      <th className="py-1.5 px-1.5 border border-zinc-200 text-center">Moy. /20</th>
                      <th className="py-1.5 px-1.5 border border-zinc-200 text-center">Moy × Coef</th>
                      <th className="py-1.5 px-1.5 border border-zinc-200 text-center">Rang</th>
                      <th className="py-1.5 px-2.5 border border-zinc-200">Appréciation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {item.subjectRows.map((row) => (
                      <tr key={row.subject.id}>
                        <td className="py-1.5 px-2.5 border border-zinc-200 font-semibold text-zinc-900">
                          <span>{row.subject.name}</span>
                          {row.subject.facultatif && (
                            <span className="ml-1 text-[9px] font-bold text-amber-800">(Fac.)</span>
                          )}
                        </td>
                        <td className="py-1.5 px-1.5 border border-zinc-200 text-center font-mono-nums">
                          {row.subject.coef}
                        </td>
                        <td className="py-1.5 px-1.5 border border-zinc-200 text-center font-mono-nums text-zinc-600">
                          {row.moyCl !== null ? row.moyCl.toFixed(2) : '—'}
                        </td>
                        <td className="py-1.5 px-1.5 border border-zinc-200 text-center font-mono-nums text-zinc-600">
                          {row.compo !== null ? row.compo.toFixed(2) : '—'}
                        </td>
                        <td
                          className={`py-1.5 px-1.5 border border-zinc-200 text-center font-mono-nums font-bold ${
                            row.moyMat === null
                              ? 'text-zinc-400'
                              : row.moyMat >= 10
                              ? 'text-emerald-700'
                              : 'text-rose-600'
                          }`}
                        >
                          {row.moyMat !== null ? row.moyMat.toFixed(2) : '—'}
                        </td>
                        <td className="py-1.5 px-1.5 border border-zinc-200 text-center font-mono-nums">
                          {row.weighted !== null
                            ? row.subject.facultatif
                              ? row.weighted > 0
                                ? `+${row.weighted.toFixed(2)}`
                                : '0.00'
                              : row.weighted.toFixed(2)
                            : '—'}
                        </td>
                        <td className="py-1.5 px-1.5 border border-zinc-200 text-center font-mono-nums text-zinc-600">
                          {row.rank > 0 ? `${row.rank}e` : '—'}
                        </td>
                        <td className="py-1.5 px-2.5 border border-zinc-200 text-zinc-700">
                          {row.appreciation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Summary & Council Box */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="border border-zinc-200 rounded-xl p-3 space-y-1.5">
                  <h4 className="font-bold text-zinc-900 uppercase text-[10px] tracking-wider">
                    {item.student.cycle === 'Lycée' ? 'Bilan Semestriel' : 'Bilan Trimestriel'}
                  </h4>
                  <div className="flex justify-between border-b border-zinc-100 pb-1">
                    <span className="text-zinc-500">Total Points / Coefs</span>
                    <strong className="font-mono-nums text-zinc-900">
                      {item.totalWeighted.toFixed(2)} / {item.totalCoef}
                    </strong>
                  </div>
                  <div className="flex justify-between border-b border-zinc-100 pb-1">
                    <span className="text-zinc-500">Moyenne Générale</span>
                    <strong className="font-mono-nums text-sm theme-text-accent">
                      {item.studentAvg !== null ? `${item.studentAvg.toFixed(2)} / 20` : '—'}
                    </strong>
                  </div>
                  <div className="flex justify-between border-b border-zinc-100 pb-1">
                    <span className="text-zinc-500">Rang dans la classe</span>
                    <strong className="font-mono-nums text-zinc-900">
                      {formatRank(item.rank, item.totalStudents)}
                    </strong>
                  </div>
                  <div className="flex justify-between text-zinc-500 font-mono-nums text-[11px]">
                    <span>Moy classe : {item.classAvg ?? '—'}</span>
                    <span>
                      Max {item.highestAvg ?? '—'} · Min {item.lowestAvg ?? '—'}
                    </span>
                  </div>
                </div>

                <div className="border theme-border-soft rounded-xl p-3 space-y-1.5 theme-pill-soft">
                  <h4 className="font-bold text-zinc-900 uppercase text-[10px] tracking-wider">
                    Conseil de Classe
                  </h4>
                  <p className="text-zinc-700">
                    <strong>Absences :</strong> {item.absences} h · <strong>Retards :</strong>{' '}
                    {item.retardCount ?? 0} · <strong>Conduite :</strong> {item.conduite || 'Bonne'}
                  </p>
                  <p className="theme-text-ink font-semibold">
                    <strong>Décision :</strong> {item.decision}
                  </p>
                  <p className="text-zinc-600 line-clamp-2">
                    <strong>Appréciation :</strong> {item.generalRemark || '—'}
                  </p>
                </div>
              </div>

              {/* Signature Footer */}
              <div className="pt-3 grid grid-cols-3 gap-6 text-xs text-zinc-600">
                <div>
                  <p className="font-semibold">Visa des Parents / Tuteur</p>
                  <div className="h-9 border-b border-dashed border-zinc-300 mt-2" />
                </div>
                <div className="text-center">
                  <p className="font-semibold">
                    Le Titulaire · {item.classroom?.headTeacher || 'Prof. Principal'}
                  </p>
                  <div className="h-9 border-b border-dashed border-zinc-300 mt-2" />
                </div>
                <div className="text-right">
                  <p className="font-semibold">Le Directeur · {school.adminName}</p>
                  <div className="h-9 border-b border-dashed border-zinc-300 mt-2" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
