const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const filename = path.resolve(__dirname, "../lib/brokerage.ts");
const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const model = new Module(filename, module);
model._compile(compiled, filename);
const { importDailyCsv, japanDay, mediumUrl, reportPeriod, summarize } = model.exports;

test("問い合わせ集計は物件列を見出しで追跡し、年またぎ・空欄・明示ゼロを区別する", () => {
  const sheetPath = path.resolve(__dirname, "../lib/brokerageInquirySheet.ts");
  const sheet = new Module(sheetPath, module);
  sheet.require = (specifier) => specifier === "./brokerage" ? model.exports : module.require(specifier);
  sheet._compile(ts.transpileModule(fs.readFileSync(sheetPath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, sheetPath);
  const { readInquirySheet, sheetPhoneForPeriod, inquirySheetLink } = sheet.exports;
  const header = '物件名,ザ・パークハウスグラン神山町,グランスイート広尾,"ワールドシティタワーズ\nキャピタルタワー",白馬別荘,軽井沢土地,ザ札幌タワーズウェストタワー,ソルフィエスタ横濱十日市場,香椎駅前１丁目ビル,岐阜県岐阜市上芥見２９５ 土地';
  const rows = ["集計シート", header, "担当", "2025/12/31,,9,5", "1月1日,,,0", '1月2日,,,"2（うち1件広告掲載確認）"', "1月3日,,,,", "1月4日,,,9"];
  const parsed = readInquirySheet(rows.join("\r\n"), "2026-01-03");
  const world = "1f56568b-535a-5dbe-9e00-e0b93985858b";
  const kamiyama = "f347ef3d-d89c-4ac4-bab0-3783c8e8b43d";
  assert.deepEqual(parsed.readings[world], { "2025-12-31": 5, "2026-01-01": 0, "2026-01-02": 2 });
  assert.equal(parsed.propertyColumns[world], "D");
  assert.match(inquirySheetLink(parsed.propertyColumns[world]), /range=D2$/);
  assert.deepEqual(sheetPhoneForPeriod(parsed.readings[world], "2026-01-01", "2026-01-03", "test"), { count: 2, days: 2, importedAt: "test" });
  assert.deepEqual(sheetPhoneForPeriod(parsed.readings[world], "2026-01-01", "2026-01-01", "test"), { count: 0, days: 1, importedAt: "test" });
  assert.equal(sheetPhoneForPeriod(parsed.readings[kamiyama], "2026-01-01", "2026-01-03", "test"), undefined);
  assert.throws(() => readInquirySheet([header, "1月1日,,,5"].join("\n"), "2026-01-03"), /年のない日付/);
});

test("競合の原図は物件番号を照合し、資料と確認結果を売主向け報告から除く", () => {
  const { rivalDrawing, reportCompetition } = model.exports;
  const file = { category: "competitor", extension: "pdf", name: "REINS原図_100000000012_例.pdf", link: null };
  const id = "reins-100000000012";
  assert.equal(rivalDrawing(file, id), true);
  assert.equal(rivalDrawing(file, "reins-100000000013"), false);
  const overview = { ...file, name: "REINS物件概要書_100000000012_例.pdf" };
  assert.equal(rivalDrawing(overview, id), true);
  assert.equal(rivalDrawing(overview, "reins-100000000013"), false);
  assert.equal(rivalDrawing({ ...file, category: "contract" }, id), false);
  assert.equal(rivalDrawing({ ...file, link: "https://example.com" }, id), false);
  assert.equal(rivalDrawing({ ...file, extension: "zip" }, id), false);
  const basic = { id, name: "例", status: "active", price: 10000000, note: "南向き" };
  const row = { ...basic, drawingId: "internal", drawingPrice: 11000000, drawingUnavailable: "missing" };
  assert.deepEqual(reportCompetition({ checked: "2026-12-18", items: [row] }).items, [basic]);
  assert.equal(row.drawingId, "internal");
});

test("成約欄に確認日の範囲を残し、検索結果による成約推定を報告書にも反映する", () => {
  const { reportCompetition, competitionLines, draftComment } = model.exports;
  const sold = {
    id: "reins-100000000012", name: "競合A", status: "sold", price: 10000000, note: "",
    lastActiveOn: "2026-12-16", soldCheckedOn: "2026-12-18", soldBasis: "reins_missing",
    drawingId: "private-file",
  };
  const current = { checked: "2026-12-18", items: [sold] };
  const report = reportCompetition(current);
  assert.equal(report.items[0].soldCheckedOn, "2026-12-18");
  assert.equal(report.items[0].drawingId, undefined);
  const line = competitionLines(report)[0];
  assert.match(line, /成約（推定）.*2026-12-16.*2026-12-18/);
  const previous = { checked: "2026-12-16", items: [{ ...sold, status: "active" }] };
  const text = draftComment([], current, previous, 12000000, "2026-12-15");
  assert.match(text, /販売中の物件はございませんでした/);
  assert.match(text, /成約した可能性が高い/);
  assert.doesNotMatch(text, /成約を確認いたしました/);
});

test("自動ログインのリンクは会社と登録済み媒体の物件番号を指定する", () => {
  const tenant = "a3485385-a822-4b05-bfa7-887486ecb256";
  const property = "1f56568b-535a-5dbe-9e00-e0b93985858b";
  const listing = { medium: "homes", status: "listed", reference: "155472-0000004" };
  const jump = model.exports.brokeragePortalJump;
  const url = new URL(jump(tenant, property, listing, "edit"));
  assert.equal(url.origin, "http://127.0.0.1:3015");
  assert.equal(url.searchParams.get("reference"), "1554720000004");
  assert.equal(url.searchParams.get("propertyId"), property);
  assert.equal(jump("other-company", property, listing, "edit"), null);
  assert.equal(jump(tenant, property, { ...listing, reference: "bad" }, "edit"), null);
  assert.equal(jump(tenant, property, { ...listing, status: "ended" }, "edit"), null);
  assert.equal(jump(tenant, property, { ...listing, medium: "suumo" }, "edit"), null);
  assert.equal(new URL(jump(tenant, property, { ...listing, medium: "suumo", reference: "20313021" }, "edit")).searchParams.get("reference"), "20313021");
  for (const [medium, reference] of [["reins", "100141692571"], ["kenbiya", "4791669"]]) {
    const metrics = new URL(jump(tenant, property, { ...listing, medium, reference }, "metrics"));
    assert.equal(metrics.searchParams.get("medium"), medium);
    assert.equal(metrics.searchParams.get("reference"), reference);
    assert.equal(metrics.searchParams.get("purpose"), "metrics");
  }
  assert.equal(jump(tenant, property, { ...listing, reference: "4791669" }, "metrics"), null);
  const investment = new URL(jump(tenant, property, { ...listing, reference: "4791669",
    listing_url: "https://toushi.homes.co.jp/bukkendetail/index/4791669/" }, "metrics"));
  assert.equal(investment.searchParams.get("medium"), "kenbiya");
  assert.equal(investment.searchParams.get("purpose"), "investmentMetrics");
});

test("report dates include the preceding report day in JST", () => {
  assert.equal(japanDay(new Date("2026-12-13T15:00:00Z")), "2026-12-14");
  const period = reportPeriod("2026-12-10", "2026-12-10", "", "2026-12-14");
  assert.deepEqual(period, { start: "2026-12-10", end: "2026-12-14", length: 5, previousStart: "2026-12-05" });
  assert.equal(reportPeriod("2026-12-11", "2026-12-10", "", "2026-12-14").start, "2026-12-10");
  assert.throws(() => reportPeriod("2026-12-14", "2026-12-14", "", "2026-12-14"));
  assert.throws(() => reportPeriod(null, null, "2026-02-30", "2026-12-14"));
});

test("CSV accepts 0, skips unavailable metrics, rejects other listings and duplicates", () => {
  const header = "日付,物件ID,詳細閲覧,反響\r\n";
  const row = '2026-12-11,ABC001,"1,250",0';
  assert.deepEqual(importDailyCsv("\uFEFF" + header + row + "\r\n2026-12-12,ABC001,,2", "ABC001", "2026-12-14"), [
    { day: "2026-12-11", counts: { views: 1250, inquiries: 0 } },
    { day: "2026-12-12", counts: { inquiries: 2 } },
  ]);
  assert.throws(() => importDailyCsv(header + row, "ABC002", "2026-12-14"));
  assert.throws(() => importDailyCsv(header + row + "\r\n" + row, "ABC001", "2026-12-14"));
  assert.throws(() => importDailyCsv(header + "2026-12-15,ABC001,4,1", "ABC001", "2026-12-14"));
});

test("only official media links without credentials or known session parameters are accepted", () => {
  assert.equal(mediumUrl("suumo", "https://suumo.jp/b/kodate/"), "https://suumo.jp/b/kodate/");
  assert.throws(() => mediumUrl("suumo", "https://suumo.jp.example.com/"));
  assert.throws(() => mediumUrl("suumo", "https://suumo.jp/?%74oken=secret"));
  assert.throws(() => mediumUrl("suumo", "https://name:secret@suumo.jp/"));
});

test("report distinguishes missing days from zero and compares fully covered metrics", () => {
  const observed = "2026-12-14T03:00:00Z";
  const data = [
    ["2026-12-11", { views: 60, inquiries: 3 }],
    ["2026-12-12", { views: 30, inquiries: 2 }],
    ["2026-12-13", { views: 90 }],
    ["2026-12-14", { views: 50, inquiries: 0 }],
  ].map(([day, counts]) => ({ day, counts, received: observed, sources: ["CSV"] }));
  const period = reportPeriod(null, null, "2026-12-13", "2026-12-14");
  const output = summarize("suumo", data, period, null, "取得失敗");
  assert.deepEqual(output.summaries, [
    { metric: "views", total: 140, measured: 2, previous: 90 },
    { metric: "inquiries", total: 0, measured: 1, previous: null },
  ]);
  assert.deepEqual(output.days[0].counts, { views: 90 });
  assert(output.analysis.some(line => line.includes("未取得日")));
  assert(output.analysis.some(line => line.includes("更新に失敗")));
  assert(!output.analysis.some(line => line.includes("100回あたり")));
  assert.equal(output.observedAt, observed);
  assert.deepEqual(summarize("reins", [], period).summaries, []);
});

test("競合の掲載終了と成約を区別し、比較できる場合だけ増減を伝える",()=>{
  const {draftComment}=model.exports;
  const row={id:"a",name:"駅前",price:30000000,status:"active",note:""};
  const previous={checked:"2026-12-01",items:[row]};
  const compare=(items,checked="2026-12-15")=>draftComment([],{checked,items},previous,40000000,"2026-12-01");
  assert.match(compare([{...row,status:"sold"}]),/価格差/);
  assert.match(compare([{...row,status:"sold"}]),/前回確認時より1件減り/);
  assert.doesNotMatch(compare([{...row,status:"ended"}]),/価格差|成約を確認/);
  assert.doesNotMatch(compare([{...row,status:"sold",price:50000000}]),/価格差/);
  assert.doesNotMatch(compare([]),/前回確認時より1件減り/);
  assert.match(compare([row,{...row,id:"b"}]),/前回確認時より販売中の物件が1件増えました/);
  assert.doesNotMatch(compare([],"2026-11-30"),/販売中の物件|11月30日/);
});

test("売主様向けの文案は日付と記録済みの電話件数を担当者の言葉で伝える", () => {
  const { draftComment, reportPrMedia } = model.exports;
  const series = [{ medium: "suumo", channelStatus: "listed", summaries: [], days: [] }];
  assert.equal(reportPrMedia(series), "SUUMO");
  assert.equal(reportPrMedia(series, ""), "");
  const text = draftComment(series, undefined, undefined, 0, "2026-12-14", { end: "2026-12-21", calls: 1, prMedia: "自社HP" });
  assert.match(text, /お預かりしている物件の12月14日から12月21日まで/);
  assert.match(text, /自社HPに掲載し/);
  assert.match(text, /お電話でのお問い合わせを1件いただきました/);
  assert.match(text, /私からご連絡いたします/);
  assert.doesNotMatch(text, /SUUMO|未確認|計測|伝えましょう/);
  assert.doesNotMatch(draftComment(series, undefined, undefined, 0, "2026-12-14"), /お電話での/);
  assert.match(draftComment(series, undefined, undefined, 0, "2026-12-14", { calls: 0 }), /お問い合わせはございませんでした/);
});

test("入稿と最終編集の順序、媒体のURL、カードの契約状態",()=>{
  const {normalizeListing,currentStage}=model.exports;
  const row={medium:"japanproperty",reference:"JP-01",status:"listed",checked_on:"2026-12-15",submitted_on:"2026-12-12",edited_on:"2026-12-13",edit_url:"https://www.japan-property.jp/login"};
  assert.equal(normalizeListing(row,"2026-12-15").edited_on,row.edited_on);
  assert.throws(()=>normalizeListing({...row,edited_on:"2026-12-11"},"2026-12-15"));
  assert.throws(()=>normalizeListing({...row,medium:"suumo"},"2026-12-15"));
  assert.equal(currentStage({availability_status:"closed",closed_stage:"settled"}),"settled");
  assert.equal(currentStage({availability_status:"available",closed_stage:"settled"}),"available");
});

test("非表示の対象に従来の終了と契約済・決済済が入る", () => {
  const { currentStage, isFinishedStage } = model.exports;
  for (const closed_stage of [null, "contracted", "settled"]) {
    assert.equal(isFinishedStage(currentStage({ availability_status: "closed", closed_stage })), true);
  }
  for (const availability_status of ["available", "reserved", "negotiating", null]) {
    assert.equal(isFinishedStage(currentStage({ availability_status })), false);
  }
});

test("報告間の増減率は同じ指標を比較し、日数の違いを補正する", () => {
  const { daysInMetricReport, metricChange } = model.exports;
  assert.equal(daysInMetricReport({ from: "2026-11-28", to: "2026-12-01" }), 4);
  const views = (total, measured) => ({ metric: "views", total, measured, previous: null });
  assert.equal(metricChange(views(12, 3), views(20, 5), 3, 5), "±0%");
  assert.equal(metricChange(views(30, 3), views(40, 5), 3, 5), "+25%");
  assert.equal(metricChange(views(30, 5), views(40, 5), 5, 5), "−25%");
  assert.equal(metricChange(views(3, 2), views(0, 2), 2, 2), "0から増加");
  assert.equal(metricChange(views(0, 2), views(10, 2), 2, 2), "−100%");
  assert.equal(metricChange(views(10, 1), views(12, 2), 2, 2), null);
});

test("反響グラフには実測の日別値を使い、手入力の合計だけで日別値を補わない", () => {
  const { reportGraphMetrics } = model.exports;
  const series = { days: [{ day: "2026-12-14", counts: { views: 0 } }, { day: "2026-12-15", counts: {} }],
    summaries: [{ metric: "inquiries", total: 20, manual: true }] };
  assert.deepEqual(reportGraphMetrics(series), ["views"]);
  assert.deepEqual(reportGraphMetrics({ ...series, days: [] }), []);
});
