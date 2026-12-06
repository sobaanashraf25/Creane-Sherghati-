import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { SCHOOL_LOGO_SRC } from '../lib/schoolBrand';
import { FOOTER_CREDIT, SCHOOL_NAME, SCHOOL_SESSION } from '../types/school';

export function SplashScreen({
  onFinish,
  durationMs = 2000,
}: {
  onFinish: () => void;
  durationMs?: number;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onFinish, durationMs);
    return () => window.clearTimeout(timer);
  }, [onFinish, durationMs]);

  return (
    <motion.div
      key="creane-splash-screen"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04 }}
      transition={{ duration: 0.42, ease: 'easeInOut' }}
      className="fixed inset-0 z-[100] bg-white flex flex-col items-center justify-between px-6 py-12 safe-top safe-bottom select-none"
    >
      <div />

      <div className="flex flex-col items-center text-center">
        {/* Expanding Emerald Halo + Crest Logo */}
        <div className="relative flex items-center justify-center">
          <motion.div
            initial={{ scale: 0.72, opacity: 0 }}
            animate={{ scale: [0.85, 1.18, 1.08], opacity: [0.35, 0.14, 0] }}
            transition={{ duration: 1.7, ease: 'easeOut' }}
            className="absolute w-40 h-40 rounded-full bg-[#52A656]"
          />
          <motion.div
            initial={{ scale: 0.65, opacity: 0, rotate: -6 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: 'spring', damping: 18, stiffness: 220 }}
            className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-[32px] bg-white shadow-[0_14px_40px_rgba(82,166,86,0.18)] border border-[#52A656]/15 flex items-center justify-center overflow-hidden p-2"
          >
            <img
              src={SCHOOL_LOGO_SRC}
              alt={SCHOOL_NAME}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </motion.div>
        </div>

        <motion.h1
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.5, ease: 'easeOut' }}
          className="text-2xl sm:text-[28px] font-extrabold text-[#111827] tracking-tight mt-6"
        >
          {SCHOOL_NAME}
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45, duration: 0.45, ease: 'easeOut' }}
          className="text-xs font-bold tracking-widest uppercase text-[#52A656] mt-1.5"
        >
          Academic Session {SCHOOL_SESSION}
        </motion.p>

        {/* Smooth 2-second loading bar */}
        <div className="w-40 h-1.5 rounded-full bg-[#ECF7ED] overflow-hidden mt-7">
          <motion.div
            initial={{ width: '0%' }}
            animate={{ width: '100%' }}
            transition={{ duration: (durationMs - 180) / 1000, ease: 'easeInOut' }}
            className="h-full rounded-full bg-[#52A656]"
          />
        </div>
      </div>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5, duration: 0.4 }}
        className="text-xs font-medium text-[#9CA3AF]"
      >
        {FOOTER_CREDIT}
      </motion.p>
    </motion.div>
  );
}
