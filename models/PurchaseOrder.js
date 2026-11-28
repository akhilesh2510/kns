import mongoose from 'mongoose';

/**
 * Purchase Order Item Schema
 */
const PurchaseOrderItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      default: 'Steel Item',
    },
    sku: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      default: 'Coils',
    },
    materialType: {
      type: String,
      default: 'Hot Rolled (HR)',
    },
    grade: {
      type: String,
      default: 'IS 2062 E250BR',
    },
    thickness: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    width: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    length: {
      type: mongoose.Schema.Types.Mixed,
      default: 'Continuous (C)',
    },
    quantityMT: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    ratePerMT: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    amount: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    receivedMT: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    pendingMT: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    unitPrice: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    totalAmount: {
      type: mongoose.Schema.Types.Mixed,
      default: 0,
    },
    status: {
      type: String,
      default: 'Pending',
    },
  },
  { _id: false, strict: false }
);

/**
 * Purchase Order Schema
 */
const PurchaseOrderSchema = new mongoose.Schema(
  {
    // PO Number (e.g. PO-2026-001)
    poNumber: {
      type: String,
      trim: true,
      index: true,
      default: function () {
        const customId = this.get('id');
        if (customId && typeof customId === 'string' && !customId.match(/^[0-9a-fA-F]{24}$/)) {
          return customId;
        }
        return `KNS/PO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
      },
    },

    // Vendor Information
    vendorName: {
      type: String,
      trim: true,
      index: true,
      default: 'Steel Authority of India Limited',
    },
    vendorGstin: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [15, 'GSTIN cannot exceed 15 characters'],
      default: '',
    },
    vendorEmail: {
      type: String,
      trim: true,
      default: '',
    },
    vendorPhone: {
      type: String,
      trim: true,
      default: '',
    },
    vendorAddress: {
      type: String,
      trim: true,
      default: '',
    },

    // Delivery & Terms
    deliveryLocation: {
      type: String,
      default: 'D-34/1 Factory Godown',
    },
    issueDate: {
      type: mongoose.Schema.Types.Mixed,
      default: Date.now,
    },
    date: {
      type: mongoose.Schema.Types.Mixed,
      default: Date.now,
    },
    expiryDate: {
      type: mongoose.Schema.Types.Mixed,
    },
    expectedDeliveryDate: {
      type: mongoose.Schema.Types.Mixed,
    },
    paymentTerms: {
      type: String,
      default: '30 Days Credit',
    },

    // Status
    status: {
      type: String,
      default: 'Issued',
      index: true,
    },
    approvalStatus: {
      type: String,
      enum: ['Pending Approval', 'Approved', 'Rejected'],
      default: 'Approved',
      index: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.Mixed,
    },
    approvedAt: {
      type: Date,
    },
    rejectedBy: {
      type: mongoose.Schema.Types.Mixed,
    },
    rejectedAt: {
      type: Date,
    },
    cancelReason: {
      type: String,
      default: '',
    },
    revisionNumber: {
      type: Number,
      default: 0,
    },
    revisionHistory: {
      type: Array,
      default: [],
    },

    // Items
    items: {
      type: Array,
      default: [],
    },

    // Totals
    subtotal: {
      type: Number,
      default: 0,
    },
    gstRatePercent: {
      type: Number,
      default: 18,
    },
    gstAmount: {
      type: Number,
      default: 0,
    },
    totalAmount: {
      type: Number,
      default: 0,
    },

    remarks: {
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

PurchaseOrderSchema.pre('validate', function () {
  const customId = this.get('id');
  if (!this.poNumber && customId && typeof customId === 'string' && !customId.match(/^[0-9a-fA-F]{24}$/)) {
    this.poNumber = customId;
  }
  if (!this.poNumber) {
    this.poNumber = `KNS/PO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
  }
  if (!this.vendorName) {
    this.vendorName = 'Steel Authority of India Limited';
  }
});

export const PurchaseOrder =
  mongoose.models.PurchaseOrder || mongoose.model('PurchaseOrder', PurchaseOrderSchema);
export default PurchaseOrder;
