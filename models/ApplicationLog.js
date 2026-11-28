import mongoose from 'mongoose';

const retentionDays = Math.max(
  1,
  parseInt(process.env.LOG_RETENTION_DAYS || '30', 10) || 30
);

const ApplicationLogSchema = new mongoose.Schema(
  {
    logId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
    environment: {
      type: String,
      enum: ['development', 'production'],
      required: true,
      default: 'development',
      index: true,
    },
    component: {
      type: String,
      enum: ['frontend', 'backend'],
      required: true,
      default: 'backend',
      index: true,
    },
    level: {
      type: String,
      enum: ['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'],
      required: true,
      default: 'INFO',
      index: true,
    },
    module: {
      type: String,
      required: true,
      default: 'server',
      index: true,
    },
    operation: {
      type: String,
      required: true,
      default: 'general',
      index: true,
    },
    message: {
      type: String,
      required: true,
    },
    requestId: {
      type: String,
      default: null,
      index: true,
    },
    httpMethod: {
      type: String,
      default: null,
    },
    endpoint: {
      type: String,
      default: null,
    },
    statusCode: {
      type: Number,
      default: null,
      index: true,
    },
    durationMs: {
      type: Number,
      default: null,
    },
    errorName: {
      type: String,
      default: null,
    },
    stackTrace: {
      type: String,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    userRole: {
      type: String,
      default: null,
    },
    userId: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'application_logs',
    versionKey: false,
    timestamps: false,
  }
);

// TTL index for automatic log retention (default 30 days)
ApplicationLogSchema.index(
  { timestamp: 1 },
  { expireAfterSeconds: retentionDays * 24 * 60 * 60 }
);

// Compound indexes for fast dashboard filtering & correlation lookups
ApplicationLogSchema.index({ environment: 1, timestamp: -1 });
ApplicationLogSchema.index({ level: 1, timestamp: -1 });
ApplicationLogSchema.index({ module: 1, timestamp: -1 });
ApplicationLogSchema.index({ component: 1, timestamp: -1 });
ApplicationLogSchema.index({ requestId: 1, timestamp: 1 });

export const ApplicationLog =
  mongoose.models.ApplicationLog ||
  mongoose.model('ApplicationLog', ApplicationLogSchema);

export default ApplicationLog;
