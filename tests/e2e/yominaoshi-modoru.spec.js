import { test, expect } from "@playwright/test";
// ============================================================
// ★画面に 戻ったら 明細を 読み直す（YOMINAOSHI）★ 2026-12-19（html yominaoshiMado・紙 reports/seikyu_yominaoshi_v2.md）
//   事務所が 行を 1900→1800 に 直したのに、開いた ままの 画面が 1900 の ままだった。
//   押す 事：戻り（visibilitychange・focus）で 1800 に なる／5秒 以内は まとめる／読めない 時は 表を 残し 知らせは 1回／
//   出す 流れの 間に 読みが 返っても 出す 前の 見張りを すり抜けない／窓が 開いて いる 間は 替えず 閉じたら 読む／
//   読む 間に 手元で 書いたら 捨てて 3秒後に 読む／読み込みが 通る 前は 読まない
//   値は 全部 作り物
// ============================================================
test.setTimeout(120000);

const M = "2026-12";
const UID = "u_yn";

function gyou(id, company, date, amount, meter) {
  return {
    id,
    user_id: UID,
    company,
    date,
    destination: "本社〜北浜",
    amount,
    note: "",
    distance: null,
    people: null,
    name: "",
    extra: meter ? { dk_ref: "dev:1:" + id, dk_source: "daikome", dk_meter_yen: 1900 } : null,
    created_at: "2026-12-18T15:00:00.000Z",
    deleted_at: null,
  };
}

function seed(arg) {
  const uid = "u_yn";
  localStorage.setItem(
    "__fake_supa_db__",
    JSON.stringify({
      users: { "y@x.com": { id: uid, email: "y@x.com", password: "himitsu123" } },
      session: {
        user: { id: uid, email: "y@x.com" },
        access_token:
          "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1X3luIiwicm9sZSI6ImF1dGhlbnRpY2F0ZWQifQ.e2e",
      },
      tables: {
        meisai: arg.meisai || [],
        companies: ["A社"].map((co, i) => ({
          id: "c" + i,
          user_id: uid,
          name: co,
          items: ["日付", "行き先", "金額"],
          config: {},
          created_at: "2026-05-01T00:00:00.000Z",
          deleted_at: null,
        })),
        issuer: [
          {
            user_id: uid,
            config: { issuer: "試験の 会社\n登録番号：T1234567890123", bank: "試験 銀行" },
            updated_at: "2026-08-01T00:00:00.000Z",
          },
        ],
        invoices: [],
        invoice_no: [],
        payments: [],
        export_tokens: [],
      },
    })
  );
}

async function open(page) {
  await page.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
  await page.addInitScript({ path: "tests/e2e/fake-supabase.js" });
  const meisai = [
    gyou("t1", "A社", "2026-12-18", 1900, true),
    gyou("t2", "A社", "2026-12-17", 1500),
  ];
  await page.addInitScript(`(${seed.toString()})(${JSON.stringify({ meisai })});`);
  await page.goto("/daikou-seikyu.html", { waitUntil: "load" });
  await expect(page.locator("#scr-input")).toBeVisible({ timeout: 30000 });
  await page.locator('.nav-item[data-scr="list"]').click();
  await expect(page.locator("#listSum")).toContainText("3,400");
  // 読みの 数・知らせを 数える（中身は 変えない）
  await page.evaluate(() => {
    window.__YOMI__ = 0;
    window.__OSOKU__ = []; // 呼ばれた 順に 遅らせる ms
    window.__DAME__ = false;
    window.__SHIRASE__ = [];
    const yomu = kuraMeisaiYomu;
    window.kuraMeisaiYomu = async function () {
      window.__YOMI__++;
      const ms = window.__OSOKU__.shift();
      if (window.__DAME__) return { db: null, error: { message: "試験の 誤り" } };
      if (ms) await new Promise((r) => setTimeout(r, ms));
      return yomu.apply(this, arguments);
    };
    const t = toast;
    window.toast = function (msg) {
      window.__SHIRASE__.push(String(msg));
      return t.apply(this, arguments);
    };
  });
}

// 事務所が 倉庫の 行を 直す（画面は 知らない）
const kuraNaosu = (page, id, amount) =>
  page.evaluate(
    (a) => {
      const db = JSON.parse(localStorage.getItem("__fake_supa_db__"));
      db.tables.meisai.find((r) => r.id === a.id).amount = a.amount;
      localStorage.setItem("__fake_supa_db__", JSON.stringify(db));
    },
    { id, amount }
  );
const modoru = (page, how) =>
  page.evaluate((h) => {
    _ynHajime = 0; // ログイン 直後の 5秒の まとめを 外す（試験の ため）
    if (h === "focus") window.dispatchEvent(new Event("focus"));
    else document.dispatchEvent(new Event("visibilitychange"));
  }, how || "vis");
