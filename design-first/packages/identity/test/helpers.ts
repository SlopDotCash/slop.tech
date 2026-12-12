export async function fetchTwinAppleS2sJwt(oauthEndpoint: string, notice: { readonly type: string; readonly sub: string; readonly aud: string }): Promise<string> {
  const controlUrl = `${oauthEndpoint.replace(/\/oauth\/?$/, "")}/__control/oauth/webhook`;
  const res = await globalThis.fetch(controlUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(notice),
  });
  if (!res.ok) throw new Error(`oauth control webhook failed: ${res.status}`);
  const parsed = (await res.json()) as { readonly payload?: string };
  if (typeof parsed.payload !== "string" || parsed.payload === "") {
    throw new Error("missing signed payload from oauth twin");
  }
  return parsed.payload;
}
