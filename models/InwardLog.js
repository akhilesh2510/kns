import mongoose from 'mongoose';

/**
 * Inward Stock Register / Audit Log Schema
 */
const InwardLogSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      default: Date.now,
      index: true,
    },
    productId: {
      type: String,
      trim: true,
    },
    productName: {
      type: String,
      required: true,
    },
    sku: {
      type: String,
      trim: true,
    },
    type: {
      type: String,
      default: 'COIL_INWARD_STOCK',
    },
    coilNo: {
      type: String,
      trim: true,
      default: 'N/A',
      index: true,
    },
    heatNumber: {
      type: String,
      trim: true,
      default: 'N/A',
    },
    supplierInvoice: {
      type: String,
      trim: true,
      default: 'N/A',
    },
    quantityMT: {
      type: Number,
      required: true,
      min: 0,
    },
    location: {
      type: String,
      default: 'D-34/1',
    },
    receivedBy: {
      type: String,
      default: 'Inventory Manager',
    },
    poId: {
      type: String,
      default: '',
    },
    remarks: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

export const InwardLog =
  mongoose.models.InwardLog || mongoose.model('InwardLog', InwardLogSchema);
export default InwardLog;
