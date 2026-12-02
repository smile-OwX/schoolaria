import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Printer,
  Trophy,
  Users,
  XCircle,
  Lock,
  Unlock,
  Table2,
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
  getCycleForClass,
  getPeriodLabel,
  getPeriodShortLabel,
  getPeriodsForCycle,
} from '../types/school.ts';
import {
  ClassCouncilMatrixResult,
  ProclamationStudentRow,
  computeClassCouncilMatrix,
  computeClassProclamation,
  computeSchoolAnalytics,
  getAllOrderedClassNames,
} from '../lib/academicAnalytics.ts';
import { canManagePeriodLockForRole } from '../lib/rolePermissions.ts';
import { setPeriodLock } from '../lib/schoolService.ts';
import { formatReadableFirestoreError } from '../lib/firebase.ts';
import { ConfirmModal } from './ConfirmModal.tsx';

type ProclamationFilter = 'unified' | 'split' | 'admitted' | 'failed';
type ProclamationDisplayMode = 'proclamation' | 'council';

const OFFICIAL_PASS_THRESHOLD = 10;

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmedStart = raw.replace(/^[\uFEFF\s]+/, '');
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function shortenSubjectHeader(name: string): string {
  const clean = name.trim();
  if (clean.length <= 7) return clean;
  const words = clean.split(/[\s/()-]+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 2)
      .map((w) => w.slice(0, 3))
      .join('.');
  }
  return clean.slice(0, 6) + '.';
}

interface ProclamationViewProps {
  ownerUid?: string;
  actorEmail?: string;
  actorName?: string;
  actorRole?: UserRole;
  school: SchoolProfile;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  remarks: BulletinRemark[];
  attendanceEvents?: AttendanceEvent[];
  periodLocks?: PeriodLock[];
  initialClass?: string;
  initialTrimester?: 1 | 2 | 3;
}

