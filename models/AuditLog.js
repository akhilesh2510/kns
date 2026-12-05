import mongoose from 'mongoose';

/**
 * AuditLog Schema - Authoritative Backend Audit Trail
 * Captures persisted before/after snapshots, authenticated user identity/role,
 * action type, related IDs, and idempotency keys.
 */
const AuditLogSchema = new mongoose.Schema(
  {
    auditId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    entityId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    performedBy: {
      id: { type: String, trim: true, default: '' },
      name: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, default: '' },
      role: { type: String, trim: true, default: '' },
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
    beforeValues: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    afterValues: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    relatedIds: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    strict: false,
  }
);

AuditLogSchema.index({ entityType: 1, entityId: 1, timestamp: -1 });

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
export default AuditLog;
