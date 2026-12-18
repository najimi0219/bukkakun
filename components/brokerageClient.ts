export class BrokerageRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function brokerageRequest<T>(action: string, input: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/brokerage", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...input }), cache: "no-store", signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new BrokerageRequestError(body?.error || "BukkenLinkに接続できませんでした", response.status);
  return body as T;
}

export function brokerageBridgeGrant(tenantId: string, scope: "portal" | "metrics", nonce: string) {
  return brokerageRequest<{ grant: string }>("bridge-grant", { tenantId, scope, nonce }).then(result => result.grant);
}
