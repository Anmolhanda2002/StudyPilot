import type { Request } from 'express';
import { Types } from 'mongoose';
import type { AuthContext } from '../../core/express.js';
import { logger } from '../../core/logger.js';
import { toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { isPlatformScope, orgScope } from '../../core/tenancy.js';
import { AuditLogModel } from './audit-log.model.js';
import type { ListAuditLogsQuery } from './audit-logs.validators.js';

export interface AuditEntry {
  action: string;
  status?: 'success' | 'failure';
  actor?: { id: Types.ObjectId; role?: string; email?: string } | null;
  organization?: Types.ObjectId | null;
  resourceType?: string;
  resourceId?: string | Types.ObjectId;
  metadata?: Record<string, unknown>;
  req?: Request;
}

/**
 * Records an audit event. A failure to write the audit row is logged but never breaks the
 * user-facing operation. Callers must not put secrets or document content into `metadata`.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    await AuditLogModel.create({
      action: entry.action,
      status: entry.status ?? 'success',
      actor: entry.actor?.id ?? entry.req?.auth?.userId ?? null,
      actorRole: entry.actor?.role ?? entry.req?.auth?.role ?? null,
      actorEmail: entry.actor?.email ?? null,
      organization: entry.organization ?? entry.req?.auth?.organizationId ?? null,
      resourceType: entry.resourceType ?? null,
      resourceId: entry.resourceId ? String(entry.resourceId) : null,
      metadata: entry.metadata ?? {},
      ip: entry.req?.ip,
      userAgent: entry.req?.get('user-agent')?.slice(0, 512),
      requestId: entry.req ? String(entry.req.id) : undefined,
    });
  } catch (err) {
    logger.error({ err, action: entry.action }, 'Failed to write audit log');
  }
}

export async function listAuditLogs(auth: AuthContext, query: ListAuditLogsQuery) {
  const filter: Record<string, unknown> = { ...orgScope(auth) };
  if (isPlatformScope(auth) && query.organization) {
    filter.organization = new Types.ObjectId(query.organization);
  }
  if (query.action) filter.action = query.action;
  if (query.actor) filter.actor = new Types.ObjectId(query.actor);
  if (query.resourceType) filter.resourceType = query.resourceType;
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }

  const [items, total] = await Promise.all([
    AuditLogModel.find(filter, { __v: 0 })
      .sort({ createdAt: -1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    AuditLogModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}
