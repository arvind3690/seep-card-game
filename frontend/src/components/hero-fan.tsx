'use client';

import type { CardId } from '@seep/shared';
import { motion } from 'framer-motion';
import { CardFace } from '@/components/cards/card-art';

const FAN: CardId[] = ['9S', '10D', 'KH', 'AS', 'QC'];

/** Five cards fanning out over the felt on page load. */
export function HeroFan() {
  return (
    <div className="relative h-44 w-72 sm:h-52 sm:w-96" aria-hidden>
      {FAN.map((id, i) => {
        const offset = i - (FAN.length - 1) / 2;
        return (
          <motion.div
            key={id}
            className="absolute bottom-0 left-1/2 w-20 origin-bottom drop-shadow-[0_8px_16px_rgba(0,0,0,0.6)] sm:w-24"
            style={{ marginLeft: -40, aspectRatio: '5 / 7' }}
            initial={{ rotate: 0, x: 0, y: 40, opacity: 0 }}
            animate={{ rotate: offset * 14, x: offset * 34, y: Math.abs(offset) * 8, opacity: 1 }}
            transition={{ delay: 0.15 + i * 0.08, type: 'spring', stiffness: 120, damping: 14 }}
          >
            <CardFace id={id} fourColor={false} />
          </motion.div>
        );
      })}
    </div>
  );
}
