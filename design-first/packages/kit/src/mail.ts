import { Schema } from "effect";
import type { Endpoints } from "./kit.ts";

export interface EmailDeliveryConfig {
  readonly endpoint: string;
  readonly accountId: string;
  readonly token: string;
  readonly from: string;
  readonly namespace: string;
}

export interface TransactionalMail {
  readonly to: string | ReadonlyArray<string>;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
  readonly replyTo?: string;
  readonly idempotencyKey?: string;
}

export interface EmailSendOutcome {
  readonly id: string;
  readonly status: string;
  readonly delivered: ReadonlyArray<string>;
  readonly queued: ReadonlyArray<string>;
}

export const mailSecrets: ReadonlyArray<string> = ["CF_EMAIL_TOKEN", "CF_API_TOKEN", "CF_ACCOUNT_ID", "EMAIL_FROM", "TWIN_NAMESPACE"];

/** @throws {never} */
export function emailConfigFrom(endpoints?: Partial<Endpoints>, secrets?: Readonly<Record<string, string>>): EmailDeliveryConfig | undefined {
  const endpoint = endpoints?.email ?? "";
  const token = secrets?.CF_EMAIL_TOKEN ?? secrets?.CF_API_TOKEN ?? "";
  if (endpoint === "" || token === "") return undefined;
  return { endpoint, token, accountId: secrets?.CF_ACCOUNT_ID ?? "00000000000000000000000000000001", from: secrets?.EMAIL_FROM ?? "slop.tech <auth@slop.tech>", namespace: secrets?.TWIN_NAMESPACE ?? "" };
}

export class MailRefused extends Error {
  readonly retryable: boolean;
  readonly uncertain: boolean;
  constructor(message: string, retryable: boolean, uncertain = false) {
    super(message);
    this.retryable = retryable;
    this.uncertain = uncertain;
  }
}

const emailAccepted = Schema.is(Schema.Struct({
  success: Schema.Literal(true),
  result: Schema.Struct({
    message_id: Schema.NonEmptyString,
    delivered: Schema.Array(Schema.String),
    queued: Schema.Array(Schema.String),
    permanent_bounces: Schema.Array(Schema.String),
    suppressed_recipients: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
}));

/** @throws {MailRefused} */
export async function sendTransactionalEmail(config: EmailDeliveryConfig, mail: TransactionalMail): Promise<EmailSendOutcome> {
  const url = `${config.endpoint.replace(/\/+$/, "")}/client/v4/accounts/${encodeURIComponent(config.accountId)}/email/sending/send`;
  const address = config.from.trim();
  const from = /<([^<>@\s]+@[^<>@\s]+)>$/.exec(address)?.[1] ?? address;
  const to = typeof mail.to === "string" ? [mail.to] : mail.to;
  const response = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json", ...(config.namespace === "" ? {} : { "x-vibestack-namespace": config.namespace }), ...(mail.idempotencyKey === undefined ? {} : { "idempotency-key": mail.idempotencyKey }) },
    body: JSON.stringify({ from, to, ...(mail.replyTo === undefined ? {} : { reply_to: mail.replyTo }), subject: mail.subject, text: mail.text, ...(mail.html === undefined ? {} : { html: mail.html }) }),
  }).catch(() => undefined);
  if (response === undefined) throw new MailRefused("transactional email is unreachable", true, true);
  const parsed: unknown = await response.json().catch(() => undefined);
  if (!response.ok || !emailAccepted(parsed)) {
    throw new MailRefused(`transactional email delivery failed (HTTP ${response.status})`, response.status >= 500 || response.status === 429, response.ok || response.status >= 500);
  }
  const { message_id, delivered, queued, permanent_bounces, suppressed_recipients } = parsed.result;
  const accepted = new Set([...delivered, ...queued].map((recipient) => recipient.toLowerCase()));
  if (!to.some((recipient) => accepted.has(recipient.toLowerCase()))) throw new MailRefused("transactional email was not accepted for delivery", false);
  const partial = permanent_bounces.length > 0 || (suppressed_recipients?.length ?? 0) > 0;
  return { id: message_id, status: partial ? "partial" : queued.length > 0 ? "queued" : "sent", delivered, queued };
}
