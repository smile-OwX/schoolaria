import {
  compareClassNames,
  computeMoyClasse,
  computeMoyMatiere,
  getAutoAppreciation,
  getCycleForClass,
  getEffectiveSubjectsForClass,
  getMentionFromAverage,
  getPeriodLabel,
  getPeriodShortLabel,
  getPeriodsForCycle,
} from '../types/school.ts';
import type {
  AttendanceEvent,
  BulletinRemark,
  Classroom,
  CycleType,
  GradeRecord,
  Student,
  Subject,
} from '../types/school.ts';
import { summarizeAttendanceByStudent } from './timetableUtils.ts';

export interface RankedItem<T> {
  item: T;
  score: number;
  rank: number;
  isTie: boolean;
  rankLabel: string;
}

export function formatRankLabel(rank: number, isTie: boolean): string {
  if (rank <= 0) return '—';
  const ordinal = rank === 1 ? '1er' : `${rank}e`;
  return isTie ? `${ordinal} ex` : ordinal;
}

/**
 * Standard competition ranking (1, 2, 2, 4) with 2-decimal precision
 * so identical displayed averages (/20) are always ranked ex æquo.
 */
export function rankWithTies<T>(
  items: readonly T[],
  getScore: (item: T) => number,
  getTieBreakName?: (item: T) => string
): RankedItem<T>[] {
  if (items.length === 0) return [];

  const decorated = items.map((item) => ({
    item,
    score: Number(getScore(item).toFixed(2)),
    nameKey: getTieBreakName ? getTieBreakName(item) : '',
  }));

  decorated.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.nameKey.localeCompare(b.nameKey, 'fr', { sensitivity: 'base' });
  });

  const scoreCounts = new Map<number, number>();
  for (const d of decorated) {
    scoreCounts.set(d.score, (scoreCounts.get(d.score) ?? 0) + 1);
  }

  let currentRank = 1;
  return decorated.map((d, idx) => {
    if (idx > 0 && d.score < decorated[idx - 1].score) {
      currentRank = idx + 1;
    }
    const isTie = (scoreCounts.get(d.score) ?? 0) > 1;
    return {
      item: d.item,
      score: d.score,
      rank: currentRank,
      isTie,
      rankLabel: formatRankLabel(currentRank, isTie),
    };
  });
}

export interface StudentSubjectEvalDetail {
  subjectId: string;
  subjectName: string;
  coef: number;
  facultatif?: boolean;
  int1: number | null;
  int2: number | null;
  moyClasse: number | null;
  devoir: number | null;
  compo: number | null;
  moyMatiere: number | null;
  weighted: number | null;
  appreciation: string;
}

export interface StudentPeriodSummary {
  average: number | null;
  totalWeighted: number;
  totalCoef: number;
  evaluatedSubjectCount: number;
  totalSubjectCount: number;
  subjectDetails: StudentSubjectEvalDetail[];
}

export function computeStudentPeriodSummary(
  student: Student,
  trimester: 1 | 2 | 3,
  classrooms: Classroom[],
  subjects: Subject[],
  grades: GradeRecord[]
): StudentPeriodSummary {
  const cycle = getCycleForClass(student.classe, classrooms);
  const validPeriods = getPeriodsForCycle(cycle);
  const effectivePeriod: 1 | 2 | 3 = validPeriods.includes(trimester)
    ? trimester
    : validPeriods[validPeriods.length - 1];

  const classroom = classrooms.find((c) => c.name === student.classe);
  const studentGrades = grades.filter(
    (g) => g.studentId === student.id && g.trimester === effectivePeriod
  );
  const effectiveSubjects = getEffectiveSubjectsForClass(
    student.classe,
    subjects,
    classroom,
    studentGrades
  );

  let totalWeighted = 0;
  let totalCoef = 0;
  let evaluatedSubjectCount = 0;
  let applicableSubjectCount = 0;

  const subjectDetails: StudentSubjectEvalDetail[] = effectiveSubjects.map((sub) => {
    const g = studentGrades.find((item) => item.subjectId === sub.id);
    const moyClasse = g ? computeMoyClasse(g) : null;
    const moyMatiere = g ? computeMoyMatiere(g) : null;
    const weighted =
      moyMatiere !== null
        ? sub.facultatif
          ? moyMatiere > 10
            ? Number(((moyMatiere - 10) * sub.coef).toFixed(2))
            : 0
          : Number((moyMatiere * sub.coef).toFixed(2))
        : null;

    if (!sub.facultatif || moyMatiere !== null) {
      applicableSubjectCount += 1;
    }

    if (moyMatiere !== null && sub.coef > 0) {
      if (sub.facultatif) {
        evaluatedSubjectCount += 1;
        if (moyMatiere > 10) {
          totalWeighted += (moyMatiere - 10) * sub.coef;
        }
      } else {
        totalWeighted += moyMatiere * sub.coef;
        totalCoef += sub.coef;
        evaluatedSubjectCount += 1;
      }
    }

    return {
      subjectId: sub.id,
      subjectName: sub.name,
      coef: sub.coef,
      facultatif: sub.facultatif,
      int1: g?.int1 ?? null,
      int2: g?.int2 ?? null,
      moyClasse,
      devoir: g?.devoir ?? null,
      compo: g?.compo ?? null,
      moyMatiere,
      weighted,
      appreciation: g?.appreciation || getAutoAppreciation(moyMatiere),
    };
  });

  const average = totalCoef > 0 ? Number((totalWeighted / totalCoef).toFixed(2)) : null;

  return {
    average,
    totalWeighted: Number(totalWeighted.toFixed(2)),
    totalCoef,
    evaluatedSubjectCount,
    totalSubjectCount: applicableSubjectCount,
    subjectDetails,
  };
}

