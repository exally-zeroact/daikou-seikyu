import { test, expect } from "@playwright/test";
import { STOPS, boot } from "./stops.js";

// ============================================================
// ★見切れの網（MIKIRE）★ 2026-12-08
//   司さん 12-07「画面の見切れはどんなサイズのスマホでも対応させろ（全アプリ）」
//   ＝1つの幅で直して終わりにしない。★stops.js の全部の所 × 幅 280〜440 ＋ 横向き4つ★ を
//     描き終わった画面から数えて 0 にする（WebKit は「見切れ(WebKit)」の組・Chromium は「画面」の組）。
//
//   数える物（どれも 0 で緑）
//     1. 頁の横はみ出し（documentElement.scrollWidth > 画面の幅）
//     2. 見えている物の右端・左端が画面の外（横に流す箱の中は除く＝その箱自体を数える）
//     3. 欄の薄い字（placeholder）が欄の中の幅より長い（空の欄だけ）
//     4. 釦・字の箱で、字が箱から切れている（overflow が隠す箱で scrollWidth > clientWidth）
//   わざと「…」で切る所・横に流す所は ALLOW に名前と訳を書いて外す（書かずに外さない）。
// ============================================================

const SIZES = [
  [280, 653],
  [320, 568],
  [360, 740],
  [375, 667],
  [390, 844],
  [393, 852],
  [412, 915],
  [414, 896],
  [430, 932],
  [440, 956],
  // 横向き
  [568, 320],
  [667, 375],
  [844, 390],
  [932, 430],
];

// わざと切る・横に流す所（訳つき）。空なら「1つも外していない」。
const ALLOW = [];

export function sokuru(allow) {
  const W = document.documentElement.clientWidth;
  const out = [];
  const name = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += "#" + el.id;
    else if (el.className && typeof el.className === "string")
      s += "." + el.className.trim().split(/\s+/).slice(0, 2).join(".");
    const t = (el.innerText || el.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 20);
    return t ? s + "「" + t + "」" : s;
  };
  const ok = (el) => allow.some((a) => el.closest(a));
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  // 横に流す箱の中か（その中は箱の端で切れて見えるのが作り）
  const inScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
    return false;
  };
  // 隠す箱の中で、その箱の外に出ている（＝見えていない所に在る）
  const clippedAway = (el, r) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
        const q = p.getBoundingClientRect();
        if (r.right <= q.left || r.left >= q.right || r.bottom <= q.top || r.top >= q.bottom)
          return true;
      }
    }
    return false;
  };
  const sw = document.documentElement.scrollWidth;
  if (sw > W + 1) out.push("頁の横はみ出し " + sw + ">" + W);
  const cv = document.createElement("canvas").getContext("2d");
  for (const el of document.body.querySelectorAll("*")) {
    if (!shown(el) || ok(el)) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.position !== "fixed" && clippedAway(el, r)) continue;
    if ((r.right > W + 1 || r.left < -1) && !inScroller(el) && r.width < W * 3)
      out.push(
        "画面の外 " + name(el) + " " + Math.round(r.left) + "〜" + Math.round(r.right) + "/" + W
      );
    if ((el.tagName === "INPUT" || el.tagName === "TEXTAREA") && el.placeholder && !el.value) {
      cv.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
      const tw = cv.measureText(el.placeholder).width;
      const iw = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (tw > iw + 1)
        out.push("薄い字が欄より長い " + name(el) + " " + Math.round(tw) + ">" + Math.round(iw));
    }
    const hides = cs.overflowX === "hidden" || cs.overflowX === "clip";
    const isBtn = el.tagName === "BUTTON" || el.getAttribute("role") === "button";
    if (
      (hides || isBtn) &&
      el.scrollWidth > el.clientWidth + 1 &&
      (el.innerText || "").trim() &&
      cs.textOverflow !== "ellipsis"
    )
      out.push("字が箱で切れる " + name(el) + " " + el.scrollWidth + ">" + el.clientWidth);
  }
  return out;
}

// ★パスワードを決め直す画面（メールから戻った人）★＝stops.js に無い所なので ここで足す
//   ★N6 2026-12-13★ 再設定の札は「印＋鍵あり」の時だけ出る（鍵なし＝ログインの札で訳を言う）＝
//   入ったまま ?pwreset=1 で 読み直す。閉じる時は 目印を消して 読み直す（鍵は 残る＝そのまま 入る）
const RESET = {
  name: "パスワード決め直し",
  open: async (p) => {
    await p.evaluate(() => history.replaceState(null, "", location.pathname + "?pwreset=1"));
    await p.reload({ waitUntil: "load" });
    await p.waitForSelector("#loginReset", { state: "visible", timeout: 30000 });
    await p.waitForTimeout(400);
  },
  close: async (p) => {
    await p.evaluate(() => history.replaceState(null, "", location.pathname));
    await p.reload({ waitUntil: "load" });
  },
};
const ALL = [...STOPS, RESET];

for (const [w, h] of SIZES) {
  test(`見切れ 0：${w}x${h} の全部の所`, async ({ page }) => {
    test.setTimeout(180000);
    await boot(page, w);
    await page.setViewportSize({ width: w, height: h });
    const found = [];
    for (const s of ALL) {
      await s.open(page);
      const r = await page.evaluate(sokuru, ALLOW);
      r.forEach((x) => found.push(`[${w}x${h}] ${s.name}: ${x}`));
      if (s.close) await s.close(page);
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}
