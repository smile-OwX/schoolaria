export type CycleType = 'Collège' | 'Lycée';
export type UserRole = 'admin' | 'censeur' | 'secretaire' | 'teacher' | 'parent';
export type MembershipRole = 'censeur' | 'secretaire' | 'teacher' | 'parent';
export type ClassroomMotif = 'maths-physique' | 'lettres-philo' | 'sciences-nat' | 'general';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Directeur · Admin Suprême',
  censeur: 'Censeur · Pédagogie & Notes',
  secretaire: 'Secrétaire · Inscriptions & Listes',
  teacher: 'Professeur',
  parent: 'Parent / Élève',
};

export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  admin: 'Directeur',
  censeur: 'Censeur',
  secretaire: 'Secrétaire',
  teacher: 'Professeur',
  parent: 'Parent',
};

import type { SchoolUniformTheme } from '../lib/schoolTheme.ts';
export type { SchoolUniformTheme } from '../lib/schoolTheme.ts';
import {
  canBatchPrintBulletinsForRole,
  canChangeSchoolThemeForRole,
  canEditBulletinsForRole,
  canEditGradesForRole,
  canManageClassesForRole,
  canManageLeadershipForRole,
  canManageStudentsForRole,
  canManageSubjectsForRole,
  canManageTitulaireForRole,
  canManageYearLifecycleForRole,
  canNotifyParentsForRole,
} from '../lib/rolePermissions.ts';

export function isSchoolWideStaffRole(role: UserRole): boolean {
  return role === 'admin' || role === 'censeur' || role === 'secretaire';
}

export const canEditGrades = canEditGradesForRole;
export const canManageSubjects = canManageSubjectsForRole;
export const canManageStudents = canManageStudentsForRole;
export const canManageClasses = canManageClassesForRole;
export const canManageTitulaire = canManageTitulaireForRole;
export const canEditBulletins = canEditBulletinsForRole;
export const canBatchPrintBulletins = canBatchPrintBulletinsForRole;
export const canManageLeadership = canManageLeadershipForRole;
export const canManageYearLifecycle = canManageYearLifecycleForRole;
export const canChangeSchoolTheme = canChangeSchoolThemeForRole;
export const canNotifyParents = canNotifyParentsForRole;

export interface ClassDefinition {
  name: string;
  cycle: CycleType;
  label: string;
  level?: string;
  series?: string;
  motif?: ClassroomMotif;
  accentColor?: string;
  slogan?: string;
}

export const CYCLES: Record<CycleType, ClassDefinition[]> = {
  Collège: [
    {
      name: '6ème A',
      cycle: 'Collège',
      label: 'Sixième · Section A',
      level: '6ème',
      series: 'Section A · Adaptation & Sciences',
      motif: 'general',
      accentColor: '#6d28d9',
      slogan: 'Rigueur & autonomie dès l’entrée au collège',
    },
    {
      name: '6ème B',
      cycle: 'Collège',
      label: 'Sixième · Section B',
      level: '6ème',
      series: 'Section B · Langues & Culture',
      motif: 'lettres-philo',
      accentColor: '#4338ca',
      slogan: 'Esprit d’équipe et curiosité intellectuelle',
    },
    {
      name: '5ème A',
      cycle: 'Collège',
      label: 'Cinquième · Section A',
      level: '5ème',
      series: 'Section A · Observation & SVT',
      motif: 'sciences-nat',
      accentColor: '#0f766e',
      slogan: 'Expérimenter et comprendre la nature',
    },
    {
      name: '5ème B',
      cycle: 'Collège',
      label: 'Cinquième · Section B',
      level: '5ème',
      series: 'Section B · Expression & Calcul',
      motif: 'general',
      accentColor: '#0369a1',
      slogan: 'Progresser avec méthode chaque jour',
    },
    {
      name: '4ème A',
      cycle: 'Collège',
      label: 'Quatrième · Section A',
      level: '4ème',
      series: 'Section A · Physique & Lettres',
      motif: 'lettres-philo',
      accentColor: '#a21caf',
      slogan: 'Construire son raisonnement scientifique et littéraire',
    },
    {
      name: '4ème B',
      cycle: 'Collège',
      label: 'Quatrième · Section B',
      level: '4ème',
      series: 'Section B · Sciences & Expression',
      motif: 'maths-physique',
      accentColor: '#7c3aed',
      slogan: 'Approfondir la méthode et la rigueur scientifique',
    },
    {
      name: '3ème A',
      cycle: 'Collège',
      label: 'Troisième · Section A',
      level: '3ème',
      series: 'Objectif BEPC · Maths & Physique',
      motif: 'maths-physique',
      accentColor: '#5b21b6',
      slogan: 'Cap sur le BEPC · Section A',
    },
    {
      name: '3ème B',
      cycle: 'Collège',
      label: 'Troisième · Section B',
      level: '3ème',
      series: 'Objectif BEPC · Polyvalent',
      motif: 'maths-physique',
      accentColor: '#be123c',
      slogan: 'Cap sur le BEPC · Section B',
    },
  ],
  Lycée: [
    {
      name: '2nde A4',
      cycle: 'Lycée',
      label: 'Seconde Littéraire',
      level: '2nde',
      series: 'Série A · Lettres & Langues',
      motif: 'lettres-philo',
      accentColor: '#b45309',
      slogan: 'Maîtrise du verbe, culture & pensée critique',
    },
    {
      name: '2nde CD',
      cycle: 'Lycée',
      label: 'Seconde Scientifique',
      level: '2nde',
      series: 'Séries C/D · Sciences',
      motif: 'maths-physique',
      accentColor: '#4338ca',
      slogan: 'Rigueur mathématique & démarche expérimentale',
    },
    {
      name: '1ère A4',
      cycle: 'Lycée',
      label: 'Première Littéraire',
      level: '1ère',
      series: 'Série A · Lettres & Philo',
      motif: 'lettres-philo',
      accentColor: '#be123c',
      slogan: 'Humanités classiques, analyse & expression',
    },
    {
      name: '1ère C',
      cycle: 'Lycée',
      label: 'Première Maths & Physique',
      level: '1ère',
      series: 'Série C · Maths & Sciences Physiques',
      motif: 'maths-physique',
      accentColor: '#0284c7',
      slogan: 'Excellence en Mathématiques & Physique-Chimie',
    },
    {
      name: '1ère D',
      cycle: 'Lycée',
      label: 'Première Scientifique',
      level: '1ère',
      series: 'Série D · SVT, Maths & Physique',
      motif: 'sciences-nat',
      accentColor: '#047857',
      slogan: 'Observer, modéliser et démontrer avec précision',
    },
    {
      name: 'Tle A4',
      cycle: 'Lycée',
      label: 'Terminale Littéraire',
      level: 'Terminale',
      series: 'Série A · Philosophie & Lettres',
      motif: 'lettres-philo',
      accentColor: '#9f1239',
      slogan: 'Objectif Bac A · Excellence littéraire et philosophique',
    },
    {
      name: 'Tle C',
      cycle: 'Lycée',
      label: 'Terminale Maths & Physique',
      level: 'Terminale',
      series: 'Série C · Sciences Exactes',
      motif: 'maths-physique',
      accentColor: '#4f46e5',
      slogan: 'Objectif Bac C · Mathématiques & Physique-Chimie',
    },
    {
      name: 'Tle D',
      cycle: 'Lycée',
      label: 'Terminale Scientifique',
      level: 'Terminale',
      series: 'Série D · Sciences Expérimentales',
      motif: 'sciences-nat',
      accentColor: '#5b21b6',
      slogan: 'Objectif Bac D · SVT, Physique & Mathématiques',
    },
  ],
};

