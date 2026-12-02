import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  Layers,
  MessageSquare,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ROLE_SHORT_LABELS, UserRole } from '../types/school.ts';
import { NavTabId, canAccessTab } from '../lib/rolePermissions.ts';

interface TutorialStep {
  id: string;
  title: string;
  summary: string;
  points: string[];
  exampleBox?: {
    label: string;
    detail: string;
  };
  targetTab?: NavTabId;
  targetLabel?: string;
  icon: LucideIcon;
}

const ROLE_TUTORIAL_STEPS: Record<UserRole, TutorialStep[]> = {
  admin: [
    {
      id: 'dir-school',
      title: '1. Configurer votre école et la règle des bulletins',
      summary:
        'Dans Établissement, renseignez le nom de l’école, l’année scolaire, la devise et décidez si les matières facultatives apparaissent par défaut sur les bulletins.',
      points: [
        'Choisissez « Oui » si vous voulez afficher les matières facultatives notées (Espagnol, Musique...) sur les bulletins.',
        'Choisissez « Non » si votre école n’imprime que les matières obligatoires sur les bulletins.',
        'Vous pouvez aussi personnaliser la couleur uniforme de votre établissement.',
      ],
      exampleBox: {
        label: 'Bon à savoir',
        detail:
          'Même si votre école choisit « Non » par défaut, vous gardez un bouton Oui / Non directement sur l’écran des Bulletins avant d’imprimer.',
      },
      targetTab: 'settings',
      targetLabel: 'Ouvrir Établissement',
      icon: Settings,
    },
    {
      id: 'dir-team',
      title: '2. Nommer le Censeur, le Secrétaire et les Professeurs',
      summary:
        'Depuis Rôles & Direction, ajoutez chaque membre avec son e-mail ou numéro de téléphone pour qu’il accède uniquement à son espace.',
      points: [
        'Le Censeur gère la pédagogie, les coefficients, l’emploi du temps et les bulletins.',
        'Le Secrétaire s’occupe des inscriptions et des listes officielles.',
        'Chaque Professeur est rattaché à ses matières (y compris Espagnol ou Musique) et à ses classes.',
      ],
      targetTab: 'roles',
      targetLabel: 'Ouvrir Rôles & Direction',
      icon: Shield,
    },
    {
      id: 'dir-subjects',
      title: '3. Comprendre Obligatoire vs Facultative',
      summary:
        'Dans chaque classe (bouton « Gérer les matières »), chaque matière indique clairement si elle est imposée à tous ou optionnelle selon l’élève.',
      points: [
        'Obligatoire (toute la classe) : compte pour chaque élève avec son coefficient normal (ex : Français, Maths, EPS).',
        'Facultative (selon l’élève) : coefficient 1 par défaut (modifiable) ; seuls les élèves qui suivent le cours sont notés.',
        'En Série A4, le coefficient de Mathématiques est réglé sur 1 et Allemand (LV2) est bien séparé d’Espagnol (optionnel).',
      ],
      exampleBox: {
        label: 'Exemple concret',
        detail:
          'Si votre école impose l’EPS à tous les élèves, laissez EPS en « Obligatoire ». Si la Musique ou l’Espagnol dépend de chaque élève, mettez-les en « Facultative ».',
      },
      targetTab: 'makelist',
      targetLabel: 'Voir les Classes & Matières',
      icon: BookOpen,
    },
    {
      id: 'dir-bulletins',
      title: '4. Bulletins, Proclamation et bouton Oui / Non',
      summary:
        'Générez les bulletins individuels ou par classe entière en PDF, Word modifiable ou impression papier.',
      points: [
        'Utilisez l’interrupteur « Matières fac. : Oui / Non » dans la barre du Bulletin pour afficher ou masquer les options à la volée.',
        'Lorsque le bouton est sur « Non », seules les matières obligatoires apparaissent et composent la moyenne affichée.',
        'Lorsque le bouton est sur « Oui », les points au-dessus de 10 d’une matière facultative comptent en bonus.',
      ],
      targetTab: 'bulletins',
      targetLabel: 'Ouvrir les Bulletins',
      icon: FileSpreadsheet,
    },
    {
      id: 'dir-archives',
      title: '5. Sauvegarde, Serveur local PC et Clôture d’année',
      summary:
        'Travaillez en ligne sur le Serveur Schoolaria ou hors ligne sur le PC de l’école, et archivez vos résultats en fin d’année.',
      points: [
        'Dans Établissement, basculez ou synchronisez facilement entre le Cloud et le Serveur Scolaire PC.',
        'En fin d’année, la clôture archive les moyennes, fait passer les élèves et remet à zéro l’emploi du temps pour la rentrée suivante.',
      ],
      targetTab: 'archives',
      targetLabel: 'Ouvrir les Archives',
      icon: Layers,
    },
  ],
  censeur: [
    {
      id: 'cen-subjects',
      title: '1. Régler les matières (Obligatoire vs Facultative)',
      summary:
        'Ouvrez une classe puis cliquez sur « Gérer les matières » pour ajuster les coefficients et définir ce qui est obligatoire ou facultatif.',
      points: [
        'Matière obligatoire (ex : EPS, Maths, Français) : s’applique à toute la classe.',
        'Matière facultative (ex : Espagnol, Musique) : coef 1 par défaut, modifiable selon les règles de votre établissement.',
        'Allemand (LV2) reste séparé d’Espagnol, et AM reste séparé de Musique.',
      ],
      exampleBox: {
        label: 'Saisie des professeurs sans blocage',
        detail:
          'Lorsqu’une matière est facultative, le professeur note uniquement les élèves concernés et laisse les autres cases vides.',
      },
      targetTab: 'makelist',
      targetLabel: 'Ouvrir Classes & Notes',
      icon: BookOpen,
    },
    {
      id: 'cen-teachers',
      title: '2. Ajouter et assigner les Professeurs',
      summary:
        'Dans Profs & Parents, créez vos enseignants (y compris pour Espagnol ou Musique) et choisissez leurs classes et matières.',
      points: [
        'Vous pouvez créer une matière facultative directement en ajoutant son professeur.',
        'Désignez aussi le Titulaire (Professeur Principal) de chaque classe : son nom figurera sur les bulletins.',
      ],
      targetTab: 'roles',
      targetLabel: 'Gérer les Professeurs',
      icon: Users,
    },
    {
      id: 'cen-proclamation',
      title: '3. Contrôler les notes et proclamer les résultats',
      summary:
        'Consultez la vue Proclamation & Conseil pour voir les moyennes générales, rangs, mentions et verrouiller une période clôturée.',
      points: [
        'Les élèves sans note dans une matière facultative ne bloquent jamais le calcul de leur moyenne.',
        'Verrouillez un trimestre ou semestre une fois le conseil de classe terminé.',
      ],
      targetTab: 'proclamation',
      targetLabel: 'Ouvrir Proclamation',
      icon: GraduationCap,
    },
    {
      id: 'cen-bulletins',
      title: '4. Régler les bulletins avec le bouton Oui / Non',
      summary:
        'Sur l’écran Bulletins, contrôlez en un clic si les matières facultatives doivent figurer sur les fiches imprimées et PDF.',
      points: [
        'Réglage initial hérité des paramètres de l’école, modifiable à tout moment avec le bouton « Matières fac. : Oui / Non ».',
        'Le choix s’applique immédiatement à l’aperçu, au PDF individuel, au Grand PDF de classe et au format Word.',
      ],
      targetTab: 'bulletins',
      targetLabel: 'Ouvrir les Bulletins',
      icon: FileSpreadsheet,
    },
  ],
  secretaire: [
    {
      id: 'sec-enroll',
      title: '1. Inscrire et classer les élèves',
      summary:
        'Utilisez le module Inscription pour enregistrer chaque élève, son matricule, sa classe et les coordonnées du parent ou tuteur.',
      points: [
        'Renseignez l’e-mail ou le numéro du parent pour lui ouvrir automatiquement le suivi en ligne.',
        'Les élèves s’ajoutent instantanément dans les listes d’appel et de notes de leur classe.',
      ],
      targetTab: 'inscription',
      targetLabel: 'Ouvrir Inscription',
      icon: Users,
    },
    {
      id: 'sec-lists',
      title: '2. Imprimer et exporter les listes officielles',
      summary:
        'Dans Listes & Classes, filtrez par niveau ou classe et imprimez les fiches d’effectifs ou fiches de notes vierges.',
      points: [
        'Affiche les effectifs filles/garçons et les matières configurées pour chaque cycle.',
        'Exportation directe prête pour l’affichage ou la remise aux enseignants.',
      ],
      targetTab: 'makelist',
      targetLabel: 'Ouvrir Listes & Classes',
      icon: Layers,
    },
    {
      id: 'sec-bulletins',
      title: '3. Tirer les bulletins (avec option Matières fac. Oui / Non)',
      summary:
        'Depuis Bulletins, sélectionnez une classe entière pour télécharger le Grand PDF ou imprimer tous les bulletins d’un coup.',
      points: [
        'Vérifiez l’interrupteur « Matières fac. : Oui / Non » selon la consigne du Directeur ou du Censeur.',
        'Téléchargez aussi une version Word modifiable (.doc) si une retouche manuelle est demandée.',
      ],
      targetTab: 'bulletins',
      targetLabel: 'Ouvrir les Bulletins',
      icon: FileSpreadsheet,
    },
  ],
  teacher: [
    {
      id: 'prof-classes',
      title: '1. Accéder à vos classes et matières assignées',
      summary:
        'Dans Classes & Notes, retrouvez uniquement les classes et matières qui vous ont été confiées par la direction.',
      points: [
        'Choisissez la période en haut (Trimestre 1/2/3 au Collège ou Semestre 1/2 au Lycée).',
        'Sélectionnez votre matière dans la liste déroulante.',
      ],
      targetTab: 'makelist',
      targetLabel: 'Ouvrir mes Classes',
      icon: BookOpen,
    },
    {
      id: 'prof-grades',
      title: '2. Saisir les interrogations, devoirs et compositions',
      summary:
        'Entrez les notes sur 20 (Int. 1, Int. 2, Devoir, Composition) : la moyenne de classe et la moyenne matière se calculent automatiquement.',
      points: [
        'Si vous enseignez une matière facultative (ex : Espagnol ou Musique), ne remplissez les cases que pour les élèves qui suivent votre cours.',
        'Laisser vide pour les autres élèves ne crée aucune erreur ni pénalité.',
        'N’oubliez pas de cliquer sur « Enregistrer les notes » après votre saisie.',
      ],
      exampleBox: {
        label: 'Saisie souple',
        detail:
          'Un élève noté uniquement en Devoir ou en Composition obtient déjà sa moyenne provisoire sans être bloqué.',
      },
      targetTab: 'makelist',
      targetLabel: 'Saisir des notes',
      icon: CheckCircle2,
    },
    {
      id: 'prof-attendance',
      title: '3. Signaler les absences, retards et contacter la direction',
      summary:
        'Signalez une absence ou un retard directement depuis la ligne de l’élève, et utilisez la Messagerie pour échanger avec l’équipe ou les parents.',
      points: [
        'Les heures d’absence saisies remontent automatiquement dans le bulletin trimestriel ou semestriel.',
        'Votre emploi du temps reste actif toute l’année scolaire et vous envoie un rappel (alerte écran, sonnerie et notif appareil) 15 min avant chaque cours, même sans connexion.',
      ],
      targetTab: 'messages',
      targetLabel: 'Ouvrir la Messagerie',
      icon: MessageSquare,
    },
  ],
  parent: [
    {
      id: 'par-home',
      title: '1. Suivre les notes et absences en temps réel',
      summary:
        'Votre page d’accueil résume la moyenne actuelle de chaque enfant, ses dernières notes publiées et ses absences ou retards.',
      points: [
        'Les notifications vous alertent dès qu’une nouvelle note ou absence est enregistrée.',
        'Changez de trimestre ou de semestre pour comparer l’évolution sur toute l’année.',
      ],
      targetTab: 'hub',
      targetLabel: 'Voir le Tableau de bord',
      icon: GraduationCap,
    },
    {
      id: 'par-bulletin',
      title: '2. Consulter et télécharger le bulletin officiel',
      summary:
        'Ouvrez l’onglet Bulletins pour lire le détail par matière, la décision du conseil de classe et télécharger le bulletin en PDF.',
      points: [
        'Les matières obligatoires apparaissent pour tous les élèves.',
        'Les matières facultatives n’apparaissent que si l’établissement les affiche et que votre enfant y participe.',
      ],
      targetTab: 'bulletins',
      targetLabel: 'Voir le Bulletin',
      icon: FileSpreadsheet,
    },
    {
      id: 'par-msg',
      title: '3. Écrire directement à l’établissement',
      summary:
        'Utilisez la Messagerie pour poser une question au Censeur ou aux professeurs et suivre les réponses.',
      points: [
        'Toutes les annonces de l’école restent accessibles dans le panneau Notifications.',
      ],
      targetTab: 'messages',
      targetLabel: 'Ouvrir la Messagerie',
      icon: MessageSquare,
    },
  ],
};

