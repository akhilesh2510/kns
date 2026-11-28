import mongoose from 'mongoose';

/**
 * Cut Size Output Sub-schema
 */
const CutSizeSchema = new mongoose.Schema({
  thickness: {
    type: Number,
    required: true,
  },
  width: {
    type: Number,
    required: true,
  },
  cutLength: {
    type: Number,
    required: true,
  },
  quantityPcs: {
    type: Number,
    required: true,
    min: 0,
  },
  totalWeightMT: {
    type: Number,
    required: true,
    min: 0,
  },
});

/**
 * Daily Production & Slitting Audit Log Schema
 */
const ProductionLogSchema = new mongoose.Schema(
  {
    date: {
      type: String, // YYYY-MM-DD
      required: true,
      index: true,
    },
    completedAt: {
      type: Date,
      default: Date.now,
    },
    masterCoilId: {
      type: String,
      trim: true,
    },
    masterCoilNo: {
      type: String,
      trim: true,
      index: true,
    },
    masterCoilSpec: {
      type: String,
    },
    grade: {
      type: String,
    },
    materialType: {
      type: String,
    },
    initialWeightMT: {
      type: Number,
      required: true,
      min: 0,
    },
    consumedWeightMT: {
      type: Number,
      required: true,
      min: 0,
    },
    remainingWeightMT: {
      type: Number,
      default: 0,
      min: 0,
    },
    scrapWeightMT: {
      type: Number,
      default: 0,
      min: 0,
    },
    cutSizes: [CutSizeSchema],
    operator: {
      type: String,
      default: 'Production Line 1',
    },
    machine: {
      type: String,
      default: 'CTL Cut-to-Length Machine',
    },
    orderId: {
      type: String,
      default: '',
    },
    notes: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

export const ProductionLog =
  mongoose.models.ProductionLog || mongoose.model('ProductionLog', ProductionLogSchema);
export default ProductionLog;