export const ALL_CLASSES: ClassDefinition[] = [
  ...CYCLES.Collège,
  ...CYCLES.Lycée,
];

export const LEVEL_SUGGESTIONS: Record<CycleType, string[]> = {
  Collège: ['6ème', '5ème', '4ème', '3ème'],
  Lycée: ['2nde', '1ère', 'Terminale'],
};

export interface ClassPresetOption {
  name: string;
  level: string;
  cycle: CycleType;
  series: string;
  motif: ClassroomMotif;
  accentColor: string;
}

export const STANDARD_CLASS_PRESETS: readonly ClassPresetOption[] = [
  { name: '6e A', level: '6ème', cycle: 'Collège', series: 'Section A · Adaptation', motif: 'general', accentColor: '#6d28d9' },
  { name: '6e B', level: '6ème', cycle: 'Collège', series: 'Section B · Langues', motif: 'lettres-philo', accentColor: '#4338ca' },
  { name: '5e', level: '5ème', cycle: 'Collège', series: 'Cycle Collège · Observation', motif: 'sciences-nat', accentColor: '#0f766e' },
  { name: '4e', level: '4ème', cycle: 'Collège', series: 'Cycle Collège · Sciences', motif: 'maths-physique', accentColor: '#7c3aed' },
  { name: '3e', level: '3ème', cycle: 'Collège', series: 'Objectif BEPC', motif: 'maths-physique', accentColor: '#5b21b6' },
  { name: '2nde A', level: '2nde', cycle: 'Lycée', series: 'Série A · Lettres & Langues', motif: 'lettres-philo', accentColor: '#b45309' },
  { name: '2nde CD', level: '2nde', cycle: 'Lycée', series: 'Séries C/D · Sciences', motif: 'maths-physique', accentColor: '#4338ca' },
  { name: '1re A4', level: '1ère', cycle: 'Lycée', series: 'Série A · Lettres & Philo', motif: 'lettres-philo', accentColor: '#be123c' },
  { name: '1re C', level: '1ère', cycle: 'Lycée', series: 'Série C · Maths & Physique', motif: 'maths-physique', accentColor: '#0284c7' },
  { name: '1re D', level: '1ère', cycle: 'Lycée', series: 'Série D · SVT & Sciences', motif: 'sciences-nat', accentColor: '#047857' },
  { name: 'Tle A4', level: 'Terminale', cycle: 'Lycée', series: 'Série A · Philo & Lettres', motif: 'lettres-philo', accentColor: '#9f1239' },
  { name: 'Tle C', level: 'Terminale', cycle: 'Lycée', series: 'Série C · Maths & Physique', motif: 'maths-physique', accentColor: '#4f46e5' },
  { name: 'Tle D', level: 'Terminale', cycle: 'Lycée', series: 'Série D · Sciences Exp.', motif: 'sciences-nat', accentColor: '#5b21b6' },
];

export function getCycleForClass(classe: string, classrooms?: Classroom[]): CycleType {
  const fromDynamic = classrooms?.find((c) => c.name === classe);
  if (fromDynamic && (fromDynamic.cycle === 'Collège' || fromDynamic.cycle === 'Lycée')) {
    return fromDynamic.cycle;
  }
  const found = ALL_CLASSES.find((c) => c.name === classe);
  if (found) return found.cycle;
  const lower = classe.toLowerCase();
  if (
    lower.startsWith('2nd') ||
    lower.startsWith('1èr') ||
    lower.startsWith('1er') ||
    lower.startsWith('1re') ||
    lower.startsWith('tle') ||
    lower.startsWith('term')
  ) {
    return 'Lycée';
  }
  return 'Collège';
}

export function getPeriodsForCycle(cycle: CycleType): Array<1 | 2 | 3> {
  return cycle === 'Lycée' ? [1, 2] : [1, 2, 3];
}

export function getPeriodNoun(cycle: CycleType): 'Semestre' | 'Trimestre' {
  return cycle === 'Lycée' ? 'Semestre' : 'Trimestre';
}

export function getPeriodLabel(cycle: CycleType, period: 1 | 2 | 3): string {
  if (cycle === 'Lycée') {
    const safePeriod = period === 3 ? 2 : period;
    return `Semestre ${safePeriod}`;
  }
  return `Trimestre ${period}`;
}

export function getPeriodShortLabel(cycle: CycleType, period: 1 | 2 | 3): string {
  if (cycle === 'Lycée') {
    const safePeriod = period === 3 ? 2 : period;
    return `S${safePeriod}`;
  }
  return `T${period}`;
}

function normalizeClassCompareKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function getClassProgressionRank(name: string, cycleHint?: CycleType): number {
  const n = normalizeClassCompareKey(name);
  if (/^6/.test(n) || n.includes('sixieme')) return 10;
  if (/^5/.test(n) || n.includes('cinquieme')) return 20;
  if (/^4/.test(n) || n.includes('quatrieme')) return 30;
  if (/^3/.test(n) || n.includes('troisieme')) return 40;
  if (/^2nd/.test(n) || /^2e\b/.test(n) || n.includes('seconde')) return 50;
  if (/^1er/.test(n) || /^1re/.test(n) || n.includes('premiere')) return 60;
  if (/^tle/.test(n) || n.includes('terminale')) return 70;
  return cycleHint === 'Lycée' ? 85 : 45;
}

function getSeriesSuffixRank(name: string): number {
  const n = normalizeClassCompareKey(name);
  if (/\ba4\b/.test(n) || /\ba\b$/.test(n)) return 1;
  if (/\bb\b$/.test(n)) return 2;
  if (/\bcd\b/.test(n)) return 3;
  if (/\bc\b$/.test(n)) return 4;
  if (/\bd\b$/.test(n)) return 5;
  return 10;
}

export function compareClassNames(a: string, b: string): number {
  const rankA = getClassProgressionRank(a);
  const rankB = getClassProgressionRank(b);
  if (rankA !== rankB) return rankA - rankB;
  const sufA = getSeriesSuffixRank(a);
  const sufB = getSeriesSuffixRank(b);
  if (sufA !== sufB) return sufA - sufB;
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
}

