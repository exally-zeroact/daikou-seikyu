// @vitest-environment node
// ============================================================
// ★うち駐車場代（立替）★ 2026-12-14 6番 6c
//   手で 計算した 値と 突き合わせる（合計・税は 変えない・駐車場代は 行の 額の 足し算 そのまま）
//   駐車場代か＝行き先が「駐車場代」ちょうど（前後の 半角空白だけ 外す＝倉庫の dk_chusha の btrim）
//   かつ ダイコメ発（dk_source・dk_ref）でない
// ============================================================
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { describe, it, expect } from "vitest";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const Engine = createRequire(import.meta.url)(path.join(ROOT, "meisai-engine.js"));

const r = (dest, amt, x) => Object.assign({ 行き先: dest, 金額: amt }, x || {});

describe("★うち駐車場代の 額★", () => {
  it("内税：駐車場代 600＋1100・普通 3000 → 合計 4700 のまま・うち 1700・税は 合計から", () => {
    const t = Engine.invoiceTotals([r("駐車場代", 600), r("駐車場代", 1100), r("駅前", 3000)], {});
    expect(t.goukei).toBe(4700);
    expect(t.shoukei).toBe(4700);
    expect(t.zei).toBe(427); // round(4700×10/110)=427.27…
    expect(t.chusha).toBe(1700);
  });
  it("外税：小計 4700・税 470・合計 5170・うち（税抜）1700＝税を 掛けない", () => {
    const t = Engine.invoiceTotals([r("駐車場代", 600), r("駐車場代", 1100), r("駅前", 3000)], {
      taxMode: "外税",
    });
    expect(t.shoukei).toBe(4700);
    expect(t.zei).toBe(470);
    expect(t.goukei).toBe(5170);
    expect(t.chusha).toBe(1700);
  });
  it("駐車場代が 無い → 0（紙に 出さない）", () => {
    expect(Engine.invoiceTotals([r("駅前", 3000)], {}).chusha).toBe(0);
    expect(Engine.invoiceTotals([], {}).chusha).toBe(0);
  });
  it("ダイコメ発（dk_source / dk_ref）の 行は 数えない", () => {
    const t = Engine.invoiceTotals(
      [
        r("駐車場代", 900, { dk_source: "daikome" }),
        r("駐車場代", 800, { dk_ref: "dev:1:1" }),
        r("駐車場代", 700),
      ],
      {}
    );
    expect(t.chusha).toBe(700);
    expect(t.goukei).toBe(2400);
  });
  it("前後の 半角空白は 外す・全角空白と 違う字は 駐車場代でない（倉庫の btrim と 同じ）", () => {
    expect(Engine.chushaKa(r(" 駐車場代  ", 1))).toBe(true);
    expect(Engine.chushaKa(r("　駐車場代", 1))).toBe(false);
    expect(Engine.chushaKa(r("駐車場代（立替）", 1))).toBe(false);
    expect(Engine.chushaKa(r("駐車場", 1))).toBe(false);
    expect(Engine.chushaKa(r(null, 1))).toBe(false);
    expect(Engine.chushaKa(null)).toBe(false);
  });
  it("額が 空・文字でも 落ちない（0として 足す）", () => {
    expect(
      Engine.invoiceTotals([r("駐車場代", ""), r("駐車場代", "abc"), r("駐車場代", 5)], {}).chusha
    ).toBe(5);
  });
});

describe("★うち駐車場代の 言葉★", () => {
  it("内税＝うち駐車場代／外税＝うち駐車場代（税抜）", () => {
    expect(Engine.totalsLabels({}, {}).うち駐車場代).toBe("うち駐車場代");
    expect(Engine.totalsLabels({}, { taxMode: "外税" }).うち駐車場代).toBe("うち駐車場代（税抜）");
  });
  it("会社ごとの 言い換えが 上に 被さる", () => {
    expect(Engine.totalsLabels({ labels: { うち駐車場代: "内 駐車料" } }, {}).うち駐車場代).toBe(
      "内 駐車料"
    );
  });
});

describe("★画面の 一覧の 印と 紙の 出口が エンジン 1本を 呼ぶ★", () => {
  const html = fs.readFileSync(path.join(ROOT, "daikou-seikyu.html"), "utf8");
  const pdf = fs.readFileSync(path.join(ROOT, "invoice-pdf.js"), "utf8");
  it("一覧の 印は MeisaiEngine.chushaKa から", () => {
    expect(html).toMatch(
      /MeisaiEngine\.chushaKa\(r\)\s*\?\s*'<span class="naoshi-fuda" data-chusha="1">立替<\/span>'/
    );
  });
  it("紙の 2つの 型（線ひかえめ・枠と帯）が 両方 うち駐車場代を 描く", () => {
    expect((pdf.match(/うち駐車場代, /g) || []).length).toBe(2);
  });
});
