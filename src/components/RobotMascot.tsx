import { motion, useReducedMotion } from 'framer-motion';

export type RobotRole =
  | 'clari_landing'
  | 'admin_pinky'
  | 'user_glow'
  | 'user_assist'
  | 'user_tech';

export type RobotMood = 'welcome' | 'thinking' | 'working' | 'success' | 'idle';

const ROBOT_ASSETS: Record<RobotRole, { src: string; alt: string; frameClass: string }> = {
  clari_landing: {
    src: '/assets/robots/clari-landing.png',
    alt: 'Clari — ClariScope AI purple lavender assistant robot',
    frameClass: 'bg-gradient-to-br from-[#F3E8FF] via-[#FCE7F3] to-[#E0F2FE]',
  },
  admin_pinky: {
    src: '/assets/robots/admin-pinky.png',
    alt: 'Pinky — ClariScope AI internal team admin robot',
    frameClass: 'bg-gradient-to-br from-[#FCE7F3] via-[#FBCFE8] to-[#F3E8FF]',
  },
  user_glow: {
    src: '/assets/robots/user-glow.png',
    alt: 'ClariScope AI user dashboard companion robot',
    frameClass: 'bg-gradient-to-br from-[#F3E8FF] via-[#E0F2FE] to-[#FEF9C3]',
  },
  user_assist: {
    src: '/assets/robots/user-assist.png',
    alt: 'ClariScope AI builder & assistance robot',
    frameClass: 'bg-gradient-to-br from-[#F1F5F9] via-[#E0F2FE] to-[#DCFCE7]',
  },
  user_tech: {
    src: '/assets/robots/user-tech.png',
    alt: 'ClariScope AI technology & discovery robot',
    frameClass: 'bg-gradient-to-br from-[#E0F2FE] via-[#F3E8FF] to-[#FEF3C7]',
  },
};

interface RobotMascotProps {
  role: RobotRole;
  mood?: RobotMood;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  caption?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<RobotMascotProps['size']>, string> = {
  xs: 'w-10 h-10 rounded-full',
  sm: 'w-14 h-14 rounded-2xl',
  md: 'w-24 h-24 rounded-3xl',
  lg: 'w-44 h-44 sm:w-56 sm:h-56 rounded-3xl',
};

export function RobotMascot({
  role,
  mood = 'idle',
  size = 'md',
  caption,
  className = '',
}: RobotMascotProps) {
  const reduced = useReducedMotion();
  const meta = ROBOT_ASSETS[role];

  const animateProps = reduced
    ? {}
    : mood === 'welcome'
      ? { y: [0, -6, 0], rotate: [0, 1.5, -1.5, 0] }
      : mood === 'thinking'
        ? { scale: [1, 1.03, 1] }
        : mood === 'working'
          ? { y: [0, -4, 0] }
          : mood === 'success'
            ? { scale: [0.96, 1.05, 1] }
            : { y: [0, -3, 0] };

  return (
    <div className={`inline-flex flex-col items-center gap-1.5 select-none ${className}`}>
      <motion.div
        animate={animateProps}
        transition={{
          duration: mood === 'success' ? 0.7 : 3.4,
          repeat: mood === 'success' ? 0 : Infinity,
          ease: 'easeInOut',
        }}
        className={`relative overflow-hidden border border-[#E9E2F5] shadow-sm p-1 ${meta.frameClass} ${SIZE_CLASSES[size]}`}
      >
        <img
          src={meta.src}
          alt={meta.alt}
          className="w-full h-full object-cover rounded-2xl"
          loading="lazy"
        />
      </motion.div>
      {caption && (
        <span className="text-xs font-medium text-[#5B5470] bg-white/85 px-2.5 py-0.5 rounded-full border border-[#E9E2F5]">
          {caption}
        </span>
      )}
    </div>
  );
}
