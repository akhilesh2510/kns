import mongoose from 'mongoose';

/**
 * Sheets Stock Register & Ledger Entry Schema
 * Tracks factory daily movements (INWARD, OUTWARD, PRODUCTION, ADJUSTMENT)
 */
const SheetsLedgerSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },
    // Transaction type: 'INWARD' (Received), 'OUTWARD' (Dispatched), 'PRODUCTION' (Cut from Coil), 'ADJUSTMENT' (Audit)
    type: {
      type: String,
      required: true,
      enum: ['INWARD', 'OUTWARD', 'PRODUCTION', 'ADJUSTMENT', 'DISPATCH'],
      index: true,
    },
    coilNo: {
      type: String,
      trim: true,
      default: '',
    },
    jobId: {
      type: String,
      trim: true,
      index: true,
      default: '',
    },
    transactionRef: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    unitPrice: {
      type: Number,
      default: 0,
    },
    totalValue: {
      type: Number,
      default: 0,
    },
    materialType: {
      type: String,
      required: true,
    },
    grade: {
      type: String,
      required: true,
    },
    thickness: {
      type: Number,
      required: true,
      min: 0,
    },
    width: {
      type: Number,
      required: true,
      min: 0,
    },
    length: {
      type: Number,
      required: true,
      min: 0,
    },
    // Number of pieces
    pieces: {
      type: Number,
      default: 0,
    },
    // Net weight in Metric Tonnes (MT)
    weightMT: {
      type: Number,
      required: true,
    },
    // Related entities
    orderId: {
      type: String,
      trim: true,
      default: '',
    },
    customerName: {
      type: String,
      trim: true,
      default: '',
    },
    invoiceNo: {
      type: String,
      trim: true,
      default: '',
    },
    location: {
      type: String,
      trim: true,
      default: 'D-34/1',
    },
    notes: {
      type: String,
      default: '',
    },
    updatedBy: {
      type: String,
      default: 'System',
    },
  },
  {
    timestamps: true,
  }
);

export const SheetsLedger =
  mongoose.models.SheetsLedger || mongoose.model('SheetsLedger', SheetsLedgerSchema);
export default SheetsLedger;
