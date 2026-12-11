import { Schema, model, type InferSchemaType } from 'mongoose';

export const PLANS = ['free', 'pro', 'institution'] as const;

const subscriptionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    plan: { type: String, enum: PLANS, default: 'free' },
    status: {
      type: String,
      enum: ['trialing', 'active', 'past_due', 'cancelled', 'expired'],
      default: 'active',
    },
    currentPeriodStart: { type: Date, required: true },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false },
    provider: { type: String, enum: ['manual', 'razorpay', 'stripe'], default: 'manual' },
    providerSubscriptionId: { type: String, default: null },
    // Effective limits for this subscription; enforced by the usage-limit middleware.
    limits: {
      aiRequestsPerDay: { type: Number, min: 0, default: 50 },
      documentUploadsPerMonth: { type: Number, min: 0, default: 10 },
      storageMb: { type: Number, min: 0, default: 200 },
      maxDocumentSizeMb: { type: Number, min: 1, default: 20 },
    },
  },
  { timestamps: true },
);
subscriptionSchema.index({ user: 1, status: 1 });
subscriptionSchema.index(
  { provider: 1, providerSubscriptionId: 1 },
  { unique: true, partialFilterExpression: { providerSubscriptionId: { $type: 'string' } } },
);
subscriptionSchema.index({ status: 1, currentPeriodEnd: 1 });

const paymentSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    subscription: { type: Schema.Types.ObjectId, ref: 'Subscription', default: null },
    // Stored in minor units (paise/cents) to avoid floating-point errors.
    amountMinor: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
    status: {
      type: String,
      enum: ['created', 'pending', 'succeeded', 'failed', 'refunded'],
      default: 'created',
    },
    provider: { type: String, enum: ['manual', 'razorpay', 'stripe'], required: true },
    providerOrderId: { type: String, default: null },
    providerPaymentId: { type: String, default: null },
    method: { type: String, maxlength: 40, default: null },
    failureReason: { type: String, maxlength: 500, default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true },
);
paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index(
  { provider: 1, providerPaymentId: 1 },
  { unique: true, partialFilterExpression: { providerPaymentId: { $type: 'string' } } },
);
paymentSchema.index({ status: 1, createdAt: -1 });

export type Subscription = InferSchemaType<typeof subscriptionSchema>;
export type Payment = InferSchemaType<typeof paymentSchema>;
export const SubscriptionModel = model('Subscription', subscriptionSchema);
export const PaymentModel = model('Payment', paymentSchema);
