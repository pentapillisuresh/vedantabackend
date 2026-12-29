# Integration settings

## Demo environments

NODE_ENV=development, OTP_MODE=demo, PAYMENT_MODE=demo.

OTP: POST /auth/otp/send returns the demo code; register/login must still submit a valid challenge and code. Hashed, one-use and time-limited. No live OTP delivered in demo mode.

Payment: POST /student/payments/orders, then POST /student/payments/demo-confirm with the payment ID. Same subscription/receipt workflows as real capture, no funds collected. Demo modes are refused in production.

## Live SMS and OTP

Choose a real transactional SMS provider. Set OTP_MODE=live, SMS_ENDPOINT, SMS_API_KEY, SMS_SENDER_ID and SMS_TEMPLATE_IDS. SMS_ENDPOINT is a configurable HTTPS JSON endpoint exposed by your provider or adapter, not a specific vendor.

Request sent by src/services/sms.service.js:

    {
      "to": "+919876543210",
      "message": "Your ExamMate verification code is 123456. It expires in 5 minutes. Do not share it.",
      "event": "otp",
      "senderId": "EXAMMT",
      "templateId": "provider-template-id"
    }

Headers: Content-Type: application/json; Authorization: Bearer SMS_API_KEY (when configured). Expected response:

    {"success": true, "messageId": "vendor-message-reference"}

Adapt authentication/request/response/template variables to your selected real provider in the SMS service or use a thin gateway implementing this contract. Configure message templates and corresponding provider template IDs. "sent" means provider accepted the message, not handset delivery.

OTP sends synchronously in live mode; failed send invalidates challenge. Other SMS messages queue in the database, then worker delivers and retries. Empty endpoint keeps them queued; no fake delivery. Admin can retry failed SMS.

## Live Razorpay

Set PAYMENT_MODE=razorpay, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET. Keep secrets server-side. First test with staging credentials.

1. Student calls POST /student/payments/orders with exam_id.
2. Backend reads fee from MySQL and creates an order; returns order_id, amount (paise), currency, key_id.
3. Frontend opens official Razorpay Standard Checkout with those fields.
4. On success, POST razorpay_order_id, razorpay_payment_id and razorpay_signature to /student/payments/verify.
5. Backend verifies order ownership and HMAC with the stored order ID, fetches payment details, and checks capture status, order, amount and currency. Only captured payment activates subscription.
6. Enable auto-capture or configure capture in Razorpay. An authorized but uncaptured payment will not activate.
7. Configure https://YOUR_API_DOMAIN/api/v1/webhooks/razorpay with a dedicated webhook secret. Subscribe to payment.captured, payment.failed and refund.processed. Full refunds revoke subscription; partial refunds do not. HMAC uses raw body. Captures are idempotent on callback and webhook.
8. Retry failed payment using same order. If captured after closing date, payment is recorded but exam remains closed; staff should handle support/refunds through provider.

Docs for Checkout: https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps
Webhooks: https://razorpay.com/docs/webhooks/

No live credentials supplied. Before launch, verify the complete staging flow, real merchant capture/settlement settings and SMS delivery.
