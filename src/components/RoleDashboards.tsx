import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  ClipboardList,
  BarChart3,
  FileSpreadsheet,
  Database,
  MessageSquare,
  Bell,
  Users,
  Shield,
  BookOpen,
  GraduationCap,
  Trash2,
  Plus,
  Check,
  CheckCircle2,
  AlertTriangle,
  Megaphone,
  ArrowUpRight,
  Archive,
  Briefcase,
  UserCheck,
  Pencil,
  Trophy,
  CalendarDays,
  Play,
  Copy,
  X,
  ShieldCheck,
} from 'lucide-react';
import {
  AttendanceEvent,
  BulletinRemark,
  Classroom,
  CycleType,
  GradeRecord,
  Membership,
  MembershipRole,
  MessageItem,
  NotificationItem,
  SchoolProfile,
  Student,
  Subject,
  TimetableSlot,
  UserRole,
  compareClassNames,
  computeMoyMatiere,
  getClassroomTheme,
  getCycleForClass,
  getEffectiveSubjectsForClass,
  getMentionFromAverage,
  getPeriodLabel,
  getPeriodShortLabel,
  getPeriodsForCycle,
  isTeacherTitulaire,
  sortClassrooms,
} from '../types/school.ts';
import {
  createMembership,
  createSubject,
  deleteMembershipById,
  dismissOrDeleteNotification,
  markNotificationRead,
  normalizeEmail,
  updateClassroomTitulaire,
  updateSubject,
} from '../lib/schoolService.ts';
import { summarizeAttendanceForStudent } from '../lib/timetableUtils.ts';
import { formatReadableFirestoreError } from '../lib/firebase.ts';
import { formatAuthIdentifierForDisplay } from '../lib/phoneAuth.ts';
import { filterChildrenForParent } from '../lib/parentHelpers.ts';
import { ExpressiveModuleCard } from './MaterialMotion.tsx';

export type ActiveTab =
  | 'hub'
  | 'inscription'
  | 'makelist'
  | 'timetable'
  | 'classdetail'
  | 'bulletins'
  | 'stats'
  | 'proclamation'
  | 'messages'
  | 'notifications'
  | 'roles'
  | 'archives'
  | 'audit'
  | 'settings';

interface RoleDashboardProps {
  effectiveRole: UserRole;
  isPreview?: boolean;
  actorEmail?: string;
  activeMembership: Membership | null;
  school: SchoolProfile;
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  remarks: BulletinRemark[];
  messages: MessageItem[];
  notifications: NotificationItem[];
  memberships: Membership[];
  attendanceEvents?: AttendanceEvent[];
  timetableSlots?: TimetableSlot[];
  onNavigate: (tab: ActiveTab) => void;
  onOpenClass: (classe: string) => void;
  onOpenBulletin: (studentId: string, trimester: 1 | 2 | 3) => void;
  onSeedDemo: () => Promise<void>;
}

export function PersonalizedDashboard({
  effectiveRole,
  isPreview = false,
  actorEmail,
  activeMembership,
  school,
  classrooms,
  students,
  subjects,
  grades,
  remarks,
  messages,
  notifications,
  memberships,
  attendanceEvents = [],
  timetableSlots = [],
  onNavigate,
  onOpenClass,
  onOpenBulletin,
  onSeedDemo,
}: RoleDashboardProps) {
  if (effectiveRole === 'teacher') {
    return (
      <TeacherDashboard
        school={school}
        isPreview={isPreview}
        actorEmail={actorEmail}
        activeMembership={activeMembership}
        memberships={memberships}
        classrooms={classrooms}
        students={students}
        grades={grades}
        messages={messages}
        notifications={notifications}
        timetableSlots={timetableSlots}
        onNavigate={onNavigate}
        onOpenClass={onOpenClass}
      />
    );
  }

  if (effectiveRole === 'parent') {
    return (
      <ParentDashboard
        school={school}
        isPreview={isPreview}
        actorEmail={actorEmail}
        activeMembership={activeMembership}
        memberships={memberships}
        classrooms={classrooms}
        students={students}
        subjects={subjects}
        grades={grades}
        remarks={remarks}
        attendanceEvents={attendanceEvents}
        messages={messages}
        notifications={notifications}
        onNavigate={onNavigate}
        onOpenBulletin={onOpenBulletin}
      />
    );
  }

  return (
    <AdminDashboard
      effectiveRole={effectiveRole}
      actorEmail={actorEmail}
      activeMembership={activeMembership}
      school={school}
      classrooms={classrooms}
      students={students}
      grades={grades}
      memberships={memberships}
      messages={messages}
      notifications={notifications}
      timetableSlots={timetableSlots}
      onNavigate={onNavigate}
      onSeedDemo={onSeedDemo}
    />
  );
}

