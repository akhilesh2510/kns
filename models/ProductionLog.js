import mongoose from 'mongoose';

/**
 * Cut Size Output Sub-schema
 */
const CutSizeSchema = new mongoose.Schema({
  thickness: {
    type: Number,
  },
  width: {
    type: Number,
  },
  cutLength: {
    type: Number,
  },
  quantityPcs: {
    type: Number,
    min: 0,
  },
  totalWeightMT: {
    type: Number,
    min: 0,
  },
}, { _id: false });

/**
 * Daily Production, Task Planning & Slitting Audit Log Schema
 */
const ProductionLogSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      index: true,
      unique: true,
      sparse: true,
    },
    command: {
      type: String,
      default: '',
    },
    processingType: {
      type: String,
      enum: ['Cutting', 'Slitting', 'CTL', 'Cut-to-Length'],
      default: 'Cutting',
      index: true,
    },
    machine: {
      type: String,
      default: 'Machine 1',
    },
    coilId: {
      type: String,
      default: '',
    },
    coilNo: {
      type: String,
      trim: true,
      index: true,
    },
    coilName: {
      type: String,
      default: 'Master Steel Coil',
    },
    grade: {
      type: String,
      default: 'IS 2062 E250BR',
    },
    materialType: {
      type: String,
      default: 'Hot Rolled (HR)',
    },
    thickness: {
      type: String,
      default: '',
    },
    width: {
      type: String,
      default: '',
    },
    cutSizes: [mongoose.Schema.Types.Mixed],
    slitSizes: [mongoose.Schema.Types.Mixed],
    numPieces: {
      type: Number,
      default: 0,
    },
    numSlits: {
      type: Number,
      default: 0,
    },
    totalSlitWidth: {
      type: String,
      default: '',
    },
    outputWeight: {
      type: Number,
      default: 0,
    },
    usedCoilWeight: {
      type: Number,
      default: 0,
    },
    manualRank: {
      type: Number,
      default: 0,
      index: true,
    },
    status: {
      type: String,
      enum: [
        'Pending Approval',
        'Planned',
        'In Progress',
        'Completed',
        'Stocked',
        'Rejected',
        'Cancelled',
        'COMPLETED',
        'IN_PROGRESS',
        'PLANNED',
        'STOCKED',
      ],
      default: 'Planned',
      index: true,
    },
    approvalStatus: {
      type: String,
      enum: ['Pending Approval', 'Approved', 'Rejected', 'CANCELLED'],
      default: 'Approved',
      index: true,
    },
    priority: {
      type: String,
      default: 'Normal',
    },
    linkedOrder: mongoose.Schema.Types.Mixed,
    linkedOrderId: {
      type: String,
      default: null,
    },
    linkedCustomerName: {
      type: String,
      default: null,
    },
    stockDeducted: {
      type: Boolean,
      default: false,
    },
    stockAdded: {
      type: Boolean,
      default: false,
    },
    producedWeightMT: {
      type: Number,
      default: 0,
    },
    wastageMT: {
      type: Number,
      default: 0,
    },
    pendingScrapMT: {
      type: Number,
      default: 0,
    },
    scrapAddedToInventory: {
      type: Boolean,
      default: false,
    },
    finishedGoods: [mongoose.Schema.Types.Mixed],
    date: {
      type: String,
      default: () => new Date().toISOString().split('T')[0],
      index: true,
    },
    startedAt: {
      type: Date,
    },
    completedAt: {
      type: Date,
    },
    stockedAt: {
      type: Date,
    },
    createdBy: mongoose.Schema.Types.Mixed,
    approvedBy: mongoose.Schema.Types.Mixed,
    approvedAt: {
      type: Date,
    },
    rejectedBy: mongoose.Schema.Types.Mixed,
    rejectedAt: {
      type: Date,
    },
    rejectionRemarks: {
      type: String,
      default: '',
    },
    masterCoilId: {
      type: String,
      trim: true,
    },
    masterCoilNo: {
      type: String,
      trim: true,
    },
    masterCoilSpec: {
      type: String,
    },
    initialWeightMT: {
      type: Number,
      default: 0,
    },
    consumedWeightMT: {
      type: Number,
      default: 0,
    },
    remainingWeightMT: {
      type: Number,
      default: 0,
    },
    scrapWeightMT: {
      type: Number,
      default: 0,
    },
    operator: {
      type: String,
      default: 'Production Line 1',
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
    strict: false,
  }
);

export const ProductionLog =
  mongoose.models.ProductionLog || mongoose.model('ProductionLog', ProductionLogSchema);
export default ProductionLog;
