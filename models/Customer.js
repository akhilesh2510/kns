import mongoose from 'mongoose';

/**
 * Customer Directory Schema
 */
const CustomerSchema = new mongoose.Schema(
  {
    customerCode: {
      type: String,
      trim: true,
      index: true,
    },
    customerNumber: {
      type: String,
      trim: true,
      index: true,
      default: function () {
        return this.customerCode || `CUST-${Math.floor(1000 + Math.random() * 9000)}`;
      },
    },
    customerName: {
      type: String,
      trim: true,
      index: true,
      default: 'Valued Customer',
    },
    gstNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    billingAddress: {
      type: String,
      trim: true,
      default: '',
    },
    shippingAddress: {
      type: String,
      trim: true,
      default: '',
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
      default: 'Regular',
    },
    customerPhone: {
      type: String,
      trim: true,
      default: '',
    },
    customerEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    creditPeriodDays: {
      type: Number,
      default: 30,
      min: 0,
    },
    creditLimit: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', 'Blocked'],
      default: 'Active',
    },
  },
  {
    timestamps: true,
    strict: false,
  }
);

CustomerSchema.pre('validate', function () {
  if (!this.customerNumber && this.customerCode) {
    this.customerNumber = this.customerCode;
  }
  if (!this.customerCode && this.customerNumber) {
    this.customerCode = this.customerNumber;
  }
  if (!this.customerNumber) {
    this.customerNumber = `CUST-${Math.floor(1000 + Math.random() * 9000)}`;
  }
  if (!this.customerName) {
    this.customerName = 'Valued Customer';
  }
});

export const Customer = mongoose.models.Customer || mongoose.model('Customer', CustomerSchema);
export default Customer;
