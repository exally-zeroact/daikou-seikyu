import { test, expect } from "@playwright/test";
import { nav } from "./stops.js";

// ============================================================
// ★駐車場代（立替）★ 2026-12-14 6番 6c（司さん 12-14「立て替えて客に後から請求するから売上から引く必要はない」）
//   定め＝daikome_chusha_sadame_2026-12-14 v2 の 6c：
//   ・1日1行のまま。客の書類の字は変えない。印は画面の一覧だけ。
//   ・合計の下に1行（0円なら出さない）：内税「うち駐車場代 X円」／外税「うち駐車場代（税抜）X円」。
//     X＝駐車場代の行の額の足し算そのまま。合計・税は変えない。
//   ★測るのは 出来上がった PDF の字（pdf.js で読む）と 画面に 描かれた 一覧★
// ============================================================

test.setTimeout(240000);

const UID = "u_chu";
const CO = "株式会社 駐車見本";

function seed(a) {
  const mk = (id, date, dest, amount, extra) => ({
    id,
    user_id: a.uid,
    company: a.co,
    date,
    destination: dest,
    amount,
    note: "",
    distance: null,
    people: 1,
    name: "",
    extra,
    created_at: "2026-08-01T00:00:00.000Z",
    deleted_at: null,
  });
  localStorage.setItem(
    "__fake_supa_db__",
    JSON.stringify({
      users: { "t@x.com": { id: a.uid, email: "t@x.com", password: "himitsu123" } },
      session: { user: { id: a.uid, email: "t@x.com" } },
      tables: {
        meisai: [
          mk("c1", "2026-08-14", "駐車場代", 600, null),
          mk("c2", "2026-08-14", "今治市喜田村", 3000, null),
          // ダイコメ発（dk_source・dk_ref 在り）の 行は 行き先が 同じでも 駐車場代として 数えない（倉庫の dk_chusha と 同じ）
          mk("c3", "2026-08-13", "駐車場代", 900, {
            dk_source: "daikome",
            dk_ref: "dev1:1786000000000:1",
          }),
        ],
        companies: [
          {
            id: "k1",
            user_id: a.uid,
            name: a.co,
            items: ["日付", "行き先", "金額"],
            config: {},
            created_at: "2026-08-01T00:00:00.000Z",
            deleted_at: null,
          },
        ],
        issuer: [],
        invoices: [],
        invoice_no: [],
      },
    })
  );
}

test("★一覧＝駐車場代の行だけに［立替］の印（ダイコメ発の行と 他の行は 無し）★", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.addInitScript({ path: "tests/e2e/fake-supabase.js" });
  await page.addInitScript(seed, { uid: UID, co: CO });
  await page.goto("/daikou-seikyu.html", { waitUntil: "load" });
  await expect(page.locator("#scr-input")).toBeVisible({ timeout: 30000 });
  await nav(page, "list");
  const r = await page.evaluate(() =>
    [...document.querySelectorAll("#listBody .list-item")].map((el) => ({
      dest: (el.querySelector(".li-dest") || {}).textContent || "",
      amt: (el.querySelector(".li-amt") || {}).textContent || "",
      chu: el.querySelectorAll('[data-chusha="1"]').length,
    }))
  );
  expect(r.length, "★一覧の行が 3つ 描かれていない（0件の緑は未検査）★\n" + JSON.stringify(r)).toBe(
    3
  );
  const marked = r.filter((x) => x.chu > 0);
  expect(marked.length, "★［立替］の 印が 1つで ない★\n" + JSON.stringify(r)).toBe(1);
  expect(marked[0].amt, "印は 600円の 駐車場代の 行").toContain("600");
  expect(marked[0].amt, "印の 字は［立替］").toContain("立替");
});

