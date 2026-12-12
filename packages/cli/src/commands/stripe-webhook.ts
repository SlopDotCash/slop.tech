// spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit"
import { Schema } from "effect";
import { defineCommand, type CommandResult } from "../runner.ts";

const targets = {
  production: { live: true, account: "acct_1SRAVOJjh0QG9ZAX", url: "https://slop.tech/hooks/stripe" },
  staging: { live: false, account: "acct_1UkBEUR7FXudS6o1", url: "https://staging.slop.tech/hooks/stripe" },
} as const;
type Stage = keyof typeof targets;

const stripeWebhookEvents = [
  "checkout.session.completed", "checkout.session.expired",
  "refund.created", "refund.updated", "refund.failed",
  "invoice.paid", "invoice.payment_failed", "invoice.payment_action_required", "invoice.voided",
  "customer.subscription.pending_update_expired", "customer.subscription.deleted",
  "charge.refunded", "charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed",
] as const;

const account = Schema.Struct({
  object: Schema.Literal("account"), id: Schema.NonEmptyString, livemode: Schema.optional(Schema.Boolean),
});
const endpoint = Schema.Struct({
  object: Schema.Literal("webhook_endpoint"),
  id: Schema.String.check(Schema.isPattern(/^we_[A-Za-z0-9]+$/)),
  url: Schema.NonEmptyString,
  livemode: Schema.Boolean,
  application: Schema.NullOr(Schema.NonEmptyString),
  connect: Schema.optional(Schema.Boolean),
  status: Schema.Literals(["enabled", "disabled"]),
  enabled_events: Schema.Array(Schema.NonEmptyString),
});
const page = Schema.Struct({
  object: Schema.Literal("list"), has_more: Schema.Boolean, data: Schema.Array(endpoint),
});

class StripeCheckError extends Error {}

