import { test, expect } from "@playwright/test";

// ★N6 2026-12-13 パスワード再設定のリンクで 行き止まりに しない★（定め daikome_n6_pwreset_sadame v2）
//   前は リンクが 先に 鍵を 作る＝boot が そのまま 入れて 再設定の 窓が 開いた 直後に 閉じた。
//   使用済みの リンクは 再設定の 札が 出て「これにする」が 失敗し 戻る 道が 無かった。
//   決めるのは 鍵の 有無（URL の 字では ない）。
//   わざと壊す：boot の「正しい リンク＋鍵あり＝窓だけ」を 外す ⇒ ① が 赤／「断られた＋鍵あり＝印を 消して 入る」を 外す ⇒ ③ が 赤。

const URL0 = "/daikou-seikyu.html";
const EXPIRED = "このリンクは使えません（期限切れか使用済み）";

async function hiraku(page, path, { kagi }) {
  await page.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
  if (!kagi) await page.addInitScript(() => (window.__FAKE_NO_SESSION__ = true));
  await page.addInitScript({ path: "tests/e2e/fake-supabase.js" });
  // 偽の 倉庫を 空から（前の 試験の 鍵を 持ち越さない）
  await page.goto(URL0 + "?n6=junbi", { waitUntil: "load" });
  await page.evaluate(() => localStorage.clear());
  // 準備の 頁で 読み込み中の 物（pdf.js 等）が 頁を 移る 時に 切れて 出す 失敗は 数えない（CI の WebKit で 出た）＝
  // 空の 頁を 挟んでから 数え始める。数えるのは 試す 頁の 物だけ
  await page.goto("about:blank");
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(path, { waitUntil: "load" });
  return errors;
}
const haitta = (page) => expect(page.locator("#acctLine")).toContainText("ログイン中");

test("① 正しい リンク＋鍵あり＝再設定の 窓が 残り、決めると 入れて URL も 消える", async ({
  page,
}) => {
  const errors = await hiraku(page, URL0 + "?pwreset=1", { kagi: true });
  // 0.5・1.5・3秒（足した 時間）で 見る＝後から 閉じる 道も 拾う
  for (const [ms, matsu] of [
    [500, 500],
    [1500, 1000],
    [3000, 1500],
  ]) {
    await page.waitForTimeout(matsu);
    await expect(page.locator("#loginOv"), `★${ms}ms で 窓が 閉じた★`).toHaveClass(/open/);
    await expect(page.locator("#loginNew")).toBeVisible();
  }
  await expect(page.locator("#acctLine"), "★決める 前に 入って しまった★").not.toContainText(
    "ログイン中"
  );
  await page.locator("#loginNew").fill("atarashii99");
  await page.locator("#btnSetPass").click();
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
  await haitta(page);
  expect(page.url()).not.toContain("pwreset");
  expect(await page.evaluate(() => window.__FAKE_PW_SET__)).toBe(1);
  // 読み直しで 切れる 物を 拾わない よう、読み直す 前に 見る
  expect(errors).toEqual([]);
  await page.reload({ waitUntil: "load" });
  await haitta(page);
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
});

test("② ふつうに 開く＋鍵あり＝そのまま 入る（窓は 出ない）", async ({ page }) => {
  const errors = await hiraku(page, URL0, { kagi: true });
  await haitta(page);
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test("③ 使用済みの リンク＋鍵あり＝印を 消して 普通に 入る（字は 出さない）", async ({ page }) => {
  const errors = await hiraku(
    page,
    URL0 + "?pwreset=1#error=access_denied&error_code=otp_expired&error_description=x",
    {
      kagi: true,
    }
  );
  await haitta(page);
  await expect(page.locator("#loginOv")).not.toHaveClass(/open/);
  expect(page.url()).not.toContain("pwreset");
  expect(page.url()).not.toContain("error_code");
  expect(errors).toEqual([]);
});

for (const [na, path] of [
  ["使用済みの リンク", URL0 + "?pwreset=1#error=access_denied&error_code=otp_expired"],
  ["印だけ（鍵が 切れた 後の 履歴など）", URL0 + "?pwreset=1"],
]) {
  test(`④ ${na}＋鍵なし＝ログインの 札で 訳を 言う（再設定の 札は 出さない）`, async ({ page }) => {
    const errors = await hiraku(page, path, { kagi: false });
    await expect(page.locator("#loginOv")).toHaveClass(/open/);
    await expect(page.locator("#loginErr")).toContainText(EXPIRED);
    await expect(page.locator("#loginNew")).toHaveCount(0);
    await expect(page.locator("#loginEmail")).toBeVisible();
    expect(page.url()).not.toContain("pwreset");
    expect(errors).toEqual([]);
  });
}

test("⑤ 再設定の 札の［ログイン画面へ戻る］＝ログインの 札へ 戻れる", async ({ page }) => {
  await hiraku(page, URL0 + "?pwreset=1", { kagi: true });
  await expect(page.locator("#btnResetBack")).toBeVisible();
  // 釦の 間（くっつけない・押す所44pxも 重ねない）
  const a = await page.locator("#btnSetPass").boundingBox();
  const b = await page.locator("#btnResetBack").boundingBox();
  expect(b.y - (a.y + a.height), "★釦が くっついている★").toBeGreaterThanOrEqual(8);
  await page.locator("#btnResetBack").click();
  await expect(page.locator("#loginEmail")).toBeVisible();
  await expect(page.locator("#loginNew")).toHaveCount(0);
  expect(page.url()).not.toContain("pwreset");
});
