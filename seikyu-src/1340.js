      // ★YOMINAOSHI★ 2026-12-19 画面に 戻ったら 明細を 倉庫から 読み直す（紙 reports/seikyu_yominaoshi_v2.md）
      //   事務所が 12/18 の 行を 1900→1800 に 直したのに、開いた ままの 画面は 1900 の ままだった
      //   （読むのは ログインと 請求書を 出す 前だけ）。
      //   ★出す 流れ・開いた 窓・編集の 保存の 間は DB を 替えない★（出す 前の 見張りの 前後が 同じに なる・
      //   窓の「別の 画面で 直されて いました」と［全額］が 古い 額の 窓と ずれる＝設計前 対立役 止1〜4）。
      //   替えられ なかった 分は 流れの 終わり・窓を 閉じた 時・3秒後に 読む（止7）。
      var _appReady = false; // startApp の 読み込みが 通った 後だけ 真
      var _hakkoChu = 0; // 請求書を 出す 流れの 中（exportInvoicePDF・previewInvoiceFromPay）
      var _ynMachi = false; // 待たせた 読み直しが 在る
      var _ynHajime = 0; // 前の 読み直しの 始め
      var _ynHashiri = false;
      var _ynGen = 0;
      var _ynYomenai = false; // 読めないを 知らせた（続く 間は 1回）
      var _ynSaiTm = null;
      function _ynHokaChu() {
        var ov = document.getElementById("modalOv");
        return (
          _hakkoChu > 0 ||
          !!(ov && ov.classList.contains("open")) ||
          Object.keys(_saveEditChu).length > 0
        );
      }
      function _ynSig() {
        return meisaiZureList(DB)
          .map(function (x) {
            return x.id + "\u0001" + x.sig;
          })
          .join("\u0002");
      }
      // ★他の 知らせ（保存の「別の 画面で 直されて いました」等）を 上書き しない★＝消えてから 出す
      function _ynShirase(msg, ms, n) {
        var t = document.getElementById("toast");
        if (t && t.classList.contains("show") && (n || 0) < 20) {
          setTimeout(function () {
            _ynShirase(msg, ms, (n || 0) + 1);
          }, 800);
          return;
        }
        toast(msg, ms);
      }
      function _ynMachiTokeru() {
        if (_ynMachi && !_ynHokaChu()) yominaoshiMado(true);
      }
      async function yominaoshiMado(force) {
        if (!LOGGED_IN_ID || !_appReady || !SB) return;
        var ima = Date.now();
        if (_ynHashiri && ima - _ynHajime < 20000) {
          _ynMachi = true;
          return;
        }
        if (_ynHokaChu()) {
          _ynMachi = true;
          return;
        }
        if (!force && ima - _ynHajime < 5000) return;
        _ynMachi = false;
        _ynHashiri = true;
        _ynHajime = ima;
        var gen = (_ynGen += 1);
        try {
          if (_entrySavingP) {
            try {
              await _entrySavingP;
            } catch (_) {}
          }
          var A = CURRENT_ACCOUNT;
          var S = _ynSig();
          var m;
          try {
            m = await kuraMeisaiYomu();
          } catch (e) {
            m = { error: e };
          }
          // ★ここから await 無し★（判じてから 替える 間に 手元の 書きが 入らない）
          if (gen !== _ynGen || A !== CURRENT_ACCOUNT || !LOGGED_IN_ID || !_appReady) return;
          if (m.error) {
            if (!_ynYomenai) {
              _ynYomenai = true;
              _ynShirase("最新の 明細を 読めませんでした（表は 前の まま）", 5000);
            }
            return;
          }
          _ynYomenai = false;
          if (_ynHokaChu()) {
            _ynMachi = true;
            return;
          }
          if (_ynSig() !== S) {
            // 読む 間に 手元で 保存・消し・会社名の 変更＝古い 読みで 後戻り させない。3秒後に 読み直す
            clearTimeout(_ynSaiTm);
            _ynSaiTm = setTimeout(function () {
              yominaoshiMado(true);
            }, 3000);
            return;
          }
          var zm = Nijuu.zureKazoeru(meisaiZureList(DB), meisaiZureList(m.db));
          if (!zm.zenbu) return;
          DB = m.db;
          naoshiYomu();
          [
            refreshMonthSelect,
            renderList,
            renderPayments,
            updatePayBadge,
            renderModose,
            renderReport,
          ].forEach(function (f) {
            try {
              f();
            } catch (e) {
              console.warn("yominaoshi redraw", e);
            }
          });
          try {
            generateInvoices(true);
          } catch (e) {
            console.warn("yominaoshi redraw", e);
          }
          _ynShirase(
            "最新の 明細に しました（足す " +
              zm.tasu +
              "・直す " +
              (zm.naoru + zm.kasanaru) +
              "・消す " +
              zm.kieru +
              "）",
            4000
          );
        } finally {
          if (gen === _ynGen) {
            _ynHashiri = false;
            // 走り中に 来た 引き金＝終わった 後に 1回 読む（対立役 任意3）
            if (_ynMachi) setTimeout(_ynMachiTokeru, 0);
          }
        }
      }
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") yominaoshiMado(false);
      });
      window.addEventListener("focus", function () {
        yominaoshiMado(false);
      });

      /* ===================================================================
      一覧 / 修正
      =================================================================== */
      // 期間プルダウンを最新化（「全期間」＋データのある月だけ）
      function refreshMonthSelect() {
        var sel = document.getElementById("listMonth");
        if (!sel) return;
        var keep = sel.value;
        var present = {};
        DB.forEach(function (r) {
          if (r.account_id === CURRENT_ACCOUNT && r.日付) present[r.日付.slice(0, 7)] = true;
        });
        var months = Object.keys(present).sort().reverse();
        sel.innerHTML =
          '<option value="">全期間</option>' +
          months
            .map(function (m) {
              var p = m.split("-");
              return (
                '<option value="' + m + '">' + Number(p[0]) + "年" + Number(p[1]) + "月</option>"
              );
            })
            .join("");
        if (months.indexOf(keep) >= 0 || keep === "") sel.value = keep;
      }
      // ★車ごとに分けて 早い順に並べる為の小道具★ 2026-08-25
      //   決まりは ★エンジン1本★（請求書の明細も 同じ物で並べる）。
      //   ここで書き直すと ★一覧と請求書で並びが食い違う★ので 呼ぶだけにする。
      function carNoOf(r) {
        return MeisaiEngine.utils.carNoOf(r);
      }
      function seqOf(r) {
        return MeisaiEngine.utils.seqOf(r);
      }
      function carLabelOf(r) {
        return r && r.dk_car ? String(r.dk_car) : "";
      }
      function renderList() {
        _dkFixObi(); // 事務所へ 戻せなかった 行の 知らせ（読み込み直しても 出す）2026-10-14
        refreshCompanySelects();
        refreshMonthSelect();
        var co = document.getElementById("listCompany").value;
        var mo = document.getElementById("listMonth").value;
        var rows = DB.filter(function (r) {
          if (r.account_id !== CURRENT_ACCOUNT) return false;
          if (co && r.会社名 !== co) return false;
          if (mo && !inMonth(r.日付, mo)) return false;
          return true;
        }).sort(function (a, b) {
          // ★2026-08-25 司さん「一覧の並びも 上から車ごとに分けて 早い順で並べて」★
          //   ★日の順は 今まで通り。1文字も触っていない★（司さん「古い日は今まで通りでええ」）。
          //   足したのは ★同じ日の中★＝ ★車ごと（事務所で決めた並び順）★、
          //   車の中は ★早い順★（メーターの何本目→無ければ 入れた順）。
          //   ★手で入れた分は 車が無いので 車の後ろにまとめる★（消さない）。
          var d = (b.日付 || "").localeCompare(a.日付 || "");
          if (d !== 0) return d;
          return MeisaiEngine.utils.compareInDay(a, b);
        });
        var box = document.getElementById("listBody");
        var sumEl = document.getElementById("listSum");
        // ★④頭に「◯件／合計 ¥◯」★（絞り込むと数え直る＝今 見えている物の数）
        var grand = rows.reduce(function (t, r) {
          return t + (Number(r.金額) || 0);
        }, 0);
        if (sumEl)
          sumEl.innerHTML =
            '<span><span class="n">' +
            rows.length +
            "件</span>" +
            (co || mo ? "（絞り込み中）" : "") +
            '</span><span>合計 <span class="v">' +
            esc(yen(grand)) +
            "</span></span>";
        naoshiTadashiNuru(); // 直しの 履歴（⑦）の 但し書き
        if (!rows.length) {
          box.innerHTML = '<div class="li-empty">明細がありません</div>';
          return;
        }
        // ★⑤日ごとにまとめる（同じ日付を何度も読ませない）＋その日の合計★
        var days = [];
        var byDay = {};
        rows.forEach(function (r) {
          var k = r.日付 || "";
          if (!byDay[k]) {
            byDay[k] = [];
            days.push(k);
          }
          byDay[k].push(r);
        });
        var WD = ["日", "月", "火", "水", "木", "金", "土"];
        box.innerHTML = days
          .map(function (k) {
            var list = byDay[k];
            var dsum = list.reduce(function (t, r) {
              return t + (Number(r.金額) || 0);
            }, 0);
            var head;
            if (k) {
              var p = k.split("-");
              var wd = WD[new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay()];
              head =
                '<div class="li-day"><span class="d">' +
                esc(mdShort(k)) +
                "（" +
                wd +
                '）</span><span class="s">' +
                list.length +
                "件 " +
                esc(yen(dsum)) +
                "</span></div>";
            } else {
              head =
                '<div class="li-day"><span class="d">⚠️日付なし</span><span class="s">' +
                list.length +
                "件 " +
                esc(yen(dsum)) +
                "</span></div>";
            }
            // ★車の見出しは 日ごとに出し直す★（2026-08-25 司さん）
            var lastCar = null;
            return (
              head +
              list
                .map(function (r) {
                  // ★車が変わったら 見出しを1本 はさむ★（手で入れた分は「手で入れた分」）
                  var carNow = carLabelOf(r);
                  var carHead = "";
                  if (carNow !== lastCar) {
                    lastCar = carNow;
                    carHead =
                      '<div class="li-car">' +
                      esc(carNow ? "車 " + carNow : "手で入れた分") +
                      "</div>";
                  }
                  // ★②会社名が主役・行き先は副★（前は逆だった＝探す物が一番 薄かった）
                  var co2 = r.会社名 + (r.備考 ? "・" + r.備考 : "");
                  // ★直しの 履歴（⑦）★ 運転手が 最後に 直した 行は 赤（司さん 10-21）
                  var _nl = NAOSHI.joutai === "ok" ? NAOSHI.meisai[String(r.id)] : null;
                  var _aka = !!(_nl && window.NaoshiRireki && NaoshiRireki.akaKa(_nl));
                  return (
                    carHead +
                    '<div class="list-swipe">' +
                    '<div class="swipe-action"><button class="swipe-del" onclick="deleteRow(\'' +
                    r.id +
                    "')\">削除</button></div>" +
                    '<div class="swipe-content"><div class="list-item' +
                    (_aka ? " li-aka" : "") +
                    '" onclick="openEdit(\'' +
                    r.id +
                    "')\">" +
                    '<div class="li-main"><div class="li-meta">' +
                    esc(co2) +
                    '</div><div class="li-dest">' +
                    // ★行き先の文字は エンジン1本から（紙・Excelと同じ物）★ 2026-08-18
                    esc(MeisaiEngine.utils.routeTextOf(r) || "（行き先なし）") +
                    "</div></div>" +
                    '<div class="li-amt">' +
                    yen(r.金額 || 0) +
                    // ★駐車場代（立替）の 印★ 2026-12-14 6番 6c：画面の 一覧だけ（客の 書類の 字は 変えない）
                    (MeisaiEngine.chushaKa(r)
                      ? '<span class="naoshi-fuda" data-chusha="1">立替</span>'
                      : "") +
                    naoshiFudaHtml(_nl) +
                    "</div></div></div></div>"
                  );
                })
                .join("")
            );
          })
          .join("");
        attachSwipeHandlers();
      }
