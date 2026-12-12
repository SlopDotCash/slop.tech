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
  readonly idempotencyKey?: string;
}

export interface EmailSendOutcome {
  readonly id: string;
  readonly status: string;
  readonly delivered: ReadonlyArray<string>;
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
  constructor(message: string, retryable: boolean) {
    super(message);
    this.retryable = retryable;
  }
}

/** @throws {MailRefused} */
export async function sendTransactionalEmail(config: EmailDeliveryConfig, mail: TransactionalMail): Promise<EmailSendOutcome> {
  const url = `${config.endpoint.replace(/\/+$/, "")}/client/v4/accounts/${encodeURIComponent(config.accountId)}/email/send`;
  const response = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json", ...(config.namespace === "" ? {} : { "x-vibestack-namespace": config.namespace }), ...(mail.idempotencyKey === undefined ? {} : { "idempotency-key": mail.idempotencyKey }) },
    body: JSON.stringify({ from: config.from, to: typeof mail.to === "string" ? [mail.to] : mail.to, subject: mail.subject, text: mail.text, ...(mail.html === undefined ? {} : { html: mail.html }) }),
  }).catch(() => undefined);
  if (response === undefined) throw new MailRefused("transactional email is unreachable", true);
  const parsed = (await response.json().catch(() => undefined)) as { readonly success?: boolean; readonly result?: EmailSendOutcome; readonly errors?: ReadonlyArray<{ readonly message?: string }> } | undefined;
  if (!response.ok || parsed?.success !== true || parsed.result === undefined) {
    throw new MailRefused(`transactional email delivery failed: ${parsed?.errors?.[0]?.message ?? `HTTP ${response.status}`}`, response.status >= 500 || response.status === 429);
  }
  return parsed.result;
}
