import type {
  CaptureInput,
  CreateOrderInput,
  CreateOrderResult,
  PaymentProvider,
  PaymentResult,
  VerifySignatureInput,
} from "./interface";

/**
 * Deterministic in-memory payment provider used whenever Razorpay keys are
 * not configured, and always used for the fully-autonomous batch demo (no
 * human is present to complete a Razorpay Checkout card form there).
 *
 * The idempotency cache below is what "idempotency clash on retry" means in
 * practice: calling capturePayment twice with the same idempotencyKey never
 * charges twice — it just replays the first result.
 */
class StubPaymentProvider implements PaymentProvider {
  readonly name = "stub" as const;

  private idempotencyCache = new Map<string, PaymentResult>();
  private orderCounter = 0;

  async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    this.orderCounter += 1;
    void input;
    return { providerOrderId: `order_stub_${Date.now()}_${this.orderCounter}` };
  }

  async capturePayment(input: CaptureInput): Promise<PaymentResult> {
    const cached = this.idempotencyCache.get(input.idempotencyKey);
    if (cached) return cached;

    const result: PaymentResult =
      input.forceOutcome === "decline"
        ? { status: "declined", reason: "Test card declined by issuing bank (simulated)." }
        : {
            status: "success",
            providerPaymentId: `pay_stub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            simulated: true,
          };

    this.idempotencyCache.set(input.idempotencyKey, result);
    return result;
  }

  verifySignature(_input: VerifySignatureInput): boolean {
    void _input;
    return true;
  }
}

export const stubPaymentProvider = new StubPaymentProvider();
