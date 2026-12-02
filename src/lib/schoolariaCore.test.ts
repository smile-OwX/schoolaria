import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApiUrlFromBase,
  isAllowedCorsOrigin,
  normalizeBaseUrl,
  requiresExternalApiUrlForTarget,
  resolveApiBaseUrl,
} from './apiUrl.ts';
import { formatFirebaseAuthErrorDetails } from './authErrors.ts';
import { filterChildrenForParent } from './parentHelpers.ts';
import {
  buildFixedSubjectsPreviewForClass,
  computeMoyClasse,
  computeMoyMatiere,
  computeNotificationExpiresAt,
  doesTeacherMatchSubject,
  expandTeacherSubjectAllowlist,
  getEffectiveSubjectsForClass,
  isExamClass,
  isNotificationExpired,
  isNotificationVisibleForUser,
  isSubjectExcludedFromExamBlanc,
  parseTogoClassProfile,
} from '../types/school.ts';
import type { Membership, Student, Subject } from '../types/school.ts';

test('normalizeBaseUrl normalizes Vercel URLs and rejects invalid schemes', () => {
  assert.equal(normalizeBaseUrl('https://mon-ecole.vercel.app///'), 'https://mon-ecole.vercel.app');
  assert.equal(normalizeBaseUrl('mon-ecole.vercel.app/'), 'https://mon-ecole.vercel.app');
  assert.equal(normalizeBaseUrl('localhost:3000'), 'http://localhost:3000');
  assert.equal(normalizeBaseUrl('javascript:alert(1)'), '');
  assert.equal(normalizeBaseUrl('   '), '');
});

test('resolveApiBaseUrl prioritizes savedUrl over envUrl and never defaults to AI Studio preview URL', () => {
  assert.equal(
    resolveApiBaseUrl({ savedUrl: 'https://schoolaria.vercel.app/', envUrl: 'https://other.vercel.app' }),
    'https://schoolaria.vercel.app'
  );
  assert.equal(
    resolveApiBaseUrl({ savedUrl: '', envUrl: 'https://schoolaria.vercel.app/' }),
    'https://schoolaria.vercel.app'
  );
  assert.equal(resolveApiBaseUrl({ savedUrl: '', envUrl: '' }), '');
});

test('requiresExternalApiUrlForTarget flags compiled shells when no server URL is configured', () => {
  assert.equal(
    requiresExternalApiUrlForTarget({
      protocol: 'capacitor:',
      isCompiledShell: true,
      resolvedBaseUrl: '',
    }),
    true
  );
  assert.equal(
    requiresExternalApiUrlForTarget({
      protocol: 'https:',
      isCompiledShell: true,
      resolvedBaseUrl: 'https://mon-ecole.vercel.app',
    }),
    false
  );
  assert.equal(
    requiresExternalApiUrlForTarget({
      protocol: 'https:',
      isCompiledShell: false,
      resolvedBaseUrl: '',
    }),
    false
  );
});

test('buildApiUrlFromBase formats full and relative API paths cleanly', () => {
  assert.equal(
    buildApiUrlFromBase('api/logs/archive', 'https://mon-ecole.vercel.app/'),
    'https://mon-ecole.vercel.app/api/logs/archive'
  );
  assert.equal(buildApiUrlFromBase('/api/health', ''), '/api/health');
});

test('isAllowedCorsOrigin allows configured Vercel, Capacitor, Electron, localhost, and blocks unknown origins', () => {
  assert.equal(
    isAllowedCorsOrigin('https://schoolaria-ecole.vercel.app', {
      VERCEL_URL: 'schoolaria-ecole.vercel.app',
    }),
    true
  );
  assert.equal(isAllowedCorsOrigin('https://random-other.vercel.app'), false);
  assert.equal(isAllowedCorsOrigin('capacitor://localhost'), true);
  assert.equal(isAllowedCorsOrigin('http://localhost:45821'), true);
  assert.equal(
    isAllowedCorsOrigin('https://portail.mon-lycee.tg', {
      ALLOWED_CORS_ORIGINS: 'https://portail.mon-lycee.tg',
    }),
    true
  );
  assert.equal(isAllowedCorsOrigin('https://evil-site.example.com'), false);
});

test('formatFirebaseAuthErrorDetails guides parents without Gmail on first connection', () => {
  const invalidMsg = formatFirebaseAuthErrorDetails('auth/invalid-credential', '');
  assert.match(invalidMsg, /1ère connexion/i);

  const invalidEmailMsg = formatFirebaseAuthErrorDetails('auth/invalid-email', '');
  assert.match(invalidEmailMsg, /yahoo|outlook/i);
});

