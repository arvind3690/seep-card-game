import type { ChipReason, Prisma, User } from '../../generated/prisma/client';

/** Adds (or removes) virtual chips and writes the ledger row. Call inside a transaction. */
export async function grantChips(
  tx: Prisma.TransactionClient,
  userId: string,
  amount: number,
  reason: ChipReason,
  options: { note?: string; actorId?: string; extra?: Prisma.UserUpdateInput } = {},
): Promise<User> {
  const user = await tx.user.update({
    where: { id: userId },
    data: { ...options.extra, chips: { increment: amount } },
  });
  await tx.chipTransaction.create({
    data: {
      userId,
      amount,
      balanceAfter: user.chips,
      reason,
      note: options.note ?? null,
      actorId: options.actorId ?? null,
    },
  });
  return user;
}
