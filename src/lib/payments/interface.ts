/**
 * Every money-moving call in this app goes through this interface, never
 * directly through the Razorpay SDK. That's what makes `RAZORPAY_KEY_ID` /
 * `RAZORPAY_KEY_SECRET` optional: unset them and `getPaymentProvider()`
 * (see index.ts) silently swaps in the deterministic stub, so the whole
 * demo — including the 20-purchase batch script — runs offline.
 */

export interface CreateOrderInput {
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface CreateOrderResult {
  providerOrderId: string;
}

export interface CaptureInput {
  providerOrderId: string;
  /** Identifies this specific attempt. Same key => same cached result, never a double charge. */
  idempotencyKey: string;
  /**
   * Demo-only knob so the batch script / UI can deterministically exercise
   * the declined-card failure path. Real agent traffic never sets this.
   */
  forceOutcome?: "success" | "decline";
}

export type PaymentResult =
  | { status: "success"; providerPaymentId: string; simulated: boolean }
  | { status: "declined"; reason: string };

export interface VerifySignatureInput {
  providerOrderId: string;
  providerPaymentId: string;
  signature: string;
}

export interface PaymentProvider {
  readonly name: "stub" | "razorpay";
  createOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  capturePayment(input: CaptureInput): Promise<PaymentResult>;
  verifySignature(input: VerifySignatureInput): boolean;
}
