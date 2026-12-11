import type { PLANS } from './subscription.models.js';

export type PlanKey = (typeof PLANS)[number];

export interface PlanLimits {
  aiRequestsPerDay: number;
  documentUploadsPerMonth: number;
  storageMb: number;
  maxDocumentSizeMb: number;
}

export interface PlanDefinition {
  key: PlanKey;
  name: string;
  description: string;
  /** Price per billing period in minor units (paise). 0 = free. */
  priceMinor: number;
  currency: string;
  periodDays: number;
  limits: PlanLimits;
  features: string[];
  /** Whether students can buy it themselves (institution plans are assigned by staff). */
  selfServe: boolean;
}

/** Plans live in code (pricing is a product decision shipped with a deploy), limits are copied
 *  onto each subscription so a plan change never silently alters existing paid periods. */
export const PLAN_DEFINITIONS: Record<PlanKey, PlanDefinition> = {
  free: {
    key: 'free',
    name: 'Free',
    description: 'Get started with AI-assisted study',
    priceMinor: 0,
    currency: 'INR',
    periodDays: 0,
    limits: { aiRequestsPerDay: 30, documentUploadsPerMonth: 10, storageMb: 200, maxDocumentSizeMb: 10 },
    features: ['AI tutor (30 requests/day)', '10 document uploads/month', 'Quizzes, flashcards and mock exams'],
    selfServe: true,
  },
  pro: {
    key: 'pro',
    name: 'Pro',
    description: 'For serious exam preparation',
    priceMinor: 29_900,
    currency: 'INR',
    periodDays: 30,
    limits: { aiRequestsPerDay: 500, documentUploadsPerMonth: 200, storageMb: 5_000, maxDocumentSizeMb: 50 },
    features: ['AI tutor (500 requests/day)', '200 uploads/month, 5 GB storage', 'AI study plans and analytics'],
    selfServe: true,
  },
  institution: {
    key: 'institution',
    name: 'Institution',
    description: 'Assigned by your coaching institute or school',
    priceMinor: 0,
    currency: 'INR',
    periodDays: 365,
    limits: { aiRequestsPerDay: 1_000, documentUploadsPerMonth: 1_000, storageMb: 20_000, maxDocumentSizeMb: 100 },
    features: ['Everything in Pro', 'Higher limits', 'Managed by your institution'],
    selfServe: false,
  },
};
