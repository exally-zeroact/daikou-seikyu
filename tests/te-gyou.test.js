// @vitest-environment node
// ============================================================
// ★手で 足した 車つきの 行 → 事務所の 車ごとの 請求書★ 2026-12-13 TEGYOU v5.1（2歩目・請求書アプリ側）
//   司さん「代行請求書アプリの方を編集してもダイコメの事務所の方に反映されんど」
//   手の 行（dk_source・dk_ref 無し・dk_car 在り）を 足す・直す・消す 時、保存の 後に 倉庫の
//   rpc dk_te_gyou_hazusu(p_ids, p_mae) を 呼び、結果は 1つの 受け口で 読む。
//   失敗は 一覧の 頭に 帯（呼び 1回に 1本・行の id に 結ばない）。外した 時は 11-15 の 知らせの 字。
//   ★画面と 同じ 実ファイルから 関数を 取り出して 走らせる（写経しない）★
// ============================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = fs.readFileSync(path.join(ROOT, "daikou-seikyu.html"), "utf8");

function kansuuNoOwari(src, start) {
  const b = src.indexOf("{", start);
  let d = 0;
  for (let i = b; i < src.length; i++) {
    if (src[i] === "{") d++;
    else if (src[i] === "}") {
      d--;
      if (d === 0) return i + 1;
    }
  }
  throw new Error("閉じが 無い");
}
function kansuuNoJi(name) {
  const re = new RegExp("(async )?function " + name + "\\(");
  const m = re.exec(HTML);
  expect(m, name + " が daikou-seikyu.html に 無い").not.toBeNull();
  return HTML.slice(m.index, kansuuNoOwari(HTML, m.index));
}

const HAJIME = HTML.indexOf("var TE_GYOU_MATSU_MS");
const OWARI = kansuuNoOwari(HTML, HTML.indexOf("function _teGyouKotae("));

function tsukuru({ rpc, tok = "t", kagiOk = true, matsu } = {}) {
  let src = HTML.slice(HAJIME, OWARI);
  expect(HAJIME).toBeGreaterThan(-1);
  if (matsu != null)
    src = src.replace(/var TE_GYOU_MATSU_MS = \d+;/, "var TE_GYOU_MATSU_MS = " + matsu + ";");
  const kiroku = {};
  const yobi = [];
  const SB =
    rpc === null
      ? null
      : {
          auth: {
            getSession: async () => ({ data: { session: tok ? { access_token: tok } : null } }),
          },
          rpc: (name, args) => {
            yobi.push({ name, args });
            return rpc(name, args);
          },
        };
  const env = {
    SB,
    kagiMon: () => kagiOk,
    kagiKireta: () => {},
    LOGGED_IN_ID: "u1",
    mdShort: (iso) => String(iso).slice(5).replace("-", "/"),
    _dkFixKiroku: () => JSON.parse(JSON.stringify(kiroku)),
    _dkFixKaku: (m) => {
      Object.keys(kiroku).forEach((k) => delete kiroku[k]);
      Object.assign(kiroku, m);
    },
    _dkFixObi: () => {},
    window: { console: { warn: () => {} } },
    console: { warn: () => {} },
  };
  const names = Object.keys(env);
  const f = new Function(
    ...names,
    src + "; return { _teGyouKa, _teKagi, _teKuraMae, _teGyouHazusu, _teGyouYomu, _teChushaJi };"
  );
  const o = f(...names.map((n) => env[n]));
  return { ...o, kiroku, yobi };
}
const obi = (k) => Object.values(k);

