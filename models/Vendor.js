import mongoose from 'mongoose';

/**
 * Vendor / Supplier Directory Schema
 */
const VendorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Vendor name is required'],
      unique: true,
      trim: true,
      index: true,
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [15, 'GSTIN cannot exceed 15 characters'],
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    contactPerson: {
      type: String,
      trim: true,
      default: '',
    },
    paymentTerms: {
      type: String,
      default: 'Against Proforma Invoice',
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      default: 'Active',
    },
  },
  {
    timestamps: true,
  }
);

export const Vendor = mongoose.models.Vendor || mongoose.model('Vendor', VendorSchema);
export default Vendor;