export function sortClassrooms<T extends Pick<Classroom, 'name' | 'cycle'>>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const rankA = getClassProgressionRank(a.name, a.cycle);
    const rankB = getClassProgressionRank(b.name, b.cycle);
    if (rankA !== rankB) return rankA - rankB;
    const sufA = getSeriesSuffixRank(a.name);
    const sufB = getSeriesSuffixRank(b.name);
    if (sufA !== sufB) return sufA - sufB;
    return a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' });
  });
}

export interface ProgressionRecommendation {
  action: 'promote' | 'graduate';
  targetClasse: string;
  targetCycle: CycleType;
}

export function getNextProgressionTarget(
  currentClasse: string,
  availableClassrooms: Array<Pick<Classroom, 'name' | 'cycle'>>
): ProgressionRecommendation {
  const rank = getClassProgressionRank(currentClasse);
  const sorted = sortClassrooms(availableClassrooms);
  const suffixMatch = currentClasse.trim().match(/\s+([AB]|A4|CD|C|D)$/i);
  const suffix = suffixMatch ? suffixMatch[1].toUpperCase() : '';

  const findNextByRank = (targetRank: number, preferredSuffixes: string[]): string | null => {
    const candidates = sorted.filter((c) => getClassProgressionRank(c.name, c.cycle) === targetRank);
    if (candidates.length === 0) return null;
    for (const pref of preferredSuffixes) {
      const exact = candidates.find((c) => c.name.toUpperCase().endsWith(` ${pref}`) || c.name.toUpperCase().endsWith(pref));
      if (exact) return exact.name;
    }
    return candidates[0].name;
  };

  if (rank === 10) {
    const target = findNextByRank(20, [suffix || 'A', 'A']) || (suffix === 'B' ? '5ème B' : '5ème A');
    return { action: 'promote', targetClasse: target, targetCycle: 'Collège' };
  }
  if (rank === 20) {
    const target = findNextByRank(30, [suffix || 'A', 'A']) || (suffix === 'B' ? '4ème B' : '4ème A');
    return { action: 'promote', targetClasse: target, targetCycle: 'Collège' };
  }
  if (rank === 30) {
    const target = findNextByRank(40, [suffix || 'A', 'A']) || (suffix === 'B' ? '3ème B' : '3ème A');
    return { action: 'promote', targetClasse: target, targetCycle: 'Collège' };
  }
  if (rank === 40) {
    const target = findNextByRank(50, ['CD', 'A4']) || '2nde CD';
    return { action: 'promote', targetClasse: target, targetCycle: 'Lycée' };
  }
  if (rank === 50) {
    const pref = suffix === 'A4' ? ['A4', 'D', 'C'] : ['D', 'C', 'A4'];
    const target = findNextByRank(60, pref) || (suffix === 'A4' ? '1ère A4' : '1ère D');
    return { action: 'promote', targetClasse: target, targetCycle: 'Lycée' };
  }
  if (rank === 60) {
    const pref = suffix ? [suffix] : ['D', 'A4', 'C'];
    const target = findNextByRank(70, pref) || (suffix ? `Tle ${suffix}` : 'Tle D');
    return { action: 'promote', targetClasse: target, targetCycle: 'Lycée' };
  }
  return {
    action: 'graduate',
    targetClasse: 'Diplômé / Sortant',
    targetCycle: 'Lycée',
  };
}

export interface ClassroomThemeInfo {
  motif: ClassroomMotif;
  accentColor: string;
  series: string;
  slogan: string;
  symbols: string[];
  badgeLabel: string;
  gradientClass: string;
  surfaceTintClass: string;
}

const COLOR_STYLES_BY_HEX: Record<string, { gradientClass: string; surfaceTintClass: string }> = {
  '#059669': {
    gradientClass: 'from-emerald-600 via-teal-600 to-violet-700',
    surfaceTintClass: 'bg-emerald-50/90 border-emerald-300/80 hover:border-emerald-500',
  },
  '#047857': {
    gradientClass: 'from-emerald-600 via-teal-700 to-indigo-800',
    surfaceTintClass: 'bg-emerald-50/90 border-emerald-300/80 hover:border-emerald-500',
  },
  '#0f766e': {
    gradientClass: 'from-teal-600 via-emerald-700 to-violet-800',
    surfaceTintClass: 'bg-teal-50/90 border-teal-300/80 hover:border-teal-500',
  },
  '#0284c7': {
    gradientClass: 'from-sky-600 via-blue-600 to-violet-700',
    surfaceTintClass: 'bg-sky-50/90 border-sky-300/80 hover:border-sky-500',
  },
  '#0369a1': {
    gradientClass: 'from-sky-600 via-cyan-700 to-indigo-800',
    surfaceTintClass: 'bg-sky-50/90 border-sky-300/80 hover:border-sky-500',
  },
  '#4f46e5': {
    gradientClass: 'from-indigo-600 via-violet-600 to-purple-800',
    surfaceTintClass: 'bg-indigo-50/90 border-indigo-300/80 hover:border-indigo-500',
  },
  '#4338ca': {
    gradientClass: 'from-indigo-700 via-blue-700 to-violet-900',
    surfaceTintClass: 'bg-indigo-50/90 border-indigo-300/80 hover:border-indigo-500',
  },
  '#7c3aed': {
    gradientClass: 'from-violet-600 via-purple-600 to-indigo-700',
    surfaceTintClass: 'bg-violet-100/80 border-violet-300/85 hover:border-violet-500',
  },
  '#6d28d9': {
    gradientClass: 'from-violet-700 via-purple-700 to-indigo-800',
    surfaceTintClass: 'bg-violet-100/80 border-violet-300/85 hover:border-violet-500',
  },
  '#5b21b6': {
    gradientClass: 'from-violet-800 via-indigo-800 to-purple-950',
    surfaceTintClass: 'bg-violet-100/85 border-violet-300/90 hover:border-violet-600',
  },
  '#9333ea': {
    gradientClass: 'from-purple-600 via-fuchsia-600 to-violet-800',
    surfaceTintClass: 'bg-purple-100/80 border-purple-300/85 hover:border-purple-500',
  },
  '#a21caf': {
    gradientClass: 'from-fuchsia-700 via-purple-700 to-violet-800',
    surfaceTintClass: 'bg-fuchsia-50/90 border-fuchsia-300/80 hover:border-fuchsia-500',
  },
  '#d97706': {
    gradientClass: 'from-amber-500 via-orange-600 to-violet-700',
    surfaceTintClass: 'bg-amber-50/90 border-amber-300/80 hover:border-amber-500',
  },
  '#b45309': {
    gradientClass: 'from-amber-600 via-rose-600 to-violet-700',
    surfaceTintClass: 'bg-amber-50/90 border-amber-300/80 hover:border-amber-500',
  },
  '#be123c': {
    gradientClass: 'from-rose-600 via-pink-700 to-violet-800',
    surfaceTintClass: 'bg-rose-50/90 border-rose-300/80 hover:border-rose-500',
  },
  '#9f1239': {
    gradientClass: 'from-rose-700 via-fuchsia-800 to-violet-900',
    surfaceTintClass: 'bg-rose-50/90 border-rose-300/80 hover:border-rose-500',
  },
};

