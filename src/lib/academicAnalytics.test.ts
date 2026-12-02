import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClassAnalytics,
  computeClassCouncilMatrix,
  computeClassProclamation,
  computeSchoolAnalytics,
  computeStudentAnalytics,
  computeStudentPeriodSummary,
  rankWithTies,
} from './academicAnalytics.ts';
import {
  computeClassroomBulletins,
  computeStudentGeneralAverage,
} from './bulletinPdf.ts';
import {
  getSchoolBulletinFacultativeDefault,
  type AttendanceEvent,
  type Classroom,
  type GradeRecord,
  type Student,
  type Subject,
} from '../types/school.ts';

const classrooms: Classroom[] = [
  {
    id: 'cls_3a',
    ownerId: 'u1',
    schoolId: 's1',
    name: '3ème A',
    level: '3ème',
    cycle: 'Collège',
    motif: 'maths-physique',
    accentColor: '#5b21b6',
  },
  {
    id: 'cls_tled',
    ownerId: 'u1',
    schoolId: 's1',
    name: 'Tle D',
    level: 'Terminale',
    cycle: 'Lycée',
    motif: 'sciences-nat',
    accentColor: '#5b21b6',
  },
];

const subjects: Subject[] = [
  { id: 'sub_fr_c', ownerId: 'u1', schoolId: 's1', name: 'Français', cycle: 'Collège', coef: 3 },
  { id: 'sub_ma_c', ownerId: 'u1', schoolId: 's1', name: 'Mathématiques', cycle: 'Collège', coef: 3 },
  { id: 'sub_ma_l', ownerId: 'u1', schoolId: 's1', name: 'Mathématiques', cycle: 'Lycée', coef: 3 },
  { id: 'sub_svt_l', ownerId: 'u1', schoolId: 's1', name: 'SVT', cycle: 'Lycée', coef: 4 },
];

function makeStudent(id: string, nom: string, prenoms: string, classe: string, cycle: 'Collège' | 'Lycée'): Student {
  return {
    id,
    ownerId: 'u1',
    schoolId: 's1',
    matricule: `MAT-${id}`,
    nom,
    prenoms,
    sexe: 'M',
    age: 15,
    cycle,
    classe,
    status: 'actif',
  };
}

function makeGrade(
  id: string,
  studentId: string,
  classe: string,
  subjectId: string,
  subjectName: string,
  trimester: 1 | 2 | 3,
  score: number
): GradeRecord {
  return {
    id,
    ownerId: 'u1',
    schoolId: 's1',
    studentId,
    classe,
    subjectId,
    subjectName,
    coef: 3,
    trimester,
    int1: score,
    int2: score,
    devoir: score,
    compo: score,
  };
}

test('rankWithTies handles ex aequo positions cleanly (1er, 2e ex, 2e ex, 4e)', () => {
  const ranked = rankWithTies(
    [
      { name: 'Benoit', avg: 14.0 },
      { name: 'Alice', avg: 16.5 },
      { name: 'Claire', avg: 14.001 }, // rounds to 14.00
      { name: 'David', avg: 9.75 },
    ],
    (x) => x.avg,
    (x) => x.name
  );

  assert.deepEqual(
    ranked.map((r) => ({ name: r.item.name, rank: r.rank, isTie: r.isTie, label: r.rankLabel })),
    [
      { name: 'Alice', rank: 1, isTie: false, label: '1er' },
      { name: 'Benoit', rank: 2, isTie: true, label: '2e ex' },
      { name: 'Claire', rank: 2, isTie: true, label: '2e ex' },
      { name: 'David', rank: 4, isTie: false, label: '4e' },
    ]
  );
});

test('Empty school / empty grades produces safe null metrics without NaN', () => {
  const schoolEmpty = computeSchoolAnalytics({
    selectedPeriod: 1,
    threshold: 10,
    classrooms: [],
    students: [],
    subjects: [],
    grades: [],
  });
  assert.equal(schoolEmpty.totalActiveStudents, 0);
  assert.equal(schoolEmpty.evaluatedCount, 0);
  assert.equal(schoolEmpty.overallAverage, null);
  assert.equal(schoolEmpty.overallPassRatePct, null);

  const procEmpty = computeClassProclamation({
    classroomName: '3ème A',
    trimester: 1,
    threshold: 10,
    classrooms,
    students: [makeStudent('s1', 'Koffi', 'Afi', '3ème A', 'Collège')],
    subjects,
    grades: [],
  });
  assert.equal(procEmpty.totalStudents, 1);
  assert.equal(procEmpty.evaluatedCount, 0);
  assert.equal(procEmpty.unevaluatedCount, 1);
  assert.equal(procEmpty.passRatePct, null);
  assert.equal(procEmpty.classAverage, null);
});

