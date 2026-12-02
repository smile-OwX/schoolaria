import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSignedSyncBundle,
  sanitizeAndDedupeSyncPayload,
  verifyAndSanitizeSyncBundle,
  type SchoolSyncPayload,
} from './syncBundle.ts';

function createMinimalPayload(): SchoolSyncPayload {
  const now = '2026-04-01T10:00:00.000Z';
  return {
    school: {
      id: 'school_exemple_1',
      ownerId: 'dir_uid_1',
      schoolName: 'Lycée Moderne',
      adminName: 'Directeur École',
      academicYear: '2025-2026',
      theme: 'violet',
      showFacultativeOnBulletin: false,
      serverMode: 'schoolaria',
      ownerEmail: 'dir@ecole-exemple.tg',
      censeurEmails: ['censeur@ecole-exemple.tg'],
      censeurNames: ['Censeur École'],
      teacherEmails: ['prof.maths@ecole-exemple.tg'],
      staffEmails: ['dir@ecole-exemple.tg', 'censeur@ecole-exemple.tg', 'secretaire@ecole-exemple.tg', 'prof.maths@ecole-exemple.tg'],
      memberEmails: ['dir@ecole-exemple.tg', 'censeur@ecole-exemple.tg', 'secretaire@ecole-exemple.tg', 'prof.maths@ecole-exemple.tg'],
      createdAt: now,
      updatedAt: now,
    },
    classrooms: [
      {
        id: 'cls_3a',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        name: '3ème A',
        level: '3ème',
        cycle: 'Collège',
        motif: 'general',
        accentColor: '#6d28d9',
        teacherEmails: ['prof.maths@ecole-exemple.tg'],
        memberEmails: ['prof.maths@ecole-exemple.tg'],
        createdAt: now,
        updatedAt: now,
      },
    ],
    memberships: [
      {
        id: 'mem_school_exemple_1_censeur',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        memberEmail: 'censeur@ecole-exemple.tg',
        memberName: 'Censeur École',
        role: 'censeur',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'mem_school_exemple_1_teacher_maths',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        memberEmail: 'prof.maths@ecole-exemple.tg',
        memberName: 'Prof Maths',
        role: 'teacher',
        assignedClasses: ['3ème A'],
        assignedSubject: 'Mathématiques',
        assignedSubjects: ['Mathématiques'],
        createdAt: now,
        updatedAt: now,
      },
    ],
    students: [
      {
        id: 'stu_001',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        matricule: 'MAT-001',
        nom: 'KOFFI',
        prenoms: 'Kodjo',
        sexe: 'M',
        age: 14,
        cycle: 'Collège',
        classe: '3ème A',
        parentEmail: 'parent1@ecole-exemple.tg',
        studentEmail: 'eleve.001@ecole-exemple.tg',
        teacherEmails: ['prof.maths@ecole-exemple.tg'],
        status: 'actif',
        createdAt: now,
        updatedAt: now,
      },
    ],
    studentLocks: [
      {
        id: 'stulock_school_exemple_1_eleve_001',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        studentId: 'stu_001',
        studentEmail: 'eleve.001@ecole-exemple.tg',
        createdAt: now,
        updatedAt: now,
      },
    ],
    subjects: [
      {
        id: 'sub_math',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        name: 'Mathématiques',
        cycle: 'Collège',
        coef: 4,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'sub_eps',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        name: 'EPS',
        cycle: 'Collège',
        coef: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'sub_am',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        name: 'AM',
        cycle: 'Collège',
        coef: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'sub_musique_fac',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        name: 'Musique',
        cycle: 'Collège',
        coef: 1,
        facultatif: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'sub_espagnol_fac',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        name: 'Espagnol',
        cycle: 'Collège',
        coef: 1,
        facultatif: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    grades: [
      {
        id: 'stu_001_sub_math_T1',
        ownerId: 'dir_uid_1',
        schoolId: 'school_exemple_1',
        studentId: 'stu_001',
        classe: '3ème A',
        subjectId: 'sub_math',
        subjectName: 'Mathématiques',
        coef: 4,
        trimester: 1,
        int1: 14,
        int2: 15,
        devoir: 13.5,
        compo: 16,
        examBlancMode: 'compo',
        parentEmail: 'parent1@ecole-exemple.tg',
        teacherEmails: ['prof.maths@ecole-exemple.tg'],
        createdAt: now,
        updatedAt: now,
      },
    ],
    bulletinRemarks: [],
    timetableSlots: [],
    attendanceEvents: [],
    periodLocks: [],
    academicArchives: [],
    messages: [],
    notifications: [],
  };
}

test('buildSignedSyncBundle + verifyAndSanitizeSyncBundle round-trip succeeds and preserves facultative subjects alongside AM', () => {
  const payload = createMinimalPayload();
  const key = 'School-Transfer-Key-2026!';
  const bundle = buildSignedSyncBundle({
    rawPayload: payload,
    direction: 'schoolaria_to_local',
    exportedByEmail: 'dir@ecole-exemple.tg',
    integrityKey: key,
    signatureMode: 'hmac-sha256',
  });

  const verified = verifyAndSanitizeSyncBundle({
    rawBundle: bundle,
    integrityKey: key,
    expectedDirection: 'schoolaria_to_local',
    targetSchoolId: 'school_exemple_1',
    targetOwnerId: 'dir_uid_1',
    targetServerMode: 'school_local',
  });

  assert.equal(verified.valid, true);
  assert.ok(verified.payload);
  assert.equal(verified.payload?.school.serverMode, 'school_local');
  assert.equal(verified.payload?.school.showFacultativeOnBulletin, false);
  assert.equal(verified.payload?.students.length, 1);
  assert.equal(verified.payload?.grades[0].examBlancMode, 'compo');
  const musique = verified.payload?.subjects.find((s) => s.name === 'Musique');
  const am = verified.payload?.subjects.find((s) => s.name === 'AM');
  const espagnol = verified.payload?.subjects.find((s) => s.name === 'Espagnol');
  assert.ok(am);
  assert.ok(musique);
  assert.equal(musique?.facultatif, true);
  assert.equal(musique?.coef, 1);
  assert.ok(espagnol);
  assert.equal(espagnol?.facultatif, true);
});

test('verifyAndSanitizeSyncBundle rejects tampered payload (SHA-256) and wrong integrityKey (HMAC)', () => {
  const payload = createMinimalPayload();
  const key = 'School-Transfer-Key-2026!';
  const bundle = buildSignedSyncBundle({
    rawPayload: payload,
    direction: 'local_to_schoolaria',
    exportedByEmail: 'dir@ecole-exemple.tg',
    integrityKey: key,
    signatureMode: 'hmac-sha256',
  });

  // 1. Wrong integrity key -> HMAC mismatch
  const wrongKeyResult = verifyAndSanitizeSyncBundle({
    rawBundle: bundle,
    integrityKey: 'Wrong-Key-99999',
    expectedDirection: 'local_to_schoolaria',
  });
  assert.equal(wrongKeyResult.valid, false);
  assert.match(wrongKeyResult.error || '', /Signature HMAC invalide/);

  // 2. Tamper with grade after signing -> SHA-256 mismatch
  const tampered = structuredClone(bundle);
  tampered.payload.grades[0].compo = 20;
  const tamperedResult = verifyAndSanitizeSyncBundle({
    rawBundle: tampered,
    integrityKey: key,
    expectedDirection: 'local_to_schoolaria',
  });
  assert.equal(tamperedResult.valid, false);
  assert.match(tamperedResult.error || '', /empreinte SHA-256/);
});

test('verifyAndSanitizeSyncBundle rejects prototype-pollution keys and secrets', () => {
  const payload = createMinimalPayload();
  const key = 'School-Transfer-Key-2026!';
  const bundle = buildSignedSyncBundle({
    rawPayload: payload,
    direction: 'schoolaria_to_local',
    exportedByEmail: 'dir@ecole-exemple.tg',
    integrityKey: key,
  });

  const pollutedJson = JSON.stringify(bundle).replace(
    '"schoolName":"Lycée Moderne"',
    '"schoolName":"Lycée Moderne","passwordHash":"leak","__proto__":{"isAdmin":true}'
  );
  const pollutedObj = JSON.parse(pollutedJson);

  const res = verifyAndSanitizeSyncBundle({
    rawBundle: pollutedObj,
    integrityKey: key,
  });
  assert.equal(res.valid, false);
  assert.match(res.error || '', /Sécurité/);
});

test('sanitizeAndDedupeSyncPayload blocks studentLocks elevation, strips EPS/AM examBlancMode, clamps grades, and deduplicates', () => {
  const payload = createMinimalPayload();
  // Inject privilege escalation attempt: locked student trying to become censeur
  payload.memberships.push({
    id: 'mem_escalation_attempt',
    ownerId: 'dir_uid_1',
    schoolId: 'school_exemple_1',
    memberEmail: 'eleve.001@ecole-exemple.tg',
    memberName: 'Eleve Pirate',
    role: 'censeur',
    createdAt: '2026-04-01T10:00:00.000Z',
    updatedAt: '2026-04-01T10:00:00.000Z',
  });
  // Inject valid-range EPS grade falsely flagged as examBlancMode='compo' -> stripped to 'none'
  payload.grades.push({
    id: 'stu_001_sub_eps_T1',
    ownerId: 'dir_uid_1',
    schoolId: 'school_exemple_1',
    studentId: 'stu_001',
    classe: '3ème A',
    subjectId: 'sub_eps',
    subjectName: 'EPS',
    coef: 1,
    trimester: 1,
    int1: 14,
    int2: 13,
    devoir: 12,
    compo: 15,
    examBlancMode: 'compo',
    createdAt: '2026-04-01T10:00:00.000Z',
    updatedAt: '2026-04-01T10:00:00.000Z',
  });
  // Inject out-of-range grade (int1: 29) -> strictly rejected
  payload.grades.push({
    id: 'stu_001_sub_math_T2',
    ownerId: 'dir_uid_1',
    schoolId: 'school_exemple_1',
    studentId: 'stu_001',
    classe: '3ème A',
    subjectId: 'sub_math',
    subjectName: 'Mathématiques',
    coef: 4,
    trimester: 2,
    int1: 29,
    int2: 12,
    devoir: 12,
    compo: 15,
    examBlancMode: 'none',
    createdAt: '2026-04-01T10:00:00.000Z',
    updatedAt: '2026-04-01T10:00:00.000Z',
  });
  // Duplicate student record (newer timestamp should merge cleanly)
  payload.students.push({
    ...payload.students[0],
    id: 'stu_001_dup',
    age: 15,
    updatedAt: '2026-04-02T12:00:00.000Z',
  });

  const res = sanitizeAndDedupeSyncPayload(payload);
  assert.equal(res.valid, true);
  assert.ok(res.payload);
  assert.ok(res.stats);

  // Student lock escalation blocked
  const escalated = res.payload!.memberships.find((m) => m.memberEmail === 'eleve.001@ecole-exemple.tg');
  assert.equal(escalated, undefined);
  assert.ok(res.stats!.rejectedItems >= 2);

  // EPS examBlancMode stripped to 'none'
  const epsGrade = res.payload!.grades.find((g) => g.subjectName === 'EPS');
  assert.ok(epsGrade);
  assert.equal(epsGrade!.examBlancMode, 'none');

  // Out-of-range grade rejected cleanly
  const badGrade = res.payload!.grades.find((g) => g.id === 'stu_001_sub_math_T2');
  assert.equal(badGrade, undefined);

  // Student deduplicated by matricule keeping newer age=15
  assert.equal(res.payload!.students.length, 1);
  assert.equal(res.payload!.students[0].age, 15);
  assert.ok(res.stats!.duplicatesMerged >= 1);
});