export function ProclamationView({
  ownerUid,
  actorEmail = '',
  actorName = '',
  actorRole = 'admin',
  school,
  classrooms,
  students,
  subjects,
  grades,
  remarks,
  attendanceEvents = [],
  periodLocks = [],
  initialClass,
  initialTrimester,
}: ProclamationViewProps) {
  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'actif'),
    [students]
  );

  const orderedClasses = useMemo(
    () => getAllOrderedClassNames(classrooms, activeStudents),
    [classrooms, activeStudents]
  );

  const [selectedClass, setSelectedClass] = useState<string>(initialClass || '');
  const [selectedPeriod, setSelectedPeriod] = useState<1 | 2 | 3>(initialTrimester ?? 1);
  const [displayMode, setDisplayMode] = useState<ProclamationDisplayMode>('proclamation');
  const [viewFilter, setViewFilter] = useState<ProclamationFilter>('unified');
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialClass && orderedClasses.includes(initialClass)) {
      setSelectedClass(initialClass);
    }
  }, [initialClass, orderedClasses]);

  useEffect(() => {
    if (initialTrimester) {
      setSelectedPeriod(initialTrimester);
    }
  }, [initialTrimester]);

  const effectiveClass = useMemo(() => {
    if (selectedClass && orderedClasses.includes(selectedClass)) return selectedClass;
    return orderedClasses[0] ?? '';
  }, [selectedClass, orderedClasses]);

  const cycle = effectiveClass ? getCycleForClass(effectiveClass, classrooms) : 'Collège';
  const validPeriods = getPeriodsForCycle(cycle);
  const effectivePeriod: 1 | 2 | 3 = validPeriods.includes(selectedPeriod)
    ? selectedPeriod
    : validPeriods[validPeriods.length - 1];

  const parsedThreshold = OFFICIAL_PASS_THRESHOLD;

  const proclamation = useMemo(() => {
    if (!effectiveClass) return null;
    return computeClassProclamation({
      classroomName: effectiveClass,
      trimester: effectivePeriod,
      threshold: parsedThreshold,
      classrooms,
      students: activeStudents,
      subjects,
      grades,
      remarks,
    });
  }, [
    effectiveClass,
    effectivePeriod,
    parsedThreshold,
    classrooms,
    activeStudents,
    subjects,
    grades,
    remarks,
  ]);

  const councilMatrix: ClassCouncilMatrixResult | null = useMemo(() => {
    if (!effectiveClass) return null;
    return computeClassCouncilMatrix({
      classroomName: effectiveClass,
      trimester: effectivePeriod,
      threshold: parsedThreshold,
      classrooms,
      students: activeStudents,
      subjects,
      grades,
      remarks,
      attendanceEvents,
    });
  }, [
    effectiveClass,
    effectivePeriod,
    parsedThreshold,
    classrooms,
    activeStudents,
    subjects,
    grades,
    remarks,
    attendanceEvents,
  ]);

  const schoolAnalytics = useMemo(() => {
    return computeSchoolAnalytics({
      selectedPeriod: effectivePeriod,
      threshold: parsedThreshold,
      classrooms,
      students: activeStudents,
      subjects,
      grades,
    });
  }, [effectivePeriod, parsedThreshold, classrooms, activeStudents, subjects, grades]);

  const activeClassroomObj = useMemo(
    () => classrooms.find((c) => c.name === effectiveClass),
    [classrooms, effectiveClass]
  );

  const currentPeriodLock = useMemo(
    () => periodLocks.find((l) => l.cycle === cycle && l.trimester === effectivePeriod),
    [periodLocks, cycle, effectivePeriod]
  );
  const isPeriodLocked = Boolean(currentPeriodLock?.locked);
  const canTogglePeriodLock = Boolean(ownerUid && canManagePeriodLockForRole(actorRole));

  const handleConfirmTogglePeriodLock = async () => {
    if (!ownerUid || !canTogglePeriodLock) return;
    setTogglingLock(true);
    setLockError(null);
    setLockNotice(null);
    try {
      const nextLocked = !isPeriodLocked;
      await setPeriodLock(ownerUid, school.id, {
        cycle,
        trimester: effectivePeriod,
        locked: nextLocked,
        actorEmail: actorEmail || school.email || '',
        actorName: actorName || school.adminName,
        existingLock: currentPeriodLock,
        memberEmails: school.memberEmails ?? [],
      });
      setLockModalOpen(false);
      setLockNotice(
        nextLocked
          ? `Période ${cycle} · ${getPeriodLabel(cycle, effectivePeriod)} officiellement clôturée (verrouillée pour les enseignants).`
          : `Période ${cycle} · ${getPeriodLabel(cycle, effectivePeriod)} réouverte.`
      );
    } catch (err: unknown) {
      setLockError(
        formatReadableFirestoreError(err, 'Impossible de modifier le verrouillage de période.')
      );
    } finally {
      setTogglingLock(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    if (!proclamation) return;
    const pShort = getPeriodShortLabel(proclamation.cycle, proclamation.trimester);
    if (displayMode === 'council' && councilMatrix) {
      const header = [
        'Rang',
        'Matricule',
        'Nom & Prénoms',
        ...councilMatrix.subjects.map((s) => `${s.name} (c${s.coef})`),
        'Absences (h)',
        'Retards',
        'Moyenne /20',
        'Décision',
      ].join(';');
      const lines = councilMatrix.rows.map((r) =>
        [
          r.rankLabel,
          r.student.matricule,
          `${r.student.nom} ${r.student.prenoms}`,
          ...councilMatrix.subjects.map((sub) => {
            const sc = r.subjectScores[sub.id];
            return sc !== null && sc !== undefined ? sc.toFixed(2) : '';
          }),
          r.absenceHours,
          r.retardCount,
          r.average !== null ? r.average.toFixed(2) : '',
          r.decision,
        ]
          .map((v) => csvSafeCell(v))
          .join(';')
      );
      const csv = '\uFEFF' + [header, ...lines].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Conseil_Classe_${councilMatrix.classroomName.replace(/\s+/g, '_')}_${pShort}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const header = [
      'Rang',
      'Matricule',
      'Nom',
      'Prénoms',
      'Sexe',
      'Moyenne /20',
      'Statut',
      'Mention',
    ].join(';');
    const lines = proclamation.rankedAll.map((r) =>
      [
        r.rankLabel,
        r.student.matricule,
        r.student.nom,
        r.student.prenoms,
        r.student.sexe,
        r.average.toFixed(2),
        r.passed ? 'Admis / Réussi' : 'Non admis / Échoué',
        r.mention,
      ]
        .map((v) => csvSafeCell(v))
        .join(';')
    );
    const csv = '\uFEFF' + [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Proclamation_${proclamation.classroomName.replace(/\s+/g, '_')}_${pShort}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (orderedClasses.length === 0) {
    return (
      <div className="bg-white/95 border theme-border-soft rounded-2xl p-10 text-center space-y-2 shadow-xs">
        <Trophy className="w-10 h-10 mx-auto text-zinc-300" />
        <h2 className="text-base font-bold text-zinc-900">
          Aucune classe configurée pour la proclamation
        </h2>
        <p className="text-xs text-zinc-500 max-w-md mx-auto">
          Créez vos classes et inscrivez des élèves pour générer et imprimer les listes officielles de proclamation (du 1er au dernier).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Screen Interactive UI (hidden on print) */}
      <div className="no-print space-y-6">
        {/* Control Banner */}
        <div className="rounded-2xl theme-surface-header p-5 sm:p-6 shadow-md border space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold theme-header-subtext flex-wrap">
                <Trophy className="w-4 h-4 shrink-0" />
                <span>
                  Proclamation & Conseil de classe · {school.schoolName} · {school.academicYear}
                </span>
                {isPeriodLocked && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/25 border border-amber-200/40 text-[11px] font-bold">
                    <Lock className="w-3 h-3" />
                    Clôturée
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1">
                {displayMode === 'council'
                  ? 'Procès-verbal du Conseil de classe (Matrice)'
                  : 'Listes de Proclamation par Classe (1er au dernier)'}
              </h1>
              <p className="text-xs theme-header-subtext mt-0.5">
                {displayMode === 'council'
                  ? 'Tableau synoptique Élèves × Matières, absences, retards et moyennes prêt pour le Conseil et l’impression A4.'
                  : 'Classement officiel avec gestion des ex æquo, séparation Réussis / Échoués et impression A4 prête à signer.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex p-1 rounded-xl theme-header-chip border gap-1">
                <button
                  type="button"
                  onClick={() => setDisplayMode('proclamation')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    displayMode === 'proclamation' ? 'theme-nav-active shadow-xs' : 'theme-nav-inactive'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Proclamation</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('council')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    displayMode === 'council' ? 'theme-nav-active shadow-xs' : 'theme-nav-inactive'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Conseil (Matrice)</span>
                </button>
              </div>

              {canTogglePeriodLock && (
                <button
                  type="button"
                  onClick={() => {
                    setLockError(null);
                    setLockModalOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors ${
                    isPeriodLocked
                      ? 'bg-amber-400/25 border-amber-200/50 hover:bg-amber-400/35'
                      : 'theme-header-chip'
                  }`}
                >
                  {isPeriodLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{isPeriodLocked ? 'Rouvrir période' : 'Clôturer période'}</span>
                </button>
              )}

              {proclamation && proclamation.totalStudents > 0 && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border theme-header-chip text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Exporter CSV</span>
                </button>
              )}
              <button
                type="button"
                onClick={handlePrint}
                disabled={!proclamation || proclamation.totalStudents === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl theme-nav-active text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                <span>{displayMode === 'council' ? 'Imprimer le Conseil' : 'Imprimer la proclamation'}</span>
              </button>
            </div>
          </div>

          {/* Class, Period, Threshold & Display Controls */}
          <div className="pt-3 border-t border-current/15 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold theme-header-subtext mb-1">
                Classe
              </label>
              <select
                value={effectiveClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-zinc-200 text-zinc-900 text-sm font-bold theme-input"
              >
                {orderedClasses.map((clsName) => (
                  <option key={clsName} value={clsName}>
                    {clsName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold theme-header-subtext mb-1">
                Période ({cycle})
              </label>
              <div className="flex flex-wrap gap-1.5">
                {validPeriods.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setSelectedPeriod(p)}
                    className={`flex-1 min-w-[90px] px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                      effectivePeriod === p
                        ? 'theme-nav-active border-transparent shadow-xs'
                        : 'theme-header-chip'
                    }`}
                  >
                    {getPeriodLabel(cycle, p)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="block text-[11px] font-semibold theme-header-subtext mb-1">
                Moyenne pour réussir
              </p>
              <div className="px-3 py-2 rounded-xl theme-header-chip border text-xs font-bold font-mono-nums">
                10,00 / 20 · De la 6ème en Tle
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold theme-header-subtext mb-1">
                {displayMode === 'council' ? 'Statut de la période' : 'Présentation'}
              </label>
              {displayMode === 'council' ? (
                <div className="px-3 py-2 rounded-xl theme-header-chip border text-xs font-semibold flex items-center gap-1.5">
                  {isPeriodLocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Clôturée par {currentPeriodLock?.lockedByName || 'Direction'}
                      </span>
                    </>
                  ) : (
                    <span>Période ouverte (saisie active)</span>
                  )}
                </div>
              ) : (
                <select
                  value={viewFilter}
                  onChange={(e) => setViewFilter(e.target.value as ProclamationFilter)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-zinc-200 text-zinc-900 text-xs font-bold theme-input"
                >
                  <option value="unified">Liste 1er → dernier (barre Admis / Échoués)</option>
                  <option value="split">Deux tableaux : Admis puis Échoués</option>
                  <option value="admitted">Admis / Réussis uniquement</option>
                  <option value="failed">Non admis / Échoués uniquement</option>
                </select>
              )}
            </div>
          </div>
        </div>

        {lockNotice && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {lockNotice}
            </span>
            <button type="button" onClick={() => setLockNotice(null)} className="font-bold hover:underline">
              Fermer
            </button>
          </div>
        )}

        {/* Proclamation Metrics Summary */}
        {proclamation && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white/95 border theme-border-soft rounded-2xl p-4 shadow-xs">
                <p className="text-[11px] font-semibold text-zinc-500">Effectif · Évalués</p>
                <p className="mt-1.5 text-xl font-extrabold text-zinc-900 font-mono-nums">
                  {proclamation.evaluatedCount}
                  <span className="text-sm font-normal text-zinc-400">
                    {' '}
                    / {proclamation.totalStudents}
                  </span>
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  {proclamation.unevaluatedCount > 0
                    ? `${proclamation.unevaluatedCount} sans note`
                    : 'Tous évalués'}
                </p>
              </div>

              <div className="bg-white/95 border border-emerald-200 rounded-2xl p-4 shadow-xs">
                <p className="text-[11px] font-semibold text-emerald-700">
                  Admis / Réussis (&ge; {proclamation.threshold.toFixed(2)})
                </p>
                <p className="mt-1.5 text-xl font-extrabold text-emerald-700 font-mono-nums">
                  {proclamation.admittedCount}{' '}
                  <span className="text-sm font-bold">
                    ({proclamation.passRatePct !== null
                      ? `${proclamation.passRatePct.toFixed(1)}%`
                      : '—'})
                  </span>
                </p>
                <p className="text-[11px] text-emerald-700/80 mt-0.5">
                  Taux de réussite
                </p>
              </div>

              <div className="bg-white/95 border border-rose-200 rounded-2xl p-4 shadow-xs">
                <p className="text-[11px] font-semibold text-rose-700">
                  Non admis / Échoués (&lt; {proclamation.threshold.toFixed(2)})
                </p>
                <p className="mt-1.5 text-xl font-extrabold text-rose-600 font-mono-nums">
                  {proclamation.failedCount}{' '}
                  <span className="text-sm font-bold">
                    ({proclamation.failRatePct !== null
                      ? `${proclamation.failRatePct.toFixed(1)}%`
                      : '—'})
                  </span>
                </p>
                <p className="text-[11px] text-rose-700/80 mt-0.5">
                  Taux d’échec
                </p>
              </div>

              <div className="bg-white/95 border theme-border-soft rounded-2xl p-4 shadow-xs">
                <p className="text-[11px] font-semibold text-zinc-500">Moyenne de classe</p>
                <p className="mt-1.5 text-xl font-extrabold theme-text-accent font-mono-nums">
                  {proclamation.classAverage !== null
                    ? `${proclamation.classAverage.toFixed(2)} /20`
                    : '—'}
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  {proclamation.periodLabel}
                </p>
              </div>

              <div className="bg-white/95 border theme-border-soft rounded-2xl p-4 shadow-xs col-span-2 lg:col-span-1">
                <p className="text-[11px] font-semibold text-zinc-500">Major · Extrêmes</p>
                <p className="mt-1.5 text-sm font-extrabold text-zinc-900 truncate">
                  {proclamation.rankedAll[0]
                    ? `${proclamation.rankedAll[0].student.nom} ${proclamation.rankedAll[0].student.prenoms}`
                    : 'En attente'}
                </p>
                <p className="text-[11px] text-zinc-500 font-mono-nums mt-0.5">
                  {proclamation.highestAverage !== null
                    ? `Max ${proclamation.highestAverage.toFixed(2)} · Min ${proclamation.lowestAverage?.toFixed(2)}`
                    : 'Aucune note'}
                </p>
              </div>
            </div>

            {/* Pass vs Fail Percentage Progress Bar */}
            {proclamation.evaluatedCount > 0 && proclamation.passRatePct !== null && (
              <div className="bg-white/95 border theme-border-soft rounded-2xl p-4 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-emerald-700 font-mono-nums">
                    Admis : {proclamation.admittedCount} ({proclamation.passRatePct.toFixed(1)}%)
                  </span>
                  <span className="text-rose-600 font-mono-nums">
                    Non admis : {proclamation.failedCount} ({proclamation.failRatePct?.toFixed(1)}%)
                  </span>
                </div>
                <div className="h-3 w-full rounded-full bg-rose-100 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${proclamation.passRatePct}%` }}
                  />
                  <div
                    className="h-full bg-rose-500 transition-all duration-300"
                    style={{ width: `${proclamation.failRatePct ?? 0}%` }}
                  />
                </div>
              </div>
            )}

            {/* Empty states or Display */}
            {proclamation.totalStudents === 0 ? (
              <div className="bg-white/95 border theme-border-soft rounded-2xl p-10 text-center space-y-2 shadow-xs">
                <Users className="w-9 h-9 mx-auto text-zinc-300" />
                <h2 className="text-sm font-bold text-zinc-900">
                  Aucun élève inscrit en {proclamation.classroomName}
                </h2>
                <p className="text-xs text-zinc-500">
                  Inscrivez des élèves dans cette classe pour générer la liste de proclamation.
                </p>
              </div>
            ) : displayMode === 'council' && councilMatrix ? (
              <CouncilMatrixSection matrix={councilMatrix} />
            ) : proclamation.evaluatedCount === 0 ? (
              <div className="bg-white/95 border theme-border-soft rounded-2xl p-10 text-center space-y-2 shadow-xs">
                <AlertCircle className="w-9 h-9 mx-auto text-amber-400" />
                <h2 className="text-sm font-bold text-zinc-900">
                  Aucune note saisie en {proclamation.classroomName} ({proclamation.periodLabel})
                </h2>
                <p className="text-xs text-zinc-500 max-w-md mx-auto">
                  Les {proclamation.totalStudents} élève(s) de la classe attendent la saisie des évaluations pour calculer le classement du 1er au dernier.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {viewFilter === 'unified' ? (
                  <ProclamationSectionTable
                    title={`Proclamation · ${proclamation.classroomName} (${proclamation.periodLabel})`}
                    subtitle={`${proclamation.evaluatedCount} élève(s) du 1er au dernier · Barre de séparation Admis (≥ ${proclamation.threshold.toFixed(2)}) / Non admis`}
                    rows={proclamation.rankedAll}
                    tone="neutral"
                    showThresholdDivider
                    threshold={proclamation.threshold}
                    admittedCount={proclamation.admittedCount}
                    failedCount={proclamation.failedCount}
                  />
                ) : (
                  <>
                    {(viewFilter === 'split' || viewFilter === 'admitted') && (
                      <ProclamationSectionTable
                        title={`Admis / Réussis · ${proclamation.admittedCount} élève(s) (${proclamation.passRatePct?.toFixed(1) ?? '0.0'}%)`}
                        subtitle={`Moyenne générale supérieure ou égale à ${proclamation.threshold.toFixed(2)} / 20`}
                        rows={proclamation.admitted}
                        tone="emerald"
                        emptyText="Aucun élève n’a atteint le seuil de réussite pour cette période."
                      />
                    )}
                    {(viewFilter === 'split' || viewFilter === 'failed') && (
                      <ProclamationSectionTable
                        title={`Non admis / Échoués · ${proclamation.failedCount} élève(s) (${proclamation.failRatePct?.toFixed(1) ?? '0.0'}%)`}
                        subtitle={`Moyenne générale inférieure à ${proclamation.threshold.toFixed(2)} / 20 (rang général conservé)`}
                        rows={proclamation.failed}
                        tone="rose"
                        emptyText="Félicitations ! 100% des élèves évalués ont réussi."
                      />
                    )}
                  </>
                )}

                {proclamation.unevaluatedCount > 0 && (
                  <div className="bg-white/95 border border-zinc-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-2">
                    <p className="text-xs font-bold text-zinc-700">
                      Élèves non encore évalués ({proclamation.unevaluatedCount})
                    </p>
                    <p className="text-xs text-zinc-500">
                      {proclamation.unevaluated
                        .map((s) => `${s.nom} ${s.prenoms} (${s.matricule})`)
                        .join(' · ')}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* School-Wide & Per-Class Success Rate (%) Analysis */}
            <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold theme-text-ink">
                    Analyse du taux de réussite (%) — École entière & Par classe
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Vue globale de l’établissement pour la période sélectionnée (seuil officiel 10,00 / 20). Cliquez sur une classe pour ouvrir sa proclamation.
                  </p>
                </div>
                <span className="inline-flex items-center px-3 py-1 rounded-xl theme-pill-soft border text-xs font-bold font-mono-nums shrink-0">
                  {schoolAnalytics.evaluatedCount} évalué(s) · {schoolAnalytics.totalClasses} classe(s)
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <p className="text-[11px] font-semibold text-emerald-700">
                    Taux de réussite école
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-emerald-700 font-mono-nums">
                    {schoolAnalytics.overallPassRatePct !== null
                      ? `${schoolAnalytics.overallPassRatePct.toFixed(1)}%`
                      : '—'}
                  </p>
                  <p className="text-[11px] text-emerald-700/80 font-mono-nums mt-0.5">
                    {schoolAnalytics.passedCount} admis · {schoolAnalytics.failedCount} non admis
                  </p>
                </div>

                <div className="rounded-2xl border theme-border-soft bg-zinc-50/60 p-4">
                  <p className="text-[11px] font-semibold text-zinc-500">
                    Moyenne générale école
                  </p>
                  <p className="mt-1 text-2xl font-extrabold theme-text-accent font-mono-nums">
                    {schoolAnalytics.overallAverage !== null
                      ? `${schoolAnalytics.overallAverage.toFixed(2)} /20`
                      : '—'}
                  </p>
                  <p className="text-[11px] text-zinc-500 font-mono-nums mt-0.5">
                    {schoolAnalytics.evaluatedCount} / {schoolAnalytics.totalActiveStudents} élève(s) évalués
                  </p>
                </div>

                {schoolAnalytics.cycleSummaries.map((cs) => (
                  <div key={cs.cycle} className="rounded-2xl border theme-border-soft bg-white p-4">
                    <p className="text-[11px] font-semibold text-zinc-500">
                      Réussite {cs.cycle} ({cs.classesCount} cl.)
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-zinc-900 font-mono-nums">
                      {cs.passRatePct !== null ? `${cs.passRatePct.toFixed(1)}%` : '—'}
                    </p>
                    <p className="text-[11px] text-zinc-500 font-mono-nums mt-0.5">
                      {cs.passedCount} / {cs.evaluatedCount} · Moy.{' '}
                      {cs.average !== null ? `${cs.average.toFixed(2)}` : '—'}
                    </p>
                  </div>
                ))}
              </div>

              {schoolAnalytics.evaluatedCount > 0 && schoolAnalytics.overallPassRatePct !== null && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold font-mono-nums">
                    <span className="text-emerald-700">
                      Admis école : {schoolAnalytics.passedCount} ({schoolAnalytics.overallPassRatePct.toFixed(1)}%)
                    </span>
                    <span className="text-rose-600">
                      Non admis école : {schoolAnalytics.failedCount} ({(100 - schoolAnalytics.overallPassRatePct).toFixed(1)}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-rose-100 overflow-hidden flex">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${schoolAnalytics.overallPassRatePct}%` }}
                    />
                    <div
                      className="h-full bg-rose-500 transition-all duration-300"
                      style={{ width: `${100 - schoolAnalytics.overallPassRatePct}%` }}
                    />
                  </div>
                </div>
              )}

              {schoolAnalytics.classComparisons.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 text-zinc-500 bg-zinc-50/60">
                        <th className="py-2.5 pl-3 pr-2 font-semibold">Classe</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Inscrits</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Évalués</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Admis</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Échoués</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Moyenne</th>
                        <th className="py-2.5 pl-2 pr-3 font-semibold text-right">% Réussite</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {schoolAnalytics.classComparisons.map((row) => {
                        const isSelected = row.name === effectiveClass;
                        return (
                          <tr
                            key={row.name}
                            onClick={() => setSelectedClass(row.name)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'theme-pill-soft' : 'hover:bg-zinc-50'
                            }`}
                          >
                            <td className="py-2.5 pl-3 pr-2 font-bold text-zinc-900 whitespace-nowrap">
                              {row.name}{' '}
                              <span className="text-[11px] font-normal text-zinc-500">({row.cycle})</span>
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono-nums">{row.totalStudents}</td>
                            <td className="py-2.5 px-2 text-right font-mono-nums">{row.evaluatedCount}</td>
                            <td className="py-2.5 px-2 text-right font-mono-nums font-semibold text-emerald-700">
                              {row.evaluatedCount > 0 ? row.passedCount : '—'}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono-nums font-semibold text-rose-600">
                              {row.evaluatedCount > 0 ? row.failedCount : '—'}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono-nums font-bold">
                              {row.average !== null ? `${row.average.toFixed(2)}/20` : '—'}
                            </td>
                            <td className="py-2.5 pl-2 pr-3 text-right font-mono-nums font-extrabold">
                              <span
                                className={
                                  row.passRatePct === null
                                    ? 'text-zinc-400'
                                    : row.passRatePct >= 50
                                    ? 'text-emerald-700'
                                    : 'text-rose-600'
                                }
                              >
                                {row.passRatePct !== null ? `${row.passRatePct.toFixed(1)}%` : '—'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Dedicated Ink-Friendly A4 Print Layout (Visible ONLY when printing) */}
      {proclamation && (
        <div className="hidden print:block print-only-container bg-white text-zinc-950 text-xs">
          {/* Official School Header */}
          <div className="border-b-2 border-zinc-900 pb-3 mb-4 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-lg font-extrabold uppercase tracking-tight">
                {school.schoolName}
              </h1>
              {school.motto && <p className="text-[11px] italic text-zinc-700">{school.motto}</p>}
              <p className="text-[11px] text-zinc-700 mt-0.5">
                {[school.address, school.city, school.phone].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm font-extrabold uppercase">
                {displayMode === 'council'
                  ? 'PROCÈS-VERBAL DU CONSEIL DE CLASSE'
                  : 'PROCÈS-VERBAL DE PROCLAMATION'}
              </p>
              <p className="text-[11px] font-semibold">
                Année scolaire : {school.academicYear}
              </p>
              <p className="text-[11px]">
                Classe : <strong>{proclamation.classroomName}</strong> · {proclamation.periodLabel}
              </p>
              {activeClassroomObj?.headTeacher && (
                <p className="text-[11px]">Titulaire : {activeClassroomObj.headTeacher}</p>
              )}
            </div>
          </div>

          {/* Summary Box */}
          <div className="grid grid-cols-4 gap-2 border border-zinc-400 rounded-md p-2.5 mb-4 bg-zinc-50 text-[11px]">
            <div>
              <span className="text-zinc-600 block">Effectif / Évalués</span>
              <strong className="font-mono-nums text-xs">
                {proclamation.evaluatedCount} / {proclamation.totalStudents}
              </strong>
            </div>
            <div>
              <span className="text-zinc-600 block">
                Admis (&ge; {proclamation.threshold.toFixed(2)})
              </span>
              <strong className="font-mono-nums text-xs">
                {proclamation.admittedCount} (
                {proclamation.passRatePct !== null
                  ? `${proclamation.passRatePct.toFixed(1)}%`
                  : '—'}
                )
              </strong>
            </div>
            <div>
              <span className="text-zinc-600 block">
                Non admis (&lt; {proclamation.threshold.toFixed(2)})
              </span>
              <strong className="font-mono-nums text-xs">
                {proclamation.failedCount} (
                {proclamation.failRatePct !== null
                  ? `${proclamation.failRatePct.toFixed(1)}%`
                  : '—'}
                )
              </strong>
            </div>
            <div>
              <span className="text-zinc-600 block">Moyenne de classe</span>
              <strong className="font-mono-nums text-xs">
                {proclamation.classAverage !== null
                  ? `${proclamation.classAverage.toFixed(2)} / 20`
                  : '—'}
              </strong>
            </div>
          </div>

          {/* Print Tables */}
          {displayMode === 'council' && councilMatrix ? (
            <PrintCouncilMatrixTable matrix={councilMatrix} />
          ) : proclamation.evaluatedCount === 0 ? (
            <p className="py-6 text-center text-xs border border-zinc-300">
              Aucune note saisie pour {proclamation.classroomName} ({proclamation.periodLabel}).
            </p>
          ) : viewFilter === 'unified' ? (
            <PrintProclamationTable
              title="LISTE GÉNÉRALE CLASSÉE (DU 1ER AU DERNIER)"
              rows={proclamation.rankedAll}
              showThresholdDivider
              threshold={proclamation.threshold}
              admittedCount={proclamation.admittedCount}
              failedCount={proclamation.failedCount}
            />
          ) : (
            <div className="space-y-4">
              {(viewFilter === 'split' || viewFilter === 'admitted') && (
                <PrintProclamationTable
                  title={`1. ÉLÈVES ADMIS / RÉUSSIS — ${proclamation.admittedCount} (${proclamation.passRatePct?.toFixed(1) ?? '0.0'}%)`}
                  rows={proclamation.admitted}
                />
              )}
              {(viewFilter === 'split' || viewFilter === 'failed') && (
                <PrintProclamationTable
                  title={`2. ÉLÈVES NON ADMIS / ÉCHOUÉS — ${proclamation.failedCount} (${proclamation.failRatePct?.toFixed(1) ?? '0.0'}%)`}
                  rows={proclamation.failed}
                />
              )}
            </div>
          )}

          {displayMode === 'proclamation' && proclamation.unevaluatedCount > 0 && (
            <p className="mt-3 text-[10px] text-zinc-700">
              <strong>Non évalués ({proclamation.unevaluatedCount}) :</strong>{' '}
              {proclamation.unevaluated.map((s) => `${s.nom} ${s.prenoms}`).join(', ')}
            </p>
          )}

          {/* Signature Footer */}
          <div className="mt-8 pt-4 border-t border-zinc-400 grid grid-cols-3 gap-4 text-[11px]">
            <div>
              <p className="font-bold">Le Professeur Titulaire</p>
              <p className="text-zinc-600 mt-10">
                {activeClassroomObj?.headTeacher || '________________________'}
              </p>
            </div>
            <div className="text-center">
              <p className="font-bold">Le Censeur / Direction des Études</p>
              <p className="text-zinc-600 mt-10">________________________</p>
            </div>
            <div className="text-right">
              <p className="font-bold">
                Fait à {school.city || '________'}, le{' '}
                {new Date().toLocaleDateString('fr-FR')}
              </p>
              <p className="font-bold mt-1">Le Directeur · {school.adminName}</p>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={lockModalOpen}
        title={
          isPeriodLocked
            ? `Rouvrir la période ${getPeriodLabel(cycle, effectivePeriod)} (${cycle}) ?`
            : `Clôturer et verrouiller ${getPeriodLabel(cycle, effectivePeriod)} (${cycle}) ?`
        }
        description={
          isPeriodLocked
            ? 'Les enseignants du cycle concerné pourront de nouveau saisir ou modifier les notes de cette période.'
            : 'Les enseignants ne pourront plus modifier les notes ni les remarques de cette période. Seuls le Directeur et le Censeur conservent un droit de supervision.'
        }
        confirmLabel={isPeriodLocked ? 'Rouvrir la période' : 'Clôturer la période'}
        tone={isPeriodLocked ? 'violet' : 'warning'}
        loading={togglingLock}
        error={lockError}
        onCancel={() => !togglingLock && setLockModalOpen(false)}
        onConfirm={handleConfirmTogglePeriodLock}
      />
    </div>
  );
}

function ProclamationSectionTable({
  title,
  subtitle,
  rows,
  tone,
  emptyText,
  showThresholdDivider = false,
  threshold = OFFICIAL_PASS_THRESHOLD,
  admittedCount = 0,
  failedCount = 0,
}: {
  title: string;
  subtitle: string;
  rows: ProclamationStudentRow[];
  tone: 'emerald' | 'rose' | 'neutral';
  emptyText?: string;
  showThresholdDivider?: boolean;
  threshold?: number;
  admittedCount?: number;
  failedCount?: number;
}) {
  const headerAccent =
    tone === 'emerald'
      ? 'text-emerald-800 bg-emerald-50/70 border-emerald-200'
      : tone === 'rose'
      ? 'text-rose-800 bg-rose-50/70 border-rose-200'
      : 'theme-text-ink bg-zinc-50 border-zinc-200';

  const firstFailedIndex = showThresholdDivider ? rows.findIndex((r) => !r.passed) : -1;

  return (
    <div className="bg-white/95 border theme-border-soft rounded-2xl overflow-hidden shadow-xs">
      <div className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${headerAccent}`}>
        <div className="flex items-center gap-2.5">
          {tone === 'emerald' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : tone === 'rose' ? (
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : (
            <Trophy className="w-4 h-4 theme-text-accent shrink-0" />
          )}
          <div>
            <h2 className="text-sm font-extrabold">{title}</h2>
            <p className="text-[11px] opacity-85">{subtitle}</p>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="p-6 text-center text-xs text-zinc-500">
          {emptyText || 'Aucun élève dans cette catégorie.'}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/60 text-zinc-500">
                <th className="py-2.5 pl-5 pr-3 font-semibold w-20">Rang</th>
                <th className="py-2.5 px-3 font-semibold">Matricule</th>
                <th className="py-2.5 px-3 font-semibold">Nom & Prénoms</th>
                <th className="py-2.5 px-2 font-semibold text-center">Sexe</th>
                <th className="py-2.5 px-3 font-semibold text-right">Moyenne /20</th>
                <th className="py-2.5 px-3 font-semibold">Mention</th>
                <th className="py-2.5 pl-3 pr-5 font-semibold text-right">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((row, idx) => (
                <React.Fragment key={row.student.id}>
                  {showThresholdDivider && firstFailedIndex === idx && (
                    <tr className="bg-zinc-900 text-white">
                      <td colSpan={7} className="py-2 px-5 border-y-2 border-zinc-900">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider">
                          <span className="text-emerald-300">
                            ▲ Admis / Réussis ({admittedCount}) — Moyenne ≥ {threshold.toFixed(2)} / 20
                          </span>
                          <span className="text-rose-300">
                            ▼ Non admis / Échoués ({failedCount}) — Moyenne &lt; {threshold.toFixed(2)} / 20
                          </span>
                        </div>
                      </td>
                    </tr>
                  )}
                  <tr className="hover:bg-zinc-50/70">
                    <td className="py-2.5 pl-5 pr-3 font-extrabold font-mono-nums text-zinc-900 whitespace-nowrap">
                      {row.rankLabel}
                    </td>
                    <td className="py-2.5 px-3 font-mono-nums text-zinc-500 whitespace-nowrap">
                      {row.student.matricule}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-zinc-900">
                      {row.student.nom} {row.student.prenoms}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono-nums text-zinc-600">
                      {row.student.sexe}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-nums font-extrabold whitespace-nowrap ${
                        row.passed ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {row.average.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-600">{row.mention}</td>
                    <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          row.passed ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {row.passed ? 'Admis' : 'Non admis'}
                      </span>
                    </td>
                  </tr>
                </React.Fragment>
              ))}
              {showThresholdDivider && firstFailedIndex === -1 && rows.length > 0 && (
                <tr className="bg-emerald-900 text-white">
                  <td colSpan={7} className="py-2 px-5 text-[11px] font-extrabold uppercase tracking-wider text-center">
                    100% Admis ({admittedCount} / {rows.length}) — Tous au-dessus de {threshold.toFixed(2)} / 20
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PrintProclamationTable({
  title,
  rows,
  showThresholdDivider = false,
  threshold = OFFICIAL_PASS_THRESHOLD,
  admittedCount = 0,
  failedCount = 0,
}: {
  title: string;
  rows: ProclamationStudentRow[];
  showThresholdDivider?: boolean;
  threshold?: number;
  admittedCount?: number;
  failedCount?: number;
}) {
  const firstFailedIndex = showThresholdDivider ? rows.findIndex((r) => !r.passed) : -1;

  return (
    <div>
      <h2 className="text-xs font-extrabold uppercase tracking-wide border-b border-zinc-800 pb-1 mb-1.5">
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="py-2 text-[11px] text-zinc-600 italic">Aucun élève.</p>
      ) : (
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-zinc-100">
              <th className="border border-zinc-400 px-2 py-1 text-left w-16">Rang</th>
              <th className="border border-zinc-400 px-2 py-1 text-left w-24">Matricule</th>
              <th className="border border-zinc-400 px-2 py-1 text-left">Nom & Prénoms</th>
              <th className="border border-zinc-400 px-1.5 py-1 text-center w-10">Sexe</th>
              <th className="border border-zinc-400 px-2 py-1 text-right w-20">Moy. /20</th>
              <th className="border border-zinc-400 px-2 py-1 text-left">Mention</th>
              <th className="border border-zinc-400 px-2 py-1 text-center w-24">Décision</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <React.Fragment key={row.student.id}>
                {showThresholdDivider && firstFailedIndex === idx && (
                  <tr>
                    <td
                      colSpan={7}
                      className="border-y-2 border-zinc-950 bg-zinc-200 px-2 py-1 text-center text-[10px] font-extrabold uppercase tracking-wide"
                    >
                      BARRE DE PASSAGE ({threshold.toFixed(2)}/20) — CI-DESSUS : ADMIS ({admittedCount}) | CI-DESSOUS : ÉCHOUÉS ({failedCount})
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="border border-zinc-300 px-2 py-1 font-bold font-mono-nums">
                    {row.rankLabel}
                  </td>
                  <td className="border border-zinc-300 px-2 py-1 font-mono-nums">
                    {row.student.matricule}
                  </td>
                  <td className="border border-zinc-300 px-2 py-1 font-semibold">
                    {row.student.nom} {row.student.prenoms}
                  </td>
                  <td className="border border-zinc-300 px-1.5 py-1 text-center">
                    {row.student.sexe}
                  </td>
                  <td className="border border-zinc-300 px-2 py-1 text-right font-bold font-mono-nums">
                    {row.average.toFixed(2)}
                  </td>
                  <td className="border border-zinc-300 px-2 py-1">{row.mention}</td>
                  <td className="border border-zinc-300 px-2 py-1 text-center font-bold">
                    {row.passed ? 'ADMIS' : 'ÉCHOUÉ'}
                  </td>
                </tr>
              </React.Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function CouncilMatrixSection({ matrix }: { matrix: ClassCouncilMatrixResult }) {
  return (
    <div className="bg-white/95 border theme-border-soft rounded-2xl overflow-hidden shadow-xs">
      <div className="px-5 py-3.5 border-b theme-border-soft theme-pill-soft flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Table2 className="w-4 h-4 theme-text-accent shrink-0" />
          <div>
            <h2 className="text-sm font-extrabold theme-text-ink">
              Matrice du Conseil de classe · {matrix.classroomName} ({matrix.periodLabel})
            </h2>
            <p className="text-[11px] text-zinc-600">
              Notes par matière (Moy. /20), absences (h), retards comptabilisés et moyenne générale pondérée.
            </p>
          </div>
        </div>
        <span className="text-xs font-mono-nums font-bold text-zinc-700">
          {matrix.rows.length} élève(s) · {matrix.subjects.length} matière(s)
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[11px] text-left border-collapse">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
              <th className="py-2.5 pl-4 pr-2 font-bold whitespace-nowrap">Rang</th>
              <th className="py-2.5 px-2 font-bold whitespace-nowrap min-w-[155px]">
                Élève
              </th>
              {matrix.subjects.map((sub) => (
                <th
                  key={sub.id}
                  title={`${sub.name} (Coef ${sub.coef}${sub.facultatif ? ' · Facultatif' : ''})`}
                  className="py-2 px-1.5 text-center font-bold whitespace-nowrap"
                >
                  <div>{shortenSubjectHeader(sub.name)}</div>
                  <div className="text-[9px] font-mono-nums text-zinc-400">
                    c{sub.coef}{sub.facultatif ? ' · Fac.' : ''}
                  </div>
                </th>
              ))}
              <th className="py-2.5 px-2 text-center font-bold whitespace-nowrap">Abs. (h)</th>
              <th className="py-2.5 px-2 text-center font-bold whitespace-nowrap">Retards</th>
              <th className="py-2.5 px-2 text-right font-bold whitespace-nowrap theme-pill-soft">
                Moy. /20
              </th>
              <th className="py-2.5 pl-2 pr-4 font-bold whitespace-nowrap">Décision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {matrix.rows.map((row) => (
              <tr key={row.student.id} className="hover:bg-zinc-50/80">
                <td className="py-2 pl-4 pr-2 font-extrabold font-mono-nums text-zinc-900 whitespace-nowrap">
                  {row.rankLabel}
                </td>
                <td className="py-2 px-2 font-bold text-zinc-900 whitespace-nowrap">
                  {row.student.nom} {row.student.prenoms}
                </td>
                {matrix.subjects.map((sub) => {
                  const score = row.subjectScores[sub.id];
                  return (
                    <td
                      key={sub.id}
                      className={`py-2 px-1.5 text-center font-mono-nums ${
                        score === null || score === undefined
                          ? 'text-zinc-300'
                          : score >= 10
                          ? 'text-zinc-800 font-semibold'
                          : 'text-rose-600 font-semibold'
                      }`}
                    >
                      {score !== null && score !== undefined ? score.toFixed(1) : '—'}
                    </td>
                  );
                })}
                <td className="py-2 px-2 text-center font-mono-nums text-zinc-700">
                  {row.absenceHours}h
                </td>
                <td className="py-2 px-2 text-center font-mono-nums text-zinc-700">
                  {row.retardCount}
                </td>
                <td
                  className={`py-2 px-2 text-right font-mono-nums font-extrabold whitespace-nowrap ${
                    row.passed === null
                      ? 'text-zinc-400'
                      : row.passed
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                  }`}
                >
                  {row.average !== null ? row.average.toFixed(2) : '—'}
                </td>
                <td className="py-2 pl-2 pr-4 text-zinc-700 whitespace-nowrap">
                  {row.decision}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-zinc-200 bg-zinc-50/90 font-bold">
              <td colSpan={2} className="py-2.5 pl-4 pr-2 text-zinc-800">
                Moyenne de classe
              </td>
              {matrix.subjects.map((sub) => {
                const subAvg = matrix.subjectClassAverages[sub.id];
                return (
                  <td
                    key={sub.id}
                    className="py-2.5 px-1.5 text-center font-mono-nums theme-text-ink"
                  >
                    {subAvg !== null && subAvg !== undefined ? subAvg.toFixed(2) : '—'}
                  </td>
                );
              })}
              <td colSpan={2} />
              <td className="py-2.5 px-2 text-right font-mono-nums theme-text-accent">
                {matrix.classAverage !== null ? matrix.classAverage.toFixed(2) : '—'}
              </td>
              <td className="py-2.5 pl-2 pr-4 text-zinc-600">
                {matrix.admittedCount} admis · {matrix.failedCount} éch.
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function PrintCouncilMatrixTable({ matrix }: { matrix: ClassCouncilMatrixResult }) {
  return (
    <div>
      <h2 className="text-xs font-extrabold uppercase tracking-wide border-b border-zinc-800 pb-1 mb-2">
        SYNTHÈSE COMPLÈTE DU CONSEIL DE CLASSE — {matrix.classroomName} ({matrix.periodLabel})
      </h2>
      <table className="w-full border-collapse text-[9.5px]">
        <thead>
          <tr className="bg-zinc-100">
            <th className="border border-zinc-400 px-1.5 py-1 text-left">Rang</th>
            <th className="border border-zinc-400 px-1.5 py-1 text-left">Nom & Prénoms</th>
            {matrix.subjects.map((sub) => (
              <th key={sub.id} className="border border-zinc-400 px-1 py-1 text-center">
                {shortenSubjectHeader(sub.name)}
                <br />
                <span className="font-normal text-zinc-600">
                  c{sub.coef}{sub.facultatif ? '·Fac' : ''}
                </span>
              </th>
            ))}
            <th className="border border-zinc-400 px-1 py-1 text-center">Abs</th>
            <th className="border border-zinc-400 px-1 py-1 text-center">Ret</th>
            <th className="border border-zinc-400 px-1.5 py-1 text-right">Moy</th>
            <th className="border border-zinc-400 px-1.5 py-1 text-left">Décision</th>
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map((row) => (
            <tr key={row.student.id}>
              <td className="border border-zinc-300 px-1.5 py-1 font-bold font-mono-nums">
                {row.rankLabel}
              </td>
              <td className="border border-zinc-300 px-1.5 py-1 font-semibold">
                {row.student.nom} {row.student.prenoms}
              </td>
              {matrix.subjects.map((sub) => {
                const score = row.subjectScores[sub.id];
                return (
                  <td key={sub.id} className="border border-zinc-300 px-1 py-1 text-center font-mono-nums">
                    {score !== null && score !== undefined ? score.toFixed(1) : '—'}
                  </td>
                );
              })}
              <td className="border border-zinc-300 px-1 py-1 text-center font-mono-nums">
                {row.absenceHours}h
              </td>
              <td className="border border-zinc-300 px-1 py-1 text-center font-mono-nums">
                {row.retardCount}
              </td>
              <td className="border border-zinc-300 px-1.5 py-1 text-right font-bold font-mono-nums">
                {row.average !== null ? row.average.toFixed(2) : '—'}
              </td>
              <td className="border border-zinc-300 px-1.5 py-1">{row.decision}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-zinc-100 font-bold">
            <td colSpan={2} className="border border-zinc-400 px-1.5 py-1">
              Moyenne de classe
            </td>
            {matrix.subjects.map((sub) => {
              const subAvg = matrix.subjectClassAverages[sub.id];
              return (
                <td key={sub.id} className="border border-zinc-400 px-1 py-1 text-center font-mono-nums">
                  {subAvg !== null && subAvg !== undefined ? subAvg.toFixed(2) : '—'}
                </td>
              );
            })}
            <td colSpan={2} className="border border-zinc-400 px-1 py-1" />
            <td className="border border-zinc-400 px-1.5 py-1 text-right font-mono-nums">
              {matrix.classAverage !== null ? matrix.classAverage.toFixed(2) : '—'}
            </td>
            <td className="border border-zinc-400 px-1.5 py-1">
              {matrix.admittedCount} admis / {matrix.failedCount} éch.
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
