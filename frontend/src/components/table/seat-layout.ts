import type { RoomView, Seat, TableMode } from '@seep/shared';

export type SeatSpot = 'bottom' | 'right' | 'top' | 'left' | 'top-right' | 'top-left';

/** Where each seat sits around the table, rotated so the viewer is always at the bottom (play is counterclockwise). */
export function seatSpot(mode: TableMode, seat: Seat, viewerSeat: Seat | null): SeatSpot {
  const n = mode === 'FOUR' ? 4 : mode === 'THREE' ? 3 : 2;
  const rel = (seat - (viewerSeat ?? 0) + n) % n;
  if (n === 4) return (['bottom', 'right', 'top', 'left'] as const)[rel] ?? 'bottom';
  if (n === 3) return (['bottom', 'top-right', 'top-left'] as const)[rel] ?? 'bottom';
  return rel === 0 ? 'bottom' : 'top';
}

/** Unit vector from the table centre towards a seat (for sweep / throw animations). */
export function spotVector(spot: SeatSpot): { x: number; y: number } {
  switch (spot) {
    case 'bottom':
      return { x: 0, y: 1 };
    case 'top':
      return { x: 0, y: -1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
    case 'top-left':
      return { x: -0.8, y: -0.6 };
    case 'top-right':
      return { x: 0.8, y: -0.6 };
  }
}

/** Team colours: FOUR uses two team colours; solo modes give each side its own. */
export const SIDE_COLORS = ['#D4AF37', '#38BDF8', '#F472B6'] as const;

export function sideColor(side: number): string {
  return SIDE_COLORS[side % SIDE_COLORS.length] ?? '#D4AF37';
}

export function sideName(room: Pick<RoomView, 'mode' | 'seats'>, side: number): string {
  if (room.mode === 'FOUR') {
    const names = room.seats.filter((s) => s.side === side).map((s) => s.username ?? 'Empty');
    return `Team ${side === 0 ? 'Gold' : 'Sky'} (${names.join(' & ')})`;
  }
  return room.seats[side]?.username ?? `Seat ${side + 1}`;
}
