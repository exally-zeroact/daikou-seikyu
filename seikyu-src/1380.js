      function _dkFixNa(ato) {
        return [
          ato.日付 || "",
          ato.会社名 || "",
          ato.金額 === "" || ato.金額 == null ? "" : "¥" + Number(ato.金額).toLocaleString(),
        ]
          .filter(Boolean)
          .join(" ");
      }
      function _dkFixObi() {
        var box = document.getElementById("dkFixObi");
        if (!box) return;
        var m = _dkFixKiroku();
        var ids = Object.keys(m);
        box.innerHTML = ids
          .map(function (id) {
            var x = m[id] || {};
            return (
              '<div class="dkfix-obi' +
              (x.shirase ? " dkfix-shirase" : "") +
              '" data-dkfix="' +
              esc(id) +
              '"><div class="dkfix-na">' +
              esc(x.na || "") +
              '</div><div class="dkfix-ji">' +
              esc(x.ji || "") +
              "</div>" +
              (x.okuru
                ? '<button class="btn btn-sm dkfix-okuru" data-dkfix-okuru="' +
                  esc(id) +
                  '"' +
                  (_dkFixOkuruChu[id] ? " disabled" : "") + // 送り中は 描き直しても 押せない
                  ">もう一度 事務所へ 送る</button>"
                : "") +
              '<button class="dkfix-x" data-dkfix-x="' +
              esc(id) +
              '" aria-label="閉じる">×</button></div>'
            );
          })
          .join("");
        Array.prototype.forEach.call(box.querySelectorAll("[data-dkfix-x]"), function (b) {
          b.onclick = function () {
            var m2 = _dkFixKiroku();
            delete m2[b.getAttribute("data-dkfix-x")];
            _dkFixKaku(m2);
            _dkFixObi();
          };
        });
        Array.prototype.forEach.call(box.querySelectorAll("[data-dkfix-okuru]"), function (b) {
          b.onclick = function () {
            var id2 = b.getAttribute("data-dkfix-okuru");
            var r2 = DB.filter(function (x) {
              return x.id === id2;
            })[0];
            if (!r2) {
              toast("この 行は もう 一覧に 在りません。× で 閉じてください。");
              return;
            }
            b.disabled = true;
            _dkFixOkuru(r2);
          };
        });
      }
      async function deleteRow(id) {
        // 手で 足した 車つきの 行か（消す 前の 姿で 決める・TEGYOU）
        var teGyou =
          DB.filter(function (x) {
            return x.id === id && _teGyouKa(x);
          })[0] || null;
        // ソフト削除（deleted_atを立てる＝後で復活可能）
        var d = await SB.from("meisai")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", id);
        if (d.error) {
          cloudErr("明細削除", d.error);
          return;
        }
        DB = DB.filter(function (x) {
          return x.id !== id;
        });
        // 消した 行の 帯は 消す（押しても 何も 起きない 帯を 残さない）2026-10-14
        var mDk = _dkFixKiroku();
        if (mDk[id]) {
          delete mDk[id];
          _dkFixKaku(mDk);
        }
        closeModal();
        renderList();
        updatePayBadge();
        toast("削除しました");
        if (teGyou) _teGyouHazusu([id], [], [_teKagi(teGyou)]);
      }
      // ★手で 足した 車つきの 行 → 事務所の 車ごとの 請求書★ 2026-12-13 TEGYOU v5.1（2歩目）
      //   司さん「代行請求書アプリの方を編集してもダイコメの事務所の方に反映されんど」。
      //   手の 行（dk_source・dk_ref 無し・dk_car 在り）を 足す・直す（金額/日付/車・戻す）・消す 時、保存が 済んだ 後に
      //   倉庫の rpc dk_te_gyou_hazusu を 呼び、その 車×日に 事務所が 入力で 打っていた 請求書の 額（seikyu_yen）を
      //   外す（最後に 直した 方が 勝つ）。結べる 業務が 無い・打っていない＝{ok:true,n:0}＝何も 出さない。
      //   ★黙らない★ 失敗は 全部 1つの 受け口（_teGyouKotae）で 読み、一覧の 頭に 1回の 呼びにつき 帯 1本
      //   （行の id に 結ばない＝行を 消しても 帯は 残る・読み込み直しても 残る・× で 閉じる）。
      var TE_GYOU_MATSU_MS = 20000;
      // ★駐車場代の 行か★（6番 2026-12-14・倉庫の daikome.dk_chusha と 同じ 決まり）
      //   司さん「建て替えて客に後から請求するから売上から引く必要はないやろ」＝立替＝事務所の 請求書の 額に 入らない。
      //   行き先が「駐車場代」ちょうど（前後の ★半角空白だけ★ 外す＝PG の btrim と 同じ。JS の trim は 全角も 外すので 使わない）
      function _teChushaJi(dest) {
        return String(dest == null ? "" : dest).replace(/^ +| +$/g, "") === "駐車場代";
      }
      function _teGyouKa(row) {
        return !!(
          row &&
          !row.dk_source &&
          !row.dk_ref &&
          String(row.dk_car == null ? "" : row.dk_car).trim() !== "" &&
          !_teChushaJi(row.行き先) // 駐車場代の 行は 請求書の 額に 入らない＝外さない（6番）
        );
      }
      // 帯に 出す 車×日（倉庫の 値 または 手元の 行）
      function _teKagi(row) {
        return {
          car: String(row.dk_car == null ? "" : row.dk_car).trim(),
          date: String(row.日付 || "").slice(0, 10),
        };
      }
      // 倉庫の 生の 行（extra）から 前の 車×日（p_mae）を 取る＝手元の 一覧の 値は 使わない（v5.1 X2）
      function _teKuraMae(kura) {
        var ex = kura && kura.extra && typeof kura.extra === "object" ? kura.extra : {};
        if (ex.dk_source || ex.dk_ref) return null;
        if (_teChushaJi(kura.destination)) return null; // 前が 駐車場代＝前の 車×日の 請求書の 額に 入っていなかった（6番）
        var car = String(ex.dk_car == null ? "" : ex.dk_car).trim();
        var date = String(kura.date || "").slice(0, 10);
        if (!car || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
        return { car: car, date: date };
      }
      function _teGyouNa(kagi) {
        var mita = {};
        return kagi
          .filter(function (k) {
            if (!k || !k.car) return false;
            var s = k.car + "|" + k.date;
            if (mita[s]) return false;
            mita[s] = true;
            return true;
          })
          .map(function (k) {
            return k.car + " " + (k.date ? mdShort(k.date) : "");
          })
          .join("・");
      }
      var _teGyouBan = 0;
      async function _teGyouHazusu(ids, mae, kagi) {
        var na = _teGyouNa((kagi || []).concat(mae || []));
        var yobi = "te:" + Date.now() + ":" + (_teGyouBan += 1); // 呼び 1回に 帯 1本
        try {
          if (!SB || typeof SB.rpc !== "function") return _teGyouKotae(yobi, na, { kind: "buhin" });
          var ses = await SB.auth.getSession(); // 鍵は 毎回 取り直す
          var tok = ses && ses.data && ses.data.session && ses.data.session.access_token;
          if (!tok || !kagiMon(tok)) {
            if (!tok && LOGGED_IN_ID) kagiKireta();
            return _teGyouKotae(yobi, na, { kind: "login" });
          }
          var ctl = typeof AbortController === "function" ? new AbortController() : null;
          var q = SB.rpc("dk_te_gyou_hazusu", { p_ids: ids, p_mae: mae || [] });
          if (ctl && q && typeof q.abortSignal === "function") q = q.abortSignal(ctl.signal);
          var tm;
          var r = await Promise.race([
            Promise.resolve(q),
            new Promise(function (res) {
              tm = setTimeout(function () {
                if (ctl) ctl.abort();
                res({ _matta: true });
              }, TE_GYOU_MATSU_MS);
            }),
          ]);
          clearTimeout(tm);
          if (!r || r._matta) return _teGyouKotae(yobi, na, { kind: "todoku" });
          if (r.error) return _teGyouKotae(yobi, na, { kind: "todoku", err: r.error.message });
          return _teGyouKotae(yobi, na, { kind: "henji", j: r.data });
        } catch (e) {
          return _teGyouKotae(yobi, na, { kind: "todoku", err: e && e.message });
        }
      }
      // ★受け口★ 成功は j.ok===true の 時だけ（知らない 形は 全部 失敗の 側）
      function _teGyouYomu(k) {
        var KAKUNIN =
          "この 車・日に 事務所が 請求書の 額を 打っていたら、ダイコメの「入力」で 請求書の 欄を 確かめてください。";
        var HAZUSENU = "事務所が 入力の 画面で 打っていた 請求書の 額を 外せませんでした";
        if (k.kind === "buhin")
          return {
            dame: true,
            ji:
              HAZUSENU + "（画面の 部品が 読めません）。画面を 読み込み直してください。" + KAKUNIN,
          };
        if (k.kind === "login")
          return {
            dame: true,
            ji: HAZUSENU + "（ログインが 切れていました）。ログインし直してください。" + KAKUNIN,
          };
        if (k.kind === "todoku")
          return {
            dame: true,
            ji:
              "事務所に 届いたか 分かりません（通信が 切れたか 返事が 来ませんでした）。" + KAKUNIN,
          };
        var j = k.j && typeof k.j === "object" ? k.j : null;
        var r = j && typeof j.reason === "string" ? j.reason : "";
        var n = Number(j && j.n) || 0;
        var n0 = Number(j && j.n0) || 0;
        if (j && j.ok === true) return { dame: false, n: n, n0: n0 };
        if (r === "old_name")
          return {
            dame: true,
            n: n,
            n0: n0,
            ji: "車の名前が変わっています。請求書アプリを開き直して車を選び直してください",
          };
        if (r === "off")
          return { dame: true, ji: HAZUSENU + "（ダイコメの 会社が 止まっています）。" + KAKUNIN };
        if (r === "no_company" || r === "no_user")
          return { dame: true, ji: HAZUSENU + "（ダイコメの 会社が 見つかりません）。" + KAKUNIN };
        if (r === "error")
          return {
            dame: true,
            ji: HAZUSENU + "（事務所で 失敗しました・何も 変わっていません）。" + KAKUNIN,
          };
        return { dame: true, ji: "事務所から 分からない 返事が 来ました。" + KAKUNIN };
      }
      function _teGyouKotae(yobi, na, k) {
        var y = _teGyouYomu(k);
        var ji = [];
        // 外した 時は 知らせる（11-15 司さん：黙って 現金を 変えない・0＝請求書なし は 字で 分ける）
        if (y.n > 0)
          ji.push(
            "事務所が 入力の 画面で 打っていた 請求書の 額を、この 直しで 外しました（" +
              y.n +
              "件" +
              (y.n0 > 0 ? "・うち 請求書なし（0）と 打っていた " + y.n0 + "件" : "") +
              "）。入力の 画面の 請求書の 欄は この 車・日の 明細の 合計に なり、運転手から 受け取る 現金が 変わります。"
          );
        if (y.dame) ji.push(y.ji);
        if (!ji.length) return y;
        var m = _dkFixKiroku();
        m[yobi] = {
          shirase: !y.dame,
          ji: ji.join(""),
          na: na,
          at: new Date().toISOString(),
        };
        _dkFixKaku(m);
        _dkFixObi();
        if (y.dame && window.console && console.warn)
          console.warn("[dk_te_gyou_hazusu]", na, k && k.kind, k && k.j && k.j.reason, k && k.err);
        return y;
      }

      /* ===================================================================
      会社マスタ（チェック / ドラッグ / 幅）
      =================================================================== */