export interface ProclamationStudentRow {
  student: Student;
  rank: number;
  isTie: boolean;
  rankLabel: string;
  average: number;
  passed: boolean;
  gapToThreshold: number;
  mention: string;
  mentionTone: 'emerald' | 'violet' | 'amber' | 'rose';
  decision: string;
  evaluatedSubjectCount: number;
  totalSubjectCount: number;
}

export interface ClassProclamationResult {
  classroomName: string;
  cycle: CycleType;
  trimester: 1 | 2 | 3;
  periodLabel: string;
  threshold: number;
  totalStudents: number;
  evaluatedCount: number;
  admittedCount: number;
  failedCount: number;
  unevaluatedCount: number;
  passRatePct: number | null;
  failRatePct: number | null;
  classAverage: number | null;
  highestAverage: number | null;
  lowestAverage: number | null;
  rankedAll: ProclamationStudentRow[];
  admitted: ProclamationStudentRow[];
  failed: ProclamationStudentRow[];
  unevaluated: Student[];
}

export function computeClassProclamation({
  classroomName,
  trimester,
  threshold = 10,
  classrooms,
  students,
  subjects,
  grades,
  remarks = [],
}: {
  classroomName: string;
  trimester: 1 | 2 | 3;
  threshold?: number;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  remarks?: BulletinRemark[];
}): ClassProclamationResult {
  const safeThreshold = Number.isFinite(threshold)
    ? Math.max(0, Math.min(20, Number(threshold.toFixed(2))))
    : 10;

  const cycle = getCycleForClass(classroomName, classrooms);
  const validPeriods = getPeriodsForCycle(cycle);
  const effectivePeriod: 1 | 2 | 3 = validPeriods.includes(trimester)
    ? trimester
    : validPeriods[validPeriods.length - 1];

  const classStudents = students.filter(
    (s) => s.status === 'actif' && s.classe === classroomName
  );

  const evaluatedRaw: Array<{ student: Student; summary: StudentPeriodSummary }> = [];
  const unevaluated: Student[] = [];

  for (const s of classStudents) {
    const summary = computeStudentPeriodSummary(
      s,
      effectivePeriod,
      classrooms,
      subjects,
      grades
    );
    if (summary.average !== null) {
      evaluatedRaw.push({ student: s, summary });
    } else {
      unevaluated.push(s);
    }
  }

  unevaluated.sort((a, b) =>
    `${a.nom} ${a.prenoms}`.localeCompare(`${b.nom} ${b.prenoms}`, 'fr', {
      sensitivity: 'base',
    })
  );

  const ranked = rankWithTies(
    evaluatedRaw,
    (entry) => entry.summary.average ?? 0,
    (entry) => `${entry.student.nom} ${entry.student.prenoms}`
  );

  const rankedAll: ProclamationStudentRow[] = ranked.map((r) => {
    const avg = r.score;
    const passed = avg >= safeThreshold;
    const mentionObj = getMentionFromAverage(avg);
    const remark = remarks.find(
      (rem) => rem.studentId === r.item.student.id && rem.trimester === effectivePeriod
    );
    return {
      student: r.item.student,
      rank: r.rank,
      isTie: r.isTie,
      rankLabel: r.rankLabel,
      average: avg,
      passed,
      gapToThreshold: Number((avg - safeThreshold).toFixed(2)),
      mention: mentionObj.label,
      mentionTone: mentionObj.tone,
      decision: remark?.decision || (passed ? 'Admis / Réussi' : 'Non admis / Échoué'),
      evaluatedSubjectCount: r.item.summary.evaluatedSubjectCount,
      totalSubjectCount: r.item.summary.totalSubjectCount,
    };
  });

  const admitted = rankedAll.filter((r) => r.passed);
  const failed = rankedAll.filter((r) => !r.passed);
  const evaluatedCount = rankedAll.length;

  const classAverage =
    evaluatedCount > 0
      ? Number(
          (rankedAll.reduce((acc, row) => acc + row.average, 0) / evaluatedCount).toFixed(2)
        )
      : null;

  const highestAverage = evaluatedCount > 0 ? rankedAll[0].average : null;
  const lowestAverage = evaluatedCount > 0 ? rankedAll[evaluatedCount - 1].average : null;

  const passRatePct =
    evaluatedCount > 0 ? Number(((admitted.length / evaluatedCount) * 100).toFixed(1)) : null;
  const failRatePct =
    evaluatedCount > 0 ? Number(((failed.length / evaluatedCount) * 100).toFixed(1)) : null;

  return {
    classroomName,
    cycle,
    trimester: effectivePeriod,
    periodLabel: getPeriodLabel(cycle, effectivePeriod),
    threshold: safeThreshold,
    totalStudents: classStudents.length,
    evaluatedCount,
    admittedCount: admitted.length,
    failedCount: failed.length,
    unevaluatedCount: unevaluated.length,
    passRatePct,
    failRatePct,
    classAverage,
    highestAverage,
    lowestAverage,
    rankedAll,
    admitted,
    failed,
    unevaluated,
  };
}

