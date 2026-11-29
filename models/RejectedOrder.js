import mongoose from 'mongoose';

/**
 * Rejected Orders Schema - Dedicated MongoDB Collection for Rejected Orders Awaiting Correction
 * Collection Name: rejectedOrders
 */
const RejectedOrderSchema = new mongoose.Schema(
  {
    rejectedId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    originalRequestId: {
      type: String,
      trim: true,
      index: true,
    },
    referenceId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    originalDocId: {
      type: String,
      trim: true,
      default: '',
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
    orderData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    rejectionRemarks: {
      type: String,
      required: true,
      trim: true,
      default: 'Rejected by Admin',
    },
    rejectedBy: {
      id: { type: String, trim: true, default: '' },
      name: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, default: '' },
      role: { type: String, trim: true, default: '' },
    },
    rejectedAt: {
      type: Date,
      default: Date.now,
      index: true,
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
    },
    revisedBy: {
      id: { type: String, trim: true, default: '' },
      name: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, default: '' },
      role: { type: String, trim: true, default: '' },
    },
    revisedAt: {
      type: Date,
    },
    revisionNumber: {
      type: Number,
      default: 1,
    },
    revisionHistory: {
      type: Array,
      default: [],
    },
    status: {
      type: String,
      enum: ['rejected', 'resubmitted'],
      default: 'rejected',
      index: true,
    },
    isProcessing: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    collection: 'rejected_orders',
    timestamps: true,
  }
);

RejectedOrderSchema.index({ status: 1, rejectedAt: -1 });
RejectedOrderSchema.index({ requestType: 1, status: 1 });

export const RejectedOrder =
  mongoose.models.RejectedOrder ||
  mongoose.model('RejectedOrder', RejectedOrderSchema);

export default RejectedOrder;