const TYPES = [
  { key: "elegant_logo", pdfDesign: "elegant", headerStyle: "B", logoMode: "show" },
  { key: "elegant_plain", pdfDesign: "elegant", headerStyle: "B", logoMode: "hide" },
  { key: "classic_diag_logo", pdfDesign: "classic", headerStyle: "A", logoMode: "show" },
  { key: "classic_diag_plain", pdfDesign: "classic", headerStyle: "A", logoMode: "hide" },
  { key: "classic_center", pdfDesign: "classic", headerStyle: "B", logoMode: "hide" },
];
// 手で 計算した 答え（明細＝駐車場代 600＋1100・普通 3000＋4500）
//   内税：合計 9,200（税込のまま）・うち駐車場代 1,700
//   外税：小計 9,200・消費税 round(920)=920・合計 10,120・うち駐車場代（税抜）1,700
const CASES = [
  { tax: "内税", rows: [600, 1100], label: "うち駐車場代", chusha: "¥1,700", goukei: "¥9,200" },
  {
    tax: "外税",
    rows: [600, 1100],
    label: "うち駐車場代（税抜）",
    chusha: "¥1,700",
    goukei: "¥10,120",
  },
  { tax: "内税", rows: [], label: null, chusha: null, goukei: "¥7,500" }, // 0円＝出さない
];

for (const type of TYPES)
  test(`★紙の 合計の 下に うち駐車場代（${type.key}）★`, async ({ page }) => {
    await page.addInitScript({ path: "tests/e2e/fake-supabase.js" });
    await page.addInitScript(seed, { uid: UID, co: CO });
    await page.goto("/daikou-seikyu.html", { waitUntil: "load" });
    await page.waitForFunction(
      () => window.InvoicePDF && window.InvoicePDF.buildOne && window.pdfjsLib,
      null,
      {
        timeout: 30000,
      }
    );
    const out = await page.evaluate(
      async ({ type, CASES }) => {
        const res = [];
        for (const c of CASES) {
          const rows = [];
          c.rows.forEach((a, i) =>
            rows.push({ 会社名: "X", 日付: "2026-08-0" + (i + 1), 行き先: "駐車場代", 金額: a })
          );
          rows.push({ 会社名: "X", 日付: "2026-08-05", 行き先: "本社〜北浜", 金額: 3000 });
          rows.push({ 会社名: "X", 日付: "2026-08-06", 行き先: "本社〜曽根崎", 金額: 4500 });
          const iss = {
            lines: ["見本運送合同会社", "登録番号：T9000000000009"],
            bank: ["お振込先", "見本銀行　本店　普通　0000000"],
            dateEra: "seireki",
            taxMode: c.tax,
            pdfDesign: type.pdfDesign,
            headerStyle: type.headerStyle,
            logoMode: type.logoMode,
            templateId: type.key,
            pdfFont: "BIZ UDPゴシック",
            fontScale: 1,
          };
          const master = { X: { items: ["日付", "行き先", "金額"], widths: {}, taxMode: c.tax } };
          const bytes = await window.InvoicePDF.buildOne(
            master,
            "X",
            rows,
            "2026-08",
            iss,
            "2026-08-01"
          );
          const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(bytes) }).promise;
          const strs = [];
          for (let p = 1; p <= doc.numPages; p++) {
            const pg = await doc.getPage(p);
            (await pg.getTextContent()).items.forEach((i) => strs.push(i.str));
          }
          res.push({ c, strs, n: bytes.length || bytes.byteLength || 0 });
        }
        return res;
      },
      { type, CASES }
    );
    expect(out.length, "★刷った数が足りない★").toBe(CASES.length);
    for (const { c, strs, n } of out) {
      const all = strs.join(" / ");
      expect(n, "★PDF が 空★").toBeGreaterThan(1000);
      expect(all, `★合計が 変わった（${c.tax}）★\n${all}`).toContain(c.goukei);
      const idx = strs.findIndex((s) => s.trim().startsWith("うち駐車場代"));
      if (c.label) {
        expect(idx, `★うち駐車場代の 行が 無い（${c.tax}）★\n${all}`).toBeGreaterThan(-1);
        expect(strs[idx].trim(), "言葉").toBe(c.label);
        // 額は 言葉の すぐ後ろ（空の 字を 飛ばす）
        const after = strs.slice(idx + 1).find((s) => s.trim());
        expect(after && after.trim(), `★うち駐車場代の 額（${c.tax}）★\n${all}`).toBe(c.chusha);
      } else {
        expect(idx, `★0円なのに うち駐車場代が 出た★\n${all}`).toBe(-1);
      }
    }
  });