export interface StudentProgressionPoint {
  period: 1 | 2 | 3;
  label: string;
  shortLabel: string;
  studentAverage: number | null;
  classAverage: number | null;
  classPassRatePct: number | null;
  rank: number;
  isTie: boolean;
  rankLabel: string;
  evaluatedCount: number;
}

export interface StudentEvaluationRow extends StudentSubjectEvalDetail {
  classSubjectAverage: number | null;
}

export interface StudentAnalyticsResult {
  student: Student;
  cycle: CycleType;
  selectedPeriod: 1 | 2 | 3;
  periodSeries: StudentProgressionPoint[];
  annualAverage: number | null;
  selectedPeriodSummary: StudentProgressionPoint | null;
  evaluations: StudentEvaluationRow[];
}

export function computeStudentAnalytics({
  student,
  selectedPeriod = 1,
  threshold = 10,
  classrooms,
  students,
  subjects,
  grades,
}: {
  student: Student;
  selectedPeriod?: 1 | 2 | 3;
  threshold?: number;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
}): StudentAnalyticsResult {
  const cycle = getCycleForClass(student.classe, classrooms);
  const periods = getPeriodsForCycle(cycle);
  const activePeriod: 1 | 2 | 3 = periods.includes(selectedPeriod)
    ? selectedPeriod
    : periods[periods.length - 1];

  const periodSeries: StudentProgressionPoint[] = periods.map((p) => {
    const proc = computeClassProclamation({
      classroomName: student.classe,
      trimester: p,
      threshold,
      classrooms,
      students,
      subjects,
      grades,
    });
    const row = proc.rankedAll.find((r) => r.student.id === student.id);
    return {
      period: p,
      label: getPeriodLabel(cycle, p),
      shortLabel: getPeriodShortLabel(cycle, p),
      studentAverage: row ? row.average : null,
      classAverage: proc.classAverage,
      classPassRatePct: proc.passRatePct,
      rank: row ? row.rank : 0,
      isTie: row ? row.isTie : false,
      rankLabel: row ? row.rankLabel : '—',
      evaluatedCount: proc.evaluatedCount,
    };
  });

  const validAvgs = periodSeries
    .map((pt) => pt.studentAverage)
    .filter((v): v is number => v !== null);
  const annualAverage =
    validAvgs.length > 0
      ? Number((validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length).toFixed(2))
      : null;

  const summary = computeStudentPeriodSummary(
    student,
    activePeriod,
    classrooms,
    subjects,
    grades
  );

  // Compute class average per subject for direct comparison
  const classStudentIds = new Set(
    students
      .filter((s) => s.status === 'actif' && s.classe === student.classe)
      .map((s) => s.id)
  );
  const evaluations: StudentEvaluationRow[] = summary.subjectDetails.map((detail) => {
    const classSubGrades = grades
      .filter(
        (g) =>
          classStudentIds.has(g.studentId) &&
          g.trimester === activePeriod &&
          g.subjectId === detail.subjectId
      )
      .map((g) => computeMoyMatiere(g))
      .filter((v): v is number => v !== null);

    const classSubjectAverage =
      classSubGrades.length > 0
        ? Number(
            (classSubGrades.reduce((a, b) => a + b, 0) / classSubGrades.length).toFixed(2)
          )
        : null;

    return {
      ...detail,
      classSubjectAverage,
    };
  });

  return {
    student,
    cycle,
    selectedPeriod: activePeriod,
    periodSeries,
    annualAverage,
    selectedPeriodSummary:
      periodSeries.find((pt) => pt.period === activePeriod) ?? null,
    evaluations,
  };
}