function stripeClient(stage: Stage, key: string) {
  const target = targets[stage];
  const signal = AbortSignal.timeout(30_000);
  async function request(path: string, events?: readonly string[]): Promise<unknown> {
    const headers = new Headers({ authorization: `Bearer ${key}` });
    const body = events && new URLSearchParams(events.map((event) => ["enabled_events[]", event]));
    if (body) headers.set("idempotency-key", crypto.randomUUID());
    const response = await fetch(`https://api.stripe.com/v1/${path}`, {
      method: body ? "POST" : "GET", redirect: "error", headers, body, signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new StripeCheckError(`Stripe returned HTTP ${String(response.status)}. Verify the account and webhook permissions.`);
    }
    return response.json();
  }

  function verify(value: unknown, id: string) {
    if (!Schema.is(endpoint)(value) || value.id !== id || value.url !== target.url ||
        value.livemode !== target.live || value.status !== "enabled" || value.application !== null || value.connect) {
      throw new StripeCheckError("Expected the enabled Slop webhook for this account, stage and URL.");
    }
    if (value.enabled_events.includes("*")) throw new StripeCheckError("Cannot verify individual events on a wildcard webhook.");
    return value;
  }

  async function inspect() {
    const identity = await request("account");
    if (!Schema.is(account)(identity) || identity.id !== target.account ||
        (identity.livemode !== undefined && identity.livemode !== target.live)) {
      throw new StripeCheckError("Stripe account does not match the requested stage.");
    }
    let match: typeof endpoint.Type | undefined;
    let cursor = "";
    const seen = new Set<string>();
    for (let index = 0; index < 10; index++) {
      const result = await request(`webhook_endpoints?limit=100${cursor}`);
      if (!Schema.is(page)(result)) throw new StripeCheckError("Stripe webhook list was unreadable.");
      for (const item of result.data) {
        if (seen.has(item.id) || item.livemode !== target.live) throw new StripeCheckError("Stripe webhook list was inconsistent.");
        seen.add(item.id);
        if (item.url !== target.url) continue;
        if (match) throw new StripeCheckError("Multiple Stripe webhook endpoints match this stage.");
        match = verify(item, item.id);
      }
      if (!result.has_more) {
        if (!match) throw new StripeCheckError("No Stripe webhook endpoint matches the exact Slop URL.");
        return match;
      }
      const last = result.data.at(-1);
      if (!last) break;
      cursor = `&starting_after=${last.id}`;
    }
    throw new StripeCheckError("Could not verify the complete Stripe webhook list within the page limit.");
  }

  async function add(before: typeof endpoint.Type, missing: readonly string[]) {
    const path = `webhook_endpoints/${before.id}`;
    const current = verify(await request(path), before.id);
    const events = new Set(current.enabled_events);
    if (events.size !== before.enabled_events.length || before.enabled_events.some((event) => !events.has(event))) {
      throw new StripeCheckError("Stripe webhook events changed during verification. Recheck before updating.");
    }
    const required = [...events, ...missing];
    const saved = verify(await request(path, required), before.id);
    const confirmed = await inspect();
    if (confirmed.id !== before.id || required.some((event) => !saved.enabled_events.includes(event) || !confirmed.enabled_events.includes(event))) {
      throw new StripeCheckError("Stripe webhook update could not be confirmed. Recheck before retrying.");
    }
  }
  return { inspect, add };
}

async function reconcile(stage: Stage, ensure: boolean): Promise<CommandResult> {
  const target = targets[stage];
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key || !(target.live ? /^(sk|rk)_live_\S+$/ : /^(sk|rk)_test_\S+$/).test(key)) {
    return { ok: false, message: "Set STRIPE_SECRET_KEY to a key matching the requested stage." };
  }
  const domain = stage === "production"
    ? process.env.SLOP_CONTROL_DOMAIN?.trim().toLowerCase() || "slop.tech"
    : process.env.SLOP_STAGING_CONTROL_DOMAIN?.trim().toLowerCase();
  if (ensure && domain !== new URL(target.url).hostname) {
    return { ok: false, message: "The Slop control domain must match the Stripe webhook host before updating events." };
  }
  if (ensure && !/^whsec_\S+$/.test(process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "")) {
    return { ok: false, message: "Set STRIPE_WEBHOOK_SECRET for this stage before updating events." };
  }
  try {
    const client = stripeClient(stage, key);
    const current = await client.inspect();
    const missing = stripeWebhookEvents.filter((event) => !current.enabled_events.includes(event));
    const report = { stage, ...target, endpoint: current.id };
    if (missing.length && !ensure) {
      return { ok: false, message: `Stripe webhook is missing ${missing.join(", ")}. Use --ensure to add them.`, data: { ...report, missing, added: [] } };
    }
    if (missing.length) await client.add(current, missing);
    return {
      ok: true, data: { ...report, missing: [], added: missing },
      lines: [`Verified Stripe webhook for ${stage}. Added ${String(missing.length)} events.`],
    };
  } catch (error) {
    return { ok: false, message: error instanceof StripeCheckError ? error.message : "Could not verify Stripe webhook configuration. Recheck before retrying." };
  }
}

export const stripeWebhookCommand = defineCommand({
  name: "stripe-webhook",
  summary: "Verify the dedicated Slop Stripe webhook and optionally add missing events",
  usage: "pnpm cli stripe-webhook --stage production|staging [--ensure] [--json]",
  flags: {
    stage: { kind: "string", once: true, description: "Required Stripe environment, production or staging" },
    ensure: { kind: "boolean", description: "Add missing events to the existing enabled webhook" },
  },
  run: ({ flags, positionals }) => {
    if (positionals.length || (flags.stage !== "staging" && flags.stage !== "production")) {
      return { ok: false, message: "Supply --stage production or --stage staging with no positional arguments.", exitCode: 2 };
    }
    return reconcile(flags.stage, flags.ensure);
  },
});
