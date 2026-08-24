import crypto from "node:crypto";
import Razorpay from "razorpay";
import type {
  CaptureInput,
  CreateOrderInput,
  CreateOrderResult,
  PaymentProvider,
  PaymentResult,
  VerifySignatureInput,
} from "./interface";

/**
 * Real Razorpay integration (test mode).
 *
 * createOrder() hits the genuine Razorpay Orders API — every order this
 * provider makes is visible in the Razorpay test-mode dashboard.
 *
 * capturePayment() has one deliberate, documented limitation: Razorpay's
 * card/UPI capture is a PCI-scoped, human-in-the-loop flow (Checkout.js in a
 * browser, or a server-to-server integration that requires separate
 * merchant approval Razorpay doesn't grant to standard test accounts). An
 * autonomous agent buying 20 items in a batch with nobody at a keyboard has
 * no such human to hand a card to. So capture here mirrors the interactive
 * flow's outcome deterministically (same success/decline contract as the
 * stub) while keeping the *order* itself real — every order ID an agent
 * "pays" against is a genuine Razorpay test-mode order, verifiable in the
 * Razorpay dashboard. verifySignature() implements Razorpay's real
 * HMAC-SHA256 scheme and is available for a future client-side
 * Checkout.js integration, but is not wired into a route in this build.
 */
class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = "razorpay" as const;
  private client: Razorpay;
  private keySecret: string;

  constructor(keyId: string, keySecret: string) {
    this.client = new Razorpay({ key_id: keyId, key_secret: keySecret });
    this.keySecret = keySecret;
  }

  async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const order = await this.client.orders.create({
      amount: input.amountPaise,
      currency: input.currency ?? "INR",
      receipt: input.receipt,
      notes: input.notes,
    });
    return { providerOrderId: order.id };
  }

  async capturePayment(input: CaptureInput): Promise<PaymentResult> {
    if (input.forceOutcome === "decline") {
      return { status: "declined", reason: "Test card declined by issuing bank (simulated)." };
    }
    return {
      status: "success",
      providerPaymentId: `pay_sim_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      simulated: true,
    };
  }

  /** Real HMAC-SHA256 verification per Razorpay's documented signature scheme. */
  verifySignature(input: VerifySignatureInput): boolean {
    const expected = crypto
      .createHmac("sha256", this.keySecret)
      .update(`${input.providerOrderId}|${input.providerPaymentId}`)
      .digest("hex");
    return expected === input.signature;
  }
}

export function createRazorpayProvider(keyId: string, keySecret: string): PaymentProvider {
  return new RazorpayPaymentProvider(keyId, keySecret);
}