test('computeClassProclamation ranks 1er->dernier with ties, separates Admis/Echoues, and respects custom threshold', () => {
  const students = [
    makeStudent('st1', 'Adzo', 'Komi', '3ème A', 'Collège'),
    makeStudent('st2', 'Bello', 'Sami', '3ème A', 'Collège'),
    makeStudent('st3', 'Codjo', 'Fifi', '3ème A', 'Collège'),
    makeStudent('st4', 'Dossou', 'Jean', '3ème A', 'Collège'),
    makeStudent('st5', 'Ekoue', 'Paul', '3ème A', 'Collège'), // unevaluated
  ];

  const grades: GradeRecord[] = [
    makeGrade('g1', 'st1', '3ème A', 'sub_fr_c', 'Français', 1, 15),
    makeGrade('g2', 'st1', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 17), // avg 16
    makeGrade('g3', 'st2', '3ème A', 'sub_fr_c', 'Français', 1, 11),
    makeGrade('g4', 'st2', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 11), // avg 11
    makeGrade('g5', 'st3', '3ème A', 'sub_fr_c', 'Français', 1, 11),
    makeGrade('g6', 'st3', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 11), // avg 11 (tie #2)
    makeGrade('g7', 'st4', '3ème A', 'sub_fr_c', 'Français', 1, 8),
    makeGrade('g8', 'st4', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 9), // avg 8.5
  ];

  const procDefault = computeClassProclamation({
    classroomName: '3ème A',
    trimester: 1,
    threshold: 10,
    classrooms,
    students,
    subjects,
    grades,
  });

  assert.equal(procDefault.evaluatedCount, 4);
  assert.equal(procDefault.unevaluatedCount, 1);
  assert.equal(procDefault.admittedCount, 3);
  assert.equal(procDefault.failedCount, 1);
  assert.equal(procDefault.passRatePct, 75);
  assert.equal(procDefault.failRatePct, 25);
  assert.deepEqual(
    procDefault.admitted.map((r) => [r.rankLabel, r.student.id, r.average]),
    [
      ['1er', 'st1', 16],
      ['2e ex', 'st2', 11],
      ['2e ex', 'st3', 11],
    ]
  );
  assert.deepEqual(
    procDefault.failed.map((r) => [r.rankLabel, r.student.id, r.average]),
    [['4e', 'st4', 8.5]]
  );

  // Raising threshold to 12/20 should move the 11.00 students into failed
  const procStrict = computeClassProclamation({
    classroomName: '3ème A',
    trimester: 1,
    threshold: 12,
    classrooms,
    students,
    subjects,
    grades,
  });
  assert.equal(procStrict.admittedCount, 1);
  assert.equal(procStrict.failedCount, 3);
  assert.equal(procStrict.passRatePct, 25);
  assert.equal(procStrict.failRatePct, 75);
});

