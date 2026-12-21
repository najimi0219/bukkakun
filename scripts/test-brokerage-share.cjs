// 会社用URLと社内共有リンクの表示範囲・失効を、メモリ上の代用DBで確認する。
// 実行: node --test scripts/test-brokerage-share.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};
const server = require(path.resolve(__dirname, "../lib/brokerageServer.ts"));

const tenant = "a3485385-a822-4b05-bfa7-887486ecb256";
const other = "b0000000-0000-4000-8000-000000000001";
const open = "10000000-0000-4000-8000-000000000001";
const preparing = "10000000-0000-4000-8000-000000000002";
const foreign = "10000000-0000-4000-8000-000000000003";
const inquiry = "20000000-0000-4000-8000-000000000001";

function seed(withStaffTable = true) {
  const property = (id, tenant_id, availability_status) => ({
    id, tenant_id, title: "物件" + id.slice(-1), address: "東京都", price: 50000000, reins_id: null,
    availability_status, created_at: "2026-12-01T00:00:00Z", viewing_methods: [],
  });
  const tables = {
    tenants: [{ id: tenant, name: "Team Real Estate" }, { id: other, name: "他社" }],
    properties: [property(open, tenant, "available"), property(preparing, tenant, "preparing"), property(foreign, other, "available")],
    brokerage_settings: [{
      tenant_id: tenant, property_id: open, last_report_on: null, next_report_on: null, reported_through: null,
      closed_stage: null, mandate_kind: "専任媒介", mandate_start: "2026-12-01", mandate_end: "2027-02-28",
      prices: [{ at: "2026-12-10T00:00:00Z", before: 52000000, after: 50000000 }],
      tasks: [{ text: "写真を撮る", done: false, due: "2026-12-25" }],
      competition: { checked: "2026-12-18", items: [{ id: "a", name: "競合A", price: 48000000, status: "active", note: "" }] },
      revision: 3,
    }],
    brokerage_listings: [{
      tenant_id: tenant, property_id: open, medium: "suumo", status: "listed", reference: "20313021",
      listing_url: "https://suumo.jp/b/1/", metrics_url: "", checked_on: "2026-12-18", submitted_on: null, edited_on: null,
      admin_url: "https://manager.suumo.jp/x", edit_url: "", note: "社内メモ",
    }],
    brokerage_shares: [],
    brokerage_partner_advertising: [],
    brokerage_files: [{ tenant_id: tenant, property_id: open, id: "f1", name: "図面.pdf", category: "flyer", link: null, extension: "pdf" }],
    brokerage_faq: [{
      tenant_id: tenant, property_id: open, revision: 1,
      items: [
        { id: "sale_reason", question: "売却理由", answer: "住み替え" },
        { id: "seller", question: "売主の属性", answer: "個人・4人家族" },
      ],
    }],
    brokerage_viewing: [{
      tenant_id: tenant, property_id: open, revision: 1,
      details: { status: "available", methods: ["on_site"], booking: "電話", times: "", access: "", notes: "" },
    }],
    brokerage_agent_notes: [
      { tenant_id: tenant, property_id: open, id: inquiry, inquiry_id: inquiry, manual: null, comment: "折り返し済み", revision: 1 },
      {
        tenant_id: tenant, property_id: open, id: "30000000-0000-4000-8000-000000000001", inquiry_id: null, comment: "", revision: 1,
        manual: { companyName: "B不動産", contactName: "佐藤", email: "b@example.com", phone: "03-0000-0002", receivedOn: "2026-12-17", channel: "phone", kind: "other" },
      },
    ],
    inquiries: [{
      tenant_id: tenant, property_id: open, id: inquiry, company_name: "A不動産", contact_name: "鈴木", email: "a@example.com",
      phone: "03-0000-0001", message: "お客様の山田様が内見希望です", status: "new", created_at: "2026-12-16T01:00:00Z",
      kind: "viewing", viewing_preferred_at: "12/20 午後", viewing_method: null,
    }],
    brokerage_reports: [],
  };
  if (withStaffTable) tables.brokerage_staff_shares = [];
  return tables;
}

