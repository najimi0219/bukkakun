import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { BrokerageError } from "@/lib/brokerage";
import { brokerageDb, companies, companyData, id, manageShare, propertyAction, sharedData } from "@/lib/brokerageServer";

export const runtime = "nodejs";
export const maxDuration = 30;
const cookieName = "bukkenlink_brokerage_operator";
const sessionSeconds = 8 * 60 * 60;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" } });
}

function digest(text: string) {
  return createHash("sha256").update(text).digest();
}

function sign(expires: string, key: string) {
  return createHmac("sha256", key).update("brokerage-operator:" + expires).digest("base64url");
}

function authKey() {
  const key = process.env.BUKKENLINK_BROKERAGE_ADMIN_KEY;
  if (!key || key.length < 32) throw new BrokerageError("運営用アクセスキーが未設定です", 503);
  return key;
}

function sameOrigin(request: NextRequest) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  try {
    const parsed = new URL(origin || "");
    return parsed.origin === origin && parsed.host === host && parsed.protocol === request.nextUrl.protocol;
  } catch {
    return false;
  }
}

function withinSession(request: NextRequest, key: string) {
  const token = request.cookies.get(cookieName)?.value ?? "";
  const [expires, signature, extra] = token.split(".");
  return extra === undefined && /^\d{13}$/.test(expires) && Number(expires) > Date.now() && !!signature &&
    timingSafeEqual(digest(sign(expires, key)), digest(signature));
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: "BukkenLinkの画面から操作してください" }, 403);
  try {
    let body: Record<string, unknown>;
    if (Number(request.headers.get("content-length")) > 3_750_000) throw new BrokerageError("入力データが大きすぎます", 413);
    try {
      const text = await request.text();
      if (text.length > 3_750_000) throw new BrokerageError("入力データが大きすぎます", 413);
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      body = parsed;
    } catch (error) {
      if (error instanceof BrokerageError) throw error;
      throw new BrokerageError("入力データを確認してください");
    }
    const action = body.action;
    // 閲覧リンク・社内共有リンクからの要求は token を持つ。できる操作はリンクの種類で sharedData が決める。
    if (typeof body.token === "string" || action === "shared" || action === "shared-history" || action === "shared-report" ||
        action === "shared-media-metrics")
      return json(await sharedData(brokerageDb(), body));

    const key = authKey();
    const cookie = { httpOnly: true, sameSite: "strict" as const, secure: request.nextUrl.protocol === "https:", path: "/api/brokerage" };
    if (action === "login") {
      if (typeof body.key !== "string" || !timingSafeEqual(digest(key), digest(body.key))) throw new BrokerageError("運営用アクセスキーが違います", 401);
      const expires = String(Date.now() + sessionSeconds * 1000);
      const response = json({ ok: true });
      response.cookies.set(cookieName, expires + "." + sign(expires, key), { ...cookie, maxAge: sessionSeconds });
      return response;
    }
    if (action === "logout") {
      const response = json({ ok: true });
      response.cookies.set(cookieName, "", { ...cookie, maxAge: 0 });
      return response;
    }
    if (!withinSession(request, key)) throw new BrokerageError("運営用アクセスキーで開いてください", 401);
    if (action === "bridge-grant") {
      const scope = body.scope;
      const nonce = body.nonce;
      const bridgeKey = process.env.BUKKENLINK_BRIDGE_KEY?.trim();
      if (body.tenantId !== "a3485385-a822-4b05-bfa7-887486ecb256" ||
          (scope !== "portal" && scope !== "metrics") ||
          typeof nonce !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(nonce)) {
        throw new BrokerageError("会社と連携対象を確認してください", 400);
      }
      if (!bridgeKey || !/^[a-f0-9]{64}$/i.test(bridgeKey)) throw new BrokerageError("PC連携認証が未設定です", 503);
      const expires = Date.now() + 60_000;
      const proof = createHmac("sha256", bridgeKey)
        .update(`bukkenlink-bridge:v1:grant:${scope}:${nonce}:${expires}`).digest("base64url");
      return json({ grant: `${expires}.${proof}` });
    }
    const db = brokerageDb();
    if (action === "companies") return json({ companies: await companies(db) });
    const tenant = id(body.tenantId);
    if (action === "company") return json({ data: await companyData(db, tenant) });
    if (action === "issue-share" || action === "revoke-share" || action === "issue-staff-share" || action === "revoke-staff-share")
      return json(await manageShare(db, tenant, action, body.days));
    return json(await propertyAction(db, tenant, body));
  } catch (error) {
    if (error instanceof BrokerageError) return json({ error: error.message }, error.status);
    return json({ error: "媒介管理の処理を完了できませんでした" }, 503);
  }
}