describe("駐車場代の 行（6番 2026-12-14・立替＝事務所の 請求書の 額に 入らない）", () => {
  const { _teGyouKa, _teKuraMae, _teChushaJi } = tsukuru({ rpc: async () => ({}) });
  it("行き先が 駐車場代 ちょうど（半角空白だけ 外す＝倉庫の btrim と 同じ）", () => {
    expect(_teChushaJi("駐車場代")).toBe(true);
    expect(_teChushaJi(" 駐車場代 ")).toBe(true);
    expect(_teChushaJi("\u3000駐車場代")).toBe(false);
    expect(_teChushaJi("駐車代")).toBe(false);
    expect(_teChushaJi(null)).toBe(false);
  });
  it("駐車場代の 車つきの 行は 手の 行と しない＝足す・消す・戻すで 外さない", () => {
    expect(_teGyouKa({ dk_car: "1466", 行き先: "駐車場代" })).toBe(false);
    expect(_teGyouKa({ dk_car: "1466", 行き先: "博多駅" })).toBe(true);
  });
  it("前が 駐車場代の 行は 前の 車×日を 渡さない", () => {
    expect(
      _teKuraMae({ date: "2026-12-08", destination: "駐車場代", extra: { dk_car: "1466" } })
    ).toBeNull();
    expect(
      _teKuraMae({ date: "2026-12-08", destination: "博多駅", extra: { dk_car: "1466" } })
    ).toEqual({
      car: "1466",
      date: "2026-12-08",
    });
  });
  it("保存は 行き先で 駐車場代か 否かが 変わった 時も 外しに 行く", () => {
    const dir = path.join(ROOT, "seikyu-src");
    const f = fs
      .readdirSync(dir)
      .filter((n) => /\.js$/.test(n))
      .map((n) => fs.readFileSync(path.join(dir, n), "utf8"))
      .join("\n");
    expect(f).toMatch(/_teChushaJi\(kura\.destination\) !== _teChushaJi\(ato && ato\.行き先\)/);
    expect(f).toMatch(
      /kaeta\.金額 \|\| kaeta\.日付 \|\| carKaeta \|\| modoshita \|\| teChushaKaeta/
    );
  });
});

describe("手の 行の 見分け", () => {
  const { _teGyouKa, _teKuraMae } = tsukuru({ rpc: async () => ({}) });
  it("dk_car 在り・dk_source/dk_ref 無し だけ", () => {
    expect(_teGyouKa({ dk_car: "1466" })).toBe(true);
    expect(_teGyouKa({ dk_car: "  " })).toBe(false);
    expect(_teGyouKa({})).toBe(false);
    expect(_teGyouKa({ dk_car: "1466", dk_source: "daikome" })).toBe(false);
    expect(_teGyouKa({ dk_car: "1466", dk_ref: "d:1:2" })).toBe(false);
  });
  it("前の 車×日は 倉庫の 生の 行（extra・date）から", () => {
    expect(_teKuraMae({ date: "2026-12-08", extra: { dk_car: " 1466 " } })).toEqual({
      car: "1466",
      date: "2026-12-08",
    });
    expect(_teKuraMae({ date: "2026-12-08", extra: {} })).toBeNull();
    expect(_teKuraMae({ date: null, extra: { dk_car: "1466" } })).toBeNull();
    expect(_teKuraMae({ date: "2026-12-08", extra: { dk_car: "1466", dk_ref: "x" } })).toBeNull();
  });
});

