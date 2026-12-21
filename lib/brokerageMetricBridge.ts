import { reportPeriod, japanDay, type BrokerageProperty, type Listing } from "./brokerage";
import { brokerageBridgeGrant } from "@/components/brokerageClient";

const tenant = "a3485385-a822-4b05-bfa7-887486ecb256";
const origin = "http://127.0.0.1:3015";
type Target = Pick<Listing, "medium" | "reference">;
export type LocalMetricAttempt = Target & { status: "取得済み" | "取得失敗"; days: unknown[]; screenshot?: unknown };

function eligible(listing: Listing) {
  if (!["listed", "configured"].includes(listing.status)) return false;
  const ref = listing.reference.replace(/-/g, "");
  return listing.medium === "homes" ? /^\d{13}$/.test(ref) || /^\d{5,10}$/.test(ref) && listing.listing_url === `https://toushi.homes.co.jp/bukkendetail/index/${ref}/` :
    listing.medium === "suumo" ? /^\d{8}$/.test(ref) : listing.medium === "athome" ? /^\d{11}$/.test(ref) :
    listing.medium === "reins" ? /^\d{12}$/.test(ref) : listing.medium === "kenbiya" && /^\d{5,10}$/.test(ref);
}

export function collectLocalMetrics(tenantId: string, property: BrokerageProperty, initial: string, reportEnd?: string): Promise<LocalMetricAttempt[]> {
  if (tenantId !== tenant) return Promise.resolve([]);
  const listings = property.listings.filter(eligible).map(({ medium, reference }) => ({ medium, reference }));
  if (!listings.length) return Promise.resolve([]);
  const period = reportEnd ? reportPeriod(null, null, initial, reportEnd)
    : reportPeriod(property.last_report_on, property.reported_through, initial, japanDay(new Date()));
  const fallback = listings.map(listing => ({ ...listing, status: "取得失敗" as const, days: [] }));
  const nonce = crypto.randomUUID();
  const popup = window.open(`${origin}/brokerage-metrics#${nonce}`, "_blank");
  if (!popup) return Promise.resolve(fallback);
  return new Promise(resolve => {
    let ready = false;
    let timer: ReturnType<typeof setTimeout>;
    const collected = new Map<string, LocalMetricAttempt>();
    const clean = () => { window.removeEventListener("message", receive); clearTimeout(timer); clearInterval(closed); };
    const finish = () => { clean(); resolve(fallback.map(row => collected.get(row.medium) ?? row)); };
    const receive = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== popup || event.data?.nonce !== nonce) return;
      if (!ready && event.data.type === "bukkenlink-metrics-ready") {
        ready = true; clearTimeout(timer);
        timer = setTimeout(finish, 11 * 60 * 1000);
        void brokerageBridgeGrant(tenantId, "metrics", nonce).then(grant => {
          popup.postMessage({ type: "bukkenlink-metrics-start", nonce, grant, input: { tenantId, propertyId: property.id, from: reportEnd ? period.start : period.previousStart, reportFrom: period.start, to: period.end, listings } }, origin);
        }).catch(() => {
          popup.postMessage({ type: "bukkenlink-metrics-auth-error", nonce }, origin);
          finish();
        });
      }
      if (ready && ["bukkenlink-metrics-progress", "bukkenlink-metrics-result"].includes(event.data.type) && Array.isArray(event.data.results)) {
        const received = event.data.results as LocalMetricAttempt[];
        for (const listing of listings) {
          const row = received.find(row => row.medium === listing.medium && row.reference === listing.reference);
          if (row) collected.set(listing.medium, row);
        }
        if (event.data.type === "bukkenlink-metrics-result") finish();
      }
    };
    window.addEventListener("message", receive);
    const closed = setInterval(() => { if (popup.closed) finish(); }, 1000);
    timer = setTimeout(finish, 25_000);
  });
}
