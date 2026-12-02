import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  MonitorSmartphone,
  WifiOff,
  X,
  CheckCircle2,
  Laptop,
  Smartphone,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'card';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { canNativeInstall, isStandalone, promptInstall } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isStandalone) return null;

  const handleClick = () => {
    setShowGuideModal(true);
  };

  const handleDirectWebInstall = async () => {
    if (!canNativeInstall) return;
    const accepted = await promptInstall();
    if (accepted) {
      setShowGuideModal(false);
    }
  };

  const buttonClass =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold transition-all whitespace-nowrap shrink-0'
      : variant === 'card'
      ? 'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl theme-nav-active border theme-border-soft text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-xs'
      : 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Installer (PC / Mobile)</span>
      </button>

      {showGuideModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-zinc-950/65 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white border theme-border-soft rounded-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5 text-zinc-800">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl theme-btn-primary flex items-center justify-center shrink-0">
                    <MonitorSmartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold theme-text-ink">
                      Installer Schoolaria (PC / Mobile)
                    </h3>
                    <p className="text-xs theme-text-accent">
                      Vous êtes actuellement sur la version Web
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                  aria-label="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                {/* Mobile PWA / APK Installation Guide */}
                <div className="p-4 rounded-xl theme-pill-soft border space-y-2.5">
                  <p className="font-bold theme-text-ink flex items-center gap-2 text-sm">
                    <Smartphone className="w-4 h-4 theme-text-accent shrink-0" />
                    Application Mobile (Android / iOS)
                  </p>
                  <p className="text-zinc-700 leading-relaxed">
                    Sur téléphone, ouvrez ce site dans <strong>Chrome</strong> ou <strong>Safari</strong> puis sélectionnez <strong>Ajouter à l’écran d’accueil / Installer l’application</strong>, ou demandez le fichier APK à la Direction de votre établissement.
                  </p>
                </div>

                {/* Optional PC / Browser Shortcut */}
                <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2">
                  <p className="font-bold text-zinc-900 flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-zinc-700 shrink-0" />
                    Installation sur PC (Chrome / Edge / Windows)
                  </p>
                  <p className="text-zinc-600 leading-relaxed">
                    Sur ordinateur, cliquez sur le menu du navigateur (⋮ → <strong>Installer Schoolaria</strong>) pour créer un raccourci autonome, ou utilisez l’installateur Windows fourni par l’administration.
                  </p>
                  {canNativeInstall && (
                    <button
                      type="button"
                      onClick={() => void handleDirectWebInstall()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-[11px] font-bold text-zinc-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Installer sur cet appareil maintenant
                    </button>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <p className="text-zinc-700 leading-relaxed">
                    <strong>Mode Hors-ligne / Délestage activé :</strong> Vos classes, élèves, notes et bulletins sont sauvegardés localement et se synchronisent automatiquement dès le retour d’Internet.
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="px-5 py-2 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
                >
                  Compris
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print bg-amber-600 text-white text-xs font-semibold px-4 py-2 flex items-center justify-center gap-2 z-50">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        Mode hors-ligne (délestage) — Les données locales sont chargées et vos saisies se synchroniseront automatiquement au retour d’Internet.
      </span>
    </div>
  );
}