export function getClassroomTheme(classe: string, classroom?: Classroom): ClassroomThemeInfo {
  const preset = ALL_CLASSES.find((c) => c.name === classe);
  const cycle = classroom?.cycle ?? getCycleForClass(classe);
  const motif: ClassroomMotif =
    classroom?.motif ??
    preset?.motif ??
    (cycle === 'Lycée'
      ? classe.toUpperCase().includes('A')
        ? 'lettres-philo'
        : 'maths-physique'
      : 'general');

  const accentColor = classroom?.accentColor ?? preset?.accentColor ?? '#6d28d9';
  const series = classroom?.series || preset?.series || '';
  const slogan = classroom?.slogan || preset?.slogan || '';
  const colorLook = COLOR_STYLES_BY_HEX[accentColor.toLowerCase()];

  if (motif === 'lettres-philo') {
    return {
      motif,
      accentColor,
      series: series || 'Lettres & Culture',
      slogan: slogan || '« Penser par soi-même et maîtriser le discours »',
      symbols: ['Φ', 'Ψ', 'Logos', 'A4'],
      badgeLabel: cycle === 'Collège' ? 'Lettres & Langues' : 'Lettres & Philo',
      gradientClass: colorLook?.gradientClass ?? 'from-amber-600 via-rose-600 to-violet-700',
      surfaceTintClass: colorLook?.surfaceTintClass ?? 'bg-amber-50/90 border-amber-300/80 hover:border-amber-500',
    };
  }
  if (motif === 'sciences-nat') {
    return {
      motif,
      accentColor,
      series: series || 'Sciences Naturelles & SVT',
      slogan: slogan || '« Comprendre le vivant et la matière »',
      symbols: ['ADN', 'O₂', 'ΔG', 'ATP'],
      badgeLabel: 'Sciences & SVT',
      gradientClass: colorLook?.gradientClass ?? 'from-emerald-600 via-teal-600 to-indigo-700',
      surfaceTintClass: colorLook?.surfaceTintClass ?? 'bg-emerald-50/90 border-emerald-300/80 hover:border-emerald-500',
    };
  }
  if (motif === 'maths-physique') {
    return {
      motif,
      accentColor,
      series: series || 'Maths & Sciences Physiques',
      slogan: slogan || '« E = mc² · L’exactitude au service de l’excellence »',
      symbols: ['∑', '∫', 'E=mc²', 'Δ'],
      badgeLabel: 'Maths & Physique',
      gradientClass: colorLook?.gradientClass ?? 'from-indigo-700 via-violet-700 to-purple-800',
      surfaceTintClass: colorLook?.surfaceTintClass ?? 'bg-indigo-50/90 border-indigo-300/80 hover:border-indigo-500',
    };
  }

  return {
    motif,
    accentColor,
    series: series || `${cycle} · Programme officiel`,
    slogan: slogan || 'Discipline · Travail · Réussite collective',
    symbols: ['π', '∑', '√x'],
    badgeLabel: 'Section Collège',
    gradientClass: colorLook?.gradientClass ?? 'from-violet-700 via-purple-700 to-indigo-800',
    surfaceTintClass: colorLook?.surfaceTintClass ?? 'bg-violet-100/80 border-violet-300/85 hover:border-violet-500',
  };
}

export type SchoolServerMode = 'schoolaria' | 'school_local';

