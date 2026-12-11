import type { Query, Schema } from 'mongoose';

/**
 * Soft-delete plugin.
 *
 * Adds `deletedAt` and hides soft-deleted documents from every find/count/update query
 * unless the caller opts in with `.setOptions({ withDeleted: true })`. Hard deletes stay
 * available for GDPR-style erasure and are never used by regular API flows.
 */
export function softDeletePlugin(schema: Schema): void {
  schema.add({ deletedAt: { type: Date, default: null, index: true } });

  const queryOps = [
    'find',
    'findOne',
    'findOneAndUpdate',
    'countDocuments',
    'updateOne',
    'updateMany',
    'exists',
  ] as const;

  for (const op of queryOps) {
    schema.pre(op as 'find', function excludeDeleted(this: Query<unknown, unknown>) {
      const opts = this.getOptions() as { withDeleted?: boolean };
      if (opts.withDeleted) return;
      const filter = this.getFilter() as Record<string, unknown>;
      if (!('deletedAt' in filter)) this.where({ deletedAt: null });
    });
  }

  schema.pre('aggregate', function excludeDeletedAgg() {
    const opts = this.options as { withDeleted?: boolean };
    if (opts.withDeleted) return;
    this.pipeline().unshift({ $match: { deletedAt: null } });
  });
}
