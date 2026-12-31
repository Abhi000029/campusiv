import { motion, useReducedMotion } from "framer-motion";

interface BrandLogoProps {
  animated?: boolean;
  size?: "sm" | "md" | "lg";
  theme?: "dark" | "light";
  showWordmark?: boolean;
}

const sizeMap = {
  sm: { icon: 32, text: "text-lg" },
  md: { icon: 40, text: "text-xl" },
  lg: { icon: 72, text: "text-4xl" },
};

export function BrandLogo({
  animated = false,
  size = "md",
  theme = "dark",
  showWordmark = true,
}: BrandLogoProps) {
  const prefersReducedMotion = useReducedMotion();
  const shouldAnimate = animated && !prefersReducedMotion;
  const dims = sizeMap[size];
  const wordmarkColor = theme === "light" ? "text-white" : "text-navy";

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        width={dims.icon}
        height={dims.icon}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="CampusIV logo"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="civ-grad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#14B8A6" />
          </linearGradient>
        </defs>

        {/* Rounded square shield */}
        <motion.rect
          x="4"
          y="4"
          width="56"
          height="56"
          rx="16"
          fill={theme === "light" ? "rgba(255,255,255,0.08)" : "#0B1F3A"}
          stroke="url(#civ-grad)"
          strokeWidth="2.5"
          pathLength={1}
          initial={shouldAnimate ? { strokeDasharray: 1, strokeDashoffset: 1, opacity: 0 } : false}
          animate={shouldAnimate ? { strokeDasharray: 1, strokeDashoffset: 0, opacity: 1 } : undefined}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />

        {/* Campus arch / destination pin outline */}
        <motion.path
          d="M32 14C23.7 14 17 20.5 17 28.6C17 38.7 32 50.5 32 50.5C32 50.5 47 38.7 47 28.6C47 20.5 40.3 14 32 14Z"
          stroke="url(#civ-grad)"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          initial={shouldAnimate ? { strokeDasharray: 1, strokeDashoffset: 1, opacity: 0 } : false}
          animate={shouldAnimate ? { strokeDasharray: 1, strokeDashoffset: 0, opacity: 1 } : undefined}
          transition={{ duration: 1.0, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
        />

        {/* Inner compass / route node */}
        <motion.path
          d="M25.5 29.5L31 24L38.5 27.5L33 33L25.5 29.5Z"
          fill="#14B8A6"
          initial={shouldAnimate ? { scale: 0, opacity: 0 } : false}
          animate={shouldAnimate ? { scale: 1, opacity: 1 } : undefined}
          transition={{ duration: 0.45, delay: 0.95, ease: "backOut" }}
          style={{ transformOrigin: "32px 28.5px" }}
        />

        {/* Signal dot */}
        <motion.circle
          cx="32"
          cy="28.5"
          r="2.1"
          fill="#FFFFFF"
          initial={shouldAnimate ? { scale: 0 } : false}
          animate={shouldAnimate ? { scale: 1 } : undefined}
          transition={{ duration: 0.3, delay: 1.15 }}
          style={{ transformOrigin: "32px 28.5px" }}
        />
      </svg>

      {showWordmark && (
        <motion.span
          className={`font-display font-bold tracking-tight ${dims.text} ${wordmarkColor}`}
          initial={shouldAnimate ? { opacity: 0, x: -10 } : false}
          animate={shouldAnimate ? { opacity: 1, x: 0 } : undefined}
          transition={{ duration: 0.6, delay: 0.65, ease: [0.22, 1, 0.36, 1] }}
        >
          Campus
          <span className="bg-gradient-to-r from-brand-blue to-brand-teal bg-clip-text text-transparent">
            IV
          </span>
        </motion.span>
      )}
    </div>
  );
}