export interface ClassProgressionPoint {
  period: 1 | 2 | 3;
  label: string;
  shortLabel: string;
  classAverage: number | null;
  passRatePct: number | null;
  failRatePct: number | null;
  evaluatedCount: number;
  passedCount: number;
  failedCount: number;
  totalStudents: number;
  highestAverage: number | null;
  lowestAverage: number | null;
}

export interface ClassSubjectPerformance {
  subjectId: string;
  subjectName: string;
  coef: number;
  average: number | null;
  passRatePct: number | null;
  evaluatedCount: number;
  highest: number | null;
  lowest: number | null;
}

export interface ScoreBracket {
  label: string;
  count: number;
  pct: number;
  tone: 'emerald' | 'violet' | 'amber' | 'rose';
}

export interface ClassAnalyticsResult {
  classroomName: string;
  cycle: CycleType;
  selectedPeriod: 1 | 2 | 3;
  threshold: number;
  periodSeries: ClassProgressionPoint[];
  selectedProclamation: ClassProclamationResult;
  subjectBreakdown: ClassSubjectPerformance[];
  distribution: ScoreBracket[];
}

export function computeClassAnalytics({
  classroomName,
  selectedPeriod = 1,
  threshold = 10,
  classrooms,
  students,
  subjects,
  grades,
}: {
  classroomName: string;
  selectedPeriod?: 1 | 2 | 3;
  threshold?: number;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
}): ClassAnalyticsResult {
  const cycle = getCycleForClass(classroomName, classrooms);
  const periods = getPeriodsForCycle(cycle);
  const activePeriod: 1 | 2 | 3 = periods.includes(selectedPeriod)
    ? selectedPeriod
    : periods[periods.length - 1];

  const proclamations = periods.map((p) =>
    computeClassProclamation({
      classroomName,
      trimester: p,
      threshold,
      classrooms,
      students,
      subjects,
      grades,
    })
  );

  const periodSeries: ClassProgressionPoint[] = proclamations.map((proc) => ({
    period: proc.trimester,
    label: proc.periodLabel,
    shortLabel: getPeriodShortLabel(cycle, proc.trimester),
    classAverage: proc.classAverage,
    passRatePct: proc.passRatePct,
    failRatePct: proc.failRatePct,
    evaluatedCount: proc.evaluatedCount,
    passedCount: proc.admittedCount,
    failedCount: proc.failedCount,
    totalStudents: proc.totalStudents,
    highestAverage: proc.highestAverage,
    lowestAverage: proc.lowestAverage,
  }));

  const selectedProclamation =
    proclamations.find((p) => p.trimester === activePeriod) ?? proclamations[0];

  const classroom = classrooms.find((c) => c.name === classroomName);
  const classStudents = students.filter(
    (s) => s.status === 'actif' && s.classe === classroomName
  );
  const classStudentIds = new Set(classStudents.map((s) => s.id));
  const classPeriodGrades = grades.filter(
    (g) => classStudentIds.has(g.studentId) && g.trimester === activePeriod
  );
  const effectiveSubjects = getEffectiveSubjectsForClass(
    classroomName,
    subjects,
    classroom,
    classPeriodGrades
  );

  const subjectBreakdown: ClassSubjectPerformance[] = effectiveSubjects.map((sub) => {
    const scores = classPeriodGrades
      .filter((g) => g.subjectId === sub.id)
      .map((g) => computeMoyMatiere(g))
      .filter((v): v is number => v !== null);

    const evaluatedCount = scores.length;
    const passed = scores.filter((sc) => sc >= selectedProclamation.threshold).length;
    return {
      subjectId: sub.id,
      subjectName: sub.name,
      coef: sub.coef,
      average:
        evaluatedCount > 0
          ? Number((scores.reduce((a, b) => a + b, 0) / evaluatedCount).toFixed(2))
          : null,
      passRatePct:
        evaluatedCount > 0 ? Number(((passed / evaluatedCount) * 100).toFixed(1)) : null,
      evaluatedCount,
      highest: evaluatedCount > 0 ? Math.max(...scores) : null,
      lowest: evaluatedCount > 0 ? Math.min(...scores) : null,
    };
  });

  const evalCount = selectedProclamation.evaluatedCount;
  const avgs = selectedProclamation.rankedAll.map((r) => r.average);
  const makeBracket = (
    label: string,
    min: number,
    max: number,
    inclusiveMax: boolean,
    tone: ScoreBracket['tone']
  ): ScoreBracket => {
    const count = avgs.filter((v) =>
      inclusiveMax ? v >= min && v <= max : v >= min && v < max
    ).length;
    return {
      label,
      count,
      pct: evalCount > 0 ? Number(((count / evalCount) * 100).toFixed(1)) : 0,
      tone,
    };
  };

  const distribution: ScoreBracket[] = [
    makeBracket('16 – 20', 16, 20, true, 'emerald'),
    makeBracket('14 – 15.99', 14, 16, false, 'emerald'),
    makeBracket('12 – 13.99', 12, 14, false, 'violet'),
    makeBracket('10 – 11.99', 10, 12, false, 'amber'),
    makeBracket('8 – 9.99', 8, 10, false, 'rose'),
    makeBracket('< 8', 0, 8, false, 'rose'),
  ];

  return {
    classroomName,
    cycle,
    selectedPeriod: activePeriod,
    threshold: selectedProclamation.threshold,
    periodSeries,
    selectedProclamation,
    subjectBreakdown,
    distribution,
  };
}

