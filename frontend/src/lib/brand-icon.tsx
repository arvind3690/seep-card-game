/** The Seep app icon (original design), rendered by next/og for favicons and PWA icons. */
const SPADE =
  'M50 4 C63 24 94 40 94 63 C94 77 83 85 72 85 C63 85 57 80 54 74 C55 83 59 90 67 96 L33 96 C41 90 45 83 46 74 C43 80 37 85 28 85 C17 85 6 77 6 63 C6 40 37 24 50 4 Z';

export function BrandIcon({ size, maskable = false }: { size: number; maskable?: boolean }) {
  // Maskable icons keep the artwork inside the central 80% safe zone.
  const card = Math.round(size * (maskable ? 0.46 : 0.58));
  return (
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'radial-gradient(circle at 50% 40%, #13603c 0%, #0b3d2e 60%, #06261c 100%)',
        borderRadius: maskable ? 0 : Math.round(size * 0.22),
      }}
    >
      <div
        style={{
          width: card,
          height: Math.round(card * 1.32),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#FFFDF4',
          border: `${Math.max(1, Math.round(size * 0.025))}px solid #D4AF37`,
          borderRadius: Math.round(card * 0.12),
          transform: 'rotate(-8deg)',
          boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
        }}
      >
        <svg width={Math.round(card * 0.7)} height={Math.round(card * 0.7)} viewBox="0 0 100 100">
          <path d={SPADE} fill="#121212" />
          <circle cx="50" cy="56" r="9" fill="#D4AF37" />
        </svg>
      </div>
    </div>
  );
}
