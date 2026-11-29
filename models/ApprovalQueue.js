import mongoose from 'mongoose';

/**
 * Approval Queue Schema - Dedicated MongoDB Collection for Pending Approvals
 * Collection Name: approvalQueue
 */
const ApprovalQueueSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    requestType: {
      type: String,
      required: true,
      trim: true,
      index: true,
      enum: ['ORDER', 'PURCHASE_ORDER', 'INVENTORY_INWARD', 'INVENTORY_EDIT', 'INVENTORY_DELETE', 'PRODUCTION_PLAN', 'OTHER'],
      default: 'OTHER',
    },
    module: {
      type: String,
      required: true,
      trim: true,
      index: true,
      default: 'Other',
    },
    referenceId: {
      type: String,
      trim: true,
      index: true,
    },
    referenceModel: {
      type: String,
      trim: true,
      default: '',
    },
    title: {
      type: String,
      trim: true,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    requestData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    requestedBy: {
      id: { type: String, trim: true, default: '' },
      name: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, default: '' },
      role: { type: String, trim: true, default: '' },
    },
    requestedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'PENDING_ADMIN_APPROVAL', 'approved', 'rejected'],
      default: 'PENDING_ADMIN_APPROVAL',
      index: true,
    },
    reviewedBy: {
      id: { type: String, trim: true, default: '' },
      name: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, default: '' },
      role: { type: String, trim: true, default: '' },
    },
    reviewedAt: {
      type: Date,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
    },
    isProcessing: {
      type: Boolean,
      default: false,
      index: true,
    },
    isResubmission: {
      type: Boolean,
      default: false,
    },
    revisionNumber: {
      type: Number,
      default: 0,
    },
    previousRejectionRemarks: {
      type: String,
      trim: true,
      default: '',
    },
    previousOrderData: {
      type: mongoose.Schema.Types.Mixed,
    },
    revisionHistory: {
      type: Array,
      default: [],
    },
  },
  {
    collection: 'approval_orders',
    timestamps: true,
  }
);

ApprovalQueueSchema.index({ status: 1, requestedAt: -1 });
ApprovalQueueSchema.index({ requestType: 1, status: 1 });
ApprovalQueueSchema.index({ referenceId: 1, requestType: 1, status: 1 });

// Prevent re-compilation in development
export const ApprovalQueue =
  mongoose.models.ApprovalQueue ||
  mongoose.model('ApprovalQueue', ApprovalQueueSchema);

export default ApprovalQueue;