describe("rpc の 呼び と 受け口", () => {
  it("呼ぶ 形＝dk_te_gyou_hazusu(p_ids, p_mae)", async () => {
    const t = tsukuru({ rpc: async () => ({ data: { ok: true, n: 0, n0: 0 }, error: null }) });
    await t._teGyouHazusu(
      ["a"],
      [{ car: "1466", date: "2026-12-07" }],
      [{ car: "1466", date: "2026-12-08" }]
    );
    expect(t.yobi).toEqual([
      {
        name: "dk_te_gyou_hazusu",
        args: { p_ids: ["a"], p_mae: [{ car: "1466", date: "2026-12-07" }] },
      },
    ]);
  });
  it("ok:true n:0（結べない・打っていない）＝帯を 出さない", async () => {
    const t = tsukuru({ rpc: async () => ({ data: { ok: true, n: 0, n0: 0 }, error: null }) });
    await t._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
    expect(obi(t.kiroku)).toHaveLength(0);
  });
  it("外した＝11-15 の 知らせ（件数・0 は 字で 分ける）・車と 日を 名指し", async () => {
    const t = tsukuru({ rpc: async () => ({ data: { ok: true, n: 2, n0: 1 }, error: null }) });
    await t._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
    const b = obi(t.kiroku);
    expect(b).toHaveLength(1);
    expect(b[0].shirase).toBe(true);
    expect(b[0].na).toBe("1466 12/08");
    expect(b[0].ji).toContain("外しました（2件・うち 請求書なし（0）と 打っていた 1件）");
    expect(b[0].ji).toContain("運転手から 受け取る 現金が 変わります");
  });
  for (const [reason, ji] of [
    ["off", "ダイコメの 会社が 止まっています"],
    ["no_company", "ダイコメの 会社が 見つかりません"],
    ["error", "何も 変わっていません"],
    ["old_name", "車の名前が変わっています。請求書アプリを開き直して車を選び直してください"],
    ["nazo", "分からない 返事"],
  ]) {
    it("ok:false " + reason + " ＝帯（失敗の 色）", async () => {
      const t = tsukuru({ rpc: async () => ({ data: { ok: false, reason }, error: null }) });
      const y = await t._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
      expect(y.dame).toBe(true);
      const b = obi(t.kiroku);
      expect(b).toHaveLength(1);
      expect(b[0].shirase).toBe(false);
      expect(b[0].ji).toContain(ji);
    });
  }
  it("知らない 形（ok が 無い・data 空）は 成功に しない", async () => {
    const t = tsukuru({ rpc: async () => ({ data: null, error: null }) });
    const y = await t._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
    expect(y.dame).toBe(true);
    expect(obi(t.kiroku)).toHaveLength(1);
  });
  it("倉庫の 失敗・投げた・返事が 来ない＝届いたか 分からない 帯", async () => {
    for (const rpc of [
      async () => ({ data: null, error: { message: "x" } }),
      async () => {
        throw new Error("net");
      },
      () => new Promise(() => {}),
    ]) {
      const t = tsukuru({ rpc, matsu: 20 });
      await t._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
      const b = obi(t.kiroku);
      expect(b).toHaveLength(1);
      expect(b[0].ji).toContain("届いたか 分かりません");
    }
  });
  it("ログインが 無い・部品が 無い＝呼ばずに 帯", async () => {
    const t1 = tsukuru({ rpc: async () => ({ data: { ok: true, n: 0 } }), tok: null });
    await t1._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
    expect(t1.yobi).toHaveLength(0);
    expect(obi(t1.kiroku)[0].ji).toContain("ログインが 切れていました");
    const t2 = tsukuru({ rpc: null });
    await t2._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
    expect(obi(t2.kiroku)[0].ji).toContain("画面の 部品が 読めません");
  });
  it("呼び 1回に 帯 1本（2回 失敗＝2本・行の id を 鍵に しない）", async () => {
    const t = tsukuru({ rpc: async () => ({ data: { ok: false, reason: "error" }, error: null }) });
    await t._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
    await t._teGyouHazusu(["a"], [], [{ car: "1466", date: "2026-12-08" }]);
    expect(Object.keys(t.kiroku)).toHaveLength(2);
    expect(Object.keys(t.kiroku).every((k) => k.startsWith("te:"))).toBe(true);
  });
  it("前と 今の 車×日を 両方 名指し（同じ 物は 1つ）", async () => {
    const t = tsukuru({ rpc: async () => ({ data: { ok: false, reason: "error" }, error: null }) });
    await t._teGyouHazusu(
      ["a"],
      [{ car: "1466", date: "2026-12-07" }],
      [
        { car: "1466", date: "2026-12-08" },
        { car: "1466", date: "2026-12-07" },
      ]
    );
    expect(obi(t.kiroku)[0].na).toBe("1466 12/08・1466 12/07");
  });
});

describe("呼ぶ 所 3つ（足す・直す・消す）", () => {
  it("足す：倉庫へ 入れた 後・手の 行だけ・p_mae は 空", () => {
    const s = kansuuNoJi("saveEntriesHontai");
    const ins = s.indexOf('from("meisai").insert');
    const yobu = s.indexOf("_teGyouHazusu(");
    expect(ins).toBeGreaterThan(-1);
    expect(yobu).toBeGreaterThan(ins);
    expect(s).toMatch(/recs\.filter\(function \(x\) \{\s*return x\.id && _teGyouKa\(x\);/);
  });
  it("直す：保存の 後・金額/日付/車/戻す の 時だけ・前は 倉庫の 値（kura）・戻した 行は 前を 渡さない", () => {
    const s = kansuuNoJi("_saveEditHontai");
    const upd = s.indexOf('from("meisai").update(upd)');
    const yobu = s.indexOf("_teGyouHazusu(");
    expect(upd).toBeGreaterThan(-1);
    expect(yobu).toBeGreaterThan(upd);
    expect(s).toContain(
      "if (!dkGyou && (kaeta.金額 || kaeta.日付 || carKaeta || modoshita || teChushaKaeta))"
    ); // 6番 駐車場代か否かの変化も
    expect(s).toContain("var teMae = modoshita ? null : _teKuraMae(kura);");
  });
  it("消す：消した 後・消す 前の 姿で 手の 行か 決める", () => {
    const s = kansuuNoJi("deleteRow");
    const kesu = s.indexOf("deleted_at: new Date().toISOString()");
    const mi = s.indexOf("_teGyouKa(x)");
    const yobu = s.indexOf("_teGyouHazusu(");
    expect(mi).toBeGreaterThan(-1);
    expect(mi).toBeLessThan(kesu);
    expect(yobu).toBeGreaterThan(kesu);
  });
});
