import type { PaymentProvider } from "./interface";
import { stubPaymentProvider } from "./stub";
import { createRazorpayProvider } from "./razorpay";

let cached: PaymentProvider | null = null;

export function getPaymentProvider(): PaymentProvider {
  if (cached) return cached;

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  cached =
    keyId && keySecret ? createRazorpayProvider(keyId, keySecret) : stubPaymentProvider;

  return cached;
}

export function isLivePaymentsConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export type { PaymentProvider, PaymentResult, CreateOrderInput, CaptureInput } from "./interface";
