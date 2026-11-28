import mongoose from 'mongoose';

/**
 * User & Authentication Schema
 */
const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'User name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    password: {
      type: String,
      // For backend authentication (e.g. bcrypt hashed)
      select: false,
    },
    role: {
      type: String,
      required: true,
      enum: ['Admin', 'Purchase', 'Manager', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer'],
      default: 'Worker',
      index: true,
    },
    avatar: {
      type: String,
      default: '',
    },
    description: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', 'Suspended'],
      default: 'Active',
    },
  },
  {
    timestamps: true,
  }
);

export const User = mongoose.models.User || mongoose.model('User', UserSchema);
export default User;
