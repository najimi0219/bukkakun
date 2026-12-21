export class BrokerageRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

// 閲覧リンク・社内共有リンクで開いた画面のトークン。設定中はすべての要求に付き、運営者Cookieの代わりになる。
// 運営画面では空にする。
let linkToken = "";
export function setBrokerageLinkToken(token: string) {
  linkToken = token;
}

export async function brokerageRequest<T>(action: string, input: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/brokerage", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...input, ...(linkToken ? { token: linkToken } : {}) }), cache: "no-store", signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new BrokerageRequestError(body?.error || "BukkenLinkに接続できませんでした", response.status);
  return body as T;
}

export function brokerageBridgeGrant(tenantId: string, scope: "portal" | "metrics", nonce: string) {
  return brokerageRequest<{ grant: string }>("bridge-grant", { tenantId, scope, nonce }).then(result => result.grant);
}

export function brokerageReportPath(scope: { tenantId: string; propertyId: string }, reportId: string) {
  return `/brokerage?${new URLSearchParams({ ...scope, reportId }).toString()}`;
}

export function brokerageReportTarget(search: string) {
  const params = new URLSearchParams(search);
  const tenantId = params.get("tenantId") ?? "";
  const propertyId = params.get("propertyId") ?? "";
  const reportId = params.get("reportId") ?? "";
  const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
  return [tenantId, propertyId, reportId].every((id) => uuid.test(id))
    ? { tenantId: tenantId.toLowerCase(), propertyId: propertyId.toLowerCase(), reportId: reportId.toLowerCase() }
    : null;
}