function AdminDashboard({
  effectiveRole,
  actorEmail,
  activeMembership,
  school,
  classrooms,
  students,
  grades,
  memberships,
  messages,
  notifications,
  timetableSlots = [],
  onNavigate,
  onSeedDemo,
}: {
  effectiveRole: UserRole;
  actorEmail?: string;
  activeMembership: Membership | null;
  school: SchoolProfile;
  classrooms: Classroom[];
  students: Student[];
  grades: GradeRecord[];
  memberships: Membership[];
  messages: MessageItem[];
  notifications: NotificationItem[];
  timetableSlots?: TimetableSlot[];
  onNavigate: (tab: ActiveTab) => void;
  onSeedDemo: () => Promise<void>;
}) {
  const [seeding, setSeeding] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);

  const activeStudents = students.filter(
    (s) => s.status === 'actif' && (s.cycle === 'Collège' || s.cycle === 'Lycée')
  );
  const activeClassrooms = classrooms.filter(
    (c) => c.cycle === 'Collège' || c.cycle === 'Lycée'
  );
  const activeClassCount =
    activeClassrooms.length > 0
      ? activeClassrooms.length
      : new Set(activeStudents.map((s) => s.classe)).size;
  const titulaireAssignedCount = activeClassrooms.filter((c) => Boolean(c.headTeacher?.trim())).length;
  const computedAverages = grades
    .map((g) => computeMoyMatiere(g))
    .filter((v): v is number => v !== null);
  const overallAvg =
    computedAverages.length > 0
      ? (computedAverages.reduce((a, b) => a + b, 0) / computedAverages.length).toFixed(2)
      : '—';

  const teachersCount = memberships.filter((m) => m.role === 'teacher').length;
  const parentsCount = memberships.filter((m) => m.role === 'parent').length;
  const cleanActor = (actorEmail ?? '').trim().toLowerCase();
  const unreadMessages = messages.filter(
    (m) => !m.read && (!cleanActor || m.senderEmail.trim().toLowerCase() !== cleanActor)
  ).length;

  const isDirector = effectiveRole === 'admin';
  const isCenseur = effectiveRole === 'censeur';
  const isSecretaire = effectiveRole === 'secretaire';

  const handleSeed = async () => {
    setSeeding(true);
    setSeedError(null);
    try {
      await onSeedDemo();
    } catch (err: unknown) {
      setSeedError(formatReadableFirestoreError(err, 'Erreur lors du chargement des données.'));
    } finally {
      setSeeding(false);
    }
  };


  const primaryActions = useMemo(() => {
    if (isSecretaire) {
      return [
        {
          id: 'inscription' as ActiveTab,
          title: 'Inscriptions & Dossiers',
          subtitle: 'Inscrire, modifier ou supprimer un élève et gérer les dossiers scolaires',
          icon: UserPlus,
          accent: 'theme-btn-primary',
        },
        {
          id: 'makelist' as ActiveTab,
          title: 'Classes & Listes',
          subtitle: 'Créer ou supprimer des classes et consulter les effectifs en lecture seule',
          icon: ClipboardList,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'bulletins' as ActiveTab,
          title: 'Édition & Impression PDF',
          subtitle: 'Consulter et imprimer les bulletins (lots PDF) sans modification de notes',
          icon: FileSpreadsheet,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'timetable' as ActiveTab,
          title: 'Emplois du temps',
          subtitle: 'Consulter les horaires par classe ou par professeur (lecture seule)',
          icon: CalendarDays,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'archives' as ActiveTab,
          title: 'Archives annuelles',
          subtitle: 'Consulter les listes et résultats archivés des années précédentes',
          icon: Archive,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'messages' as ActiveTab,
          title: 'Messagerie équipe & direction',
          subtitle: `${messages.length} échange(s) · ${unreadMessages} non lu(s) avec Directeur, Censeur & Profs`,
          icon: MessageSquare,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'notifications' as ActiveTab,
          title: 'Notifications équipe',
          subtitle: `Notifier Directeur, Censeur et Professeurs uniquement (${notifications.length})`,
          icon: Megaphone,
          accent: 'bg-emerald-100 text-emerald-800',
        },
      ];
    }

    if (isCenseur) {
      return [
        {
          id: 'makelist' as ActiveTab,
          title: 'Classes & Notes (Make List)',
          subtitle: 'Créer ou supprimer des classes (coefficients fixes) et saisir les notes',
          icon: ClipboardList,
          accent: 'theme-btn-primary',
        },
        {
          id: 'timetable' as ActiveTab,
          title: 'Emplois du temps (Censeur)',
          subtitle: `${timetableSlots.length} créneau(x) permanents (${school.academicYear}) · Rappel prof 15 min avant chaque cours`,
          icon: CalendarDays,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'bulletins' as ActiveTab,
          title: 'Bulletins & Suivi',
          subtitle: 'Saisir les appréciations et générer les bulletins PDF/Word',
          icon: FileSpreadsheet,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'stats' as ActiveTab,
          title: 'Suivi & Statistiques',
          subtitle: 'Graphes d’évolution et % par élève, par classe et sur l’école entière',
          icon: BarChart3,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'proclamation' as ActiveTab,
          title: 'Proclamation & Conseil',
          subtitle: 'Classement 1er → dernier, matrice Conseil de classe & clôture de période',
          icon: Trophy,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'roles' as ActiveTab,
          title: 'Secrétaire, Profs & Parents',
          subtitle: `${teachersCount} enseignant(s) · ${parentsCount} parent(s) · Secrétariat`,
          icon: Shield,
          accent: 'bg-emerald-100 text-emerald-800',
        },
        {
          id: 'messages' as ActiveTab,
          title: 'Messagerie sécurisée',
          subtitle: `${messages.length} échange(s) · ${unreadMessages} non lu(s) avec tout l’établissement`,
          icon: MessageSquare,
          accent: 'theme-pill-soft border',
        },
        {
          id: 'notifications' as ActiveTab,
          title: 'Annonces & Alertes',
          subtitle: `Diffuser à tout l’établissement, parents et profs (${notifications.length})`,
          icon: Megaphone,
          accent: 'bg-amber-100 text-amber-800',
        },
      ];
    }

    return [
      {
        id: 'makelist' as ActiveTab,
        title: 'Classes & Divisions',
        subtitle: `${activeClassCount} classe(s) · Ajouter ou supprimer des classes (coefficients fixes)`,
        icon: ClipboardList,
        accent: 'theme-btn-primary',
      },
      {
        id: 'timetable' as ActiveTab,
        title: 'Emplois du temps',
        subtitle: `${timetableSlots.length} créneau(x) permanents (${school.academicYear}) gérés par le Censeur`,
        icon: CalendarDays,
        accent: 'theme-pill-soft border',
      },
      {
        id: 'roles' as ActiveTab,
        title: 'Direction, Profs & Parents (RBAC)',
        subtitle: `Nommer Censeur, Secrétaire · ${teachersCount} Prof(s) · ${parentsCount} Parent(s)`,
        icon: Shield,
        accent: 'theme-pill-soft border',
      },
      {
        id: 'bulletins' as ActiveTab,
        title: 'Bulletins & Suivi',
        subtitle: 'Consulter et imprimer les bulletins PDF des classes (lecture seule)',
        icon: FileSpreadsheet,
        accent: 'theme-pill-soft border',
      },
      {
        id: 'stats' as ActiveTab,
        title: 'Suivi & Statistiques',
        subtitle: 'Graphes d’évolution et % par élève, par classe et sur l’école entière',
        icon: BarChart3,
        accent: 'theme-pill-soft border',
      },
      {
        id: 'archives' as ActiveTab,
        title: 'Archives annuelles',
        subtitle: 'Historique des clôtures et promotions annuelles',
        icon: Archive,
        accent: 'theme-pill-soft border',
      },
      {
        id: 'audit' as ActiveTab,
        title: 'Journaux & Sécurité',
        subtitle: 'Traçabilité des actions, rôles et verrouillage élèves',
        icon: Shield,
        accent: 'theme-pill-soft border',
      },
      {
        id: 'messages' as ActiveTab,
        title: 'Messagerie sécurisée',
        subtitle: `${messages.length} échange(s) · ${unreadMessages} non lu(s) avec tout l’établissement`,
        icon: MessageSquare,
        accent: 'theme-pill-soft border',
      },
      {
        id: 'notifications' as ActiveTab,
        title: 'Annonces officielles',
        subtitle: `Notifier tout l’établissement ou une classe (${notifications.length})`,
        icon: Megaphone,
        accent: 'bg-emerald-100 text-emerald-800',
      },
    ];
  }, [isSecretaire, isCenseur, activeClassCount, timetableSlots.length, messages.length, unreadMessages, notifications.length, teachersCount, parentsCount]);

  const roleHeaderLabel = isDirector
    ? `Espace Directeur (Admin Suprême) · ${school.schoolName} · ${school.academicYear}`
    : isCenseur
    ? `Espace Censeur (Pédagogie & Notes) · ${school.schoolName} · ${school.academicYear}`
    : `Espace Secrétaire (Inscriptions & Listes) · ${school.schoolName} · ${school.academicYear}`;

  const roleGreeting = isDirector
    ? `Bienvenue, ${school.adminName}. Pilotez la gouvernance, les nominations, le thème de l’école, les archives et la communication.`
    : isCenseur
    ? `Bienvenue, ${activeMembership?.memberName || 'Censeur'}. Supervisez les notes, les matières, les bulletins et le suivi pédagogique.`
    : `Bienvenue, ${activeMembership?.memberName || 'Secrétaire'}. Gérez les inscriptions, les listes de classes, la messagerie interne et l’édition PDF.`;

  return (
    <div className="space-y-7">
      {/* Uniform-Themed Hero Banner */}
      <div className="rounded-2xl theme-surface-header p-6 shadow-md border flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold theme-header-subtext mb-1">
            {roleHeaderLabel}
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-balance">
            {isSecretaire ? 'Secrétariat académique & listes' : isCenseur ? 'Direction des études & pédagogie' : 'Tableau de pilotage global'}
          </h1>
          <p className="text-sm theme-header-subtext mt-1">
            {roleGreeting}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDirector && activeStudents.length === 0 && (
            <button
              onClick={handleSeed}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border theme-header-chip text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'Chargement des données...' : 'Charger des données de démonstration'}
            </button>
          )}
          <button
            onClick={() => onNavigate('notifications')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl theme-nav-active text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-xs"
          >
            <Megaphone className="w-4 h-4" />
            Publier une annonce ({notifications.length})
          </button>
        </div>
      </div>

      {seedError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {seedError}
        </div>
      )}

      {/* Global KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white/95 border theme-border-soft rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 theme-surface-header" />
          <div className="p-5">
            <p className="text-xs theme-text-accent font-semibold">Élèves inscrits</p>
            <p className="mt-2 text-2xl font-extrabold theme-text-ink font-mono-nums">{activeStudents.length}</p>
            <p className="mt-1 text-xs text-zinc-600">
              {activeStudents.filter((s) => s.sexe === 'M').length} G · {activeStudents.filter((s) => s.sexe === 'F').length} F
            </p>
          </div>
        </div>

        <div className="bg-white/95 border theme-border-soft rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 theme-surface-header" />
          <div className="p-5">
            <p className="text-xs theme-text-accent font-semibold">Classes & divisions</p>
            <p className="mt-2 text-2xl font-extrabold theme-text-ink font-mono-nums">{activeClassCount}</p>
            <p className="mt-1 text-xs text-zinc-600">
              {titulaireAssignedCount}/{activeClassCount} avec titulaire
            </p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-white/95 to-amber-50/85 border border-amber-200/80 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 bg-gradient-to-r from-amber-600 to-orange-500" />
          <div className="p-5">
            <p className="text-xs text-amber-800 font-semibold">Moyenne générale école</p>
            <p className="mt-2 text-2xl font-extrabold text-amber-950 font-mono-nums">
              {overallAvg}
              {overallAvg !== '—' && <span className="text-sm font-normal text-amber-600"> /20</span>}
            </p>
            <p className="mt-1 text-xs text-amber-700/80">{grades.length} notes enregistrées</p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-white/95 to-emerald-50/90 border border-emerald-200/80 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 bg-gradient-to-r from-emerald-600 to-teal-600" />
          <div className="p-5">
            <p className="text-xs text-emerald-800 font-semibold">Équipe & Familles</p>
            <p className="mt-2 text-2xl font-extrabold text-emerald-950 font-mono-nums">
              {teachersCount + parentsCount}
            </p>
            <p className="mt-1 text-xs text-emerald-700/80">
              {teachersCount} Prof(s) · {parentsCount} Parent(s)
            </p>
          </div>
        </div>
      </div>

      {/* Main Modules */}
      <div>
        <h2 className="text-sm font-bold theme-text-ink mb-3">Modules de gestion</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {primaryActions.map((item, idx) => (
            <ExpressiveModuleCard
              key={item.id}
              index={idx}
              title={item.title}
              subtitle={item.subtitle}
              icon={item.icon}
              accentClass={item.accent}
              onClick={() => onNavigate(item.id)}
            />
          ))}
        </div>
      </div>

    </div>
  );
}

