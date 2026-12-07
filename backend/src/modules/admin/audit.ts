import type { AppContext } from '../../context';
import type { Prisma } from '../../generated/prisma/client';

/** Records an admin action in the audit log. Every admin mutation calls this. */
export async function audit(
  ctx: AppContext,
  adminId: string,
  action: string,
  target: { type: string; id?: string | null },
  details?: unknown,
): Promise<void> {
  await ctx.prisma.adminAuditLog.create({
    data: {
      adminId,
      action,
      targetType: target.type,
      targetId: target.id ?? null,
      ...(details !== undefined
        ? { details: JSON.parse(JSON.stringify(details)) as Prisma.InputJsonValue }
        : {}),
    },
  });
}