export interface SchoolPeriodPoint {
  period: 1 | 2 | 3;
  label: string;
  shortLabel: string;
  average: number | null;
  passRatePct: number | null;
  evaluatedCount: number;
  passedCount: number;
  failedCount: number;
}

export interface SchoolClassSummaryRow {
  name: string;
  cycle: CycleType;
  totalStudents: number;
  evaluatedCount: number;
  passedCount: number;
  failedCount: number;
  average: number | null;
  passRatePct: number | null;
  majorName: string | null;
  majorAverage: number | null;
}

export interface SchoolAnalyticsResult {
  threshold: number;
  selectedPeriod: 1 | 2 | 3;
  totalActiveStudents: number;
  totalClasses: number;
  evaluatedCount: number;
  passedCount: number;
  failedCount: number;
  overallAverage: number | null;
  overallPassRatePct: number | null;
  periodSeries: SchoolPeriodPoint[];
  classComparisons: SchoolClassSummaryRow[];
  cycleSummaries: Array<{
    cycle: CycleType;
    classesCount: number;
    totalStudents: number;
    evaluatedCount: number;
    passedCount: number;
    average: number | null;
    passRatePct: number | null;
  }>;
}

export function getAllOrderedClassNames(
  classrooms: Classroom[],
  students: Student[]
): string[] {
  const names = new Set<string>();
  for (const c of classrooms) {
    if (c.name) names.add(c.name);
  }
  for (const s of students) {
    if (s.status === 'actif' && s.classe) names.add(s.classe);
  }
  return Array.from(names).sort(compareClassNames);
}

