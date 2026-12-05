import mongoose from 'mongoose';

/**
 * Product / Inventory Item Schema
 * Represents Coils, Slit Coils, and Sheets stored in the warehouse.
 */
const ProductSchema = new mongoose.Schema(
  {
    // Custom identification SKU (e.g. COIL-HR-3.0MM, SHT-CR-1.2MM-1250-2500, SLIT-HR-2.5MM-600)
    sku: {
      type: String,
      required: [true, 'SKU is required'],
      unique: true,
      trim: true,
      index: true,
    },

    // Display / Item Name (e.g. "HR Master Coil 3.0mm", "CRCA Sheet 1.20mm")
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
    },

    // Main Category: 'Sheets' | 'Coils' | 'Slit Coils'
    category: {
      type: String,
      default: 'Coils',
      index: true,
    },

    // Physical Form Factor: 'Coil' | 'Sheet' | 'Slit Coil'
    formFactor: {
      type: String,
      default: 'Coil',
    },

    // Material Quality / Steel Type
    materialType: {
      type: String,
      default: 'Hot Rolled (HR)',
      index: true,
    },

    // Steel Grade (e.g. IS 2062 E250BR, IS 513 CR 1, 120 GSM, AZ-150)
    grade: {
      type: String,
      default: 'IS 2062 E250BR',
      trim: true,
      index: true,
    },

    // Coil / Batch / Identification Number (e.g. K-1024, CL-5001)
    coilNo: {
      type: String,
      trim: true,
      index: true,
      default: '',
    },

    // Heat / Cast Number from Mill Test Certificate (MTC)
    heatNumber: {
      type: String,
      trim: true,
      default: '',
    },

    // Dimensions
    thickness: {
      type: mongoose.Schema.Types.Mixed,
      default: 3.0,
    },
    width: {
      type: mongoose.Schema.Types.Mixed,
      default: 1250,
    },
    length: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    // Formatted Spec String (e.g. "3.00mm × 1250mm × 2500mm")
    size: {
      type: String,
      trim: true,
    },

    // Stock Quantities
    // Total stock in Metric Tonnes (MT)
    quantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    // Sheet piece count (applicable for Sheets)
    pcs: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Weight per sheet piece in MT (or kg)
    weightPerPc: {
      type: Number,
      default: 0,
    },

    // Bundles count for packing
    bundleCount: {
      type: Number,
      default: 0,
    },

    // Minimum Threshold for Low Stock Warning (in MT)
    minThreshold: {
      type: Number,
      default: 5,
    },

    // Unit Price (Per MT) in INR (₹)
    unitPrice: {
      type: Number,
      default: 0,
    },

    // Warehouse Bay / Location (e.g. 'D-34/1', '307 Loha Mandi', 'Warehouse')
    location: {
      type: String,
      trim: true,
      default: 'D-34/1',
    },

    // Procurement Traceability
    supplierName: {
      type: String,
      trim: true,
      default: '',
    },
    supplierInvoice: {
      type: String,
      trim: true,
      default: '',
    },
    poId: {
      type: String,
      trim: true,
      default: '',
    },
    poNumber: {
      type: String,
      trim: true,
      default: '',
    },

    // Lifecycle Status
    status: {
      type: String,
      enum: ['In Stock', 'Low Stock', 'Out of Stock', 'Allocated', 'Depleted', 'Processed'],
      default: 'In Stock',
      index: true,
    },

    // Whether this coil has been fully processed into cut sheets/slits
    isProcessed: {
      type: Boolean,
      default: false,
    },

    // Whether this item is archived (e.g. 0 MT depleted stock)
    isArchived: {
      type: Boolean,
      default: false,
    },

    // QR Code / Barcode Data payload
    qrCodeData: {
      type: String,
      default: '',
    },

    // Production traceability & idempotency key (prevents duplicate stock creation on retries)
    jobId: {
      type: String,
      trim: true,
      index: true,
      default: '',
    },
    sourceCoilNo: {
      type: String,
      trim: true,
      default: '',
    },
    sourceCoilId: {
      type: String,
      trim: true,
      default: '',
    },
    productionOutputKey: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },

    remarks: {
      type: String,
      trim: true,
      default: '',
    },

    receivedDate: {
      type: Date,
      default: Date.now,
    },

    lastUpdated: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    strict: false,
  }
);

// Pre-validate hook: ensure required fields are never empty
ProductSchema.pre('validate', function () {
  if (!this.sku) {
    this.sku = this.coilNo ? `COIL-${this.coilNo}` : `PROD-${Date.now()}`;
  }
  if (!this.name) {
    this.name = this.sku;
  }
  if (!this.thickness && this.size) {
    const m = String(this.size).match(/([\d.]+)\s*mm/i);
    if (m) this.thickness = parseFloat(m[1]);
  }
  if (!this.width && this.size) {
    const m = String(this.size).match(/[\d.]+\s*mm\s*[x×]\s*([\d.]+)\s*mm/i);
    if (m) this.width = parseFloat(m[1]);
  }
  if (!this.thickness) this.thickness = 3.0;
  if (!this.width) this.width = 1250;
});

// Pre-save hook: auto-compute formatted size and status
ProductSchema.pre('save', function () {
  if (this.thickness && this.width) {
    if (this.category === 'Sheets' && this.length) {
      this.size = `${this.thickness}mm × ${this.width}mm × ${this.length}mm`;
    } else {
      this.size = `${this.thickness}mm × ${this.width}mm`;
    }
  }

  // Auto-status based on quantity and threshold
  if (this.quantity <= 0) {
    this.status = this.isProcessed ? 'Processed' : 'Out of Stock';
  } else if (this.quantity <= (this.minThreshold || 5)) {
    this.status = 'Low Stock';
  } else {
    this.status = 'In Stock';
  }

  this.lastUpdated = new Date();
});

export const Product = mongoose.models.Product || mongoose.model('Product', ProductSchema);
export default Product;
