// lib/stripe.ts
import Stripe from 'stripe';

let _stripe: Stripe | null = null;

function getStripeClient(): Stripe {
  if (_stripe) return _stripe;
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('Missing STRIPE_SECRET_KEY');
  _stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2026-05-27.dahlia',
  });
  return _stripe;
}

const stripe = new Proxy({} as Stripe, {
  get(_, prop: string | symbol) {
    return (getStripeClient() as any)[prop];
  },
});

export default stripe;

export const PLANS = {
  starter: {
    label: 'Starter',
    price: 149,
    priceId: process.env.STRIPE_PRICE_STARTER!,
    features: ['Up to 50 clients', 'AI-powered messaging', 'WhatsApp & SMS'],
  },
  growth: {
    label: 'Growth',
    price: 299,
    priceId: process.env.STRIPE_PRICE_GROWTH!,
    features: ['Up to 200 clients', 'All Starter features', 'Priority support'],
  },
  pro: {
    label: 'Pro',
    price: 499,
    priceId: process.env.STRIPE_PRICE_PRO!,
    features: ['Unlimited clients', 'All Growth features', 'Dedicated onboarding'],
  },
} as const;

export type PlanKey = keyof typeof PLANS;