export function computeSchoolAnalytics({
  selectedPeriod = 1,
  threshold = 10,
  classrooms,
  students,
  subjects,
  grades,
}: {
  selectedPeriod?: 1 | 2 | 3;
  threshold?: number;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
}): SchoolAnalyticsResult {
  const safeThreshold = Number.isFinite(threshold)
    ? Math.max(0, Math.min(20, Number(threshold.toFixed(2))))
    : 10;

  const activeStudents = students.filter((s) => s.status === 'actif');
  const classNames = getAllOrderedClassNames(classrooms, activeStudents);

  const periodLabels: Record<1 | 2 | 3, { label: string; shortLabel: string }> = {
    1: { label: 'Période 1 (T1 / S1)', shortLabel: 'P1' },
    2: { label: 'Période 2 (T2 / S2)', shortLabel: 'P2' },
    3: { label: 'Période 3 (T3 Collège)', shortLabel: 'P3' },
  };

  const periodSeries: SchoolPeriodPoint[] = ([1, 2, 3] as const).map((p) => {
    let evaluatedCount = 0;
    let passedCount = 0;
    let failedCount = 0;
    let avgSum = 0;

    for (const clsName of classNames) {
      const cycle = getCycleForClass(clsName, classrooms);
      if (cycle === 'Lycée' && p === 3) continue;
      const proc = computeClassProclamation({
        classroomName: clsName,
        trimester: p,
        threshold: safeThreshold,
        classrooms,
        students: activeStudents,
        subjects,
        grades,
      });
      evaluatedCount += proc.evaluatedCount;
      passedCount += proc.admittedCount;
      failedCount += proc.failedCount;
      for (const r of proc.rankedAll) {
        avgSum += r.average;
      }
    }

    return {
      period: p,
      label: periodLabels[p].label,
      shortLabel: periodLabels[p].shortLabel,
      average: evaluatedCount > 0 ? Number((avgSum / evaluatedCount).toFixed(2)) : null,
      passRatePct:
        evaluatedCount > 0 ? Number(((passedCount / evaluatedCount) * 100).toFixed(1)) : null,
      evaluatedCount,
      passedCount,
      failedCount,
    };
  });

  const classComparisons: SchoolClassSummaryRow[] = classNames.map((clsName) => {
    const cycle = getCycleForClass(clsName, classrooms);
    const effectiveP: 1 | 2 | 3 = cycle === 'Lycée' && selectedPeriod === 3 ? 2 : selectedPeriod;
    const proc = computeClassProclamation({
      classroomName: clsName,
      trimester: effectiveP,
      threshold: safeThreshold,
      classrooms,
      students: activeStudents,
      subjects,
      grades,
    });
    const major = proc.rankedAll[0] ?? null;
    return {
      name: clsName,
      cycle,
      totalStudents: proc.totalStudents,
      evaluatedCount: proc.evaluatedCount,
      passedCount: proc.admittedCount,
      failedCount: proc.failedCount,
      average: proc.classAverage,
      passRatePct: proc.passRatePct,
      majorName: major ? `${major.student.nom} ${major.student.prenoms}` : null,
      majorAverage: major ? major.average : null,
    };
  });

  let evaluatedCount = 0;
  let passedCount = 0;
  let failedCount = 0;
  let weightedSum = 0;
  for (const row of classComparisons) {
    evaluatedCount += row.evaluatedCount;
    passedCount += row.passedCount;
    failedCount += row.failedCount;
    if (row.average !== null) {
      weightedSum += row.average * row.evaluatedCount;
    }
  }

  const cycleSummaries = (['Collège', 'Lycée'] as const).map((cycle) => {
    const rows = classComparisons.filter((c) => c.cycle === cycle);
    const totalStudents = rows.reduce((a, b) => a + b.totalStudents, 0);
    const evalC = rows.reduce((a, b) => a + b.evaluatedCount, 0);
    const passC = rows.reduce((a, b) => a + b.passedCount, 0);
    const sumAvg = rows.reduce(
      (a, b) => a + (b.average !== null ? b.average * b.evaluatedCount : 0),
      0
    );
    return {
      cycle,
      classesCount: rows.length,
      totalStudents,
      evaluatedCount: evalC,
      passedCount: passC,
      average: evalC > 0 ? Number((sumAvg / evalC).toFixed(2)) : null,
      passRatePct: evalC > 0 ? Number(((passC / evalC) * 100).toFixed(1)) : null,
    };
  });

  return {
    threshold: safeThreshold,
    selectedPeriod,
    totalActiveStudents: activeStudents.length,
    totalClasses: classNames.length,
    evaluatedCount,
    passedCount,
    failedCount,
    overallAverage:
      evaluatedCount > 0 ? Number((weightedSum / evaluatedCount).toFixed(2)) : null,
    overallPassRatePct:
      evaluatedCount > 0 ? Number(((passedCount / evaluatedCount) * 100).toFixed(1)) : null,
    periodSeries,
    classComparisons,
    cycleSummaries,
  };
}