test('3-level analytics (student, class, school) calculate progression and comparison accurately', () => {
  const students = [
    makeStudent('c1', 'Koffi', 'Afi', '3ème A', 'Collège'),
    makeStudent('c2', 'Mensah', 'Yao', '3ème A', 'Collège'),
    makeStudent('l1', 'Togo', 'Kodjo', 'Tle D', 'Lycée'),
  ];

  const grades: GradeRecord[] = [
    // T1 Collège
    {
      id: 'g_c1_t1_fr',
      ownerId: 'u1',
      schoolId: 's1',
      studentId: 'c1',
      classe: '3ème A',
      subjectId: 'sub_fr_c',
      subjectName: 'Français',
      coef: 3,
      trimester: 1,
      int1: 12,
      int2: 14, // moyInt = 13
      devoir: 15, // moyCl = 14
      compo: 14, // moyMat = (14 + 28)/3 = 14
    },
    makeGrade('g_c2_t1_fr', 'c2', '3ème A', 'sub_fr_c', 'Français', 1, 8),
    // T2 Collège
    makeGrade('g_c1_t2_fr', 'c1', '3ème A', 'sub_fr_c', 'Français', 2, 16),
    makeGrade('g_c2_t2_fr', 'c2', '3ème A', 'sub_fr_c', 'Français', 2, 10),
    // S1 Lycée
    makeGrade('g_l1_s1_ma', 'l1', 'Tle D', 'sub_ma_l', 'Mathématiques', 1, 14),
  ];

  const studentStats = computeStudentAnalytics({
    student: students[0],
    selectedPeriod: 1,
    threshold: 10,
    classrooms,
    students,
    subjects,
    grades,
  });

  assert.equal(studentStats.periodSeries.length, 3); // Collège 3 trimesters
  assert.equal(studentStats.periodSeries[0].studentAverage, 14);
  assert.equal(studentStats.periodSeries[0].classAverage, 11); // (14 + 8)/2
  assert.equal(studentStats.periodSeries[1].studentAverage, 16);
  assert.equal(studentStats.periodSeries[1].classAverage, 13); // (16 + 10)/2
  assert.equal(studentStats.annualAverage, 15);
  const frEval = studentStats.evaluations.find((e) => e.subjectId === 'sub_fr_c');
  assert.ok(frEval);
  assert.equal(frEval.moyClasse, 14);
  assert.equal(frEval.moyMatiere, 14);
  assert.equal(frEval.classSubjectAverage, 11);

  const classStats = computeClassAnalytics({
    classroomName: '3ème A',
    selectedPeriod: 2,
    threshold: 10,
    classrooms,
    students,
    subjects,
    grades,
  });
  assert.equal(classStats.periodSeries[0].passRatePct, 50);
  assert.equal(classStats.periodSeries[1].passRatePct, 100);

  const schoolStats = computeSchoolAnalytics({
    selectedPeriod: 1,
    threshold: 10,
    classrooms,
    students,
    subjects,
    grades,
  });
  assert.equal(schoolStats.totalActiveStudents, 3);
  assert.equal(schoolStats.evaluatedCount, 3);
  assert.equal(schoolStats.passedCount, 2); // c1 (14) and l1 (14)
  assert.equal(schoolStats.overallPassRatePct, 66.7);
  assert.equal(schoolStats.overallAverage, 12); // (14 + 8 + 14) / 3
});

test('computeClassCouncilMatrix builds ordered student x subject matrix with absences and retard counts', () => {
  const students = [
    makeStudent('c1', 'Koffi', 'Afi', '3ème A', 'Collège'),
    makeStudent('c2', 'Mensah', 'Yao', '3ème A', 'Collège'),
  ];
  const grades: GradeRecord[] = [
    makeGrade('g1', 'c1', '3ème A', 'sub_fr_c', 'Français', 1, 14),
    makeGrade('g2', 'c1', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 16),
    makeGrade('g3', 'c2', '3ème A', 'sub_fr_c', 'Français', 1, 9),
    makeGrade('g4', 'c2', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 9),
  ];
  const attendanceEvents: AttendanceEvent[] = [
    {
      id: 'att1',
      ownerId: 'u1',
      schoolId: 's1',
      studentId: 'c2',
      studentName: 'Mensah Yao',
      classe: '3ème A',
      trimester: 1,
      type: 'absence',
      hours: 3,
      subjectName: 'Français',
      teacherEmail: 'p@ecole.tg',
      teacherName: 'Prof',
      dateIso: '2026-11-20',
      justified: false,
    },
    {
      id: 'att2',
      ownerId: 'u1',
      schoolId: 's1',
      studentId: 'c2',
      studentName: 'Mensah Yao',
      classe: '3ème A',
      trimester: 1,
      type: 'retard',
      hours: 0,
      subjectName: 'Mathématiques',
      teacherEmail: 'p@ecole.tg',
      teacherName: 'Prof',
      dateIso: '2026-11-21',
      justified: false,
    },
    {
      id: 'att3',
      ownerId: 'u1',
      schoolId: 's1',
      studentId: 'c2',
      studentName: 'Mensah Yao',
      classe: '3ème A',
      trimester: 1,
      type: 'retard',
      hours: 0,
      subjectName: 'Mathématiques',
      teacherEmail: 'p@ecole.tg',
      teacherName: 'Prof',
      dateIso: '2026-11-22',
      justified: false,
    },
  ];

  const matrix = computeClassCouncilMatrix({
    classroomName: '3ème A',
    trimester: 1,
    threshold: 10,
    classrooms,
    students,
    subjects,
    grades,
    attendanceEvents,
  });

  assert.equal(matrix.rows.length, 2);
  assert.equal(matrix.rows[0].student.id, 'c1');
  assert.equal(matrix.rows[0].average, 15);
  assert.equal(matrix.rows[0].passed, true);
  assert.equal(matrix.rows[1].student.id, 'c2');
  assert.equal(matrix.rows[1].absenceHours, 3);
  assert.equal(matrix.rows[1].retardCount, 2);
  assert.equal(matrix.rows[1].passed, false);
  assert.equal(matrix.subjectClassAverages['sub_fr_c'], 11.5);
});