export interface SchoolProfile {
  id: string;
  ownerId: string;
  schoolName: string;
  adminName: string;
  academicYear: string;
  endOfYearDate?: string;
  motto?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  registrationCode?: string;
  theme?: SchoolUniformTheme;
  serverMode?: SchoolServerMode;
  localServerLabel?: string;
  localServerUrl?: string;
  lastSyncAtIso?: string;
  lastSyncDirection?: 'schoolaria_to_local' | 'local_to_schoolaria';
  showFacultativeOnBulletin?: boolean;
  ownerEmail?: string;
  censeurEmails?: string[];
  censeurNames?: string[];
  teacherEmails?: string[];
  memberEmails?: string[];
  staffEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function getSchoolBulletinFacultativeDefault(
  school?: Pick<SchoolProfile, 'showFacultativeOnBulletin'> | null
): boolean {
  return school?.showFacultativeOnBulletin !== false;
}

export interface Classroom {
  id: string;
  ownerId: string;
  schoolId: string;
  name: string;
  level: string;
  cycle: CycleType;
  series?: string;
  motif: ClassroomMotif;
  accentColor: string;
  room?: string;
  headTeacher?: string;
  headTeacherEmail?: string;
  slogan?: string;
  closingDate?: string;
  teacherEmails?: string[];
  memberEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Membership {
  id: string;
  ownerId: string;
  schoolId: string;
  memberEmail: string;
  memberName: string;
  role: MembershipRole;
  assignedClasses?: string[];
  assignedSubject?: string;
  assignedSubjects?: string[];
  childStudentIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function isTeacherTitulaire(
  classroom: Pick<Classroom, 'headTeacher' | 'headTeacherEmail'> | undefined,
  teacher: Pick<Membership, 'memberName' | 'memberEmail'> | null | undefined
): boolean {
  if (!classroom || !teacher) return false;
  const clsEmail = (classroom.headTeacherEmail ?? '').trim().toLowerCase();
  const memEmail = (teacher.memberEmail ?? '').trim().toLowerCase();
  if (clsEmail && memEmail) {
    return clsEmail === memEmail;
  }
  const clsName = (classroom.headTeacher ?? '').trim().toLowerCase();
  const memName = (teacher.memberName ?? '').trim().toLowerCase();
  return Boolean(clsName && memName && clsName === memName);
}

export interface StudentArchiveSummary {
  studentId: string;
  matricule: string;
  fullName: string;
  classe: string;
  cycle: CycleType;
  sexe: 'M' | 'F';
  annualAverage: number | null;
  decision: 'promote' | 'repeat' | 'graduate' | 'withdraw';
  nextClasse: string;
}

export interface AcademicArchive {
  id: string;
  ownerId: string;
  schoolId: string;
  academicYear: string;
  closedAtIso: string;
  endOfYearDate?: string;
  closedByEmail: string;
  closedByName: string;
  totalStudents: number;
  promotedCount: number;
  repeatedCount: number;
  graduatedCount: number;
  withdrawnCount: number;
  classSummaries: Array<{
    classe: string;
    cycle: CycleType;
    effectif: number;
    average: number | null;
  }>;
  studentRecords: StudentArchiveSummary[];
  createdAt?: unknown;
}

export interface Student {
  id: string;
  ownerId: string;
  schoolId: string;
  matricule: string;
  nom: string;
  prenoms: string;
  sexe: 'M' | 'F';
  age: number;
  cycle: CycleType;
  classe: string;
  guardianName?: string;
  guardianPhone?: string;
  parentEmail?: string;
  studentEmail?: string;
  teacherEmails?: string[];
  status: 'actif' | 'archive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentLock {
  id: string;
  ownerId: string;
  schoolId: string;
  studentId: string;
  studentEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceOption {
  key: string;
  school: SchoolProfile;
  role: UserRole;
  membership: Membership | null;
  studentLocked?: boolean;
}

export interface Subject {
  id: string;
  ownerId: string;
  schoolId: string;
  name: string;
  cycle: CycleType;
  coef: number;
  facultatif?: boolean;
  teacherName?: string;
  memberEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GradeRecord {
  id: string;
  ownerId: string;
  schoolId: string;
  studentId: string;
  classe: string;
  subjectId: string;
  subjectName: string;
  coef: number;
  trimester: 1 | 2 | 3;
  int1: number | null;
  int2: number | null;
  devoir: number | null;
  compo: number | null;
  examBlancMode?: 'none' | 'devoir' | 'compo';
  appreciation?: string;
  parentEmail?: string;
  teacherEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BulletinRemark {
  id: string;
  ownerId: string;
  schoolId: string;
  studentId: string;
  trimester: 1 | 2 | 3;
  absences: number;
  conduite?: string;
  decision?: string;
  generalRemark?: string;
  parentEmail?: string;
  teacherEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MessageItem {
  id: string;
  ownerId: string;
  schoolId: string;
  senderId?: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  senderRole: UserRole;
  recipientEmail: string;
  recipientName: string;
  studentId?: string;
  studentName?: string;
  classe?: string;
  subject: string;
  body: string;
  read: boolean;
  managementEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationDurationPreset = '24h' | '3d' | '7d' | '30d' | 'permanent';

export interface NotificationDurationOption {
  id: NotificationDurationPreset;
  label: string;
  durationMs: number | null;
}

export const NOTIFICATION_DURATION_OPTIONS: readonly NotificationDurationOption[] = [
  { id: 'permanent', label: 'Permanent (jusqu’à suppression manuelle)', durationMs: null },
  { id: '24h', label: '24 heures', durationMs: 24 * 60 * 60 * 1000 },
  { id: '3d', label: '3 jours', durationMs: 3 * 24 * 60 * 60 * 1000 },
  { id: '7d', label: '7 jours', durationMs: 7 * 24 * 60 * 60 * 1000 },
  { id: '30d', label: '30 jours', durationMs: 30 * 24 * 60 * 60 * 1000 },
];

export interface NotificationItem {
  id: string;
  ownerId: string;
  schoolId: string;
  authorId?: string;
  type: 'grade' | 'absence' | 'announcement' | 'timetable';
  title: string;
  message: string;
  targetClasse?: string;
  studentId?: string;
  audienceEmails: string[];
  dismissedByEmails?: string[];
  createdByEmail: string;
  createdByName: string;
  createdByRole?: UserRole;
  read: boolean;
  expiresAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TimetableDay = 'Lundi' | 'Mardi' | 'Mercredi' | 'Jeudi' | 'Vendredi' | 'Samedi';

export const TIMETABLE_DAYS: readonly TimetableDay[] = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
];

export interface TimetableSlot {
  id: string;
  ownerId: string;
  schoolId: string;
  classe: string;
  day: TimetableDay;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  subjectName: string;
  teacherEmail: string;
  teacherName: string;
  room?: string;
  teacherEmails?: string[];
  memberEmails?: string[];
  managementEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceEvent {
  id: string;
  ownerId: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  classe: string;
  trimester: 1 | 2 | 3;
  type: 'absence' | 'retard';
  hours: number;
  subjectName: string;
  teacherEmail: string;
  teacherName: string;
  dateIso: string; // YYYY-MM-DD
  justified: boolean;
  note?: string;
  parentEmail?: string;
  teacherEmails?: string[];
  managementEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PeriodLock {
  id: string;
  ownerId: string;
  schoolId: string;
  cycle: CycleType;
  trimester: 1 | 2 | 3;
  locked: boolean;
  lockedByEmail: string;
  lockedByName: string;
  lockedAtIso: string;
  managementEmails?: string[];
  memberEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function getCycleSlugForLock(cycle: CycleType): 'primaire' | 'college' | 'lycee' {
  if (cycle === 'Lycée') return 'lycee';
  if (cycle === 'Collège') return 'college';
  return 'primaire';
}

export function getPeriodLockDocId(
  schoolId: string,
  cycle: CycleType,
  trimester: 1 | 2 | 3
): string {
  return `plock_${schoolId}_${getCycleSlugForLock(cycle)}_T${trimester}`;
}

export function getTimestampMs(ts: unknown): number | null {
  if (ts === null || ts === undefined || ts === '') return null;
  if (ts instanceof Date) {
    const ms = ts.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof ts === 'number') {
    return Number.isFinite(ts) ? ts : null;
  }
  if (typeof ts === 'string') {
    const ms = Date.parse(ts);
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof ts === 'object') {
    const maybe = ts as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof maybe.toDate === 'function') {
      const ms = maybe.toDate().getTime();
      return Number.isNaN(ms) ? null : ms;
    }
    if (typeof maybe.seconds === 'number' && Number.isFinite(maybe.seconds)) {
      return maybe.seconds * 1000;
    }
  }
  return null;
}

export function computeNotificationExpiresAt(
  preset: NotificationDurationPreset,
  nowMs: number = Date.now()
): Date | null {
  const option = NOTIFICATION_DURATION_OPTIONS.find((o) => o.id === preset);
  if (!option || option.durationMs === null) return null;
  return new Date(nowMs + option.durationMs);
}

export function isNotificationExpired(
  notif: Pick<NotificationItem, 'expiresAt'>,
  nowMs: number = Date.now()
): boolean {
  const expMs = getTimestampMs(notif.expiresAt);
  if (expMs === null) return false;
  return expMs <= nowMs;
}

export function isNotificationVisibleForUser(
  notif: Pick<NotificationItem, 'expiresAt' | 'dismissedByEmails'>,
  userEmail?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (isNotificationExpired(notif, nowMs)) return false;
  const cleanUser = (userEmail ?? '').trim().toLowerCase();
  if (cleanUser && Array.isArray(notif.dismissedByEmails)) {
    if (notif.dismissedByEmails.some((e) => (e ?? '').trim().toLowerCase() === cleanUser)) {
      return false;
    }
  }
  return true;
}

export const DEFAULT_SUBJECTS_BY_CYCLE: Record<CycleType, Array<{ name: string; coef: number }>> = {
  Collège: [
    { name: 'Français', coef: 3 },
    { name: 'Histoire-Géographie', coef: 2 },
    { name: 'ECM', coef: 2 },
    { name: 'Anglais', coef: 2 },
    { name: 'Mathématiques', coef: 3 },
    { name: 'PCT', coef: 3 },
    { name: 'SVT', coef: 2 },
    { name: 'Agriculture', coef: 1 },
    { name: 'EPS', coef: 1 },
    { name: 'AM', coef: 1 },
  ],
  Lycée: [
    { name: 'Français', coef: 3 },
    { name: 'Philosophie', coef: 2 },
    { name: 'Histoire-Géographie', coef: 2 },
    { name: 'Anglais (LV1)', coef: 2 },
    { name: 'Allemand', coef: 2 },
    { name: 'Mathématiques', coef: 3 },
    { name: 'Physique-Chimie', coef: 3 },
    { name: 'SVT', coef: 3 },
    { name: 'ECM', coef: 2 },
    { name: 'EPS', coef: 1 },
    { name: 'AM', coef: 1 },
  ],
};

export type TogoSubjectKey =
  | 'francais'
  | 'philosophie'
  | 'histgeo'
  | 'ecm'
  | 'anglais'
  | 'lv2'
  | 'maths'
  | 'physique'
  | 'svt'
  | 'agriculture'
  | 'eps'
  | 'am'
  | 'custom';

export function normalizeSubjectKey(name: string): TogoSubjectKey {
  const n = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (n.includes('francais')) return 'francais';
  if (n.includes('philo')) return 'philosophie';
  if (n.includes('hist') || n.includes('geog')) return 'histgeo';
  if (n === 'ecm' || n.includes('civique') || n.includes('morale')) return 'ecm';
  if (n.includes('allemand') || n === 'lv2' || n.startsWith('lv2 ')) return 'lv2';
  if (n.includes('anglais') || n.includes('lv1')) return 'anglais';
  if (n.includes('math')) return 'maths';
  if (n === 'eps' || n.startsWith('eps ') || n.includes('sport') || n.includes('education physique')) return 'eps';
  if (n === 'pct' || n.startsWith('pct ') || n.includes('physique') || n.includes('chimie')) return 'physique';
  if (n.includes('svt') || n.includes('sciences de la vie')) return 'svt';
  if (n === 'agri' || n.includes('agricult') || n.includes('agronom')) return 'agriculture';
  if (
    n === 'am' ||
    n.startsWith('am ') ||
    n.includes('arts menagers') ||
    n.includes('enseignement menager') ||
    n.includes('dessin')
  ) {
    return 'am';
  }
  return 'custom';
}

export interface TogoClassProfile {
  cycle: CycleType;
  level: '6e' | '5e' | '4e' | '3e' | '2nde' | '1re' | 'Tle';
  series: 'A' | 'C' | 'D' | 'CD' | null;
}

export function parseTogoClassProfile(classe: string, classroom?: Classroom): TogoClassProfile {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const cleanClasse = norm(classe);
  const cleanMeta = norm(`${classroom?.level ?? ''} ${classroom?.series ?? ''}`);
  const combined = `${cleanClasse} ${cleanMeta}`;

  const isLycee =
    classroom?.cycle === 'Lycée' ||
    /\b(2nd|2nde|seconde|1er|1ere|1re|premiere|tle|term|terminale)\b/.test(combined);

  if (isLycee) {
    let level: '2nde' | '1re' | 'Tle' = '2nde';
    if (/\b(tle|term|terminale)\b/.test(combined)) level = 'Tle';
    else if (/\b(1er|1ere|1re|premiere)\b/.test(combined)) level = '1re';

    let series: 'A' | 'C' | 'D' | 'CD' = 'D';
    if (/\bcd[1-9]?\b|c\/d|c-d/.test(cleanClasse) || /\bcd[1-9]?\b|c\/d|c-d/.test(cleanMeta)) series = 'CD';
    else if (/\ba(?:4|[1-9])?\b/.test(cleanClasse) || /\b(?:serie|section)\s+a(?:4|[1-9])?\b|\ba4\b|litteraire/.test(cleanMeta)) series = 'A';
    else if (/\bc[1-9]?\b/.test(cleanClasse) || /\b(?:serie|section)\s+c[1-9]?\b/.test(cleanMeta)) series = 'C';
    else if (/\bd[1-9]?\b/.test(cleanClasse) || /\b(?:serie|section)\s+d[1-9]?\b/.test(cleanMeta)) series = 'D';
    else if (level === '2nde') series = 'CD';

    return { cycle: 'Lycée', level, series };
  }

  let level: '6e' | '5e' | '4e' | '3e' = '6e';
  if (/\b3/.test(combined)) level = '3e';
  else if (/\b4/.test(combined)) level = '4e';
  else if (/\b5/.test(combined)) level = '5e';
  else level = '6e';

  return { cycle: 'Collège', level, series: null };
}

/**
 * Référentiel officiel des coefficients au Togo (Collège 1er cycle 2022-2023 & Lycée 2nd cycle Séries A, C, D)
 */
export function getTogoSubjectCoef(
  classe: string,
  subjectName: string,
  fallbackCoef: number,
  classroom?: Classroom
): number {
  const key = normalizeSubjectKey(subjectName);
  if (key === 'custom') return fallbackCoef;

  const profile = parseTogoClassProfile(classe, classroom);

  if (profile.cycle === 'Collège') {
    if (profile.level === '6e' || profile.level === '5e') {
      return 1;
    }
    // 4ème & 3ème
    const coefs4e3e: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
      francais: 3,
      maths: 3,
      physique: 3, // PCT
      histgeo: 2,
      ecm: 2,
      anglais: 2,
      svt: 2,
      agriculture: 1,
      eps: 1,
      am: 1,
      philosophie: 1,
      lv2: 1,
    };
    return coefs4e3e[key];
  }

  // Lycée — Seconde
  if (profile.level === '2nde') {
    if (profile.series === 'A') {
      const coefs2ndeA: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
        francais: 4,
        maths: 2,
        physique: 1,
        svt: 1,
        agriculture: 0,
        histgeo: 3,
        anglais: 3,
        lv2: 2,
        ecm: 2,
        eps: 1,
        am: 1,
        philosophie: 2,
      };
      return coefs2ndeA[key];
    }
    // 2nde C / D / CD
    const coefs2ndeCD: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
      francais: 2,
      maths: 4,
      physique: 3,
      svt: 3,
      agriculture: 0,
      histgeo: 2,
      anglais: 2,
      lv2: 2,
      ecm: 2,
      eps: 1,
      am: 1,
      philosophie: 2,
    };
    return coefs2ndeCD[key];
  }

  // Lycée — Première (1re)
  if (profile.level === '1re') {
    if (profile.series === 'A') {
      const coefs1reA: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
        francais: 4,
        philosophie: 3,
        histgeo: 3,
        anglais: 3,
        lv2: 2,
        maths: 2,
        physique: 1,
        svt: 1,
        agriculture: 0,
        ecm: 2,
        eps: 1,
        am: 1,
      };
      return coefs1reA[key];
    }
    if (profile.series === 'C') {
      const coefs1reC: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
        francais: 2,
        philosophie: 2,
        histgeo: 2,
        anglais: 2,
        lv2: 2,
        maths: 5,
        physique: 4,
        svt: 2,
        agriculture: 0,
        ecm: 2,
        eps: 1,
        am: 1,
      };
      return coefs1reC[key];
    }
    // 1re D / CD
    const coefs1reD: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
      francais: 2,
      philosophie: 2,
      histgeo: 2,
      anglais: 2,
      lv2: 2,
      maths: 3,
      physique: 3,
      svt: 4,
      agriculture: 0,
      ecm: 2,
      eps: 1,
      am: 1,
    };
    return coefs1reD[key];
  }

  // Lycée — Terminale (Tle) : plus d'ECM en Terminale
  if (profile.series === 'A') {
    const coefsTleA: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
      francais: 3,
      philosophie: 4,
      histgeo: 3,
      anglais: 3,
      lv2: 2,
      maths: 1,
      physique: 1,
      svt: 1,
      agriculture: 0,
      ecm: 0,
      eps: 1,
      am: 1,
    };
    return coefsTleA[key];
  }
  if (profile.series === 'C') {
    const coefsTleC: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
      francais: 2,
      philosophie: 2,
      histgeo: 2,
      anglais: 2,
      lv2: 2,
      maths: 5,
      physique: 4,
      svt: 2,
      agriculture: 0,
      ecm: 0,
      eps: 1,
      am: 1,
    };
    return coefsTleC[key];
  }
  // Tle D / CD
  const coefsTleD: Record<Exclude<TogoSubjectKey, 'custom'>, number> = {
    francais: 2,
    philosophie: 2,
    histgeo: 2,
    anglais: 2,
    lv2: 2,
    maths: 3,
    physique: 3,
    svt: 4,
    agriculture: 0,
    ecm: 0,
    eps: 1,
    am: 1,
  };
  return coefsTleD[key];
}

const SUBJECT_ORDER: Record<TogoSubjectKey, number> = {
  francais: 1,
  philosophie: 2,
  histgeo: 3,
  ecm: 4,
  anglais: 5,
  lv2: 6,
  maths: 7,
  physique: 8,
  svt: 9,
  agriculture: 10,
  eps: 11,
  am: 12,
  custom: 50,
};

export function getEffectiveSubjectsForClass(
  classe: string,
  allSubjects: Subject[],
  classroom?: Classroom,
  studentGrades?: GradeRecord[]
): Subject[] {
  const profile = parseTogoClassProfile(classe, classroom);
  const gradedSubjectIds = new Set((studentGrades ?? []).map((g) => g.subjectId));

  const filtered = allSubjects
    .filter((sub) => sub.cycle === profile.cycle)
    .filter((sub) => {
      if (gradedSubjectIds.has(sub.id)) return true;
      if (sub.facultatif) return true;
      const key = normalizeSubjectKey(sub.name);
      if (profile.cycle === 'Collège' && (key === 'philosophie' || key === 'lv2')) {
        return false;
      }
      if (profile.level === '2nde' && key === 'philosophie') return false;
      if (profile.level === 'Tle' && key === 'ecm') return false;
      if (profile.cycle === 'Lycée' && key === 'agriculture') return false;
      if (key === 'lv2' && profile.series !== 'A') return false;
      return true;
    })
    .map((sub) => {
      if (sub.facultatif) {
        return {
          ...sub,
          coef: Math.min(10, Math.max(1, Number(sub.coef) || 1)),
        };
      }
      const key = normalizeSubjectKey(sub.name);
      const displayName =
        profile.cycle === 'Collège' && key === 'physique'
          ? 'PCT'
          : profile.cycle === 'Lycée' && key === 'anglais' && sub.name.toLowerCase() === 'anglais'
          ? 'Anglais (LV1)'
          : !sub.facultatif && key === 'lv2' && sub.name.toLowerCase().includes('espagnol')
          ? 'Allemand'
          : sub.name;
      return {
        ...sub,
        name: displayName,
        coef: getTogoSubjectCoef(classe, sub.name, sub.coef, classroom),
      };
    });

  // Deduplicate standard keys (keep graded or first matching entry); keep facultative subjects distinct by name
  const seenKeys = new Set<string>();
  const deduped: Subject[] = [];
  for (const sub of filtered) {
    if (sub.facultatif) {
      const facKey = `fac:${sub.name.trim().toLowerCase()}`;
      if (seenKeys.has(facKey) && !gradedSubjectIds.has(sub.id)) continue;
      seenKeys.add(facKey);
    } else {
      const key = normalizeSubjectKey(sub.name);
      if (key !== 'custom') {
        if (seenKeys.has(key) && !gradedSubjectIds.has(sub.id)) continue;
        seenKeys.add(key);
      }
    }
    deduped.push(sub);
  }

  return deduped.sort((a, b) => {
    const orderA = a.facultatif ? 60 : SUBJECT_ORDER[normalizeSubjectKey(a.name)];
    const orderB = b.facultatif ? 60 : SUBJECT_ORDER[normalizeSubjectKey(b.name)];
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });
}

export interface FixedSubjectPreview {
  name: string;
  coef: number;
  facultatif?: boolean;
}

export function buildFixedSubjectsPreviewForClass(
  classe: string,
  existingSubjects: Subject[] = [],
  classroomMeta?: { level?: string; cycle?: CycleType; series?: string }
): FixedSubjectPreview[] {
  const virtualClassroom: Classroom | undefined = classroomMeta?.cycle
    ? {
        id: 'preview',
        ownerId: 'preview',
        schoolId: 'preview',
        name: classe,
        level: classroomMeta.level ?? classe,
        cycle: classroomMeta.cycle,
        series: classroomMeta.series,
        motif: 'general',
        accentColor: '#6d28d9',
      }
    : undefined;
  const profile = parseTogoClassProfile(classe, virtualClassroom);
  const existingForCycle = existingSubjects.filter((s) => s.cycle === profile.cycle);
  const existingKeys = new Set(
    existingForCycle.filter((s) => !s.facultatif).map((s) => normalizeSubjectKey(s.name))
  );

  const mergedSubjects: Subject[] = [...existingForCycle];
  DEFAULT_SUBJECTS_BY_CYCLE[profile.cycle].forEach((def, idx) => {
    const key = normalizeSubjectKey(def.name);
    if (!existingKeys.has(key)) {
      mergedSubjects.push({
        id: `std_${profile.cycle}_${idx}`,
        ownerId: 'std',
        schoolId: 'std',
        name: def.name,
        cycle: profile.cycle,
        coef: def.coef,
      });
    }
  });

  return getEffectiveSubjectsForClass(classe, mergedSubjects, virtualClassroom).map((s) => ({
    name: s.name,
    coef: s.coef,
    facultatif: s.facultatif,
  }));
}

export function computeMoyClasse(grade: Pick<GradeRecord, 'int1' | 'int2' | 'devoir'>): number | null {
  const ints = [grade.int1, grade.int2].filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  const moyInt = ints.length > 0 ? ints.reduce((a, b) => a + b, 0) / ints.length : null;
  const hasDevoir = typeof grade.devoir === 'number' && !Number.isNaN(grade.devoir);

  if (moyInt !== null && hasDevoir) {
    return Number(((moyInt + (grade.devoir as number)) / 2).toFixed(2));
  }
  if (moyInt !== null) return Number(moyInt.toFixed(2));
  if (hasDevoir) return Number((grade.devoir as number).toFixed(2));
  return null;
}

export function computeMoyMatiere(grade: Pick<GradeRecord, 'int1' | 'int2' | 'devoir' | 'compo'>): number | null {
  const moyClasse = computeMoyClasse(grade);
  const hasCompo = typeof grade.compo === 'number' && !Number.isNaN(grade.compo);

  if (moyClasse !== null && hasCompo) {
    return Number(((moyClasse + (grade.compo as number) * 2) / 3).toFixed(2));
  }
  if (hasCompo) return Number((grade.compo as number).toFixed(2));
  return moyClasse;
}

export function getAutoAppreciation(score: number | null): string {
  if (score === null) return 'Non évalué';
  if (score >= 16) return 'Excellent';
  if (score >= 14) return 'Très Bien';
  if (score >= 12) return 'Bien';
  if (score >= 10) return 'Assez Bien';
  if (score >= 8) return 'Passable';
  return 'Insuffisant';
}

export function getMentionFromAverage(avg: number | null): { label: string; tone: 'emerald' | 'violet' | 'amber' | 'rose' } {
  if (avg === null) return { label: 'En attente', tone: 'amber' };
  if (avg >= 16) return { label: 'Tableau d’Honneur · Félicitations', tone: 'emerald' };
  if (avg >= 14) return { label: 'Tableau d’Honneur · Encouragements', tone: 'emerald' };
  if (avg >= 12) return { label: 'Assez Bien · Admis', tone: 'violet' };
  if (avg >= 10) return { label: 'Passable · Admis', tone: 'amber' };
  return { label: 'Insuffisant · À renforcer', tone: 'rose' };
}

export function formatRank(rank: number, total: number): string {
  if (rank <= 0 || total <= 0) return '—';
  const suffix = rank === 1 ? 'er' : 'ème';
  return `${rank}${suffix} / ${total}`;
}

export type AuditLogCategory =
  | 'auth'
  | 'student'
  | 'grade'
  | 'bulletin'
  | 'classroom'
  | 'subject'
  | 'timetable'
  | 'attendance'
  | 'period_lock'
  | 'rbac'
  | 'settings'
  | 'security'
  | 'export'
  | 'archive';

export type AuditLogSeverity = 'info' | 'warning' | 'critical';

export interface AuditLogEntry {
  id: string;
  ownerId: string;
  schoolId: string;
  weekKey: string;
  category: AuditLogCategory;
  severity: AuditLogSeverity;
  action: string;
  details: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: UserRole;
  targetId?: string;
  createdAt?: unknown;
}

export function getISOWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getWeekDateRangeLabel(weekKey: string): string {
  const match = weekKey.match(/^(\d{4})-W(\d{2})$/);
  if (!match) return weekKey;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
  const dow = simple.getUTCDay();
  const monday = new Date(simple);
  if (dow <= 4) {
    monday.setUTCDate(simple.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  } else {
    monday.setUTCDate(simple.getUTCDate() + 8 - dow);
  }
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const fmt = (d: Date) =>
    d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `${fmt(monday)} → ${fmt(sunday)}`;
}

const CANONICAL_SUBJECT_ALIASES: Record<Exclude<TogoSubjectKey, 'custom'>, string[]> = {
  francais: ['francais', 'français'],
  philosophie: ['philosophie', 'philo'],
  histgeo: ['histoire-geographie', 'histoire-géographie', 'hist-geo', 'histoire', 'geographie', 'géographie'],
  ecm: ['ecm', 'education civique et morale', 'éducation civique et morale'],
  anglais: ['anglais', 'anglais (lv1)', 'lv1'],
  lv2: ['allemand', 'lv2 (allemand)', 'lv2'],
  maths: ['mathematiques', 'mathématiques', 'maths'],
  physique: ['pct', 'physique-chimie', 'physique', 'chimie', 'physique chimie'],
  svt: ['svt', 'sciences de la vie et de la terre'],
  agriculture: ['agriculture', 'agri'],
  eps: ['eps', 'education physique et sportive', 'éducation physique et sportive', 'sport'],
  am: ['am', 'arts menagers', 'arts ménagers', 'enseignement menager', 'enseignement ménager'],
};

export function expandTeacherSubjectAllowlist(
  assignedSubject?: string,
  assignedSubjects?: string[]
): string[] {
  const seedItems: string[] = [];
  if (Array.isArray(assignedSubjects)) {
    for (const item of assignedSubjects) {
      if (typeof item === 'string' && item.trim()) {
        seedItems.push(item.trim());
      }
    }
  }
  if (typeof assignedSubject === 'string' && assignedSubject.trim()) {
    const raw = assignedSubject.trim();
    const parts = raw.split(/[,;&+|•·]+|\s+\/\s+/);
    for (const p of parts) {
      const trimmed = p.trim();
      if (trimmed) seedItems.push(trimmed);
    }
    if (parts.length <= 1) {
      seedItems.push(raw);
    }
  }

  // Exact normalized entries first so no custom subject gets truncated by alias expansion
  const out = new Set<string>();
  for (const entry of seedItems) {
    out.add(entry.toLowerCase());
  }
  for (const entry of seedItems) {
    const key = normalizeSubjectKey(entry);
    if (key !== 'custom') {
      for (const alias of CANONICAL_SUBJECT_ALIASES[key]) {
        out.add(alias.toLowerCase());
      }
    }
  }
  return Array.from(out).slice(0, 25);
}

export function doesTeacherMatchSubject(
  member: Pick<Membership, 'assignedSubject' | 'assignedSubjects'> | null | undefined,
  subjectName: string
): boolean {
  if (!member || !subjectName.trim()) return false;
  const allowlist = expandTeacherSubjectAllowlist(
    member.assignedSubject,
    member.assignedSubjects
  );
  if (allowlist.length === 0) return false;
  const stripOptionalLabel = (v: string) =>
    v
      .trim()
      .toLowerCase()
      .replace(/\s*\((facultatif|facultative|fac\.?|optionnel|optionnelle)\)\s*/g, '')
      .trim();
  const targetLower = stripOptionalLabel(subjectName);
  if (allowlist.some((item) => stripOptionalLabel(item) === targetLower)) return true;
  const targetKey = normalizeSubjectKey(targetLower);
  if (targetKey !== 'custom') {
    return allowlist.some((item) => normalizeSubjectKey(item) === targetKey);
  }
  return false;
}

export function isExamClass(classe: string, classroom?: Classroom): boolean {
  const level = parseTogoClassProfile(classe, classroom).level;
  return level === '3e' || level === '1re' || level === 'Tle';
}

export function isSubjectExcludedFromExamBlanc(subjectName: string, facultatif?: boolean): boolean {
  if (facultatif) return false;
  const key = normalizeSubjectKey(subjectName);
  return key === 'eps' || key === 'am';
}
