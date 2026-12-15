import app from "./app.js";
import { env } from "./config/env.js";
import {
  generateSubscriptionReminders,
  processExpiry,
} from "./modules/subscription/subscription.service.js";
import { applyDuePaidInvoiceEntitlements } from "./modules/subscription/subscription-entitlement.service.js";
import { expirePendingInvoiceQuotes } from "./modules/subscription/subscription-invoice.service.js";

app.listen(env.PORT, () => {
  console.log(`Deevotics One API running on port ${env.PORT}`);
  let running = false;
  const runExpiry = async () => {
    if (running) return;
    running = true;
    try {
      await applyDuePaidInvoiceEntitlements();
      await processExpiry();
      await expirePendingInvoiceQuotes();
      await generateSubscriptionReminders();
    }
    catch (error) { console.error("Subscription expiry job failed:", error); }
    finally { running = false; }
  };
  void runExpiry();
  setInterval(() => void runExpiry(), 24 * 60 * 60 * 1000).unref();
});