test('Facultative subjects only add points above 10*coef without increasing totalCoef and never block ungraded students', () => {
  const localSubjects: Subject[] = [
    ...subjects,
    { id: 'sub_esp_fac', ownerId: 'u1', schoolId: 's1', name: 'Espagnol', cycle: 'Collège', coef: 1, facultatif: true },
    { id: 'sub_mus_fac', ownerId: 'u1', schoolId: 's1', name: 'Musique', cycle: 'Collège', coef: 2, facultatif: true },
  ];
  const localStudents = [
    makeStudent('f1', 'Abalo', 'Komi', '3ème A', 'Collège'),
    makeStudent('f2', 'Tete', 'Ama', '3ème A', 'Collège'),
    makeStudent('f3', 'Yao', 'Sena', '3ème A', 'Collège'),
  ];
  const localGrades: GradeRecord[] = [
    // f1: core avg = (12*3 + 12*3)/6 = 12.00; Espagnol (fac coef 1) = 14 -> +4 pts; Musique (fac coef 2) = 8 -> 0 pt
    // Total = (72 + 4) / 6 = 12.67
    makeGrade('gf1_fr', 'f1', '3ème A', 'sub_fr_c', 'Français', 1, 12),
    makeGrade('gf1_ma', 'f1', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 12),
    makeGrade('gf1_esp', 'f1', '3ème A', 'sub_esp_fac', 'Espagnol', 1, 14),
    makeGrade('gf1_mus', 'f1', '3ème A', 'sub_mus_fac', 'Musique', 1, 8),
    // f2: only partial devoir=15 in Musique (fac coef 2) -> moy=15 -> bonus (15-10)*2 = +10 pts; core avg = 10 -> (60 + 10)/6 = 11.67
    makeGrade('gf2_fr', 'f2', '3ème A', 'sub_fr_c', 'Français', 1, 10),
    makeGrade('gf2_ma', 'f2', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 10),
    {
      id: 'gf2_mus',
      ownerId: 'u1',
      schoolId: 's1',
      studentId: 'f2',
      classe: '3ème A',
      subjectId: 'sub_mus_fac',
      subjectName: 'Musique',
      coef: 2,
      trimester: 1,
      int1: null,
      int2: null,
      devoir: 15,
      compo: null,
    },
    // f3: no facultative grades entered at all -> core avg = 11.00 cleanly
    makeGrade('gf3_fr', 'f3', '3ème A', 'sub_fr_c', 'Français', 1, 11),
    makeGrade('gf3_ma', 'f3', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 11),
  ];

  const s1Summary = computeStudentPeriodSummary(localStudents[0], 1, classrooms, localSubjects, localGrades);
  assert.equal(s1Summary.totalCoef, 6);
  assert.equal(s1Summary.average, 12.67);
  const s1Analytics = computeStudentAnalytics({
    student: localStudents[0],
    selectedPeriod: 1,
    threshold: 10,
    classrooms,
    students: localStudents,
    subjects: localSubjects,
    grades: localGrades,
  });
  assert.equal(s1Analytics.selectedPeriodSummary?.studentAverage, 12.67);

  const s2Summary = computeStudentPeriodSummary(localStudents[1], 1, classrooms, localSubjects, localGrades);
  assert.equal(s2Summary.totalCoef, 6);
  assert.equal(s2Summary.average, 11.67);

  const s3Summary = computeStudentPeriodSummary(localStudents[2], 1, classrooms, localSubjects, localGrades);
  assert.equal(s3Summary.totalCoef, 6);
  assert.equal(s3Summary.average, 11);
  // Unevaluated facultative subjects should not inflate totalSubjectCount
  assert.equal(s3Summary.totalSubjectCount, 2);

  const proc = computeClassProclamation({
    classroomName: '3ème A',
    trimester: 1,
    threshold: 10,
    classrooms,
    students: localStudents,
    subjects: localSubjects,
    grades: localGrades,
  });
  assert.equal(proc.evaluatedCount, 3);
  assert.equal(proc.admittedCount, 3);
  assert.equal(proc.admitted[0].student.id, 'f1');
  assert.equal(proc.admitted[1].student.id, 'f2');
  assert.equal(proc.admitted[2].student.id, 'f3');
});