function fakeDb(tables) {
  function from(name) {
    const filters = [];
    let mode = "select", columns = "*", payload, conflict, one = false;
    const query = {
      select(value) { if (mode === "select") columns = value; return query; },
      eq(key, value) { filters.push((row) => row[key] === value); return query; },
      is(key, value) { filters.push((row) => row[key] === value); return query; },
      match(values) { for (const [key, value] of Object.entries(values)) query.eq(key, value); return query; },
      gt(key, value) { filters.push((row) => row[key] > value); return query; },
      not(key) { filters.push((row) => row[key] !== null && row[key] !== undefined); return query; },
      order() { return query; },
      range() { return query; },
      limit() { return query; },
      overrideTypes() { return query; },
      maybeSingle() { one = true; return query; },
      single() { one = true; return query; },
      upsert(row, options) { mode = "upsert"; payload = row; conflict = options.onConflict; return query; },
      insert(row) { mode = "insert"; payload = row; return query; },
      update(row) { mode = "update"; payload = row; return query; },
      delete() { mode = "delete"; return query; },
      then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
    };
    function run() {
      const rows = tables[name];
      if (!rows) return { data: null, error: { code: "PGRST205", message: "missing table" } };
      if (mode === "upsert") {
        const keys = conflict.split(",");
        const index = rows.findIndex((row) => keys.every((key) => row[key] === payload[key]));
        if (index >= 0) rows[index] = payload; else rows.push(payload);
        return { data: null, error: null };
      }
      if (mode === "insert") {
        if (rows.some((row) => row.tenant_id === payload.tenant_id && row.property_id === payload.property_id))
          return { data: null, error: { code: "23505" } };
        rows.push(payload);
        return { data: null, error: null };
      }
      const matched = rows.filter((row) => filters.every((filter) => filter(row)));
      if (mode === "delete") {
        tables[name] = rows.filter((row) => !matched.includes(row));
        return { data: null, error: null };
      }
      if (mode === "update") {
        matched.forEach((row) => Object.assign(row, payload));
        return { data: one ? matched[0] ?? null : matched, error: null };
      }
      const picked = columns === "*" ? matched
        : matched.map((row) => Object.fromEntries(columns.split(",").map((key) => [key, row[key]])));
      return { data: one ? picked[0] ?? null : picked, error: null };
    }
    return query;
  }
  return { from, rpc: async () => ({ data: [], error: null }) };
}

const token = (issued) => issued.path.split("#")[1];
const notFound = (error) => error.status === 404;

const listing = (note) => ({
  medium: "suumo", status: "listed", reference: "20313021", listing_url: "https://suumo.jp/b/1/", admin_url: "", edit_url: "",
  metrics_url: "", note, checked_on: new Date().toISOString().slice(0, 10), submitted_on: null, edited_on: null,
});