test('filterChildrenForParent matches children via parentEmail even when activeMembership is null', () => {
  const students: Student[] = [
    {
      id: 'stu1',
      ownerId: 'u1',
      schoolId: 's1',
      matricule: 'M1',
      nom: 'ADJAHO',
      prenoms: 'Koffi',
      sexe: 'M',
      age: 12,
      cycle: 'Collège',
      classe: '6ème A',
      parentEmail: 'papa@yahoo.fr',
      status: 'actif',
    },
    {
      id: 'stu2',
      ownerId: 'u1',
      schoolId: 's1',
      matricule: 'M2',
      nom: 'LAWSON',
      prenoms: 'Afi',
      sexe: 'F',
      age: 13,
      cycle: 'Collège',
      classe: '5ème A',
      parentEmail: 'autre@outlook.com',
      status: 'actif',
    },
  ];

  const matchedByEmailOnly = filterChildrenForParent({
    students,
    activeMembership: null,
    parentEmail: 'PAPA@yahoo.fr',
    isPreview: false,
    activeOnly: true,
  });
  assert.equal(matchedByEmailOnly.length, 1);
  assert.equal(matchedByEmailOnly[0].id, 'stu1');

  const membership: Membership = {
    id: 'm1',
    ownerId: 'u1',
    schoolId: 's1',
    memberEmail: 'papa@yahoo.fr',
    memberName: 'M. Adjaho',
    role: 'parent',
    childStudentIds: ['stu1'],
  };
  const matchedByMembership = filterChildrenForParent({
    students,
    activeMembership: membership,
    parentEmail: 'papa@yahoo.fr',
    isPreview: false,
    activeOnly: true,
  });
  assert.equal(matchedByMembership.length, 1);
  assert.equal(matchedByMembership[0].id, 'stu1');
});

test('isAllowedCorsOrigin rejects prefix-spoofed origins and null origin', () => {
  assert.equal(isAllowedCorsOrigin('null'), false);
  assert.equal(isAllowedCorsOrigin('http://localhost.evil.com'), false);
  assert.equal(isAllowedCorsOrigin('https://127.0.0.1.evil.com'), false);
  assert.equal(
    isAllowedCorsOrigin('https://mon-lycee.tg.evil.com', {
      APP_URL: 'https://mon-lycee.tg',
    }),
    false
  );
  assert.equal(
    isAllowedCorsOrigin('https://mon-lycee.tg', {
      APP_URL: 'https://mon-lycee.tg/',
    }),
    true
  );
});

test('parseTogoClassProfile does not misclassify Serie C/D with accented French prepositions as Serie A', () => {
  const profileC = parseTogoClassProfile('1ère C', {
    id: 'c1',
    ownerId: 'u1',
    schoolId: 's1',
    name: '1ère C',
    level: '1ère',
    cycle: 'Lycée',
    series: 'Orientation à dominante scientifique',
    motif: 'maths-physique',
    accentColor: '#0284c7',
  });
  assert.equal(profileC.level, '1re');
  assert.equal(profileC.series, 'C');

  const profileA = parseTogoClassProfile('Tle A4');
  assert.equal(profileA.level, 'Tle');
  assert.equal(profileA.series, 'A');
});

test('computeMoyClasse and computeMoyMatiere follow Togo official weighted formula', () => {
  const moyCl = computeMoyClasse({ int1: 14, int2: 16, devoir: 13 });
  assert.equal(moyCl, 14);
  const moyMat = computeMoyMatiere({ int1: 14, int2: 16, devoir: 13, compo: 17 });
  assert.equal(moyMat, 16);
});

test('filterChildrenForParent attaches parent automatically via guardianPhone when parentEmail is empty', () => {
  const students: Student[] = [
    {
      id: 'stu_phone_1',
      ownerId: 'u1',
      schoolId: 's1',
      matricule: 'M10',
      nom: 'MENSAH',
      prenoms: 'Yao',
      sexe: 'M',
      age: 14,
      cycle: 'Collège',
      classe: '4ème A',
      guardianPhone: '+228 90 12 34 56',
      parentEmail: '',
      status: 'actif',
    },
  ];

  const matched = filterChildrenForParent({
    students,
    activeMembership: null,
    parentEmail: 'tel.22890123456@tel.schoolaria.app',
    isPreview: false,
    activeOnly: true,
  });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].id, 'stu_phone_1');

  const matchedRawPhone = filterChildrenForParent({
    students,
    activeMembership: null,
    parentEmail: '90 12 34 56',
    isPreview: false,
    activeOnly: true,
  });
  assert.equal(matchedRawPhone.length, 1);
  assert.equal(matchedRawPhone[0].id, 'stu_phone_1');
});