export interface CouncilMatrixRow {
  student: Student;
  rank: number;
  isTie: boolean;
  rankLabel: string;
  average: number | null;
  passed: boolean | null;
  mention: string;
  decision: string;
  absenceHours: number;
  retardCount: number;
  subjectScores: Record<string, number | null>;
}

export interface ClassCouncilMatrixResult {
  classroomName: string;
  cycle: CycleType;
  trimester: 1 | 2 | 3;
  periodLabel: string;
  threshold: number;
  subjects: Subject[];
  rows: CouncilMatrixRow[];
  subjectClassAverages: Record<string, number | null>;
  classAverage: number | null;
  admittedCount: number;
  failedCount: number;
  unevaluatedCount: number;
}

export function computeClassCouncilMatrix({
  classroomName,
  trimester,
  threshold = 10,
  classrooms,
  students,
  subjects,
  grades,
  remarks = [],
  attendanceEvents = [],
}: {
  classroomName: string;
  trimester: 1 | 2 | 3;
  threshold?: number;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  remarks?: BulletinRemark[];
  attendanceEvents?: AttendanceEvent[];
}): ClassCouncilMatrixResult {
  const proc = computeClassProclamation({
    classroomName,
    trimester,
    threshold,
    classrooms,
    students,
    subjects,
    grades,
    remarks,
  });

  const classroom = classrooms.find((c) => c.name === classroomName);
  const classStudents = students.filter(
    (s) => s.status === 'actif' && s.classe === classroomName
  );
  const classGrades = grades.filter(
    (g) => g.classe === classroomName && g.trimester === proc.trimester
  );
  const effectiveSubjects = getEffectiveSubjectsForClass(
    classroomName,
    subjects,
    classroom,
    classGrades
  );

  const attendanceMap = summarizeAttendanceByStudent(attendanceEvents, proc.trimester);
  const rankLookup = new Map<string, ProclamationStudentRow>(
    proc.rankedAll.map((r) => [r.student.id, r])
  );

  const orderedStudents = [
    ...proc.rankedAll.map((r) => r.student),
    ...proc.unevaluated,
  ];

  const rows: CouncilMatrixRow[] = orderedStudents.map((stu) => {
    const ranked = rankLookup.get(stu.id);
    const stuGrades = classGrades.filter((g) => g.studentId === stu.id);
    const subjectScores: Record<string, number | null> = {};
    for (const sub of effectiveSubjects) {
      const g = stuGrades.find((item) => item.subjectId === sub.id);
      subjectScores[sub.id] = g ? computeMoyMatiere(g) : null;
    }
    const remark = remarks.find(
      (r) => r.studentId === stu.id && r.trimester === proc.trimester
    );
    const att = attendanceMap[stu.id];
    const absenceHours = Math.max(remark?.absences ?? 0, att?.absenceHours ?? 0);
    const retardCount = att?.retardCount ?? 0;

    return {
      student: stu,
      rank: ranked?.rank ?? 0,
      isTie: ranked?.isTie ?? false,
      rankLabel: ranked?.rankLabel ?? '—',
      average: ranked ? ranked.average : null,
      passed: ranked ? ranked.passed : null,
      mention: ranked ? ranked.mention : 'En attente',
      decision: ranked ? ranked.decision : 'Non évalué',
      absenceHours,
      retardCount,
      subjectScores,
    };
  });

  const subjectClassAverages: Record<string, number | null> = {};
  for (const sub of effectiveSubjects) {
    const vals = rows
      .map((r) => r.subjectScores[sub.id])
      .filter((v): v is number => v !== null && !Number.isNaN(v));
    subjectClassAverages[sub.id] =
      vals.length > 0
        ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
        : null;
  }

  return {
    classroomName,
    cycle: proc.cycle,
    trimester: proc.trimester,
    periodLabel: proc.periodLabel,
    threshold: proc.threshold,
    subjects: effectiveSubjects,
    rows,
    subjectClassAverages,
    classAverage: proc.classAverage,
    admittedCount: proc.admittedCount,
    failedCount: proc.failedCount,
    unevaluatedCount: proc.unevaluatedCount,
  };
}

