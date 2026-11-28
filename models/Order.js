import mongoose from 'mongoose';

/**
 * Order Line Item Schema
 */
const OrderItemSchema = new mongoose.Schema({
  orderType: {
    type: String,
    enum: ['Coils', 'Sheets', 'Slit Coils'],
    required: true,
    default: 'Sheets',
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
  coilNo: {
    type: String,
    trim: true,
    default: '',
  },
  materialType: {
    type: String,
    trim: true,
  },
  grade: {
    type: String,
    required: true,
  },
  thickness: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
  },
  width: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
  },
  length: {
    type: mongoose.Schema.Types.Mixed,
    default: 0,
  },
  pieces: {
    type: Number,
    default: 0,
  },
  quantityMT: {
    type: Number,
    required: true,
    min: 0,
  },
  unitPrice: {
    type: Number,
    default: 0,
  },
  taxRate: {
    type: Number,
    default: 18, // 18% GST standard
  },
  taxAmount: {
    type: Number,
    default: 0,
  },
  totalAmount: {
    type: Number,
    default: 0,
  },
  notes: {
    type: String,
    default: '',
  },
});

/**
 * Sales Order / Delivery Order Schema
 */
const OrderSchema = new mongoose.Schema(
  {
    // Order Identifier (e.g. SO-2026-001, DO-2026-001)
    orderId: {
      type: String,
      trim: true,
      index: true,
      default: function () {
        const customId = this.get('id');
        if (customId && typeof customId === 'string' && !customId.match(/^[0-9a-fA-F]{24}$/)) {
          return customId;
        }
        return `KNS/SO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
      },
    },

    // Customer Information
    customerNumber: {
      type: String,
      trim: true,
      index: true,
      default: '',
    },
    customerName: {
      type: String,
      trim: true,
      index: true,
      default: 'Valued Customer',
    },
    customerPhone: {
      type: String,
      trim: true,
    },
    customerEmail: {
      type: String,
      trim: true,
    },
    gstNumber: {
      type: String,
      trim: true,
      uppercase: true,
    },
    billingAddress: {
      type: String,
      trim: true,
    },
    shippingAddress: {
      type: String,
      trim: true,
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    country: {
      type: String,
      trim: true,
      default: 'India',
    },
    registrationType: {
      type: String,
      trim: true,
      default: '',
    },
    creditPeriodDays: {
      type: Number,
      default: 30,
    },

    // Order Dates
    date: {
      type: Date,
      default: Date.now,
    },
    expectedDeliveryDate: {
      type: Date,
    },

    // Terms
    deliveryTerms: {
      type: String,
      default: 'Ex-Factory / Ex-Godown',
    },
    paymentTerms: {
      type: String,
      default: 'Against Dispatch / 30 Days Credit',
    },

    // Line Items Array
    items: {
      type: Array,
      default: [],
    },

    // Totals
    subtotal: {
      type: Number,
      default: 0,
    },
    taxAmount: {
      type: Number,
      default: 0,
    },
    totalAmount: {
      type: Number,
      default: 0,
    },

    // Status Tracking
    status: {
      type: String,
      enum: [
        'Pending Approval',
        'Pending',
        'Processing',
        'Ready for Dispatch',
        'Partially Dispatched',
        'Completed',
        'Cancelled',
      ],
      default: 'Pending',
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
    rejectionReason: {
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

    // Payment Tracking
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Partial', 'Paid', 'Overdue'],
      default: 'Pending',
    },

    // Dispatch & Invoicing References
    deliveryOrderNumber: {
      type: String,
      trim: true,
      default: '',
    },
    invoiceNumber: {
      type: String,
      trim: true,
      default: '',
    },
    vehicleNumber: {
      type: String,
      trim: true,
      default: '',
    },
    driverName: {
      type: String,
      trim: true,
      default: '',
    },
    driverPhone: {
      type: String,
      trim: true,
      default: '',
    },
    trackingInfo: {
      type: String,
      trim: true,
      default: '',
    },
    dispatchedAt: {
      type: Date,
    },

    // General Notes & Instructions
    notes: {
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
    strict: false,
  }
);

OrderSchema.pre('validate', function () {
  const customId = this.get('id');
  if (!this.orderId && customId && typeof customId === 'string' && !customId.match(/^[0-9a-fA-F]{24}$/)) {
    this.orderId = customId;
  }
  if (!this.orderId) {
    this.orderId = `KNS/SO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
  }
  if (!this.customerName) {
    this.customerName = 'Valued Customer';
  }
});

export const Order = mongoose.models.Order || mongoose.model('Order', OrderSchema);
export default Order;
