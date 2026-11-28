import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Maximize2, Minimize2, X } from 'lucide-react';

export const DASHBOARD_SLIDE_UP_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface DashboardWidgetSlideUpShellProps {
  widgetId: string;
  title: string;
  category?: string;
  staggerIndex?: number;
  className?: string;
  hideHeaderInNormalMode?: boolean;
  children: React.ReactNode;
}

export const DashboardWidgetSlideUpShell: React.FC<DashboardWidgetSlideUpShellProps> = ({
  widgetId,
  title,
  category,
  staggerIndex = 0,
  className = '',
  hideHeaderInNormalMode = false,
  children,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const slideUpDelay = prefersReducedMotion
    ? 0
    : Math.min(0.04 + staggerIndex * 0.055, 0.65);

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsFullscreen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

  const fullscreenModal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {isFullscreen && (
              <motion.div
                key={`fullscreen-backdrop-${widgetId}`}
                data-testid={`dashboard-widget-fullscreen-overlay-${widgetId}`}
                role="dialog"
                aria-modal="true"
                aria-label={`Mode plein écran : ${title}`}
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: 'easeOut' }}
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setIsFullscreen(false);
                  }
                }}
                className="fixed inset-0 z-[9990] bg-slate-950/75 backdrop-blur-xs p-3 sm:p-6 flex flex-col"
              >
                <motion.div
                  initial={
                    prefersReducedMotion
                      ? false
                      : { opacity: 0, y: 20, scale: 0.985 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 14, scale: 0.985 }
                  }
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.24,
                    ease: DASHBOARD_SLIDE_UP_EASE,
                  }}
                  className="w-full h-full max-w-[1680px] mx-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shadow-2xl flex flex-col overflow-hidden"
                >
                  {/* Barre supérieure du mode Plein écran */}
                  <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0">
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                        {title}
                      </h2>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                        {category && (
                          <>
                            <span className="truncate">{category}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>Affichage agrandi plein écran</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">Échap pour quitter</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid={`dashboard-widget-exit-fullscreen-btn-${widgetId}`}
                        onClick={() => setIsFullscreen(false)}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Réduire</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFullscreen(false)}
                        aria-label="Fermer le mode plein écran"
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Contenu du widget agrandi */}
                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
                    {children}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <>
      <motion.div
        layout="position"
        data-dashboard-slideup-widget={widgetId}
        initial={prefersReducedMotion ? false : { opacity: 0, y: 24, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.985 }}
        transition={{
          duration: prefersReducedMotion ? 0 : 0.36,
          delay: slideUpDelay,
          ease: DASHBOARD_SLIDE_UP_EASE,
        }}
        className={`group/widget relative min-w-0 ${className}`}
      >
        {!hideHeaderInNormalMode && (
          <div className="mb-1.5 px-0.5 flex items-center justify-between gap-2 print:hidden">
            <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
                {title}
              </span>
              {category && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline text-slate-400">
                    ·
                  </span>
                  <span className="hidden sm:inline truncate">{category}</span>
                </>
              )}
            </div>

            <button
              type="button"
              data-testid={`dashboard-widget-fullscreen-btn-${widgetId}`}
              onClick={() => setIsFullscreen(true)}
              aria-label={`Afficher en plein écran : ${title}`}
              title={`Agrandir « ${title} » en plein écran`}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Maximize2 className="w-3 h-3 shrink-0" />
              <span>Plein écran</span>
            </button>
          </div>
        )}

        {isFullscreen ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 px-5 py-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2 min-w-0">
              <Maximize2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="truncate font-medium">
                « {title} » est actuellement affiché en mode plein écran.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Restaurer ici</span>
            </button>
          </div>
        ) : (
          children
        )}
      </motion.div>

      {fullscreenModal}
    </>
  );
};
