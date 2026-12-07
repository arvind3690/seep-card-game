'use client';

import { motion } from 'framer-motion';

export function HeroTitle() {
  return (
    <motion.h1
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
      className="font-display text-6xl font-bold tracking-widest text-gold drop-shadow-[0_0_24px_rgba(212,175,55,0.35)]"
    >
      Seep
    </motion.h1>
  );
}