test('notification expiration and dismissal helpers filter expired and user-dismissed entries', () => {
  const baseNow = Date.UTC(2026, 10, 1, 10, 0, 0);
  assert.equal(computeNotificationExpiresAt('permanent', baseNow), null);

  const exp24h = computeNotificationExpiresAt('24h', baseNow)!;
  assert.equal(exp24h.getTime() - baseNow, 24 * 60 * 60 * 1000);

  assert.equal(isNotificationExpired({ expiresAt: null }, baseNow), false);
  assert.equal(isNotificationExpired({ expiresAt: exp24h }, baseNow + 1000), false);
  assert.equal(isNotificationExpired({ expiresAt: exp24h }, exp24h.getTime()), true);
  assert.equal(isNotificationExpired({ expiresAt: exp24h }, exp24h.getTime() + 1000), true);

  assert.equal(
    isNotificationVisibleForUser(
      { expiresAt: exp24h, dismissedByEmails: ['parent.a@exemple.com'] },
      'parent.b@exemple.com',
      baseNow + 1000
    ),
    true
  );
  assert.equal(
    isNotificationVisibleForUser(
      { expiresAt: exp24h, dismissedByEmails: ['parent.a@exemple.com'] },
      'parent.a@exemple.com',
      baseNow + 1000
    ),
    false
  );
  assert.equal(
    isNotificationVisibleForUser(
      { expiresAt: exp24h, dismissedByEmails: [] },
      'parent.b@exemple.com',
      exp24h.getTime() + 5000
    ),
    false
  );
});

test('parseTogoClassProfile and buildFixedSubjectsPreviewForClass apply fixed official coefficients for multiple classes', () => {
  assert.deepEqual(parseTogoClassProfile('6e A'), { cycle: 'Collège', level: '6e', series: null });
  assert.deepEqual(parseTogoClassProfile('5e'), { cycle: 'Collège', level: '5e', series: null });
  assert.deepEqual(parseTogoClassProfile('4e'), { cycle: 'Collège', level: '4e', series: null });
  assert.deepEqual(parseTogoClassProfile('3e'), { cycle: 'Collège', level: '3e', series: null });
  assert.deepEqual(parseTogoClassProfile('2nde A'), { cycle: 'Lycée', level: '2nde', series: 'A' });
  assert.deepEqual(parseTogoClassProfile('1re D2'), { cycle: 'Lycée', level: '1re', series: 'D' });
  assert.deepEqual(parseTogoClassProfile('Tle C1'), { cycle: 'Lycée', level: 'Tle', series: 'C' });

  const sixthSubjects = buildFixedSubjectsPreviewForClass('6e B', []);
  assert.ok(sixthSubjects.length >= 9);
  assert.equal(sixthSubjects.every((s) => s.coef === 1), true);

  const thirdSubjects = buildFixedSubjectsPreviewForClass('3e', []);
  const thirdMap = Object.fromEntries(thirdSubjects.map((s) => [s.name, s.coef]));
  assert.equal(thirdMap['Mathématiques'], 3);
  assert.equal(thirdMap['Français'], 3);

  const tleCSubjects = buildFixedSubjectsPreviewForClass('Tle C', []);
  const tleCMap = Object.fromEntries(tleCSubjects.map((s) => [s.name, s.coef]));
  assert.equal(tleCMap['Mathématiques'], 5);
  assert.equal(tleCMap['Physique-Chimie'], 4);

  const firstDSubjects = buildFixedSubjectsPreviewForClass('1re D', []);
  const firstDMap = Object.fromEntries(firstDSubjects.map((s) => [s.name, s.coef]));
  assert.equal(firstDMap['SVT'], 4);
  assert.equal(firstDMap['Mathématiques'], 3);

  const tleASubjects = buildFixedSubjectsPreviewForClass('Tle A4', []);
  const tleAMap = Object.fromEntries(tleASubjects.map((s) => [s.name, s.coef]));
  assert.equal(tleAMap['Philosophie'], 4);
  assert.equal(tleAMap['Français'], 3);
  assert.equal(tleAMap['Agriculture'], undefined);
});

