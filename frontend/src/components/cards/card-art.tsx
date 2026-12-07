/**
 * Original SVG card art: suit glyphs, pip layouts, face-card emblems and three card backs. viewBox 250×350.
 */
import { getCard, type CardId, type Rank, type Suit } from '@seep/shared';
import { memo, useId } from 'react';
import type { CardBack } from '@/stores/settings-store';

export const CARD_W = 250;
export const CARD_H = 350;

/** Suit glyphs drawn in a 100×100 box. */
const SUIT_PATHS: Record<Suit, string> = {
  H: 'M50 90 C22 68 4 50 4 31 C4 15 16 5 29 5 C39 5 46 11 50 20 C54 11 61 5 71 5 C84 5 96 15 96 31 C96 50 78 68 50 90 Z',
  D: 'M50 3 C60 20 74 36 90 50 C74 64 60 80 50 97 C40 80 26 64 10 50 C26 36 40 20 50 3 Z',
  S: 'M50 4 C63 24 94 40 94 63 C94 77 83 85 72 85 C63 85 57 80 54 74 C55 83 59 90 67 96 L33 96 C41 90 45 83 46 74 C43 80 37 85 28 85 C17 85 6 77 6 63 C6 40 37 24 50 4 Z',
  C: 'M50 8 A19 19 0 0 1 61 43 A19 19 0 1 1 55 64 C56 79 60 89 68 96 L32 96 C40 89 44 79 45 64 A19 19 0 1 1 39 43 A19 19 0 0 1 50 8 Z',
};

export function suitColor(suit: Suit, fourColor: boolean): string {
  if (!fourColor) return suit === 'H' || suit === 'D' ? '#C1121F' : '#121212';
  return { S: '#121212', H: '#C1121F', D: '#1F5FBF', C: '#1D7A3A' }[suit];
}

export function SuitGlyph({
  suit,
  x,
  y,
  size,
  color,
  flip = false,
}: {
  suit: Suit;
  x: number;
  y: number;
  size: number;
  color: string;
  flip?: boolean;
}) {
  const s = size / 100;
  const transform = flip
    ? `translate(${x + size / 2} ${y + size / 2}) rotate(180) translate(${-size / 2} ${-size / 2}) scale(${s})`
    : `translate(${x} ${y}) scale(${s})`;
  return <path d={SUIT_PATHS[suit]} fill={color} transform={transform} />;
}

/** Pip centres for 2–10 (x, y, flipped). */
const L = 72;
const C = 125;
const R = 178;
const PIPS: Record<string, [number, number][]> = {
  '2': [
    [C, 72],
    [C, 278],
  ],
  '3': [
    [C, 72],
    [C, 175],
    [C, 278],
  ],
  '4': [
    [L, 72],
    [R, 72],
    [L, 278],
    [R, 278],
  ],
  '5': [
    [L, 72],
    [R, 72],
    [C, 175],
    [L, 278],
    [R, 278],
  ],
  '6': [
    [L, 72],
    [R, 72],
    [L, 175],
    [R, 175],
    [L, 278],
    [R, 278],
  ],
  '7': [
    [L, 72],
    [R, 72],
    [C, 123],
    [L, 175],
    [R, 175],
    [L, 278],
    [R, 278],
  ],
  '8': [
    [L, 72],
    [R, 72],
    [C, 123],
    [L, 175],
    [R, 175],
    [C, 227],
    [L, 278],
    [R, 278],
  ],
  '9': [
    [L, 72],
    [R, 72],
    [L, 141],
    [R, 141],
    [C, 175],
    [L, 209],
    [R, 209],
    [L, 278],
    [R, 278],
  ],
  '10': [
    [L, 72],
    [R, 72],
    [C, 106],
    [L, 141],
    [R, 141],
    [L, 209],
    [R, 209],
    [C, 244],
    [L, 278],
    [R, 278],
  ],
};

function Corner({ rank, suit, color }: { rank: Rank; suit: Suit; color: string }) {
  const index = (
    <>
      <text
        x={30}
        y={50}
        textAnchor="middle"
        fontFamily="var(--font-cinzel), Georgia, serif"
        fontWeight={700}
        fontSize={rank === '10' ? 36 : 42}
        letterSpacing={rank === '10' ? -3 : 0}
        fill={color}
      >
        {rank}
      </text>
      <SuitGlyph suit={suit} x={15} y={60} size={30} color={color} />
    </>
  );
  return (
    <>
      <g>{index}</g>
      <g transform={`rotate(180 ${CARD_W / 2} ${CARD_H / 2})`}>{index}</g>
    </>
  );
}