const gaku = (page) => page.evaluate(() => DB.find((r) => r.id === "t1").金額);
const yomi = (page) => page.evaluate(() => window.__YOMI__);
const shirase = (page) => page.evaluate(() => window.__SHIRASE__);

test("★戻ると 事務所の 直し（1900→1800）が 一覧と 合計に 出る・知らせ「直す 1」★", async ({
  page,
}) => {
  await open(page);
  await kuraNaosu(page, "t1", 1800);
  await modoru(page);
  await expect.poll(() => gaku(page)).toBe(1800);
  await expect(page.locator("#listSum")).toContainText("3,300");
  await expect(page.locator("#listBody")).toContainText("1,800");
  await expect.poll(() => shirase(page)).toContainEqual(expect.stringContaining("直す 1"));
});

test("★focus でも 読む・5秒 以内の 2回目は 読まない★", async ({ page }) => {
  await open(page);
  await kuraNaosu(page, "t1", 1800);
  await modoru(page, "focus");
  await expect.poll(() => gaku(page)).toBe(1800);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(500);
  expect(await yomi(page)).toBe(1);
});

test("★読めない → 表は 1900 の まま 消えない・知らせは 続く 間 1回★", async ({ page }) => {
  await open(page);
  await kuraNaosu(page, "t1", 1800);
  await page.evaluate(() => (window.__DAME__ = true));
  await modoru(page);
  await expect.poll(() => yomi(page)).toBe(1);
  await page.waitForTimeout(300);
  await modoru(page);
  await expect.poll(() => yomi(page)).toBe(2);
  await page.waitForTimeout(300);
  expect(await gaku(page)).toBe(1900);
  await expect(page.locator("#listSum")).toContainText("3,400");
  const s = (await shirase(page)).filter((x) => x.includes("読めませんでした"));
  expect(s.length).toBe(1);
});

test("★読みが 返る 前に PDF作成 → 出す 前の 見張りが 止める（客が 見ていない 額の 紙を 出さない）★", async ({
  page,
}) => {
  await open(page);
  await page.locator('.nav-item[data-scr="billing"]').click();
  await page.evaluate((m) => {
    const s = document.getElementById("invMonth");
    if (![...s.options].some((o) => o.value === m)) s.add(new Option(m, m));
    s.value = m;
    document.getElementById("invCompany").value = "A社";
    window.__OSOKU__ = [600, 1500]; // 戻りの 読み 0.6秒・出す 前の 読み 1.5秒
  }, M);
  await kuraNaosu(page, "t1", 1800);
  await modoru(page);
  const kekka = await page.evaluate(async () => {
    window.__BYTES__ = 0;
    const b = _buildInvoiceBytes;
    window._buildInvoiceBytes = async function () {
      const r = await b.apply(this, arguments);
      if (r && r.bytes) window.__BYTES__++;
      return r;
    };
    await exportInvoicePDF(null);
    return window.__BYTES__;
  });
  expect(kekka).toBe(0);
  await expect(page.locator("#hakkoObi")).toContainText("倉庫に この 紙の 新しい 明細");
  expect(await gaku(page)).toBe(1800);
});

test("★窓が 開いて いる 間は 読まない → 閉じたら 読んで 1800★", async ({ page }) => {
  await open(page);
  await kuraNaosu(page, "t1", 1800);
  await page.evaluate(() => openModal());
  await modoru(page);
  await page.waitForTimeout(500);
  expect(await yomi(page)).toBe(0);
  expect(await gaku(page)).toBe(1900);
  await page.evaluate(() => closeModal());
  await expect.poll(() => gaku(page)).toBe(1800);
});

test("★読む 間に 手元で 書いた → 捨てて 後戻り しない → 3秒後に 読んで 1800★", async ({ page }) => {
  await open(page);
  await kuraNaosu(page, "t1", 1800);
  await page.evaluate(() => (window.__OSOKU__ = [1000]));
  await modoru(page);
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    DB.find((r) => r.id === "t2").備考 = "手元で 打った";
  });
  await page.waitForTimeout(1200);
  expect(await gaku(page)).toBe(1900);
  await expect.poll(() => gaku(page), { timeout: 8000 }).toBe(1800);
  expect(await yomi(page)).toBe(2);
});

test("★読み込みが 通る 前（_appReady 偽）は 読まない★", async ({ page }) => {
  await open(page);
  await kuraNaosu(page, "t1", 1800);
  await page.evaluate(() => (_appReady = false));
  await modoru(page);
  await page.waitForTimeout(500);
  expect(await yomi(page)).toBe(0);
  expect(await gaku(page)).toBe(1900);
});