test('Collège includes Agriculture (coef 1) while Lycée excludes it', () => {
  const college6e = buildFixedSubjectsPreviewForClass('6e A', []);
  const map6e = Object.fromEntries(college6e.map((s) => [s.name, s.coef]));
  assert.equal(map6e['Agriculture'], 1);

  const college3e = buildFixedSubjectsPreviewForClass('3e A', []);
  const map3e = Object.fromEntries(college3e.map((s) => [s.name, s.coef]));
  assert.equal(map3e['Agriculture'], 1);

  const lycee1reC = buildFixedSubjectsPreviewForClass('1ère C', []);
  const map1reC = Object.fromEntries(lycee1reC.map((s) => [s.name, s.coef]));
  assert.equal(map1reC['Agriculture'], undefined);
});

test('Multi-subject teacher allowlist matches multiple assigned subjects and rejects unassigned subjects', () => {
  const allowlist = expandTeacherSubjectAllowlist('Mathématiques & PCT', ['Agriculture']);
  assert.ok(allowlist.includes('mathematiques'));
  assert.ok(allowlist.includes('pct'));
  assert.ok(allowlist.includes('physique-chimie'));
  assert.ok(allowlist.includes('agriculture'));

  const teacherMem: Pick<Membership, 'assignedSubject' | 'assignedSubjects'> = {
    assignedSubject: 'Mathématiques & PCT',
    assignedSubjects: allowlist,
  };
  assert.equal(doesTeacherMatchSubject(teacherMem, 'Mathématiques'), true);
  assert.equal(doesTeacherMatchSubject(teacherMem, 'PCT'), true);
  assert.equal(doesTeacherMatchSubject(teacherMem, 'Physique-Chimie'), true);
  assert.equal(doesTeacherMatchSubject(teacherMem, 'Agriculture'), true);
  assert.equal(doesTeacherMatchSubject(teacherMem, 'Français'), false);
  assert.equal(doesTeacherMatchSubject(teacherMem, 'EPS'), false);
  assert.equal(doesTeacherMatchSubject({ assignedSubject: '', assignedSubjects: [] }, 'Mathématiques'), false);
});

test('Exam classes (3e, 1re, Tle) allow Examens Blancs while strictly excluding EPS and AM', () => {
  assert.equal(isExamClass('3ème A'), true);
  assert.equal(isExamClass('3e'), true);
  assert.equal(isExamClass('1ère D'), true);
  assert.equal(isExamClass('Tle A4'), true);
  assert.equal(isExamClass('6ème A'), false);
  assert.equal(isExamClass('4ème B'), false);
  assert.equal(isExamClass('2nde CD'), false);

  assert.equal(isSubjectExcludedFromExamBlanc('EPS'), true);
  assert.equal(isSubjectExcludedFromExamBlanc('Éducation Physique et Sportive'), true);
  assert.equal(isSubjectExcludedFromExamBlanc('AM'), true);
  assert.equal(isSubjectExcludedFromExamBlanc('Arts Ménagers'), true);
  assert.equal(isSubjectExcludedFromExamBlanc('Mathématiques'), false);
  assert.equal(isSubjectExcludedFromExamBlanc('Français'), false);
  assert.equal(isSubjectExcludedFromExamBlanc('Agriculture'), false);
  assert.equal(isSubjectExcludedFromExamBlanc('Musique', true), false);
});

test('Maths coefficients in Serie A4 match the class-level values', () => {
  for (const [classeName, expectedCoef] of [
    ['2nde A4', 2],
    ['1ère A4', 2],
    ['Tle A4', 1],
  ] as const) {
    const preview = buildFixedSubjectsPreviewForClass(classeName, []);
    const map = Object.fromEntries(preview.map((s) => [s.name, s.coef]));
    assert.equal(map['Mathématiques'], expectedCoef, `${classeName} Maths coefficient`);
  }
});

test('A4 coefficients follow the school-provided values for sciences, languages, and humanities', () => {
  for (const [classeName, expected] of [
    ['1ère A4', { 'Mathématiques': 2, 'Physique-Chimie': 1, SVT: 1, Français: 4, 'Anglais (LV1)': 3, Philosophie: 3, Allemand: 2, 'Histoire-Géographie': 3 }],
    ['Tle A4', { 'Mathématiques': 1, 'Physique-Chimie': 1, SVT: 1, Français: 3, 'Anglais (LV1)': 3, Philosophie: 4, Allemand: 2, 'Histoire-Géographie': 3 }],
  ] as const) {
    const preview = buildFixedSubjectsPreviewForClass(classeName, []);
    const map = Object.fromEntries(preview.map((s) => [s.name, s.coef]));
    for (const [subject, coefficient] of Object.entries(expected)) {
      assert.equal(map[subject], coefficient, `${classeName} ${subject} coefficient`);
    }
  }
});