test("社内共有リンクはその会社に限り運営画面と同じ閲覧・編集ができる", async () => {
  const tables = seed();
  const db = fakeDb(tables);
  const issued = await server.manageShare(db, tenant, "issue-staff-share");
  assert.match(issued.path, /^\/staff-properties#[A-Za-z0-9_-]{43}$/);
  assert.equal(tables.brokerage_staff_shares.length, 1);
  assert.doesNotMatch(JSON.stringify(tables.brokerage_staff_shares), new RegExp(token(issued)));
  const link = token(issued);

  for (const action of ["shared", "company"]) {
    const { data } = await server.sharedData(db, { action, token: link, tenantId: other });
    assert.equal(data.staff, true);
    assert.equal(data.company.id, tenant);
    assert.deepEqual(data.properties.map((row) => row.id).sort(), [open, preparing]);
    assert.equal("shareExpires" in data || "staffShareIssued" in data, false);
    const row = data.properties.find((item) => item.id === open);
    assert.equal(row.files.length, 1);
    assert.equal(row.tasks.length, 1);
    assert.equal(row.competition.items[0].name, "競合A");
    assert.equal(row.listings[0].note, "社内メモ");
  }

  const operations = await server.sharedData(db, { action: "property-operations", token: link, propertyId: open });
  assert.equal(operations.inquiries.length, 2);
  assert.match(JSON.stringify(operations), /a@example\.com/);
  const { faq } = await server.sharedData(db, { action: "faq", token: link, propertyId: open });
  assert.deepEqual(faq.items.map((item) => item.id), ["sale_reason", "seller"]);

  await server.sharedData(db, { action: "save-listing", token: link, propertyId: open, listing: listing("社内リンクから更新") });
  assert.equal(tables.brokerage_listings.length, 1);
  assert.equal(tables.brokerage_listings[0].note, "社内リンクから更新");
  assert.equal(tables.brokerage_listings[0].tenant_id, tenant);
});

test("社内共有リンクでは他社の物件とリンクの発行・失効を操作できない", async () => {
  const tables = seed();
  const db = fakeDb(tables);
  const link = token(await server.manageShare(db, tenant, "issue-staff-share"));
  const before = JSON.stringify(tables);

  // 要求に他社の tenantId を入れても、会社はリンクから決まる。
  await assert.rejects(server.sharedData(db, { action: "faq", token: link, tenantId: other, propertyId: foreign }), notFound);
  await assert.rejects(
    server.sharedData(db, { action: "save-listing", token: link, tenantId: other, propertyId: foreign, listing: listing("x") }), notFound);
  for (const action of ["issue-staff-share", "revoke-staff-share", "issue-share", "revoke-share", "companies", "bridge-grant", "login"]) {
    await assert.rejects(server.sharedData(db, { action, token: link, tenantId: tenant, days: 30 }), action);
    await assert.rejects(server.sharedData(db, { action, token: link, tenantId: tenant, propertyId: open, days: 30 }), action);
  }
  assert.equal(JSON.stringify(tables), before);

  const outsider = token(await server.manageShare(db, other, "issue-staff-share"));
  const { data } = await server.sharedData(db, { action: "shared", token: outsider });
  assert.deepEqual(data.properties.map((row) => row.id), [foreign]);
  await assert.rejects(server.sharedData(db, { action: "faq", token: outsider, propertyId: open }), notFound);
  await assert.rejects(
    server.sharedData(db, { action: "save-listing", token: outsider, propertyId: open, listing: listing("x") }), notFound);
  assert.equal(tables.brokerage_listings[0].note, "社内メモ");
});

test("会社用URLは閲覧のみで表示範囲も変わらない", async () => {
  const tables = seed();
  const db = fakeDb(tables);
  const company = token(await server.manageShare(db, tenant, "issue-share", 30));
  const { data } = await server.sharedData(db, { action: "shared", token: company });
  assert.equal(data.staff, undefined);
  assert.deepEqual(data.properties.map((row) => row.id), [open]);
  const row = data.properties[0];
  for (const key of ["files", "tasks", "competition", "prices", "revision"]) assert.equal(row[key], undefined, key);
  assert.equal(row.listings[0].admin_url, undefined);
  assert.equal(row.listings[0].note, undefined);
  assert.deepEqual((await server.sharedData(db, { action: "shared-history", token: company, propertyId: open })).history, []);

  const before = JSON.stringify(tables);
  for (const action of ["company", "faq", "property-operations", "history", "report", "material-open", "workspace", "save-faq"]) {
    await assert.rejects(server.sharedData(db, { action, token: company, propertyId: open }), action);
  }
  await assert.rejects(server.sharedData(db, { action: "save-listing", token: company, propertyId: open, listing: listing("x") }));
  assert.equal(JSON.stringify(tables), before);
});

test("失効・再発行で古い社内共有リンクは開けなくなり、会社用URLには影響しない", async () => {
  const db = fakeDb(seed());
  const company = token(await server.manageShare(db, tenant, "issue-share", 7));
  const first = token(await server.manageShare(db, tenant, "issue-staff-share"));
  const second = token(await server.manageShare(db, tenant, "issue-staff-share"));
  assert.notEqual(first, second);
  await assert.rejects(server.sharedData(db, { action: "shared", token: first }), notFound);
  assert.equal((await server.sharedData(db, { action: "shared", token: second })).data.staff, true);

  const operator = await server.companyData(db, tenant);
  assert.equal(typeof operator.staffShareIssued, "string");
  assert.equal(operator.properties.find((item) => item.id === open).files.length, 1);

  await server.manageShare(db, tenant, "revoke-staff-share");
  await assert.rejects(server.sharedData(db, { action: "shared", token: second }), notFound);
  assert.equal((await server.companyData(db, tenant)).staffShareIssued, null);
  assert.equal((await server.sharedData(db, { action: "shared", token: company })).data.properties.length, 1);
  await assert.rejects(server.sharedData(db, { action: "shared", token: "x".repeat(43) }), notFound);
  await assert.rejects(server.sharedData(db, { action: "shared", token: "short" }), notFound);
});

test("マイグレーション適用前でも配布済みの会社用URLは開ける", async () => {
  const db = fakeDb(seed(false));
  const company = token(await server.manageShare(db, tenant, "issue-share", 90));
  assert.equal((await server.sharedData(db, { action: "shared", token: company })).data.properties.length, 1);
  await assert.rejects(server.manageShare(db, tenant, "issue-staff-share"), (error) => error.status === 503);
});

test("他社広告は物件単位で保存でき、旧版・他社の編集と閲覧リンクからの更新を拒否する", async () => {
  const db = fakeDb(seed());
  const staff = token(await server.manageShare(db, tenant, "issue-staff-share"));
  const company = token(await server.manageShare(db, tenant, "issue-share", 30));
  const partner = { id: inquiry, company: "掲載不動産", medium: "website", url: "https://example.com/listing" };
  const request = { action: "save-partner-advertising", propertyId: open, revision: 0,
    advertising: { permission: "allowed", listings: [partner] } };
  await assert.rejects(server.sharedData(db, {
    ...request, token: staff, advertising: { ...request.advertising, listings: [{ ...partner, url: "javascript:alert(1)" }] },
  }), (error) => error.status === 400);
  const saved = await server.sharedData(db, { ...request, token: staff });
  assert.deepEqual(saved.advertising, { ...request.advertising, revision: 1 });
  await assert.rejects(server.sharedData(db, { ...request, token: staff }), (error) => error.status === 409);
  await assert.rejects(server.sharedData(db, { ...request, token: staff, tenantId: other, propertyId: foreign }), notFound);
  await assert.rejects(server.sharedData(db, { ...request, token: company }));
  const changed = await server.sharedData(db, {
    ...request, token: staff, revision: 1, advertising: { permission: "denied", listings: [partner] },
  });
  assert.equal(changed.advertising.revision, 2);
  const { data } = await server.sharedData(db, { action: "shared", token: company });
  assert.deepEqual(data.properties[0].partnerAdvertising, changed.advertising);
});

test("他社経由の問い合わせは掲載元別に集計し、空欄と確認済みゼロを区別する", () => {
  const { manualAgentInput, partnerInquiryActivity } = require("../lib/brokerageOperations.ts");
  const { activityInput } = require("../lib/brokerageInputs.ts");
  const { blankActivity } = require("../lib/brokerage.ts");
  const entry = { companyName: "問い合わせ会社", contactName: "担当者", email: "", phone: "",
    receivedOn: "2026-12-20", channel: "phone", kind: "other",
    partnerListing: { company: "掲載不動産", medium: "website" } };
  const stored = manualAgentInput(entry, "2026-12-20");
  assert.deepEqual(partnerInquiryActivity([stored, stored, { ...stored, partnerListing: undefined }]), {
    partnerInquiryCount: 2, partnerInquiryNotes: "掲載不動産・他社HP 2件",
  });
  assert.deepEqual(partnerInquiryActivity([]), { partnerInquiryCount: null, partnerInquiryNotes: "" });
  assert.equal(activityInput({ ...blankActivity, partnerInquiryCount: 0 }).partnerInquiryCount, 0);
});

test("業務処理状況報告書は電話の未記録とゼロを維持し、帳票の日付と番号を検証する", () => {
  const { reportFormInput } = require("../lib/brokerageInputs.ts");
  const { blankReportForm } = require("../lib/brokerageReportForm.ts");
  const today = "2026-12-21";
  const saved = reportFormInput({ ...blankReportForm, agentCalls: 0, recipient: " 受取人様 " }, today);
  assert.equal(saved.customerCalls, null);
  assert.equal(saved.agentCalls, 0);
  assert.equal(saved.recipient, "受取人様");
  assert.equal(saved.prMedia, null);
  assert.equal(reportFormInput({ ...blankReportForm, prMedia: "  自社HP  " }, today).prMedia, "自社HP");
  assert.equal(reportFormInput({ ...blankReportForm, prMedia: "" }, today).prMedia, "");
  assert.throws(() => reportFormInput({ ...blankReportForm, number: 0 }, today));
  assert.throws(() => reportFormInput({ ...blankReportForm, registryDate: "2026-12-22" }, today));
});

test("媒体の手入力はゼロも保存し、消すと取得済みの合計を復元する", async () => {
  const { blankActivity, japanDay } = require("../lib/brokerage.ts");
  const day = japanDay();
  const automatic = { metric: "views", total: 7, measured: 1, previous: 5 };
  const source = { medium: "suumo", reference: "20313021", days: [{ day, counts: { views: 7 } }],
    summaries: [automatic], sources: [], channelStatus: "listed", checkedOn: day, refresh: "取得済み", analysis: [] };
  const tables = seed();
  tables.brokerage_reports.push({
    id: inquiry, tenant_id: tenant, property_id: open, period_start: day, period_end: day, delivered_on: null,
    revision: 0, snapshot: { series: [source], activity: blankActivity },
  });
  const db = fakeDb(tables);
  const draft = await server.propertyAction(db, tenant, { action: "create-report", propertyId: open, start: day, manual: true });
  assert.equal(draft.reused, true);
  assert.equal(draft.report.id, inquiry);
  assert.equal(tables.brokerage_reports.length, 1);
  const request = { action: "save-report", propertyId: open, reportId: inquiry, revision: 0, activity: blankActivity };
  const saved = await server.propertyAction(db, tenant, { ...request, manualCounts: { suumo: { views: 0 }, homes: { inquiries: 6 } } });
  const [suumo, homes] = saved.report.snapshot.series;
  assert.deepEqual(suumo.summaries[0], { metric: "views", total: 0, measured: 0, previous: null, manual: true });
  assert.deepEqual(suumo.days, source.days);
  assert.equal(homes.summaries[0].total, 6);
  await assert.rejects(server.propertyAction(db, tenant, { ...request, revision: 1, manualCounts: { homes: { views: -1 } } }), /整数/);
  const reset = await server.propertyAction(db, tenant, { ...request, revision: 1, manualCounts: {} });
  assert.deepEqual(reset.report.snapshot.series.map((row) => row.summaries), [[automatic]]);
});
