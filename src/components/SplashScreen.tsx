import { useEffect, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { GraduationCap } from 'lucide-react';

interface SplashScreenProps {
  onFinish: () => void;
}

interface SymbolLetterSpec {
  char: string;
  symbol: string;
  isAccentPart: boolean;
}

const SCHOOLARIA_TOKENS: SymbolLetterSpec[] = [
  { char: 'S', symbol: '∑', isAccentPart: false },
  { char: 'c', symbol: 'π', isAccentPart: false },
  { char: 'h', symbol: '∫', isAccentPart: false },
  { char: 'o', symbol: 'Δ', isAccentPart: false },
  { char: 'o', symbol: 'Ω', isAccentPart: false },
  { char: 'l', symbol: 'λ', isAccentPart: false },
  { char: 'a', symbol: '√', isAccentPart: true },
  { char: 'r', symbol: '∞', isAccentPart: true },
  { char: 'i', symbol: 'Φ', isAccentPart: true },
  { char: 'a', symbol: 'α', isAccentPart: true },
];

const OUTER_RING_SYMBOLS = ['E=mc²', 'θ', 'Ψ', 'β', '∇', '∂'];

function buildOrbitKeyframes(index: number, total: number, radius: number) {
  const steps = 10;
  const baseAngle = (index / total) * Math.PI * 2 - Math.PI / 2;
  const letterOffset = (index - (total - 1) / 2) * 20;

  const x: number[] = [];
  const y: number[] = [];
  const rotate: number[] = [];
  const scale: number[] = [];
  const opacity: number[] = [];

  for (let i = 0; i <= steps; i += 1) {
    const p = i / steps;
    // Phase 1 (0..0.48): wide orbital spin around center.
    // Phase 2 (0.48..1.0): spiral inward into the exact letter slot.
    const convergeT = p <= 0.45 ? 0 : (p - 0.45) / 0.55;
    const easeIn = convergeT * convergeT * (3 - 2 * convergeT);
    const currentRadius = radius * (1 - easeIn);
    const angle = baseAngle + p * Math.PI * 2.35;

    const worldX = Math.cos(angle) * currentRadius;
    const worldY = Math.sin(angle) * currentRadius - 12 * (1 - easeIn);

    const blendToSlot = Math.pow(p, 1.55);
    x.push(Math.round((worldX - letterOffset * (1 - blendToSlot)) * 10) / 10);
    y.push(Math.round(worldY * 10) / 10);
    rotate.push(Math.round((1 - easeIn) * (index % 2 === 0 ? 320 : -320)));
    scale.push(p < 0.15 ? 0.65 + p * 3 : p < 0.78 ? 1.12 : 1.12 - (p - 0.78) * 2.8);
    opacity.push(p < 0.1 ? p * 10 : p < 0.8 ? 1 : Math.max(0, 1 - (p - 0.8) / 0.18));
  }

  return { x, y, rotate, scale, opacity };
}

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const durationMs = prefersReducedMotion ? 1100 : 3200;
    const timer = setTimeout(onFinish, durationMs);
    return () => clearTimeout(timer);
  }, [onFinish, prefersReducedMotion]);

  const tokenKeyframes = useMemo(
    () => SCHOOLARIA_TOKENS.map((_, idx) => buildOrbitKeyframes(idx, SCHOOLARIA_TOKENS.length, 118)),
    []
  );

  return (
    <div
      onClick={onFinish}
      className="fixed inset-0 z-50 theme-surface-header flex flex-col items-center justify-center cursor-pointer select-none overflow-hidden px-4"
    >
      {/* Concentric rotating geometric halo that collapses into the Schoolaria core */}
      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          initial={{ scale: 1.45, rotate: 0, opacity: 0 }}
          animate={{
            scale: [1.45, 1.18, 0.75, 0.25],
            rotate: [0, 180, 320, 360],
            opacity: [0, 0.35, 0.45, 0],
          }}
          transition={{ duration: 1.95, ease: [0.22, 1, 0.36, 1] }}
          className="absolute w-72 h-72 sm:w-88 sm:h-88 rounded-full border border-dashed border-current pointer-events-none"
        />
      )}

      {/* Outer ring secondary academic glyphs that spin and converge inward */}
      {!prefersReducedMotion &&
        OUTER_RING_SYMBOLS.map((glyph, idx) => {
          const angle = (idx / OUTER_RING_SYMBOLS.length) * Math.PI * 2;
          const startX = Math.cos(angle) * 142;
          const startY = Math.sin(angle) * 142;
          const midX = Math.cos(angle + Math.PI * 0.9) * 96;
          const midY = Math.sin(angle + Math.PI * 0.9) * 96;
          return (
            <motion.span
              key={glyph}
              aria-hidden="true"
              initial={{ x: startX, y: startY, opacity: 0, scale: 0.6, rotate: 0 }}
              animate={{
                x: [startX, midX, 0],
                y: [startY, midY, -18],
                opacity: [0, 0.55, 0.45, 0],
                scale: [0.6, 1.05, 0.35],
                rotate: [0, 240, 420],
              }}
              transition={{ duration: 1.85, ease: [0.22, 1, 0.36, 1] }}
              className="absolute font-mono-nums text-sm sm:text-base font-bold theme-header-subtext pointer-events-none"
            >
              {glyph}
            </motion.span>
          );
        })}

      <div className="relative flex flex-col items-center text-center px-6">
        {/* Graduation crest emerging as symbols coalesce */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.35, rotate: -90 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={
            prefersReducedMotion
              ? { duration: 0.25 }
              : { delay: 1.42, duration: 0.55, ease: [0.16, 1, 0.3, 1] }
          }
          className="w-16 h-16 rounded-2xl theme-nav-active flex items-center justify-center shadow-xl shadow-black/20 mb-5"
        >
          <GraduationCap className="w-8 h-8" />
        </motion.div>

        {/* Assembled wordmark: rotating symbols spiral in and lock into each letter */}
        <h1
          aria-label="Schoolaria"
          className="relative inline-flex items-baseline justify-center text-4xl sm:text-5xl font-extrabold tracking-tight"
        >
          {SCHOOLARIA_TOKENS.map((token, idx) => {
            const kf = tokenKeyframes[idx];
            return (
              <span key={`${token.char}-${idx}`} className="relative inline-block">
                {!prefersReducedMotion && (
                  <motion.span
                    aria-hidden="true"
                    animate={{
                      x: kf.x,
                      y: kf.y,
                      rotate: kf.rotate,
                      scale: kf.scale,
                      opacity: kf.opacity,
                    }}
                    transition={{
                      duration: 1.95,
                      ease: 'linear',
                    }}
                    className={`absolute inset-0 flex items-center justify-center font-mono-nums pointer-events-none ${
                      token.isAccentPart ? 'theme-header-subtext' : ''
                    }`}
                  >
                    {token.symbol}
                  </motion.span>
                )}

                <motion.span
                  aria-hidden="true"
                  initial={
                    prefersReducedMotion
                      ? { opacity: 1, scale: 1 }
                      : { opacity: 0, scale: 0.35, rotate: -25 }
                  }
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.2 }
                      : {
                          delay: 1.52 + idx * 0.032,
                          duration: 0.38,
                          ease: [0.16, 1, 0.3, 1],
                        }
                  }
                  className={`inline-block ${token.isAccentPart ? 'theme-header-subtext' : ''}`}
                >
                  {token.char}
                </motion.span>
              </span>
            );
          })}
        </h1>

        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={prefersReducedMotion ? { duration: 0.2 } : { delay: 1.95, duration: 0.45 }}
          className="mt-3 flex items-center justify-center gap-2 text-sm sm:text-base font-semibold tracking-wide theme-header-subtext"
        >
          <span>par (⌐■_■) ·</span>
          <span className="inline-flex items-stretch leading-none select-none">
            <svg
              viewBox="0 0 14 22"
              className="w-3.5 h-[1.35em] theme-header-subtext shrink-0"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M1 12.5L3.5 12.5L6.4 20.2L11.4 1L14 1"
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="border-t-2 border-current pt-[3px] pr-1 pl-[2px] tracking-wider leading-tight">
              i²©τθπ
            </span>
          </span>
        </motion.div>

        <motion.button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFinish();
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.78 }}
          transition={{ delay: prefersReducedMotion ? 0.1 : 0.6, duration: 0.35 }}
          className="mt-8 px-3.5 py-1.5 rounded-xl theme-header-chip border text-xs font-semibold tracking-wide transition-opacity hover:opacity-100"
        >
          Passer l&apos;animation
        </motion.button>
      </div>
    </div>
  );
}
