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