test('Bulletin computation honors includeFacultative=true vs includeFacultative=false while keeping mandatory EPS', () => {
  const localSubjects: Subject[] = [
    ...subjects,
    { id: 'sub_eps_req', ownerId: 'u1', schoolId: 's1', name: 'EPS', cycle: 'Collège', coef: 1, facultatif: false },
    { id: 'sub_esp_fac', ownerId: 'u1', schoolId: 's1', name: 'Espagnol', cycle: 'Collège', coef: 1, facultatif: true },
  ];
  const localStudents = [makeStudent('b1', 'Mensah', 'Afi', '3ème A', 'Collège')];
  const localGrades: GradeRecord[] = [
    makeGrade('gb1_fr', 'b1', '3ème A', 'sub_fr_c', 'Français', 1, 12),
    makeGrade('gb1_ma', 'b1', '3ème A', 'sub_ma_c', 'Mathématiques', 1, 12),
    makeGrade('gb1_eps', 'b1', '3ème A', 'sub_eps_req', 'EPS', 1, 14),
    makeGrade('gb1_esp', 'b1', '3ème A', 'sub_esp_fac', 'Espagnol', 1, 16),
  ];

  // With facultative displayed (Oui): core = (36 + 36 + 14) = 86, bonus = (16-10)*1 = +6 -> 92 / 7 = 13.14
  const withFac = computeClassroomBulletins({
    classroomName: '3ème A',
    trimester: 1,
    students: localStudents,
    classrooms,
    subjects: localSubjects,
    grades: localGrades,
    remarks: [],
    includeFacultative: true,
  });
  assert.equal(withFac.length, 1);
  assert.equal(withFac[0].subjectRows.some((r) => r.subject.name === 'Espagnol'), true);
  assert.equal(withFac[0].subjectRows.some((r) => r.subject.name === 'EPS'), true);
  assert.equal(withFac[0].totalCoef, 7);
  assert.equal(withFac[0].studentAvg, 13.14);

  // With facultative masked (Non): only core + mandatory EPS remain -> 86 / 7 = 12.29
  const withoutFac = computeClassroomBulletins({
    classroomName: '3ème A',
    trimester: 1,
    students: localStudents,
    classrooms,
    subjects: localSubjects,
    grades: localGrades,
    remarks: [],
    includeFacultative: false,
  });
  assert.equal(withoutFac.length, 1);
  assert.equal(withoutFac[0].subjectRows.some((r) => r.subject.name === 'Espagnol'), false);
  assert.equal(withoutFac[0].subjectRows.some((r) => r.subject.name === 'EPS'), true);
  assert.equal(withoutFac[0].totalCoef, 7);
  assert.equal(withoutFac[0].studentAvg, 12.29);

  const directAvgWithoutFac = computeStudentGeneralAverage(
    localStudents[0],
    1,
    localSubjects,
    localGrades,
    classrooms,
    { includeFacultative: false }
  );
  assert.equal(directAvgWithoutFac.average, 12.29);

  assert.equal(getSchoolBulletinFacultativeDefault({ showFacultativeOnBulletin: false }), false);
  assert.equal(getSchoolBulletinFacultativeDefault({ showFacultativeOnBulletin: true }), true);
  assert.equal(getSchoolBulletinFacultativeDefault({}), true);
});