function TeacherDashboard({
  school,
  isPreview = false,
  actorEmail,
  activeMembership,
  memberships,
  classrooms,
  students,
  grades,
  messages,
  notifications,
  timetableSlots = [],
  onNavigate,
  onOpenClass,
}: {
  school: SchoolProfile;
  isPreview?: boolean;
  actorEmail?: string;
  activeMembership: Membership | null;
  memberships: Membership[];
  classrooms: Classroom[];
  students: Student[];
  grades: GradeRecord[];
  messages: MessageItem[];
  notifications: NotificationItem[];
  timetableSlots?: TimetableSlot[];
  onNavigate: (tab: ActiveTab) => void;
  onOpenClass: (classe: string) => void;
}) {
  const teacherRecord =
    activeMembership ?? (isPreview ? memberships.find((m) => m.role === 'teacher') ?? null : null);
  const assignedNames = teacherRecord?.assignedClasses ?? [];

  const titulaireClassNames = useMemo(
    () => classrooms.filter((c) => isTeacherTitulaire(c, teacherRecord)).map((c) => c.name),
    [classrooms, teacherRecord]
  );

  const effectiveClassNames = useMemo(() => {
    const merged = Array.from(new Set([...assignedNames, ...titulaireClassNames]));
    if (merged.length > 0) return merged;
    if (isPreview) return classrooms.slice(0, 4).map((c) => c.name);
    return [];
  }, [assignedNames, titulaireClassNames, classrooms, isPreview]);

  const myStudents = useMemo(
    () =>
      students.filter(
        (s) => s.status === 'actif' && effectiveClassNames.includes(s.classe)
      ),
    [students, effectiveClassNames]
  );

  const cleanActor = (actorEmail ?? '').trim().toLowerCase();
  const unreadMessages = messages.filter(
    (m) => !m.read && (!cleanActor || m.senderEmail.trim().toLowerCase() !== cleanActor)
  ).length;
  const mySlotsCount = timetableSlots.filter(
    (s) => normalizeEmail(s.teacherEmail) === cleanActor
  ).length;

  return (
    <div className="space-y-7">
      <div className="rounded-2xl theme-surface-header p-6 shadow-md border flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold theme-header-subtext mb-1">
            Espace Enseignant · {school.schoolName} · {teacherRecord?.assignedSubject || 'Corps professoral'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Bonjour, {teacherRecord?.memberName || 'Professeur'}
          </h1>
          <p className="text-sm theme-header-subtext mt-1">
            Retrouvez uniquement les classes et les élèves dont vous avez la charge cette année ({school.academicYear}).
          </p>
          {titulaireClassNames.length > 0 && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full theme-header-chip border text-xs font-bold">
              <UserCheck className="w-3.5 h-3.5" />
              Titulaire de : {titulaireClassNames.join(', ')}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('timetable')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border theme-header-chip text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarDays className="w-4 h-4" />
            Emploi du temps ({mySlotsCount})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border theme-header-chip text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Bell className="w-4 h-4" />
            Notifier Censeur / Directeur
          </button>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl theme-nav-active text-xs font-bold transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-4 h-4" />
            Contacter Censeur / Directeur ({unreadMessages})
          </button>
        </div>
      </div>

      {/* Teacher KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white/95 border theme-border-soft rounded-2xl overflow-hidden">
          <div className="h-1.5 theme-surface-header" />
          <div className="p-5">
            <p className="text-xs theme-text-accent font-semibold">Mes classes assignées</p>
            <p className="mt-2 text-2xl font-extrabold theme-text-ink font-mono-nums">
              {effectiveClassNames.length}
            </p>
            <p className="mt-1 text-xs text-zinc-600 truncate">{effectiveClassNames.join(', ') || 'Toutes'}</p>
          </div>
        </div>

        <div className="bg-white/95 border theme-border-soft rounded-2xl overflow-hidden">
          <div className="h-1.5 theme-surface-header" />
          <div className="p-5">
            <p className="text-xs theme-text-accent font-semibold">Élèves sous ma charge</p>
            <p className="mt-2 text-2xl font-extrabold theme-text-ink font-mono-nums">{myStudents.length}</p>
            <p className="mt-1 text-xs text-zinc-600">Suivi des notes & présences</p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-white/95 to-emerald-50/90 border border-emerald-300/80 rounded-2xl overflow-hidden">
          <div className="h-1.5 bg-gradient-to-r from-emerald-600 to-teal-600" />
          <div className="p-5">
            <p className="text-xs text-emerald-800 font-semibold">Relevés évalués</p>
            <p className="mt-2 text-2xl font-extrabold text-emerald-950 font-mono-nums">
              {grades.filter((g) => effectiveClassNames.includes(g.classe)).length}
            </p>
            <p className="mt-1 text-xs text-emerald-700/80">Saisies enregistrées</p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-white/95 to-amber-50/90 border border-amber-300/80 rounded-2xl overflow-hidden">
          <div className="h-1.5 bg-gradient-to-r from-amber-500 to-orange-600" />
          <div className="p-5">
            <p className="text-xs text-amber-800 font-semibold">Annonces & Alertes</p>
            <p className="mt-2 text-2xl font-extrabold text-amber-950 font-mono-nums">{notifications.length}</p>
            <p className="mt-1 text-xs text-amber-700/80">Direction & absences</p>
          </div>
        </div>
      </div>

      {/* Assigned Classes Cards */}
      <div>
        <h2 className="text-sm font-bold theme-text-ink mb-3">Mes classes et cahiers de notes</h2>
        {effectiveClassNames.length === 0 ? (
          <div className="theme-pill-soft border rounded-2xl p-8 text-center text-sm">
            Aucune classe ne vous est encore assignée. Demandez au Censeur de configurer votre affectation.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {effectiveClassNames.map((clsName) => {
              const clsObj = classrooms.find((c) => c.name === clsName);
              const theme = getClassroomTheme(clsName, clsObj);
              const clsStudents = myStudents.filter((s) => s.classe === clsName);
              const clsGrades = grades
                .filter((g) => g.classe === clsName)
                .map((g) => computeMoyMatiere(g))
                .filter((v): v is number => v !== null);
              const avg =
                clsGrades.length > 0
                  ? (clsGrades.reduce((a, b) => a + b, 0) / clsGrades.length).toFixed(2)
                  : null;

              return (
                <button
                  key={clsName}
                  type="button"
                  onClick={() => onOpenClass(clsName)}
                  className={`group text-left border rounded-2xl overflow-hidden transition-colors shadow-xs ${theme.surfaceTintClass}`}
                >
                  <div className={`h-1.5 w-full bg-gradient-to-r ${theme.gradientClass}`} />
                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          style={{ backgroundColor: theme.accentColor }}
                          className="w-8 h-8 rounded-lg text-white flex items-center justify-center text-xs font-extrabold shrink-0"
                        >
                          {clsName.slice(0, 3)}
                        </span>
                        <h3 className="text-base font-extrabold text-zinc-900 truncate">
                          {clsName}
                        </h3>
                        {isTeacherTitulaire(clsObj, teacherRecord) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md theme-btn-primary text-[10px] font-bold shrink-0">
                            <UserCheck className="w-3 h-3" />
                            Titulaire
                          </span>
                        )}
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-700 shrink-0" />
                    </div>
                    <p className="text-xs text-zinc-600 mt-2 truncate">{theme.series || theme.badgeLabel}</p>
                    <div className="mt-4 pt-3 border-t border-black/10 flex items-center justify-between text-xs font-mono-nums">
                      <span className="text-zinc-800 font-semibold">{clsStudents.length} élève(s)</span>
                      <span style={{ color: theme.accentColor }} className="font-bold">
                        {avg ? `Moy ${avg}/20` : 'Saisir notes →'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Assigned Students Quick Roster */}
      <div className="bg-white/95 border border-zinc-200/90 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-zinc-100 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-zinc-900">Élèves dont vous avez la charge ({myStudents.length})</h2>
            <p className="text-xs text-zinc-500">Cliquez sur une classe pour saisir les notes ou signaler une absence au Censeur.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('bulletins')}
            className="text-xs font-semibold theme-text-accent hover:underline"
          >
            Voir les bulletins →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-500 uppercase">
                <th className="py-2.5 px-4">Élève</th>
                <th className="py-2.5 px-4">Classe</th>
                <th className="py-2.5 px-4">Tuteur déclaré</th>
                <th className="py-2.5 px-4 text-right">Accès</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {myStudents.slice(0, 10).map((s) => (
                <tr key={s.id} className="hover:bg-zinc-50/70">
                  <td className="py-2.5 px-4 font-semibold text-zinc-900">
                    {s.nom} {s.prenoms}
                  </td>
                  <td className="py-2.5 px-4 theme-text-accent font-semibold">{s.classe}</td>
                  <td className="py-2.5 px-4 text-zinc-500">
                    {s.guardianName || '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenClass(s.classe)}
                      className="text-xs font-semibold theme-text-accent hover:underline"
                    >
                      Notes & Absences
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ParentDashboard({
  school,
  isPreview = false,
  actorEmail,
  activeMembership,
  memberships,
  classrooms,
  students,
  subjects,
  grades,
  remarks,
  attendanceEvents = [],
  messages,
  notifications,
  onNavigate,
  onOpenBulletin,
}: {
  school: SchoolProfile;
  isPreview?: boolean;
  actorEmail?: string;
  activeMembership: Membership | null;
  memberships: Membership[];
  classrooms: Classroom[];
  students: Student[];
  subjects: Subject[];
  grades: GradeRecord[];
  remarks: BulletinRemark[];
  attendanceEvents?: AttendanceEvent[];
  messages: MessageItem[];
  notifications: NotificationItem[];
  onNavigate: (tab: ActiveTab) => void;
  onOpenBulletin: (studentId: string, trimester: 1 | 2 | 3) => void;
}) {
  const [selectedPeriod, setSelectedPeriod] = useState<1 | 2 | 3>(1);

  const myChildren = useMemo(
    () =>
      filterChildrenForParent({
        students,
        activeMembership,
        memberships,
        parentEmail: actorEmail,
        isPreview,
        activeOnly: true,
      }),
    [students, activeMembership, memberships, actorEmail, isPreview]
  );

  const hasCollegeChild = myChildren.some((c) => c.cycle !== 'Lycée');
  const periodOptions: Array<1 | 2 | 3> = hasCollegeChild ? [1, 2, 3] : [1, 2];

  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const cleanActor = (actorEmail ?? '').trim().toLowerCase();
  const unreadMsgs = messages.filter(
    (m) => !m.read && (!cleanActor || m.senderEmail.trim().toLowerCase() !== cleanActor)
  ).length;

  return (
    <div className="space-y-6 sm:space-y-7">
      <div className="rounded-2xl theme-surface-header p-5 sm:p-6 shadow-md border flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold theme-header-subtext mb-1">
            Espace Parent d’élève · {school.schoolName} · {school.academicYear}
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Suivi scolaire de mes enfants
          </h1>
          <p className="text-sm theme-header-subtext mt-1">
            Consultez en temps réel les notes, bulletins, absences, retards et échangez directement avec le Censeur.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('timetable')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border theme-header-chip text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarDays className="w-4 h-4" />
            Emploi du temps
          </button>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border theme-header-chip text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Bell className="w-4 h-4" />
            Notifier le Censeur ({unreadNotifs})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl theme-nav-active text-xs font-bold transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-4 h-4" />
            Écrire au Censeur ({unreadMsgs})
          </button>
        </div>
      </div>

      {myChildren.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white/95 border theme-border-soft rounded-2xl px-4 py-3">
          <span className="text-xs font-bold theme-text-ink">Période affichée :</span>
          <div className="inline-flex p-1 rounded-xl theme-pill-soft border gap-1">
            {periodOptions.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setSelectedPeriod(p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  selectedPeriod === p
                    ? 'theme-btn-primary shadow-xs'
                    : 'theme-text-ink hover:bg-white/70'
                }`}
              >
                {hasCollegeChild ? `Trimestre ${p}` : `Semestre ${p}`}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Children Cards */}
      {myChildren.length === 0 ? (
        <div className="theme-pill-soft border rounded-2xl p-8 sm:p-10 text-center text-sm space-y-2">
          <p className="font-bold">Aucun élève n’est encore associé à votre adresse ({formatAuthIdentifierForDisplay(actorEmail) || 'votre compte'}).</p>
          <p className="text-xs opacity-90">
            Demandez au secrétariat de {school.schoolName} d’enregistrer cet identifiant exact comme contact parent sur la fiche de votre enfant.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {myChildren.map((child) => {
            const childPeriod: 1 | 2 | 3 =
              child.cycle === 'Lycée' && selectedPeriod === 3 ? 2 : selectedPeriod;
            const validPeriods = getPeriodsForCycle(child.cycle);
            const childGrades = grades.filter(
              (g) => g.studentId === child.id && g.trimester === childPeriod
            );
            const clsObj = classrooms.find((c) => c.name === child.classe);
            const effectiveSubjects = getEffectiveSubjectsForClass(
              child.classe,
              subjects,
              clsObj,
              childGrades
            );
            let weighted = 0;
            let totalCoef = 0;
            for (const sub of effectiveSubjects) {
              const g = childGrades.find((item) => item.subjectId === sub.id);
              const moy = g ? computeMoyMatiere(g) : null;
              if (moy !== null) {
                weighted += moy * sub.coef;
                totalCoef += sub.coef;
              }
            }
            const avg = totalCoef > 0 ? Number((weighted / totalCoef).toFixed(2)) : null;
            const mention = getMentionFromAverage(avg);
            const remark = remarks.find(
              (r) => r.studentId === child.id && r.trimester === childPeriod
            );
            const attSummary = summarizeAttendanceForStudent(
              attendanceEvents,
              child.id,
              childPeriod
            );
            const totalAbsenceHours = Math.max(remark?.absences ?? 0, attSummary.absenceHours);
            const periodShort = getPeriodShortLabel(child.cycle, childPeriod);
            const periodFull = getPeriodLabel(child.cycle, childPeriod);

            return (
              <div
                key={child.id}
                className="bg-white/95 border border-zinc-200/90 rounded-2xl p-4 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl theme-btn-primary flex items-center justify-center font-bold text-lg shrink-0">
                      <GraduationCap className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-extrabold text-zinc-900 truncate">
                        {child.nom} {child.prenoms}
                      </h2>
                      <p className="text-xs text-zinc-500">
                        Classe : <strong className="theme-text-accent">{child.classe}</strong> ({child.cycle}) ·{' '}
                        <span className="font-mono-nums">{child.matricule}</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-[11px] text-zinc-500">Moy. {periodFull}</p>
                    <p className="text-xl font-extrabold theme-text-accent font-mono-nums">
                      {avg !== null ? `${avg.toFixed(2)}/20` : '—'}
                    </p>
                  </div>
                </div>

                {validPeriods.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {validPeriods.map((vp) => (
                      <button
                        key={vp}
                        type="button"
                        onClick={() => setSelectedPeriod(vp)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors border ${
                          childPeriod === vp
                            ? 'theme-pill-soft'
                            : 'bg-zinc-50 text-zinc-500 border-zinc-200 hover:text-zinc-800'
                        }`}
                      >
                        {getPeriodShortLabel(child.cycle, vp)}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 bg-zinc-50/90 border theme-border-soft rounded-xl p-3 text-xs">
                  <div>
                    <span className="text-zinc-500 block">Mention</span>
                    <strong className="text-zinc-900">{mention.label.split(' · ')[0]}</strong>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Absences ({periodShort})</span>
                    <strong className="font-mono-nums text-zinc-900">{totalAbsenceHours} h</strong>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Retards ({periodShort})</span>
                    <strong className="font-mono-nums text-zinc-900">{attSummary.retardCount}</strong>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Matières notées</span>
                    <strong className="font-mono-nums text-zinc-900">{childGrades.length}</strong>
                  </div>
                </div>

                {/* Recent subject scores */}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-zinc-700">
                    Notes publiées ({periodFull})
                  </p>
                  <div className="divide-y divide-zinc-100 border border-zinc-100 rounded-xl text-xs">
                    {childGrades.slice(0, 4).map((g) => {
                      const moy = computeMoyMatiere(g);
                      return (
                        <div key={g.id} className="px-3 py-2 flex items-center justify-between gap-2">
                          <span className="font-medium text-zinc-800 truncate">{g.subjectName}</span>
                          <span
                            className={`font-mono-nums font-bold shrink-0 ${
                              moy !== null && moy >= 10 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {moy !== null ? `${moy.toFixed(2)} / 20` : 'En attente'}
                          </span>
                        </div>
                      );
                    })}
                    {childGrades.length === 0 && (
                      <div className="px-3 py-3 text-zinc-400 text-center">
                        Aucune note saisie pour cette période.
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenBulletin(child.id, childPeriod)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Consulter & Imprimer le Bulletin
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('messages')}
                    className="text-xs font-semibold theme-text-accent hover:underline"
                  >
                    Contacter le Censeur →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Latest Parent Notifications */}
      <div className="bg-white/95 border border-zinc-200/90 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-zinc-900">Dernières notifications (Notes, Absences, Annonces)</h2>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="text-xs font-semibold theme-text-accent hover:underline shrink-0"
          >
            Tout voir →
          </button>
        </div>

        <div className="divide-y divide-zinc-100">
          {notifications.slice(0, 4).map((n) => (
            <div key={n.id} className="py-3 flex items-start gap-3 text-xs">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  n.type === 'grade'
                    ? 'bg-emerald-50 text-emerald-700'
                    : n.type === 'absence'
                    ? 'bg-amber-50 text-amber-700'
                    : 'theme-pill-soft border'
                }`}
              >
                {n.type === 'grade' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : n.type === 'absence' ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <Megaphone className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-zinc-900 break-words">{n.title}</p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(n.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md theme-btn-primary text-[10px] font-semibold"
                      >
                        <Check className="w-3 h-3" />
                        Vu
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void dismissOrDeleteNotification(n, cleanActor, 'parent')}
                      title="Supprimer cette notification"
                      aria-label={`Supprimer la notification ${n.title}`}
                      className="p-1 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-zinc-600 mt-0.5 break-words">{n.message}</p>
              </div>
            </div>
          ))}
          {notifications.length === 0 && (
            <p className="py-4 text-xs text-zinc-400 text-center">Aucune notification récente.</p>
          )}
        </div>
      </div>
    </div>
  );
}

interface RoleManagementViewProps {
  uid: string;
  schoolId: string;
  canAssignLeadership?: boolean;
  canAssignSecretaire?: boolean;
  classrooms: Classroom[];
  students: Student[];
  subjects?: Subject[];
  memberships: Membership[];
  schoolMemberEmails?: string[];
}

const DEFAULT_SUBJECT_CHIPS = [
  'Français',
  'Mathématiques',
  'PCT',
  'Physique-Chimie',
  'SVT',
  'Agriculture',
  'Histoire-Géographie',
  'ECM',
  'Anglais (LV1)',
  'Allemand',
  'Espagnol',
  'Philosophie',
  'EPS',
  'AM',
  'Musique',
];

const DEFAULT_OPTIONAL_SUBJECT_NAMES = new Set(['espagnol', 'musique']);

function parseMemberSubjectsList(m: Pick<Membership, 'assignedSubject' | 'assignedSubjects'>, knownChoices: string[]): string[] {
  const fromDisplay = (m.assignedSubject || '')
    .split(/[,;&+|•·]+|\s+\/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (fromDisplay.length > 0) return Array.from(new Set(fromDisplay));

  const rawList = (m.assignedSubjects ?? []).map((s) => s.trim()).filter(Boolean);
  if (rawList.length === 0) return [];
  const matched = knownChoices.filter((choice) =>
    rawList.some((r) => r.toLowerCase() === choice.toLowerCase())
  );
  return matched.length > 0 ? matched : rawList.slice(0, 8);
}

export function RoleManagementView({
  uid,
  schoolId,
  canAssignLeadership = false,
  canAssignSecretaire,
  classrooms,
  students,
  subjects = [],
  memberships,
  schoolMemberEmails = [],
}: RoleManagementViewProps) {
  const allowSecretaireMgmt = canAssignSecretaire ?? canAssignLeadership;
  const [role, setRole] = useState<MembershipRole>('teacher');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [customSubjectInput, setCustomSubjectInput] = useState('');
  const [customSubjectFacultatif, setCustomSubjectFacultatif] = useState(true);
  const [customSubjectCoef, setCustomSubjectCoef] = useState(1);
  const [optionalSubjectConfigs, setOptionalSubjectConfigs] = useState<
    Record<string, { facultatif: boolean; coef: number }>
  >({});
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [titulaireClasses, setTitulaireClasses] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [updatingTitulaireId, setUpdatingTitulaireId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const facultativeLookup = useMemo(() => {
    const map = new Map<string, { facultatif: boolean; coef: number }>();
    for (const defOpt of DEFAULT_OPTIONAL_SUBJECT_NAMES) {
      map.set(defOpt, { facultatif: true, coef: 1 });
    }
    for (const sub of subjects) {
      if (sub.facultatif) {
        map.set(sub.name.trim().toLowerCase(), {
          facultatif: true,
          coef: Math.min(10, Math.max(1, Number(sub.coef) || 1)),
        });
      }
    }
    for (const [key, val] of Object.entries(optionalSubjectConfigs)) {
      if (val.facultatif) {
        map.set(key.toLowerCase(), val);
      }
    }
    return map;
  }, [subjects, optionalSubjectConfigs]);

  const availableSubjectChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const name of DEFAULT_SUBJECT_CHIPS) {
      map.set(name.toLowerCase(), name);
    }
    for (const sub of subjects) {
      const clean = sub.name.trim();
      const lower = clean.toLowerCase();
      if (!clean || lower.includes('lv2 (allemand / espagnol)')) continue;
      if (!map.has(lower)) {
        map.set(lower, clean);
      }
    }
    for (const s of selectedSubjects) {
      const clean = s.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    }
    return Array.from(map.values());
  }, [subjects, selectedSubjects]);

  const sortedClassrooms = useMemo(() => sortClassrooms(classrooms), [classrooms]);
  const teacherMemberships = useMemo(
    () => memberships.filter((m) => m.role === 'teacher').sort((a, b) => a.memberName.localeCompare(b.memberName)),
    [memberships]
  );
  const sortedStudents = useMemo(
    () =>
      [...students].sort(
        (a, b) => compareClassNames(a.classe, b.classe) || a.nom.localeCompare(b.nom)
      ),
    [students]
  );

  const isStaffRole = role === 'censeur' || role === 'secretaire' || role === 'teacher';

  const toggleSubject = (subjectLabel: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(subjectLabel)
        ? prev.filter((item) => item !== subjectLabel)
        : [...prev, subjectLabel]
    );
  };

  const handleAddCustomSubjectChip = () => {
    const clean = customSubjectInput.trim();
    if (!clean) return;
    if (customSubjectFacultatif) {
      setOptionalSubjectConfigs((prev) => ({
        ...prev,
        [clean.toLowerCase()]: {
          facultatif: true,
          coef: Math.min(10, Math.max(1, Number(customSubjectCoef) || 1)),
        },
      }));
    }
    setSelectedSubjects((prev) =>
      prev.some((s) => s.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    setCustomSubjectInput('');
    setCustomSubjectCoef(1);
    setCustomSubjectFacultatif(true);
  };

  const toggleClass = (clsName: string) => {
    setSelectedClasses((prev) => {
      const next = prev.includes(clsName) ? prev.filter((c) => c !== clsName) : [...prev, clsName];
      if (!next.includes(clsName)) {
        setTitulaireClasses((tPrev) => tPrev.filter((c) => c !== clsName));
      }
      return next;
    });
  };

  const toggleTitulaireClass = (clsName: string) => {
    setTitulaireClasses((prev) => {
      const exists = prev.includes(clsName);
      if (!exists) {
        setSelectedClasses((cPrev) => (cPrev.includes(clsName) ? cPrev : [...cPrev, clsName]));
      }
      return exists ? prev.filter((c) => c !== clsName) : [...prev, clsName];
    });
  };

  const toggleStudent = (sid: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
    );
  };

  const handleAssignTitulaireRow = async (cls: Classroom, value: string) => {
    setUpdatingTitulaireId(cls.id);
    setFeedback(null);
    try {
      if (value === '__none__') {
        await updateClassroomTitulaire(uid, schoolId, cls, '', '');
        setFeedback({ type: 'success', text: `Titulaire retiré pour ${cls.name}.` });
      } else {
        const teacher = teacherMemberships.find((t) => t.memberEmail === value);
        if (teacher) {
          await updateClassroomTitulaire(uid, schoolId, cls, teacher.memberName, teacher.memberEmail);
          setFeedback({
            type: 'success',
            text: `${teacher.memberName} désigné(e) Titulaire de la classe ${cls.name}.`,
          });
        }
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: formatReadableFirestoreError(err, 'Erreur lors de la mise à jour du titulaire.'),
      });
    } finally {
      setUpdatingTitulaireId(null);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberEmail.trim() || !memberName.trim()) return;
    if (role === 'censeur' && !canAssignLeadership) {
      setFeedback({
        type: 'error',
        text: 'Seul le Directeur (Admin Suprême) peut nommer un Censeur.',
      });
      return;
    }
    if (role === 'secretaire' && !allowSecretaireMgmt) {
      setFeedback({
        type: 'error',
        text: 'Seul le Directeur ou le Censeur peut nommer un Secrétaire.',
      });
      return;
    }

    const cleanTargetEmail = normalizeEmail(memberEmail);
    if (isStaffRole) {
      const matchedStudent = students.find(
        (s) => normalizeEmail(s.studentEmail) === cleanTargetEmail
      );
      if (matchedStudent) {
        setFeedback({
          type: 'error',
          text: `Blocage sécurité : l'identifiant ${formatAuthIdentifierForDisplay(cleanTargetEmail)} est celui de l'élève ${matchedStudent.nom} ${matchedStudent.prenoms} (${matchedStudent.classe}). Un élève de l'école ne peut pas accéder en tant que membre du personnel.`,
        });
        return;
      }
    }
    const pendingCustom = customSubjectInput.trim();
    const finalSubjects =
      role === 'teacher'
        ? Array.from(
            new Set([
              ...selectedSubjects,
              ...(pendingCustom ? [pendingCustom] : []),
            ])
          )
        : [];
    if (role === 'teacher' && finalSubjects.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Sélectionnez au moins une matière enseignée pour verrouiller l’accès aux notes du professeur.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const mergedClasses =
        role === 'teacher' ? Array.from(new Set([...selectedClasses, ...titulaireClasses])) : [];
      await createMembership(uid, schoolId, {
        memberEmail: cleanTargetEmail,
        memberName,
        role,
        assignedClasses: mergedClasses,
        assignedSubject: role === 'teacher' ? finalSubjects.join(' · ') : '',
        assignedSubjects: role === 'teacher' ? finalSubjects : [],
        childStudentIds: role === 'parent' ? selectedStudentIds : [],
      });
      if (role === 'teacher') {
        const targetCyclesSet = new Set<CycleType>();
        for (const clsName of mergedClasses) {
          targetCyclesSet.add(getCycleForClass(clsName, classrooms));
        }
        if (targetCyclesSet.size === 0) {
          for (const cls of classrooms) {
            if (cls.cycle === 'Collège' || cls.cycle === 'Lycée') {
              targetCyclesSet.add(cls.cycle);
            }
          }
        }
        if (targetCyclesSet.size === 0) {
          targetCyclesSet.add('Collège');
          targetCyclesSet.add('Lycée');
        }
        const targetCycles = Array.from(targetCyclesSet);

        for (const subName of finalSubjects) {
          const lower = subName.trim().toLowerCase();
          const optConfig =
            lower === customSubjectInput.trim().toLowerCase() && customSubjectFacultatif
              ? {
                  facultatif: true,
                  coef: Math.min(10, Math.max(1, Number(customSubjectCoef) || 1)),
                }
              : facultativeLookup.get(lower);

          for (const cyc of targetCycles) {
            const existingSub = subjects.find(
              (s) => s.cycle === cyc && s.name.trim().toLowerCase() === lower
            );
            if (!existingSub && optConfig?.facultatif) {
              await createSubject(uid, schoolId, {
                name: subName.trim(),
                cycle: cyc,
                coef: optConfig.coef,
                facultatif: true,
                teacherName: memberName.trim(),
                memberEmails: schoolMemberEmails,
              });
            } else if (existingSub && !existingSub.teacherName?.trim()) {
              await updateSubject(uid, schoolId, existingSub.id, {
                name: existingSub.name,
                cycle: cyc,
                coef: existingSub.coef,
                facultatif: existingSub.facultatif,
                teacherName: memberName.trim(),
              });
            }
          }
        }
      }
      if (role === 'teacher' && titulaireClasses.length > 0) {
        for (const clsName of titulaireClasses) {
          const targetCls = sortedClassrooms.find((c) => c.name === clsName);
          if (targetCls) {
            await updateClassroomTitulaire(uid, schoolId, targetCls, memberName, cleanTargetEmail);
          }
        }
      }
      const roleWord =
        role === 'censeur'
          ? 'Censeur'
          : role === 'secretaire'
          ? 'Secrétaire'
          : role === 'teacher'
          ? 'Enseignant'
          : 'Parent';
      setFeedback({
        type: 'success',
        text: `${memberName} (${roleWord}${role === 'teacher' && titulaireClasses.length > 0 ? ` · Titulaire de ${titulaireClasses.join(', ')}` : ''}) ajouté(e) avec succès. À sa connexion (${formatAuthIdentifierForDisplay(cleanTargetEmail)}), son espace personnalisé s'ouvrira automatiquement.`,
      });
      setMemberEmail('');
      setMemberName('');
      setSelectedSubjects([]);
      setCustomSubjectInput('');
      setCustomSubjectCoef(1);
      setCustomSubjectFacultatif(true);
      setOptionalSubjectConfigs({});
      setSelectedClasses([]);
      setTitulaireClasses([]);
      setSelectedStudentIds([]);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: formatReadableFirestoreError(err, "Erreur lors de l'ajout de l'accès."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleEditMember = (m: Membership) => {
    if (m.role === 'censeur' && !canAssignLeadership) {
      setFeedback({
        type: 'error',
        text: 'Seul le Directeur peut modifier un Censeur.',
      });
      return;
    }
    if (m.role === 'secretaire' && !allowSecretaireMgmt) {
      setFeedback({
        type: 'error',
        text: 'Seul le Directeur ou le Censeur peut modifier un Secrétaire.',
      });
      return;
    }
    setRole(m.role);
    setMemberEmail(formatAuthIdentifierForDisplay(m.memberEmail));
    setMemberName(m.memberName);
    setSelectedSubjects(
      m.role === 'teacher' ? parseMemberSubjectsList(m, availableSubjectChoices) : []
    );
    setCustomSubjectInput('');
    setSelectedClasses(m.assignedClasses ?? []);
    setTitulaireClasses(
      m.role === 'teacher'
        ? sortedClassrooms.filter((c) => isTeacherTitulaire(c, m)).map((c) => c.name)
        : []
    );
    setSelectedStudentIds(m.childStudentIds ?? []);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRevokeMember = async (m: Membership) => {
    if (m.role === 'censeur' && !canAssignLeadership) {
      setFeedback({
        type: 'error',
        text: 'Seul le Directeur peut révoquer un Censeur.',
      });
      return;
    }
    if (m.role === 'secretaire' && !allowSecretaireMgmt) {
      setFeedback({
        type: 'error',
        text: 'Seul le Directeur ou le Censeur peut révoquer un Secrétaire.',
      });
      return;
    }
    setFeedback(null);
    try {
      await deleteMembershipById(uid, schoolId, m.id);
      setFeedback({ type: 'success', text: 'Accès révoqué avec succès.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: formatReadableFirestoreError(err, 'Erreur lors de la révocation.'),
      });
    }
  };

  const roleBadge = (r: MembershipRole) => {
    if (r === 'censeur') return { label: 'Censeur · Pédagogie', cls: 'theme-pill-soft border' };
    if (r === 'secretaire') return { label: 'Secrétaire · Listes', cls: 'bg-amber-100 text-amber-800 border border-amber-200' };
    if (r === 'teacher') return { label: 'Enseignant', cls: 'theme-pill-soft border' };
    return { label: 'Parent', cls: 'bg-emerald-50 text-emerald-700' };
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl theme-surface-header p-6 shadow-md border">
        <h1 className="text-xl font-extrabold">
          {canAssignLeadership
            ? 'Gestion hiérarchique des rôles (Censeur, Secrétaire, Profs & Parents)'
            : allowSecretaireMgmt
            ? 'Gestion de l’équipe (Secrétaire, Enseignants & Parents)'
            : 'Gestion des Enseignants & Parents (RBAC)'}
        </h1>
        <p className="text-xs theme-header-subtext mt-1">
          {canAssignLeadership
            ? 'Nommez un ou plusieurs Censeurs (pédagogie & notes), le Secrétaire (inscriptions & listes), assignez les classes aux professeurs et liez les parents.'
            : allowSecretaireMgmt
            ? 'Nommez et gérez la Secrétaire de l’établissement, assignez les classes aux professeurs et liez les parents à leurs enfants.'
            : 'Assignez les classes aux enseignants et liez les parents à leurs enfants pour activer leurs tableaux de bord personnalisés.'}
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form
        onSubmit={handleAddMember}
        className="bg-white/95 border theme-border-soft rounded-2xl p-6 space-y-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-2">
          {canAssignLeadership && (
            <button
              type="button"
              onClick={() => setRole('censeur')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                role === 'censeur'
                  ? 'theme-btn-primary border-transparent'
                  : 'bg-white text-zinc-700 border-zinc-200'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 inline mr-1.5" />
              Nommer un Censeur
            </button>
          )}
          {allowSecretaireMgmt && (
            <button
              type="button"
              onClick={() => setRole('secretaire')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                role === 'secretaire'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white text-zinc-700 border-zinc-200'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5 inline mr-1.5" />
              Nommer un Secrétaire
            </button>
          )}
          <button
            type="button"
            onClick={() => setRole('teacher')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
              role === 'teacher'
                ? 'theme-btn-primary border-transparent'
                : 'bg-white text-zinc-700 border-zinc-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 inline mr-1.5" />
            Ajouter un Enseignant
          </button>
          <button
            type="button"
            onClick={() => setRole('parent')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
              role === 'parent'
                ? 'theme-btn-primary border-transparent'
                : 'bg-white text-zinc-700 border-zinc-200'
            }`}
          >
            <Users className="w-3.5 h-3.5 inline mr-1.5" />
            Associer un Parent
          </button>
        </div>

        {(role === 'censeur' || role === 'secretaire') && (
          <div className="p-3 rounded-xl theme-pill-soft border text-xs">
            {role === 'censeur' ? (
              <span>
                <strong>Droits du Censeur :</strong> pédagogie, notes, matières, appréciations de bulletins, statistiques, proclamation, ajout/gestion des Secrétaires, Enseignants et Parents, et communication avec tout l’établissement (sans accès au panel Secrétaire ni suppression de l’école).
              </span>
            ) : (
              <span>
                <strong>Droits du Secrétaire :</strong> inscriptions, dossiers élèves, création/suppression de classes, impression PDF des bulletins et notifications/messages vers Directeur, Censeur et Professeurs (aucun envoi vers les parents, notes en lecture seule).
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">Nom complet *</label>
            <input
              type="text"
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder={
                role === 'censeur'
                  ? 'Ex : M. Kossi (Censeur)'
                  : role === 'secretaire'
                  ? 'Ex : Mme Mensah (Secrétariat)'
                  : role === 'teacher'
                  ? 'Ex : Prof. Houngbédji'
                  : 'Ex : M. Adjaho Komlan'
              }
              className="theme-input w-full px-3.5 py-2 rounded-xl border border-zinc-200 bg-white text-xs outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">N° de téléphone ou E-mail de connexion *</label>
            <input
              type="text"
              required
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              placeholder="90 12 34 56 ou compte@exemple.com"
              className="theme-input w-full px-3.5 py-2 rounded-xl border border-zinc-200 bg-white text-xs outline-none"
            />
          </div>
        </div>

        {role === 'teacher' && (
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-semibold text-zinc-700">
                  Matières assignées ({selectedSubjects.length}) *
                </label>
                <span className="text-[11px] text-zinc-500">
                  Le professeur ne pourra saisir les notes que dans ces matières.
                </span>
              </div>
              <div className="flex flex-wrap gap-2 p-3 rounded-xl border border-zinc-200 bg-zinc-50/50">
                {availableSubjectChoices.map((subName) => {
                  const active = selectedSubjects.includes(subName);
                  const isOpt = facultativeLookup.has(subName.trim().toLowerCase());
                  return (
                    <button
                      key={subName}
                      type="button"
                      onClick={() => toggleSubject(subName)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'theme-btn-primary border-transparent'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      <span>{subName}</span>
                      {isOpt && (
                        <span
                          className={`px-1 py-0.5 rounded text-[9px] font-bold ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          Fac.
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customSubjectInput}
                  onChange={(e) => setCustomSubjectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomSubjectChip();
                    }
                  }}
                  placeholder="Autre matière (ex: Musique, Espagnol, Informatique...)"
                  className="theme-input flex-1 min-w-[200px] px-3 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs outline-none"
                />
                <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCustomSubjectFacultatif(false)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      !customSubjectFacultatif
                        ? 'theme-btn-primary'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    Obligatoire
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomSubjectFacultatif(true);
                      setCustomSubjectCoef(1);
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      customSubjectFacultatif
                        ? 'bg-amber-100 text-amber-900 font-bold'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    Facultative
                  </button>
                </div>
                {customSubjectFacultatif && (
                  <label className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-700">
                    <span>Coef</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={customSubjectCoef}
                      onChange={(e) =>
                        setCustomSubjectCoef(Math.min(10, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="theme-input w-12 px-2 py-1 rounded-lg border border-zinc-200 bg-white text-xs font-mono-nums text-center outline-none"
                    />
                  </label>
                )}
                <button
                  type="button"
                  onClick={handleAddCustomSubjectChip}
                  disabled={!customSubjectInput.trim()}
                  className="px-3 py-1.5 rounded-xl border theme-pill-soft text-xs font-semibold disabled:opacity-50"
                >
                  + Ajouter
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 mt-1.5">
                Allemand (LV2) et Espagnol (optionnel) sont séparés ; Espagnol et Musique sont facultatifs (coef 1 par défaut) et créés automatiquement dans les classes assignées.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-2">
                Classes / divisions confiées ({selectedClasses.length})
              </label>
              <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-3 rounded-xl border border-zinc-200 bg-zinc-50/50">
                {sortedClassrooms.map((c) => {
                  const active = selectedClasses.includes(c.name);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleClass(c.name)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'theme-btn-primary border-transparent'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Titulaire de classe / Professeur Principal ({titulaireClasses.length})
              </label>
              <p className="text-[11px] text-zinc-500 mb-2">
                Optionnel : désignez cet enseignant comme Titulaire d’une ou plusieurs classes (affiché sur les bulletins).
              </p>
              <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-3 rounded-xl border theme-border-soft bg-white">
                {sortedClassrooms.map((c) => {
                  const isTit = titulaireClasses.includes(c.name);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleTitulaireClass(c.name)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        isTit
                          ? 'theme-btn-primary border-transparent'
                          : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      <UserCheck className="w-3 h-3" />
                      {c.name}
                      {!isTit && c.headTeacher ? (
                        <span className="text-[10px] text-zinc-400 ml-1">({c.headTeacher})</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {role === 'parent' && (
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-2">
              Enfant(s) rattaché(s) ({selectedStudentIds.length})
            </label>
            <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto p-3 rounded-xl border border-zinc-200 bg-zinc-50/50">
              {sortedStudents.map((s) => {
                const active = selectedStudentIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleStudent(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-zinc-700 border-zinc-200 hover:border-emerald-300'
                    }`}
                  >
                    {s.nom} {s.prenoms} ({s.classe})
                  </button>
                );
              })}
              {students.length === 0 && (
                <span className="text-xs text-zinc-400">Inscrivez d’abord des élèves pour les lier à un parent.</span>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Enregistrement...' : 'Enregistrer l’accès'}
          </button>
        </div>
      </form>

      <div className="bg-white/95 border border-zinc-200/90 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-zinc-100">
          <h2 className="text-sm font-bold text-zinc-900">Comptes autorisés ({memberships.length})</h2>
        </div>
        {memberships.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">Aucun compte rattaché pour le moment.</div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {memberships.map((m) => {
              const badge = roleBadge(m.role);
              const canRevokeThis =
                canAssignLeadership ||
                (m.role === 'secretaire' && allowSecretaireMgmt) ||
                (m.role !== 'censeur' && m.role !== 'secretaire');
              const memberTitulaireClasses =
                m.role === 'teacher'
                  ? sortedClassrooms.filter((c) => isTeacherTitulaire(c, m)).map((c) => c.name)
                  : [];
              return (
                <div key={m.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-zinc-900">{m.memberName}</span>
                      <span className="text-zinc-500">({formatAuthIdentifierForDisplay(m.memberEmail)})</span>
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {memberTitulaireClasses.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold theme-pill-soft border">
                          <UserCheck className="w-3 h-3" />
                          Titulaire : {memberTitulaireClasses.join(', ')}
                        </span>
                      )}
                    </div>
                    <p className="text-zinc-500 mt-1">
                      {m.role === 'teacher'
                        ? `${m.assignedSubject || (m.assignedSubjects && m.assignedSubjects.length > 0 ? m.assignedSubjects.slice(0, 5).join(' · ') : 'Matière non précisée')} · Classes : ${(m.assignedClasses ?? []).join(', ') || 'Aucune'}`
                        : m.role === 'censeur'
                        ? 'Accès pédagogique complet : notes, matières, bulletins, stats & communication tout l’établissement'
                        : m.role === 'secretaire'
                        ? 'Accès secrétariat : inscriptions, dossiers élèves, listes, PDF & communication équipe'
                        : `Enfant(s) lié(s) : ${(m.childStudentIds ?? []).length}`}
                    </p>
                  </div>
                  {canRevokeThis && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditMember(m)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100"
                        title="Modifier l’accès"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevokeMember(m)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Retirer l’accès"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tableau récapitulatif des Titulaires de classes */}
      <div className="bg-white/95 border border-zinc-200/90 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-zinc-900">
              Titulaires des classes (Professeurs Principaux)
            </h2>
            <p className="text-xs text-zinc-500">
              Attribuez rapidement un enseignant titulaire à chaque division (affiché dans les classes et sur les bulletins).
            </p>
          </div>
          <span className="px-3 py-1 rounded-full theme-pill-soft border text-xs font-bold self-start sm:self-auto">
            {sortedClassrooms.filter((c) => Boolean(c.headTeacher?.trim())).length} / {sortedClassrooms.length} assigné(s)
          </span>
        </div>

        <div className="divide-y divide-zinc-100">
          {sortedClassrooms.map((cls) => {
            const matched = teacherMemberships.find((t) => isTeacherTitulaire(cls, t));
            return (
              <div key={cls.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-1 rounded-lg theme-pill-soft border font-extrabold">
                    {cls.name}
                  </span>
                  <span className="text-zinc-500">{cls.cycle}</span>
                  {cls.headTeacher ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-zinc-800">
                      <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                      {cls.headTeacher}
                    </span>
                  ) : (
                    <span className="text-zinc-400 italic">Non assigné</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={matched ? matched.memberEmail : '__none__'}
                    disabled={updatingTitulaireId === cls.id}
                    onChange={(e) => handleAssignTitulaireRow(cls, e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-800 outline-none theme-input disabled:opacity-60"
                  >
                    <option value="__none__">— Aucun titulaire —</option>
                    {teacherMemberships.map((t) => (
                      <option key={t.id} value={t.memberEmail}>
                        {t.memberName} {t.assignedSubject ? `(${t.assignedSubject})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