test('School facultative subjects (e.g. Espagnol, Musique) default to coef 1, allow custom coef, and coexist with AM/LV2', () => {
  const subs: Subject[] = [
    { id: 's_fr', ownerId: 'u1', schoolId: 'sc1', name: 'Français', cycle: 'Collège', coef: 3 },
    { id: 's_am', ownerId: 'u1', schoolId: 'sc1', name: 'AM', cycle: 'Collège', coef: 1 },
    { id: 's_esp', ownerId: 'u1', schoolId: 'sc1', name: 'Espagnol', cycle: 'Collège', coef: 1, facultatif: true },
    { id: 's_mus', ownerId: 'u1', schoolId: 'sc1', name: 'Musique', cycle: 'Collège', coef: 2, facultatif: true },
  ];

  const effective3e = getEffectiveSubjectsForClass('3ème A', subs);
  const am = effective3e.find((s) => s.id === 's_am');
  const esp = effective3e.find((s) => s.id === 's_esp');
  const mus = effective3e.find((s) => s.id === 's_mus');

  assert.ok(am);
  assert.ok(esp);
  assert.equal(esp?.coef, 1);
  assert.equal(esp?.facultatif, true);
  assert.ok(mus);
  assert.equal(mus?.coef, 2);
  assert.equal(mus?.facultatif, true);

  const preview3e = buildFixedSubjectsPreviewForClass('3ème A', subs);
  assert.equal(preview3e.some((p) => p.name === 'Espagnol' && p.facultatif === true && p.coef === 1), true);
  assert.equal(preview3e.some((p) => p.name === 'Musique' && p.facultatif === true && p.coef === 2), true);
  assert.equal(preview3e.some((p) => p.name === 'AM' && !p.facultatif), true);
});

test('Allemand is strictly separated from Espagnol (optional) and AM from Musique (optional) for classes and teacher matching', () => {
  const tlePreview = buildFixedSubjectsPreviewForClass('Tle A4', []);
  assert.equal(tlePreview.some((p) => p.name === 'Allemand' && p.coef === 2), true);
  assert.equal(tlePreview.some((p) => p.name.includes('LV2 (Allemand / Espagnol)')), false);

  const allemandTeacher: Pick<Membership, 'assignedSubject' | 'assignedSubjects'> = {
    assignedSubject: 'Allemand',
    assignedSubjects: expandTeacherSubjectAllowlist('Allemand'),
  };
  const espagnolTeacher: Pick<Membership, 'assignedSubject' | 'assignedSubjects'> = {
    assignedSubject: 'Espagnol',
    assignedSubjects: expandTeacherSubjectAllowlist('Espagnol'),
  };
  const amTeacher: Pick<Membership, 'assignedSubject' | 'assignedSubjects'> = {
    assignedSubject: 'AM',
    assignedSubjects: expandTeacherSubjectAllowlist('AM'),
  };
  const musiqueTeacher: Pick<Membership, 'assignedSubject' | 'assignedSubjects'> = {
    assignedSubject: 'Musique',
    assignedSubjects: expandTeacherSubjectAllowlist('Musique'),
  };

  assert.equal(doesTeacherMatchSubject(allemandTeacher, 'Allemand'), true);
  assert.equal(doesTeacherMatchSubject(allemandTeacher, 'Espagnol'), false);
  assert.equal(doesTeacherMatchSubject(espagnolTeacher, 'Espagnol'), true);
  assert.equal(doesTeacherMatchSubject(espagnolTeacher, 'Espagnol (Facultatif)'), true);
  assert.equal(doesTeacherMatchSubject(espagnolTeacher, 'Allemand'), false);

  assert.equal(doesTeacherMatchSubject(amTeacher, 'AM'), true);
  assert.equal(doesTeacherMatchSubject(amTeacher, 'Musique'), false);
  assert.equal(doesTeacherMatchSubject(musiqueTeacher, 'Musique'), true);
  assert.equal(doesTeacherMatchSubject(musiqueTeacher, 'AM'), false);
});