interface TutorialModalProps {
  open: boolean;
  effectiveRole: UserRole;
  schoolName: string;
  userKey: string;
  onClose: () => void;
  onNavigate: (tab: NavTabId) => void;
  isFirstVisitPrompt?: boolean;
  onDismissAutoOpen?: () => void;
}

export function TutorialModal({
  open,
  effectiveRole,
  schoolName,
  userKey,
  onClose,
  onNavigate,
  isFirstVisitPrompt = false,
  onDismissAutoOpen,
}: TutorialModalProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>(effectiveRole);
  const [stepIndex, setStepIndex] = useState(0);
  const [completedStepIds, setCompletedStepIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`schoolaria_tut_done_${userKey}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (open) {
      setSelectedRole(effectiveRole);
      setStepIndex(0);
    }
  }, [open, effectiveRole]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const steps = useMemo(
    () => ROLE_TUTORIAL_STEPS[selectedRole] ?? ROLE_TUTORIAL_STEPS.admin,
    [selectedRole]
  );
  const safeIndex = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const currentStep = steps[safeIndex];
  const StepIcon = currentStep.icon;

  const canSwitchRoles = effectiveRole === 'admin' || effectiveRole === 'censeur';
  const roleChoices: UserRole[] = canSwitchRoles
    ? ['admin', 'censeur', 'secretaire', 'teacher', 'parent']
    : [effectiveRole];

  const markStepCompleted = (stepId: string) => {
    setCompletedStepIds((prev) => {
      if (prev.includes(stepId)) return prev;
      const next = [...prev, stepId];
      try {
        localStorage.setItem(`schoolaria_tut_done_${userKey}`, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const completedInRole = steps.filter((s) => completedStepIds.includes(s.id)).length;
  const canOpenTarget =
    Boolean(currentStep.targetTab) && canAccessTab(effectiveRole, currentStep.targetTab as NavTabId);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-modal-title"
    >
      <div className="bg-white border theme-border-soft rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden text-zinc-900">
        {/* Header */}
        <div className="theme-surface-header px-5 py-4 border-b flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl theme-nav-active flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="tutorial-modal-title" className="text-base font-extrabold truncate">
                Guide rapide · {schoolName}
              </h2>
              <p className="text-xs theme-header-subtext truncate">
                Tutoriel simple étape par étape pour maîtriser votre espace {ROLE_SHORT_LABELS[selectedRole]}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l'aide"
            className="p-2 rounded-xl theme-header-chip border hover:opacity-90 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Role switcher (for management) + progress */}
        <div className="px-5 py-3 border-b border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {roleChoices.map((r) => {
              const active = selectedRole === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setSelectedRole(r);
                    setStepIndex(0);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                    active
                      ? 'theme-btn-primary border-transparent shadow-xs'
                      : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400'
                  }`}
                >
                  {ROLE_SHORT_LABELS[r]}
                </button>
              );
            })}
          </div>

          <div className="text-xs font-semibold text-zinc-600 font-mono-nums">
            Étape {safeIndex + 1} / {steps.length} · {completedInRole}/{steps.length} comprise{completedInRole > 1 ? 's' : ''}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
          {/* Left step list */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-zinc-200 p-3 sm:p-4 space-y-1.5 bg-zinc-50/40">
            {steps.map((step, idx) => {
              const active = idx === safeIndex;
              const done = completedStepIds.includes(step.id);
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-all flex items-start gap-2.5 ${
                    active
                      ? 'theme-pill-soft border-[var(--theme-accent)] font-bold shadow-xs'
                      : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-300'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5 ${
                      done
                        ? 'bg-emerald-600 text-white'
                        : active
                        ? 'theme-btn-primary'
                        : 'bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    {done ? <Check className="w-3 h-3" /> : idx + 1}
                  </span>
                  <span className="leading-snug">{step.title.replace(/^\d+\.\s*/, '')}</span>
                </button>
              );
            })}
          </div>

          {/* Right active step detail */}
          <div className="md:col-span-7 p-5 sm:p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl theme-pill-soft border flex items-center justify-center shrink-0">
                  <StepIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-zinc-900 leading-snug">
                    {currentStep.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-600 mt-1 leading-relaxed">
                    {currentStep.summary}
                  </p>
                </div>
              </div>

              <ul className="space-y-2">
                {currentStep.points.map((point, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs sm:text-[13px] text-zinc-800 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              {currentStep.exampleBox && (
                <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 space-y-1">
                  <p className="font-extrabold">{currentStep.exampleBox.label}</p>
                  <p className="leading-relaxed text-amber-900">{currentStep.exampleBox.detail}</p>
                </div>
              )}

              {canOpenTarget && currentStep.targetTab && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      markStepCompleted(currentStep.id);
                      onNavigate(currentStep.targetTab as NavTabId);
                      onClose();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl theme-pill-soft border font-bold text-xs hover:opacity-90 transition-colors"
                  >
                    <span>{currentStep.targetLabel || 'Ouvrir cet écran'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer navigation */}
        <div className="px-5 py-3.5 border-t border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {isFirstVisitPrompt && onDismissAutoOpen && (
              <button
                type="button"
                onClick={() => {
                  onDismissAutoOpen();
                  onClose();
                }}
                className="text-xs font-semibold text-zinc-500 hover:text-zinc-800 underline"
              >
                Ne plus afficher au démarrage
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Précédent
            </button>

            {safeIndex < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  markStepCompleted(currentStep.id);
                  setStepIndex((i) => Math.min(steps.length - 1, i + 1));
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl theme-btn-primary text-xs font-bold shadow-xs"
              >
                <span>Compris · Suivant</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  markStepCompleted(currentStep.id);
                  if (onDismissAutoOpen) onDismissAutoOpen();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl theme-btn-primary text-xs font-bold shadow-xs"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Terminer le guide</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