/** Original face-card emblems: King = crown, Queen = lotus, Jack = plume. */
function FaceEmblem({ rank, suit, color }: { rank: 'J' | 'Q' | 'K'; suit: Suit; color: string }) {
  const gold = '#B8902A';
  const half = (
    <g>
      {rank === 'K' && (
        <path
          d="M85 150 L95 95 L112 125 L125 82 L138 125 L155 95 L165 150 Z"
          fill={gold}
          stroke={color}
          strokeWidth={3}
          strokeLinejoin="round"
        />
      )}
      {rank === 'Q' && (
        <g fill="none" stroke={color} strokeWidth={4} strokeLinejoin="round">
          <path d="M125 150 C108 132 106 108 125 86 C144 108 142 132 125 150 Z" fill={gold} />
          <path d="M125 150 C100 140 88 122 92 102 C110 108 120 126 125 150 Z" />
          <path d="M125 150 C150 140 162 122 158 102 C140 108 130 126 125 150 Z" />
        </g>
      )}
      {rank === 'J' && (
        <g strokeLinecap="round">
          <path
            d="M120 150 C118 125 124 100 142 82 C140 106 136 128 130 150 Z"
            fill={gold}
            stroke={color}
            strokeWidth={3}
          />
          <path d="M108 150 L142 150" stroke={color} strokeWidth={6} />
          <circle cx={125} cy={150} r={6} fill={color} />
        </g>
      )}
    </g>
  );
  return (
    <g>
      <rect
        x={58}
        y={62}
        width={134}
        height={226}
        rx={10}
        fill="#FBF3DC"
        stroke={gold}
        strokeWidth={4}
      />
      <rect
        x={66}
        y={70}
        width={118}
        height={210}
        rx={7}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
      />
      {half}
      <g transform={`rotate(180 ${CARD_W / 2} ${CARD_H / 2})`}>{half}</g>
      <line x1={70} y1={175} x2={180} y2={175} stroke={gold} strokeWidth={2} />
      <circle cx={125} cy={175} r={24} fill="#FBF3DC" stroke={gold} strokeWidth={3} />
      <SuitGlyph suit={suit} x={109} y={159} size={32} color={color} />
    </g>
  );
}

export const CardFace = memo(function CardFace({
  id,
  fourColor,
}: {
  id: CardId;
  fourColor: boolean;
}) {
  const card = getCard(id);
  const color = suitColor(card.suit, fourColor);
  const pips = PIPS[card.rank];
  return (
    <svg viewBox={`0 0 ${CARD_W} ${CARD_H}`} className="block h-full w-full" aria-hidden>
      <rect
        x={2}
        y={2}
        width={246}
        height={346}
        rx={18}
        fill="#FFFDF4"
        stroke="#D9CFAE"
        strokeWidth={3}
      />
      <Corner rank={card.rank} suit={card.suit} color={color} />
      {card.rank === 'A' && (
        <g>
          <circle
            cx={125}
            cy={175}
            r={64}
            fill="none"
            stroke="#D4AF37"
            strokeWidth={3}
            strokeDasharray="4 6"
          />
          <SuitGlyph suit={card.suit} x={75} y={125} size={100} color={color} />
        </g>
      )}
      {pips?.map(([x, y], i) => (
        <SuitGlyph
          key={i}
          suit={card.suit}
          x={x - 23}
          y={y - 23}
          size={46}
          color={color}
          flip={y > 175}
        />
      ))}
      {(card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') && (
        <FaceEmblem rank={card.rank} suit={card.suit} color={color} />
      )}
    </svg>
  );
});

const BACKS: Record<CardBack, { base: string; line: string; accent: string }> = {
  royal: { base: '#5E0B16', line: '#D4AF37', accent: '#8C1626' },
  emerald: { base: '#0B3D2E', line: '#F5D67B', accent: '#0F5132' },
  onyx: { base: '#111111', line: '#D4AF37', accent: '#262626' },
};

export const CardBackArt = memo(function CardBackArt({ style }: { style: CardBack }) {
  const id = useId().replace(/:/g, '');
  const b = BACKS[style];
  return (
    <svg viewBox={`0 0 ${CARD_W} ${CARD_H}`} className="block h-full w-full" aria-hidden>
      <defs>
        <pattern id={`p${id}`} width={22} height={22} patternUnits="userSpaceOnUse">
          <rect width={22} height={22} fill={b.base} />
          {style === 'royal' && (
            <path
              d="M0 11 L11 0 L22 11 L11 22 Z"
              fill="none"
              stroke={b.line}
              strokeWidth={1}
              opacity={0.55}
            />
          )}
          {style === 'emerald' && (
            <circle
              cx={11}
              cy={11}
              r={4}
              fill="none"
              stroke={b.line}
              strokeWidth={1}
              opacity={0.5}
            />
          )}
          {style === 'onyx' && (
            <path d="M0 0 L22 22 M22 0 L0 22" stroke={b.line} strokeWidth={0.8} opacity={0.35} />
          )}
        </pattern>
      </defs>
      <rect
        x={2}
        y={2}
        width={246}
        height={346}
        rx={18}
        fill={b.base}
        stroke="#D4AF37"
        strokeWidth={4}
      />
      <rect
        x={16}
        y={16}
        width={218}
        height={318}
        rx={10}
        fill={`url(#p${id})`}
        stroke={b.line}
        strokeWidth={2}
      />
      <circle cx={125} cy={175} r={46} fill={b.accent} stroke={b.line} strokeWidth={3} />
      <text
        x={125}
        y={192}
        textAnchor="middle"
        fontFamily="var(--font-cinzel), Georgia, serif"
        fontWeight={700}
        fontSize={48}
        fill={b.line}
      >
        S
      </text>
    </svg>
  );
});
