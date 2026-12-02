import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Building2,
  GraduationCap,
  Layers,
  Search,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import {
  Classroom,
  GradeRecord,
  SchoolProfile,
  Student,
  Subject,
  compareClassNames,
  getCycleForClass,
  getPeriodLabel,
  getPeriodsForCycle,
} from '../types/school.ts';
import {
  computeClassAnalytics,
  computeSchoolAnalytics,
  computeStudentAnalytics,
  getAllOrderedClassNames,
} from '../lib/academicAnalytics.ts';
import {
  ComparisonBarChart,
  PassRateRing,
  ProgressionChart,
} from './AnalyticsCharts.tsx';

type StatsLevel = 'school' | 'class' | 'student';

const OFFICIAL_PASS_THRESHOLD = 10;

interface StatisticsViewProps {
  school?: SchoolProfile;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  onSelectClass?: (classe: string) => void;
  onOpenProclamation?: (classe?: string, trimester?: 1 | 2 | 3) => void;
}

export function StatisticsView({
  school,
  classrooms,
  students,
  subjects,
  grades,
  onSelectClass,
  onOpenProclamation,
}: StatisticsViewProps) {
  const [level, setLevel] = useState<StatsLevel>('school');
  const [selectedPeriod, setSelectedPeriod] = useState<1 | 2 | 3>(1);
  const threshold = OFFICIAL_PASS_THRESHOLD;

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'actif'),
    [students]
  );

  const orderedClasses = useMemo(
    () => getAllOrderedClassNames(classrooms, activeStudents),
    [classrooms, activeStudents]
  );

  const [selectedClass, setSelectedClass] = useState<string>('');
  const effectiveClass = useMemo(() => {
    if (selectedClass && orderedClasses.includes(selectedClass)) return selectedClass;
    return orderedClasses[0] ?? '';
  }, [selectedClass, orderedClasses]);

  const [studentClassFilter, setStudentClassFilter] = useState<string>('ALL');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  const deferredStudentSearch = useDeferredValue(studentSearch);
  const filteredStudents = useMemo(() => {
    const q = deferredStudentSearch.trim().toLowerCase();
    return [...activeStudents]
      .filter((s) => (studentClassFilter === 'ALL' ? true : s.classe === studentClassFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          `${s.nom} ${s.prenoms}`.toLowerCase().includes(q) ||
          s.matricule.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          compareClassNames(a.classe, b.classe) ||
          `${a.nom} ${a.prenoms}`.localeCompare(`${b.nom} ${b.prenoms}`, 'fr')
      );
  }, [activeStudents, studentClassFilter, deferredStudentSearch]);

  const effectiveStudent = useMemo(() => {
    if (selectedStudentId) {
      const found = filteredStudents.find((s) => s.id === selectedStudentId);
      if (found) return found;
    }
    return filteredStudents[0] ?? null;
  }, [filteredStudents, selectedStudentId]);

  const schoolAnalytics = useMemo(
    () =>
      computeSchoolAnalytics({
        selectedPeriod,
        threshold,
        classrooms,
        students: activeStudents,
        subjects,
        grades,
      }),
    [selectedPeriod, threshold, classrooms, activeStudents, subjects, grades]
  );

  const classAnalytics = useMemo(() => {
    if (!effectiveClass) return null;
    return computeClassAnalytics({
      classroomName: effectiveClass,
      selectedPeriod,
      threshold,
      classrooms,
      students: activeStudents,
      subjects,
      grades,
    });
  }, [effectiveClass, selectedPeriod, threshold, classrooms, activeStudents, subjects, grades]);

  const studentAnalytics = useMemo(() => {
    if (!effectiveStudent) return null;
    return computeStudentAnalytics({
      student: effectiveStudent,
      selectedPeriod,
      threshold,
      classrooms,
      students: activeStudents,
      subjects,
      grades,
    });
  }, [effectiveStudent, selectedPeriod, threshold, classrooms, activeStudents, subjects, grades]);

  const boysCount = activeStudents.filter((s) => s.sexe === 'M').length;
  const girlsCount = activeStudents.filter((s) => s.sexe === 'F').length;

  const classCycle = effectiveClass ? getCycleForClass(effectiveClass, classrooms) : 'Collège';
  const classValidPeriods = getPeriodsForCycle(classCycle);

  return (
    <div className="space-y-6">
      {/* Header & 3-Level Switcher */}
      <div className="rounded-2xl theme-surface-header p-5 sm:p-6 shadow-md border space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold theme-header-subtext">
              <BarChart3 className="w-4 h-4" />
              <span>
                Suivi académique & Statistiques · {school?.schoolName || 'Établissement'}
                {school?.academicYear ? ` · ${school.academicYear}` : ''}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1">
              Panel de Suivi, Évolution & Pourcentages
            </h1>
            <p className="text-xs theme-header-subtext mt-0.5">
              Analysez les résultats et la progression en graphes par élève, par classe et sur l’école entière.
            </p>
          </div>

          {/* Interactive Level Tabs */}
          <div className="inline-flex p-1 rounded-2xl theme-header-chip border gap-1 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setLevel('school')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                level === 'school'
                  ? 'theme-nav-active shadow-xs'
                  : 'theme-nav-inactive'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>École entière</span>
            </button>
            <button
              type="button"
              onClick={() => setLevel('class')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                level === 'class'
                  ? 'theme-nav-active shadow-xs'
                  : 'theme-nav-inactive'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Par classe</span>
            </button>
            <button
              type="button"
              onClick={() => setLevel('student')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                level === 'student'
                  ? 'theme-nav-active shadow-xs'
                  : 'theme-nav-inactive'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Par élève</span>
            </button>
          </div>
        </div>

        {/* Shared Threshold & Period Filter Bar */}
        <div className="pt-3 border-t border-current/15 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold theme-header-subtext">Période :</span>
            {(level === 'class' ? classValidPeriods : ([1, 2, 3] as const)).map((p) => {
              const activeP =
                level === 'class' && !classValidPeriods.includes(selectedPeriod)
                  ? classValidPeriods[classValidPeriods.length - 1]
                  : selectedPeriod;
              const label =
                level === 'class'
                  ? getPeriodLabel(classCycle, p)
                  : p === 1
                  ? 'Période 1 (T1 / S1)'
                  : p === 2
                  ? 'Période 2 (T2 / S2)'
                  : 'Période 3 (T3 Collège)';
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setSelectedPeriod(p)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    activeP === p
                      ? 'theme-nav-active border-transparent shadow-xs'
                      : 'theme-header-chip'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold theme-header-subtext">
              Moyenne pour réussir : <strong className="font-mono-nums">10,00 / 20</strong> (de la 6ème en Tle)
            </span>
            {onOpenProclamation && (
              <button
                type="button"
                onClick={() =>
                  onOpenProclamation(
                    level === 'class' && effectiveClass ? effectiveClass : undefined,
                    selectedPeriod
                  )
                }
                className="ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl theme-nav-active text-xs font-bold shadow-xs"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>Ouvrir Proclamation</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty State when school has 0 students */}
      {activeStudents.length === 0 && (
        <div className="bg-white/95 border theme-border-soft rounded-2xl p-10 text-center space-y-2 shadow-xs">
          <Users className="w-10 h-10 mx-auto text-zinc-300" />
          <h2 className="text-base font-bold text-zinc-900">
            Aucun élève inscrit pour le moment
          </h2>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Dès que des élèves seront inscrits et que les premières notes seront saisies dans les classes, les courbes d’évolution, taux de réussite (%) et comparatifs apparaîtront automatiquement ici.
          </p>
        </div>
      )}

      {/* ==================== LEVEL 1 : ÉCOLE ENTIÈRE ==================== */}
      {level === 'school' && activeStudents.length > 0 && (
        <div className="space-y-6">
          {/* Global KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
              <p className="text-xs font-semibold text-zinc-500">Effectif actif</p>
              <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-zinc-900 font-mono-nums">
                {schoolAnalytics.totalActiveStudents}
              </p>
              <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                {boysCount} G · {girlsCount} F · {schoolAnalytics.totalClasses} classe(s)
              </p>
            </div>

            <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
              <p className="text-xs font-semibold text-zinc-500">Moyenne générale école</p>
              <p className="mt-2 text-2xl sm:text-3xl font-extrabold theme-text-accent font-mono-nums">
                {schoolAnalytics.overallAverage !== null
                  ? `${schoolAnalytics.overallAverage.toFixed(2)}`
                  : '—'}
                {schoolAnalytics.overallAverage !== null && (
                  <span className="text-sm font-medium text-zinc-400"> /20</span>
                )}
              </p>
              <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                {schoolAnalytics.evaluatedCount} élève(s) évalué(s)
              </p>
            </div>

            <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
              <p className="text-xs font-semibold text-zinc-500">
                Taux de réussite (&ge; {threshold}/20)
              </p>
              <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-emerald-700 font-mono-nums">
                {schoolAnalytics.overallPassRatePct !== null
                  ? `${schoolAnalytics.overallPassRatePct.toFixed(1)}%`
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                {schoolAnalytics.evaluatedCount > 0
                  ? `${schoolAnalytics.passedCount} admis · ${schoolAnalytics.failedCount} non admis`
                  : 'En attente de notes'}
              </p>
            </div>

            <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
              <p className="text-xs font-semibold text-zinc-500">Notes enregistrées</p>
              <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-zinc-900 font-mono-nums">
                {grades.length}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Toutes périodes & matières
              </p>
            </div>
          </div>

          {/* Evolution Curve + Global Donut & Cycles */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 theme-text-accent" />
                    Évolution globale de l’établissement par période
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Moyenne générale (/20) et taux de réussite (%) sur les périodes de l’année
                  </p>
                </div>
              </div>

              <ProgressionChart
                points={schoolAnalytics.periodSeries.map((pt) => ({
                  key: String(pt.period),
                  label: pt.label,
                  shortLabel: pt.shortLabel,
                  primaryValue: pt.average,
                  secondaryValue: pt.passRatePct,
                }))}
                primaryLabel="Moyenne école"
                secondaryLabel="Taux de réussite"
                secondaryIsPercent
                threshold={threshold}
                emptyMessage="Aucune note n’est encore saisie dans l’établissement pour tracer la courbe globale."
              />
            </div>

            <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
              <div>
                <h2 className="text-sm font-bold text-zinc-900">
                  Répartition Réussite / Échec
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Période {selectedPeriod} · Seuil {threshold}/20
                </p>
              </div>

              <PassRateRing
                passRatePct={schoolAnalytics.overallPassRatePct}
                passedCount={schoolAnalytics.passedCount}
                evaluatedCount={schoolAnalytics.evaluatedCount}
                label="Taux global de réussite"
              />

              <div className="pt-4 border-t border-zinc-100 space-y-3">
                <p className="text-xs font-bold text-zinc-700">Comparatif par cycle</p>
                {schoolAnalytics.cycleSummaries.map((cs) => (
                  <div
                    key={cs.cycle}
                    className="rounded-xl bg-zinc-50 border border-zinc-100 p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-zinc-900">{cs.cycle}</p>
                      <p className="text-[11px] text-zinc-500 font-mono-nums">
                        {cs.classesCount} classe(s) · {cs.totalStudents} élève(s)
                      </p>
                    </div>
                    <div className="text-right font-mono-nums">
                      <p className="font-extrabold theme-text-ink">
                        {cs.average !== null ? `${cs.average.toFixed(2)}/20` : '—'}
                      </p>
                      <p className="text-[11px] font-semibold text-emerald-700">
                        {cs.passRatePct !== null ? `${cs.passRatePct.toFixed(1)}% réussite` : 'Aucune note'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Class Comparison Bar Chart */}
          <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-zinc-900">
                  Comparaison des classes (Moyenne & Taux de réussite %)
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Cliquez sur une classe pour afficher son analyse détaillée
                </p>
              </div>
            </div>

            <ComparisonBarChart
              items={schoolAnalytics.classComparisons.map((c) => ({
                id: c.name,
                label: c.name,
                sublabel: `${c.cycle} · ${c.evaluatedCount}/${c.totalStudents} évalué(s)`,
                average: c.average,
                passRatePct: c.passRatePct,
              }))}
              threshold={threshold}
              primaryLegend="Moyenne de classe (/20)"
              emptyMessage="Les notes des classes apparaîtront ici dès qu’elles seront saisies."
              onSelectItem={(clsName) => {
                setSelectedClass(clsName);
                setLevel('class');
              }}
            />

            {/* Structured Summary Table */}
            {schoolAnalytics.classComparisons.length > 0 && (
              <div className="overflow-x-auto pt-2">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500">
                      <th className="py-2.5 pr-3 font-semibold">Classe</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Inscrits</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Évalués</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Admis</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Échoués</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Moyenne</th>
                      <th className="py-2.5 px-2 font-semibold text-right">% Réussite</th>
                      <th className="py-2.5 px-2 font-semibold">Major de classe</th>
                      <th className="py-2.5 pl-2 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {schoolAnalytics.classComparisons.map((c) => (
                      <tr key={c.name} className="hover:bg-zinc-50/80">
                        <td className="py-2.5 pr-3 font-bold text-zinc-900 whitespace-nowrap">
                          {c.name}{' '}
                          <span className="text-[11px] font-normal text-zinc-500">({c.cycle})</span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-nums">{c.totalStudents}</td>
                        <td className="py-2.5 px-2 text-right font-mono-nums">{c.evaluatedCount}</td>
                        <td className="py-2.5 px-2 text-right font-mono-nums text-emerald-700 font-semibold">
                          {c.evaluatedCount > 0 ? c.passedCount : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-nums text-rose-600 font-semibold">
                          {c.evaluatedCount > 0 ? c.failedCount : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-nums font-bold">
                          {c.average !== null ? `${c.average.toFixed(2)}/20` : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-nums font-bold">
                          {c.passRatePct !== null ? `${c.passRatePct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-zinc-700 truncate max-w-[180px]">
                          {c.majorName
                            ? `${c.majorName} (${c.majorAverage?.toFixed(2)})`
                            : 'En attente'}
                        </td>
                        <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedClass(c.name);
                                setLevel('class');
                              }}
                              className="text-[11px] font-bold theme-text-accent hover:underline"
                            >
                              Analyser
                            </button>
                            {onOpenProclamation && (
                              <button
                                type="button"
                                onClick={() => onOpenProclamation(c.name, selectedPeriod)}
                                className="text-[11px] font-bold text-zinc-700 hover:underline"
                              >
                                Proclamation
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== LEVEL 2 : PAR CLASSE ==================== */}
      {level === 'class' && activeStudents.length > 0 && (
        <div className="space-y-6">
          <div className="bg-white/95 border theme-border-soft rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-bold text-zinc-700" htmlFor="stats-class-select">
                Classe analysée :
              </label>
              <select
                id="stats-class-select"
                value={effectiveClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-zinc-200 bg-white text-sm font-bold text-zinc-900 theme-input"
              >
                {orderedClasses.map((clsName) => (
                  <option key={clsName} value={clsName}>
                    {clsName}
                  </option>
                ))}
              </select>
              {classAnalytics && (
                <span className="text-xs text-zinc-500 font-mono-nums">
                  {classAnalytics.cycle} · {classAnalytics.selectedProclamation.totalStudents} inscrit(s)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenProclamation && effectiveClass && (
                <button
                  type="button"
                  onClick={() => onOpenProclamation(effectiveClass, selectedPeriod)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl theme-btn-primary text-xs font-bold"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  Proclamation {effectiveClass}
                </button>
              )}
              {onSelectClass && effectiveClass && (
                <button
                  type="button"
                  onClick={() => onSelectClass(effectiveClass)}
                  className="px-3.5 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700"
                >
                  Ouvrir la classe
                </button>
              )}
            </div>
          </div>

          {classAnalytics && (
            <>
              {/* Class KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
                  <p className="text-xs font-semibold text-zinc-500">
                    Moyenne de classe ({classAnalytics.selectedProclamation.periodLabel})
                  </p>
                  <p className="mt-2 text-2xl font-extrabold theme-text-accent font-mono-nums">
                    {classAnalytics.selectedProclamation.classAverage !== null
                      ? `${classAnalytics.selectedProclamation.classAverage.toFixed(2)} /20`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                    {classAnalytics.selectedProclamation.evaluatedCount} /{' '}
                    {classAnalytics.selectedProclamation.totalStudents} évalué(s)
                  </p>
                </div>

                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
                  <p className="text-xs font-semibold text-zinc-500">
                    Taux de réussite (&ge; {threshold}/20)
                  </p>
                  <p className="mt-2 text-2xl font-extrabold text-emerald-700 font-mono-nums">
                    {classAnalytics.selectedProclamation.passRatePct !== null
                      ? `${classAnalytics.selectedProclamation.passRatePct.toFixed(1)}%`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                    {classAnalytics.selectedProclamation.admittedCount} admis ·{' '}
                    {classAnalytics.selectedProclamation.failedCount} non admis
                  </p>
                </div>

                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
                  <p className="text-xs font-semibold text-zinc-500">Meilleure moyenne</p>
                  <p className="mt-2 text-2xl font-extrabold text-zinc-900 font-mono-nums">
                    {classAnalytics.selectedProclamation.highestAverage !== null
                      ? `${classAnalytics.selectedProclamation.highestAverage.toFixed(2)} /20`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 truncate">
                    {classAnalytics.selectedProclamation.rankedAll[0]
                      ? `${classAnalytics.selectedProclamation.rankedAll[0].student.nom} ${classAnalytics.selectedProclamation.rankedAll[0].student.prenoms}`
                      : 'En attente de notes'}
                  </p>
                </div>

                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
                  <p className="text-xs font-semibold text-zinc-500">Plus basse moyenne</p>
                  <p className="mt-2 text-2xl font-extrabold text-zinc-900 font-mono-nums">
                    {classAnalytics.selectedProclamation.lowestAverage !== null
                      ? `${classAnalytics.selectedProclamation.lowestAverage.toFixed(2)} /20`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                    Non évalués : {classAnalytics.selectedProclamation.unevaluatedCount}
                  </p>
                </div>
              </div>

              {/* Class Multi-Period Evolution + Distribution */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2 bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-zinc-900">
                      Évolution de la classe {effectiveClass} par période
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Suivi de la moyenne générale (/20) et du taux de réussite (%) entre les périodes
                    </p>
                  </div>

                  <ProgressionChart
                    points={classAnalytics.periodSeries.map((pt) => ({
                      key: String(pt.period),
                      label: pt.label,
                      shortLabel: pt.shortLabel,
                      primaryValue: pt.classAverage,
                      secondaryValue: pt.passRatePct,
                    }))}
                    primaryLabel={`Moyenne ${effectiveClass}`}
                    secondaryLabel="Taux de réussite"
                    secondaryIsPercent
                    threshold={threshold}
                    emptyMessage={`Aucune note saisie en ${effectiveClass} pour tracer la courbe.`}
                  />
                </div>

                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-zinc-900">
                      Distribution des moyennes
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {classAnalytics.selectedProclamation.periodLabel} · Tranches /20
                    </p>
                  </div>

                  {classAnalytics.selectedProclamation.evaluatedCount === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-500 border border-dashed border-zinc-200 rounded-xl bg-zinc-50/60">
                      Aucune moyenne calculée sur cette période.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {classAnalytics.distribution.map((b) => (
                        <div key={b.label} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-zinc-700 font-mono-nums">
                              {b.label}
                            </span>
                            <span className="font-mono-nums text-zinc-600">
                              <strong className="text-zinc-900">{b.count}</strong> ({b.pct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                b.tone === 'emerald'
                                  ? 'bg-emerald-500'
                                  : b.tone === 'amber'
                                  ? 'bg-amber-500'
                                  : b.tone === 'rose'
                                  ? 'bg-rose-500'
                                  : ''
                              }`}
                              style={{
                                width: `${b.pct}%`,
                                ...(b.tone === 'violet' ? { backgroundColor: 'var(--theme-accent)' } : {}),
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Subject Breakdown */}
              <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-zinc-900">
                    Performance par matière · {effectiveClass} ({classAnalytics.selectedProclamation.periodLabel})
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Moyennes par discipline et pourcentage d’élèves au-dessus du seuil ({threshold}/20)
                  </p>
                </div>

                <ComparisonBarChart
                  items={classAnalytics.subjectBreakdown.map((sub) => ({
                    id: sub.subjectId,
                    label: sub.subjectName,
                    sublabel: `Coef ${sub.coef} · ${sub.evaluatedCount} noté(s)`,
                    average: sub.average,
                    passRatePct: sub.passRatePct,
                  }))}
                  threshold={threshold}
                  primaryLegend="Moyenne de la matière (/20)"
                  emptyMessage={`Aucune note de matière saisie en ${effectiveClass} pour cette période.`}
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== LEVEL 3 : PAR ÉLÈVE ==================== */}
      {level === 'student' && activeStudents.length > 0 && (
        <div className="space-y-6">
          {/* Student Selector & Filters */}
          <div className="bg-white/95 border theme-border-soft rounded-2xl p-4 sm:p-5 shadow-xs grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                Filtrer par classe
              </label>
              <select
                value={studentClassFilter}
                onChange={(e) => {
                  setStudentClassFilter(e.target.value);
                  setSelectedStudentId('');
                }}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm font-semibold text-zinc-900 theme-input"
              >
                <option value="ALL">Toutes les classes ({activeStudents.length})</option>
                {orderedClasses.map((clsName) => (
                  <option key={clsName} value={clsName}>
                    {clsName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                Rechercher un élève
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Nom, prénom ou matricule..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm text-zinc-900 theme-input"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                Élève sélectionné
              </label>
              <select
                value={effectiveStudent?.id ?? ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm font-bold text-zinc-900 theme-input"
              >
                {filteredStudents.length === 0 ? (
                  <option value="">Aucun élève trouvé</option>
                ) : (
                  filteredStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      [{s.classe}] {s.nom} {s.prenoms}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {!studentAnalytics ? (
            <div className="bg-white/95 border theme-border-soft rounded-2xl p-8 text-center text-xs text-zinc-500">
              Aucun élève ne correspond au filtre actuel.
            </div>
          ) : (
            <>
              {/* Student KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
                  <p className="text-xs font-semibold text-zinc-500">
                    Élève · {studentAnalytics.student.classe}
                  </p>
                  <p className="mt-1.5 text-base font-extrabold text-zinc-900 truncate">
                    {studentAnalytics.student.nom} {studentAnalytics.student.prenoms}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                    {studentAnalytics.student.matricule} · {studentAnalytics.cycle}
                  </p>
                </div>

                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
                  <p className="text-xs font-semibold text-zinc-500">
                    Moyenne ({getPeriodLabel(studentAnalytics.cycle, studentAnalytics.selectedPeriod)})
                  </p>
                  <p className="mt-2 text-2xl font-extrabold theme-text-accent font-mono-nums">
                    {studentAnalytics.selectedPeriodSummary?.studentAverage !== null &&
                    studentAnalytics.selectedPeriodSummary?.studentAverage !== undefined
                      ? `${studentAnalytics.selectedPeriodSummary.studentAverage.toFixed(2)} /20`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                    Classe :{' '}
                    {studentAnalytics.selectedPeriodSummary?.classAverage !== null &&
                    studentAnalytics.selectedPeriodSummary?.classAverage !== undefined
                      ? `${studentAnalytics.selectedPeriodSummary.classAverage.toFixed(2)}/20`
                      : '—'}
                  </p>
                </div>

                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
                  <p className="text-xs font-semibold text-zinc-500">Rang dans la classe</p>
                  <p className="mt-2 text-2xl font-extrabold text-zinc-900 font-mono-nums">
                    {studentAnalytics.selectedPeriodSummary?.rankLabel ?? '—'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 font-mono-nums">
                    Sur {studentAnalytics.selectedPeriodSummary?.evaluatedCount ?? 0} évalué(s)
                  </p>
                </div>

                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 shadow-xs">
                  <p className="text-xs font-semibold text-zinc-500">Moyenne annuelle (provisoire)</p>
                  <p className="mt-2 text-2xl font-extrabold text-emerald-700 font-mono-nums">
                    {studentAnalytics.annualAverage !== null
                      ? `${studentAnalytics.annualAverage.toFixed(2)} /20`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Cumul des périodes évaluées
                  </p>
                </div>
              </div>

              {/* Student vs Class Progression Chart + Subject Comparison */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 theme-text-accent" />
                      Évolution de l’élève vs Moyenne de la classe
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Comparaison directe période par période sur l’échelle /20
                    </p>
                  </div>

                  <ProgressionChart
                    points={studentAnalytics.periodSeries.map((pt) => ({
                      key: String(pt.period),
                      label: pt.label,
                      shortLabel: pt.shortLabel,
                      primaryValue: pt.studentAverage,
                      secondaryValue: pt.classAverage,
                    }))}
                    primaryLabel={studentAnalytics.student.prenoms}
                    secondaryLabel={`Moyenne ${studentAnalytics.student.classe}`}
                    secondaryIsPercent={false}
                    threshold={threshold}
                    emptyMessage="Aucune note n’est encore enregistrée pour cet élève."
                  />
                </div>

                <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                      <Award className="w-4 h-4 theme-text-accent" />
                      Matières : Élève vs Classe ({getPeriodLabel(studentAnalytics.cycle, studentAnalytics.selectedPeriod)})
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Écart de l’élève face à la moyenne de sa classe par discipline
                    </p>
                  </div>

                  <ComparisonBarChart
                    items={studentAnalytics.evaluations.map((ev) => ({
                      id: ev.subjectId,
                      label: ev.subjectName,
                      sublabel: `Coef ${ev.coef}`,
                      average: ev.moyMatiere,
                      secondaryAverage: ev.classSubjectAverage,
                    }))}
                    threshold={threshold}
                    primaryLegend="Note élève (/20)"
                    secondaryLegend="Moyenne classe"
                    emptyMessage="Aucune note saisie pour cet élève sur cette période."
                  />
                </div>
              </div>

              {/* Per-Evaluation Table (Int1, Int2, Moy.Cl, Devoir, Compo, Moy.Matiere) */}
              <div className="bg-white/95 border theme-border-soft rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-zinc-900">
                      Détail par évaluation · {getPeriodLabel(studentAnalytics.cycle, studentAnalytics.selectedPeriod)}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Interrogations, devoirs, compositions et comparaison avec la classe
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 text-zinc-500">
                        <th className="py-2.5 pr-3 font-semibold">Matière</th>
                        <th className="py-2.5 px-2 font-semibold text-center">Coef</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Int. 1</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Int. 2</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Devoir</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Moy. Cl.</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Compo</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Moy. Mat.</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Moy. Classe</th>
                        <th className="py-2.5 pl-3 font-semibold">Appréciation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {studentAnalytics.evaluations.map((ev) => (
                        <tr key={ev.subjectId} className="hover:bg-zinc-50/80">
                          <td className="py-2.5 pr-3 font-bold text-zinc-900">{ev.subjectName}</td>
                          <td className="py-2.5 px-2 text-center font-mono-nums">{ev.coef}</td>
                          <td className="py-2.5 px-2 text-right font-mono-nums">
                            {ev.int1 !== null ? ev.int1.toFixed(2) : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-nums">
                            {ev.int2 !== null ? ev.int2.toFixed(2) : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-nums">
                            {ev.devoir !== null ? ev.devoir.toFixed(2) : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-nums">
                            {ev.moyClasse !== null ? ev.moyClasse.toFixed(2) : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-nums">
                            {ev.compo !== null ? ev.compo.toFixed(2) : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-mono-nums font-extrabold ${
                              ev.moyMatiere === null
                                ? 'text-zinc-400'
                                : ev.moyMatiere >= threshold
                                ? 'text-emerald-700'
                                : 'text-rose-600'
                            }`}
                          >
                            {ev.moyMatiere !== null ? ev.moyMatiere.toFixed(2) : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-nums text-zinc-600">
                            {ev.classSubjectAverage !== null
                              ? ev.classSubjectAverage.toFixed(2)
                              : '—'}
                          </td>
                          <td className="py-2.5 pl-3 text-zinc-600">{ev.appreciation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
