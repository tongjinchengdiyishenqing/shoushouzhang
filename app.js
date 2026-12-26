/* 长流 —— 应用脚本
 * 纯原生 JS，无框架、无依赖、无网络请求；数据全部落在 localStorage。
 * 路由：hash（#/book 账本、#/entry 记一笔、#/stats 统计、#/assets 资产、#/config 设置）
 */

(function () {
  "use strict";

  /* ================= 兜底：把没接住的异常留下来 =================
     release 版 WebView 不打印 console，页面一旦在 render 里抛异常，
     表现就是"界面卡住不动"——查不到任何线索。这里把最近一次错误写进
     localStorage，设置页「关于」里能看到，排查时不用连电脑。 */
  var ERR_KEY = "sz.lastError.v1";
  function keepError(msg) {
    try {
      localStorage.setItem(ERR_KEY, String(msg || "").slice(0, 400) + " @ " +
        new Date().toLocaleString("zh-CN"));
    } catch (e) {}
  }
  window.addEventListener("error", function (ev) {
    var where = (ev.filename || "").split("/").pop() + ":" + (ev.lineno || 0);
    keepError((ev.message || "script error") + " (" + where + ")");
  });
  window.addEventListener("unhandledrejection", function (ev) {
    var r = ev.reason;
    keepError("promise: " + ((r && (r.message || r)) || "unknown"));
  });

  /* ================= 存储 ================= */

  var STORE_KEY = "sz.book.v5";
  var APP_VERSION = "1.0.0";
  /* 每次发版改这里：设置 → 关于与更新 → 构建 会显示这串，
     用它能一眼确认手机拿到的是不是最新 app.js（省得反复怀疑缓存）。 */
  var BUILD_ID = "20261107-final1";

  var DEFAULTS = {
    wallets: [
      // 初始余额一律 0：新用户从零开始，余额靠记账累出来。
      // 想设起始资金，去「账户」里改这个账户的期初。
      { id: "w_cash", name: "现金", glyph: "👛", opening: 0, color: "#C7912F", tint: "#FBF2E2" },
      { id: "w_pay", name: "移动支付", glyph: "📲", opening: 0, color: "#3E7FB0", tint: "#EAF1F7" },
      { id: "w_bank", name: "储蓄卡", glyph: "🏧", opening: 0, color: "#7B6BA8", tint: "#F0EDF8" },
      { id: "w_fund", name: "投资户", glyph: "📊", opening: 0, color: "#2F7D6E", tint: "#E8F3F0" }
    ],
    tags: [
      { id: "t_food", name: "吃饭", glyph: "🍚", flow: "out", seq: 1, color: "#D9644A", tint: "#FBEBE7" },
      { id: "t_car", name: "出行", glyph: "🚌", flow: "out", seq: 2, color: "#3E7FB0", tint: "#EAF1F7" },
      { id: "t_buy", name: "购物", glyph: "🛍", flow: "out", seq: 3, color: "#D69A2E", tint: "#FBF2E2" },
      { id: "t_home", name: "住", glyph: "🏠", flow: "out", seq: 4, color: "#7B6BA8", tint: "#F0EDF8" },
      { id: "t_fun", name: "玩", glyph: "🎧", flow: "out", seq: 5, color: "#3F8F92", tint: "#E8F3F3" },
      { id: "t_med", name: "看病", glyph: "💊", flow: "out", seq: 6, color: "#C4557A", tint: "#FAECF1" },
      { id: "t_study", name: "学习", glyph: "📕", flow: "out", seq: 7, color: "#2F7D6E", tint: "#E8F3F0" },
      { id: "t_misc", name: "杂项", glyph: "🧩", flow: "out", seq: 8, color: "#6E6E76", tint: "#F1F1F4" },
      { id: "t_pay", name: "工资", glyph: "💼", flow: "in", seq: 1, color: "#2A8F5A", tint: "#E9F5EE" },
      { id: "t_div", name: "股息", glyph: "🌾", flow: "in", seq: 2, color: "#B78B33", tint: "#F9F3E4" },
      { id: "t_int", name: "利息", glyph: "🏛", flow: "in", seq: 3, color: "#45859C", tint: "#EAF2F5" },
      { id: "t_side", name: "外快", glyph: "🛠", flow: "in", seq: 4, color: "#72609C", tint: "#EFEDF7" },
      { id: "t_gift", name: "收礼", glyph: "🧧", flow: "in", seq: 5, color: "#C4557A", tint: "#FAECF1" }
    ],
    entries: [],
    /* 持仓：股数可以是小数（基金），价格一律用整数分 */
    holdings: []
  };

  function seed() {
    /* 生成近 6 个月的示例流水：房租/工资按月固定，吃喝交通按周散落，
       目的是让首页图表和流水看起来是"活的"，而不是只有今天一条。 */
    var out = [];
    var n = 0;
    function add(flow, cents, tagId, walletId, day, memo) {
      n += 1;
      out.push({
        id: "e" + n, flow: flow, cents: cents, tagId: tagId, walletId: walletId,
        day: ymd(day), memo: memo, origin: flow === "in" && tagId === "t_div" ? "dividend" : "manual",
        at: Date.now() - n * 1000
      });
    }
    function d(offsetDays) { return new Date(Date.now() - offsetDays * 86400000); }
    function dayIn(monthOffset, dayOfMonth) {
      var now = new Date();
      return new Date(now.getFullYear(), now.getMonth() - monthOffset, dayOfMonth);
    }

    var foods = ["午饭", "晚饭", "早饭", "外卖", "咖啡"];
    var rides = ["公交", "地铁", "打车"];
    for (var m = 5; m >= 0; m--) {
      // 固定项
      add("out", 320000, "t_home", "w_bank", dayIn(m, 5), "房租");
      add("in", 1200000, "t_pay", "w_bank", dayIn(m, 10), "工资");
      // 吃喝：每月 5~7 笔
      var fcount = 8 + (m % 3);
      for (var i = 0; i < fcount; i++) {
        var amt = [1800, 2600, 3200, 4500, 2200, 6800][i % 6];
        add("out", amt, "t_food", "w_pay", dayIn(m, 3 + i * 4), foods[i % foods.length]);
      }
      // 交通：每月 2~3 笔
      for (var j = 0; j < 3; j++) {
        add("out", [600, 500, 3200][j], "t_car", "w_pay", dayIn(m, 7 + j * 6), rides[j]);
      }
      // 超市 / 聚餐：每月各一笔
      add("out", 22000 + (m % 2) * 6000, "t_buy", "w_pay", dayIn(m, 15), "超市");
      add("out", 15000 + (m % 3) * 5000, "t_food", "w_pay", dayIn(m, 22), "聚餐");
      // 购物 / 娱乐：隔月一笔
      if (m % 2 === 0) add("out", 26800 + m * 1000, "t_buy", "w_pay", dayIn(m, 12), "日用采购");
      if (m % 3 === 0) add("out", 8800, "t_fun", "w_pay", dayIn(m, 18), "电影");
      // 分红：隔两个月到账一次
      if (m % 2 === 0) add("in", 420000 - m * 20000, "t_div", "w_fund", dayIn(m, 20), "股息到账");
      // 每月一次性大额，让月度走势有起伏（真实账本本来就不平）
      if (m === 5) add("out", 120000, "t_buy", "w_bank", dayIn(m, 19), "换季衣物");
      if (m === 3) add("out", 240000, "t_fun", "w_bank", dayIn(m, 21), "短途旅行");
      if (m === 2) add("out", 160000, "t_study", "w_bank", dayIn(m, 16), "线上课程");
      if (m === 1) add("out", 98000, "t_med", "w_bank", dayIn(m, 14), "体检");
    }

    // 本月最近两天补两条"今天"的，让首屏有今天的数据
    add("out", 2800, "t_food", "w_pay", d(0), "午饭");
    add("out", 600, "t_car", "w_pay", d(0), "公交");
    return out;
  }

  var db = null;

  /* 老数据里的分类可能没有 tint/color，按 id 从默认表补齐，别让用户丢数据 */
  function mergeTags(list) {
    if (!list || !list.length) return DEFAULTS.tags.slice();
    return list.map(function (t) {
      var d = DEFAULTS.tags.filter(function (x) { return x.id === t.id; })[0];
      if (!d) return t;
      if (t.color && t.tint) return t;
      t.color = t.color || d.color;
      t.tint = t.tint || d.tint;
      return t;
    });
  }

  function load() {
    var raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    } catch (e) {
      raw = null;
    }
    if (raw && Array.isArray(raw.entries)) {
      db = {
        wallets: raw.wallets && raw.wallets.length ? raw.wallets : DEFAULTS.wallets.slice(),
        tags: mergeTags(raw.tags),
        entries: raw.entries,
        holdings: Array.isArray(raw.holdings) ? raw.holdings : [],
        // 自动识别的学习结果：商户名 → 分类 id，用户改过一次就记住
        autoRules: raw.autoRules && typeof raw.autoRules === "object" ? raw.autoRules : {},
        // 躺平计划：每年投多少 / 目标生活费（测算页存下来的）
        plan: raw.plan && typeof raw.plan === "object" ? raw.plan : null
      };
    } else {
      db = { wallets: DEFAULTS.wallets.slice(), tags: DEFAULTS.tags.slice(), entries: seed(), holdings: [], autoRules: {} };
      save();
    }
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(db));
    } catch (e) {
      /* 存储满了就静默失败，不影响使用 */
    }
    // 本地保存完就排一次云同步（没开同步时内部直接跳过）
    scheduleSync();
  }

  /* ================= 云同步（匿名账号 + 端到端加密） =================
     设计：打开就能用，不强制注册。首次开同步时静默建一个匿名账号，
     拿到 12 位同步码；换设备输码即可接管。
     加密在浏览器里做完再上传，后端只存密文——没有同步码谁也解不开。
     同步码 = 账号凭证 + 加密密钥的人类可读编码，别截图外传。 */

  var AUTH_KEY = "sz.auth.v1";
  /* 这台设备上的账本属于哪个账号。
     用户注销后换个号（或同名重注册）回来，如果本机旧账本还在，
     登录时的自动同步会把它推给新账号 —— 表现就是「注销重注册，老数据又回来了」。
     有了归属标记，登录时一看不是同一个号就先把本机清空，再走同步。 */
  var OWNER_KEY = "sz.owner.v1";

  function readOwner() {
    try { return localStorage.getItem(OWNER_KEY) || ""; } catch (e) { return ""; }
  }
  function writeOwner(id) {
    try { localStorage.setItem(OWNER_KEY, String(id || "")); } catch (e) {}
  }
  function dropOwner() {
    try { localStorage.removeItem(OWNER_KEY); } catch (e) {}
  }

  /* 本机账本不属于当前账号时，先"挪到一边"再同步。
     为什么不直接丢：那是用户真金白银记的账，一句提示就删掉是最不负责任的做法。
     为什么不直接推：推上去就是"新账号凭空多出一堆旧数据"，另一台设备再一看就全乱了。
     所以暂存：登录后云端说了算，本机这份等用户自己决定「并入 / 导出 / 丢弃」。 */
  var ORPHAN_KEY = "sz.orphan.v1";

  function readOrphan() {
    try { return JSON.parse(localStorage.getItem(ORPHAN_KEY) || "null"); } catch (e) { return null; }
  }
  function parkLocalBook(reason) {
    var n = (db.entries || []).length;
    var h = (db.holdings || []).length;
    if (!n && !h) { clearLocalBook(); return 0; }
    try {
      localStorage.setItem(ORPHAN_KEY, JSON.stringify({
        at: Date.now(), owner: readOwner() || "", reason: reason || "",
        entries: n, holdings: h, db: db
      }));
    } catch (e) {}
    clearLocalBook();
    return n;
  }
  function dropOrphan() {
    try { localStorage.removeItem(ORPHAN_KEY); } catch (e) {}
  }
  function mergeOrphan() {
    var o = readOrphan();
    if (!o || !o.db) { toast("没有暂存的账本"); return; }
    var before = db.entries.length;
    db = mergeDb(db, o.db);
    save();
    dropOrphan();
    render();
    toast("已并入 " + (db.entries.length - before) + " 条");
    syncPush().catch(function () {});
  }
  function exportOrphan() {
    var o = readOrphan();
    if (!o || !o.db) { toast("没有暂存的账本"); return; }
    var blob = new Blob([JSON.stringify(o.db, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "长流-暂存-" + ymd(new Date()) + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast("已导出");
  }
  /* 接口地址：默认官方后端；想接自建服务器或本地联调，
     把 localStorage['sz.apiBase.v1'] 设成自己的 /api/v1 地址就行 */
  var AUTH_API = (function () {
    try {
      var o = localStorage.getItem("sz.apiBase.v1");
      if (o) return String(o).replace(/\/+$/, "");
    } catch (e) {}
    return "https://v.yutiqu.eu.cc/api/v1";
  })();
  var SYNC_DEBOUNCE = 3000;

  function loadAuth() {
    try { return JSON.parse(localStorage.getItem(AUTH_KEY) || "null") || null; }
    catch (e) { return null; }
  }
  function saveAuth() {
    try {
      if (auth) localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
      else localStorage.removeItem(AUTH_KEY);
    } catch (e) { /* 存不下不影响本机记账 */ }
  }

  var auth = loadAuth();
  var _szKey = null;

  function apiFetch(path, opts) {
    opts = opts || {};
    var headers = { "Content-Type": "application/json" };
    if (auth && auth.token) headers.Authorization = "Bearer " + auth.token;
    opts.headers = headers;
    return fetch(AUTH_API + path, opts).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        return { ok: r.ok, status: r.status, body: j };
      });
    });
  }

  /* 后端的错误体有两种：字符串（HTTPException 的 detail）
     和数组（FastAPI 422 校验失败，每个元素是一个 {loc, msg, ...} 对象）。
     直接塞进 toast 或 innerHTML，数组就变成一句 "[object Object]"——
     用户看到这五个字，等于什么都没说，只会以为 App 坏了。 */
  var ERR_FIELD_CN = {
    title: "标题", amountCents: "金额", reason: "理由", category: "分类",
    anonymous: "匿名", deadlineHours: "截止时间", content: "内容", choice: "选择",
    comment: "评论", username: "用户名", password: "密码", cipher: "账本数据",
    revision: "版本号", text: "内容", source: "来源", items: "条目", code: "代码"
  };

  function errMsgCn(it) {
    var m = String((it && it.msg) || "");
    var r;
    if ((r = m.match(/should have at most (\d+) char/i))) return "最多 " + r[1] + " 个字";
    if ((r = m.match(/should have at least (\d+) char/i))) return "至少 " + r[1] + " 个字";
    if ((r = m.match(/greater than (\d+)/i))) return "要大于 " + r[1];
    if ((r = m.match(/less than or equal to (\d+)/i))) return "不能超过 " + r[1];
    if (/field required/i.test(m)) return "必填";
    if (/valid integer/i.test(m)) return "要填整数";
    if (/valid string/i.test(m)) return "要填文字";
    if (/valid boolean/i.test(m)) return "取值不对";
    if (/valid list/i.test(m)) return "格式不对";
    if (/match pattern/i.test(m)) return "格式不对";
    return m;
  }

  /* 把任意错误体翻成一句能看懂的中文。永远返回字符串。 */
  function errText(body, fallback) {
    var fb = fallback || "出错了，稍后再试";
    if (body === null || body === undefined) return fb;
    var d = body;
    if (typeof body === "object" && !Array.isArray(body)) {
      if (body.detail !== undefined && body.detail !== null && body.detail !== "") d = body.detail;
      else if (body.error !== undefined && body.error !== null && body.error !== "") d = body.error;
      else if (body.message !== undefined && body.message !== null && body.message !== "") d = body.message;
      else return fb;
    }
    if (typeof d === "string") return String(d).trim() || fb;
    if (typeof d === "number" || typeof d === "boolean") return String(d);
    if (Array.isArray(d)) {
      var out = [];
      for (var i = 0; i < d.length && i < 3; i++) {
        var it = d[i];
        if (typeof it === "string") { if (it.trim()) out.push(it.trim()); continue; }
        if (it && typeof it === "object") {
          var field = "";
          if (it.loc && it.loc.length) {
            var k = String(it.loc[it.loc.length - 1]);
            field = ERR_FIELD_CN[k] || (k === "body" ? "" : k);
          }
          var m = errMsgCn(it);
          if (m) out.push(field ? field + " " + m : m);
        }
      }
      return out.length ? out.join("；") : fb;
    }
    if (d && typeof d === "object") {
      var m2 = errMsgCn(d);
      return m2 || fb;
    }
    return fb;
  }

  /* 登录时派生一次、导出成 raw 存本地，之后自动同步直接复用：
     既不用每次输密码，也不用每次重算 20 万轮 PBKDF2 */
  var KEY_STORE = "sz.syncKey.v1";
  function saveKeyRaw(b64) { try { localStorage.setItem(KEY_STORE, b64); } catch (e) {} }
  function clearKeyRaw() { try { localStorage.removeItem(KEY_STORE); } catch (e) {} }

  function syncKey() {
    if (!window.SZSync) return Promise.reject(new Error("加密模块未加载"));
    if (_szKey) return Promise.resolve(_szKey);
    var raw = "";
    try { raw = localStorage.getItem(KEY_STORE) || ""; } catch (e) { raw = ""; }
    if (!raw) return Promise.reject(new Error("登录已过期，请重新登录"));
    return window.SZSync.importKeyRaw(raw).then(function (k) { _szKey = k; return k; });
  }

  /* 登录态失效（账号被删/密码改过/token 过期）：必须让用户看见，
     否则同步一直静默失败，用户只会觉得"数据莫名其妙没了" */
  function handleAuthExpired() {
    if (!auth) return;
    auth = null;
    _szKey = null;
    saveAuth();
    clearKeyRaw();
    toast("登录已过期，请重新登录", null, null, 3200);
    render();
  }

  function syncPush(force, depth) {
    depth = depth || 0;
    if (!auth || !auth.token) return Promise.resolve({ skipped: true });
    if (ui.syncing) return Promise.resolve({ skipped: true });
    if (ui.applyingRemote) return Promise.resolve({ skipped: true });
    ui.syncing = true;
    return syncKey().then(function (key) {
      return window.SZSync.encrypt(key, db).then(function (cipher) {
        return apiFetch("/sync/push", {
          method: "PUT",
          body: JSON.stringify({ cipher: cipher, revision: auth.revision || 0 })
        });
      });
    }).then(function (res) {
      ui.syncing = false;
      if (res.status === 401) {
        handleAuthExpired();
        return { authExpired: true };
      }
      if (res.status === 409) {
        // 别的设备先推过了：拉下来合并再自动重推，不打扰用户。
        // 只重试一次，避免两端持续互相顶导致的死循环。
        return syncPull().then(function (pulled) {
          if (!pulled || !pulled.data || !Array.isArray(pulled.data.entries)) {
            return { conflict: true };
          }
          db = mergeDb(db, pulled.data);
          auth.revision = pulled.revision;
          saveAuth();
          if (parseHash().view === "config" && !ui.authPanel) render();
          if (depth < 1) return syncPush(true, depth + 1);
          return { conflict: true };
        });
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      auth.revision = res.body.revision;
      auth.lastSyncAt = Date.now();
      saveAuth();
      // 推完要把「上次同步 / v几」刷出来，否则界面永远停在 v0
      if (parseHash().view === "config" && !ui.authPanel) render();
      return { ok: true, revision: auth.revision };
    }).catch(function (e) {
      ui.syncing = false;
      throw e;
    });
  }

  function syncPull() {
    if (!auth || !auth.token) return Promise.reject(new Error("还没开启同步"));
    return apiFetch("/sync/pull").then(function (res) {
      if (res.status === 401) {
        handleAuthExpired();
        return { authExpired: true };
      }
      if (res.status === 404) return { empty: true };
      if (!res.ok) throw new Error("HTTP " + res.status);
      return syncKey().then(function (key) {
        return window.SZSync.decrypt(key, res.body.cipher).then(function (obj) {
          return { data: obj, revision: res.body.revision };
        });
      });
    });
  }

  var _syncTimer = null;
  function scheduleSync() {
    if (!auth || !auth.token) return;
    if (ui.applyingRemote) return;
    if (_syncTimer) clearTimeout(_syncTimer);
    _syncTimer = setTimeout(function () {
      _syncTimer = null;
      syncPush(true).catch(function (e) {
        var msg = (e && e.message) || "";
        /* 没有同步密钥（本地密钥被清）只影响云端同步，本机记账照常。
           这种情况每记一笔都弹「登录已过期」纯属骚扰，
           改成静默——用户进设置页时会看到同步状态，那儿再提示。 */
        if (msg.indexOf("登录已过期") >= 0 || msg.indexOf("加密模块") >= 0) return;
        // 其余是网络类失败，不能静默吞：否则用户以为存上了其实没有
        toast("同步失败：" + (msg || "网络不通"), null, null, 2600);
      });
    }, SYNC_DEBOUNCE);
  }

  /* 注册 / 登录：拿到 token 后，用「用户名 + 密码」派生加密密钥并存到本地 */
  function doAuth(mode) {
    var u = String(ui.authUser || "").trim();
    var p = String(ui.authPwd || "");
    if (!u) { toast("填个用户名"); return; }
    if (!p) { toast("填个密码"); return; }
    if (mode === "register" && p.length < 6) { toast("密码至少 6 位"); return; }
    if (ui.syncing) return;
    ui.syncing = true;
    apiFetch(mode === "register" ? "/auth/register" : "/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: u, password: p })
    }).then(function (res) {
      if (!res.ok) throw new Error(errText(res.body, "HTTP " + res.status));
      auth = {
        token: res.body.token, userId: res.body.userId,
        username: res.body.username, revision: 0, lastSyncAt: 0
      };
      /* 云端优先：本机账本必须"确认属于这个账号"才能参与同步。
         owner 为空也不算自己人 —— 老版本客户端没写过 owner，
         那批数据很可能来自一个已经注销的账号；一旦推上去，新账号就被灌满旧数据。
         处理方式不是删，是暂存（见 parkLocalBook）。 */
      var prevOwner = readOwner();
      var localCount = (db.entries || []).length + (db.holdings || []).length;
      var foreign = String(prevOwner) !== String(auth.userId);
      if (foreign && (prevOwner || localCount)) {
        var parked = parkLocalBook("本机账本不属于 " + auth.username);
        if (parked) {
          toast("本机有 " + parked + " 条不属于这个账号的记录，已暂存（设置里可并入或导出）", null, null, 3600);
        }
      }
      writeOwner(auth.userId);
      saveAuth();
      return window.SZSync.deriveKeyFromPassword(p, auth.username).then(function (key) {
        _szKey = key;
        return window.SZSync.exportKeyRaw(key);
      });
    }).then(function (raw) {
      saveKeyRaw(raw);
      ui.syncing = false;
      ui.authUser = ""; ui.authPwd = ""; ui.authPanel = "";
      toast(mode === "register" ? "注册成功" : "登录成功");
      // 登录后一般落到账本页，别停在配置页。
      // 但从通知点进来（#/auto）时不能踢走：那条路是"有账等着确认"，
      // 登录态刚好过期的话，登录完被丢回账本，用户就以为通知点了没用。
      if (parseHash().view !== "auto" && location.hash !== "#/book") location.hash = "#/book";
      render();
      return afterAuthPull();
    }).catch(function (e) {
      ui.syncing = false;
      var msg = e.message || "网络不通";
      // 429 = 撞上注册/登录限流（每 IP 每分钟 5 次），说人话，别让用户以为是密码错了
      if (/429/.test(msg)) msg = "操作太频繁，等一分钟再试";
      toast(msg, null, null, 2600);
      render();
    });
  }

  /* 登录成功后拉一次云端：有数据就问要不要覆盖本机；没有就把本机推上去 */
  /* 多端合并：按 id 取并集，同 id 以本机为准（本机刚改过），账本按日期倒序 */
  function mergeDb(local, remote) {
    function mergeList(base, over) {
      var map = {};
      (base || []).forEach(function (x) { if (x && x.id) map[x.id] = x; });
      (over || []).forEach(function (x) { if (x && x.id) map[x.id] = x; });
      return Object.keys(map).map(function (k) { return map[k]; });
    }
    var remoteEntries = (remote && remote.entries) || [];
    var entries = mergeList(remoteEntries, local.entries).sort(function (a, b) {
      if (a.day !== b.day) return a.day < b.day ? 1 : -1;
      return (b.at || 0) - (a.at || 0);
    });
    var wallets = mergeList(remote && remote.wallets, local.wallets);
    var tags = mergeTags(mergeList(remote && remote.tags, local.tags));
    var holdings = mergeList(remote && remote.holdings, local.holdings);
    // 自动分类的学习结果也要并进来，否则登录/同步一次就白学了
    var rules = Object.assign({}, (remote && remote.autoRules) || {});
    Object.keys((local && local.autoRules) || {}).forEach(function (k) {
      rules[k] = local.autoRules[k];
    });
    return {
      wallets: wallets.length ? wallets : DEFAULTS.wallets.slice(),
      tags: tags.length ? tags : DEFAULTS.tags.slice(),
      entries: entries,
      holdings: holdings,
      autoRules: rules,
      // 计划以本机为准（换设备登录时云端那份可能是老的）
      plan: (local && local.plan) || (remote && remote.plan) || null
    };
  }

  /* 登录后自动对齐云端：不弹窗、不覆盖，两边按 id 合并后推回云端。
     多设备时任何一端登录都只是「补齐」，不存在「选错就丢数据」。 */
  function afterAuthPull() {
    return syncPull().then(function (pulled) {
      if (!pulled || pulled.empty) {
        if (pulled && pulled.authExpired) return null;
        // 云端还没有数据：把本机推上去
        return syncPush(true).catch(function () {});
      }
      if (!pulled.data || !Array.isArray(pulled.data.entries)) return null;

      var before = db.entries.length;
      db = mergeDb(db, pulled.data);
      auth.revision = pulled.revision;
      auth.lastSyncAt = Date.now();
      saveAuth();
      // save() 会触发一次自动推送，把合并结果写回云端
      save();
      if (parseHash().view === "config") render();
      if (db.entries.length !== before) {
        toast("已合并云端数据，共 " + db.entries.length + " 条");
      }
      return null;
    }).catch(function (e) {
      toast("云端数据拉取失败：" + (e.message || ""), null, null, 2400);
    });
  }

  /* 进到设置页就顺手拉一次云端并合并：这样别的设备刚记的账能看见，
     不必等用户手动点「立即同步」。10 秒内不重复拉，避免来回切页刷接口。 */
  var _lastPullAt = 0;
  function pullMergeIfNeeded() {
    if (!auth || !auth.token) return;
    if (ui.syncing || ui.applyingRemote) return;
    var now = Date.now();
    if (now - _lastPullAt < 10000) return;
    _lastPullAt = now;
    syncPull().then(function (pulled) {
      if (!pulled || !pulled.data || !Array.isArray(pulled.data.entries)) return;
      var before = db.entries.length;
      var merged = mergeDb(db, pulled.data);
      if (merged.entries.length === before) {
        // 没有新东西：只更新版本号，不写库也不重绘，避免无谓抖动
        if (pulled.revision > (auth.revision || 0)) {
          auth.revision = pulled.revision;
          saveAuth();
        }
        return;
      }
      db = merged;
      auth.revision = pulled.revision;
      auth.lastSyncAt = Date.now();
      saveAuth();
      save();
      if (parseHash().view === "config") render();
      toast("已合并云端数据，共 " + db.entries.length + " 条");
    }).catch(function () { /* 断网就静默跳过，下次再试 */ });
  }

  /* 退出登录 = 本机不再保留这个账号的任何数据。
     但如果云端还没拿到最新数据就清本机，等于把用户的账删了，
     所以顺序必须是：先推上去 → 确认成功 → 再清。推不上去就问用户。 */
  function clearLocalBook() {
    db = { wallets: DEFAULTS.wallets.slice(), tags: DEFAULTS.tags.slice(), entries: [], holdings: [] };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch (e) {}
  }

  function finishLogout(msg) {
    try {
      Object.keys(localStorage)
        .filter(function (k) { return k.indexOf(DC_CACHE_KEY) === 0; })
        .forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    // 退出后立刻回到登录页（render 会因为 !auth 自动切过去）
    if (location.hash !== "#/book") location.hash = "#/book";
    apiFetch("/auth/logout", { method: "POST" }).catch(function () {});
    auth = null;
    _szKey = null;
    saveAuth();
    clearKeyRaw();
    clearLocalBook();
    dropOwner();
    toast(msg || "已退出，本机数据已清除", null, null, 2800);
    render();
  }

  function logoutAccount() {
    if (!auth) return;
    confirmApp("退出登录？",
      "本机这份账本会被清除（避免换人用这台设备时看到你的账）。数据以云端备份为准，重新登录即可恢复。",
      "退出登录", function () { doLogout(); }, true);
  }

  function doLogout() {
    toast("正在保存到云端…");
    // 先确保云端是最新的
    syncPush(true).then(function (r) {
      if (r && r.authExpired) return;          // 401 已提示，不再继续
      if (r && r.conflict) {
        // 别的设备先推过：合并一次再推
        return syncPull().then(function (pulled) {
          if (pulled && pulled.data && Array.isArray(pulled.data.entries)) {
            db = mergeDb(db, pulled.data);
            auth.revision = pulled.revision;
            saveAuth();
            return syncPush(true);
          }
        }).then(function () { finishLogout(); });
      }
      finishLogout();
    }).catch(function (e) {
      // 推不上去：说清楚后果让用户决定
      confirmApp("云端同步失败，仍要退出？",
        "原因：" + (e.message || "网络不通") + "。本机现有 " + db.entries.length +
        " 条记录，云端可能不是最新的。现在退出会清除本机数据，未上传的部分将无法恢复。",
        "仍要退出", function () { finishLogout("已退出（有数据未上传）"); }, true);
    });
  }

  function deleteAccount() {
    confirmApp("注销账号？",
      "云端数据和账号会被永久删除，无法恢复。本机账本也会一并清除。",
      "继续", function () {
        confirmApp("再确认一次", "这个操作不可撤销，确定注销？",
          "确定注销", function () { doDeleteAccount(); }, true);
      }, true);
  }

  function doDeleteAccount() {
    apiFetch("/auth/account", { method: "DELETE" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      auth = null;
      _szKey = null;
      saveAuth();
      clearKeyRaw();
      clearLocalBook();
      dropOwner();
      toast("账号已注销，本机数据已清除", null, null, 2800);
      render();
    }).catch(function (e) {
      toast("注销失败：" + (e.message || ""), null, null, 2400);
    });
  }

  function syncNow() {
    if (!auth) return;
    toast("正在同步…");
    // 必须先拉下来合并再推：只推不拉会把别的设备刚记的覆盖掉
    syncPull().then(function (pulled) {
      if (pulled && pulled.authExpired) return { authExpired: true };
      if (pulled && pulled.data && Array.isArray(pulled.data.entries)) {
        db = mergeDb(db, pulled.data);
        auth.revision = pulled.revision;
        saveAuth();
      }
      return syncPush(true);
    }).then(function (r) {
      // 401 已经由 handleAuthExpired 提示过，这里绝不能再报「已同步」
      if (r && r.authExpired) return;
      if (r && r.skipped) return;
      if (r && r.conflict) {
        // 极少见（两端几乎同时改）：已经自动合并过一轮，再点一次即可收敛
        toast("另一端也在改，已合并，请再点一次", null, null, 2600);
        render();
        return;
      }
      toast("已同步");
      render();
    }).catch(function (e) {
      toast("同步失败：" + (e.message || "网络不通"), null, null, 2600);
    });
  }

  /* ================= 工具 ================= */

  function ymd(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function pad(n) {
    return String(n).padStart(2, "0");
  }
  function thisMonth() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  }
  function monthOf(day) {
    return String(day).slice(0, 7);
  }
  function money(cents) {
    var v = (Number(cents) || 0) / 100;
    return v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  /* 统计图表的金额：整数就不带 .00。
     ¥3,200.00 在明细列表里既占宽又读着累，而记账用户看整数金额是常态；
     真带角分（519.34）才显示两位。 */
  function moneyLite(cents) {
    var c = Math.round(Number(cents) || 0);
    if (c % 100 === 0) return (c / 100).toLocaleString("zh-CN");
    return (c / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function cash(cents) {
    var n = Number(cents) || 0;
    return (n < 0 ? "−" : "") + "¥" + money(Math.abs(n));
  }
  function yuan(cents) {
    return (Number(cents) || 0) / 100;
  }
  function uid(p) {
    return (p || "e") + "_" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
  }
  /* 2026-12-18 · Android 触感反馈（iOS 自动忽略）：记下、确认、长按给 8ms 短振 */
  function vibrate(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {}
  }
  /* ================= 线性图标（内联 SVG，白色描边） =================
     emoji 转白色剪影会糊成一团；钱往用的是单色线性图标，这里按同样思路内联 SVG。
     所有 path 都在 24×24 视口里，stroke 颜色/粗细由 CSS 控制。 */
  var ICONS = {
    t_food: '<path d="M4 10h16a8 8 0 0 1-16 0Z"/><path d="M9 6V4M15 6V4"/>',
    t_car: '<rect x="3" y="9" width="18" height="7" rx="2"/><circle cx="7.5" cy="17.5" r="1.6"/><circle cx="16.5" cy="17.5" r="1.6"/><path d="M6 9l2-3h8l2 3"/>',
    t_buy: '<path d="M6 8h12l-1 12H7L6 8Z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
    t_home: '<path d="M4 11l8-6 8 6"/><path d="M6.5 10v9h11v-9"/>',
    t_fun: '<path d="M6 15a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1a2 2 0 0 1-3.4 1.4L14 16h-4l-.6 1.4A2 2 0 0 1 6 16v-1Z"/>',
    t_med: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
    t_study: '<path d="M5 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H5V5Z"/><path d="M19 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6V5Z"/>',
    t_misc: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h3.2l2 2.2h5.8A2.5 2.5 0 0 1 20 10.7v5.8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-8Z"/>',
    t_pay: '<rect x="3" y="7" width="18" height="11" rx="2"/><circle cx="12" cy="12.5" r="2.4"/>',
    t_div: '<path d="M12 20c0-6 3-10 8-11-1 7-4 10-8 11Z"/><path d="M12 20c-1-5-4-8-8-9 0 6 3 8 8 9Z"/>',
    t_int: '<path d="M4 9l8-5 8 5"/><path d="M6 9v9M10 9v9M14 9v9M18 9v9"/><path d="M4 18h16"/>',
    t_side: '<path d="M14 6a3 3 0 0 1 4 4l-7 7-4 1 1-4 6-8Z"/>',
    t_gift: '<rect x="4" y="9" width="16" height="10" rx="1.5"/><path d="M4 12h16M12 9v10"/><path d="M12 9c-2 0-4-.8-4-2.2C8 5.6 9.2 5 10 5c1.6 0 2 2 2 4Z"/><path d="M12 9c2 0 4-.8 4-2.2C16 5.6 14.8 5 14 5c-1.6 0-2 2-2 4Z"/>',
    w_cash: '<rect x="3" y="7" width="18" height="11" rx="2"/><circle cx="12" cy="12.5" r="2.4"/>',
    w_pay: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M10 18h4"/>',
    w_bank: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 11h18M7 15h4"/>',
    w_fund: '<path d="M4 18l5-6 4 3 6-8"/><path d="M15 7h4v4"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    trash: '<path d="M4.5 7h15"/><path d="M9.5 7V5.3a1.3 1.3 0 0 1 1.3-1.3h2.4a1.3 1.3 0 0 1 1.3 1.3V7"/><path d="M6.6 7l.85 12.05A1.7 1.7 0 0 0 9.15 20.6h5.7a1.7 1.7 0 0 0 1.7-1.55L17.4 7"/>'
  };

  function iconOf(id, fallback) {
    var body = ICONS[id];
    if (!body) return fallback || "";
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + body + "</svg>";
  }

  /* 底栏用实心图标（钱往的底栏是实心剪影，线稿在小尺寸下发虚） */
  var SOLID = {
    nav_book: '<path fill-rule="evenodd" d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm2.2 4.6a1 1 0 1 0 0 2h5.6a1 1 0 1 0 0-2H9.2Zm0 4a1 1 0 1 0 0 2h3.6a1 1 0 1 0 0-2H9.2Z"/>',
    nav_fund: '<path d="M12.7 5.3a1 1 0 0 0-1.4 0L7.2 9.4a1 1 0 0 0 1.4 1.4l2.4-2.4v9.6a1 1 0 1 0 2 0V8.4l2.4 2.4a1 1 0 0 0 1.4-1.4l-4.1-4.1Z"/><path d="M4 19.6h16a1 1 0 1 1 0 2H4a1 1 0 1 1 0-2Z"/>',
    nav_stats: '<path d="M3.2 12.6h3.4a1.2 1.2 0 0 1 1.2 1.2V19a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 19v-5.2a1.2 1.2 0 0 1 1.2-1.2Zm6.9-6h3.4a1.2 1.2 0 0 1 1.2 1.2V19a1.2 1.2 0 0 1-1.2 1.2h-3.4A1.2 1.2 0 0 1 8.9 19V7.8a1.2 1.2 0 0 1 1.2-1.2Zm6.9-3.4h3.8A1.2 1.2 0 0 1 22 4.4V19a1.2 1.2 0 0 1-1.2 1.2h-3.8A1.2 1.2 0 0 1 15.8 19V4.4a1.2 1.2 0 0 1 1.2-1.2Z"/>',
    nav_assets: '<path fill-rule="evenodd" d="M6.4 4h11.2A4.4 4.4 0 0 1 22 8.4v7.2a4.4 4.4 0 0 1-4.4 4.4H6.4A4.4 4.4 0 0 1 2 15.6V8.4A4.4 4.4 0 0 1 6.4 4Zm11 5.1a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Z"/>',
    nav_config: '<path d="M3.4 6.2h8.2a1.1 1.1 0 1 1 0 2.2H3.4a1.1 1.1 0 1 1 0-2.2Zm13.9 0h3.3a1.1 1.1 0 1 1 0 2.2h-3.3a1.1 1.1 0 1 1 0-2.2ZM3.4 15.6h3.3a1.1 1.1 0 1 1 0 2.2H3.4a1.1 1.1 0 1 1 0-2.2Zm8.9 0h8.3a1.1 1.1 0 1 1 0 2.2h-8.3a1.1 1.1 0 1 1 0-2.2Z"/><circle cx="14.9" cy="7.3" r="2.5"/><circle cx="9.1" cy="16.7" r="2.5"/>',
    nav_decide: '<path fill-rule="evenodd" clip-rule="evenodd" d="M3 5.5A2.5 2.5 0 0 1 5.5 3h13A2.5 2.5 0 0 1 21 5.5v8A2.5 2.5 0 0 1 18.5 16H10l-5.2 4.2A1 1 0 0 1 3 19.4V5.5ZM7.4 8.2h1.6v1.6H7.4V8.2Zm3.8 0h1.6v1.6h-1.6V8.2Zm3.8 0h1.6v1.6h-1.6V8.2Z"/>'
  };

  function iconSolid(id) {
    var body = SOLID[id];
    if (!body) return "";
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + body + "</svg>";
  }

  function tagById(id) {
    for (var i = 0; i < db.tags.length; i++) if (db.tags[i].id === id) return db.tags[i];
    return { id: id, name: "未分类", glyph: "•", flow: "out", color: "#8A8A8A" };
  }
  /* 分类图标统一入口：自定义分类的 id 不在 ICONS 表里，用 customIcon 兜底 */
  function tagIcon(t) {
    return iconOf(t.customIcon || t.id, iconOf("t_misc"));
  }

  /* 每个分类/账户都自带 color 和 tint（低饱和），之前 UI 一直没用。
     学钱往：未选 = 浅色底 + 彩色图标，选中 = 实色底 + 白图标，靠颜色一眼区分。 */
  function tagColor(t) { return (t && t.color) || "#767680"; }
  function tagTint(t) { return (t && t.tint) || "#F1F1F4"; }

  function gStyle(t, on) {
    return on
      ? ' style="background:' + tagColor(t) + ";color:#fff\""
      : ' style="background:' + tagTint(t) + ";color:" + tagColor(t) + '"';
  }
  function walletById(id) {
    for (var i = 0; i < db.wallets.length; i++) if (db.wallets[i].id === id) return db.wallets[i];
    return { id: id, name: "未知", glyph: "•", opening: 0 };
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ================= 计算 ================= */

  function entriesOfMonth(month) {
    return db.entries
      .filter(function (e) { return monthOf(e.day) === month; })
      .sort(function (a, b) {
        if (a.day !== b.day) return a.day < b.day ? 1 : -1;
        return (b.at || 0) - (a.at || 0);
      });
  }

  function summarize(month) {
    var list = entriesOfMonth(month);
    var out = 0, inc = 0, buckets = {}, bucketsIn = {};
    // 2026-12-20b · A10 净额：退款算入 in 但抵消 out；手续费算入 out
    var refundMap = {};
    list.forEach(function (e) {
      if (e.refundOf) {
        refundMap[e.refundOf] = (refundMap[e.refundOf] || 0) + e.cents;
      }
    });
    list.forEach(function (e) {
      if (e.flow === "out") {
        // 退款抵消：如果这条 out 有对应退款，净额 = out - refund
        var refund = refundMap[e.id] || 0;
        var net = Math.max(0, e.cents - refund);
        out += net;
        // 手续费算进支出（move 类型才会有 fee）
        if (e.fee) out += e.fee;
        buckets[e.tagId] = (buckets[e.tagId] || 0) + net + (e.fee || 0);
      } else if (e.flow === "in") {
        // 退款（refundOf）不算 inc，已经在上面抵消了；其他 in 算 inc
        if (!e.refundOf) {
          inc += e.cents;
          bucketsIn[e.tagId] = (bucketsIn[e.tagId] || 0) + e.cents;
        }
      } else if (e.flow === "move" && e.fee) {
        // 转账手续费算入支出
        out += e.fee;
      }
    });
    function rank(b, base) {
      return Object.keys(b)
        .map(function (k) { return { id: k, cents: b[k], pct: base ? b[k] / base : 0 }; })
        .sort(function (a, b2) { return b2.cents - a.cents; });
    }
    return { list: list, out: out, inc: inc, rest: inc - out, top: rank(buckets, out), topIn: rank(bucketsIn, inc) };
  }

  function walletBalances() {
    var map = {};
    db.wallets.forEach(function (w) { map[w.id] = w.opening || 0; });
    db.entries.forEach(function (e) {
      if (e.flow === "out") map[e.walletId] = (map[e.walletId] || 0) - e.cents;
      else if (e.flow === "in") map[e.walletId] = (map[e.walletId] || 0) + e.cents;
      else if (e.flow === "move") {
        map[e.walletId] = (map[e.walletId] || 0) - e.cents;
        if (e.toWalletId) map[e.toWalletId] = (map[e.toWalletId] || 0) + e.cents;
      }
    });
    return map;
  }

  /* ================= 视图：账本 ================= */

  var ui = {
    month: thisMonth(),
    flow: "out",
    tagId: "t_food",
    walletId: "w_pay",
    toWalletId: "w_bank",
    day: ymd(new Date()),
    memo: "",
    draft: "",
    statsFlow: "out",
    statsSpan: 6,
    /* 持仓录入表单的暂存值 */
    hCode: "",
    hName: "",
    hShares: "",
    hCost: "",
    hFee: "",
    hDay: ymd(new Date()),
    editHoldingId: "",
    /* 报价拉取状态：idle / loading / ok / fail */
    quoteState: "idle",
    quoteFailAt: 0,
    quoteAt: "",
    quoteDoneAt: 0,
    /* 账户 / 分类管理的表单状态 */
    editWalletId: "",
    wName: "",
    wOpening: "",
    editTagId: "",
    tagName: "",
    tagFlow: "out",
    tagIcon: "",
    /* 搜索关键词（跨全部月份） */
    searchQ: "",
    /* 账号 / 云同步界面状态 */
    syncing: false,
    applyingRemote: false,
    authPanel: "",
    authUser: "",
    authPwd: ""
  };

  function viewBook() {
    setTimeout(function () { refreshPendingCount(false); }, 0);
    var s = summarize(ui.month);
    var parts = ui.month.split("-");
    var label = parts[0] + " 年 " + Number(parts[1]) + " 月";
    var bal = walletBalances();
    var total = db.wallets.reduce(function (a, w) { return a + (bal[w.id] || 0); }, 0);
    var delta = s.rest;

    // 近 6 个月双色柱（浅红支出 / 浅绿收入），带 y 轴刻度与虚线网格
    var months = [];
    for (var i = 5; i >= 0; i--) {
      var d = new Date(Number(parts[0]), Number(parts[1]) - 1 - i, 1);
      months.push(d.getFullYear() + "-" + pad(d.getMonth() + 1));
    }
    var series = months.map(function (m) {
      var x = summarize(m);
      return { m: m, out: x.out, inc: x.inc };
    });
    // 只画支出，所以上限按支出峰值来定，柱子才会把纵向空间用满
    var peak = Math.max.apply(null, series.map(function (x) { return x.out; }).concat([1]));
    // 纵轴上限取"好看的刻度"：1/1.2/1.5/2/2.5/3/4/5/6/8/10 × 10^n
    function niceTop(centsPeak) {
      var yuanVal = centsPeak / 100;
      var mag = Math.pow(10, Math.floor(Math.log10(yuanVal)));
      var ladder = [1, 1.2, 1.5, 1.8, 2, 2.4, 3, 3.6, 4.5, 5, 6, 7.5, 8, 9, 10];
      for (var k = 0; k < ladder.length; k++) {
        if (yuanVal <= ladder[k] * mag) return ladder[k] * mag * 100;
      }
      return 10 * mag * 100;
    }
    var top = niceTop(peak);
    function axisNum(centsVal) {
      var v = centsVal / 100;            // 分 → 元
      if (v >= 1000) {
        var k = v / 1000;
        return (Math.abs(k - Math.round(k)) < 0.05 ? Math.round(k) : k.toFixed(1)) + "K";
      }
      return String(Math.round(v));
    }
    var curMonth = ui.month;

    /* 支出柱：柱高 = 当月支出占上限的比例，当月用强调色。
       收入不在图里重复表达——hero 的"月度结余"已经是收入口径。 */
    var chart =
      '<div class="chart">' +
        '<div class="chart-top">' +
          '<span class="ck">每月支出</span>' +
          '<span class="cap">上限 ' + axisNum(top) + "</span>" +
        "</div>" +
        '<div class="plot">' +
          '<div class="bars">' +
            series.map(function (x) {
              var h = Math.max(2.5, (x.out / top) * 100);
              var cls = "bar" + (x.out > x.inc ? " over" : "") + (x.m === curMonth ? " on" : "");
              return '<div class="bar-col">' +
                '<span class="' + cls + '" style="height:' + h + '%"></span>' +
              "</div>";
            }).join("") +
          "</div>" +
        "</div>" +
        '<div class="x-axis">' +
          series.map(function (x) {
            return '<div class="xl' + (x.m === curMonth ? " on" : "") + '">' +
              "<b>" + Number(x.m.slice(5)) + "月</b>" +
              "<em>" + axisNum(x.out) + "</em></div>";
          }).join("") +
        "</div>" +
      "</div>";

    var head =
      '<div class="topbar">' +
        '<div class="icon-btn" data-act="toggleMenu">' + iconOf("menu") + "</div>" +
        "<h1>账单</h1>" +
        '<div class="icon-btn" data-act="goAuto" aria-label="自动识别">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2.5 4.5 14H11l-1 7.5L18.5 10H12l1-7.5Z"/></svg></div>' +
        '<div class="icon-btn" data-act="goSearch">' + iconOf("search") + "</div></div>" +
      '<div class="month-line"><span data-act="prevMonth">‹</span><b>' + esc(label) + '</b><span data-act="nextMonth">›</span></div>' +
      '<div class="hero">' +
        '<div class="label">余额 · 全部账户</div>' +
        '<div class="big"><span class="cur">¥</span>' + money(total) + "</div>" +
        '<div class="delta ' + (delta < 0 ? "down" : "up") + '">月度结余 <b>' +
          (delta >= 0 ? "+" : "-") + "¥" + money(Math.abs(delta)) + "</b></div>" +
      "</div>";

    // 年度汇总：跟随当前月份导航所在年，口径与 summarize 一致（转账不计收支）
    var yearKey = parts[0];
    var yearOut = 0, yearIn = 0, yearCount = 0;
    db.entries.forEach(function (e) {
      if (String(e.day).slice(0, 4) !== yearKey) return;
      yearCount++;
      if (e.flow === "out") yearOut += e.cents;
      else if (e.flow === "in") yearIn += e.cents;
    });
    // 2×2 而不是四行：右列数字要避开右下角的悬浮 ＋
    var yearCard =
      '<div class="card ov-card"><div class="card-title">' + esc(yearKey) + " 年汇总</div>" +
        '<div class="ygrid">' +
          '<div class="ycell"><i>收入</i><b class="pos">+¥' + money(yearIn) + "</b></div>" +
          '<div class="ycell"><i>支出</i><b>−¥' + money(yearOut) + "</b></div>" +
          '<div class="ycell"><i>结余</i><b>' + cash(yearIn - yearOut) + "</b></div>" +
          '<div class="ycell"><i>笔数</i><b>' + yearCount + " 笔</b></div>" +
        "</div>" +
      "</div>";

    // 2026-12-18 · F3 快捷记账：账单页顶部插「常用」4 格 + 复记上笔
    var qkHtml = viewQuickBook();

    var listHtml;
    if (s.list.length) {
      listHtml = groupEntries(s.list);
    } else {
      // 月初打开时当月必然是空的，直接显示空白会让人以为数据丢了，给一个跳到「上一个有记录的月份」的入口
      var monthsWithData = {};
      db.entries.forEach(function (e) { monthsWithData[String(e.day).slice(0, 7)] = 1; });
      // 只往过去找（YYYY-MM 字符串比较即时间顺序），避免跳到未来的月份
      var pastMonth = Object.keys(monthsWithData)
        .filter(function (k) { return k < ui.month; })
        .sort().reverse()[0];
      listHtml = pastMonth
        ? '<div class="empty">这个月还没有记录' +
            '<div class="empty-act" data-act="gotoMonth" data-v="' + esc(pastMonth) + '">看 ' +
            esc(pastMonth.slice(0, 4) + " 年 " + Number(pastMonth.slice(5))) + ' 月 ›</div>' +
          "</div>"
        : '<div class="empty"><span class="big-emoji">🪶</span>还没有任何记录，点右下角记第一笔</div>';
    }

    /* 有没确认的自动识别就顶一条，位置在 hero 下面第一屏就能看见 */
    var pendingBar = _pendingN > 0
      ? '<div class="pending-bar" data-act="goAuto">' +
          '<i class="pb-dot"></i>' +
          '<span>有 <b>' + _pendingN + "</b> 笔自动识别的账还没确认</span>" +
          "<em>去确认 ›</em>" +
        "</div>"
      : "";

    // 2026-12-19 · C4 除权派息提醒条（在 pendingBar 上方）
    var divHintHtml = renderDividendHint();

    // 2026-12-19b · A5 周期待确认条（在 pendingBar 上方）
    var recurPendingHtml = renderRecurPending();

    // 2026-12-20b · B4 分期待确认条
    var installmentPendingHtml = renderInstallmentPending();

    // 2026-12-19 · D1/B1/A5 入口卡：账单页顶部加一排「日历/预算/周期」快捷入口
    var navRowHtml = '<div class="qk-wrap"><div class="qk-grid">' +
      '<div class="qk-cell" data-act="goCalendar"><span class="ic">📅</span><span class="nm">收支日历</span></div>' +
      '<div class="qk-cell" data-act="goBudget"><span class="ic">🎯</span><span class="nm">预算</span></div>' +
      '<div class="qk-cell" data-act="goRecur"><span class="ic">🔁</span><span class="nm">周期记账</span></div>' +
      '<div class="qk-cell" data-act="goEntry"><span class="ic">➕</span><span class="nm">记一笔</span></div>' +
    "</div></div>";

    return head + divHintHtml + recurPendingHtml + installmentPendingHtml + navRowHtml + pendingBar + qkHtml + chart + yearCard + listHtml;
  }

  function groupEntries(list) {
    var order = [];
    var map = {};
    list.forEach(function (e) {
      if (!map[e.day]) { map[e.day] = []; order.push(e.day); }
      map[e.day].push(e);
    });
    return order.map(function (day) {
      var rows = map[day];
      var outSum = rows.filter(function (r) { return r.flow === "out"; }).reduce(function (a, b) { return a + b.cents; }, 0);
      var inSum = rows.filter(function (r) { return r.flow === "in"; }).reduce(function (a, b) { return a + b.cents; }, 0);
      var isOut = outSum > 0;
      var rows_html = rows.map(function (e) {
        var t = tagById(e.tagId);
        var w = walletById(e.walletId);
        // 转账没有分类概念：meta 只显示「转出 → 转入」，不再重复左列账户名
        var metaHtml = e.flow === "move"
          ? '<span>' + esc(w.name) + " → " + esc(walletById(e.toWalletId).name) + "</span>"
          : '<span>' + esc(w.name) + "</span><span>" + esc(t.name) + "</span>";
        // 2026-12-20b · A9/A10 角标
        var badgeHtml = "";
        if (e.claim && e.claim.on) {
          badgeHtml += '<span class="claim-badge ' + (e.claim.status === "paid" ? "paid" : "") + '">' +
            (e.claim.status === "paid" ? "已报销" : "可报销") + "</span>";
        }
        if (e.refundOf) {
          badgeHtml += '<span class="refund-badge">退款</span>';
        }
        // 找原 entry 是否已被退款（refundOf 指向 e.id 的）
        var refunded = db.entries.filter(function (r) { return r.refundOf === e.id; });
        if (refunded.length) {
          var sumRefund = refunded.reduce(function (a, r) { return a + r.cents; }, 0);
          badgeHtml += '<span class="refunded-badge">已退 ¥' + money(sumRefund) + "</span>";
        }
        if (e.origCents && e.origCents > e.cents) {
          badgeHtml += '<span class="orig-badge">原价 ¥' + money(e.origCents) + "</span>";
        }
        if (e.fee) {
          badgeHtml += '<span class="fee-badge">手续费 ¥' + money(e.fee) + "</span>";
        }
        return (
          '<div class="entry" data-act="editEntry" data-id="' + esc(e.id) + '">' +
            '<div class="glyph"' + gStyle(t, false) + ">" + tagIcon(t) + "</div>" +
            '<div class="body">' +
              '<div class="title">' + esc(e.memo || (e.flow === "move" ? "转账" : t.name)) + "</div>" +
              '<div class="meta">' + metaHtml + badgeHtml + "</div>" +
            "</div>" +
            '<div class="amt ' + (e.flow === "in" ? "in" : "out") + '">' +
              (e.flow === "in" ? "+" : "-") + money(e.cents) +
              (e.origin === "csv" ? '<span class="csv-tag">导入</span>' : "") +
            "</div>" +
          "</div>"
        );
      }).join("");
      return (
        '<div class="entry-group">' +
          '<div class="daybar"><span>' + day + '</span><span class="sum ' + (isOut ? "" : "in") + '">' +
            (isOut ? "-¥" + money(outSum) : "+¥" + money(inSum)) + "</span></div>" +
          rows_html +
        "</div>"
      );
    }).join("");
  }

  function viewEntry(params) {
    var editing = params.id ? db.entries.filter(function (e) { return e.id === params.id; })[0] : null;
    if (editing) ui._loadingEditId = editing.id; else ui._loadingEditId = null;
    if (editing && !ui._loaded) {
      ui.flow = editing.flow;
      ui.tagId = editing.tagId;
      ui.walletId = editing.walletId;
      ui.toWalletId = editing.toWalletId || "w_bank";
      ui.day = editing.day;
      ui.memo = editing.memo || "";
      ui.draft = (editing.cents / 100).toFixed(2);
      ui._loaded = true;
    }
    // 2026-12-19 · A2 深链预填：#/entry?amount=123&cat=t_xxx&in=1&remark=…
    // 场景：别的 App / 快捷方式 / PWA shortcut 一键跳到这里并预填好，用户只需点「记下」
    if (!editing && params && params._deepApplied !== true) {
      if (params.amount) {
        var amt = parseFloat(params.amount);
        if (isFinite(amt) && amt > 0) ui.draft = amt.toFixed(2);
      }
      if (params.cat) {
        var t = db.tags.filter(function (x) { return x.id === params.cat; })[0];
        if (t) { ui.tagId = t.id; ui.flow = t.flow; }
      }
      if (params.flow === "in" || params.flow === "out" || params.flow === "move") {
        ui.flow = params.flow;
      }
      if (params.remark) ui.memo = String(params.remark);
      if (params.wallet) {
        var w = db.wallets.filter(function (x) { return x.id === params.wallet; })[0];
        if (w) ui.walletId = w.id;
      }
      params._deepApplied = true;   // 防止 render() 反复跑重复套
    }

    // 2026-12-20b · A9/A10 字段：claim / origCents / fee
    // 老 entry 没这三个字段 → 当没有（不报错）
    if (editing && !ui._loadedNewFields) {
      ui.claimOn = !!(editing.claim && editing.claim.on);
      ui.claimStatus = (editing.claim && editing.claim.status) || "pending";
      ui.origCents = editing.origCents ? (editing.origCents / 100).toFixed(2) : "";
      ui.fee = editing.fee ? (editing.fee / 100).toFixed(2) : "";
      ui._loadedNewFields = true;
    } else if (!editing) {
      // 新建态：默认清空（切 flow 不重置也行）
      if (!ui._newDefaulted) {
        ui.claimOn = false;
        ui.claimStatus = "pending";
        ui.origCents = "";
        ui.fee = "";
        ui._newDefaulted = true;
      }
    }

    // 选中的账户/分类可能被删掉了：落到第一个可用的，否则这笔会记到不存在的账户上，钱凭空消失
    if (!db.wallets.some(function (w) { return w.id === ui.walletId; })) {
      ui.walletId = db.wallets[0] ? db.wallets[0].id : "w_pay";
    }
    if (!db.wallets.some(function (w) { return w.id === ui.toWalletId && w.id !== ui.walletId; })) {
      var other = db.wallets.filter(function (w) { return w.id !== ui.walletId; })[0];
      ui.toWalletId = other ? other.id : ui.walletId;
    }
    if (ui.flow !== "move") {
      var tlist = db.tags.filter(function (t) { return t.flow === (ui.flow === "in" ? "in" : "out"); });
      if (!tlist.some(function (t) { return t.id === ui.tagId; }) && tlist[0]) ui.tagId = tlist[0].id;
    }

    var tabs = [
      { k: "out", n: "支出" },
      { k: "in", n: "收入" },
      { k: "move", n: "转账" }
    ].map(function (t) {
      return '<div class="flow-tab ' + (ui.flow === t.k ? "on" : "") + '" data-act="setFlow" data-v="' + t.k + '">' + t.n + "</div>";
    }).join("");

    var tagsHtml = "";
    if (ui.flow !== "move") {
      var tags = db.tags.filter(function (t) { return t.flow === (ui.flow === "in" ? "in" : "out"); });
      tagsHtml =
        '<div class="card">' +
          '<div class="card-title">分类</div>' +
          '<div class="tag-grid">' +
            tags.map(function (t) {
              var ton = ui.tagId === t.id;
              return '<div class="tag-cell ' + (ton ? "on" : "") + '" data-act="setTag" data-v="' + t.id + '">' +
                '<span class="g"' + gStyle(t, ton) + ">" + tagIcon(t) + "</span><span>" + esc(t.name) + "</span></div>";
            }).join("") +
          "</div>" +
        "</div>";
    }

    // 账户用一行胶囊：键盘固定占掉屏幕下半截，账户要是再画大图标就会顶到键盘底下被切掉
    function walletPills(act, curId, skipId) {
      return '<div class="wal-line">' +
        db.wallets.map(function (w) {
          var dis = skipId && w.id === skipId ? " is-dim" : "";
          var won = curId === w.id;
          return '<div class="wal-pill' + (won ? " on" : "") + dis + '" data-act="' + act + '" data-v="' + w.id + '">' +
            '<span class="g"' + (won ? "" : gStyle(w, false)) + ">" + iconOf(w.id, iconOf("w_cash")) + "</span>" + esc(w.name) + "</div>";
        }).join("") +
      "</div>";
    }

    var walletsHtml =
      '<div class="wal-block">' +
        '<div class="wal-cap">' + (ui.flow === "move" ? "从哪转出" : "账户") + "</div>" +
        walletPills("setWallet", ui.walletId, null) +
        (ui.flow === "move"
          ? '<div class="wal-cap">转到哪个账户</div>' + walletPills("setToWallet", ui.toWalletId, ui.walletId)
          : "") +
      "</div>";

    // 2026-12-27 · A6 语音记账：浏览器不支持 / 已被拒绝权限就彻底不显示
    var _SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var micHtml = (_SR && !ui.voiceOff)
      ? '<span class="mic-btn" data-act="voiceEntry" aria-label="语音记账">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
            'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<rect x="9" y="3" width="6" height="11" rx="3"/>' +
            '<path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>' +
          "</svg></span>"
      : "";

    var meta =
      '<div class="card">' +
        '<div class="field-row"><label>日期</label>' +
          '<input type="date" data-act="setDay" value="' + esc(ui.day) + '">' +
          '<span class="day-quick" data-act="dayOffset" data-v="1">昨天</span>' +
          '<span class="day-quick" data-act="dayOffset" data-v="2">前天</span>' +
        "</div>" +
        '<div class="field-row"><label>备注</label><input type="text" data-act="setMemo" placeholder="写点什么" value="' + esc(ui.memo) + '">' +
          micHtml + "</div>" +
        // 2026-12-20b · A9 可报销开关（只对支出有意义）
        (ui.flow === "out"
          ? '<div class="field-row"><label>可报销</label>' +
            '<div class="sw-row" data-act="toggleClaim">' +
              '<div class="sw ' + (ui.claimOn ? "on" : "") + '"><i></i></div>' +
              '<span>' + (ui.claimOn ? "已标记 · " + (ui.claimStatus === "paid" ? "已报销" : "未报销") : "关掉") + "</span>" +
            "</div></div>"
          : "") +
        // 2026-12-20b · A10 优惠/原价（只对支出）
        (ui.flow === "out"
          ? '<div class="field-row"><label>原价（可选）</label>' +
            '<input type="number" step="0.01" min="0" data-act="setOrig" placeholder="如 100（¥）" value="' + esc(ui.origCents || "") + '"></div>'
          : "") +
        // 2026-12-20b · A10 转账手续费（只对转账）
        (ui.flow === "move"
          ? '<div class="field-row"><label>手续费（可选）</label>' +
            '<input type="number" step="0.01" min="0" data-act="setFee" placeholder="如 2.5（¥）" value="' + esc(ui.fee || "") + '"></div>'
          : "") +
      "</div>";

    var num = ui.draft ? money(Math.round(parseFloat(ui.draft || "0") * 100)) : "0.00";
    var amountBox =
      '<div class="amount-box">' +
        '<div class="cap">' + (ui.flow === "in" ? "收入金额" : ui.flow === "move" ? "转账金额" : "支出金额") + "</div>" +
        '<div class="amount-display"><span class="cur">¥</span>' +
          '<span class="num ' + (ui.draft ? "" : "placeholder") + '">' + num + "</span></div>" +
      "</div>";

    // 2026-12-20b · A9/A10 编辑态快捷按钮（只对支出 / 可报销 / 已标记）
    var quickActions = "";
    if (editing && editing.flow === "out") {
      quickActions = '<div class="card quick-actions">' +
        (ui.claimOn && ui.claimStatus === "pending"
          ? '<div class="qa-btn" data-act="markClaimed">切已报销</div>'
          : "") +
        (ui.claimOn && ui.claimStatus === "paid"
          ? '<div class="qa-btn" data-act="markUnclaimed">切未报销</div>'
          : "") +
        '<div class="qa-btn" data-act="refundEntry">记一笔退款</div>' +
      "</div>";
    }

    return (
      // 2026-12-18 · 底部 sheet 化：顶部加抓手（圆角 20 在 CSS entry-page .view 里）
      '<div class="sheet-grab"></div>' +
      '<div class="topbar"><div><h1>' + (editing ? "改一笔" : "记一笔") + '</h1><div class="sub">随手记，不用想太多</div></div>' +
        '<div class="icon-btn" data-act="back">✕</div></div>' +
      '<div class="flow-tabs">' + tabs + "</div>" +
      amountBox + tagsHtml + walletsHtml + meta + quickActions +
      keypad(editing)
    );
  }

  function keypad(editing) {
    // 学钱往：编辑态左下角直接是「删除」，不再额外占一行；
    // 创建态给一个「再记」，连续记多笔不用反复进出
    // 2026-12-19 · A1：数字键盘上方加一行运算符（+ - × ÷），支持表达式
    var rows = [
      ["op+", "op-", "op*", "op/"],   // 表达式运算行（新加）
      ["7", "8", "9", "⌫"],
      ["4", "5", "6", "清空"],
      ["1", "2", "3", "."]
    ];
    var html = "";
    rows.forEach(function (row, ri) {
      row.forEach(function (k) {
        var fn = k === "⌫" || k === "清空";
        // 运算符键显示成 + - × ÷（内部用 op+ op- 等）
        var label = k === "op+" ? "+" : k === "op-" ? "−" : k === "op*" ? "×" : k === "op/" ? "÷" : k;
        html += '<div class="key ' + (fn ? "fn" : (ri === 0 ? "op" : "")) + '" data-act="key" data-v="' + k + '">' + label + "</div>";
      });
    });
    if (editing) {
      // 编辑：删除 | 0 | . | 保存
      html += '<div class="key fn del" data-act="delEntry" data-id="' + esc(editing.id) + '">删除</div>' +
        '<div class="key" data-act="key" data-v="0">0</div>' +
        '<div class="key" data-act="key" data-v=".">.</div>' +
        '<div class="key go" data-act="saveEntry" data-id="' + esc(editing.id) + '">保存</div>';
    } else {
      // 新建：00 | 0 | . | 再记 | 记下（5 格，单独一行网格）
      html += '<div class="pad-row-5">' +
        '<div class="key" data-act="key" data-v="00">00</div>' +
        '<div class="key" data-act="key" data-v="0">0</div>' +
        '<div class="key" data-act="key" data-v=".">.</div>' +
        '<div class="key again" data-act="saveAndNew">再记</div>' +
        '<div class="key go" data-act="saveEntry" data-id="">记下</div>' +
        "</div>";
    }
    return '<div class="pad">' + html + "</div>";
  }

  /* ================= 视图：统计 ================= */

  /* ================= 视图：资产（资产 + 收支统计合成一页） ================= */

  /* 近 6 个月支出柱状：只画支出，当月高亮，点柱子能跳月份。
     高度上限取「好看的刻度」，柱子才不会挤在一个小角落。 */
  function monthBars(series, curMonth) {
    var peak = Math.max.apply(null, series.map(function (x) { return x.out; }).concat([1]));
    function niceTop(centsPeak) {
      var yuan = centsPeak / 100;
      var mag = Math.pow(10, Math.floor(Math.log10(yuan)));
      var ladder = [1, 1.2, 1.5, 1.8, 2, 2.4, 3, 3.6, 4.5, 5, 6, 7.5, 8, 9, 10];
      for (var k = 0; k < ladder.length; k++) {
        if (yuan <= ladder[k] * mag) return ladder[k] * mag * 100;
      }
      return 10 * mag * 100;
    }
    var top = niceTop(peak);
    function axisNum(v) {
      var yuan = v / 100;
      if (yuan >= 1000) {
        var k = yuan / 1000;
        return (Math.abs(k - Math.round(k)) < 0.05 ? Math.round(k) : k.toFixed(1)) + "K";
      }
      return String(Math.round(yuan));
    }
    return '<div class="chart">' +
      '<div class="chart-top"><span class="ck">近 6 个月支出</span>' +
        '<span class="cap">上限 ' + axisNum(top) + "</span></div>" +
      '<div class="plot"><div class="bars">' +
        series.map(function (x) {
          var h = Math.max(2.5, (x.out / top) * 100);
          var cls = "bar" + (x.m === curMonth ? " on" : "");
          return '<div class="bar-col" data-act="gotoMonth" data-v="' + x.m + '">' +
            '<span class="' + cls + '" style="height:' + h + '%"></span></div>';
        }).join("") +
      "</div></div>" +
      '<div class="x-axis">' +
        series.map(function (x) {
          return '<div class="xl' + (x.m === curMonth ? " on" : "") + '">' +
            "<b>" + Number(x.m.slice(5)) + "月</b><em>" + axisNum(x.out) + "</em></div>";
        }).join("") +
      "</div></div>";
  }

  /* 收支 + 分类构成 + 分类明细。月份导航由外层的资产页给，
     这里只管「这个月花成什么样」。 */
  function statsBlock() {
    var s = summarize(ui.month);
    var parts = ui.month.split("-");
    var isOut = ui.statsFlow !== "in";
    var flow = isOut ? "out" : "in";
    var rows = isOut ? s.top : s.topIn;
    var total = isOut ? s.out : s.inc;
    var days = new Date(Number(parts[0]), Number(parts[1]), 0).getDate();
    var count = s.list.filter(function (e) { return e.flow === flow; }).length;

    var outN = s.list.filter(function (e) { return e.flow === "out"; }).length;
    var inN = s.list.filter(function (e) { return e.flow === "in"; }).length;

    // 环比：拿上个月同口径比，比只给一个数字有信息量
    var prevD = new Date(Number(parts[0]), Number(parts[1]) - 2, 1);
    var prevKey = prevD.getFullYear() + "-" + pad(prevD.getMonth() + 1);
    var prevS = summarize(prevKey);
    var prevVal = isOut ? prevS.out : prevS.inc;
    var mom = "";
    if (prevVal > 0 && total > 0) {
      var dp = ((total - prevVal) / prevVal) * 100;
      var up = dp >= 0;
      // 支出涨了是坏消息（红），收入涨了是好消息（绿）
      var good = isOut ? !up : up;
      mom = '<em class="' + (good ? "up" : "dn") + '">比上月 ' +
        (up ? "↑" : "↓") + Math.abs(dp).toFixed(0) + "%</em>";
    }

    var pair =
      '<div class="flow-pair">' +
        '<div class="fp-item' + (isOut ? " on" : "") + '" data-act="statsFlow" data-v="out">' +
          '<div class="fp-num">-¥' + money(s.out) + "</div>" +
          '<div class="fp-label">支出 · ' + outN + " 笔</div>" +
        "</div>" +
        '<div class="fp-item' + (!isOut ? " on" : "") + '" data-act="statsFlow" data-v="in">' +
          '<div class="fp-num">+¥' + money(s.inc) + "</div>" +
          '<div class="fp-label">收入 · ' + inN + " 笔</div>" +
        "</div>" +
      "</div>";

    var meta = '<div class="stat-meta">日均' + (isOut ? "支出" : "收入") + " ¥" +
      money(Math.round(total / days)) + " · 共 " + count + " 笔" + mom + "</div>";

    // 近 6 个月柱状
    var series = [];
    for (var k = 5; k >= 0; k--) {
      var d = new Date(Number(parts[0]), Number(parts[1]) - 1 - k, 1);
      var m = d.getFullYear() + "-" + pad(d.getMonth() + 1);
      series.push({ m: m, out: summarize(m).out });
    }
    var bars = monthBars(series, ui.month);

    if (!rows.length) {
      return pair + meta + bars +
        '<div class="empty">这个月还没有' + (isOut ? "支出" : "收入") + '记录</div>';
    }

    // 前 6 类画环，其余并成「其他」；同色相明度阶梯，不用彩虹色
    var STEPS = ["#0e0e10", "#3a3a44", "#5f5f6a", "#87878f", "#adadb5", "#cfcfd6"];
    var head = rows.slice(0, 6).map(function (t) {
      var tag = tagById(t.id);
      return { id: t.id, name: tag.name, cents: t.cents, pct: t.pct };
    });
    var rest = rows.slice(6).reduce(function (a, t) { return a + t.cents; }, 0);
    if (rest > 0) {
      head.push({ id: "t_misc", name: "其他 " + (rows.length - 6) + " 类", cents: rest, pct: total ? rest / total : 0 });
    }
    /* 环图配色跟分类自己的颜色走：以前是灰阶（STEPS），而下面是彩色的图标和
       刚改成分色的进度条——同一页三种色系，看着散。现在一处颜色贯穿到底。 */
    head.forEach(function (t, idx) {
      var isMisc = t.id === "t_misc" && String(t.name).indexOf("其他") === 0;
      t.color = isMisc ? "#C9CDD4" : tagColor(tagById(t.id));
      if (!t.color) t.color = STEPS[idx % STEPS.length];
    });

    var R = 72, SW = 30, C = 2 * Math.PI * R, acc = 0;
    var segs = head.map(function (t) {
      var len = C * t.pct;
      var el = '<circle cx="95" cy="95" r="' + R + '" fill="none" stroke="' + t.color +
        '" stroke-width="' + SW + '" stroke-dasharray="' + len.toFixed(2) + " " + (C - len).toFixed(2) +
        '" stroke-dashoffset="' + (-acc).toFixed(2) + '" transform="rotate(-90 95 95)"></circle>';
      acc += len;
      return el;
    }).join("");

    var donut =
      '<div class="donut-row">' +
        '<svg class="donut" viewBox="0 0 190 190">' +
          '<circle cx="95" cy="95" r="' + R + '" fill="none" stroke="#f2f2f5" stroke-width="' + SW + '"></circle>' +
          segs +
          '<text x="95" y="95" fill="#0e0e10" font-size="21" font-weight="700" text-anchor="middle" dominant-baseline="central">' +
            head.length + " 类</text>" +
        "</svg>" +
        '<div class="legend">' +
          head.map(function (t) {
            return '<div class="lg"><i style="background:' + t.color + '"></i>' +
              "<span>" + esc(t.name) + "</span><b>" + Math.round(t.pct * 100) + "%</b></div>";
          }).join("") +
        "</div>" +
      "</div>";

    var table =
      '<div class="card-title">分类明细</div>' +
      '<div class="rk-list">' +
        head.map(function (t) {
          var cnt = t.id === "t_misc"
            ? s.list.filter(function (e) {
                return e.flow === flow && rows.slice(6).some(function (r) { return r.id === e.tagId; });
              }).length
            : s.list.filter(function (e) { return e.flow === flow && e.tagId === t.id; }).length;
          var pct = Math.round(t.pct * 100);
          var tg = tagById(t.id);
          /* 条形用这个分类自己的颜色（和左边圆形图标同色系），
             以前全是纯黑，跟五颜六色的图标各说各话。
             宽度最小 2%：1% 的类以前被撑到 5% 宽，看着像 5%，失真。 */
          return '<div class="rk">' +
            '<div class="g"' + gStyle(tg, false) + ">" + tagIcon(tg) + "</div>" +
            '<div class="body">' +
              '<div class="r1"><span class="nm">' + esc(t.name) + "</span>" +
                '<span class="amt">¥' + moneyLite(t.cents) + "</span></div>" +
              '<div class="r2"><span class="track"><i style="width:' + Math.max(2, pct) +
                "%;background:" + tagColor(tg) + '"></i></span>' +
                '<span class="pc">' + cnt + " 笔 · " + pct + "%</span></div>" +
            "</div>" +
          "</div>";
        }).join("") +
      "</div>";

    return pair + meta + bars + donut + table;
  }

  function viewAssets() {
    var bal = walletBalances();
    var cashTotal = db.wallets.reduce(function (a, w) { return a + (bal[w.id] || 0); }, 0);
    var hs = holdingStats();
    var netWorth = cashTotal + hs.mv;
    var parts = ui.month.split("-");

    var prevD = new Date(Number(parts[0]), Number(parts[1]) - 2, 1);
    var nextD = new Date(Number(parts[0]), Number(parts[1]), 1);
    var nav =
      '<div class="month-nav">' +
        '<span class="nm" data-act="prevMonth">' + Number(prevD.getMonth() + 1) + "月</span>" +
        '<span class="nm on">' + parts[0] + "年" + Number(parts[1]) + "月</span>" +
        '<span class="nm" data-act="nextMonth">' + Number(nextD.getMonth() + 1) + "月</span>" +
      "</div>";

    /* 净资产走势：没有历史快照，用「当前净值 - 之后的净流量」倒推 */
    // 2026-12-20 · C1 升级到 12 个月（原来 6 个月）
    var ms = [];
    for (var i = 11; i >= 0; i--) {
      var d = new Date(Number(parts[0]), Number(parts[1]) - 1 - i, 1);
      ms.push(d.getFullYear() + "-" + pad(d.getMonth() + 1));
    }
    var running = netWorth;
    var nwSeries = [];
    for (var j = ms.length - 1; j >= 0; j--) {
      nwSeries[j] = running;
      var xs = summarize(ms[j]);
      running -= (xs.inc - xs.out);
    }
    var sMin = Math.min.apply(null, nwSeries);
    var sMax = Math.max.apply(null, nwSeries);
    var sSpan = (sMax - sMin) || 1;
    var VBW = 340, VBY0 = 34, VBY1 = 10;
    function sparkY(v) { return (VBY0 - ((v - sMin) / sSpan) * (VBY0 - VBY1)).toFixed(1); }
    var pts = nwSeries.map(function (v, k) {
      return ((k / (nwSeries.length - 1)) * VBW).toFixed(1) + "," + sparkY(v);
    }).join(" ");
    var areaPts = "0,40 " + pts + " " + VBW + ",40";
    var trendUp = nwSeries[nwSeries.length - 1] >= nwSeries[0];

    var hero =
      '<div class="hero nw-head">' +
        '<div class="label">净资产</div>' +
        '<div class="big"><span class="cur">¥</span>' + money(netWorth) + "</div>" +
        '<div class="nw-spark-wrap">' +
          '<span class="nw-spark-cap">近 12 个月净资产（推算口径）</span>' +
          '<svg class="nw-spark" viewBox="0 0 346 40" preserveAspectRatio="none" aria-hidden="true">' +
            '<defs><linearGradient id="nwGrad2" x1="0" y1="0" x2="0" y2="1">' +
              '<stop offset="0%" stop-color="#0e0e10" stop-opacity="0.2"/>' +
              '<stop offset="100%" stop-color="#0e0e10" stop-opacity="0"/>' +
            "</linearGradient></defs>" +
            '<polygon points="' + areaPts + '" fill="url(#nwGrad2)"/>' +
            '<polyline points="' + pts + '"' + (trendUp ? "" : ' style="stroke:var(--neg)"') + "/>" +
            '<circle cx="' + VBW + '" cy="' + sparkY(nwSeries[nwSeries.length - 1]) + '" r="3.4" fill="var(--ink)"/>' +
          "</svg>" +
        "</div>" +
      "</div>";

    var investPct = netWorth > 0 ? (hs.mv / netWorth) * 100 : 0;
    var stack =
      '<div class="stk stk-cash">' +
        '<span class="stk-label">流动资产</span>' +
        '<span class="stk-num">' + money(cashTotal) + "</span>" +
      "</div>" +
      '<div class="stk stk-invest">' +
        '<span class="stk-label">投资资产</span>' +
        '<div class="stk-big">' + money(hs.mv) + "</div>" +
        '<div class="stk-foot">' +
          "<span>浮动盈亏 " + (hs.pnl >= 0 ? "+" : "−") + "¥" + money(Math.abs(hs.pnl)) + "</span>" +
          '<span class="stk-pct">' + investPct.toFixed(0) + "%</span>" +
        "</div>" +
      "</div>";

    var anyNeg = false;
    /* 账户做成可横滑的卡片：像一叠银行卡，滑动看下一张。
       点进去是这一张卡的全部流水。 */
    var rows = '<div class="wcards">' + db.wallets.map(function (w) {
      var v = bal[w.id] || 0;
      if (v < 0) anyNeg = true;
      var c = tagColor(w) || "#4a4a54";
      return '<div class="wcard" data-act="goWallet" data-id="' + esc(w.id) + '"' +
          ' style="background:linear-gradient(150deg,' + c + ' 0%,' + c + 'cc 100%)">' +
        '<div class="wc-top"><span class="wc-name">' + esc(w.name) + "</span>" +
          '<span class="wc-ico">' + iconOf(w.id, iconOf("w_cash")) + "</span></div>" +
        '<div class="wc-bal">' + cash(v) + "</div>" +
        '<div class="wc-foot"><span>期初 ' + cash(w.opening) + "</span><span>流水 ›</span></div>" +
      "</div>";
    }).join("") + "</div>";

    var yf = yearFlow(parts[0]);
    var cover = yf.out > 0 ? Math.round((yf.div / yf.out) * 100) : 0;

    return (
      '<div class="topbar"><div><h1>资产</h1><div class="sub">钱在哪，花到哪</div></div></div>' +
      nav +
      hero +
      stack +
      '<div class="as-sec">' +
        statsBlock() +
      "</div>" +
      // 2026-12-27 · D3 报表入口
      '<div class="card ov-card"><div class="card-title">报表</div>' +
        '<div class="list-row" data-act="goReport"><span>自定义报表</span>' +
          '<span class="hint">按时间 / 账户 / 分类筛选，可导出 CSV ›</span></div>' +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">账户</div>' + rows +
        (anyNeg
          ? '<div class="wal-tip">余额是负的？说明这个账户只记了支出没记期初——' +
            '<span data-act="goWallets">去账户里设一下期初 ›</span></div>'
          : "") +
      "</div>" +
      "</div>"
    );
  }

  /* ================= 视图：单个账户 ================= */

  /* 点账户卡片进来：这张卡的钱从哪儿来、花到哪儿去。
     只列这个账户的流水，不做二级筛选，越简单越好。 */
  function viewWalletDetail(params) {
    var id = (params && params.id) || "";
    var w = walletById(id);
    if (!w) {
      return '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>账户</h1>' +
        '<div class="icon-btn"></div></div>' +
        '<div class="empty">这个账户不在了，可能被删了</div>';
    }
    var bal = walletBalances();
    var v = bal[w.id] || 0;
    var list = db.entries
      .filter(function (e) { return e.walletId === w.id || e.toWalletId === w.id; })
      .sort(function (a, b) {
        if (a.day !== b.day) return a.day < b.day ? 1 : -1;
        return (b.at || 0) - (a.at || 0);
      });

    // 本月这个账户的进出
    var monthOut = 0, monthIn = 0;
    list.forEach(function (e) {
      if (String(e.day).slice(0, 7) !== ui.month) return;
      if (e.flow === "out" && e.walletId === w.id) monthOut += e.cents;
      if (e.flow === "in" && e.walletId === w.id) monthIn += e.cents;
    });

    var c = tagColor(w) || "#4a4a54";
    var head =
      '<div class="wd-hero" style="background:linear-gradient(150deg,' + c + ' 0%,' + c + 'cc 100%)">' +
        '<div class="wd-name"><span class="wc-ico">' + iconOf(w.id, iconOf("w_cash")) + "</span>" +
          esc(w.name) + "</div>" +
        '<div class="wd-bal">' + cash(v) + "</div>" +
        '<div class="wd-meta">' +
          "<span>本月支出 ¥" + money(monthOut) + "</span>" +
          "<span>本月收入 ¥" + money(monthIn) + "</span>" +
        "</div>" +
      "</div>";

    var body;
    if (!list.length) {
      body = '<div class="empty"><span class="big-emoji">🧾</span>这个账户还没有流水</div>';
    } else {
      body = list.slice(0, 200).map(function (e) {
        var t = tagById(e.tagId);
        var isTransferOut = e.flow === "move" && e.walletId === w.id;
        var isTransferIn = e.flow === "move" && e.toWalletId === w.id;
        var sign = e.flow === "in" || isTransferIn ? "+" : e.flow === "move" ? "" : "−";
        var cls = e.flow === "in" || isTransferIn ? " in" : e.flow === "move" ? "" : " out";
        var title = isTransferOut ? ("转到 " + (walletById(e.toWalletId).name || "其他账户"))
          : isTransferIn ? ("来自 " + (walletById(e.walletId).name || "其他账户"))
          : t.name;
        return '<div class="wd-row" data-act="openEntry" data-id="' + esc(e.id) + '">' +
          '<div class="g"' + gStyle(isTransferIn ? walletById(e.walletId) : t, false) + ">" +
            tagIcon(isTransferIn ? t : t) + "</div>" +
          '<div class="body">' +
            '<div class="r1"><span class="nm">' + esc(title) + "</span>" +
              '<span class="amt' + cls + '">' + sign + "¥" + money(e.cents) + "</span></div>" +
            '<div class="r2"><span>' + esc(e.day) + "</span>" +
              (e.memo ? "<span>" + esc(e.memo) + "</span>" : "") + "</div>" +
          "</div>" +
        "</div>";
      }).join("");
    }

    return '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>账户</h1>' +
        '<div class="icon-btn"></div></div>' +
      head + body;
  }

  /* ================= 视图：持仓 ================= */

  function fmtShares(n) {
    var v = Number(n) || 0;
    return v % 1 === 0 ? String(v) : v.toFixed(2);
  }

  /* 价格不补零：1500.00 → 1500，8.75 → 8.75，省出横向空间 */
  function fmtPrice(cents) {
    var v = (Number(cents) || 0) / 100;
    return v % 1 === 0 ? String(v) : String(parseFloat(v.toFixed(2)));
  }

  /* 千分位但去掉多余的 .00，给行内小字用 */
  function fmtMoneyShort(cents) {
    var v = Math.abs((Number(cents) || 0) / 100);
    var s = v % 1 === 0 ? String(v) : v.toFixed(2);
    var p = s.split(".");
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return p.join(".");
  }

  /* 持仓统一口径：没拉到报价的，用成本价当现价，并在行上标「待更新」 */
  function holdingStats() {
    var list = (db.holdings || []).map(function (h) {
      var price = h.priceCents != null ? h.priceCents : h.costCents;
      var mv = Math.round(h.shares * price);
      /* 成本要把手续费算进去：花了多少钱就按多少钱算成本，
         否则卖出时算出来的收益率会虚高（券商的钱也是钱）。 */
      var fee = Math.round(h.feeCents || 0);
      var cost = Math.round(h.shares * h.costCents) + fee;
      /* 买入日期：分红税按持有时间分级，所以这个日期不是装饰，是要用的 */
      var buy = String(h.buyDay || "");
      var held = /^\d{4}-\d{2}-\d{2}$/.test(buy)
        ? Math.max(0, Math.floor((Date.now() - new Date(buy + "T00:00:00").getTime()) / 86400000))
        : null;
      return {
        id: h.id, code: h.code, name: h.name || h.code, shares: h.shares,
        buyDay: buy, heldDays: held,
        costCents: h.costCents, feeCents: fee, priceCents: price,
        avgCost: h.shares > 0 ? Math.round(cost / h.shares) : h.costCents,
        mv: mv, cost: cost, pnl: mv - cost,
        pnlPct: cost ? ((mv - cost) / cost) * 100 : 0,
        stale: h.priceCents == null
      };
    });
    var mv = 0, cost = 0;
    list.forEach(function (x) { mv += x.mv; cost += x.cost; });
    return {
      list: list, mv: mv, cost: cost, pnl: mv - cost,
      pnlPct: cost ? ((mv - cost) / cost) * 100 : 0
    };
  }

  /* 某一年的收入 / 支出 / 分红收入 */
  function yearFlow(yearKey) {
    var inc = 0, out = 0, div = 0;
    db.entries.forEach(function (e) {
      if (String(e.day).slice(0, 4) !== yearKey) return;
      if (e.flow === "out") out += e.cents;
      else if (e.flow === "in") {
        inc += e.cents;
        if (e.tagId === "t_div") div += e.cents;
      }
    });
    return { inc: inc, out: out, div: div };
  }

  /* ================= 行情（四级降级）=================
     ① 持仓里自带的 priceAt 未过期 → 直接用
     ② 过期 → 一次批量请求 /api/v1/quotes（限流 30/分钟，不逐只请求）
     ③ 请求失败 → 保留手工价，行上标「待更新报价」，60 秒内不重试
     ④ 什么都没有 → 显示「暂无报价」，页面照常可用，不白屏
     —— 分析服务跑在用户自己电脑上，关机就没了，记账不能因此不可用 */

  var QUOTE_API = "https://v.yutiqu.eu.cc/api/v1/quotes";
  /* 行情新鲜度：交易时段 60 秒算旧，其余时段 15 分钟算旧。
     原来写死 24 小时，后端每分钟刷新的数据前端根本用不上。 */
  var QUOTE_TTL_LIVE = 60 * 1000;
  var QUOTE_TTL_IDLE = 15 * 60 * 1000;
  var QUOTE_POLL_MS = 60 * 1000;      // 停在行情相关页面时的轮询间隔
  var QUOTE_RETRY_GAP = 60 * 1000;    // 失败后冷却 60 秒

  /* A 股交易时段（不含节假日，节假日由后端数据源自然返回上一交易日收盘价） */
  function inTradingHours(d) {
    d = d || new Date();
    var day = d.getDay();
    if (day === 0 || day === 6) return false;
    var m = d.getHours() * 60 + d.getMinutes();
    return (m >= 9 * 60 + 30 && m <= 11 * 60 + 30) || (m >= 13 * 60 && m <= 15 * 60);
  }

  function quoteTtl() {
    return inTradingHours() ? QUOTE_TTL_LIVE : QUOTE_TTL_IDLE;
  }

  /* 输 600519 自动补成 600519.SH，省得记后缀 */
  function normCode(raw) {
    var s = String(raw || "").trim().toUpperCase();
    if (/^\d{6}$/.test(s)) {
      if (/^(6|9)/.test(s)) return s + ".SH";
      if (/^(0|3|8)/.test(s)) return s + ".SZ";
      if (/^4/.test(s)) return s + ".BJ";
    }
    return s;
  }

  function holdingsNeedQuote() {
    if (!db.holdings || !db.holdings.length) return false;
    var now = Date.now();
    var ttl = quoteTtl();
    return db.holdings.some(function (h) {
      return !h.priceAt || now - h.priceAt > ttl;
    });
  }

  function applyQuotes(quotes) {
    var changed = false;
    (db.holdings || []).forEach(function (h) {
      var q = quotes[h.code];
      if (!q || !isFinite(q.price) || q.price <= 0) return;
      h.priceCents = Math.round(q.price * 100);
      h.priceAt = Date.now();
      if (q.name && (!h.name || h.name === h.code)) h.name = q.name;
      changed = true;
    });
    if (changed) save();
    return changed;
  }

  function refreshQuotes(force) {
    if (!db.holdings || !db.holdings.length) return;
    if (ui.quoteState === "loading") return;
    if (!force && !holdingsNeedQuote()) return;
    if (!force && ui.quoteFailAt && Date.now() - ui.quoteFailAt < QUOTE_RETRY_GAP) return;

    ui.quoteState = "loading";
    var codes = db.holdings.map(function (h) { return h.code; });
    var url = QUOTE_API + "?codes=" + encodeURIComponent(codes.join(","));
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;

    function done() { if (timer) clearTimeout(timer); }

    fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (j) {
        done();
        var data = (j && j.quotes) || {};
        applyQuotes(data);
        ui.quoteState = "ok";
        ui.quoteFailAt = 0;
        ui.quoteAt = (j && j.as_of) || "";
        ui.quoteDoneAt = Date.now();
        // 三个页面都用到市值：只在当前仍停在其中之一时重绘，避免把用户拉回别的页
        var v = parseHash().view;
        if (v === "holdings" || v === "assets" || v === "overview") render();
      })
      .catch(function () {
        done();
        ui.quoteState = "fail";
        ui.quoteFailAt = Date.now();
        var v2 = parseHash().view;
        if (v2 === "holdings" || v2 === "assets" || v2 === "overview") render();
      });
  }

  /* 停在行情相关页面时自动轮询：交易时段每分钟一次，其余时段靠 TTL 自然降频 */
  var _quoteTimer = null;

  function stopQuotePoll() {
    if (_quoteTimer) { clearInterval(_quoteTimer); _quoteTimer = null; }
  }

  function startQuotePoll() {
    stopQuotePoll();
    if (!db.holdings || !db.holdings.length) return;
    var v = parseHash().view;
    if (v !== "holdings" && v !== "assets" && v !== "overview") return;
    _quoteTimer = setInterval(function () {
      var cur = parseHash().view;
      if (cur !== "holdings" && cur !== "assets" && cur !== "overview") { stopQuotePoll(); return; }
      if (document.hidden) return;          // 后台标签页不发请求
      if (ui.quoteState === "loading") return;
      refreshQuotes(false);                 // TTL 没到就自己跳过，等于自动降频
    }, QUOTE_POLL_MS);
  }

  function quoteLineText() {
    if (ui.quoteState === "loading") return "正在更新报价…";
    if (ui.quoteState === "fail") return "报价更新失败 · 用手工价";
    var stale = (db.holdings || []).filter(function (h) { return !h.priceAt; }).length;
    if (stale) return stale + " 只待更新报价";
    // 相对时间比绝对时刻更直观，尤其是每分钟都在刷新的时候
    var done = ui.quoteDoneAt || 0;
    if (!done) {
      var ts = String(ui.quoteAt || "");
      var hm = ts.length >= 16 ? ts.slice(11, 16) : "";
      return hm ? "报价 " + hm + " 更新" : "报价已更新";
    }
    var ago = Math.round((Date.now() - done) / 1000);
    if (ago < 10) return inTradingHours() ? "实时报价 · 刚刚更新" : "报价 · 刚刚更新";
    if (ago < 60) return "报价 · " + ago + " 秒前";
    var min = Math.round(ago / 60);
    if (min < 60) return "报价 · " + min + " 分钟前";
    return "报价 · " + Math.round(min / 60) + " 小时前";
  }

  function viewHoldings() {
    var s = holdingStats();

    var rows = s.list.length
      ? s.list.map(function (x) {
          var pnlUp = x.pnl > 0, pnlDown = x.pnl < 0;
          /* 填了手续费的显示「摊薄@」= 含费真实单价，没填就显示成交价 */
          var unit = x.feeCents ? "摊薄@" + fmtPrice(x.avgCost) : "@" + fmtPrice(x.costCents);
          return '<div class="hrow" data-act="openStock" data-code="' + esc(x.code) + '">' +
            '<div class="glyph">' + iconOf("w_fund") + "</div>" +
            '<div class="hmain">' +
              '<div class="hline">' +
                '<span class="nm">' + esc(x.name) + "</span>" +
                '<span class="mv">' + cash(x.mv) + "</span>" +
              "</div>" +
              '<div class="hline">' +
                '<span class="sub">' + esc(x.code) + " · " + fmtShares(x.shares) + "股 " + unit + "</span>" +
                '<span class="hrow-act">详情 ›</span>' +
                '<span class="pnl ' + (pnlUp ? "up" : pnlDown ? "down" : "") + '">' +
                  (x.stale ? "待更新" :
                    (x.pnl >= 0 ? "+" : "-") + fmtMoneyShort(x.pnl) +
                    " (" + (x.pnlPct >= 0 ? "+" : "") + x.pnlPct.toFixed(1) + "%)") +
                "</span>" +
              "</div>" +
              (x.buyDay
                ? '<div class="hline"><span class="sub2">买入 ' + esc(x.buyDay) +
                  (x.heldDays != null ? " · 持有 " + x.heldDays + " 天" : "") + "</span></div>"
                : "") +
            "</div>" +
          "</div>";
        }).join("")
      : '<div class="empty">还没有持仓，下面加一只</div>';

    var head =
      '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>持仓</h1><div class="icon-btn"></div></div>' +
      '<div class="hero">' +
        '<div class="label">持仓市值</div>' +
        '<div class="big"><span class="cur">¥</span>' + money(s.mv) + "</div>" +
        '<div class="delta ' + (s.pnl < 0 ? "down" : s.pnl > 0 ? "up" : "") + '">持仓盈亏 <b>' +
          (s.pnl >= 0 ? "+" : "-") + "¥" + money(Math.abs(s.pnl)) + "（" +
          (s.pnlPct >= 0 ? "+" : "") + s.pnlPct.toFixed(1) + "%）</b></div>" +
        (s.list.length ? '<div class="quote-line">' + quoteLineText() +
          '<span class="quote-refresh" data-act="refreshQuotes">刷新</span></div>' : "") +
      "</div>";

    /* 录入表单收进了独立二级页（#/holdingnew）：
       原来整个表单摊在明细下面，手机上要滚很久才能填，还容易和明细看串。 */
    var form =
      '<button class="btn-primary" data-act="goHoldingNew">＋ 添加持仓</button>' +
      '<div class="hold-note fine">' +
        "<b>成本怎么算</b>" +
        "<p>总成本 = 股数 × 成交价 + 手续费，摊薄成本价 = 总成本 ÷ 股数。手续费（券商佣金、过户费、印花税）算进成本，所以这里的盈亏是从真金白银开始算的。</p>" +
        "<b>同一只买两次</b>" +
        "<p>不会多开一行：股数相加、成交价按股数加权平均、手续费累加，行上显示「摊薄@」就是合并后的真实单价；买入日期取最早那次。</p>" +
        "<b>现价从哪来</b>" +
        "<p>点 hero 上的「刷新」拉最新行情；拉不到就拿成本价顶着，盈亏显示「待更新」，不会乱算。</p>" +
        "<b>点一只进去能干什么</b>" +
        "<p>看股息评分、日 K、到手股息率；上面一排按钮可以改股数/成本/手续费/买入日期，也能按持仓把分红记进账本。</p>" +
      "</div>";

    // 渲染完再异步拉报价，避免在 render 栈里同步递归
    setTimeout(function () { refreshQuotes(false); }, 0);

    return head + '<div class="card ov-card"><div class="card-title">明细</div>' + rows + "</div>" + form;
  }


  /* ================= 二级页：添加持仓 =================
     三步走：①买哪只 ②买了多少 ③手续费。
     每改一个数字，下面的「这样算下来」实时算出买入金额 / 手续费 / 总成本 / 摊薄成本价，
     按「确认添加」才真正写入，写完自动退回持仓页看结果。 */

  var HFEE_QUICK = [0, 5, 10, 20];

  /* 把当前输入算成一个成本结构，视图和按钮都用这一份，避免两处算法不一致 */
  function hCalc() {
    var shares = parseFloat(ui.hShares);
    var cost = parseFloat(ui.hCost);
    var fee = parseFloat(ui.hFee);
    if (!isFinite(fee) || fee < 0) fee = 0;
    var ok = isFinite(shares) && shares > 0 && isFinite(cost) && cost > 0;
    var amount = ok ? Math.round(shares * cost * 100) : 0;
    var feeCents = Math.round(fee * 100);
    var total = amount + feeCents;
    return {
      ok: ok, shares: shares,
      costCents: Math.round((isFinite(cost) ? cost : 0) * 100),
      amount: amount, feeCents: feeCents, total: total,
      avg: (ok && shares > 0) ? Math.round(total / shares) : 0
    };
  }

  function hCalcHtml() {
    var c = hCalc();
    if (!c.ok) {
      return '<div class="hcalc-empty">填上股数和成交价，这里实时算总成本</div>';
    }
    return '<div class="hcalc-row"><span>买入金额</span><b>' + cash(c.amount) + "</b></div>" +
      '<div class="hcalc-row"><span>手续费</span><b>' + cash(c.feeCents) + "</b></div>" +
      '<div class="hcalc-row total"><span>实际总成本</span><b>' + cash(c.total) + "</b></div>" +
      '<div class="hcalc-row"><span>摊薄成本价</span><b>' + money(c.avg) + "</b></div>";
  }

  /* 只重画算账那一块，不整页 render——整页重绘会把输入框焦点顶掉 */
  function paintHCalc() {
    var box = document.querySelector(".hcalc");
    if (box) box.innerHTML = hCalcHtml();
    var btn = document.querySelector('[data-act="addHolding"]');
    if (btn) btn.classList.toggle("disabled", !hCalc().ok);
  }

  /* mode = "new" | "edit"：新增和修改共用同一套三步表单。
     区别只有：标题、代码能不能改、底部按钮文案，以及修改页多一个删除入口。 */
  function holdFormHtml(mode) {
    var editing = mode === "edit";
    var code = normCode(ui.hCode);
    var picked = /^[0-9]{6}\.(SH|SZ|BJ)$/.test(code);
    var feeNow = parseFloat(ui.hFee);
    if (!isFinite(feeNow)) feeNow = 0;

    var quick = HFEE_QUICK.map(function (v) {
      var on = Math.round(v * 100) === Math.round(feeNow * 100) ? " on" : "";
      return '<span class="hfee-q' + on + '" data-act="hFeeQuick" data-v="' + v + '">' +
        (v ? "¥" + v : "没手续费") + "</span>";
    }).join("");

    return '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>' +
        (editing ? "修改持仓" : "添加持仓") + '</h1><div class="icon-btn"></div></div>' +

      '<div class="card ov-card">' +
        '<div class="card-title"><span class="step-no">1</span>' +
          (editing ? "改的是哪只" : "买的是哪只") + "</div>" +
        (editing
          ? '<div class="hsel on"><span class="hsel-nm">' + esc(ui.hName || code) +
            '</span><span class="hsel-code">' + esc(code) + "</span></div>" +
            '<div class="fine-inline">代码定死了不能改。要换成另一只，回持仓页把它删掉再添加。</div>'
          : '<div class="field-row"><label>代码</label>' +
              '<input data-act="hCode" placeholder="输代码或名称，如 600000 / 浦发" value="' + esc(ui.hCode) + '">' +
            "</div>" +
            '<div class="ss-list"></div>' +
            '<div class="hsel' + (picked ? " on" : "") + '">' +
              (picked
                ? '<span class="hsel-nm">' + esc(ui.hName || code) + '</span><span class="hsel-code">' + esc(code) + "</span>"
                : '<span class="hsel-tip">还没选股票 · 上面输代码会自动带出名称</span>') +
            "</div>") +
      "</div>" +

      '<div class="card ov-card">' +
        '<div class="card-title"><span class="step-no">2</span>买了多少</div>' +
        '<div class="field-row"><label>股数</label><input data-act="hShares" type="number" inputmode="decimal" placeholder="100" value="' + esc(ui.hShares) + '"></div>' +
        '<div class="field-row"><label>成交价</label><input data-act="hCost" type="number" inputmode="decimal" placeholder="7.25" value="' + esc(ui.hCost) + '"></div>' +
        '<div class="field-row"><label>买入日期</label>' +
          '<input type="date" data-act="hDay" value="' + esc(ui.hDay) + '">' +
          '<span class="day-quick" data-act="hDayOffset" data-v="1">昨天</span>' +
          '<span class="day-quick" data-act="hDayOffset" data-v="2">前天</span>' +
        "</div>" +
        '<div class="fine-inline">成交价是「一股多少钱」，不是这一笔的总金额。买入日期用来算持有天数——分红税按持有时间分档（1 个月内 20%、1 年内 10%、满 1 年免），所以别随手填。</div>' +
      "</div>" +

      '<div class="card ov-card">' +
        '<div class="card-title"><span class="step-no">3</span>手续费（可以留空）</div>' +
        '<div class="field-row"><label>金额</label><input data-act="hFee" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(ui.hFee) + '"></div>' +
        '<div class="chips-scroll hfee-row">' + quick + "</div>" +
        '<div class="fine-inline">券商收的佣金、过户费加上（卖出才有的）印花税，合计多少填多少。算不清就留空或点「没手续费」，只是盈亏会偏乐观一点。</div>' +
      "</div>" +

      '<div class="card ov-card hcalc-card">' +
        '<div class="card-title">这样算下来</div>' +
        '<div class="hcalc">' + hCalcHtml() + "</div>" +
      "</div>" +

      '<button class="btn-primary' + (hCalc().ok ? "" : " disabled") + '" data-act="' +
        (editing ? "saveHoldingEdit" : "addHolding") + '">' +
        (editing ? "保存修改" : "确认添加") + "</button>" +

      '<div class="hold-note fine">' +
        "<b>股数</b><p>填券商回单上的实际成交股数，零股就填零股（比如 300）。</p>" +
        "<b>成交价</b><p>填成交均价，不是现价、也不是昨收。填错了删掉重加就行。</p>" +
        "<b>手续费为什么要填</b><p>加上它成本价才是你真实付出的单价，卖出算盈亏时才不会把券商的钱算成自己赚的。</p>" +
        "<b>买入日期</b><p>填券商回单上的成交日。分红到账时按它算持有天数，决定这笔分红扣多少税。</p>" +
        "<b>同一只再加一次</b><p>不会开新行：股数相加，成交价按股数加权，手续费累加，日期取最早那次（算持有期从第一次买入起）。</p>" +
      "</div>";
  }

  function viewHoldingNew() {
    return holdFormHtml("new");
  }

  function viewHoldingEdit() {
    return holdFormHtml("edit") +
      '<button class="btn-ghost sd-del-hold" data-act="delHolding" data-id="' +
        esc(ui.editHoldingId) + '">删除这只持仓</button>' +
      '<div class="fine-inline" style="text-align:center;padding:0 22px 26px">' +
        "删掉不会动已经记过的分红流水；想改数字用上面的「保存修改」。</div>";
  }



  /* ================= 视图：复利计算器 =================
     纯本地算，不联网：本金 + 每期追加 + 年化 + 年数 → 期末总额。
     复利用「有效月利率」（(1+年化)^(1/12)-1），跟银行/基金 App 的口径一致，
     不是简单地拿年化除以 12 —— 后者算出来会偏高一点点，用户对不上账就会怀疑。 */

  function compoundState() {
    if (!ui.compound) {
      ui.compound = { principal: 100000, monthly: 2000, rate: 5, years: 20, mode: "month" };
    }
    return ui.compound;
  }

  /* 一次性算完：返回 { fv, invested, gain, multiple, curve, doublings } */
  function compoundCalc(c) {
    c = c || compoundState();
    var P = Number(c.principal) || 0;
    var M = Number(c.monthly) || 0;
    var years = Math.max(0, Math.min(60, Number(c.years) || 0));
    var annual = (Number(c.rate) || 0) / 100;
    var monthlyMode = c.mode !== "year";

    var curve = [];
    var fv, invested;

    if (monthlyMode) {
      var r = annual > -1 ? Math.pow(1 + annual, 1 / 12) - 1 : 0;
      var months = Math.round(years * 12);
      fv = P;
      invested = P;
      for (var m = 1; m <= months; m++) {
        fv = fv * (1 + r) + M;
        invested += M;
        if (m % 12 === 0) {
          curve.push({ year: m / 12, invested: invested, total: fv });
        }
      }
    } else {
      var rr = annual;
      fv = P;
      invested = P;
      for (var y = 1; y <= years; y++) {
        fv = fv * (1 + rr) + M * 12;   // 年追加 = 月追加 × 12，年末一次性投入
        invested += M * 12;
        curve.push({ year: y, invested: invested, total: fv });
      }
    }
    if (years === 0) { fv = P; invested = P; }

    var doublings = 0;
    if (annual > 0) doublings = Math.log(2) / Math.log(1 + annual);

    return {
      fv: fv,
      invested: invested,
      gain: fv - invested,
      multiple: invested > 0 ? fv / invested : 0,
      years: years,
      curve: curve,
      doublings: doublings,
      monthlyMode: monthlyMode
    };
  }

  /* 曲线：累计投入 vs 期末总额 */
  function compoundSvg(res) {
    var c = res.curve;
    if (!c.length) return "";
    var W = 340, H = 150, L = 6, R = 10, T = 12, B = 20;
    var maxV = 0;
    c.forEach(function (d) { if (d.total > maxV) maxV = d.total; if (d.invested > maxV) maxV = d.invested; });
    if (!(maxV > 0)) return "";
    maxV *= 1.06;
    function X(i) { return L + (i / Math.max(1, c.length - 1)) * (W - L - R); }
    function Y(v) { return T + (maxV - v) / maxV * (H - T - B); }
    function path(key) {
      return c.map(function (d, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(d[key]).toFixed(1); }).join(" ");
    }
    var out = [];
    out.push('<line x1="' + L + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(0).toFixed(1) + '" stroke="#E4EFF5"/>');
    out.push('<path d="' + path("invested") + '" fill="none" stroke="#9aa4ad" stroke-width="1.4" stroke-dasharray="4 3"/>');
    out.push('<path d="' + path("total") + '" fill="none" stroke="#1E6E96" stroke-width="1.9"/>');
    out.push('<text x="' + (W - R) + '" y="' + (Y(maxV) + 10).toFixed(1) + '" text-anchor="end" font-size="9" fill="#767680">' +
      fmtMoneyShort(maxV * 100) + "</text>");
    out.push('<text x="' + L + '" y="' + (H - 6) + '" font-size="9" fill="#767680">第 1 年</text>');
    out.push('<text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end" font-size="9" fill="#767680">第 ' + c.length + " 年</text>");
    return '<svg class="pl-svg" viewBox="0 0 ' + W + " " + H + '">' + out.join("") + "</svg>" +
      '<div class="pl-legend">' +
        '<span class="pl-lg"><i style="background:#9aa4ad"></i>累计投入</span>' +
        '<span class="pl-lg"><i style="background:#1E6E96"></i>期末总额</span>' +
      "</div>";
  }

  /* ================= C5 · 分红再投模拟 DRIP（2026-12-20） =================
     持仓 → /dividends/{code} 的 ex_date + cash_div_pretax → 每年按 ex_date 当日价买回
     默认 10 年。 */
  function dripSim(years) {
    var hs = holdingStats();
    if (!hs.list.length) return null;
    // 简单口径：用当前持仓总股数、当前每股派息（按 entries 里「股息」÷ 当前总股数估算）
    // 不真调 /dividends 接口（避免网络请求），用「每股年分红 = 最近一年股息总收入 ÷ 总股数」
    var totalShares = hs.list.reduce(function (a, h) { return a + h.shares; }, 0);
    if (!totalShares) return null;
    var yearKey = String(new Date().getFullYear());
    var y = yearFlow(yearKey);
    var divPerShare = totalShares > 0 ? y.div / totalShares : 0;
    var avgPrice = totalShares > 0 ? hs.mv / totalShares : 0;
    if (!divPerShare || !avgPrice) return null;

    // 按 5% 年分红增长（假设口径）
    var shareCount = totalShares;
    var annualDiv = divPerShare * totalShares;
    var curve = [];
    for (var y1 = 1; y1 <= years; y1++) {
      // 当年分红 → 按当年价格买回
      var priceY = avgPrice * Math.pow(1.03, y1 - 1);
      var newShares = annualDiv / priceY;
      shareCount += newShares;
      annualDiv = divPerShare * Math.pow(1.03, y1 - 1) * shareCount;
      curve.push({
        year: y1,
        shares: Math.round(shareCount),
        mv: Math.round(shareCount * priceY),
        annualDiv: Math.round(annualDiv)
      });
    }
    return { curve: curve, startShares: totalShares, startDiv: Math.round(divPerShare * totalShares) };
  }

  /* ================= C6 · 股息税后（2026-12-20） =================
     持股 ≥1 年免、1 月~1 年 10%、<1 月 20% */
  function divTaxRate(heldDays) {
    if (heldDays == null) return { rate: 0, note: "持有>1年免" };  // 没数据按免
    if (heldDays >= 365) return { rate: 0, note: "满 1 年免" };
    if (heldDays >= 30) return { rate: 0.10, note: "1月~1年 10%" };
    return { rate: 0.20, note: "<1月 20%" };
  }

  function afterTaxDiv(pretaxCents, heldDays) {
    var t = divTaxRate(heldDays);
    return {
      rate: t.rate, note: t.note,
      afterTax: Math.round(pretaxCents * (1 - t.rate))
    };
  }

  function viewCompound() {
    var c = compoundState();
    var res = compoundCalc(c);
    var head = '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>复利计算器</h1>' +
      '<div class="icon-btn"></div></div>';

    function chips(act, key, list, fmt) {
      return list.map(function (v) {
        return '<span class="hfee-q' + (Number(c[key]) === v ? " on" : "") +
          '" data-act="' + act + '" data-k="' + key + '" data-v="' + v + '">' + fmt(v) + "</span>";
      }).join("");
    }

    var form = '<div class="card ov-card">' +
      '<div class="field-row"><label>初始本金</label>' +
        '<input data-act="cpPrincipal" type="number" inputmode="decimal" value="' + esc(String(c.principal)) + '">' +
      "</div>" +
      '<div class="chips-scroll hfee-row">' +
        chips("cpSet", "principal", [0, 10000, 50000, 100000], function (v) { return v ? (v / 10000) + "万" : "没有"; }) +
      "</div>" +
      '<div class="field-row"><label>每月追加</label>' +
        '<input data-act="cpMonthly" type="number" inputmode="decimal" value="' + esc(String(c.monthly)) + '">' +
      "</div>" +
      '<div class="chips-scroll hfee-row">' +
        chips("cpSet", "monthly", [0, 1000, 3000, 5000], function (v) { return v ? v + "元" : "不追加"; }) +
      "</div>" +
      '<div class="field-row"><label>年化收益</label>' +
        '<input data-act="cpRate" type="number" inputmode="decimal" value="' + esc(String(c.rate)) + '">' +
        '<span class="hint" style="margin-left:8px">%</span>' +
      "</div>" +
      '<div class="chips-scroll hfee-row">' +
        chips("cpSet", "rate", [2, 3, 5, 8], function (v) { return v + "%"; }) +
      "</div>" +
      '<div class="field-row"><label>投多少年</label>' +
        '<input data-act="cpYears" type="number" inputmode="numeric" value="' + esc(String(c.years)) + '">' +
        '<span class="hint" style="margin-left:8px">年</span>' +
      "</div>" +
      '<div class="chips-scroll hfee-row">' +
        chips("cpSet", "years", [5, 10, 20, 30], function (v) { return v + "年"; }) +
      "</div>" +
      '<div class="chips-scroll hfee-row">' +
        '<span class="hfee-q' + (c.mode !== "year" ? " on" : "") + '" data-act="cpMode" data-v="month">按月复利</span>' +
        '<span class="hfee-q' + (c.mode === "year" ? " on" : "") + '" data-act="cpMode" data-v="year">按年复利</span>' +
      "</div>" +
    "</div>";

    var sum = '<div class="card ov-card">' +
      '<div class="card-title">' + c.years + " 年后" + "</div>" +
      '<div class="pl-big">期末 <b>¥' + money(res.fv * 100) + "</b></div>" +
      '<div class="pl-grid">' +
        '<div><i>累计投入</i><b>¥' + money(res.invested * 100) + "</b></div>" +
        '<div><i>其中收益</i><b>¥' + money(res.gain * 100) + "</b></div>" +
        '<div><i>变成几倍</i><b>' + res.multiple.toFixed(2) + " 倍</b></div>" +
        '<div><i>翻倍需要</i><b>' + (res.doublings ? res.doublings.toFixed(1) + " 年" : "—") + "</b></div>" +
      "</div>" +
      '<div class="fine-inline">' +
        (res.monthlyMode ? "按月复利：" : "按年复利：") +
        "有效月利率 (1+年化)^(1/12)−1，每月末追加；" +
        "「翻倍需要」= 72 法则的精确版 ln2 / ln(1+年化)。" +
      "</div>" +
    "</div>";

    var chart = res.curve.length > 1
      ? '<div class="card ov-card"><div class="card-title">钱怎么长起来的</div>' + compoundSvg(res) + "</div>"
      : "";

    var rows = res.curve.map(function (d) {
      return '<div class="pl-row">' +
        '<div class="pl-row-h"><b>第 ' + d.year + " 年</b>" +
          '<span class="hint">' + fmtMoneyShort(d.total * 100) + "</span></div>" +
        '<div class="pl-row-b">累计投入 ' + fmtMoneyShort(d.invested * 100) +
          " · 收益 " + fmtMoneyShort((d.total - d.invested) * 100) + "</div>" +
      "</div>";
    }).join("");
    var table = rows
      ? '<div class="card ov-card"><div class="card-title">逐年</div>' +
        '<div class="cmp-scroll">' + rows + "</div></div>"
      : "";

    // 2026-12-20 · C5 DRIP 分红再投模拟（默认 10 年）
    var drip = dripSim(10);
    var dripHtml = "";
    if (drip) {
      var last = drip.curve[drip.curve.length - 1];
      var rows5 = drip.curve.map(function (d) {
        return '<div class="pl-row">' +
          '<div class="pl-row-h"><b>第 ' + d.year + " 年</b>" +
            '<span class="hint">' + fmtMoneyShort(d.mv) + "</span></div>" +
          '<div class="pl-row-b">' + d.shares.toLocaleString() + " 股 · 年分红 " + fmtMoneyShort(d.annualDiv) + "</div>" +
        "</div>";
      }).join("");
      dripHtml = '<div class="card ov-card"><div class="card-title">分红再投模拟（DRIP · 10 年）</div>' +
        '<div class="pl-big">10 年后股数 <b>' + last.shares.toLocaleString() + "</b></div>" +
        '<div class="pl-grid">' +
          '<div><i>现在股数</i><b>' + drip.startShares.toLocaleString() + "</b></div>" +
          '<div><i>10 年后市值</i><b>¥' + money(last.mv) + "</b></div>" +
          '<div><i>10 年后年分红</i><b>¥' + money(last.annualDiv) + "</b></div>" +
          '<div><i>现在年分红</i><b>¥' + money(drip.startDiv) + "</b></div>" +
        "</div>" +
        '<div class="fine-inline">假设：分红每年按 3% 增长，价格也按 3% 涨；按当前持仓和股息总额推算，不调接口。</div>' +
        '<div class="cmp-scroll">' + rows5 + "</div>" +
      "</div>";
    }

    return head + form + sum + chart + table + dripHtml +
      '<div class="fine-inline" style="text-align:center;padding-bottom:26px">' +
        "算的是数学，不是承诺：真实收益会上下起伏，还会被通胀吃掉一部分。</div>";
  }

  /* ================= F1 · 分红日历（2026-12-18） =================
     学理杏仁/雪球的「分红日历」。
     数据 = 持仓 ∩ /dividends/{code} 接口返回的近 24 个月分红。
     除权日用空心点（ex），派息日用实心点（pay）；点开看当日明细。
     顶部一张卡：下一个派息日还有 N 天 · 预计 ¥xx */
  var dcState = { month: "", data: {}, loading: false, err: "" };

  function dcInit() {
    if (!dcState.month) {
      var d = new Date();
      dcState.month = d.getFullYear() + "-" + pad(d.getMonth() + 1);
    }
  }

  /* 拉所有持仓的分红，返回 { code: [{ex_date, pay_date, dps, shares, name}] } */
  function dcLoadAll(cb) {
    var hs = (db.holdings || []);
    if (!hs.length) { cb({}); return; }
    var keys = hs.map(function (h) { return h.code; });
    Promise.all(keys.map(function (code) {
      return apiFetch("/dividends/" + encodeURIComponent(code), {}).then(function (r) {
        if (!r.ok) return { code: code, items: [] };
        return { code: code, items: r.body || [] };
      }).catch(function () { return { code: code, items: [] }; });
    })).then(function (arr) {
      var out = {};
      arr.forEach(function (x) {
        var hold = hs.filter(function (h) { return h.code === x.code; })[0];
        var shares = hold ? Number(hold.shares) || 0 : 0;
        var name = hold ? (hold.name || x.code) : x.code;
        out[x.code] = (x.items || []).filter(function (d) {
          return d.ex_date && Number(d.cash_div_pretax) > 0;
        }).map(function (d) {
          return {
            ex_date: d.ex_date,
            pay_date: d.pay_date || "",
            dps: Number(d.cash_div_pretax) || 0,
            shares: shares,
            name: name,
            amountCents: Math.round((Number(d.cash_div_pretax) || 0) * shares * 100)
          };
        });
      });
      cb(out);
    });
  }

  function viewDividendCal(params) {
    dcInit();
    var month = (params && params.m) || dcState.month;
    dcState.month = month;
    var parts = month.split("-");
    var year = Number(parts[0]);
    var mIdx = Number(parts[1]) - 1;
    var today = ymd(new Date());

    // 月历：7 列，从当月 1 号开始
    var first = new Date(year, mIdx, 1);
    var startOffset = (first.getDay() + 6) % 7;  // 周一起
    var daysInMonth = new Date(year, mIdx + 1, 0).getDate();
    var cells = [];
    for (var i = 0; i < startOffset; i++) cells.push({ out: true });
    for (var d = 1; d <= daysInMonth; d++) {
      var ymdStr = year + "-" + pad(mIdx + 1) + "-" + pad(d);
      cells.push({ out: false, day: d, ymd: ymdStr });
    }
    // 补齐到 7 的倍数
    while (cells.length % 7) cells.push({ out: true });

    // 拉分红数据（异步）
    if (!dcState.data[month]) {
      dcState.loading = true;
      dcState.err = "";
      dcLoadAll(function (all) {
        dcState.data[month] = all;
        dcState.loading = false;
        render();
      });
    }

    // 当月所有分红行（合并）
    var allDivs = [];
    Object.keys(dcState.data[month] || {}).forEach(function (code) {
      dcState.data[month][code].forEach(function (d) {
        if (d.ex_date && d.ex_date.indexOf(month) === 0) allDivs.push(Object.assign({ code: code, type: "ex" }, d));
        if (d.pay_date && d.pay_date.indexOf(month) === 0) allDivs.push(Object.assign({ code: code, type: "pay" }, d));
      });
    });

    // 顶部 hero：找「下一个派息日」
    var futureEx = [], futurePay = [];
    Object.keys(dcState.data[month] || {}).forEach(function (code) {
      dcState.data[month][code].forEach(function (d) {
        if (d.ex_date && d.ex_date >= today) futureEx.push(d);
        if (d.pay_date && d.pay_date >= today) futurePay.push(d);
      });
    });
    futureEx.sort(function (a, b) { return a.ex_date < b.ex_date ? -1 : 1; });
    futurePay.sort(function (a, b) { return a.pay_date < b.pay_date ? -1 : 1; });
    var nextEx = futureEx[0], nextPay = futurePay[0];
    function daysTo(dstr) {
      if (!dstr) return null;
      return Math.ceil((new Date(dstr + "T00:00:00") - new Date(today + "T00:00:00")) / 86400000);
    }

    var heroHtml = '<div class="dc-hero">' +
      '<div class="label">下一个派息</div>';
    if (nextPay) {
      var d = daysTo(nextPay.pay_date);
      heroHtml += '<div class="num">还有 ' + d + ' 天 · ¥' + money(nextPay.amountCents) + "</div>" +
        '<div class="sub">' + esc(nextPay.name) + " · " + esc(nextPay.pay_date) + "</div>";
    } else if (nextEx) {
      var d2 = daysTo(nextEx.ex_date);
      heroHtml += '<div class="num">还有 ' + d2 + " 天除权 · ¥" + money(nextEx.amountCents) + "</div>" +
        '<div class="sub">' + esc(nextEx.name) + " · " + esc(nextEx.ex_date) + "</div>";
    } else {
      heroHtml += '<div class="num">本月无派息</div>' +
        '<div class="sub">持仓里的股票这个月不派息</div>';
    }
    heroHtml += "</div>";

    // 月历
    var wd = ["一", "二", "三", "四", "五", "六", "日"].map(function (w) { return '<div class="wd">' + w + "</div>"; }).join("");
    var gridHtml = '<div class="dc-grid">' + wd;
    cells.forEach(function (c) {
      if (c.out) { gridHtml += '<div class="dc-day out"></div>'; return; }
      var todayCls = c.ymd === today ? " today" : "";
      var divsToday = allDivs.filter(function (d) {
        return (d.type === "ex" && d.ex_date === c.ymd) || (d.type === "pay" && d.pay_date === c.ymd);
      });
      var dots = divsToday.map(function (d) {
        return '<span class="dot ' + (d.type === "ex" ? "ex" : "pay") + '"></span>';
      }).join("");
      gridHtml += '<div class="dc-day' + todayCls + '" data-act="dcPickDay" data-v="' + c.ymd + '">' +
        '<span class="num">' + c.day + "</span>" +
        (dots ? '<span class="dots">' + dots + "</span>" : "") +
        "</div>";
    });
    gridHtml += "</div>";

    // 列表：本月分红明细
    var listHtml = "";
    if (allDivs.length) {
      listHtml = '<div class="dc-list">' + allDivs.map(function (d) {
        // 2026-12-20 · C6 加税后：找 holding 对应的 heldDays
        var h = (db.holdings || []).filter(function (x) { return x.code === d.code; })[0];
        var heldDays = null;
        if (h && h.buyDay && /^\d{4}-\d{2}-\d{2}$/.test(h.buyDay)) {
          heldDays = Math.max(0, Math.floor((Date.now() - new Date(h.buyDay + "T00:00:00").getTime()) / 86400000));
        }
        var tax = afterTaxDiv(d.amountCents, heldDays);
        return '<div class="list-row">' +
          '<div class="nm">' + esc(d.name) + " · " + (d.type === "ex" ? "除权" : "派息") + "</div>" +
          '<div class="meta">' + esc(d.code) + " · " + (d.type === "ex" ? esc(d.ex_date) : esc(d.pay_date)) +
          " · 每股 " + d.dps.toFixed(3) + " × " + d.shares + " 股</div>" +
          '<div class="amt">¥' + money(d.amountCents) + ' <span style="font-size:10px;color:var(--txt-dim)">→ 税后 ¥' + money(tax.afterTax) + "（" + tax.note + "）</span></div>" +
        "</div>";
      }).join("") + "</div>";
    } else if (dcState.loading) {
      listHtml = '<div class="dc-list"><div class="list-row"><div class="nm">加载持仓分红…</div></div></div>';
    }

    var head = '<div class="topbar">' +
      '<div class="icon-btn" data-act="back"></div><h1>分红日历</h1><div class="icon-btn"></div></div>';
    var nav = '<div class="dc-nav">' +
      '<span class="navh"><span data-act="dcPrevMonth">‹</span></div>' +
      '<b>' + year + " 年 " + (mIdx + 1) + " 月</b>" +
      '<span class="navh"><span data-act="dcNextMonth">›</span></span>' +
    "</div>";
    var legend = '<div class="dc-legend">' +
      '<span class="leg"><span class="dot ex"></span>除权日</span>' +
      '<span class="leg"><span class="dot pay"></span>派息日</span>' +
    "</div>";

    return '<div class="dc-wrap">' + head + heroHtml + nav + gridHtml + legend + listHtml + "</div>";
  }

  /* ================= D1 · 收支日历（2026-12-19） =================
     跟 F1 分红日历同一套月历组件。
     每天：当日净额（支出红/收入绿/无则淡灰点）。
     点一天：看当天明细。 */
  var calState = { month: "" };

  function calInit() {
    if (!calState.month) {
      var d = new Date();
      calState.month = d.getFullYear() + "-" + pad(d.getMonth() + 1);
    }
  }

  function calDayAgg(ymd) {
    // 当天所有 entry 的 out/in 净额
    var outSum = 0, inSum = 0;
    (db.entries || []).forEach(function (e) {
      if (e.day !== ymd) return;
      if (e.flow === "out") outSum += e.cents || 0;
      else if (e.flow === "in") inSum += e.cents || 0;
    });
    return { outSum: outSum, inSum: inSum, net: inSum - outSum };
  }

  function viewCalendar(params) {
    calInit();
    var month = (params && params.m) || calState.month;
    calState.month = month;
    var parts = month.split("-");
    var year = Number(parts[0]);
    var mIdx = Number(parts[1]) - 1;
    var today = ymd(new Date());
    var pickDay = (params && params.d) || "";

    // 月历
    var first = new Date(year, mIdx, 1);
    var startOffset = (first.getDay() + 6) % 7;
    var daysInMonth = new Date(year, mIdx + 1, 0).getDate();
    var cells = [];
    for (var i = 0; i < startOffset; i++) cells.push({ out: true });
    for (var d = 1; d <= daysInMonth; d++) {
      cells.push({ out: false, day: d, ymd: year + "-" + pad(mIdx + 1) + "-" + pad(d) });
    }
    while (cells.length % 7) cells.push({ out: true });

    var wd = ["一", "二", "三", "四", "五", "六", "日"].map(function (w) { return '<div class="wd">' + w + "</div>"; }).join("");
    var gridHtml = '<div class="dc-grid">' + wd;
    cells.forEach(function (c) {
      if (c.out) { gridHtml += '<div class="dc-day out"></div>'; return; }
      var todayCls = c.ymd === today ? " today" : "";
      var pickCls = c.ymd === pickDay ? " picked" : "";
      var agg = calDayAgg(c.ymd);
      var dotCls = agg.net > 0 ? "pay" : agg.net < 0 ? "ex" : "";
      var dot = dotCls ? '<span class="dot ' + dotCls + '"></span>' : "";
      // 当日净显示（小数字）
      var numShow = "";
      if (agg.outSum > 0 || agg.inSum > 0) {
        numShow = '<span class="dnum ' + (agg.net > 0 ? "in" : "out") + '">' +
          (agg.net > 0 ? "+" : "-") + money(Math.abs(agg.net)) + "</span>";
      }
      gridHtml += '<div class="dc-day' + todayCls + pickCls + '" data-act="calPickDay" data-v="' + c.ymd + '">' +
        '<span class="num">' + c.day + "</span>" +
        (numShow ? '<span class="dline">' + numShow + "</span>" : "") +
        (dot ? '<span class="dots">' + dot + "</span>" : "") +
      "</div>";
    });
    gridHtml += "</div>";

    // 当天明细（如果 pickDay）
    var detailHtml = "";
    if (pickDay) {
      var rows = (db.entries || []).filter(function (e) { return e.day === pickDay; });
      detailHtml = '<div class="dc-list">' +
        '<div class="list-row"><div class="nm">' + pickDay + " · " + rows.length + " 笔</div>" +
        '<div class="meta">点别的日子切换</div></div>';
      rows.forEach(function (e) {
        var t = tagById(e.tagId) || { name: "?" };
        detailHtml += '<div class="list-row">' +
          '<div class="nm">' + esc(t.name) + (e.memo ? " · " + esc(e.memo) : "") + "</div>" +
          '<div class="meta">' + esc(e.walletId) + "</div>" +
          '<div class="amt ' + (e.flow === "in" ? "in" : "out") + '">' +
          (e.flow === "in" ? "+" : "-") + money(e.cents) + "</div>" +
        "</div>";
      });
      detailHtml += "</div>";
    }

    var head = '<div class="topbar">' +
      '<div class="icon-btn" data-act="back"></div><h1>收支日历</h1><div class="icon-btn"></div></div>';
    var nav = '<div class="dc-nav">' +
      '<span class="navh"><span data-act="calPrevMonth">‹</span></div>' +
      '<b>' + year + " 年 " + (mIdx + 1) + " 月</b>" +
      '<span class="navh"><span data-act="calNextMonth">›</span></span>' +
    "</div>";
    var legend = '<div class="dc-legend">' +
      '<span class="leg"><span class="dot pay"></span>收入日（净正）</span>' +
      '<span class="leg"><span class="dot ex"></span>支出日（净负）</span>' +
    "</div>";

    return '<div class="dc-wrap">' + head + nav + gridHtml + legend + detailHtml + "</div>";
  }

  /* ================= B1 · 预算（2026-12-19） =================
     月总预算 + 分类预算（localStorage 存）
     YNAB「给每一块钱派活」：收入 − 已分配 = 待分配
     显示：本月已花 / 预算 / 还剩 / 日均可用 */
  function loadBudget() {
    try {
      var b = JSON.parse(localStorage.getItem("budget_v1") || "{}");
      if (!b.month) b.month = {};
      if (!b.cat) b.cat = {};
      return b;
    } catch (e) { return { month: {}, cat: {} }; }
  }
  function saveBudget(b) { localStorage.setItem("budget_v1", JSON.stringify(b)); }

  function viewBudget(params) {
    var b = loadBudget();
    var month = (params && params.m) || (new Date().getFullYear() + "-" + pad(new Date().getMonth() + 1));
    var monthNum = b.month[month] || 0;   // 月总预算（分）

    // 本月已花（按 out 算）
    var monthIn = 0, monthOut = 0;
    (db.entries || []).forEach(function (e) {
      if (e.day && e.day.indexOf(month) === 0) {
        if (e.flow === "out") monthOut += e.cents || 0;
        else if (e.flow === "in") monthIn += e.cents || 0;
      }
    });

    // 分类已花（按 tagId 聚合）
    var catSpent = {};
    (db.entries || []).forEach(function (e) {
      if (e.day && e.day.indexOf(month) === 0 && e.flow === "out") {
        catSpent[e.tagId] = (catSpent[e.tagId] || 0) + e.cents;
      }
    });

    // YNAB「待分配」
    var allocated = Object.keys(b.cat).reduce(function (a, k) { return a + (b.cat[k] || 0); }, 0);
    var toAllocate = monthIn - allocated;

    // 日均可用
    var daysInMonth = new Date(Number(month.split("-")[0]), Number(month.split("-")[1]), 0).getDate();
    var today = new Date();
    var isCurMonth = today.getFullYear() === Number(month.split("-")[0]) && (today.getMonth() + 1) === Number(month.split("-")[1]);
    var dayOfMonth = isCurMonth ? today.getDate() : daysInMonth;
    var daysLeft = Math.max(1, daysInMonth - dayOfMonth + 1);
    var remain = Math.max(0, monthNum - monthOut);
    var daily = Math.floor(remain / daysLeft);

    var head = '<div class="topbar">' +
      '<div class="icon-btn" data-act="back"></div><h1>预算 · ' + month + "</h1><div class=\"icon-btn\"></div></div>";

    // 月总预算卡
    var pct = monthNum > 0 ? Math.min(100, (monthOut / monthNum) * 100) : 0;
    var monthCard = '<div class="dp-card">' +
      '<div class="dp-cap"><span>本月总预算</span><span><b>¥' + money(monthNum) + "</b></span></div>" +
      '<div class="dp-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="dp-num">已花 <b>¥' + money(monthOut) + "</b> · 还剩 <b>¥" + money(remain) + "</b>" +
      " · 日均可用 <b>¥" + money(daily) + " / 天</b></div>" +
      '<div class="dp-section"><h4>「给每一块钱派活」</h4>' +
      '<div class="dp-row"><span class="nm">本月收入</span><span class="amt">¥' + money(monthIn) + "</span></div>" +
      '<div class="dp-row"><span class="nm">已分配到分类</span><span class="amt">¥' + money(allocated) + "</span></div>" +
      '<div class="dp-row ' + (toAllocate >= 0 ? "done" : "todo") + '"><span class="nm">待分配（还没派活的钱）</span><span class="amt">¥' + money(toAllocate) + "</span></div>" +
      "</div>" +
      '<div class="dp-section"><h4>设月预算</h4>' +
      '<input type="text" class="budget-input" data-act="budgetMonth" placeholder="输入金额（元）">' +
      "</div>" +
    "</div>";

    // 分类预算列表
    var catRows = "";
    var outTags = db.tags.filter(function (t) { return t.flow === "out"; });
    outTags.forEach(function (t) {
      var budget = b.cat[t.id] || 0;
      var spent = catSpent[t.id] || 0;
      var pct2 = budget > 0 ? Math.min(100, (spent / budget) * 100) : 0;
      var over = budget > 0 && spent > budget;
      catRows += '<div class="dp-row ' + (over ? "todo" : "") + '">' +
        '<span class="nm">' + esc(t.name) + " · " + money(spent) + " / " + money(budget) + "</span>" +
        '<span class="amt">' + (budget > 0 ? pct2.toFixed(0) + "%" : "—") + "</span>" +
      "</div>";
    });

    var catCard = '<div class="dp-card">' +
      '<div class="dp-section"><h4>分类预算</h4>' + catRows + "</div>" +
    "</div>";

    return head + monthCard + catCard;
  }

  /* ================= B3 · 存钱计划（2026-12-19b） =================
     存钱目标列表：名称 + 目标金额 + 已存 + 进度条
     点「存一笔」加金额。存 localStorage。 */
  function loadSavings() {
    try { return JSON.parse(localStorage.getItem("saving_v1") || "[]"); } catch (e) { return []; }
  }
  function saveSavings(l) { localStorage.setItem("saving_v1", JSON.stringify(l)); }

  function viewSaving(params) {
    var list = loadSavings() || [];
    var head = '<div class="topbar">' +
      '<div class="icon-btn" data-act="back"></div><h1>存钱计划</h1>' +
      '<div class="icon-btn" data-act="savingNew">＋</div></div>';

    if (!list.length) {
      return head + '<div class="empty"><span class="big-emoji">🏦</span>还没有存钱目标。' +
        '「存 1 万旅行基金」「存 5 万首付」这种长期目标，进度条会一直提醒你。' +
        '<div class="empty-act" data-act="savingNew">新建目标 ›</div></div>';
    }

    var cards = list.map(function (g) {
      var pct = g.target > 0 ? Math.min(100, (g.saved || 0) / g.target * 100) : 0;
      var remain = Math.max(0, (g.target || 0) - (g.saved || 0));
      return '<div class="dp-card">' +
        '<div class="dp-cap"><span>' + esc(g.name) + '</span><span>' + pct.toFixed(0) + "%</span></div>" +
        '<div class="dp-bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="dp-num">已存 <b>¥' + money(g.saved || 0) + "</b> / 目标 <b>¥" + money(g.target) + "</b>" +
        " · 还剩 <b>¥" + money(remain) + "</b></div>" +
        '<div class="dp-section">' +
          '<button class="qk-repeat" data-act="savingAdd" data-v="' + g.id + '">存一笔 +</button>' +
          '<button class="qk-repeat" data-act="savingDel" data-v="' + g.id + '" style="margin-top:6px">🗑 删除</button>' +
        "</div>" +
      "</div>";
    }).join("");

    return head + cards;
  }

  /* ================= B4 · 分期/借贷（2026-12-20b） =================
     列表：名称 + 总本金 + 期数 + 每期金额 + 起始日
     每月到期复用周期记账那套 pendingBar「待确认」生成一条支出
     localStorage 存 installment_v1 */
  function loadInstallments() {
    try { return JSON.parse(localStorage.getItem("installment_v1") || "[]"); } catch (e) { return []; }
  }
  function saveInstallments(l) { localStorage.setItem("installment_v1", JSON.stringify(l)); }

  function viewInstallment(params) {
    var list = loadInstallments() || [];
    var head = '<div class="topbar">' +
      '<div class="icon-btn" data-act="back"></div><h1>分期 / 借贷</h1>' +
      '<div class="icon-btn" data-act="installmentNew">＋</div></div>';

    if (!list.length) {
      return head + '<div class="empty"><span class="big-emoji">💳</span>还没有分期。' +
        '信用卡分期 / 房贷月供 / 亲友借款，到期会在账单顶部提示确认。' +
        '<div class="empty-act" data-act="installmentNew">新建一笔 ›</div></div>';
    }

    var cards = list.map(function (g) {
      // 算已还 N 期（从 startMonth 到今天，按月数）
      var sm = g.startMonth || "2026-01";
      var now = new Date();
      var nowYm = now.getFullYear() + "-" + pad(now.getMonth() + 1);
      var startY = Number(sm.slice(0, 4));
      var startM = Number(sm.slice(5, 7));
      var nowY = Number(nowYm.slice(0, 4));
      var nowM = Number(nowYm.slice(5, 7));
      var elapsed = (nowY - startY) * 12 + (nowM - startM);
      var paidN = Math.min(g.periods || 0, Math.max(0, elapsed + 1));
      var remain = Math.max(0, g.periods - paidN);
      var remainPct = g.periods > 0 ? (remain / g.periods * 100) : 0;
      return '<div class="dp-card">' +
        '<div class="dp-cap"><span>' + esc(g.name) + '</span><span>剩 ' + remainPct.toFixed(0) + "%</span></div>" +
        '<div class="dp-bar"><i style="width:' + remainPct + '%"></i></div>' +
        '<div class="dp-num">已还 <b>' + paidN + " / " + (g.periods || 0) + "</b> 期" +
        " · 每期 <b>¥" + money(g.perCents || 0) + "</b>" +
        (g.startMonth ? " · 起 " + esc(g.startMonth) : "") + "</div>" +
        '<div class="dp-section">' +
          '<button class="qk-repeat" data-act="installmentDel" data-v="' + g.id + '">🗑 删除</button>' +
        "</div>" +
      "</div>";
    }).join("");

    return head + cards;
  }

  /* ================= B4 · 分期到期检查（每月 1 号生成待确认） =================
     在 viewBook 的 recurPendingHtml 旁边渲染 */
  function renderInstallmentPending() {
    var today = ymd(new Date());
    var todayYm = today.slice(0, 7);
    var list = loadInstallments() || [];
    var out = [];
    list.forEach(function (g) {
      if (!g.startMonth) return;
      // 已结束（超过 periods）
      var sm = g.startMonth;
      var startY = Number(sm.slice(0, 4));
      var startM = Number(sm.slice(5, 7));
      var nowY = Number(today.slice(0, 4));
      var nowM = Number(today.slice(5, 7));
      var elapsed = (nowY - startY) * 12 + (nowM - startM);
      if (elapsed < 0) return;
      if (elapsed >= (g.periods || 0)) return;
      // 幂等：这个月已生成过就跳过
      g._done = g._done || [];
      if (g._done.indexOf(todayYm) >= 0) return;
      // 每月 1 号生成（今天是 1 号才算）
      if (Number(today.slice(8, 10)) !== 1) return;
      out.push(g);
    });
    if (!out.length) return "";
    return out.map(function (g) {
      return '<div class="pending-bar recur-bar" data-act="installmentConfirm" data-v="' + g.id + '">' +
        '<i class="pb-dot"></i>' +
        '<span>分期：' + esc(g.name) + " · 第 " + (g._done.length + 1) + " / " + (g.periods || 0) + " 期 · ¥" + money(g.perCents || 0) + "</span>" +
        '<span class="recur-actions">' +
          '<em class="ok" data-act="installmentConfirmOk" data-v="' + g.id + '">确认</em>' +
          '<em class="no" data-act="installmentConfirmNo" data-v="' + g.id + '">忽略</em>' +
        "</span>" +
      "</div>";
    }).join("");
  }

  /* ================= A5 · 周期记账（2026-12-19） =================
     每月/每周自动生成「待确认」一条，点确认才入账。
     存 localStorage，到日子自动在账单页 pendingBar 生成。
     幂等：同一天不重复生成。 */
  function loadRecurs() {
    try { return JSON.parse(localStorage.getItem("recur_v1") || "[]"); } catch (e) { return []; }
  }
  function saveRecurs(l) { localStorage.setItem("recur_v1", JSON.stringify(l)); }

  // 算今天该生成几条待确认（按月/周）
  // 2026-12-19b 改：每月 r.day 大于当月天数时，用月末那天兜底（如 31 号 → 2 月 28 号）
  function recursDueToday() {
    var today = ymd(new Date());
    var now = new Date();
    var y = now.getFullYear(), m = now.getMonth();
    var daysInCurMonth = new Date(y, m + 1, 0).getDate();
    var out = [];
    (loadRecurs() || []).forEach(function (r) {
      if (r.endDate && r.endDate < today) return;   // 已结束
      if (r.startDate && r.startDate > today) return;
      // 幂等：今天已生成过就跳过
      if (r._done && r._done.indexOf(today) >= 0) return;
      if (r.freq === "monthly") {
        // 每月 r.day 号；月小用月末那天兜底
        var dayOfMonth = Number(today.split("-")[2]);
        var targetDay = Math.min(Number(r.day) || 1, daysInCurMonth);
        if (dayOfMonth === targetDay) out.push(r);
      } else if (r.freq === "weekly") {
        // 每周 r.wday（0=周日 ~ 6=周六）
        var wd = now.getDay();
        if (wd === Number(r.wday)) out.push(r);
      }
    });
    return out;
  }

  /* 2026-12-19b · A5 完整接通：把 today 命中的周期渲染成 pendingBar */
  function renderRecurPending() {
    var due = recursDueToday();
    if (!due.length) return "";
    return due.map(function (r) {
      var t = tagById(r.tagId) || { name: "?" };
      return '<div class="pending-bar recur-bar" data-rid="' + r.id + '">' +
        '<i class="pb-dot"></i>' +
        '<span>周期：' + esc(t.name) + " · ¥" + money(r.cents) + "</span>" +
        '<span class="recur-actions">' +
          '<em class="ok" data-act="recurConfirm" data-v="' + r.id + '">确认</em>' +
          '<em class="no" data-act="recurIgnore" data-v="' + r.id + '">忽略</em>' +
        "</span>" +
      "</div>";
    }).join("");
  }

  function viewRecur(params) {
    var list = loadRecurs() || [];
    var head = '<div class="topbar">' +
      '<div class="icon-btn" data-act="back"></div><h1>周期记账</h1>' +
      '<div class="icon-btn" data-act="recurNew">＋</div></div>';

    if (!list.length) {
      return head + '<div class="empty"><span class="big-emoji">🔁</span>还没有周期记账。' +
        '房租、订阅、月供这类每月固定的，设一条后每月自动提醒。' +
        '<div class="empty-act" data-act="recurNew">新建一条 ›</div></div>';
    }

    var rows = list.map(function (r) {
      var t = tagById(r.tagId) || { name: "?" };
      return '<div class="dc-list">' +
        '<div class="list-row">' +
          '<div class="nm">' + esc(t.name) + " · ¥" + money(r.cents) + "</div>" +
          '<div class="meta">' + (r.freq === "monthly" ? "每月 " + r.day + " 号" : "每周周" + "日一二三四五六".charAt(r.wday)) +
            (r.startDate ? " · 从 " + r.startDate : "") +
            (r.endDate ? " 到 " + r.endDate : "") + "</div>" +
          '<div class="amt">id=' + r.id + "</div>" +
        "</div>" +
        '<div class="list-row">' +
          '<div class="nm" data-act="recurDel" data-v="' + r.id + '">🗑 删除</div>' +
        "</div>" +
      "</div>";
    }).join("");

    return head + rows;
  }

  /* ================= C4 · 除权派息提醒（2026-12-19） =================
     持仓里 ex_date 前 3 天 / pay_date 当天，首页放一条提示条 */
  function renderDividendHint() {
    // 在 db.holdings 里查；数据从 /dividends/{code} 拉（复用 dcLoadAll 的缓存）
    // 这里只在 dcState.data 已有缓存时渲染，避免阻塞
    if (!dcState.data || !Object.keys(dcState.data).length) return "";
    var today = ymd(new Date());
    var hints = [];
    Object.keys(dcState.data).forEach(function (code) {
      (dcState.data[code] || []).forEach(function (d) {
        if (!d.ex_date) return;
        var diff = Math.ceil((new Date(d.ex_date + "T00:00:00") - new Date(today + "T00:00:00")) / 86400000);
        if (diff >= 0 && diff <= 3) {
          hints.push({
            type: "ex",
            days: diff,
            name: d.name,
            date: d.ex_date,
            amt: d.amountCents
          });
        }
        if (d.pay_date && d.pay_date === today) {
          hints.push({ type: "pay", days: 0, name: d.name, date: d.pay_date, amt: d.amountCents });
        }
      });
    });
    if (!hints.length) return "";
    return '<div class="div-hint">' + hints.slice(0, 3).map(function (h) {
      return '<div class="div-hint-row">' +
        (h.type === "pay" ? "💰 今天到账" : "📅 " + h.days + " 天后除权") +
        " · " + esc(h.name) + " · ¥" + money(h.amt) +
      "</div>";
    }).join("") + "</div>";
  }

  /* ================= F2 · 今年分红进度条（2026-12-18） =================
     今年已到账 ÷ 全年预计。跟「股息覆盖率」并排别混。 */
  function viewDivProgress(params) {
    var year = (params && params.y) || String(new Date().getFullYear());
    var today = ymd(new Date());

    // 拉所有持仓分红，按当年 ex_date 切片
    var hs = (db.holdings || []);
    if (!hs.length) {
      return '<div class="topbar"><div class="icon-btn" data-act="back"></div><h1>分红进度</h1><div class="icon-btn"></div></div>' +
        '<div class="empty"><span class="big-emoji">📅</span>还没有持仓，先在投资页加一只。' +
        '<div class="empty-act" data-act="goHoldings">去加持仓 ›</div></div>';
    }

    // 异步拉，先用空数据渲一版
    if (!dcState.data[year]) {
      dcLoadAll(function (all) {
        dcState.data[year] = all;
        render();
      });
    }

    var done = [], todo = [];
    Object.keys(dcState.data[year] || {}).forEach(function (code) {
      dcState.data[year][code].forEach(function (d) {
        if (!d.ex_date || d.ex_date.indexOf(year) !== 0) return;
        var row = { code: code, name: d.name, exDate: d.ex_date, amountCents: d.amountCents, dps: d.dps, shares: d.shares };
        if (d.ex_date <= today) done.push(row); else todo.push(row);
      });
    });
    done.sort(function (a, b) { return a.exDate < b.exDate ? -1 : 1; });
    todo.sort(function (a, b) { return a.exDate < b.exDate ? -1 : 1; });

    var doneSum = done.reduce(function (a, b) { return a + b.amountCents; }, 0);
    var total = doneSum + todo.reduce(function (a, b) { return a + b.amountCents; }, 0);
    var pct = total > 0 ? (doneSum / total) * 100 : 0;

    var head = '<div class="topbar">' +
      '<div class="icon-btn" data-act="back"></div><h1>' + year + ' 年分红进度</h1><div class="icon-btn"></div></div>';

    var html = '<div class="dp-card">' +
      '<div class="dp-cap"><span>今年已到账 ÷ 全年预计</span><span>' + pct.toFixed(0) + "%</span></div>" +
      '<div class="dp-bar"><i style="width:' + pct.toFixed(0) + '%"></i></div>' +
      '<div class="dp-num"><b>¥' + money(doneSum) + "</b> 已到账 / 共预计 <b>¥" + money(total) + "</b></div>" +
      '<div class="dp-section"><h4>已除权 (' + done.length + ")</h4>" +
        (done.length ? done.map(function (d) {
          return '<div class="dp-row done"><span class="nm">' + esc(d.name) + " · " + esc(d.exDate) + "</span>" +
            '<span class="amt">+¥' + money(d.amountCents) + "</span></div>";
        }).join("") : '<div class="dp-row"><span class="nm">暂无</span></div>') +
      "</div>" +
      '<div class="dp-section"><h4>待除权 (' + todo.length + ")</h4>" +
        (todo.length ? todo.map(function (d) {
          return '<div class="dp-row todo"><span class="nm">' + esc(d.name) + " · " + esc(d.exDate) + "</span>" +
            '<span class="amt">¥' + money(d.amountCents) + "</span></div>";
        }).join("") : '<div class="dp-row"><span class="nm">暂无</span></div>') +
      "</div>" +
    "</div>";

    return head + html;
  }

  /* ================= F3 · 快捷记账（2026-12-18） =================
     首页「常用」4 格：最近 30 天最常用分类+账户+金额；点一下预填。
     加「复记上笔」按钮。localStorage 即可。 */
  function qkUsage() {
    var cut = Date.now() - 30 * 86400000;
    var out = [];
    (db.entries || []).forEach(function (e) {
      if (e.flow === "move") return;
      if (!e.at || e.at < cut) return;
      out.push(e);
    });
    // 按 tagId+walletId 聚合
    var map = {};
    out.forEach(function (e) {
      var k = e.flow + "|" + e.tagId + "|" + e.walletId;
      if (!map[k]) map[k] = { flow: e.flow, tagId: e.tagId, walletId: e.walletId, cents: e.cents, memo: e.memo, n: 0 };
      map[k].n++;
      // 取最近一笔金额
      if (e.at > (map[k]._at || 0)) { map[k].cents = e.cents; map[k].memo = e.memo; map[k]._at = e.at; }
    });
    var list = Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.n - a.n; });
    return list.slice(0, 4);
  }

  function qkLast() {
    // 上一笔非转账
    return (db.entries || []).filter(function (e) { return e.flow !== "move"; })[0];
  }

  function viewQuickBook(extraHead) {
    var list = qkUsage();
    if (!list.length) {
      return '<div class="empty"><span class="big-emoji">⚡</span>最近 30 天还没记过账。' +
        '先去记一笔，常用模板就会自动出现在这里。' +
        '<div class="empty-act" data-act="goEntry">去记账 ›</div></div>';
    }
    return '<div class="qk-wrap">' +
      '<div class="qk-cap"><span>常用（30 天）</span><span>点一下预填</span></div>' +
      '<div class="qk-grid">' + list.map(function (t, i) {
        var tag = tagById(t.tagId);
        return '<div class="qk-cell" data-act="qkApply" data-v="' + i + '">' +
          '<span class="ic">' + (tag ? tagIcon(tag) : "📝") + "</span>" +
          '<span class="nm">' + esc(tag ? tag.name : "?") + "</span>" +
          '<span class="amt">¥' + money(t.cents) + "</span>" +
        "</div>";
      }).join("") + "</div>" +
      '<button class="qk-repeat" data-act="qkRepeatLast">复记上笔（¥' + money(qkLast() ? qkLast().cents : 0) + "）</button>" +
    "</div>";
  }

  /* ================= 视图：投资（钱生钱的家） =================
     把「持仓 / 分红复投测算 / 定投计划 / 选股」从账本视角里分出来：
     账本管"花了多少"，投资管"钱怎么生钱"。两件事混在一页，两边都看不清。 */
  function viewInvest() {
    var hs = holdingStats();
    var pp = planProgress();

    var head =
      '<div class="topbar" style="border-bottom:none">' +
        '<div class="icon-btn"></div><h1>投资</h1><div class="icon-btn"></div>' +
      "</div>" +
      '<div class="hero">' +
        '<div class="label">持仓市值</div>' +
        '<div class="big"><span class="cur">¥</span>' + money(hs.mv) + "</div>" +
        '<div class="delta ' + (hs.pnl < 0 ? "down" : hs.pnl > 0 ? "up" : "") + '">' +
          "持仓盈亏 <b>" + (hs.pnl >= 0 ? "+" : "-") + "¥" + money(Math.abs(hs.pnl)) +
          "（" + (hs.pnlPct >= 0 ? "+" : "") + hs.pnlPct.toFixed(1) + "%）</b></div>" +
      "</div>";

    var planCard = "";
    if (pp) {
      planCard =
        '<div class="card ov-card">' +
          '<div class="card-title">定投计划' +
            '<span class="kl-cap">每年 ' + fmtMoneyShort(pp.annual * 100) + ' 元 · 目标年生活费 ' +
              fmtMoneyShort((pp.cost || 0) * 100) + "</span></div>" +
          '<div class="pl-grid">' +
            '<div><i>本月该投</i><b>¥' + money(pp.monthly * 100) + "</b></div>" +
            '<div><i>本月已投</i><b>¥' + money(pp.done) + "</b></div>" +
          "</div>" +
          '<div class="plan-bar"><i style="width:' + pp.pct.toFixed(0) + '%"></i></div>' +
          '<div class="fine-inline">' +
            (pp.wallet
              ? "按「转入" + esc(pp.wallet) + "」的钱算已投；没投够就转一下，记成转账即可。"
              : "建一个名叫「投资户」的账户，往里转账就会被算成已投。") +
          "</div>" +
          '<div class="list-row" data-act="goPlan"><span>调整计划 / 重新测算</span><span class="hint">›</span></div>' +
        "</div>";
    } else {
      planCard =
        '<div class="card ov-card">' +
          '<div class="card-title">定投计划</div>' +
          '<div class="fine-inline">还没有计划。先去「分红复投测算」算一下：每年投多少、多少年能覆盖生活费。</div>' +
          '<div class="list-row" data-act="goPlan"><span>去做测算</span><span class="hint">›</span></div>' +
        "</div>";
    }

    var entries =
      '<div class="card ov-card"><div class="card-title">钱生钱</div>' +
        '<div class="list-row" data-act="goHoldings"><span>持仓明细</span>' +
          '<span class="hint">' + (hs.list.length ? hs.list.length + " 只 ›" : "还没有 ›") + "</span></div>" +
        // 2026-12-18 · F1/F2 入口
        '<div class="list-row" data-act="goDivCal"><span>分红日历</span>' +
          '<span class="hint">除权 / 派息哪天到 ›</span></div>' +
        '<div class="list-row" data-act="goDivProgress"><span>今年分红进度</span>' +
          '<span class="hint">已到账 ÷ 全年预计 ›</span></div>' +
        // 2026-12-19b · B3 存钱计划入口
        '<div class="list-row" data-act="goSaving"><span>存钱计划</span>' +
          '<span class="hint">存 1 万旅行基金 · 进度条 ›</span></div>' +
        // 2026-12-20b · B4 分期/借贷入口
        '<div class="list-row" data-act="goInstallment"><span>分期 / 借贷</span>' +
          '<span class="hint">花呗 / 房贷月供 · 每月 1 号提醒 ›</span></div>' +
        '<div class="list-row" data-act="goPlan"><span>分红复投测算</span>' +
          '<span class="hint">按持仓算哪年能覆盖生活费 ›</span></div>' +
        '<div class="list-row" data-act="goPickStrategy" data-v="dividend"><span>找吃分红的</span>' +
          '<span class="hint">股息率够高 + 历史高位 + 分红没缩水 ›</span></div>' +
        '<div class="list-row" data-act="goPickStrategy" data-v="repair"><span>找吃修复的</span>' +
          '<span class="hint">PB 分位低 + ROE 没恶化 ›</span></div>' +
        '<div class="list-row" data-act="goPick"><span>选股榜单</span>' +
          '<span class="hint">全市场筛选、自己配条件 ›</span></div>' +
        '<div class="list-row" data-act="goCompound"><span>复利计算器</span>' +
          '<span class="hint">算算每年投多少能滚到多少 ›</span></div>' +
        '<div class="list-row" data-act="goOverview"><span>财务全景</span>' +
          '<span class="hint">净资产 / 股息覆盖率 ›</span></div>' +
      "</div>";

    var brief = "";
    if (hs.list.length) {
      brief = '<div class="card ov-card"><div class="card-title">持仓一览</div>' +
        hs.list.slice(0, 5).map(function (x) {
          var up = x.pnl > 0, down = x.pnl < 0;
          return '<div class="hrow" data-act="openStock" data-code="' + esc(x.code) + '">' +
            '<div class="glyph">' + iconOf("w_fund") + "</div>" +
            '<div class="hmain">' +
              '<div class="hline"><span class="nm">' + esc(x.name) + "</span>" +
                '<span class="mv">' + cash(x.mv) + "</span></div>" +
              '<div class="hline"><span class="sub">' + esc(x.code) + " · " + fmtShares(x.shares) + "股</span>" +
                '<span class="pnl ' + (up ? "up" : down ? "down" : "") + '">' +
                  (x.stale ? "待更新" :
                    (x.pnl >= 0 ? "+" : "-") + fmtMoneyShort(x.pnl) +
                    " (" + (x.pnlPct >= 0 ? "+" : "") + x.pnlPct.toFixed(1) + "%)") +
                "</span></div>" +
            "</div>" +
          "</div>";
        }).join("") +
        (hs.list.length > 5
          ? '<div class="list-row" data-act="goHoldings"><span>还有 ' + (hs.list.length - 5) + " 只</span>" +
            '<span class="hint">全部持仓 ›</span></div>'
          : "") +
        '<div class="list-row" data-act="goHoldingNew"><span>＋ 添加持仓</span><span class="hint">›</span></div>' +
      "</div>";
    } else {
      brief = '<div class="card ov-card"><div class="card-title">持仓一览</div>' +
        '<div class="fine-inline">还没有持仓。加一只进来，就能看它的股息评分、日 K 和分红能拿多少。</div>' +
        '<div class="list-row" data-act="goHoldingNew"><span>＋ 添加持仓</span><span class="hint">›</span></div>' +
      "</div>";
    }

    setTimeout(function () { refreshQuotes(false); }, 0);
    return head + planCard + entries + brief;
  }

  /* ================= 视图：选股榜单 =================
     一句话分工：**股息评分看质量，便宜度看贵不贵**。
     评分（0-100）是连续/稳定/增长/覆盖四维加权，长期分红的公司很容易顶到 100，
     所以「一排 100 分」不代表一堆便宜货——想找便宜的，看「便宜度」和「市赚率」。
     列表里同时给实时价：价格是买点，评分是资质，两件事并排看才有用。 */

  /* 排序选项跟着档位走：两拨人关心的"排序依据"本来就不是一回事。
     综合档是混合分；收息档看股息率处在历史什么位置；修复档看 PB/PE 分位。 */
  var PICK_SORTS_BY = {
    "": [
      { k: "total2", t: "综合" },
      { k: "value", t: "便宜度" },
      { k: "score", t: "股息评分" },
      { k: "yield", t: "股息率" }
    ],
    dividend: [
      { k: "dypct", t: "股息分位" },
      { k: "dy", t: "股息率" },
      { k: "total2", t: "综合" },
      { k: "score", t: "股息评分" }
    ],
    repair: [
      { k: "pb", t: "PB最低" },
      { k: "pe", t: "PE分位" },
      { k: "dy", t: "股息率" },
      { k: "total2", t: "综合" }
    ]
  };
  function pickSorts(strategy) { return PICK_SORTS_BY[strategy] || PICK_SORTS_BY[""]; }
  var PICK_SORTS = PICK_SORTS_BY[""];   // 兼容旧引用

  function pickState() {
    if (!ui.pick) {
      ui.pick = {
        sort: "total2", minScore: 0, minYield: 0, minValue: 0, industry: "",
        inds: null, quotes: {}, quoteAt: "", loading: false, res: null, err: "", at: 0,
        filters: false,  // 筛选区默认收起，进页面先看到榜单
        strategy: "",    // ""=综合 / dividend=吃分红 / repair=吃估值修复
        maxPb: 0,        // 吃修复：PB 分位上限（0=不限）
        minDyPct: 0,     // 吃分红：股息率分位下限（0=不限）
        line: "",        // 吃修复：""=全部破净 / bank=银行线 / nonbank=非银线
        mkt: null,       // 市场温度（破净率），选股页顶部显示
      };
    }
    return ui.pick;
  }

  /* 行业列表只拉一次；A 股行业一百多个，全列出来点不过来，取股票数最多的前 14 个。 */
  function pickLoadIndustries() {
    var p = pickState();
    if (p.inds || p._indsLoading) return;
    p._indsLoading = true;
    apiFetch("/industries", {})
      .then(function (r) {
        p._indsLoading = false;
        if (!r.ok || !r.body) return;
        p.inds = (r.body || []).slice(0, 14).map(function (x) { return x.industry; });
        render();
      })
      .catch(function () {
        p._indsLoading = false;
        if (!p._indsRetried) {
          p._indsRetried = true;
          setTimeout(function () { pickLoadIndustries(); }, 3500);
        }
      });
  }

  /* 列表里的实时价：一次批量问 60 只，别一只一只请求（限流 30/分钟） */
  function pickLoadQuotes() {
    var p = pickState();
    var items = (p.res && p.res.items) || [];
    if (!items.length) return;
    var codes = items.map(function (x) { return x.ts_code; }).join(",");
    apiFetch("/quotes?codes=" + encodeURIComponent(codes), {})
      .then(function (r) {
        if (!r.ok || !r.body) return;
        var q = r.body.quotes || {};
        p.quotes = q;
        p.quoteAt = r.body.as_of || "";
        render();
      })
      .catch(function () {});
  }

  /* 市场温度：只拉一次，一小时缓存由后端控制 */
  function pickLoadMarket() {
    var p = pickState();
    if (p.mkt || p._mktLoading) return;
    p._mktLoading = true;
    apiFetch("/market/temperature", {})
      .then(function (r) {
        p._mktLoading = false;
        if (r.ok && r.body) { p.mkt = r.body; render(); }
      })
      .catch(function () { p._mktLoading = false; });
  }

  function pickLoad() {
    var p = pickState();
    pickLoadIndustries();
    pickLoadMarket();
    p.loading = true;
    p.err = "";
    render();
    var q = ["sort=" + encodeURIComponent(p.sort), "order=desc", "limit=60"];
    if (Number(p.minScore) > 0) q.push("min_score=" + Number(p.minScore));
    if (Number(p.minYield) > 0) q.push("min_yield=" + Number(p.minYield));
    if (Number(p.minValue) > 0) q.push("min_value=" + Number(p.minValue));
    if (p.industry) q.push("industry=" + encodeURIComponent(p.industry));
    if (p.strategy) q.push("strategy=" + p.strategy);
    if (Number(p.maxPb) > 0) q.push("max_pb_pct=" + Number(p.maxPb));
    if (Number(p.minDyPct) > 0) q.push("min_dy_pct=" + Number(p.minDyPct));
    /* 三条线各自的回测门槛，选哪条线就用哪套，不给用户手工改的机会：
       全部破净  PB<1   + ROE>=6                                   140 只
       银行线    PB<0.7 + ROE>=6，36 个月 → 胜率 85.5% / +43.6%    18 只
       非银线    PB<0.8 + ROE>=6 + 净利率>=8 + 负债<=60，
                 24 个月 → 胜率 77.3% / +39.7%                     12 只 */
    if (p.strategy === "repair") {
      if (p.line === "bank") {
        q.push("line=bank", "max_pb=0.7", "min_roe=6");
      } else if (p.line === "nonbank") {
        q.push("line=nonbank", "max_pb=0.8", "min_roe=6",
               "min_net_margin=8", "max_debt=60");
      } else {
        q.push("max_pb=1", "min_roe=6");
      }
    }
    apiFetch("/screener?" + q.join("&"), {})
      .then(function (r) {
        if (!r.ok) throw new Error(errText(r.body, "HTTP " + r.status));
        p.res = r.body;
        p.loading = false;
        p.at = Date.now();
        render();
        pickLoadQuotes();     // 列表先出，价格随后补上
      })
      .catch(function (e) {
        p.loading = false;
        p.err = "拉不到榜单" + (e && e.message ? "：" + e.message : "");
        render();
      });
  }

  function pickValueLabel(v, prem) {
    if (prem != null) {
      var x = Number(prem);
      if (x >= 1.30) return "明显便宜";
      if (x >= 1.05) return "偏便宜";
      if (x >= 0.85) return "合理";
      if (x >= 0.70) return "偏贵";
      return "明显偏贵";
    }
    if (v == null) return "缺数据";
    var s = Number(v);
    return s >= 16 ? "明显便宜" : s >= 12 ? "偏便宜" : s >= 8 ? "合理" : s >= 4 ? "偏贵" : "明显偏贵";
  }

  function viewPick() {
    var p = pickState();
    /* 温度是市场状态，不依赖筛选条件，进页面就该看到 */
    pickLoadMarket();
    /* 没白名单却停在 repair（比如从旧链接进来、或权限刚被收回）→ 退回综合 */
    if (p.strategy === "repair" && !(auth && auth.canRepair)) {
      p.strategy = "";
      p.sort = "total2";
    }
    var head = '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>选股榜单</h1>' +
      '<div class="icon-btn"></div></div>';

    /* soft=true 的那组用蓝色描边，不用实心黑：
       排序和门槛是两件事，视觉上不能长得一样，否则用户会以为只能选一个 */
    function chipRow(act, list, cur, fmt, soft) {
      return list.map(function (v) {
        var on = String(cur) === String(v) ? " on" : "";
        return '<span class="hfee-q' + (soft ? " soft" : "") + on +
          '" data-act="' + act + '" data-v="' + v + '">' + fmt(v) + "</span>";
      }).join("");
    }

    /* 门槛跟着档位裁剪：两拨人的判据不是一套尺子，
       混在一起会让"吃修复"的页面挂着一堆股息门槛，用户不知道哪个才管用。 */
    function gate(title, cap, act, list, cur, fmt) {
      return '<div class="pk-panel-hd" style="padding-top:12px">' +
          '<span class="pk-panel-t">' + title + "</span>" +
          '<span class="kl-cap">' + cap + "</span>" +
        "</div>" +
        '<div class="chips-scroll hfee-row">' +
          chipRow(act, list, cur, fmt, true) + "</div>";
    }
    var gateHtml = "";
    if (p.strategy === "repair") {
      /* 三条线不是"排序方式"，是三种不同的生意：
         银行负债率天然 90%+，用非银的负债门槛会把它全筛掉；
         非银不需要 36 个月那么久。混在一起只能取交集，两头都不对。 */
      var LINES = [
        /* 胜率写"几个年份里有几年赚"，不写汇总胜率：
           银行线的 85% 是被 2023-2024 入场样本撑的（2019 年入场只有 6.2%），
           非银线年份等权 70.6%，才是能当常态看的数。 */
        { k: "", t: "全部破净", s: "PB<1 · ROE≥6<br>140 只达标" },
        { k: "bank", t: "银行", s: "PB<0.7 · ROE≥6<br>7 年里 4 年赚" },
        { k: "nonbank", t: "其他", s: "PB<0.8 + 质量门槛<br>8 年里 7 年赚" }
      ];
      gateHtml += '<div class="pk-panel-hd">' +
          '<span class="pk-panel-t">哪条线</span>' +
          '<span class="kl-cap">门槛不同，稳不稳也不同，别混着看</span>' +
        "</div>" +
        '<div class="pk-lines">' +
        LINES.map(function (x) {
          return '<span class="pk-line' + (p.line === x.k ? " on" : "") +
            '" data-act="pickLine" data-v="' + x.k + '">' +
            '<b>' + x.t + '</b><i>' + x.s + "</i></span>";
        }).join("") +
        "</div>";
    } else if (p.strategy === "dividend") {
      gateHtml += gate("股息率 ≥", "绝对收益底线，别只看分位",
        "pickMinYield", [0, 3, 4, 5], p.minYield, function (v) { return v ? "≥" + v + "%" : "不限"; });
      gateHtml += gate("股息分位 ≥", "越高越便宜：股息率处在历史高位",
        "pickMinDyPct", [0, 70, 80, 90], p.minDyPct, function (v) { return v ? "≥" + v + "%" : "不限"; });
    } else {
      gateHtml += gate("只看便宜度 ≥", "满分 20，和股息评分是两个刻度",
        "pickMinValue", [0, 12, 16, 18], p.minValue, function (v) { return v ? "≥" + v + " 分" : "不限"; });
      gateHtml += gate("股息率 ≥", "按当前股价算的现金回报",
        "pickMinYield", [0, 3, 4, 5], p.minYield, function (v) { return v ? "≥" + v + "%" : "不限"; });
      gateHtml += gate("股息评分 ≥", "分红质量分，不等同便宜",
        "pickMinScore", [0, 60, 70, 80], p.minScore, function (v) { return v ? "≥" + v + " 分" : "不限"; });
    }

    var sortList = pickSorts(p.strategy);
    var sortChips = sortList.map(function (x) {
      return '<span class="hfee-q' + (p.sort === x.k ? " on" : "") +
        '" data-act="pickSort" data-v="' + x.k + '">' + x.t + "</span>";
    }).join("");

    /* 筛选区默认收起：一屏 844px，光筛选卡片就要吃掉 300，榜单被挤到第二屏。
       收起时把"当前在什么条件下看榜"压成一条摘要，点「调整」才展开。 */
    var sortName = "综合";
    sortList.forEach(function (x) { if (x.k === p.sort) sortName = x.t; });
    var valName = Number(p.minValue) > 0 ? "≥" + p.minValue : "不限";
    var extraOn = [];
    if (Number(p.minYield) > 0) extraOn.push("股息≥" + p.minYield + "%");
    if (Number(p.minScore) > 0) extraOn.push("评分≥" + p.minScore);
    if (Number(p.maxPb) > 0) extraOn.push("PB分位≤" + p.maxPb + "%");
    if (Number(p.minDyPct) > 0) extraOn.push("股息分位≥" + p.minDyPct + "%");
    if (p.industry) extraOn.push(String(p.industry).replace(/^[A-Z]\s+/, "").slice(0, 6));
    var filtersOpen = !!p.filters;

    /* 市场温度条：先看温度再挑股票。
       破净率 >=8% 是回测里唯一跨 8 个年份都稳的择时信号。 */
    var mktHtml = "";
    if (!p.mkt) {
      mktHtml = '<div class="card ov-card mkt-card mkt-load">' +
        '<div class="mkt-k">市场温度 · 破净率</div>' +
        '<div class="mkt-wait">正在计算全市场破净率…</div>' +
      "</div>";
    }
    if (p.mkt && p.mkt.broken_pct != null) {
      var mz = p.mkt.zone || "";
      var mTone = mz === "便宜" ? "cheap" : mz === "偏贵" ? "rich" : "fair";
      var hist = (p.mkt.series || []).slice(-24);
      var maxR = 0.01;
      hist.forEach(function (x) { maxR = Math.max(maxR, Number(x.ratio) || 0); });
      var bars = hist.map(function (x) {
        var r = Number(x.ratio) || 0;
        var h = Math.max(3, Math.round(r / maxR * 26));
        var hot = r >= 8 ? " hot" : "";
        return '<i class="mkt-bar' + hot + '" style="height:' + h +
          'px" title="' + esc(x.m + " " + r + "%") + '"></i>';
      }).join("");
      mktHtml = '<div class="card ov-card mkt-card">' +
        '<div class="mkt-top">' +
          '<div class="mkt-l">' +
            '<div class="mkt-k">市场温度 · 破净率</div>' +
            '<div class="mkt-big">' + Number(p.mkt.broken_pct).toFixed(1) + "%" +
              '<em class="mkt-zone ' + mTone + '">' + esc(mz) + "</em></div>" +
            '<div class="mkt-sub">比过去 72 个月里 ' +
              Math.round(Number(p.mkt.percentile) || 0) + "% 的月份便宜" +
              (p.mkt.candidates != null
                ? " · 可分散标的 " + p.mkt.candidates + " 只"
                : "") + "</div>" +
          "</div>" +
          '<div class="mkt-spark">' + bars + "</div>" +
        "</div>" +
        '<div class="mkt-tip">' + esc(p.mkt.advice || "") + "</div>" +
      "</div>";
    }

    var form =
      mktHtml +
      '<div class="pk-strategy">' +
        '<span class="pk-stg' + (p.strategy ? "" : " on") + '" data-act="pickStrategy" data-v="">综合</span>' +
        '<span class="pk-stg' + (p.strategy === "dividend" ? " on" : "") +
          '" data-act="pickStrategy" data-v="dividend">吃分红</span>' +
        (auth && auth.canRepair
          ? '<span class="pk-stg' + (p.strategy === "repair" ? " on" : "") +
            '" data-act="pickStrategy" data-v="repair">吃修复</span>'
          : "") +
      "</div>" +
      '<div class="card ov-card pk-panel">' +
        '<div class="pk-sum" data-act="pickFilter">' +
          '<span class="pk-sum-k">排序</span><span class="pk-sum-v">' + esc(sortName) + "</span>" +
          (p.strategy === "repair"
            ? '<span class="pk-sum-k">线</span><span class="pk-sum-v">' +
              esc(p.line === "bank" ? "银行" : p.line === "nonbank" ? "其他" : "全部破净") + "</span>"
            : p.strategy === "dividend"
              ? '<span class="pk-sum-k">范围</span><span class="pk-sum-v">股息率≥3%</span>'
              : '<span class="pk-sum-k">便宜度</span><span class="pk-sum-v">' + esc(valName) + "</span>") +
          (extraOn.length ? '<span class="pk-sum-x">' + esc(extraOn.join(" · ")) + "</span>" : "") +
          '<span class="pk-sum-more">' + (filtersOpen ? "收起" : "调整") +
            '<i class="pk-more-i">' + (filtersOpen ? "⌃" : "⌄") + "</i></span>" +
        "</div>" +
        '<div class="pk-filters' + (filtersOpen ? " open" : "") + '">' +
          '<div class="pk-panel-hd">' +
            '<span class="pk-panel-t">怎么排</span>' +
            '<span class="kl-cap">股息评分是分红质量，满分不等于便宜</span>' +
          "</div>" +
          '<div class="chips-scroll hfee-row">' + sortChips + "</div>" +
          gateHtml +
          '<div class="pk-adv-t">行业</div>' +
          '<div class="chips-scroll hfee-row">' +
            '<span class="hfee-q soft' + (p.industry ? "" : " on") + '" data-act="pickIndustry" data-v="">全部行业</span>' +
            (p.inds || []).map(function (ind) {
              return '<span class="hfee-q soft' + (p.industry === ind ? " on" : "") +
                '" data-act="pickIndustry" data-v="' + esc(ind) + '">' +
                esc(String(ind).replace(/^[A-Z]\\s+/, "").slice(0, 8)) + "</span>";
            }).join("") +
          "</div>" +
        "</div>" +
      "</div>";

    var body;
    if (p.loading) {
      body = '<div class="card ov-card"><div class="sd-note">正在筛…</div></div>';
    } else if (p.err) {
      body = '<div class="card ov-card"><div class="sd-note">' + esc(p.err) +
        ' · <span class="kl-retry" data-act="pickReload">重试</span></div></div>';
    } else if (!p.res) {
      body = '<div class="card ov-card"><div class="sd-note">选好排序和门槛，点下面开始筛。' +
        "<br>想找便宜又发钱的：便宜度 ≥12、股息率 ≥4%，再按综合排。</div></div>" +
        '<button class="btn-primary" data-act="pickReload">开始筛选</button>';
    } else {
      var items = p.res.items || [];
      var rows = items.map(function (x) {
        var q = (p.quotes || {})[x.ts_code] || null;
        var price = q && q.price != null ? Number(q.price) : null;
        var chg = q && q.pct_chg != null ? Number(q.pct_chg) : null;
        var y = x.current_yield != null ? (Number(x.current_yield) * 100).toFixed(2) + "%" : "—";
        var vLabel = x.value_label || pickValueLabel(x.value_score, x.value_premium);
        var tone = /便宜/.test(vLabel) ? "cheap" : /偏贵/.test(vLabel) ? "rich" : "fair";
        var vScore = x.value_score != null ? Number(x.value_score).toFixed(0) : "—";
        var pr = x.value_pr != null ? Number(x.value_pr).toFixed(2) : "—";
        /* value_pct=100 是"全池最便宜"，换算成前 N% 时最少是前 1%；
           以前直接 100-100 会印出「前 0%」，看着像 bug。 */
        var pct = x.value_pct != null ? Number(x.value_pct) : null;
        var pctHtml = pct != null && pct >= 90
          ? '<span class="pk-pct">前 ' + Math.max(1, Math.round(100 - pct)) + "%</span>"
          : "";

        /* 三档各自一套指标 —— 这是"两拨人看不同的数"的落点。
           综合：便宜度 / 市赚率 / 股息（原来那套）
           吃分红：股息率 / 股息率分位 / 分红覆盖率 + 加仓信号
           吃修复：PB / PB 分位（越低越便宜）/ PE 分位 */
        var vLabel, tone, metaHtml, pctHtml = "";
        if (p.strategy === "dividend") {
          var dyPct = x.dy != null ? (Number(x.dy) * 100).toFixed(2) + "%" : "—";
          var dyQ = x.dy_pct5y != null ? Math.round(Number(x.dy_pct5y)) : null;
          var cover = x.cover_pct != null ? Math.round(Number(x.cover_pct)) + "%" : "—";
          vLabel = x.div_signal || "无信号";
          tone = /可加仓/.test(vLabel) ? "cheap"
            : /瑕疵|待核/.test(vLabel) ? "fair"
            : /别加|太低/.test(vLabel) ? "rich" : "fair";
          /* 连续派息年数是吃息最该看的：回测里 10 年以上中断率 9.7%，新公司 27.8%。
             覆盖率 >100% 标红（派的钱超过赚的钱），挪到第二行小字里。 */
          var cy = x.consec_years != null ? Number(x.consec_years) : null;
          metaHtml =
            '<span class="pk-cell' + (cy != null && cy >= 10 ? " hot" : "") +
              '">连派<b>' + (cy != null ? cy + "年" : "—") + "</b></span>" +
            '<span class="pk-cell">股息率<b>' + dyPct + "</b></span>" +
            '<span class="pk-cell">分位<b>' + (dyQ != null ? dyQ + "%" : "—") + "</b></span>" +
            '<span class="pk-cell' + (x.cover_pct != null && Number(x.cover_pct) > 100 ? " warn" : "") +
              '">覆盖<b>' + cover + "</b></span>";
          // 分红语境里"分位高"＝股息率处在历史高位＝便宜，别跟着修复档一起标"高位"让人误会
          pctHtml = "";
        } else if (p.strategy === "repair") {
          var pb = x.pb != null ? Number(x.pb).toFixed(2) : "—";
          var pbQ = x.pb_pct5y != null ? Math.round(Number(x.pb_pct5y)) : null;
          vLabel = pbQ == null ? "缺数据"
            : pbQ <= 10 ? "历史极低"
            : pbQ <= 30 ? "便宜"
            : pbQ <= 60 ? "合理"
            : pbQ <= 85 ? "偏贵" : "历史高位";
          tone = /极低|^便宜/.test(vLabel) ? "cheap" : /偏贵|高位/.test(vLabel) ? "rich" : "fair";
          var roe = x.roe != null ? Number(x.roe).toFixed(1) + "%" : "—";
          var roeTrend = x.roe_trend || "";
          /* 烟蒂看的是"赔率"：PB 回到 1.0 还能涨多少。
             PB 分位（比自己历史）在回测里是负因子，挪到徽章里当参考，不再占主位。 */
          var navUp = x.upside_to_nav != null ? Number(x.upside_to_nav) : null;
          metaHtml =
            '<span class="pk-cell">PB<b>' + pb + "</b></span>" +
            '<span class="pk-cell' + (navUp != null && navUp > 100 ? " hot" : "") +
              '">距净资产<b>' + (navUp != null ? (navUp >= 0 ? "+" : "") + navUp.toFixed(0) + "%" : "—") + "</b></span>" +
            '<span class="pk-cell' + (x.roe != null && Number(x.roe) < 3 ? " warn" : "") +
              '">ROE<b>' + roe + "</b></span>";
          /* ROE 趋势是这一档的关键信息：PB 低是"打折"，ROE 回升才说明"资产还在赚钱"。
             回调用绿色，缓降用橙，恶化不会出现在列表里（后端已排除）。 */
          if (roeTrend) {
            var tc = roeTrend === "回升" ? "up" : roeTrend === "缓降" ? "down" : "flat";
            pctHtml = '<span class="pk-trend ' + tc + '">' + esc(roeTrend) + "</span>";
          }
          /* 距 24 月低点：这是"现在该不该下手"的判据，不是装饰。
             回测 11021 个样本：距低点 0~20% 时 12 月内跌 10%+ 占 40%、
             24 月收益 +13~22%；超过 40% 则是 54% 和 +1.5%。
             10% 以内不占地方，超过才提醒。 */
          if (x.from_low != null) {
            var fl = Number(x.from_low);
            if (fl > 20) {
              pctHtml += '<span class="pk-fromlow far">距低点 +' +
                Math.round(fl) + "%</span>";
            } else if (fl > 10) {
              pctHtml += '<span class="pk-fromlow">距低点 +' +
                Math.round(fl) + "%</span>";
            }
          }
        } else {
          vLabel = x.value_label || pickValueLabel(x.value_score, x.value_premium);
          tone = /便宜/.test(vLabel) ? "cheap" : /偏贵/.test(vLabel) ? "rich" : "fair";
          metaHtml =
            '<span class="pk-cell">便宜度<b>' + (x.value_score != null ? Number(x.value_score).toFixed(0) : "—") + "</b></span>" +
            '<span class="pk-cell">市赚率<b>' + (x.value_pr != null ? Number(x.value_pr).toFixed(2) : "—") + "</b></span>" +
            '<span class="pk-cell">股息<b>' + y + "</b></span>";
          var pct = x.value_pct != null ? Number(x.value_pct) : null;
          pctHtml = pct != null && pct >= 90
            ? '<span class="pk-pct">前 ' + Math.max(1, Math.round(100 - pct)) + "%</span>"
            : "";
        }
        return '<div class="pk-row" data-act="openStock" data-code="' + esc(x.ts_code) + '">' +
          '<i class="pk-stripe ' + tone + '"></i>' +
          '<div class="pk-l">' +
            '<div class="pk-top">' +
              '<span class="pk-nm">' + esc(x.name || x.ts_code) + "</span>" +
              '<em class="pk-badge ' + tone + '">' + esc(vLabel) + "</em>" +
              pctHtml +
            "</div>" +
            '<div class="pk-sub">' + esc(x.ts_code) +
              (x.industry ? " · " + esc(String(x.industry).replace(/^[A-Z]\s+/, "").slice(0, 10)) : "") + "</div>" +
            '<div class="pk-meta">' + metaHtml + "</div>" +
          "</div>" +
          '<div class="pk-r">' +
            (price != null
              ? '<div class="pk-price">' + price.toFixed(2) + "</div>" +
                (chg != null
                  ? '<div class="pk-chg ' + (chg > 0 ? "up" : chg < 0 ? "down" : "") + '">' +
                    (chg > 0 ? "+" : "") + chg.toFixed(2) + "%</div>"
                  : '<div class="pk-chg">—</div>')
              : '<div class="pk-price muted">—</div><div class="pk-chg">待报价</div>') +
          "</div>" +
        "</div>";
      }).join("");

      var totalN = p.res.total != null ? p.res.total : items.length;
      body = '<div class="card ov-card pk-list-card">' +
        '<div class="pk-list-hd">' +
          '<div class="pk-list-n"><b>共 ' + totalN + " 只</b>" +
            '<span>' + (p.quoteAt ? "价格 " + esc(String(p.quoteAt).replace("T", " ").slice(0, 16)) : "价格加载中…") + "</span></div>" +
          '<span class="pk-list-note">' +
            (p.strategy === "repair" ? "建议等权买 10 只以上" : "股息率按评分日收盘") +
          "</span>" +
        "</div>" +
        (rows || '<div class="sd-note">这个门槛下没有股票，放宽一点再试。</div>') +
      "</div>" +
      '<button class="btn-ghost sd-del-hold" data-act="pickReload" ' +
        'style="border-color:#e4eff5;background:#fafafb;color:#4a4a54">重新筛 / 刷新价格</button>' +
      '<div class="fine-inline" style="text-align:center;padding-bottom:26px">' +
        "便宜度来自「分红溢价 + 市赚率」，是估值口径；股息评分是分红质量口径，两者互不替代。" +
        "不构成投资建议。</div>";
    }

    return head + form + body;
  }

  /* ================= 视图：分红复投测算 =================
     后端 /portfolio/simulate 已经是完整的三情景蒙特卡洛：给定每年投多少、投几年、
     目标生活费，返回悲观/中性/乐观三条资产与分红曲线，以及"哪一年能覆盖"。
     前端只负责收集参数 + 把结果画出来，不在浏览器里重算金融模型。 */

  function planState() {
    if (!ui.plan) {
      ui.plan = {
        annual: 24000,      // 每年定投
        horizon: 10,        // 投几年
        cost: 60000,        // 目标年生活费
        infl: 0.02,         // 通胀
        tax: 0.05,          // 红利税
        scope: "",          // ""=用持仓；否则是单只代码
        loading: false,
        err: "",
        res: null,
        at: 0
      };
    }
    return ui.plan;
  }

  /* 拿持仓当组合：按市值加权。没有持仓就没法算，提示用户先加。 */
  function planItems() {
    var p = planState();
    if (p.scope) return [{ ts_code: p.scope, weight: 1.0 }];
    var st = holdingStats();
    var list = (st.list || []).filter(function (x) { return x.mv > 0; });
    if (!list.length) return [];
    var total = list.reduce(function (a, x) { return a + x.mv; }, 0) || 1;
    return list.map(function (x) {
      return { ts_code: x.code, weight: Math.round((x.mv / total) * 10000) / 10000 };
    });
  }

  function runPlan() {
    var p = planState();
    var items = planItems();
    if (!items.length) {
      p.err = "先在持仓里加一只，再用持仓测算";
      render();
      return;
    }
    p.loading = true;
    p.err = "";
    render();
    apiFetch("/portfolio/simulate", {
      method: "POST",
      body: JSON.stringify({
        items: items,
        total_annual_invest: Number(p.annual) || 24000,
        horizon: Math.max(1, Math.min(60, Number(p.horizon) || 10)),
        living_cost: Number(p.cost) || 0,
        inflation: Number(p.infl) || 0,
        dividend_tax: Number(p.tax) || 0,
        simulations: 400
      })
    })
      .then(function (r) {
        if (!r.ok) throw new Error(errText(r.body, "HTTP " + r.status));
        p.res = r.body;
        p.loading = false;
        p.at = Date.now();
        render();
      })
      .catch(function (e) {
        p.loading = false;
        p.err = "测算失败" + (e && e.message ? "：" + e.message : "");
        render();
      });
  }

  /* 三情景曲线：横轴年数，纵轴年度分红；目标生活费一条虚线 */
  function planChart(res) {
    var base = res.scenarios && res.scenarios.base;
    if (!base || !base.curve || !base.curve.length) return "";
    var pts = [
      { key: "pessimistic", color: "#c0453c", label: "悲观" },
      { key: "base", color: "#1E6E96", label: "中性" },
      { key: "optimistic", color: "#1e7a58", label: "乐观" }
    ];
    var W = 340, H = 150, L = 6, R = 8, T = 12, B = 22;
    var maxV = 0, n = base.curve.length;
    pts.forEach(function (q) {
      var c = (res.scenarios[q.key] || {}).curve || [];
      c.forEach(function (d) {
        if (d.annual_dividend > maxV) maxV = d.annual_dividend;
        if (d.target_cost > maxV) maxV = d.target_cost;
      });
    });
    if (!(maxV > 0)) return "";
    maxV *= 1.08;
    function X(i) { return L + (i / Math.max(1, n - 1)) * (W - L - R); }
    function Y(v) { return T + (maxV - v) / maxV * (H - T - B); }
    var out = [];
    out.push('<line x1="' + L + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W - R) + '" y2="' +
      Y(0).toFixed(1) + '" stroke="#E4EFF5"/>');
    pts.forEach(function (q) {
      var c = (res.scenarios[q.key] || {}).curve || [];
      var d = c.map(function (it, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(it.annual_dividend).toFixed(1); }).join(" ");
      if (d) out.push('<path d="' + d + '" fill="none" stroke="' + q.color + '" stroke-width="1.8"/>');
    });
    // 目标线
    var tc = base.curve[0].target_cost;
    if (tc > 0) {
      out.push('<line x1="' + L + '" y1="' + Y(tc).toFixed(1) + '" x2="' + (W - R) + '" y2="' +
        Y(tc).toFixed(1) + '" stroke="#0e0e10" stroke-width="1" stroke-dasharray="4 3" opacity="0.45"/>');
      out.push('<text x="' + (W - R) + '" y="' + (Y(tc) - 3).toFixed(1) +
        '" text-anchor="end" font-size="9" fill="#767680">生活费 ' + fmtMoneyShort(tc * 100) + "</text>");
    }
    out.push('<text x="' + L + '" y="' + (H - 6) + '" font-size="9" fill="#767680">第 1 年</text>');
    out.push('<text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end" font-size="9" fill="#767680">第 ' + n + " 年</text>");

    var legend = pts.map(function (q) {
      return '<span class="pl-lg"><i style="background:' + q.color + '"></i>' + q.label + "</span>";
    }).join("");

    return '<svg class="pl-svg" viewBox="0 0 ' + W + " " + H + '">' + out.join("") + "</svg>" +
      '<div class="pl-legend">' + legend + "</div>";
  }

  function viewPlan() {
    var p = planState();
    var items = planItems();
    var res = p.res;

    var head = '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>分红复投测算</h1>' +
      '<div class="icon-btn"></div></div>';

    var scopeLine = p.scope
      ? "只用这一只：" + esc(p.scope)
      : (items.length ? "用当前持仓 " + items.length + " 只（按市值加权）" : "当前没有持仓");

    var form =
      '<div class="card ov-card">' +
        '<div class="card-title">按什么测算</div>' +
        '<div class="list-row"><span>组合</span><span class="hint">' + scopeLine + '</span></div>' +
        (p.scope ? '<div class="list-row" data-act="planUseHoldings"><span>改回用全部持仓</span><span class="hint">›</span></div>' : "") +
        '<div class="field-row"><label>每年投</label><input data-act="planAnnual" type="number" inputmode="decimal" value="' +
          esc(String(p.annual)) + '"><span class="hint" style="margin-left:8px">元</span></div>' +
        '<div class="chips-scroll hfee-row">' +
          [12000, 24000, 36000, 60000].map(function (v) {
            return '<span class="hfee-q' + (Number(p.annual) === v ? " on" : "") +
              '" data-act="planSet" data-k="annual" data-v="' + v + '">' + (v / 10000) + "万</span>";
          }).join("") +
        "</div>" +
        '<div class="field-row"><label>投几年</label><input data-act="planHorizon" type="number" inputmode="numeric" value="' +
          esc(String(p.horizon)) + '"><span class="hint" style="margin-left:8px">年</span></div>' +
        '<div class="chips-scroll hfee-row">' +
          [5, 10, 15, 20].map(function (v) {
            return '<span class="hfee-q' + (Number(p.horizon) === v ? " on" : "") +
              '" data-act="planSet" data-k="horizon" data-v="' + v + '">' + v + "年</span>";
          }).join("") +
        "</div>" +
        '<div class="field-row"><label>目标年生活费</label><input data-act="planCost" type="number" inputmode="decimal" value="' +
          esc(String(p.cost)) + '"><span class="hint" style="margin-left:8px">元</span></div>' +
        '<div class="fine-inline">按通胀 ' + (Number(p.infl) * 100).toFixed(0) + "% 逐年抬高目标；红利税 " +
          (Number(p.tax) * 100).toFixed(0) + "%。</div>" +
      "</div>" +
      '<button class="btn-primary' + (items.length ? "" : " disabled") + '" data-act="planRun">开始测算</button>';

    var body;
    if (p.loading) {
      body = '<div class="card ov-card"><div class="sd-note">正在跑 400 轮情景模拟…</div></div>';
    } else if (p.err) {
      body = '<div class="card ov-card"><div class="sd-note">' + esc(p.err) + "</div></div>";
    } else if (!res) {
      body = '<div class="card ov-card"><div class="sd-note">填好上面三项，点「开始测算」。' +
        "结果给的是情景假设，不是承诺。</div></div>";
    } else {
      var b = res.scenarios && res.scenarios.base ? res.scenarios.base : {};
      var pes = res.scenarios && res.scenarios.pessimistic ? res.scenarios.pessimistic : {};
      var opt = res.scenarios && res.scenarios.optimistic ? res.scenarios.optimistic : {};
      var hitYear = b.years_to_target;
      var reach = Number(b.reach_ratio || 0) * 100;

      var headline = hitYear
        ? '<div class="pl-big">第 <b>' + hitYear + '</b> 年分红能覆盖生活费</div>'
        : '<div class="pl-big">' + (res.meta ? res.meta.horizon : p.horizon) + ' 年后覆盖 <b>' +
          (Number(b.end_coverage || 0) * 100).toFixed(0) + '%</b> 生活费</div>';

      var sum =
        '<div class="card ov-card pl-sum">' +
          '<div class="card-title">结果</div>' +
          headline +
          '<div class="sd-note">中性情景达标概率 ' + reach.toFixed(0) + '%；悲观/乐观见下面的曲线。</div>' +
          '<div class="pl-grid">' +
            '<div><i>累计投入</i><b>¥' + money(res.meta ? res.meta.total_annual_invest * res.meta.horizon * 100 : 0) + "</b></div>" +
            '<div><i>期末资产(中)</i><b>¥' + money((b.final_asset || 0) * 100) + "</b></div>" +
            '<div><i>末年分红(中)</i><b>¥' + money((b.final_annual_dividend || 0) * 100) + "</b></div>" +
            '<div><i>末年覆盖</i><b>' + (Number(b.end_coverage || 0) * 100).toFixed(0) + "%</b></div>" +
            '<div><i>悲观末年分红</i><b>¥' + money((pes.final_annual_dividend || 0) * 100) + "</b></div>" +
            '<div><i>乐观末年分红</i><b>¥' + money((opt.final_annual_dividend || 0) * 100) + "</b></div>" +
          "</div>" +
        "</div>" +
        '<div class="card ov-card">' +
          '<div class="card-title">年度分红曲线<span class="kl-cap">虚线是你的生活费目标</span></div>' +
          planChart(res) +
        "</div>";

      var per = (res.per_stock || []).map(function (x) {
        return '<div class="pl-row">' +
          '<div class="pl-row-h"><b>' + esc(x.name || x.ts_code) + "</b>" +
            '<span class="hint">' + (x.weight != null ? (x.weight * 100).toFixed(0) + "%" : "") + "</span></div>" +
          '<div class="pl-row-b">每年 ¥' + fmtMoneyShort((x.annual_invest || 0) * 100) +
            " · 期末 " + fmtShares(x.final_shares || 0) + " 股 / ¥" + fmtMoneyShort((x.final_asset || 0) * 100) +
            " · 末年分红 ¥" + fmtMoneyShort((x.final_annual_dividend || 0) * 100) + "</div>" +
        "</div>";
      }).join("");

      body = sum + '<div class="card ov-card"><div class="card-title">分项</div>' + per +
        '<div class="fine-inline">' + esc(res.risk_notice || "情景模拟，不构成投资建议。") + "</div></div>" +
        '<button class="btn-primary" data-act="planSave">存为我的计划</button>' +
        '<div class="fine-inline" style="text-align:center;padding-bottom:10px">' +
          "存下来后，资产页会按这个计划算「本月该投多少」。" +
        "</div>";
    }

    return head + form + body;
  }

  /* 我的计划：本月该投多少 + 本月已经转进投资户多少。
     「已投」按本月「转入投资户」的转账算——这是用户真会做的动作，
     比要求他每天标记「今天买了」现实得多。 */
  function planProgress() {
    var p = db.plan;
    if (!p || !p.annual) return null;
    var monthly = Math.round(p.annual / 12);
    var ym = String(ui.month || thisMonth());
    var invest = db.wallets.filter(function (w) { return /投资/.test(w.name); })[0];
    var doneCents = 0;
    db.entries.forEach(function (e) {
      if (e.flow !== "move") return;
      if (String(e.day || "").slice(0, 7) !== ym) return;
      if (!invest || e.toWalletId !== invest.id) return;
      doneCents += e.cents;
    });
    var pct = monthly > 0 ? Math.min(100, (doneCents / 100) / monthly * 100) : 0;
    return {
      monthly: monthly, done: doneCents, pct: pct,
      annual: p.annual, cost: p.cost, wallet: invest ? invest.name : ""
    };
  }

  /* ================= 视图：个股详情（股息体检） =================
     数据全来自后端分析服务：/score/{code} 给股息评分，/dividends/{code} 给历史分红。
     两者都是只读接口，断网就显示「拉不到」，账本本身不受影响。
     「分红到账」是这里唯一的写操作——按除权日 × 持股数生成流水，
     和手动记一笔走同一张 entries 表，去重靠 origin+day+cents+code。 */

  function stockState() {
    if (!ui.stock) {
      ui.stock = { code: "", data: null, divs: null, loading: false,
      quote: null, quoteAt: "", quoteErr: "", error: "", at: 0, sync: null, walletId: "",
      bands: null, bandsCode: "", bandsLoading: false,   // 两套判据（估值分位 / 股息分位）
      kline: null, klineCode: "", klineLoading: false, klineErr: "", klineAt: 0 };   // 旧字段保留，避免老数据反序列化报错
    }
    return ui.stock;
  }

  /* 个股页也要实时价。
     原来这里只显示评分表里的收盘价——用户点进来看"今天涨没涨"，
     看到的却是两天前的数字，等于这一页没有行情。 */
  /* 个股的两套判据（PB/PE 分位 + 股息率分位）单独拉一次。
     和评分接口解耦：评分挂了也要能看到"贵不贵、股息处在什么位置"。 */
  function loadBands(code) {
    var stb = stockState();
    if (!code || stb.bandsCode === code) return;   // 同一只票只拉一次（失败也不重试，别刷接口）
    stb.bandsCode = code;
    stb.bandsLoading = true;
    apiFetch("/bands/" + encodeURIComponent(code), {})
      .then(function (r) {
        if (stockState().bandsCode !== code) return;   // 用户已经切到别的票了
        stb.bandsLoading = false;
        stb.bands = r.ok && r.body ? r.body : null;
        render();
      })
      .catch(function () {
        stb.bandsLoading = false;
        render();
      });
  }

  function loadStockQuote(code, force) {
    var stq = stockState();
    if (!code) return;
    if (!force && stq.quote && stq.quoteCode === code && stq.quoteAt) return;
    stq.quoteCode = code;
    var url = AUTH_API + "/quotes?codes=" + encodeURIComponent(code);
    fetch(url, { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (stockState().code !== code) return;
        var q = j && j.quotes && j.quotes[code];
        if (q && isFinite(q.price) && q.price > 0) {
          stq.quote = q;
          stq.quoteAt = (j && j.as_of) || "";
          stq.quoteErr = "";
          render();
        } else {
          stq.quoteErr = "行情源没这只";
        }
      })
      .catch(function () {
        if (stockState().code === code) stq.quoteErr = "行情拉不到";
      });
  }


  /* ================= 交互式日 K =================
     数据：/kline-history（上市以来，前复权），一次拉全量，之后同一次会话内不再请求。
     手势：单指拖动 = 左右平移；双指捏合 = 缩放；点一下某天 = 十字光标 + 当天的价量；
           电脑上滚轮也能缩放。
     状态存在模块级的 KL 里，不放 DOM —— 页面上别的数据（比如 3 秒一次的报价轮询）
     触发整页重绘时，图不会跳回默认位置。 */

  var KL = {
    code: "", bars: null, src: null, period: "d",
    meta: null, at: 0, err: "", loading: false,
    a: 0, b: 0,          // 可见窗口 [a, b)
    cross: -1,           // 十字光标（数组下标），-1 表示不显示
    ma5: null, ma20: null
  };

  var KL_DEFAULT_BARS = 120;     // 第一次进来先给半年左右
  var KL_MIN_BARS = 12;          // 最少放大到 12 根，再多就没法看了
  var KL_MAX_DRAW = 700;         // 一屏最多画多少根；超过就按桶合并

  function klBarsFrom(j) {
    var out = [], n = (j && j.d) ? j.d.length : 0;
    for (var k = 0; k < n; k++) {
      var c = j.c[k];
      if (c == null) continue;
      /* 最新一根常常只有收盘价（盘后补的快照），o/h/l 是空的。
         拿上一根收盘价当开盘价补出来，否则会画成一根开高低收全等的平条。 */
      var prevC = out.length ? out[out.length - 1].c : c;
      var o = j.o[k] == null ? prevC : j.o[k];
      out.push({
        d: j.d[k],
        o: o,
        h: j.h[k] == null ? Math.max(o, c) : j.h[k],
        l: j.l[k] == null ? Math.min(o, c) : j.l[k],
        c: c,
        v: j.v[k] || 0
      });
    }
    return out;
  }

  /* 日线聚合成周/月/季/年：开=当段第一根开、收=当段最后一根收、高低取极值、量求和。
     同花顺的周K月K就是这么来的，不用后端另开接口。 */
  function klBucketKey(d, period) {
    if (period === "w") {
      var dt = new Date(d + "T00:00:00");
      var day = (dt.getDay() + 6) % 7;            // 周一=0
      dt.setDate(dt.getDate() - day);
      return dt.getFullYear() + "-" + (dt.getMonth() + 1) + "-" + dt.getDate();
    }
    if (period === "m") return d.slice(0, 7);
    if (period === "q") return d.slice(0, 4) + "Q" + (Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1);
    if (period === "y") return d.slice(0, 4);
    return d;
  }

  function klAgg(bars, period) {
    if (!period || period === "d" || !bars || !bars.length) return bars;
    var out = [], curKey = null, cur = null;
    for (var i = 0; i < bars.length; i++) {
      var b = bars[i];
      var k = klBucketKey(b.d, period);
      if (k !== curKey) {
        if (cur) out.push(cur);
        curKey = k;
        cur = { d: b.d, d2: b.d, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 };
      } else {
        if (b.h > cur.h) cur.h = b.h;
        if (b.l < cur.l) cur.l = b.l;
        cur.c = b.c;
        cur.d2 = b.d;
        cur.v += b.v || 0;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  function klMA(bars, n) {
    var out = new Array(bars.length), sum = 0;
    for (var k = 0; k < bars.length; k++) {
      sum += bars[k].c;
      if (k >= n) sum -= bars[k - n].c;
      out[k] = k >= n - 1 ? sum / n : null;
    }
    return out;
  }

  var KL_TIMEOUT = 25000;   // 全量日线几百 KB，慢网给足 25 秒，超时也要说清楚
  var KL_CACHE_TTL = 24 * 3600 * 1000;   // 上市以来的日线一天不会变，缓存一天

  function klCacheKey(code) { return "sz.kl.v1." + code; }

  function klReadCache(code) {
    try {
      var o = JSON.parse(localStorage.getItem(klCacheKey(code)) || "null");
      if (!o || !o.at || !o.j || !o.j.d) return null;
      if (Date.now() - o.at > KL_CACHE_TTL) return null;
      return o.j;
    } catch (e) { return null; }
  }

  function klWriteCache(code, j) {
    try {
      localStorage.setItem(klCacheKey(code), JSON.stringify({ at: Date.now(), j: j }));
    } catch (e) {
      /* 存不下就算了（5MB 满了），下次再走网络 */
      try { localStorage.removeItem(klCacheKey(code)); } catch (e2) {}
    }
  }

  function klLoad(code, force) {
    if (!code) return;
    if (!force && KL.code === code && KL.bars && KL.bars.length) return;
    if (KL.loading) return;
    KL.loading = true;
    KL.code = code;
    KL.err = "";
    KL.slow = false;
    render();

    var t0 = Date.now();
    /* 先看本地缓存：昨天看过的股票秒开，不用再下 300KB */
    var cached = force ? null : klReadCache(code);
    if (cached) {
      var cb = klBarsFrom(cached);
      if (cb.length) {
        KL.loading = false;
        KL.src = cb;
        KL.bars = klAgg(cb, KL.period);
        KL.meta = cached;
        KL.at = Date.now();
        KL.ma5 = klMA(KL.bars, 5);
        KL.ma20 = klMA(KL.bars, 20);
        KL.cross = -1;
        KL.b = cb.length;
        KL.a = Math.max(0, cb.length - KL_DEFAULT_BARS);
        render();
        return;
      }
    }

    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () {
      KL.slow = true;
      if (ctrl) ctrl.abort();
    }, KL_TIMEOUT);

    function fail(msg) {
      clearTimeout(timer);
      KL.loading = false;
      KL.err = msg;
      render();
    }

    apiFetch("/kline-history/" + encodeURIComponent(code), ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status + " " + errText(r.body, ""));
        return r.body;
      })
      .then(function (j) {
        clearTimeout(timer);
        KL.loading = false;
        var bars = klBarsFrom(j);
        if (!bars.length) {
          KL.bars = null;
          KL.err = "这只还没有长历史日线";
          render();
          return;
        }
        KL.src = bars;
        KL.bars = klAgg(bars, KL.period);
        KL.meta = j;
        KL.at = Date.now();
        klWriteCache(code, j);
        KL.ma5 = klMA(KL.bars, 5);
        KL.ma20 = klMA(KL.bars, 20);
        KL.cross = -1;
        KL.b = KL.bars.length;
        KL.a = Math.max(0, KL.bars.length - KL_DEFAULT_BARS);
        render();
      })
      .catch(function (e) {
        var msg = (e && e.message) || "";
        if (KL.slow || /abort/i.test(msg)) {
          fail("拉取超时（" + Math.round((Date.now() - t0) / 1000) + " 秒没回来，网络太慢）");
        } else {
          fail("K 线拉不到" + (msg ? "：" + msg : ""));
        }
      });
  }

  /* 可见窗口 → 绘制序列。窗口太宽时按桶合并，保证一屏最多画 700 根左右，
     6419 根也不过是 700 个矩形，手机上照样跟手。 */
  function klSeries() {
    var bars = KL.bars, a = KL.a, b = KL.b;
    var n = Math.max(0, b - a);
    var step = n > KL_MAX_DRAW ? Math.ceil(n / KL_MAX_DRAW) : 1;
    var items = [];
    for (var i = a; i < b; i += step) {
      var j2 = Math.min(b, i + step);
      var o = bars[i].o, h = -Infinity, l = Infinity, v = 0;
      for (var t = i; t < j2; t++) {
        if (bars[t].h > h) h = bars[t].h;
        if (bars[t].l < l) l = bars[t].l;
        v += bars[t].v || 0;
      }
      items.push({
        i0: i, i1: j2 - 1,
        d: bars[i].d, d2: bars[j2 - 1].d,
        o: o, h: h, l: l, c: bars[j2 - 1].c, v: v
      });
    }
    return { items: items, step: step };
  }

  /* 光标停留计时：松手后 1.8 秒自动收起。一直悬着会挡住 K 线，但立刻消失又看不清数字。 */
  var KL_CROSS_HOLD = 1800;
  KL.crossAt = 0;   // 光标最后一次更新时间，超时就当没有
  var _klCrossTimer = null;

  function klCrossClearTimeout() {
    if (_klCrossTimer) { clearTimeout(_klCrossTimer); _klCrossTimer = null; }
  }

  function klCrossArm() {
    KL.crossAt = Date.now();
    klCrossClearTimeout();
    _klCrossTimer = setTimeout(function () {
      _klCrossTimer = null;
      KL.cross = -1;
      klDrawCross();
      klPaintTip();
    }, KL_CROSS_HOLD);
  }

  /* 十字光标：只动一个 <g>，不重画蜡烛 —— 这是滑动跟手的关键 */
  function klDrawCross() {
    var g = document.querySelector(".kl-cross-g");
    var geo = KL._geo;
    if (!g || !geo) return;
    var bars = KL.bars;
    if (!bars || KL.cross < 0 || KL.cross >= bars.length) {
      g.style.display = "none";
      return;
    }
    if (KL.crossAt && Date.now() - KL.crossAt > KL_CROSS_HOLD + 700) {
      KL.cross = -1;
      g.style.display = "none";
      return;
    }
    var col = -1, items = geo.items, k;
    for (k = 0; k < items.length; k++) {
      if (KL.cross >= items[k].i0 && KL.cross <= items[k].i1) { col = k; break; }
    }
    if (col < 0) col = KL.cross < items[0].i0 ? 0 : items.length - 1;
    var x = geo.L + (col + 0.5) * geo.slot;
    var cb = bars[KL.cross];
    var y = geo.T + (geo.hi - cb.c) / (geo.hi - geo.lo) * (geo.V0 - geo.T - 12);
    g.style.display = "";
    g.classList.remove("kl-fade");
    void g.getBoundingClientRect();
    g.classList.add("kl-fade");
    g.setAttribute("transform", "translate(" + x.toFixed(1) + ",0)");
    var circle = g.querySelector("circle");
    if (circle) circle.setAttribute("cy", y.toFixed(1));
  }

  function klDraw() {
    var box2 = document.querySelector(".kl-box");
    if (!box2) return;
    var bars = KL.bars;
    if (!bars || !bars.length) return;
    /* 同一窗口（周期/区间/数据都没变）就别重画了 */
    var drawKey = KL.code + "|" + KL.period + "|" + KL.a + "|" + KL.b;
    if (KL._geo && KL._geo.drawKey === drawKey && box2.querySelector("svg.kl-svg")) {
      klDrawCross();
      klPaintTip();
      return;
    }

    var W = 340, H = 214;
    var L = 4, R = 28, T = 10;
    var PH = 148;               // 价格区高度
    var V0 = T + PH + 12;       // 成交量区起点
    var VH = 26;                // 成交量区高度
    var DB = H - 4;             // 日期轴基线
    var iw = W - L - R;

    var ser = klSeries();
    var items = ser.items, step = ser.step;
    var mx = -Infinity, mn = Infinity, vmax = 0, k;
    for (k = 0; k < items.length; k++) {
      if (items[k].h > mx) mx = items[k].h;
      if (items[k].l < mn) mn = items[k].l;
      if (items[k].v > vmax) vmax = items[k].v;
    }
    // 均线也要算进价格区间，否则 MA 会跑出画布
    for (k = 0; k < items.length; k++) {
      var m5 = KL.ma5[items[k].i1], m20 = KL.ma20[items[k].i1];
      if (m5 != null && m5 > mx) mx = m5;
      if (m5 != null && m5 < mn) mn = m5;
      if (m20 != null && m20 > mx) mx = m20;
      if (m20 != null && m20 < mn) mn = m20;
    }
    if (!(mx > 0) || !(mn > 0) || mx === mn) return;
    var padY = (mx - mn) * 0.08;
    var hi = mx + padY, lo = mn - padY;

    var slot = iw / items.length;
    var bw = Math.max(0.8, Math.min(9, slot * 0.62));
    function X(idx) { return L + (idx + 0.5) * slot; }
    function Y(v) { return T + (hi - v) / (hi - lo) * PH; }

    var out = [];

    // 价格网格 + 右侧价位
    [hi, (hi + lo) / 2, lo].forEach(function (v, idx) {
      var y = Y(v).toFixed(1);
      out.push('<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y +
        '" stroke="#E4EFF5" stroke-width="1"' + (idx === 1 ? ' stroke-dasharray="3 3"' : "") + "/>");
      out.push('<text x="' + (W - 2) + '" y="' + (Number(y) - 2).toFixed(1) +
        '" text-anchor="end" font-size="8.5" fill="#767680">' + v.toFixed(2) + "</text>");
    });

    // 蜡烛
    for (k = 0; k < items.length; k++) {
      var it = items[k], up = it.c >= it.o;
      var col = up ? "#1e7a58" : "#c0453c";
      var x = X(k).toFixed(1);
      out.push('<line x1="' + x + '" y1="' + Y(it.h).toFixed(1) + '" x2="' + x + '" y2="' +
        Y(it.l).toFixed(1) + '" stroke="' + col + '" stroke-width="1"/>');
      var y1 = Y(Math.max(it.o, it.c)), y2 = Y(Math.min(it.o, it.c));
      out.push('<rect x="' + (X(k) - bw / 2).toFixed(1) + '" y="' + y1.toFixed(1) +
        '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, y2 - y1).toFixed(1) +
        '" fill="' + col + '" rx="0.4"/>');
    }

    // MA5 / MA20
    function maPath(arr, color) {
      var d = "", started = false;
      for (var q = 0; q < items.length; q++) {
        var v = arr[items[q].i1];
        if (v == null) continue;
        d += (started ? "L" : "M") + X(q).toFixed(1) + " " + Y(v).toFixed(1) + " ";
        started = true;
      }
      return started ? '<path d="' + d + '" fill="none" stroke="' + color +
        '" stroke-width="1.2" opacity="0.9"/>' : "";
    }
    out.push(maPath(KL.ma5, "#c98a1e"));
    out.push(maPath(KL.ma20, "#1E6E96"));

    // 成交量
    if (vmax > 0) {
      for (k = 0; k < items.length; k++) {
        var hv = (items[k].v / vmax) * VH;
        var upv = items[k].c >= items[k].o;
        out.push('<rect x="' + (X(k) - bw / 2).toFixed(1) + '" y="' + (V0 + VH - hv).toFixed(1) +
          '" width="' + bw.toFixed(1) + '" height="' + Math.max(0.6, hv).toFixed(1) +
          '" fill="' + (upv ? "#1e7a58" : "#c0453c") + '" opacity="0.45" rx="0.3"/>');
      }
    }

    // 日期轴
    out.push('<text x="' + L + '" y="' + DB + '" font-size="8.5" fill="#767680">' +
      esc(items[0].d) + "</text>");
    out.push('<text x="' + (W - R) + '" y="' + DB + '" text-anchor="end" font-size="8.5" fill="#767680">' +
      esc(items[items.length - 1].d2) + "</text>");

    /* 只换 <svg>：.kl-box 和 .kl-gesture 都不能动。
       手指按着的时候把节点换掉，Chrome 会立刻 touchcancel，拖动就断在半路了。 */
    /* 几何留给光标层用：滑动时只动 transform，不重建图形 */
    KL._geo = { items: items, hi: hi, lo: lo, T: T, V0: V0, VH: VH,
                W: W, H: H, L: L, R: R, slot: slot, drawKey: drawKey };

    var svgOld = box2.querySelector("svg.kl-svg");
    if (svgOld && svgOld.parentNode) svgOld.parentNode.removeChild(svgOld);
    box2.insertAdjacentHTML("afterbegin",
      '<svg class="kl-svg" viewBox="0 0 ' + W + " " + H + '">' + out.join("") +
        '<g class="kl-cross-g" style="display:none">' +
          '<line x1="0" y1="' + T + '" x2="0" y2="' + (V0 + VH) +
            '" stroke="#0e0e10" stroke-width="0.8" stroke-dasharray="2 2" opacity="0.55"/>' +
          '<circle cx="0" cy="0" r="2.4" fill="#fff" stroke="#0e0e10" stroke-width="1"/>' +
        "</g>" +
      "</svg>");
    klDrawCross();
    klPaintTip();
  }

  /* 光标悬浮信息 + 区间统计 */
  function klPaintTip() {
    var host = document.querySelector(".kl-host");
    if (!host) return;
    var tip = host.querySelector(".kl-tip");
    var stat = host.querySelector(".kl-stat");
    var bars = KL.bars;
    if (!bars || !bars.length) return;

    /* 卡片跟着光标换边：光标在右半边 → 卡片靠左；反之靠右。这样不压住十字线。 */
    var host2 = document.querySelector(".kl-host");
    if (host2 && KL._geo && KL.cross >= 0) {
      var geo0 = KL._geo, col0 = -1;
      for (var q0 = 0; q0 < geo0.items.length; q0++) {
        if (KL.cross >= geo0.items[q0].i0 && KL.cross <= geo0.items[q0].i1) { col0 = q0; break; }
      }
      if (col0 < 0) col0 = 0;
      var relX = (geo0.L + (col0 + 0.5) * geo0.slot) / geo0.W;
      var tipEl = host2.querySelector(".kl-tip");
      if (tipEl) {
        if (relX > 0.55) { tipEl.style.left = "16px"; tipEl.style.right = "auto"; }
        else { tipEl.style.left = "auto"; tipEl.style.right = "16px"; }
      }
    }

    if (KL.cross >= 0 && KL.crossAt && Date.now() - KL.crossAt > KL_CROSS_HOLD + 700) KL.cross = -1;
    if (KL.cross >= 0 && KL.cross < bars.length) {
      var b = bars[KL.cross];
      var prev = KL.cross > 0 ? bars[KL.cross - 1].c : b.o;
      var chg = prev > 0 ? ((b.c - prev) / prev) * 100 : 0;
      var col = chg >= 0 ? "var(--pos)" : "var(--neg)";
      if (tip) {
        tip.hidden = false;
        klShowTip(tip);
        tip.innerHTML =
          '<b class="kl-t-d">' + esc(b.d) + "</b>" +
          '<span class="kl-t-r">开 ' + b.o.toFixed(2) + " · 高 " + b.h.toFixed(2) +
          " · 低 " + b.l.toFixed(2) + " · 收 <b>" + b.c.toFixed(2) + "</b></span>" +
          '<span class="kl-t-r" style="color:' + col + '">' +
            (chg >= 0 ? "+" : "") + chg.toFixed(2) + "%</span>" +
          '<span class="kl-t-r">量 ' + klVol(b.v) + "</span>";
      }
    } else if (tip) {
      tip.hidden = true;
    }

    if (stat) {
      var a = KL.a, z = KL.b - 1;
      var first = bars[a] ? bars[a].o : 0;
      var lastC = bars[z] ? bars[z].c : 0;
      var rg = first > 0 ? ((lastC - first) / first) * 100 : 0;
      var hh = -Infinity, ll = Infinity;
      for (var q = a; q <= z; q++) {
        if (bars[q].h > hh) hh = bars[q].h;
        if (bars[q].l < ll) ll = bars[q].l;
      }
      var colr = rg >= 0 ? "var(--pos)" : "var(--neg)";
      stat.innerHTML =
        "<span>" + esc(bars[a].d) + " → " + esc(bars[z].d) + " · " + (KL.b - KL.a) + " 根</span>" +
        '<span style="color:' + colr + '">区间 ' + (rg >= 0 ? "+" : "") + rg.toFixed(2) + "%</span>" +
        "<span>高 " + hh.toFixed(2) + " · 低 " + ll.toFixed(2) + "</span>" +
        (KL.meta && KL.meta.count
          ? "<span>共 " + KL.meta.count + " 根 · " + (KL.meta.adjust === "qfq" ? "前复权" : "后复权") +
            " · " + esc(String(KL.meta.first || "")) + " 起</span>"
          : "");
    }
  }

  /* 卡片淡出交给 CSS 动画（1.6 秒后自动消失）：
     JS 定时器在安卓 WebView 里可能被节流，CSS 动画不会。每次显示都重启动画。 */
  function klShowTip(el) {
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
  }

  function klVol(v) {
    if (!v) return "—";
    if (v >= 1e8) return (v / 1e8).toFixed(2) + " 亿手";
    if (v >= 1e4) return (v / 1e4).toFixed(1) + " 万手";
    return Math.round(v) + " 手";
  }

  /* 缩放 / 平移的公共入口：保持右端或指定锚点不动 */
  function klZoom(newCount, anchorRatio) {
    var bars = KL.bars;
    if (!bars || !bars.length) return;
    var n = bars.length;
    newCount = Math.max(KL_MIN_BARS, Math.min(n, Math.round(newCount)));
    var ratio = anchorRatio == null ? 1 : Math.max(0, Math.min(1, anchorRatio));
    var end = KL.b;
    var start = Math.round(end - newCount * (1 - ratio) - newCount * ratio * 0 + (KL.b - KL.a) * 0);
    // 锚点：ratio=0 固定左端，ratio=1 固定右端，中间按比例
    start = Math.round(KL.a + (KL.b - KL.a) * ratio - newCount * ratio);
    var endNew = start + newCount;
    if (start < 0) { start = 0; endNew = newCount; }
    if (endNew > n) { endNew = n; start = Math.max(0, n - newCount); }
    KL.a = start;
    KL.b = endNew;
    if (KL.cross >= 0) {          // -1 表示"没在虚线状态"，别把 -1 当成越界去夹
      if (KL.cross >= KL.b) KL.cross = KL.b - 1;
      if (KL.cross < KL.a) KL.cross = KL.a;
    }
    klDraw();
  }

  function klPanBy(deltaBars) {
    var bars = KL.bars;
    if (!bars) return;
    var n = bars.length, w = KL.b - KL.a;
    var a = KL.a + deltaBars;
    if (a < 0) a = 0;
    if (a + w > n) a = n - w;
    if (a === KL.a) return;
    KL.a = a;
    KL.b = a + w;
    KL.cross = -1;
    klDraw();
  }

  /* 绑定手势：只绑一次，重复 render 后重新 mount 也能复用 */
  function klBind(host) {
    if (host._klBound) return;
    host._klBound = true;
    var box = host.querySelector(".kl-box");
    var pad = host.querySelector(".kl-gesture");
    if (!box || !pad) return;

    function vx(clientX) {
      var r = box.getBoundingClientRect();
      var k = (clientX - r.left) / Math.max(1, r.width);
      return 4 + k * (340 - 4 - 28);     // 换算到 viewBox 的绘图宽度
    }
    function idxAt(clientX) {
      var ser = klSeries();
      if (!ser.items.length) return -1;
      var slot = (340 - 4 - 28) / ser.items.length;
      var k = Math.floor((vx(clientX) - 4) / slot);
      k = Math.max(0, Math.min(ser.items.length - 1, k));
      return ser.items[k].i1;
    }

    var drag = null, pinch = null, moved = 0, downAt = 0;

    function slotPx() {
      var ser = klSeries();
      var r = box.getBoundingClientRect();
      var scale = Math.max(1, r.width) / (340 - 4 - 28);
      return ((340 - 4 - 28) / Math.max(1, ser.items.length)) * scale;
    }

    /* 两指：捏合缩放（灵敏度 1.7 次幂，沿用） */
    function pinchStart(e) {
      var dx = e.touches[0].clientX - e.touches[1].clientX;
      var dy = e.touches[0].clientY - e.touches[1].clientY;
      var d0 = Math.hypot(dx, dy);
      if (d0 < 30) return false;
      pinch = { dist: d0, count: KL.b - KL.a };
      drag = null;
      return true;
    }
    function pinchMove(e) {
      var dx2 = e.touches[0].clientX - e.touches[1].clientX;
      var dy2 = e.touches[0].clientY - e.touches[1].clientY;
      var d = Math.max(30, Math.hypot(dx2, dy2));
      var want = pinch.count * Math.pow(pinch.dist / d, 1.7);
      var cur = KL.b - KL.a;
      if (Math.abs(want - cur) < Math.max(1, cur * 0.02)) return;
      klZoom(want, 0.5);
    }

    /* 单指按下：虚线状态 → 拖光标；平时 → 拖时间轴 */
    function beginDrag(x) {
      downAt = Date.now();
      moved = 0;
      klCrossClearTimeout();
      drag = { x: x, a: KL.a, b: KL.b, cross: KL.cross >= 0 };
      if (drag.cross) {
        var ci0 = idxAt(x);
        if (ci0 >= 0) { KL.cross = ci0; KL.crossAt = Date.now(); klDrawCross(); klPaintTip(); }
        klCrossArm();
      }
    }

    function moveDrag(x, allowPrevent, ev) {
      if (!drag) return;
      drag.lastX = x;
      var dxm = x - drag.x;
      if (Math.abs(dxm) > 3) {
        moved = Math.abs(dxm);
        if (allowPrevent && ev) ev.preventDefault();
      }
      if (drag.cross) {
        /* 虚线状态：手指指哪儿光标停哪儿（拖到边上继续翻） */
        var r = box.getBoundingClientRect();
        var rel = (x - r.left) / Math.max(1, r.width);
        if (rel < 0.05 && KL.a > 0) klPanBy(-Math.max(1, Math.round((KL.b - KL.a) * 0.12)));
        else if (rel > 0.95 && KL.b < KL.bars.length) klPanBy(Math.max(1, Math.round((KL.b - KL.a) * 0.12)));
        var ci = idxAt(x);
        if (ci >= 0 && ci !== KL.cross) { KL.cross = ci; KL.crossAt = Date.now(); klDrawCross(); klPaintTip(); }
        klCrossArm();
        return;
      }
      /* 平时：整段平移（不出光标、不显示数字） */
      if (Math.abs(dxm) <= 3) return;
      var sp = slotPx();
      var want2 = Math.round(-dxm / Math.max(0.5, sp));
      var n = KL.bars.length, w = drag.b - drag.a;
      var a = Math.max(0, Math.min(n - w, drag.a + want2));
      if (a !== KL.a) { KL.a = a; KL.b = a + w; klDraw(); }
    }

    function endDrag(x) {
      if (!drag) return;
      var wasCross = drag.cross;
      var ci = idxAt(x);
      if (moved < 6 && Date.now() - downAt < 400) {
        /* 点一下：直接把光标放到那天（不进开关逻辑，避免"上次没退干净"影响这次） */
        KL.cross = ci >= 0 ? ci : -1;
        KL.crossAt = Date.now();
        drag = null;
        klDrawCross();
        klPaintTip();
        if (KL.cross >= 0) klCrossArm();
        return;
      }
      drag = null;
      /* 拖完松手立刻收：不点蜡烛的时候别挂着一块卡片挡图 */
      if (wasCross) {
        klCrossClearTimeout();
        KL.cross = -1;
        klDrawCross();
        klPaintTip();
      }
    }

    pad.addEventListener("touchstart", function (e) {
      if (e.touches.length === 2) { pinchStart(e); return; }
      if (e.touches.length === 1) beginDrag(e.touches[0].clientX);
    }, { passive: true });

    pad.addEventListener("touchmove", function (e) {
      if (pinch && e.touches.length === 2) { e.preventDefault(); pinchMove(e); return; }
      if (e.touches.length === 1) moveDrag(e.touches[0].clientX, true, e);
    }, { passive: false });

    pad.addEventListener("touchend", function () {
      if (pinch) { pinch = null; return; }
      endDrag(drag ? (drag.lastX == null ? drag.x : drag.lastX) : 0);
    }, { passive: true });

    /* 系统打断（页面滚动、被上层截走）：当一次松手处理，别留下卡住的光标 */
    pad.addEventListener("touchcancel", function () {
      pinch = null;
      if (drag) { drag = null; }
      if (KL.cross >= 0) klCrossArm();
    }, { passive: true });

    // 电脑上：滚轮缩放；按住拖跟手指一样（平时平移，虚线状态读数）
    pad.addEventListener("wheel", function (e) {
      e.preventDefault();
      var r = box.getBoundingClientRect();
      var ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      var factor = e.deltaY > 0 ? 1.25 : 0.8;
      klZoom((KL.b - KL.a) * factor, ratio);
    }, { passive: false });

    pad.addEventListener("mousedown", function (e) { beginDrag(e.clientX); });
    pad.addEventListener("mousemove", function (e) { moveDrag(e.clientX, false); });
    pad.addEventListener("mouseup", function (e) { endDrag(e.clientX); });
    pad.addEventListener("mouseleave", function () { drag = null; });
  }

  /* K 线卡片本体：跟评分/分红无关，所以评分没回来时也先把它画出来 */
  function klCardHtml(code) {
    var ready = KL.code === code && KL.bars && KL.bars.length;
    return '<div class="card ov-card">' +
      '<div class="card-title">K 线' +
        '<span class="kl-cap">拖动看别的时段 · 点一下再拖=看每天价格 · 双指缩放</span>' +
      "</div>" +
      '<div class="kl-host" data-code="' + esc(code) + '">' +
        '<div class="kl-tip" hidden></div>' +
        '<div class="kl-box"><div class="kl-gesture"></div></div>' +
        '<div class="kl-stat">' +
          (ready ? ""
            : (KL.loading
              ? "正在拉上市以来的日线（第一次会慢一点）…"
              : esc(KL.err || "还没有这只的日线") +
                ' · <span class="kl-retry" data-act="sdKlineReload" data-code="' + esc(code) + '">重试</span>')) +
        "</div>" +
        '<div class="kl-periods">' +
          [["d", "日"], ["w", "周"], ["m", "月"], ["q", "季"], ["y", "年"]].map(function (x) {
            return '<span class="kl-p' + ((KL.period || "d") === x[0] ? " on" : "") +
              '" data-act="klPeriod" data-p="' + x[0] + '">' + x[1] + "</span>";
          }).join("") +
        "</div>" +
        '<div class="kl-tools">' +
          '<span class="kl-nav" data-act="klPanPrev">‹</span>' +
          '<span class="kl-nav" data-act="klZoomOut">－</span>' +
          '<span class="kl-nav" data-act="klZoomIn">＋</span>' +
          '<span class="kl-nav" data-act="klPanNext">›</span>' +
          '<span class="kl-hint">按住左右滑看每一天</span>' +
        "</div>" +
      "</div>" +
    "</div>";
  }

  /* 页面重绘后重新挂载：数据在就重画，没数据就拉一次 */
  function klMount() {
    var host = document.querySelector(".kl-host");
    if (!host) return;
    var code = host.getAttribute("data-code") || "";
    if (KL.code === code && KL.bars && KL.bars.length) {
      klBind(host);
      klDraw();
      return;
    }
    if (!KL.loading) klLoad(code);
    else klBind(host);
  }

  function loadStockDetail(code, force) {
    var st = stockState();
    if (!code) return;
    if (st.loading) return;
    if (!force && st.code === code && st.data && Date.now() - st.at < 10 * 60 * 1000) return;
    st.code = code;
    st.loading = true;
    st.error = "";
    if (!st.data || st.data.ts_code !== code) st.data = null;
    render();

    function get(path) {
      return apiFetch(path, {}).then(function (r) {
        if (!r.ok) throw new Error(errText(r.body, "HTTP " + r.status));
        return r.body;
      });
    }

    loadStockQuote(code, force);
    Promise.all([get("/score/" + encodeURIComponent(code)), get("/dividends/" + encodeURIComponent(code))])
      .then(function (res) {
        if (stockState().code !== code) return;
        st.loading = false;
        st.data = res[0];
        st.divs = res[1] || [];
        st.at = Date.now();
        render();
      })
      .catch(function (e) {
        if (stockState().code !== code) return;
        st.loading = false;
        st.error = (e && e.message) || "拉不到这只的数据";
        render();
      });
  }

  /* 把历史分红按「我的持股数」折成钱：只有除权日在持仓期内才该算我的 */
  function mySharesOf(code) {
    var hs = (db.holdings || []).filter(function (h) { return h.code === code; });
    return hs.reduce(function (a, h) { return a + (Number(h.shares) || 0); }, 0);
  }

  function divRowsFor(code) {
    var st = stockState();
    var shares = mySharesOf(code);
    var cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - 24);
    var cut = ymd(cutoff);
    return (st.divs || []).filter(function (d) {
      return d.ex_date && d.cash_div_pretax > 0 && d.ex_date >= cut;
    }).map(function (d) {
      var dps = Number(d.cash_div_pretax) || 0;
      return {
        exDate: d.ex_date, dps: dps,
        amountCents: Math.round(dps * shares * 100),
        shares: shares,
        done: (db.entries || []).some(function (e) {
          return e.origin === "dividend" && e.day === d.ex_date &&
            e.cents === Math.round(dps * shares * 100) &&
            String(e.memo || "").indexOf(code) >= 0;
        })
      };
    });
  }

  /* 生成待确认清单（不写库）：用户得看一眼再点头，自动写错了比不写更糟 */
  function startDivSync(code) {
    var st = stockState();
    var shares = mySharesOf(code);
    if (!shares) { toast("先在持仓里加这只，才知道该给你算多少"); return; }
    var rows = divRowsFor(code).filter(function (x) { return !x.done && x.amountCents > 0; });
    if (!rows.length) { toast("近两年没有可补的分红，或已经记过了"); return; }
    st.sync = rows;
    var invest = (db.wallets || []).filter(function (w) { return /投资|证券|股票/.test(w.name); })[0];
    st.walletId = invest ? invest.id : ((db.wallets[0] || {}).id || "");
    render();
  }

  function commitDivSync(code) {
    var st = stockState();
    var rows = st.sync || [];
    if (!rows.length) return;
    var w = st.walletId;
    if (!w) { toast("先选个账户"); return; }
    var name = (st.data && st.data.name) || code;
    var added = 0;
    rows.forEach(function (x) {
      if (x.done || !x.amountCents) return;
      db.entries.unshift({
        id: uid("e"), flow: "in", cents: x.amountCents, tagId: "t_div",
        walletId: w, day: x.exDate,
        memo: name + " 分红 " + code,
        origin: "dividend", at: Date.now()
      });
      x.done = true;
      added++;
    });
    save();
    st.sync = null;
    toast("已记 " + added + " 笔分红，去账本里能看到");
    render();
  }

  function sdBar(label, v, cls) {
    var n = Math.max(0, Math.min(100, Number(v) || 0));
    return '<div class="sd-dim">' +
      '<span class="lb">' + label + "</span>" +
      '<span class="tr"><i class="' + (cls || "") + '" style="width:' + n.toFixed(1) + '%"></i></span>' +
      '<b>' + n.toFixed(0) + "</b></div>";
  }

  /* ================= 到手股息率 =================
     页面上的「当前股息率」是毛数：每股分红 ÷ 股价，一分成本没扣。
     实际到手差三样东西：

     ① 券商佣金：万 2.5 起，但很多券商有「最低 5 元」——
        买 1 万块也是 5 元，等于 0.05%，小资金被这条吃掉得更多
     ② 过户费：成交额 0.001%（沪深都收，金额很小）
     ③ 红利税：按持股期限差别化征收，这是大头
        持股 ≤1 个月 20%、1 个月–1 年 10%、超过 1 年 0%

     第 ③ 条对「长期拿着吃股息」这件事是决定性的：
     同一只票，短线进出和拿满一年，到手的股息率能差两成。
     所以不能只给一个毛数字。 */

  var COST = {
    commissionRate: 0.00025,   // 佣金万 2.5
    commissionMin: 5,          // 单笔最低 5 元
    transferRate: 0.00001,     // 过户费 0.001%
    stampRate: 0.0005,         // 印花税 0.05%（仅卖出）
    sampleAmount: 10000        // 示例买入金额（元）
  };

  /* 买入一趟的成本率（佣金按最低 5 元兜底，小资金更接近真实） */
  function buyCostRate(amount) {
    var amt = Number(amount) || COST.sampleAmount;
    var fee = Math.max(amt * COST.commissionRate, COST.commissionMin) + amt * COST.transferRate;
    return fee / amt;
  }

  /* 卖出成本率：佣金 + 过户费 + 印花税（印花税只有卖出收） */
  function sellCostRate(amount) {
    var amt = Number(amount) || COST.sampleAmount;
    var fee = Math.max(amt * COST.commissionRate, COST.commissionMin) +
      amt * COST.transferRate + amt * COST.stampRate;
    return fee / amt;
  }

  /* 到手股息率。
     gross 是小数（0.0375 表示 3.75%）。
     roundTrip=true 表示把卖出那趟也算进去（短线场景才该算）。 */
  function netYield(gross, holdMonths, roundTrip) {
    var g = Number(gross);
    if (!isFinite(g) || g <= 0) return null;
    var cost = buyCostRate(COST.sampleAmount);
    if (roundTrip) cost += sellCostRate(COST.sampleAmount);
    // 分红除权后到手金额先被佣金摊薄，再按持股期限扣红利税
    var afterCost = g - cost;
    if (afterCost < 0) afterCost = 0;
    var taxRate = holdMonths > 12 ? 0 : (holdMonths > 1 ? 0.10 : 0.20);
    return afterCost * (1 - taxRate);
  }

  function viewStock(code) {
    var st = stockState();
    var d = st.data && st.data.ts_code === code ? st.data : null;
    var head = '<div class="topbar"><div class="icon-btn" data-act="back">‹</div>' +
      "<h1>" + esc((d && d.name) || code || "个股") + '</h1><div class="icon-btn"></div></div>';

    if (!code) return head + '<div class="empty">没带股票代码</div>';
    if (!d && !st.loading && !st.error) setTimeout(function () { loadStockDetail(code); }, 0);
    setTimeout(function () { loadBands(code); }, 0);
    setTimeout(function () { klMount(); }, 0);

    var hs = (db.holdings || []).filter(function (h) { return h.code === code; })[0];
    var body = "";

    /* 动作条跟数据无关：后端挂了、行情拉不到，也要能改自己的持仓。
       所以它放在「没数据」的分支之前先算出来。 */
    var acts = '<div class="sd-acts">' +
      (hs
        ? '<span class="sd-act" data-act="editHolding" data-id="' + esc(hs.id) + '">修改持仓</span>'
        : '<span class="sd-act" data-act="addThisStock" data-code="' + esc(code) +
          '" data-name="' + esc((d && d.name) || "") + '">加入持仓</span>') +
      '<span class="sd-act" data-act="goHoldings">全部持仓</span>' +
      '<span class="sd-act" data-act="goPlan" data-code="' + esc(code) + '">用这只测算</span>' +
      "</div>";

    if (st.error && !d) {
      body = '<div class="empty">' + esc(st.error) +
        '<div class="empty-act" data-act="sdReload" data-code="' + esc(code) + '">重试</div></div>';
      /* 评分/分红拉不到时，K 线照样给——用户来看图，不该被别的接口连累 */
      return head + acts + klCardHtml(code) + body;
    }
    if (!d) {
      /* 评分/分红还没回来时，先把 K 线给出来——它不依赖那些接口 */
      return head + acts + klCardHtml(code) +
        '<div class="dc-skel"><i></i><i></i><i></i></div>';
    }

    /* --- 价格 + 我的持仓 ---
       价格优先级：实时行情 > 持仓里记的价 > 评分基准日的收盘价。
       以前缺了实时这一路，页面上永远是评分表那天的收盘价。 */
    var stq = stockState();
    var q = stq.quote && stq.quoteCode === code ? stq.quote : null;
    var liveCents = q && isFinite(q.price) && q.price > 0 ? Math.round(q.price * 100) : null;
    var closeCents = Math.round((d.close || 0) * 100);
    var priceCents = liveCents != null ? liveCents
      : (hs && hs.priceCents != null ? hs.priceCents : closeCents);
    var isLive = liveCents != null;
    var mv = hs ? Math.round(hs.shares * priceCents) : 0;
    var cost = hs ? Math.round(hs.shares * hs.costCents) : 0;
    var pnl = mv - cost;
    var pnlPct = cost ? (pnl / cost) * 100 : 0;

    /* 行情时间只取时分：后端给的是 ISO，长串在窄屏上会被挤掉 */
    var qt = String((q && q.quote_time) || stq.quoteAt || "");
    var qtShort = "";
    if (liveCents != null) {
      var hm = qt.match(/(\d{1,2}:\d{2})/);
      qtShort = hm ? hm[1] : "";
    }
    var chgTxt = "";
    if (isLive && isFinite(q.change) && isFinite(q.pct_chg)) {
      var up = q.change >= 0;
      chgTxt = '<span class="sd-chg ' + (up ? "up" : "down") + '">' +
        (up ? "+" : "") + Number(q.change).toFixed(2) + "（" +
        (up ? "+" : "") + Number(q.pct_chg).toFixed(2) + "%）</span>";
    }
    var priceTag = isLive
      ? '<span class="sd-live"><i></i>实时' + (qtShort ? " " + esc(qtShort) : "") + "</span>" + chgTxt
      : '<span class="sd-close">收盘价' + (d.score_date ? " · " + esc(d.score_date) : "") + "</span>";

    body += acts;
    body += '<div class="hero sd-hero">' +
      '<div class="label">' + esc(d.name || code) + " " + esc(code) + "</div>" +
      '<div class="big"><span class="cur">¥</span>' + money(priceCents) + "</div>" +
      '<div class="sd-pxline">' + priceTag + "</div>" +
      (hs
        ? '<div class="delta ' + (pnl < 0 ? "down" : pnl > 0 ? "up" : "") + '">持有 <b>' + fmtShares(hs.shares) +
          "</b> 股 · 市值 <b>¥" + money(mv) + "</b> · 盈亏 <b>" + (pnl >= 0 ? "+" : "-") + "¥" + money(Math.abs(pnl)) +
          "（" + (pnlPct >= 0 ? "+" : "") + pnlPct.toFixed(1) + "%）</b></div>"
        : '<div class="delta">还没买这只 · 下面可以看它的股息质量</div>') +
      "</div>";

    /* --- 股息评分 --- */
    var score = Number(d.composite_score);
    var scoreOk = isFinite(score);
    var grade = !scoreOk ? "无评分" : score >= 80 ? "优秀" : score >= 60 ? "还不错" : score >= 40 ? "一般" : "偏弱";
    body += '<div class="card ov-card sd-score">' +
      '<div class="card-title">股息评分</div>' +
      '<div class="sd-top">' +
        '<div class="sd-big">' + (scoreOk ? score.toFixed(0) : "—") + "</div>" +
        '<div class="sd-top-r">' +
          "<b>" + grade + "</b>" +
          "<span>当前股息率（毛） " + (d.current_yield != null ? (d.current_yield * 100).toFixed(2) + "%" : "—") + "</span>" +
          "<span>连续分红 " + (d.consecutive_years != null ? d.consecutive_years + " 年" : "—") +
            " · 累计 " + (d.total_dividend_count != null ? d.total_dividend_count + " 次" : "—") + "</span>" +
        "</div>" +
      "</div>" +
      sdBar("稳定性", d.stability_score) +
      sdBar("成长性", d.growth_score) +
      sdBar("连续性", d.continuity_score) +
      sdBar("稳健度", d.steadiness_score) +
      sdBar("覆盖度", d.coverage_score) +
      '<div class="sd-note">' +
        (d.score_date ? "按 " + esc(d.score_date) + " 收盘 ¥" + (d.close != null ? Number(d.close).toFixed(2) : "—") + " 计算 · " : "") +
        (d.avg3_year_dividend ? "近 3 年平均每股分红 ¥" + d.avg3_year_dividend + " · " : "") +
        (d.cagr5 != null ? (d.cagr_label || "近 5 年增长率") + " " + Number(d.cagr5).toFixed(1) + "%" : "") +
      "</div>" +
      (d.forecast_source
        ? '<div class="sd-note">预测：分红 ¥' + (d.predicted_d0 != null ? Number(d.predicted_d0).toFixed(2) : "—") +
          " · 增速 " + (d.predicted_g != null ? (Number(d.predicted_g) * 100).toFixed(1) + "%" : "—") +
          "（" + esc(d.forecast_source) + (d.forecast_year ? " · " + d.forecast_year : "") + "）</div>"
        : "") +
    "</div>";

    /* --- 日 K（上市以来，可缩放/平移） --- */
    body += klCardHtml(code);

    /* --- 到手股息率：把成本扣掉再说 --- */
    var gy = Number(d.current_yield);
    if (isFinite(gy) && gy > 0) {
      var yLong = netYield(gy, 24, false);      // 拿满一年，免红利税，也不卖
      var yMid = netYield(gy, 6, false);        // 1 个月到 1 年，扣 10%
      var yShort = netYield(gy, 0.5, true);     // 1 个月内卖掉，扣 20% + 一买一卖成本
      function pct(v) { return v == null ? "—" : (v * 100).toFixed(2) + "%"; }
      function diff(v) {
        if (v == null) return "";
        var dd = (v - gy) * 100;
        return '<em class="sd-diff">' + (dd >= 0 ? "+" : "") + dd.toFixed(2) + "pt</em>";
      }
      body += '<div class="card ov-card">' +
        '<div class="card-title">到手股息率</div>' +
        '<div class="sd-yield">' +
          '<div class="sd-y-row"><span>持有满 1 年（免税）</span><b>' + pct(yLong) + "</b>" + diff(yLong) + "</div>" +
          '<div class="sd-y-row"><span>持 1 个月–1 年（税 10%）</span><b>' + pct(yMid) + "</b>" + diff(yMid) + "</div>" +
          '<div class="sd-y-row"><span>1 个月内卖掉（税 20%）</span><b>' + pct(yShort) + "</b>" + diff(yShort) + "</div>" +
        "</div>" +
        '<div class="sd-note">按买入 ' + COST.sampleAmount + " 元估算：佣金万 2.5（最低 5 元）+ 过户费 0.001%" +
          "，卖出另收印花税 0.05%。红利税按持股期限：满 1 年免税、1 个月至 1 年 10%、1 个月内 20%。</div>" +
      "</div>";
    }

    /* --- 估值：便宜度（醒目） + PE / PB / ROE / 市赚率 --- */
    var pe = Number(d.pe), pb = Number(d.pb);
    var roe = pe > 0 && pb > 0 ? (pb / pe) * 100 : null;   // ROE ≈ PB / PE
    var pr = d.value_pr != null ? Number(d.value_pr) : (roe && roe > 0 ? pe / roe : null);
    var vScore = d.value_score != null ? Number(d.value_score) : null;
    var vLabel = d.value_label || (pr == null ? "缺数据"
      : pr < 1 ? "明显便宜" : pr < 1.5 ? "偏便宜" : pr < 2.5 ? "合理" : "偏贵");
    var vPremium = d.value_premium != null ? Number(d.value_premium) : null;
    var vTone = /便宜/.test(vLabel) ? "cheap" : /偏贵/.test(vLabel) ? "rich" : "fair";

    /* 两拨人看两套数：一屏给两个结论，别让他们自己换算。
       分位方向不同，标签里必须写清楚（PB 越低越便宜 / 股息率越高越便宜）。 */
    var bd = st.bands || null;
    var viewsCard = "";
    if (bd) {
      var rp = bd.repair || null;
      var dv2 = bd.dividend || null;
      function pctCell(v, unit) {
        return v == null ? "—" : (Math.round(Number(v)) + "%");
      }
      var repRow = rp
        ? '<div class="vw-row" data-act="goPickStrategy" data-v="repair">' +
            '<div class="vw-k">吃修复</div>' +
            '<div class="vw-v">PB ' + (rp.pb != null ? Number(rp.pb).toFixed(2) : "—") +
              ' · 分位 ' + pctCell(rp.pb_pct) +
              ' · ROE ' + (rp.roe != null ? Number(rp.roe).toFixed(1) + "%" : "—") + "</div>" +
            '<div class="vw-tag ' + (/便宜|极低/.test(rp.pb_label || "") ? "cheap" : /偏贵|高位/.test(rp.pb_label || "") ? "rich" : "fair") + '">' +
              esc(rp.pb_label || "—") + (rp.roe_trend ? " · " + esc(rp.roe_trend) : "") + "</div>" +
          "</div>"
        : "";
      /* 修复目标价：告诉用户"涨到多少就算修复完成"。
         中位是常见目标，负空间说明已经修复过了——这比"分位 67%"直观得多。 */
      var tipRep = "";
      if (rp && rp.target_med != null && rp.pb_med != null) {
        var uMed = Number(rp.upside_med);
        var parts = ['修复到 5 年中位（PB ' + Number(rp.pb_med).toFixed(2) + '）→ ' +
          Number(rp.target_med).toFixed(2) + " 元"];
        if (Number.isFinite(uMed)) {
          parts.push(uMed >= 0
            ? "还有 " + uMed.toFixed(0) + "% 空间"
            : "已超过 " + Math.abs(uMed).toFixed(0) + "%（修复基本完成）");
        }
        if (rp.target_p70 != null) {
          var u70 = Number(rp.upside_p70);
          parts.push("到 70 分位（PB " + Number(rp.pb_p70).toFixed(2) + '）→ ' +
            Number(rp.target_p70).toFixed(2) + " 元" +
            (Number.isFinite(u70) ? "（" + (u70 >= 0 ? "+" : "") + u70.toFixed(0) + "%）" : ""));
        }
        /* 离场纪律：目标价告诉用户"涨到多少算修复完"，这里补"等多久算白等"。
           光有目标价没有时限，容易变成死等一只不会再修复的票。 */
        if (Number.isFinite(uMed) && uMed > 0) {
          parts.push("多数 2~3 年内到位，36 个月还没动就换票");
        }
        tipRep = '<div class="vw-tip">' + parts.join("；") + "</div>";
      }

      var divRow = dv2
        ? '<div class="vw-row" data-act="goPickStrategy" data-v="dividend">' +
            '<div class="vw-k">吃分红</div>' +
            '<div class="vw-v">股息率 ' + (dv2.dy != null ? (Number(dv2.dy) * 100).toFixed(2) + "%" : "—") +
              ' · 分位 ' + pctCell(dv2.dy_pct) +
              ' · 覆盖 ' + (dv2.cover_pct != null ? Math.round(Number(dv2.cover_pct)) + "%" : "—") + "</div>" +
            '<div class="vw-tag ' + (/可加仓/.test(dv2.signal || "") ? "cheap" : /别加|太低/.test(dv2.signal || "") ? "rich" : "fair") + '">' +
              esc(dv2.signal || "—") + "</div>" +
          "</div>"
        : "";
      if (repRow || divRow) {
        viewsCard = '<div class="card ov-card">' +
          '<div class="card-title">两种看法' +
            '<span class="kl-cap">同一只票，两拨人看到的不一样</span></div>' +
          repRow + tipRep + divRow +
          '<div class="sd-note">PB 分位越低越便宜，股息率分位越高越便宜；两套都是"相对自己历史"，' +
            '不是和别的公司比。点一行进对应榜单。</div>' +
        "</div>";
      }
    }
    /* 分批建仓表：回测证明一次性全买 65.5% 胜率，1/3 + 跌10%补 + 跌20%补 升到 71.5%，
       最深浮亏从 -13.7% 收窄到 -9.7%，而涨的那批也不吃亏（83.8% -> 85.3%）。
       用户原话「越便宜的时候买更多份额」——把这句话落成三档价。 */
    var btCard = "";
    if (d.close != null && Number(d.close) > 0) {
      var c0 = Number(d.close);
      var pb0 = Number(d.pb);
      var legs = [
        { k: "一档", r: 0, w: "1/3", note: "现价就建" },
        { k: "二档", r: -0.10, w: "1/3", note: "跌 10% 补" },
        { k: "三档", r: -0.20, w: "1/3", note: "跌 20% 补" }
      ];
      var btRows = legs.map(function (lg) {
        var px = c0 * (1 + lg.r);
        var pbv = Number.isFinite(pb0) && pb0 > 0 ? pb0 * (1 + lg.r) : null;
        return '<div class="bt-row">' +
          '<div class="bt-k">' + lg.k + "<span>" + lg.note + "</span></div>" +
          '<div class="bt-p">¥' + px.toFixed(2) +
            (pbv != null ? '<span class="bt-pb">PB ' + pbv.toFixed(2) + "</span>" : "") + "</div>" +
          '<div class="bt-w">' + lg.w + "</div>" +
        "</div>";
      }).join("");
      /* 止盈止损按"三档都成交后的均价"算：均价 = (1 + 0.9 + 0.8) / 3 = 0.9 倍现价。
         按首档价算会让止损位离真实成本更远，等于没设。 */
      var avgCost = c0 * (1 + 0.9 + 0.8) / 3;
      var tpPx = avgCost * 1.30;
      var slPx = avgCost * 0.70;
      var planRow = '<div class="bt-plan">' +
          '<div class="bt-plan-h">三档都成交时，均价 ¥' + avgCost.toFixed(2) + "</div>" +
          '<div class="bt-plan-b">' +
            '<span class="bt-px tp">止盈 ¥' + tpPx.toFixed(2) + "<i>+30%</i></span>" +
            '<span class="bt-px sl">止损 ¥' + slPx.toFixed(2) + "<i>-30%</i></span>" +
          "</div></div>";
      btCard = '<div class="card ov-card bt-card"><div class="card-title">分批建仓' +
        '<span class="kl-cap">别一把梭，越跌越买</span></div>' +
        btRows +
        planRow +
        '<div class="bt-foot">历史回测（2015-2026，8012 个"PB<1 且 ROE≥6"的样本点，' +
          '覆盖 8 个入场年份）：分批在每一年都比一把梭高 4~10 个百分点，' +
          '年份等权后 56.6% → 64.8%，最深浮亏 -13.7% → -9.7%。' +
          '分批不保证赚钱，是保证买贵了也能把成本摊下来。' +
          '止盈止损用 +30% / -30%：回测里更紧的止损反而更低胜率' +
          '（-15% 止损胜率只剩 55%，正常波动就把你扫出去了）。' +
          '这只是单笔胜率，等权买 10 只以上能到 90%。回测不代表未来。</div>' +
      "</div>";
    }
    var vIcon = /明显便宜/.test(vLabel) ? "◎" : /偏便宜/.test(vLabel) ? "◍" : /合理/.test(vLabel) ? "◐" : "◔";
    if (btCard) body += btCard;
    body += '<div class="card ov-card">' +
      '<div class="card-title">估值' +
        '<span class="kl-cap">贵不贵看这里，不是看股息评分</span>' +
      "</div>" +
      '<div class="val-hero ' + vTone + '">' +
        '<div class="val-badge">' + vIcon + " " + esc(vLabel) + "</div>" +
        (vScore != null
          ? '<div class="val-score">便宜度 <b>' + vScore.toFixed(0) + "</b><i>/20</i></div>"
          : "") +
      "</div>" +
      '<div class="sd-grid">' +
        '<div><i>PE</i><b>' + (isFinite(pe) && pe > 0 ? pe.toFixed(1) : "—") + "</b></div>" +
        '<div><i>PB</i><b>' + (isFinite(pb) && pb > 0 ? pb.toFixed(2) : "—") + "</b></div>" +
        '<div><i>ROE</i><b>' + (roe != null ? roe.toFixed(1) + "%" : "—") + "</b></div>" +
        '<div><i>市赚率</i><b>' + (pr != null ? pr.toFixed(2) : "—") + "</b></div>" +
      "</div>" +
      '<div class="sd-note">' +
        "市赚率 = PE ÷ ROE%，低于 1 就是「赚得比价格多」。" +
        (vPremium != null
          ? " 分红溢价 " + vPremium.toFixed(2) + "（今年每股分红 ÷ 近 3 年均值，>1 说明分红比过去厚而价格没跟上）。"
          : "") +
      "</div>" +
      '<div class="sd-note">便宜度 = 分红溢价 + 市赚率两把尺子合成（0–20，越高越便宜）。' +
        "股息评分只看分红质量，<b>满分不等于便宜</b>。</div>" +
    "</div>";

    /* 两种看法单独拼，别塞进上面那串字符串里 —— 混在一起时多插一次就会渲染出两份 */
    body += viewsCard;


    /* --- 分红历史 + 到账流水 --- */
    var rows2 = divRowsFor(code);
    var shares = mySharesOf(code);
    var recent12 = rows2.filter(function (x) {
      return x.exDate >= ymd(new Date(Date.now() - 365 * 86400000));
    });
    var sum12 = recent12.reduce(function (a, x) { return a + x.amountCents; }, 0);
    var hist = rows2.slice(0, 10).map(function (x) {
      return '<div class="sd-div-row' + (x.done ? " done" : "") + '">' +
        '<span class="d">' + esc(x.exDate) + "</span>" +
        '<span class="v">每股 ¥' + x.dps.toFixed(3) + "</span>" +
        '<span class="a">' + (shares ? "¥" + money(x.amountCents) : "—") + "</span>" +
        '<span class="t">' + (x.done ? "已记" : "") + "</span>" +
      "</div>";
    }).join("");

    var syncBox = "";
    if (st.sync && st.sync.length) {
      var wopts = (db.wallets || []).map(function (w) {
        return '<option value="' + esc(w.id) + '"' + (w.id === st.walletId ? " selected" : "") + ">" + esc(w.name) + "</option>";
      }).join("");
      syncBox = '<div class="sd-sync">' +
        '<div class="sd-sync-h">按除权日记 ' + st.sync.length + " 笔到账</div>" +
        '<div class="au-chips">' +
        chipsHtml(db.wallets || [], stockState().walletId || (db.wallets[0] && db.wallets[0].id), "sdWalletPick", 0) +
      "</div>" +
        st.sync.map(function (x) {
          return '<div class="sd-div-row"><span class="d">' + esc(x.exDate) + "</span>" +
            '<span class="v">每股 ¥' + x.dps.toFixed(3) + "</span>" +
            '<span class="a">¥' + money(x.amountCents) + "</span></div>";
        }).join("") +
        '<div class="sd-sync-btns">' +
          '<button class="btn-primary" data-act="sdDivConfirm" data-code="' + esc(code) + '">确认记入账本</button>' +
          '<button class="btn-ghost" data-act="sdDivCancel">取消</button>' +
        "</div>" +
      "</div>";
    }

    body += '<div class="card ov-card">' +
      '<div class="card-title">分红到账</div>' +
      (shares
        ? '<div class="sd-note">按你持有的 ' + fmtShares(shares) + " 股算，近 12 个月应到账 <b>¥" + money(sum12) + "</b></div>"
        : '<div class="sd-note">还没持仓这只，先加进持仓才能折算到账金额</div>') +
      hist +
      (shares ? '<button class="btn-primary sd-btn" data-act="sdDivSync" data-code="' + esc(code) + '">按持仓算一遍分红</button>' : "") +
      syncBox +
    "</div>";

    return head + (hs ? "" : "") + body;
  }

  /* ================= 视图：自动记账规则 =================
     「这家店我上次设成吃饭」——规则就是这件事的记忆。
     有了它，同一个商户下次自动填好分类，用户只需要点确认。 */
  function viewAutoRules() {
    var keys = Object.keys(db.autoRules || {});
    var rows = keys.map(function (k) {
      var r = ruleOf(k);
      var tag = r && r.tagId ? db.tags.filter(function (t) { return t.id === r.tagId; })[0] : null;
      var w = r && r.walletId ? db.wallets.filter(function (x) { return x.id === r.walletId; })[0] : null;
      var flowTxt = r && r.flow === "in" ? "收入" : r && r.flow === "move" ? "转账" : r && r.flow === "out" ? "支出" : "";
      var bits = [];
      if (flowTxt) bits.push(flowTxt);
      if (tag) bits.push(tag.name);
      if (w) bits.push(w.name);
      return '<div class="pl-row">' +
        '<div class="pl-row-h"><b>' + esc(k) + "</b>" +
          '<span class="hint">' + esc(bits.join(" · ") || "只记了分类") + "</span></div>" +
        '<div class="au-chips" style="margin-top:6px">' +
          '<span class="au-del-inline" data-act="dropAutoRule" data-k="' + esc(k) + '">删除这条规则</span>' +
        "</div>" +
      "</div>";
    }).join("");

    return setHead("自动记账规则") +
      '<div class="card ov-card">' +
        '<div class="card-title">' + (keys.length ? keys.length + " 条规则" : "还没有规则") + "</div>" +
        (keys.length ? rows
          : '<div class="fine-inline">在「自动识别」里确认一笔时，改过的分类会按商户记住。' +
            "下次同一个商户（比如「楼下小卖部」）自动填好，你只需要点确认。</div>") +
      "</div>" +
      (keys.length
        ? '<button class="btn-ghost sd-del-hold" data-act="dropAllAutoRules">清空全部规则</button>'
        : "");
  }

  /* ================= 视图：财务全景 ================= */

  /* ================= D2 · 年度账单（2026-12-20） =================
     统计页加「今年」卡：今年收入/支出/结余 + 支出 Top3 + 同比去年 */
  function yearStats(yearKey) {
    // yearKey: "2026"
    var inc = 0, out = 0, div = 0;
    var byTag = {};
    db.entries.forEach(function (e) {
      if (String(e.day).slice(0, 4) !== yearKey) return;
      if (e.flow === "in") inc += e.cents;
      else if (e.flow === "out") {
        out += e.cents;
        var t = tagById(e.tagId) || { id: e.tagId, name: "?" };
        if (t.name === "股息") div += e.cents;
        byTag[t.name] = (byTag[t.name] || 0) + e.cents;
      }
    });
    var top3 = Object.keys(byTag).map(function (name) {
      return { name: name, cents: byTag[name] };
    }).sort(function (a, b) { return b.cents - a.cents; }).slice(0, 3);
    return { inc: inc, out: out, div: div, top3: top3 };
  }

  // 某一年的支出按分类汇总（名字 → 分），D4 分类同比用
  function tagSpendOfYear(yearKey) {
    var m = {};
    (db.entries || []).forEach(function (e) {
      if (!e || !e.day || e.flow !== "out") return;
      if (String(e.day).slice(0, 4) !== yearKey) return;
      var t = tagById(e.tagId);
      var name = t ? t.name : "未分类";
      m[name] = (m[name] || 0) + (e.cents || 0);
    });
    return m;
  }

  /* ================= D3 · 自定义报表（2026-12-27） =================
     统计页 →「报表」：按时间 / 账户 / 分类 / 收支配筛选，
     按分类 / 账户 / 月分组，输出 笔数 / 金额 / 占比，可导出 CSV。
     只读 db.entries，老数据缺字段当无。 */
  function rpState() {
    if (!ui.rp) {
      var n = new Date();
      ui.rp = {
        range: "month",
        from: ymd(new Date(n.getFullYear(), n.getMonth(), 1)),
        to: ymd(new Date(n.getFullYear(), n.getMonth() + 1, 0)),
        wallet: "",
        tag: "",
        flow: "out",
        group: "tag"
      };
    }
    return ui.rp;
  }

  function rpRange() {
    var st = rpState();
    var n = new Date();
    if (st.range === "year") {
      return { from: n.getFullYear() + "-01-01", to: n.getFullYear() + "-12-31" };
    }
    if (st.range === "custom") {
      return { from: st.from || "0000-01-01", to: st.to || "9999-12-31" };
    }
    return {
      from: ymd(new Date(n.getFullYear(), n.getMonth(), 1)),
      to: ymd(new Date(n.getFullYear(), n.getMonth() + 1, 0))
    };
  }

  function rpRows() {
    var st = rpState();
    var rg = rpRange();
    var map = {}, order = [], total = 0, count = 0;
    (db.entries || []).forEach(function (e) {
      if (!e || !e.day) return;
      if (e.flow !== st.flow) return;
      if (e.day < rg.from || e.day > rg.to) return;
      if (st.wallet && e.walletId !== st.wallet) return;
      if (st.tag && e.tagId !== st.tag) return;
      var key, name;
      if (st.group === "wallet") {
        key = e.walletId || "";
        var w = db.wallets.filter(function (x) { return x.id === key; })[0];
        name = w ? w.name : "未指定账户";
      } else if (st.group === "month") {
        key = String(e.day).slice(0, 7);
        name = key;
      } else {
        key = e.tagId || "";
        var t = tagById(key);
        name = t ? t.name : "未分类";
      }
      if (!map[key]) { map[key] = { key: key, name: name, count: 0, cents: 0 }; order.push(key); }
      map[key].count++;
      map[key].cents += (e.cents || 0);
      total += (e.cents || 0);
      count++;
    });
    var rows = order.map(function (k) { return map[k]; });
    rows.sort(function (a, b) { return b.cents - a.cents; });
    return { rows: rows, total: total, count: count };
  }

  function viewReport() {
    var st = rpState();
    var rg = rpRange();
    var data = rpRows();

    function segItem(act, val, label, on) {
      return '<button class="' + (on ? "on" : "") + '" data-act="' + act +
        '" data-v="' + esc(val) + '">' + label + "</button>";
    }

    var rangeSeg = '<div class="seg">' +
      segItem("rpRange", "month", "本月", st.range === "month") +
      segItem("rpRange", "year", "今年", st.range === "year") +
      segItem("rpRange", "custom", "自定义", st.range === "custom") +
      "</div>";

    var customBox = st.range === "custom"
      ? '<div class="card"><div class="field-row"><label>开始</label>' +
          '<input type="date" data-act="rpFrom" value="' + esc(st.from) + '"></div>' +
          '<div class="field-row"><label>结束</label>' +
          '<input type="date" data-act="rpTo" value="' + esc(st.to) + '"></div></div>'
      : "";

    var flowSeg = '<div class="seg">' +
      segItem("rpFlow", "out", "支出", st.flow === "out") +
      segItem("rpFlow", "in", "收入", st.flow === "in") +
      "</div>";

    var groupSeg = '<div class="seg">' +
      segItem("rpGroup", "tag", "按分类", st.group === "tag") +
      segItem("rpGroup", "wallet", "按账户", st.group === "wallet") +
      segItem("rpGroup", "month", "按月", st.group === "month") +
      "</div>";

    var walChips = '<div class="chips-scroll">' +
      '<div class="chip ' + (st.wallet ? "" : "on") + '" data-act="rpWallet" data-v="">全部账户</div>' +
      db.wallets.map(function (w) {
        return '<div class="chip ' + (st.wallet === w.id ? "on" : "") +
          '" data-act="rpWallet" data-v="' + esc(w.id) + '">' + esc(w.name) + "</div>";
      }).join("") +
      "</div>";

    var tagChips = '<div class="chips-scroll">' +
      '<div class="chip ' + (st.tag ? "" : "on") + '" data-act="rpTag" data-v="">全部' +
        (st.flow === "in" ? "收入" : "支出") + "分类</div>" +
      db.tags.filter(function (t) { return t.flow === st.flow; }).map(function (t) {
        return '<div class="chip ' + (st.tag === t.id ? "on" : "") +
          '" data-act="rpTag" data-v="' + esc(t.id) + '">' + esc(t.name) + "</div>";
      }).join("") +
      "</div>";

    var head = '<div class="rp-row rp-head"><span>' +
      (st.group === "wallet" ? "账户" : st.group === "month" ? "月份" : "分类") +
      "</span><span>笔数</span><span>金额</span><span>占比</span></div>";

    var bodyRows = data.rows.length
      ? data.rows.map(function (r) {
          var pct = data.total > 0 ? (r.cents / data.total * 100) : 0;
          return '<div class="rp-row"><span class="rp-name">' + esc(r.name) + "</span>" +
            "<span>" + r.count + "</span>" +
            '<span class="rp-amt">¥' + money(r.cents) + "</span>" +
            "<span>" + pct.toFixed(1) + "%</span></div>";
        }).join("")
      : '<div class="empty">这个范围里没有' + (st.flow === "in" ? "收入" : "支出") + "记录</div>";

    return (
      '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>报表</h1><div class="icon-btn"></div></div>' +
      rangeSeg + customBox +
      '<div class="card rp-card"><div class="card-title">筛选</div>' +
        '<div class="rp-cap">类型</div>' + flowSeg +
        '<div class="rp-cap">分组维度</div>' + groupSeg +
        '<div class="rp-cap">账户</div>' + walChips +
        '<div class="rp-cap">分类</div>' + tagChips +
      "</div>" +
      '<div class="card rp-card"><div class="card-title">' + esc(rg.from) + " ~ " + esc(rg.to) + "</div>" +
        '<div class="rp-sum">共 <b>' + data.count + "</b> 笔 · 合计 <b>¥" + money(data.total) + "</b></div>" +
        head + bodyRows +
        '<div class="rp-actions"><div class="qa-btn" data-act="rpExport">导出 CSV</div></div>' +
      "</div>"
    );
  }

  function rpExportCsv() {
    var st = rpState();
    var rg = rpRange();
    var data = rpRows();
    var head = [
      st.group === "wallet" ? "账户" : st.group === "month" ? "月份" : "分类",
      "笔数", "金额(元)", "占比(%)"
    ];
    var lines = [head.join(",")];
    data.rows.forEach(function (r) {
      var pct = data.total > 0 ? (r.cents / data.total * 100) : 0;
      lines.push([csvCell(r.name), r.count, (r.cents / 100).toFixed(2), pct.toFixed(1)].join(","));
    });
    lines.push([csvCell("合计"), data.count, (data.total / 100).toFixed(2), "100.0"].join(","));
    var csv = "\ufeff" + lines.join("\r\n");
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "报表_" + rg.from + "_" + rg.to + "_" + (st.flow === "in" ? "收入" : "支出") + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast("已导出 CSV");
  }

  function viewOverview() {
    // 2026-12-20b · A9 概览小卡：已垫付未报销总额
    var pendingClaim = 0;
    db.entries.forEach(function (e) {
      if (e.claim && e.claim.on && e.claim.status === "pending") {
        pendingClaim += e.cents;
      }
    });
    var claimCard = pendingClaim > 0
      ? '<div class="card ov-card claim-card" data-act="goClaimList">' +
          '<div class="card-title">待报销</div>' +
          '<div class="claim-amount">¥' + money(pendingClaim) + "</div>" +
          '<div class="fine-inline">点我看明细 ›</div>' +
        "</div>"
      : "";

    var yearKey = ui.month.slice(0, 4);
    var y = yearFlow(yearKey);
    var hs = holdingStats();
    var bal = walletBalances();
    var cashTotal = db.wallets.reduce(function (a, w) { return a + (bal[w.id] || 0); }, 0);
    var totalAssets = cashTotal + hs.mv;
    var netWorth = totalAssets;
    var cover = y.out > 0 ? (y.div / y.out) * 100 : 0;
    var months = y.out > 0 ? y.div / (y.out / 12) : 0;
    var barW = Math.min(100, cover);
    var pnlPct = hs.cost > 0 ? (hs.pnl / hs.cost) * 100 : 0;
    var investPct = netWorth > 0 ? (hs.mv / netWorth) * 100 : 0;

    var coverDesc;
    if (y.out <= 0) coverDesc = "今年还没有支出记录";
    else if (cover <= 0) coverDesc = "今年还没有分红到账，去「记一笔」记成股息";
    else if (cover < 50) coverDesc = "分红能覆盖 " + months.toFixed(1) + " 个月生活费";
    else if (cover < 100) coverDesc = "分红能覆盖 " + months.toFixed(1) + " 个月，超过半年了";
    else coverDesc = "分红已覆盖全年支出，多出 ¥" + money(y.div - y.out);

    /* 近 6 个月净资产走势：没有历史快照，就用「当前净值 - 之后的净流量」倒推，
       方向是对的，持仓按当前市值近似。 */
    var mp = ui.month.split("-");
    var ms = [];
    for (var i = 5; i >= 0; i--) {
      var d = new Date(Number(mp[0]), Number(mp[1]) - 1 - i, 1);
      ms.push(d.getFullYear() + "-" + pad(d.getMonth() + 1));
    }
    var running = netWorth;
    var series = [];
    for (var j = ms.length - 1; j >= 0; j--) {
      series[j] = running;
      var xs = summarize(ms[j]);
      running -= (xs.inc - xs.out);
    }
    var sMin = Math.min.apply(null, series);
    var sMax = Math.max.apply(null, series);
    var sSpan = (sMax - sMin) || 1;
    var VBW = 340, VBY0 = 34, VBY1 = 10;
    function sparkY(v) { return (VBY0 - ((v - sMin) / sSpan) * (VBY0 - VBY1)).toFixed(1); }
    var pts = series.map(function (v, k) {
      return ((k / (series.length - 1)) * VBW).toFixed(1) + "," + sparkY(v);
    }).join(" ");
    var trendUp = series[series.length - 1] >= series[0];
    var areaPts = "0,40 " + pts + " " + VBW + ",40";
    var lastY = sparkY(series[series.length - 1]);

    /* 一句话提示：本月花掉多少、日均多少、和上月比 */
    var cur = summarize(ui.month);
    var prevD = new Date(Number(mp[0]), Number(mp[1]) - 2, 1);
    var prevKey = prevD.getFullYear() + "-" + pad(prevD.getMonth() + 1);
    var prev = summarize(prevKey);
    var dayCount = new Date(Number(mp[0]), Number(mp[1]), 0).getDate();
    function yuanInt(cents) {
      return Math.round(cents / 100).toLocaleString("zh-CN");
    }
    var tipL, tipR;
    if (cur.out > 0) {
      tipL = "本月已花 <b>¥" + yuanInt(cur.out) + "</b>";
      tipR = "日均 <b>¥" + yuanInt(cur.out / dayCount) + "</b>";
      if (prev.out > 0) {
        var dp = ((cur.out - prev.out) / prev.out) * 100;
        tipR += ' <em class="' + (dp >= 0 ? "up" : "dn") + '">' +
          (dp >= 0 ? "↑" : "↓") + Math.abs(dp).toFixed(0) + "%</em>";
      }
    } else {
      tipL = "本月还没记账";
      tipR = "点右下角 ＋ 开始";
    }

    return (
      '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>财务全景</h1><div class="icon-btn"></div></div>' +
      claimCard +
      '<div class="hero nw-head">' +
        '<div class="label">净资产 · ' + esc(yearKey) + "</div>" +
        '<div class="big"><span class="cur">¥</span>' + money(netWorth) + "</div>" +
        '<div class="nw-spark-wrap">' +
          '<span class="nw-spark-cap">近 6 个月净资产</span>' +
          '<svg class="nw-spark" viewBox="0 0 346 40" preserveAspectRatio="none" aria-hidden="true">' +
            '<defs><linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">' +
              '<stop offset="0%" stop-color="#0e0e10" stop-opacity="0.2"/>' +
              '<stop offset="100%" stop-color="#0e0e10" stop-opacity="0"/>' +
            "</linearGradient></defs>" +
            '<polygon points="' + areaPts + '" fill="url(#nwGrad)"/>' +
            '<polyline points="' + pts + '"' + (trendUp ? "" : ' style="stroke:var(--neg)"') + "/>" +
            '<circle cx="' + VBW + '" cy="' + lastY + '" r="3.4" fill="var(--ink)"/>' +
          "</svg>" +
        "</div>" +
      "</div>" +
      '<div class="nw-tip"><span>' + tipL + "</span>" +
        '<span class="nw-tip-r">' + tipR + "</span></div>" +
      '<div class="stk stk-cash">' +
        '<span class="stk-label">流动资产</span>' +
        '<span class="stk-num">' + money(cashTotal) + "</span>" +
      "</div>" +
      '<div class="stk stk-invest">' +
        '<span class="stk-label">投资资产</span>' +
        '<div class="stk-big">' + money(hs.mv) + "</div>" +
        '<div class="stk-foot">' +
          "<span>浮动盈亏 " + (hs.pnl >= 0 ? "+" : "−") + "¥" + money(Math.abs(hs.pnl)) +
            "（" + (pnlPct >= 0 ? "+" : "−") + Math.abs(pnlPct).toFixed(1) + "%）</span>" +
          '<span class="stk-pct">' + investPct.toFixed(0) + "%</span>" +
        "</div>" +
      "</div>" +
      '<div class="nw-gap"></div>' +
      '<div class="card ov-card"><div class="card-title">股息覆盖率</div>' +
        '<div class="cover">' +
          '<div class="cover-num">' + cover.toFixed(0) + "<span>%</span></div>" +
          '<div class="cover-desc">' + coverDesc + "</div>" +
          '<div class="track"><i style="width:' + barW.toFixed(1) + '%"></i></div>' +
        "</div>" +
        '<div class="list-row"><span>年度分红收入</span><span class="hint" style="color:var(--pos)">+¥' + money(y.div) + "</span></div>" +
        '<div class="list-row"><span>年度生活支出</span><span class="hint">¥' + money(y.out) + "</span></div>" +
        '<div class="list-row"><span>年度总收入</span><span class="hint">+¥' + money(y.inc) + "</span></div>" +
        '<div class="list-row"><span>年度结余</span><span class="hint">' + cash(y.inc - y.out) + "</span></div>" +
      "</div>" +
      // 2026-12-20 · D2 年度账单卡
      (function () {
        var cur = yearStats(yearKey);
        var prevYear = String(Number(yearKey) - 1);
        var prev = yearStats(prevYear);
        var outPctRow = cur.top3.length ? cur.top3.map(function (t) {
          var pct = cur.out > 0 ? (t.cents / cur.out * 100).toFixed(0) : 0;
          return '<div class="list-row"><span>' + esc(t.name) + "</span>" +
            '<span class="hint">¥' + money(t.cents) + " · " + pct + "%</span></div>";
        }).join("") : '<div class="list-row"><span>还没有支出分类</span><span class="hint">-</span></div>';
        var cmpRow;
        if (prev.out > 0) {
          var dp = ((cur.out - prev.out) / prev.out * 100).toFixed(0);
          var sign = Number(dp) >= 0 ? "↑" : "↓";
          cmpRow = '<div class="list-row"><span>同比去年</span>' +
            '<span class="hint" style="color:' + (Number(dp) >= 0 ? "var(--neg)" : "var(--pos)") + '">' +
            sign + Math.abs(dp) + "%</span></div>";
        } else cmpRow = '<div class="list-row"><span>同比去年</span><span class="hint">去年没数据</span></div>';
        return '<div class="card ov-card"><div class="card-title">' + yearKey + " 年账单</div>" +
          '<div class="list-row"><span>收入</span><span class="hint" style="color:var(--pos)">+¥' + money(cur.inc) + "</span></div>" +
          '<div class="list-row"><span>支出（不含转账）</span><span class="hint">¥' + money(cur.out) + "</span></div>" +
          '<div class="list-row"><span>结余</span><span class="hint" style="color:' + (cur.inc - cur.out >= 0 ? "var(--pos)" : "var(--neg)") + '">' +
          cash(cur.inc - cur.out) + "</span></div>" +
          cmpRow +
          '<div style="margin:6px 0;font-size:11px;color:var(--txt-dim)">支出 Top3 分类</div>' +
          outPctRow +
        "</div>";
      })() +
      // 2026-12-27 · D4 趋势 / 同环比
      (function () {
        var mp2 = ui.month.split("-");
        var pD = new Date(Number(mp2[0]), Number(mp2[1]) - 2, 1);
        var prevMKey = pD.getFullYear() + "-" + pad(pD.getMonth() + 1);
        var prevYear = String(Number(yearKey) - 1);
        var curM = summarize(ui.month).out;
        var prevM = summarize(prevMKey).out;
        var momTxt = " —", momCls = "";
        if (prevM > 0 && curM > 0) {
          var rm = (curM - prevM) / prevM * 100;
          momTxt = (rm >= 0 ? " ↑" : " ↓") + Math.abs(rm).toFixed(0) + "%";
          // 支出涨了是坏消息（红），降了是好消息（绿）
          momCls = rm >= 0 ? "yoy-up" : "yoy-dn";
        }
        var curY = yearStats(yearKey).out;
        var prevY = yearStats(prevYear).out;
        var yearRow = "";
        if (prevY > 0) {
          var ry = (curY - prevY) / prevY * 100;
          if (isFinite(ry)) {
            yearRow = '<div class="list-row"><span>' + yearKey + " 年支出 vs " + prevYear + " 年</span>" +
              '<span class="hint">¥' + money(curY) + ' <em class="' + (ry >= 0 ? "yoy-up" : "yoy-dn") + '">' +
              (ry >= 0 ? "↑" : "↓") + Math.abs(ry).toFixed(0) + "%</em></span></div>";
          }
        }
        var curMap = tagSpendOfYear(yearKey);
        var prevMap = tagSpendOfYear(prevYear);
        var deltas = Object.keys(curMap).map(function (n) {
          var c = curMap[n], p = prevMap[n] || 0;
          return { name: n, d: c - p, pct: p > 0 ? (c - p) / p * 100 : null };
        });
        var ups = deltas.filter(function (x) { return x.d > 0; })
          .sort(function (a, b) { return b.d - a.d; }).slice(0, 3);
        var downs = deltas.filter(function (x) { return x.d < 0; })
          .sort(function (a, b) { return a.d - b.d; }).slice(0, 3);
        function deltaRow(x, up) {
          var pctTxt = x.pct == null
            ? "新增"
            : (isFinite(x.pct) ? Math.abs(x.pct).toFixed(0) + "%" : "—");
          return '<div class="list-row"><span>' + esc(x.name) + "</span>" +
            '<span class="hint">' + (up ? "+" : "−") + "¥" + money(Math.abs(x.d)) +
            ' <em class="' + (up ? "yoy-up" : "yoy-dn") + '">' + (up ? "↑" : "↓") + pctTxt + "</em></span></div>";
        }
        var topTxt;
        if (!prevY) {
          topTxt = '<div class="list-row"><span>分类同比</span><span class="hint">—（去年没数据）</span></div>';
        } else if (!ups.length && !downs.length) {
          topTxt = '<div class="list-row"><span>分类同比</span><span class="hint">—</span></div>';
        } else {
          topTxt = ups.map(function (x) { return deltaRow(x, true); }).join("") +
            downs.map(function (x) { return deltaRow(x, false); }).join("");
        }
        return '<div class="card ov-card"><div class="card-title">趋势 · 同环比</div>' +
          '<div class="list-row"><span>本月支出 vs 上月</span>' +
            '<span class="hint">¥' + money(curM) +
              (momCls ? ' <em class="' + momCls + '">' + momTxt.trim() + "</em>" : momTxt) +
            "</span></div>" +
          yearRow +
          '<div style="margin:6px 0;font-size:11px;color:var(--txt-dim)">分类同比 Top3</div>' +
          topTxt +
        "</div>";
      })() +
      '<div class="card ov-card"><div class="card-title">持仓</div>' +
        '<div class="list-row"><span>持仓市值</span><span class="hint">¥' + money(hs.mv) + "</span></div>" +
        '<div class="list-row"><span>持仓成本</span><span class="hint">¥' + money(hs.cost) + "</span></div>" +
        '<div class="list-row"><span>浮动盈亏</span><span class="hint" style="color:' + (hs.pnl >= 0 ? "var(--pos)" : "var(--neg)") + '">' +
          (hs.pnl >= 0 ? "+" : "-") + "¥" + money(Math.abs(hs.pnl)) + "</span></div>" +
        '<div class="list-row" data-act="goHoldings"><span>管理持仓</span><span class="hint">' + hs.list.length + " 只 ›</span></div>" +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">钱生钱</div>' +
        '<div class="list-row" data-act="goPickStrategy" data-v="dividend"><span>找吃分红的</span>' +
          '<span class="hint">股息率够高 + 历史高位 + 分红没缩水 ›</span></div>' +
        '<div class="list-row" data-act="goPickStrategy" data-v="repair"><span>找吃修复的</span>' +
          '<span class="hint">PB 分位低 + ROE 没恶化 ›</span></div>' +
        '<div class="list-row" data-act="goPick"><span>选股榜单</span>' +
          '<span class="hint">全市场筛选、自己配条件 ›</span></div>' +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">躺平测算</div>' +
        '<div class="list-row" data-act="goPlan"><span>分红复投测算</span>' +
          '<span class="hint">按持仓算哪年能覆盖生活费 ›</span></div>' +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">口径</div>' +
        '<div class="list-row"><span>净资产</span><span class="hint">账户余额 + 持仓市值</span></div>' +
        '<div class="list-row"><span>分红收入</span><span class="hint">流水里标签为「股息」的收入</span></div>' +
        '<div class="list-row"><span>生活支出</span><span class="hint">不含转账</span></div>' +
      "</div>"
    );
  }

  /* 点通知进来 / 从后台切回来时，立刻重拉待确认。
     坑在这里：App 已经停在 #/auto 时，location.hash 设成一样的值不会触发 hashchange，
     页面就一直是进来之前的旧状态 —— 用户看到的是"点开什么都没有，得手动刷新"。 */
  window.__szRefreshAuto = function () {
    try {
      /* 没登录时后端一律 401，拉也是白拉，还会在待确认页上飘一条"网络不通"。
         登录完 render 会重进这个视图，那时候再拉。 */
      if (!auth || !auth.token) {
        if (parseHash().view !== "auto") { location.hash = "#/auto"; }
        render();
        return 1;
      }
      if (parseHash().view !== "auto") { location.hash = "#/auto"; }
      var a = autoState();
      a.remote = null;          // 丢掉旧列表，别拿旧数据先占位
      a._rawSig = "";           // 同时把「内容没变就不重绘」的指纹清掉，否则这次拉取会被跳过
      a.err = "";
      loadPendingRaw();
      render();
      return 1;
    } catch (e) { return 0; }
  };

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    if (parseHash().view !== "auto") return;
    window.__szRefreshAuto();
  });

  /* ================= 视图：自动识别 ================= */

  /* 把「支付通知 / 银行短信 / 账单明细」这类文字变成账本里的一笔。
     解析在 auto.js，这里只管交互：粘贴 → 识别 → 改分类 → 一次记下。
     用户改过的分类会记进 db.autoRules，同一个商户下次直接认。 */
  function autoState() {
    if (!ui.auto) ui.auto = { text: "", items: [], remote: [], skipped: [], parsed: false, err: "", loading: false };
    return ui.auto;
  }

  function runAutoParse(text) {
    var a = autoState();
    if (typeof text === "string") a.text = text;
    a.parsed = true;
    a.err = "";
    if (!window.SZAuto) {
      a.items = [];
      a.err = "识别模块没加载，刷新一下页面";
      return;
    }
    if (!String(a.text || "").trim()) {
      a.items = [];
      a.skipped = [];
      a.err = "先把要识别的文字粘进来";
      return;
    }
    var r = window.SZAuto.parse(a.text, { learning: db.autoRules || {} });
    a.items = r.items;
    a.skipped = r.skipped || [];
    if (!r.items.length) a.err = "没找到带金额的记录，检查一下是不是复制全了";
  }

  /* 采集端（通知监听 / 悬浮球 / Tasker / 快捷指令）会把原文推到服务端，
     这里拉下来用同一套 auto.js 规则解析。
     采集端只负责丢文本，规则永远只有一份。 */
  var _rawLoading = false;

  var _rawTimer = null;

  /* 停在自动识别页时定期拉一次。采集端是"从后面推过来"的，
     页面不会自己重绘，不轮询的话用户会以为没采到。 */
  /* 决策广场也自动刷。

     原来广场只有"进入时拉一次"，别人新发的帖、新投的票，你不手动下拉就永远看不到。
     20 秒一次：隧道一次往返几百毫秒，这个频率成本可忽略，又不至于太吵。
     silent=true 时只有停在这一页才重绘，不会打断正在看详情的用户。 */
  var _dcTimer = null;
  var _dcVer = "";

  function startDecidePoll() {
    if (_dcTimer) return;
    /* 3 秒问一次"变了吗"。

       直接每 3 秒拉一遍列表（20 条帖子，几十 KB）太重；
       这个探测接口只回 {maxId, count}，几十字节。
       值没变就什么都不做，变了才去拉全量——
       用户的感觉是"别人一投票我这边就动了"，实际成本几乎为零。 */
    _dcTimer = setInterval(function () {
      var h = parseHash();
      if (h.view !== "decide") { stopDecidePoll(); return; }
      if (Number(h.params.id || 0)) return;   // 详情页自己有加载
      if (document.hidden) return;
      var sc = decideState().scope === "mine" ? "mine" : "all";
      apiFetch("/decisions/version?scope=" + sc, {}).then(function (r) {
        if (!r.ok || !r.body) return;
        var v = r.body.maxId + ":" + r.body.count;
        if (_dcVer === v) return;
        _dcVer = v;
        loadDecideFeed(false, true);
      }).catch(function () {});
    }, 3000);
  }

  function stopDecidePoll() {
    if (_dcTimer) { clearInterval(_dcTimer); _dcTimer = null; }
  }

  function startPendingPoll() {
    if (_rawTimer) return;
    /* 3 秒一次：付完钱点通知进来，最多等 3 秒就能看到那笔。
       这个接口本来就只有几十条文本，比列表轻得多。 */
    _rawTimer = setInterval(function () {
      if (parseHash().view !== "auto") { stopPendingPoll(); return; }
      if (document.hidden) return;
      loadPendingRaw();
    }, 3000);
  }

  function stopPendingPoll() {
    if (_rawTimer) { clearInterval(_rawTimer); _rawTimer = null; }
  }

  /* ---------- 商户规则 ----------
     老版本存的是「商户 → tagId」字符串；现在多存 flow / walletId。
     读的时候统一成对象，写的时候一律写对象，旧值不用迁移也能用。 */
  function ruleOf(merchant) {
    var key = String(merchant || "").trim();
    if (!key) return null;
    var r = (db.autoRules || {})[key];
    if (!r) return null;
    if (typeof r === "string") return { tagId: r, flow: "", walletId: "" };
    return r;
  }

  function saveRule(merchant, tagId, flow, walletId) {
    var key = String(merchant || "").trim();
    if (!key) return;
    db.autoRules = db.autoRules || {};
    db.autoRules[key] = {
      tagId: tagId || "",
      flow: flow || "",
      walletId: walletId || ""
    };
  }

  function ruleCount() {
    return Object.keys(db.autoRules || {}).length;
  }

  /* 把规则套到待确认条目上，并标记来源，界面要告诉用户"这是按规则来的" */
  function applyRules(list) {
    (list || []).forEach(function (it) {
      var r = ruleOf(it.merchant);
      if (!r) return;
      if (r.flow && r.flow !== it.flow) it.flow = r.flow;
      if (r.tagId && it.flow !== "move") it.tagId = r.tagId;
      if (r.walletId) it.walletId = r.walletId;
      it.byRule = true;
    });
    return list;
  }

  function loadPendingRaw() {
    if (!auth || !auth.token || _rawLoading) return;
    _rawLoading = true;
    apiFetch("/auto/pending?limit=50", {}).then(function (r) {
      _rawLoading = false;
      if (!r.ok || !r.body) return;
      var a = autoState();
      var list = r.body.items || [];
      var out = [];
      list.forEach(function (raw) {
        if (!window.SZAuto) return;
        if (_droppedRaw[raw.id]) return;   // 本机刚处理过，别让它回来
        /* 采集端上报的文本长这样：

             微信支付 · 截图识别
             付款金额 ¥0.01
             收款方 路明非
             支付时间 ...
             ---
             原始屏幕文本（可能是整页账本、聊天、随便什么）

           分隔线之后是给人看的原文，不能再进解析器——
           否则账本页那种满屏数字会被当成十几笔支出。
           实测：一条账本页截图解析出了 11 条假记录。 */
        var head = String(raw.text || "").split(/^---+$/m)[0];
        var parsed = window.SZAuto.parse(head, { learning: db.autoRules || {} });
        (parsed.items || []).forEach(function (it) {
          it.rawId = raw.id;
          it.source = raw.source;
          it.why = "自动采集 · " + (it.why || "");
          out.push(it);
        });
      });
      applyRules(out);   // 老商户按上次定的分类/账户自动填好
      // 内容没变就别重绘，免得用户正在输入时被打断
      var sig = out.map(function (x) { return x.rawId; }).join(",");
      if (sig === a._rawSig && a.remote && a.remote.length) return;
      a._rawSig = sig;
      a.remote = out;
      render();
    }).catch(function () {
      _rawLoading = false;
    });
  }

  /* 待确认数量。
     采集端识别完会发系统通知，但 MIUI 对「非应用商店安装」的 App 默认关闭通知
     （appops 里 Uid mode 是 ignore，adb 改不了），用户很可能一条都看不到。
     所以主要路径放在 App 里：一进账本就顶一条「有 N 笔没确认」，点一下直达。

     30 秒内不重复拉：账本页每次 render 都请求一次太浪费，隧道往返不便宜。 */
  var _pendingN = 0;
  var _pendingAt = 0;

  function refreshPendingCount(force) {
    if (!auth || !auth.token) { _pendingN = 0; return; }
    if (!force && Date.now() - _pendingAt < 30000) return;
    _pendingAt = Date.now();
    apiFetch("/auto/pending?limit=50", {}).then(function (r) {
      if (!r.ok || !r.body) return;
      var n = (r.body.items || []).length;
      if (n === _pendingN) return;
      _pendingN = n;
      var h = parseHash();
      if (h.view === "book" && !Number(h.params.id || 0)) render();
    }).catch(function () {});
  }

  /* 待确认被处理掉一条就减一，不用等下一次轮询 */
  function bumpPending(delta) {
    _pendingN = Math.max(0, _pendingN + delta);
  }

  /* 本机刚删掉/刚确认的 rawId。

     后端标记是异步的，而待确认页每 8 秒轮询一次——轮询常常先到，
     后端那条还是 pending，于是刚点掉的那笔又冒出来。
     用户看到的就是"点叉叉删不掉，再点一次才没了"。
     本地先记下来，轮询结果里过滤掉，等后端标记生效再说。 */
  var _droppedRaw = {};

  function rememberDropped(rawId) {
    if (!rawId) return;
    _droppedRaw[rawId] = Date.now();
    // 顺手清掉 5 分钟前的，别让这个表无限长
    var now = Date.now();
    Object.keys(_droppedRaw).forEach(function (k) {
      if (now - _droppedRaw[k] > 5 * 60 * 1000) delete _droppedRaw[k];
    });
  }

  function markRawDone(id, status) {
    if (!id || !auth) return;
    apiFetch("/auto/raw/" + id + "/done", {
      method: "POST",
      body: JSON.stringify({ status: status })
    }).catch(function () {});
  }

  function autoReadClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      toast("这个浏览器读不了剪贴板，手动粘贴吧");
      return;
    }
    navigator.clipboard.readText().then(function (t) {
      if (!t || !t.trim()) { toast("剪贴板是空的"); return; }
      runAutoParse(t);
      render();
      var a = autoState();
      toast(a.items.length ? "认出 " + a.items.length + " 笔" : "没认出金额");
    }).catch(function () {
      toast("没有剪贴板权限，手动粘贴吧");
    });
  }

  /* 图片压缩：手机原图动辄 4MB，直接传又慢又费钱。
     缩到长边 1200、JPEG 0.82，一般 100–250KB，识别精度足够。 */
  function shrinkImage(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          URL.revokeObjectURL(url);
        } catch (e) {}
        var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale));
        var h = Math.max(1, Math.round(img.height * scale));
        var cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        cv.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(cv.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = function () {
        try { URL.revokeObjectURL(url); } catch (e) {}
        reject(new Error("这张图打不开"));
      };
      img.src = url;
    });
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  /* 截图识别结果并进同一个确认列表——用户看到的界面和粘贴识别完全一样，
     认可就点「全部记下」，不认可可以先改分类或删掉。 */
  function autoApplyShot(result) {
    var a = autoState();
    a.loading = false;
    if (!result) { a.err = "识别失败，再试一次"; render(); return; }
    if (!result.ok) { a.err = result.error || "识别失败"; render(); return; }
    if (!result.items || !result.items.length) {
      a.err = "这张图里没找到付款信息。要是截的是订单页，请截「支付成功」那一屏。";
      render();
      return;
    }

    result.items.forEach(function (it) {
      // 模型给的分类是中文名，先按名字匹配；匹配不上就用商户名走本地词表
      var tag = it.category ? matchTag(it.category) : null;
      if (!tag && window.SZAuto && it.merchant) {
        var g = window.SZAuto.guessTag(it.merchant, it.flow, it.cents, 12, db.autoRules || {});
        tag = db.tags.filter(function (t) { return t.id === g.tagId; })[0] || null;
      }
      if (!tag) {
        var fallbackId = it.flow === "in" ? "t_side" : "t_misc";
        tag = db.tags.filter(function (t) { return t.id === fallbackId; })[0] || db.tags[0];
      }
      a.items.unshift({
        cents: it.cents,
        flow: it.flow,
        merchant: it.merchant || "",
        memo: it.merchant || "",
        day: it.day || todayStr(),
        tagId: tag ? tag.id : "t_misc",
        why: "截图识别" + (it.category ? " · " + it.category : ""),
        raw: ""
      });
    });

    a.parsed = true;
    a.err = "";
    render();
    toast("认出 " + result.items.length + " 笔，确认一下");
  }

  /* 选图入口：手机上会同时给「拍照」和「相册」两个选项。
     不写 capture 属性，强制拍照反而难用。 */
  function autoPickImage() {
    if (!auth || !auth.token) {
      autoState().err = "截图识别要联网调模型，先在设置里登录一下";
      render();
      return;
    }
    var input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (input.parentNode) input.parentNode.removeChild(input);
      if (!file) return;
      var a = autoState();
      a.loading = true;
      a.err = "";
      render();
      shrinkImage(file, 1200)
        .then(function (dataUrl) {
          return apiFetch("/auto/ocr", {
            method: "POST",
            body: JSON.stringify({ image: dataUrl })
          });
        })
        .then(function (r) {
          if (r.status === 401) { handleAuthExpired(); return; }
          if (!r.ok) {
            var msg = errText(r.body, "识别服务返回 " + r.status);
            if (r.status === 429) msg = "识别太频繁了，等一分钟再试（每分钟 6 次）";
            else if (r.status === 503 || r.status === 502) msg = "识别服务暂时不可用，可以手动记一笔";
            autoApplyShot({ ok: false, error: msg });
            return;
          }
          autoApplyShot(r.body);
        })
        .catch(function (e) {
          autoApplyShot({ ok: false, error: "网络不通，或者这张图太大" });
        });
    });
    input.click();
  }

  /* 采集端那批单独确认：入账 + 标记服务端已处理 */
  function autoRemoteCommit() {
    var a = autoState();
    var list = a.remote || [];
    if (!list.length) { toast("没有待确认的"); return; }
    var fallbackWallet = db.wallets[0] ? db.wallets[0].id : "w_cash";
    var n = 0;
    list.forEach(function (it) {
      var e = {
        id: uid("e"),
        day: it.day,
        flow: it.flow === "move" ? "move" : it.flow,
        cents: it.cents,
        tagId: it.flow === "move" ? "" : it.tagId,
        walletId: it.walletId || fallbackWallet,
        memo: (it.memo || it.merchant || "自动记账").trim(),
        origin: "auto",
        at: Date.now()
      };
      if (e.flow === "move") {
        // 转账必须有转入账户，且不能和转出同一个
        var toW = it.toWalletId || pickWallet(1);
        if (!toW || toW === e.walletId) toW = pickWallet(1) === e.walletId ? pickWallet(2) : pickWallet(1);
        e.toWalletId = toW || e.walletId;
      }
      db.entries.unshift(e);
      if (it.merchant && it.flow !== "move") {
        saveRule(it.merchant, it.tagId, it.flow, it.walletId);
      }
      if (it.rawId) {
        // 入账后同样要挡住轮询：后端标记是异步的，不挡就会又被拉回待确认
        rememberDropped(it.rawId);
        markRawDone(it.rawId, "confirmed");
      }
      n++;
    });
    save();
    a.remote = [];
    a._rawSig = "";
    render();
    toast("记下 " + n + " 笔");
    syncPush().catch(function () {});
  }

  /* 同一张图连点两次「全部记下」，或者识别完手滑再点一次，
     原来会老老实实记两遍 —— 记账 App 里重复流水比少记一笔更伤（对账永远差）。
     判据：同一天 + 同方向 + 同金额 + 同商户，且已存在的是自动/分红来的流水。 */
  /* 一键忽略：识别错了、或者根本不想记，整批丢掉，不用一条条点 ✕ */
  function autoRemoteIgnoreAll() {
    var a = autoState();
    var list = a.remote || [];
    if (!list.length) { toast("没有待确认的"); return; }
    askConfirm({
      title: "忽略这 " + list.length + " 笔？",
      body: "只是不进账本；以后再识别到同一笔还会出现。",
      ok: "全部忽略", danger: true,
      onOK: function () {
        list.forEach(function (it) {
          if (it.rawId) {
            rememberDropped(it.rawId);
            markRawDone(it.rawId, "ignored");
          }
        });
        var n = list.length;
        a.remote = [];
        a._rawSig = "";
        render();
        refreshPendingCount(true);
        toast("已忽略 " + n + " 笔");
      }
    });
  }

  function autoDupKey(it) {
    return [it.day, it.flow, it.cents, String(it.merchant || "").trim()].join("|");
  }

  function autoExistingKeys() {
    var keys = {};
    (db.entries || []).forEach(function (e) {
      if (e.origin !== "auto" && e.origin !== "dividend") return;
      var memo = String(e.memo || "");
      // 入账时 memo 写的是「商户 · 分类」这种形式，取商户那段做 key
      var merchant = memo.split(" · ")[0].trim();
      keys[[e.day, e.flow, e.cents, merchant].join("|")] = true;
    });
    return keys;
  }

  function autoCommit() {
    var a = autoState();
    if (!a.items.length) { toast("还没有可记的"); return; }
    var fallbackWallet = db.wallets[0] ? db.wallets[0].id : "w_cash";
    var seen = autoExistingKeys();
    var n = 0, dup = 0;
    a.items.forEach(function (it) {
      var k = autoDupKey(it);
      if (seen[k]) { dup++; return; }
      seen[k] = true;
      var e = {
        id: uid("e"),
        day: it.day,
        flow: it.flow === "move" ? "move" : it.flow,
        cents: it.cents,
        tagId: it.flow === "move" ? "" : it.tagId,
        walletId: it.walletId || fallbackWallet,
        memo: (it.memo || it.merchant || "自动记账").trim(),
        origin: "auto",
        at: Date.now()
      };
      if (e.flow === "move") {
        // 转账必须有转入账户，且不能和转出同一个
        var toW = it.toWalletId || pickWallet(1);
        if (!toW || toW === e.walletId) toW = pickWallet(1) === e.walletId ? pickWallet(2) : pickWallet(1);
        e.toWalletId = toW || e.walletId;
      }
      db.entries.unshift(e);
      // 学习：这个商户用了这个分类，下次直接照抄
      if (it.merchant && it.flow !== "move") {
        saveRule(it.merchant, it.tagId, it.flow, it.walletId);
      }
      n++;
    });
    save();
    a.items = [];
    a.parsed = false;
    a.text = "";
    render();
    toast(dup ? ("记下 " + n + " 笔，" + dup + " 笔重复已跳过") : ("记下 " + n + " 笔"),
      null, null, dup ? 2600 : undefined);
    /* 同步失败不该盖住「记完了」这个反馈：本机已经存好，
       下一笔记账或进设置页会再推一次。这里吞掉异常是有意的。 */
    syncPush().catch(function () {});
  }

  /* 分类/账户改用横向胶囊，替掉原生 <select>。

     原生 select 在手机上调起的是系统滚动选择器：字号、配色、圆角全是系统那套，
     和整页设计语言完全不是一回事，看着就像"界面没做过"。
     胶囊一屏能扫完，点一下直接切，还少一次确认。 */
  /* 流水类型。转账既不是支出也不是收入——它只是钱从自己一个口袋挪到另一个口袋，
     混进支出里会让当月支出虚高，混进收入里更离谱。 */
  var FLOW_CHIPS = [
    { id: "out", name: "支出" },
    { id: "in", name: "收入" },
    { id: "move", name: "转账" }
  ];

  function chipsHtml(items, current, act, idx) {
    if (!items || !items.length) return "";
    return '<div class="chips-scroll">' + items.map(function (t) {
      return '<span class="chip' + (t.id === current ? " on" : "") + '" data-act="' + act +
        '" data-id="' + idx + '" data-v="' + esc(t.id) + '">' + esc(t.name) + "</span>";
    }).join("") + "</div>";
  }

  function pickWallet(rank) {
    var list = db.wallets || [];
    if (!list.length) return "";
    return (list[rank] || list[0]).id;
  }

  function tagsOf(flow) {
    var list = (db.tags || []).filter(function (t) { return t.flow === flow; });
    return list.length ? list : (db.tags || []);
  }

  function viewAuto() {
    var a = autoState();
    var tagsOut = db.tags.filter(function (t) { return t.flow === "out"; });
    var tagsIn = db.tags.filter(function (t) { return t.flow === "in"; });

    function tagOptions(flow, cur) {
      var list = flow === "in" ? tagsIn : tagsOut;
      return list.map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (t.id === cur ? " selected" : "") + ">" +
          esc(t.name) + "</option>";
      }).join("");
    }

    // 采集端来的单独一块，和本地粘/截图的分开展示
    var remoteRows = (a.remote || []).map(function (it, i) {
      return '<div class="au-row remote">' +
        '<div class="au-main">' +
          '<input class="au-name au-edit" data-act="auNameRemote" data-id="' + i + '" value="' +
            esc(it.merchant || "") + '" placeholder="商户名可改" maxlength="30">' +
          '<div class="au-why">' + esc(it.day) + " · " + esc(it.why) +
            (it.byRule ? ' · <em class="au-rule">按规则</em>' : "") + "</div>" +
        "</div>" +
        '<div class="au-right">' +
          '<div class="au-amt' + (it.flow === "in" ? " in" : "") + '">' +
            (it.flow === "in" ? "+" : "−") + "¥" + money(it.cents) + "</div>" +
        "</div>" +
        '<span class="au-del" data-act="autoRemoteDrop" data-id="' + i + '">✕</span>' +
        '<div class="au-chips"><span class="chips-label">类型</span>' +
          chipsHtml(FLOW_CHIPS, it.flow, "autoFlow", i) + "</div>" +
        (it.flow === "move"
          ? '<div class="au-chips"><span class="chips-label">从</span>' +
              chipsHtml(db.wallets || [], it.walletId || pickWallet(0), "autoFrom", i) +
            "</div>" +
            '<div class="au-chips"><span class="chips-label">到</span>' +
              chipsHtml(db.wallets || [], it.toWalletId || pickWallet(1), "autoTo", i) +
            "</div>"
          : '<div class="au-chips"><span class="chips-label">分类</span>' +
              chipsHtml(tagsOf(it.flow), it.tagId, "autoRemoteTag", i) + "</div>") +
      "</div>";
    }).join("");

    var remoteLoading = (a.remote === null || a.remote === undefined);
    var remoteBlock = remoteLoading
      ? '<div class="au-sec-title">自动采集 · 正在拉取…</div>' +
        '<div class="au-loading"><i></i><i></i><i></i></div>'
      : remoteRows      ? '<div class="au-sec-title">自动采集 · ' + (a.remote || []).length + " 笔待确认</div>" +
        '<div class="au-list">' + remoteRows + "</div>" +
        '<button class="btn-primary" data-act="autoRemoteCommit">确认记下（' + (a.remote || []).length + " 笔）</button>" +
        '<button class="btn-ghost au-ignore-all" data-act="autoRemoteIgnoreAll">全部忽略（' +
          (a.remote || []).length + " 笔）</button>" +
        '<div class="au-skip">来自通知监听 / 悬浮球截图等采集端，确认后才入账</div>'
      : "";

    var rows = a.items.map(function (it, i) {
      return '<div class="au-row">' +
        '<div class="au-main">' +
          '<input class="au-name au-edit" data-act="auNameLocal" data-id="' + i + '" value="' +
            esc(it.merchant || "") + '" placeholder="商户名可改" maxlength="30">' +
          '<div class="au-why">' + esc(it.day) + " · " + esc(it.why) + "</div>" +
        "</div>" +
        '<div class="au-right">' +
          '<div class="au-amt' + (it.flow === "in" ? " in" : "") + '">' +
            (it.flow === "in" ? "+" : "−") + "¥" + money(it.cents) + "</div>" +
        "</div>" +
        '<span class="au-del" data-act="autoDrop" data-id="' + i + '">✕</span>' +
        '<div class="au-chips"><span class="chips-label">类型</span>' +
          chipsHtml(FLOW_CHIPS, it.flow, "autoFlowLocal", i) + "</div>" +
        (it.flow === "move"
          ? '<div class="au-chips"><span class="chips-label">从</span>' +
              chipsHtml(db.wallets || [], it.walletId || pickWallet(0), "autoFromLocal", i) +
            "</div>" +
            '<div class="au-chips"><span class="chips-label">到</span>' +
              chipsHtml(db.wallets || [], it.toWalletId || pickWallet(1), "autoToLocal", i) +
            "</div>"
          : '<div class="au-chips"><span class="chips-label">分类</span>' +
              chipsHtml(tagsOf(it.flow), it.tagId, "autoTag", i) + "</div>") +
      "</div>";
    }).join("");

    var result;
    if (a.err) {
      result = '<div class="au-hint">' + esc(a.err) + "</div>" +
        '<div class="au-btns au-btns-2">' +
          '<button class="au-btn" data-act="goEntryManual">手动记一笔</button>' +
        "</div>";
    } else if (a.items.length) {
      result = '<div class="au-list">' + rows + "</div>" +
        '<button class="btn-primary" data-act="autoCommit">全部记下（' + a.items.length + " 笔）</button>" +
        (a.skipped && a.skipped.length
          ? '<div class="au-skip">另外 ' + a.skipped.length + " 段没认出金额，已跳过</div>"
          : "");
    } else if (a.parsed) {
      result = '<div class="au-hint">没找到可记的记录</div>';
    } else {
      result = "";
    }

    /* 每次进页面都拉一次待确认（10 秒内不重复）。
       原来只拉一次（_rawFetched），结果采集端刚上报的那笔，用户切回来根本看不见。 */
    if (auth && auth.token) {
      var nowRaw = Date.now();
      var noList = !a.remote || !a.remote.length;
      if (noList || !a._rawAt || nowRaw - a._rawAt > 10000) {
        a._rawAt = nowRaw;
        setTimeout(function () { loadPendingRaw(); }, 0);
      }
    }

    return '<div class="topbar"><div class="icon-btn" data-act="autoBack">‹</div>' +
        '<h1>自动识别</h1><div class="icon-btn"></div></div>' +
      '<div class="au-lead">把微信/支付宝的支付通知、银行短信，或者导出的账单明细粘进来，' +
        "会自动认出金额、商户和分类。</div>" +
      '<textarea class="au-input" data-act="autoText" placeholder="例：&#10;微信支付&#10;付款金额 ¥38.50&#10;收款方 美团外卖">' +
        esc(a.text) + "</textarea>" +
      '<div class="au-btns">' +
        '<button class="au-btn primary" data-act="autoShot">截图识别</button>' +
        '<button class="au-btn" data-act="autoRead">读剪贴板</button>' +
      "</div>" +
      '<div class="au-btns au-btns-2">' +
        '<button class="au-btn" data-act="autoRun">识别上面的文字</button>' +
      "</div>" +
      /* 截图这条路和"账本加密后才上传"是两件不同的事：
         图片要发给第三方模型才认得出字，所以必须当面说清，不能藏在协议里。 */
      '<div class="au-privacy">截图会发给第三方识别模型（只用于认出这一笔），原图不在本机留、也不存服务端；' +
        "嫌麻烦可以直接手动记一笔。</div>" +
      remoteBlock +
      (a.loading ? '<div class="au-loading"><i></i>正在看这张图…</div>' : "") +
      result;
  }

  /* ================= 视图：决策广场（社交投票） ================= */

  /* 想买又拿不准的时候，把决定权交给别人：
     广场上的人投「花 / 忍 / 再看看」，票数实时更新，最后自己拍板。
     听劝省下的钱会累计，帮别人劝退也有记录——这两根指标是整个功能的情绪出口。 */
  function decideState() {
    if (!ui.decide) {
      ui.decide = {
        scope: "all", sort: "hot", items: [], stats: null,
        loading: false, loaded: false, hasMore: false,
        error: "", panel: null,
        // 详情页单独拉一次完整数据（带评论区），列表缓存里没有这些
        detail: null, detailId: 0, detailLoading: false, detailError: "",
        commentDraft: "", commentBusy: false, replyTo: null,
        postBusy: false,
        form: { title: "", amount: "", reason: "", category: "", anonymous: false }
      };
    }
    return ui.decide;
  }

  var DC_SCOPE = [["all", "广场"], ["mine", "我发的"], ["voted", "我投过的"]];
  var DC_SORT = [["hot", "最热"], ["new", "最新"]];
  var DC_CATS = ["数码", "吃饭", "购物", "玩", "其他"];

  function agoText(iso) {
    if (!iso) return "";
    var t = Date.parse(iso);
    if (!t) return "";
    var diff = Date.now() - t;
    if (diff < 60000) return "刚刚";
    if (diff < 3600000) return Math.floor(diff / 60000) + " 分钟前";
    if (diff < 86400000) return Math.floor(diff / 3600000) + " 小时前";
    if (diff < 2592000000) return Math.floor(diff / 86400000) + " 天前";
    return Math.floor(diff / 2592000000) + " 个月前";
  }

  /* 决策广场的打开速度全靠这一步：
     上次的结果存在本地，进页面先铺上去（0ms 出内容），
     再在后台拉新的替换。用户看到的是「立刻有内容 + 悄悄更新」，
     而不是「白屏转圈 600ms」。 */
  var DC_CACHE_KEY = "sz.decide.cache.v2";   // v2：列表开始带 isMine，旧缓存要作废

  function dcCacheKey() {
    // 换账号就不能复用别人的缓存
    var who = (auth && auth.userId) || 0;
    return DC_CACHE_KEY + "." + who + "." + decideState().scope + "." + decideState().sort;
  }

  function readDecideCache() {
    try {
      var o = JSON.parse(localStorage.getItem(dcCacheKey()) || "null");
      if (o && Array.isArray(o.items) && o.items.length) return o;
    } catch (e) {}
    return null;
  }

  function writeDecideCache(items, hasMore, stats) {
    try {
      localStorage.setItem(dcCacheKey(), JSON.stringify({
        at: Date.now(), items: items.slice(0, 20), hasMore: !!hasMore, stats: stats || null
      }));
    } catch (e) { /* 存不下不影响使用，下次再写 */ }
  }

  /* force=true 时忽略 d.loading 这把锁。
     踩过的坑：发布成功后调用这里，如果正好有个轮询请求还在飞，
     就被锁直接 return 了——用户关掉了发布面板、列表却还是旧的，
     以为没发出去，于是再点一次，广场上出现两条一模一样的。 */
  function loadDecideFeed(append, silent, force) {
    var d = decideState();
    if (!auth) return;
    if (d.loading && !force) return;

    /* 静默只对「不在决策页」成立：如果预取还在飞的时候用户已经进了决策页，
       数据回来必须重绘，否则页面停在骨架屏上再也出不来。 */
    function paint() {
      var h = parseHash();
      var onPage = h.view === "decide" && !Number(h.params.id || 0);
      if (!silent || onPage) render();
    }

    // 先把上次缓存的铺上，用户立刻有东西看
    if (!append && !d.items.length) {
      var cached = readDecideCache();
      if (cached) {
        d.items = cached.items;
        d.hasMore = cached.hasMore;
        if (cached.stats) d.stats = cached.stats;
        d.loaded = true;
        if (!silent) render();
      }
    }

    d.loading = true;
    d.error = "";
    d.reqAt = Date.now();
    if (!silent) render();
    var off = append ? d.items.length : 0;

    /* 一次请求同时拿列表和战绩。
       隧道往返本身 500ms 以上且抖动大，两个请求并行等于等最慢的那个，
       合并之后首屏稳定快一半。翻页时不带战绩（用不着）。 */
    /* 每次请求记一个序号。
       切 tab（广场 / 我发的 / 我投过的）时，上一个列表的请求可能还在飞——
       隧道一次往返一两秒，它晚回来就会把"广场"的帖子灌进"我发的"下面，
       这就是那个"偶现广场帖子混进来"的来源。序号对不上就整包丢弃。 */
    var mySeq = (d.seq = (d.seq || 0) + 1);

    var dcQuery = "/decisions?sort=" + d.sort + "&scope=" + d.scope + "&offset=" + off + "&limit=20";
    if (!append) dcQuery += "&withStats=1";

    apiFetch(dcQuery, {})
      .then(function (r) {
        if (d.seq !== mySeq) return;   // 期间用户切了 tab，这次结果作废
        d.loading = false;
        if (r.status === 401) { handleAuthExpired(); return; }
        if (!r.ok) {
          // 有缓存就别用错误盖掉已有内容
          if (!d.items.length) d.error = errText(r.body, "加载失败");
          paint();
          return;
        }
        var items = (r.body && r.body.items) || [];
        d.items = append ? d.items.concat(items) : items;
        d.hasMore = !!(r.body && r.body.hasMore);
        if (!append && r.body && r.body.stats) d.stats = r.body.stats;
        d.loaded = true;
        if (!append) writeDecideCache(d.items, d.hasMore, d.stats);
        paint();
      })
      .catch(function () {
        if (d.seq !== mySeq) return;
        d.loading = false;
        if (!d.items.length) d.error = "网络不通，检查一下连接";
        paint();
      });
  }

  var DC_VOTE_TEXT = { spend: "已投「花」", skip: "已投「忍住」", think: "已投「再看看」" };

  function decideVote(id, choice) {
    var d = decideState();
    var target = null;
    for (var i = 0; i < d.items.length; i++) if (d.items[i].id === id) target = d.items[i];
    apiFetch("/decisions/" + id + "/vote", {
      method: "POST",
      body: JSON.stringify({ choice: choice })
    }).then(function (r) {
      if (r.status === 401) { handleAuthExpired(); return; }
      if (!r.ok) { toast(errText(r.body, "投票失败")); return; }
      if (target) { target.votes = r.body.votes; target.myVote = choice; }
      if (d.detail && d.detail.id === id) { d.detail.votes = r.body.votes; d.detail.myVote = choice; }
      render();
      toast(DC_VOTE_TEXT[choice] || "已投票");
    }).catch(function () { toast("网络不通"); });
  }

  function decideMine(id, choice) {
    var d = decideState();
    apiFetch("/decisions/" + id + "/decide", {
      method: "POST",
      body: JSON.stringify({ choice: choice })
    }).then(function (r) {
      if (r.status === 401) { handleAuthExpired(); return; }
      if (!r.ok) { toast(errText(r.body, "操作失败")); return; }
      for (var i = 0; i < d.items.length; i++) {
        if (d.items[i].id === id) {
          d.items[i].status = "closed";
          d.items[i].finalChoice = choice;
        }
      }
      if (d.detail && d.detail.id === id) {
        d.detail.status = "closed";
        d.detail.finalChoice = choice;
      }
      render();
      if (choice === "skip") toast("省下 ¥" + money(r.body.savedCents) + "，记在账上了", null, null, 2600);
      else toast("买了就买了，下次再省");
      loadDecideFeed(false);
    }).catch(function () { toast("网络不通"); });
  }

  /* 删自己发的帖子。
     删掉会连带票和评论一起没，所以要走一次确认——
     用 toast 上的「确认删除」，而不是一按就没了。
     后端是 DELETE /decisions/{id}，会连票和评论一起清。 */
  function decideDelete(id) {
    if (!auth || !id) return;
    var d = decideState();
    var target = null;
    for (var i = 0; i < d.items.length; i++) if (d.items[i].id === id) target = d.items[i];
    if (!target && d.detail && d.detail.id === id) target = d.detail;
    var title = (target && target.title) || "这条";
    var votes = target && target.votes ? (target.votes.total || 0) : 0;

    toast('删掉「' + title.slice(0, 12) + (title.length > 12 ? "…" : "") + "」？" +
      (votes ? votes + " 张票和评论会一起没" : "评论会一起没"),
      "确认删除", function () {
        apiFetch("/decisions/" + id, { method: "DELETE" }).then(function (r) {
          if (r.status === 401) { handleAuthExpired(); return; }
          if (!r.ok) { toast(errText(r.body, "删不掉")); return; }
          var dd = decideState();
          dd.items = (dd.items || []).filter(function (x) { return x.id !== id; });
          dd.hasMore = false;
          if (dd.detail && dd.detail.id === id) {
            dd.detail = null;
            dd.detailId = 0;
            location.hash = "#/decide";
            render();
          } else {
            render();
          }
          toast("删掉了");
        }).catch(function () { toast("网络不通"); });
      }, 4200);
  }

  function submitDecision() {
    var d = decideState();
    var f = d.form;
    var raw = String(f.amount).replace(/[,\s]/g, "");
    var cents = Math.round(parseFloat(raw) * 100);
    if (!f.title.trim()) { toast("先写想买什么"); return; }
    if (f.title.trim().length > 60) {
      toast("标题最多 60 字，现在 " + f.title.trim().length + " 字，删短一点");
      return;
    }
    if (f.reason.trim().length > 240) {
      toast("理由最多 240 字，现在 " + f.reason.trim().length + " 字");
      return;
    }
    if (!isFinite(cents) || cents <= 0) { toast("金额不对"); return; }
    if (cents > 100000000) { toast("单笔最多 100 万，别把这里当银行"); return; }
    if (d.postBusy) return;
    d.postBusy = true;
    apiFetch("/decisions", {
      method: "POST",
      body: JSON.stringify({
        title: f.title.trim(),
        amountCents: cents,
        reason: f.reason.trim() || null,
        category: f.category || null,
        anonymous: !!f.anonymous
      })
    }).then(function (r) {
      d.postBusy = false;
      if (r.status === 401) { handleAuthExpired(); return; }
      if (!r.ok) { toast(errText(r.body, "发布失败")); return; }
      d.panel = null;
      d.form = { title: "", amount: "", reason: "", category: "", anonymous: false };
      d.scope = "mine";
      d.sort = "new";
      /* 先把刚发的这条直接放到列表最前面：不等网络、不等锁，
         用户点完立刻能看见自己发的帖子，就不会怀疑没发出去。 */
      if (r.body && r.body.id) {
        d.items = [r.body].concat(d.items || []);
        d.loaded = true;
        d.hasMore = false;
      }
      render();
      loadDecideFeed(false, false, true);
      toast("发出去了，等大家投票");
    }).catch(function () {
      d.postBusy = false;
      toast("网络不通");
    });
  }

  function decideCard(p) {
    var v = p.votes || { spend: 0, skip: 0, think: 0, total: 0 };
    var tot = v.total || 0;
    function pct(n) { return tot > 0 ? Math.round((n / tot) * 100) : 0; }
    var wSkip = tot ? (v.skip / tot) * 100 : 0;
    var wSpend = tot ? (v.spend / tot) * 100 : 0;
    var wThink = tot ? (v.think / tot) * 100 : 0;

    var closed = p.status === "closed";
    var verdict = "";
    if (closed) {
      verdict = p.finalChoice === "skip"
        ? '<div class="dc-verdict skip">已听劝 · 省下 ¥' + money(p.amountCents) + " 🎉</div>"
        : '<div class="dc-verdict buy">还是买了 · ¥' + money(p.amountCents) + "</div>";
    }

    var bar = tot > 0
      ? '<div class="dc-bar">' +
          (wSkip ? '<i class="b-skip" style="width:' + wSkip.toFixed(2) + '%"></i>' : "") +
          (wSpend ? '<i class="b-spend" style="width:' + wSpend.toFixed(2) + '%"></i>' : "") +
          (wThink ? '<i class="b-think" style="width:' + wThink.toFixed(2) + '%"></i>' : "") +
        "</div>" +
        '<div class="dc-legend">' +
          '<span class="b-skip">忍 ' + pct(v.skip) + "%</span>" +
          '<span class="b-spend">花 ' + pct(v.spend) + "%</span>" +
          '<span class="b-think">再看看 ' + pct(v.think) + "%</span>" +
          "<em>" + tot + " 人投过</em>" +
        "</div>"
      : '<div class="dc-legend empty">还没有人投票</div>';

    var actions = "";
    if (!closed) {
      if (p.isMine) {
        actions = '<div class="dc-actions">' +
          '<button class="dc-btn skip" data-act="dcDecide" data-v="skip" data-id="' + p.id + '">我听劝，不买了</button>' +
          '<button class="dc-btn spend" data-act="dcDecide" data-v="spend" data-id="' + p.id + '">还是买了</button>' +
        "</div>";
      } else {
        function on(c) { return p.myVote === c ? " on" : ""; }
        actions = '<div class="dc-actions">' +
          '<button class="dc-btn skip' + on("skip") + '" data-act="dcVote" data-v="skip" data-id="' + p.id + '">忍住</button>' +
          '<button class="dc-btn spend' + on("spend") + '" data-act="dcVote" data-v="spend" data-id="' + p.id + '">花</button>' +
          '<button class="dc-btn think' + on("think") + '" data-act="dcVote" data-v="think" data-id="' + p.id + '">再看看</button>' +
        "</div>";
      }
    }

    return '<div class="dc-card dc-open' + (closed ? " closed" : "") + '" data-act="dcOpenDetail" data-id="' + p.id + '">' +
      '<div class="dc-top">' +
        '<div class="dc-title">' + esc(p.title) + "</div>" +
        '<div class="dc-amount">¥' + money(p.amountCents) + "</div>" +
      "</div>" +
      (p.reason ? '<div class="dc-reason">' + esc(p.reason) + "</div>" : "") +
      verdict + bar + actions +
      '<div class="dc-meta">' + avatarHTML(p.author, toneOf(p.author), "sm") +
        "<span>" + esc(p.author) + " · " + agoText(p.createdAt) + "</span>" +
        (p.isMine
          ? '<span class="dc-del" data-act="dcDelete" data-id="' + p.id + '">删除</span>'
          : "") +
      "</div>" +
    "</div>";
  }

  function decideFormPanel() {
    var f = decideState().form;
    return '<div class="dc-mask" data-act="dcCloseForm"></div>' +
      '<div class="dc-sheet">' +
        '<div class="dc-sheet-h"><b>这笔钱该花吗</b>' +
          '<span class="x" data-act="dcCloseForm">✕</span></div>' +
        '<div class="dc-field"><label>想买什么</label>' +
          '<input data-act="dcFormTitle" maxlength="60" placeholder="机械键盘 1200 那把" value="' + esc(f.title) + '"></div>' +
        '<div class="dc-field"><label>多少钱</label>' +
          '<input data-act="dcFormAmount" type="number" inputmode="decimal" placeholder="1200" value="' + esc(f.amount) + '"></div>' +
        '<div class="dc-field"><label>为什么想买</label>' +
          '<input data-act="dcFormReason" maxlength="120" placeholder="现在的还能用，就是键帽油了" value="' + esc(f.reason) + '"></div>' +
        '<div class="dc-cats">' + DC_CATS.map(function (c) {
          return '<span class="' + (f.category === c ? "on" : "") + '" data-act="dcFormCat" data-v="' + c + '">' + c + "</span>";
        }).join("") + "</div>" +
        '<div class="dc-anon" data-act="dcFormAnon"><span>匿名发布</span>' +
          '<i class="' + (f.anonymous ? "on" : "") + '"></i></div>' +
        '<button class="btn-primary" data-act="dcSubmit"' + (decideState().postBusy ? " disabled" : "") + '>发出去，让大家投票</button>' +
      "</div>";
  }

  function viewDecide() {
    var d = decideState();
    var pid = Number(parseHash().params.id || 0);
    if (pid) return viewDecisionDetail(pid);
    d.detailId = 0;

    var head = '<div class="topbar"><div><h1>决策广场</h1>' +
      '<div class="sub">拿不准的消费，让别人替你决定</div></div>' +
      '<div class="icon-btn" data-act="dcOpenForm">＋</div></div>';

    if (!auth) {
      return head +
        '<div class="empty"><span class="big-emoji">🗳️</span>' +
        "决策广场要先登录，投票才认人<br>" +
        '<div class="empty-act" data-act="dcGoLogin">去登录 ›</div></div>';
    }

    /* 兜底：隧道抖动时请求可能一直挂着，页面就永远停在骨架屏。
       超过 12 秒还没回来就当它失败，放掉 loading，下面的逻辑会自己重拉一次。 */
    if (d.loading && d.reqAt && Date.now() - d.reqAt > 12000) {
      d.loading = false;
      d.reqAt = 0;
      d.error = "";
    }

    // 首次进入先拉一次（放到下一轮事件循环，避免在 render 里再触发 render）
    if (!d.loaded && !d.loading && !d.error) {
      setTimeout(function () { loadDecideFeed(false); }, 0);
    }

    var st = d.stats;
    var stats = st
      ? '<div class="dc-stats">' +
          '<div class="dc-stat"><b>¥' + money(st.savedCents) + "</b><i>已省下</i></div>" +
          '<div class="dc-stat"><b>' + st.helpedSkipCount + "</b><i>帮人劝退</i></div>" +
          '<div class="dc-stat"><b>' + st.votedCount + "</b><i>投过的票</i></div>" +
        "</div>"
      : "";

    var seg = '<div class="dc-seg">' + DC_SCOPE.map(function (x) {
      return '<span class="' + (d.scope === x[0] ? "on" : "") +
        '" data-act="dcScope" data-v="' + x[0] + '">' + x[1] + "</span>";
    }).join("") + "</div>";

    var sortRow = '<div class="dc-sort">' + DC_SORT.map(function (x) {
      return '<span class="' + (d.sort === x[0] ? "on" : "") +
        '" data-act="dcSort" data-v="' + x[0] + '">' + x[1] + "</span>";
    }).join("") + "</div>";

    var body;
    if (d.error) {
      body = '<div class="empty">' + esc(d.error) +
        '<div class="empty-act" data-act="dcReload">重试</div></div>';
    } else if (d.loading && !d.items.length) {
      body = '<div class="dc-skel"><i></i><i></i><i></i></div>';
    } else if (!d.items.length) {
      // 2026-12-18：把「广场还空着」这种干瘪文案换成正经引导，告诉新用户这里该干嘛
      var words;
      var act = '<div class="empty-act" data-act="dcOpenForm">发第一条 ›</div>';
      if (d.scope === "mine") {
        words = "还没发过决策。买不拿不准的东西，把金额和理由贴上来，让大家帮你拍板。";
      } else if (d.scope === "voted") {
        words = "还没投过票。挑一条别人发的，投下「花 / 忍 / 再看看」，帮人做个决定。";
      } else {
        words = "广场刚清干净。下一次拿不准「这笔钱要不要花」，就发上来让大家投个票；听劝省下的都会记进战绩。";
      }
      body = '<div class="empty"><span class="big-emoji">🗳️</span>' + words + act + "</div>";
    } else {
      body = d.items.map(decideCard).join("") +
        (d.hasMore ? '<div class="dc-more" data-act="dcMore">加载更多</div>' : "") +
        (d.loading ? '<div class="dc-more">加载中…</div>' : "");
    }

    return head + stats + seg + sortRow + body + (d.panel ? decideFormPanel() : "");
  }


  /* ---------- 决策详情页 ---------- */

  /* 详情页要单独拉一次：列表接口不带评论区，也不带完整的投票理由时间线。
     打开速度快慢全看这一个请求，所以骨架屏先铺、数据到了再替换。 */
  var DC_CHOICE_TEXT = { spend: "花", skip: "忍住", think: "再看看" };

  function dcVoteBar(p) {
    var v = p.votes || { spend: 0, skip: 0, think: 0, total: 0 };
    var tot = v.total || ((v.spend || 0) + (v.skip || 0) + (v.think || 0));
    if (!tot) return '<div class="dc-legend empty">还没有人投票</div>';
    function pct(n) { return Math.round(((n || 0) / tot) * 100); }
    function w(n) { return (((n || 0) / tot) * 100).toFixed(2); }
    return '<div class="dc-bar">' +
        (v.skip ? '<i class="b-skip" style="width:' + w(v.skip) + '%"></i>' : "") +
        (v.spend ? '<i class="b-spend" style="width:' + w(v.spend) + '%"></i>' : "") +
        (v.think ? '<i class="b-think" style="width:' + w(v.think) + '%"></i>' : "") +
      "</div>" +
      '<div class="dc-legend">' +
        '<span class="b-skip">忍 ' + pct(v.skip) + "%</span>" +
        '<span class="b-spend">花 ' + pct(v.spend) + "%</span>" +
        '<span class="b-think">再看看 ' + pct(v.think) + "%</span>" +
        "<em>" + tot + " 人投过</em>" +
      "</div>";
  }

  function dcActionsFor(p) {
    if (p.status === "closed") return "";
    if (p.isMine) {
      return '<div class="dc-actions">' +
        '<button class="dc-btn skip" data-act="dcDecide" data-v="skip" data-id="' + p.id + '">我听劝，不买了</button>' +
        '<button class="dc-btn spend" data-act="dcDecide" data-v="spend" data-id="' + p.id + '">还是买了</button>' +
      "</div>";
    }
    function on(c) { return p.myVote === c ? " on" : ""; }
    return '<div class="dc-actions">' +
      '<button class="dc-btn skip' + on("skip") + '" data-act="dcVote" data-v="skip" data-id="' + p.id + '">忍住</button>' +
      '<button class="dc-btn spend' + on("spend") + '" data-act="dcVote" data-v="spend" data-id="' + p.id + '">花</button>' +
      '<button class="dc-btn think' + on("think") + '" data-act="dcVote" data-v="think" data-id="' + p.id + '">再看看</button>' +
    "</div>";
  }

  /* 停在详情页时，评论也要自己长出来——别人刚回的帖子，
     不刷新就看不到，用户会以为没人理他。5 秒一次，只拉这一条。 */
  var _cmtTimer = null;

  function startCommentPoll(id) {
    stopCommentPoll();
    _cmtTimer = setInterval(function () {
      var h = parseHash();
      var curId = Number(h.params.id || 0);
      if (h.view !== "decide" || curId !== id) { stopCommentPoll(); return; }
      if (document.hidden) return;
      apiFetch("/decisions/" + id, {}).then(function (r) {
        if (!r.ok || !r.body) return;
        var dd = decideState();
        if (dd.detailId !== id) return;
        var before = ((dd.detail && dd.detail.comments) || []).length;
        var after = ((r.body.comments) || []).length;
        if (after === before) return;      // 没新增就别重绘，免得输入时被打断
        dd.detail = r.body;
        render();
      }).catch(function () {});
    }, 5000);
  }

  function stopCommentPoll() {
    if (_cmtTimer) { clearInterval(_cmtTimer); _cmtTimer = null; }
  }

  function loadDecisionDetail(id) {
    var d = decideState();
    d.detailId = id;
    d.detailLoading = true;
    d.detailError = "";
    render();
    apiFetch("/decisions/" + id, {}).then(function (r) {
      // 用户已经退出去或换了一条，这次结果直接丢弃
      if (decideState().detailId !== id) return;
      d.detailLoading = false;
      if (r.status === 401) { handleAuthExpired(); return; }
      if (!r.ok) {
        d.detailError = errText(r.body, "打不开这条");
        render();
        return;
      }
      d.detail = r.body;
      render();
      startCommentPoll(id);
    }).catch(function () {
      if (decideState().detailId !== id) return;
      d.detailLoading = false;
      d.detailError = "网络不通，检查一下连接";
      render();
    });
  }

  /* 点赞：先本地翻状态再发请求，点完立刻有反馈；
     失败了再翻回来并提示，别让界面和服务器长期不一致。 */
  function decideLike(commentId) {
    var d = decideState();
    if (!auth || !commentId || !d.detail) return;
    var list = d.detail.comments || [];
    var target = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind === "comment" && list[i].id === "c" + commentId) { target = list[i]; break; }
    }
    if (!target) return;
    var before = { liked: !!target.liked, likes: target.likes || 0 };
    target.liked = !before.liked;
    target.likes = Math.max(0, before.likes + (target.liked ? 1 : -1));
    render();
    apiFetch("/decisions/comments/" + commentId + "/like", { method: "POST" }).then(function (r) {
      if (r.status === 401) { handleAuthExpired(); return; }
      if (!r.ok) {
        target.liked = before.liked;
        target.likes = before.likes;
        render();
        toast(errText(r.body, "点不了赞"));
        return;
      }
      target.liked = !!r.body.liked;
      target.likes = Number(r.body.likes) || 0;
      render();
    }).catch(function () {
      target.liked = before.liked;
      target.likes = before.likes;
      render();
    });
  }

  /* 点「回复」：把目标记下来，输入框聚焦。
     只做一层回复，回复的回复也挂在同一条下面——手机上多层缩进没法看。 */
  function startReply(commentId, who) {
    var d = decideState();
    if (!commentId) return;
    d.replyTo = { parentId: Number(commentId), author: who || "匿名" };
    render();
    setTimeout(function () {
      var el = document.querySelector('[data-act="dcComment"]');
      if (el) el.focus();
    }, 30);
  }

  function cancelReply() {
    decideState().replyTo = null;
    render();
  }

  function submitDecisionComment() {
    var d = decideState();
    var id = Number(d.detailId || 0);
    if (!id || d.commentBusy) return;
    var text = String(d.commentDraft || "").trim();
    if (!text) { toast("写点什么再发"); return; }
    if (text.length > 300) {
      toast("评论最多 300 字，现在 " + text.length + " 字");
      return;
    }
    d.commentBusy = true;
    render();
    var parent = d.replyTo && d.replyTo.parentId ? { parentId: d.replyTo.parentId } : {};
    apiFetch("/decisions/" + id + "/comments", {
      method: "POST",
      body: JSON.stringify(Object.assign({ content: text }, parent))
    }).then(function (r) {
      d.commentBusy = false;
      if (r.status === 401) { handleAuthExpired(); return; }
      if (!r.ok) {
        toast(errText(r.body, "发送失败"));
        render();
        return;
      }
      d.commentDraft = "";
      d.replyTo = null;
      if (d.detail && d.detail.id === id) {
        d.detail.comments = [r.body].concat(d.detail.comments || []);
      }
      render();
      toast("发出去了");

      /* 兜底：之前出现过"评论写进库了、界面却一直停在发送中"——
         本地拼接在某些时序下没生效（比如 detail 还停在列表缓存那条上，
         它没有 comments 字段，拼进去也画不出来）。
         这里 600ms 后核对一次，没看到这条就整页重拉。 */
      setTimeout(function () {
        var dd = decideState();
        if (dd.detailId !== id) return;
        var got = (dd.detail && dd.detail.comments) || [];
        var found = false;
        for (var i = 0; i < got.length; i++) {
          if (got[i] && got[i].id === r.body.id) { found = true; break; }
        }
        if (!found) loadDecisionDetail(id);
      }, 600);
    }).catch(function () {
      d.commentBusy = false;
      toast("网络不通");
      render();
    });
  }

  function viewDecisionDetail(id) {
    var d = decideState();
    var head = '<div class="topbar"><div class="icon-btn" data-act="dcBackList">‹</div>' +
      '<div><h1>决策详情</h1><div class="sub">这笔钱该不该花，大家怎么说</div></div>' +
      '<div class="icon-btn"></div></div>';

    if (!auth) {
      return head + '<div class="empty">决策详情要先登录<div class="empty-act" data-act="dcGoLogin">去登录 ›</div></div>';
    }

    var p = d.detail && d.detail.id === id ? d.detail : null;
    /* 完整详情（含评论）要一次隧道往返，慢的时候要好几秒。
       列表里其实已经有这条帖子的全部展示字段（标题/金额/票数/作者），
       所以先用它顶上——点进去立刻有内容，评论区分开慢慢加载。
       以前是干等骨架屏，用户会以为卡死了。 */
    var fromList = false;
    if (!p) {
      for (var li = 0; li < (d.items || []).length; li++) {
        if (d.items[li].id === id) { p = d.items[li]; fromList = true; break; }
      }
    }
    if (!p && !d.detailLoading && !d.detailError) {
      setTimeout(function () { loadDecisionDetail(id); }, 0);
    }
    if (p && !d.detail && !d.detailLoading && !d.detailError) {
      setTimeout(function () { loadDecisionDetail(id); }, 0);
    }

    if (d.detailError && !p) {
      return head + '<div class="empty">' + esc(d.detailError) +
        '<div class="empty-act" data-act="dcDetailReload">重试</div></div>';
    }
    if (!p) return head + '<div class="dc-skel"><i></i><i></i><i></i></div>';

    var closed = p.status === "closed";
    var verdict = "";
    if (closed) {
      verdict = p.finalChoice === "skip"
        ? '<div class="dc-verdict skip">已听劝 · 省下 ¥' + money(p.amountCents) + " 🎉</div>"
        : '<div class="dc-verdict buy">还是买了 · ¥' + money(p.amountCents) + "</div>";
    }

    var post = '<div class="dc-card dc-detail' + (closed ? " closed" : "") + '">' +
      '<div class="dc-top">' +
        '<div class="dc-title">' + esc(p.title) + "</div>" +
        '<div class="dc-amount">¥' + money(p.amountCents) + "</div>" +
      "</div>" +
      (p.reason ? '<div class="dc-reason">' + esc(p.reason) + "</div>" : "") +
      verdict + dcVoteBar(p) + dcActionsFor(p) +
      '<div class="dc-meta">' + avatarHTML(p.author, toneOf(p.author), "sm") +
        "<span>" + esc(p.author) + " · " + agoText(p.createdAt) +
        (p.category ? " · " + esc(p.category) : "") + "</span>" +
        (p.isMine
          ? '<span class="dc-del" data-act="dcDelete" data-id="' + p.id + '">删除这条</span>'
          : "") +
      "</div>" +
    "</div>";

    var cms = p.comments || [];
    var commentsPending = !cms.length && (fromList || d.detailLoading || !d.detail);
    var list = cms.length
      ? cms.map(function (c) {
          var tag = c.kind === "vote"
            ? '<span class="dc-cmt-tag ' + esc(c.choice || "") + '">' + (DC_CHOICE_TEXT[c.choice] || "投票") + "</span>"
            : '<span class="dc-cmt-tag talk">点评</span>';
          var isReply = !!c.parentId;
          /* 只有「点评」能点赞——投票理由那条的 id 是 v<N>，不是真评论，
             给它点个赞没地方存，干脆不显示，别做假的按钮。 */
          var canLike = c.kind === "comment" && c.id && c.id.charAt(0) === "c";
          var cid = canLike ? c.id.slice(1) : "";
          var likeBtn = canLike
            ? '<button class="dc-like' + (c.liked ? " on" : "") + '" data-act="dcLike" data-id="' + cid + '">' +
                '<span class="thumb">' + (c.liked ? "👍" : "👍") + "</span>" +
                '<span class="n">' + (c.likes || "") + "</span></button>"
            : "";
          var replyBtn = c.kind === "comment"
            ? '<button class="dc-reply" data-act="dcReply" data-id="' + cid + '" data-who="' +
                esc(c.author || "匿名") + '">回复</button>'
            : "";
          return '<div class="dc-cmt' + (c.mine ? " mine" : "") + (isReply ? " is-reply" : "") + '">' +
            '<div class="dc-cmt-h">' + esc(c.author || "匿名") + tag +
              (isReply && c.replyTo ? '<span class="dc-cmt-to">回复 ' + esc(c.replyTo) + "</span>" : "") +
              "<em>" + agoText(c.createdAt) + "</em></div>" +
            '<div class="dc-cmt-b">' + esc(c.content) + "</div>" +
            '<div class="dc-cmt-f">' + likeBtn + replyBtn + "</div>" +
          "</div>";
        }).join("")
      : (commentsPending
          ? '<div class="dc-cmt-empty">正在加载评论…</div>'
          : '<div class="dc-cmt-empty">还没有人留话</div>');

    var replyHint = d.replyTo
      ? '<div class="dc-reply-hint">回复 <b>' + esc(d.replyTo.author) + "</b>" +
        '<span data-act="dcReplyCancel">取消</span></div>'
      : "";
    var composer = '<div class="dc-cmt-form">' + replyHint +
      '<div class="dc-cmt-row">' +
      '<input data-act="dcComment" maxlength="300" placeholder="' +
        (d.replyTo ? "回复 " + esc(d.replyTo.author) + "…" : "说一句，给个理由") +
        '" value="' + esc(d.commentDraft) + '">' +
      '<button data-act="dcSendComment"' + (d.commentBusy ? " disabled" : "") + ">" +
        (d.commentBusy ? "发送中" : "发送") + "</button>" +
      "</div></div>";

    return head + post +
      '<div class="dc-cmt-wrap">' +
        '<div class="dc-cmt-title">讨论 · ' + cms.length + " 条</div>" +
        list + composer +
      "</div>";
  }

  function dcResetFeed() {
    var d = decideState();
    d.items = [];
    d.loaded = false;
    d.hasMore = false;
    d.error = "";
    d.seq = (d.seq || 0) + 1;   // 让还在飞的旧请求作废
    loadDecideFeed(false);
  }

  /* ================= 视图：登录（未登录时唯一的页面） ================= */

  /* 学钱往：不登录进不来。但记账这件事本身要能离线做——
     所以是「首次必须登录」，登录后 token 长期留着，
     断网照样记，联网自动同步。不是每次打开都验一遍账号。 */
  function viewAuth() {
    var isReg = ui.authPanel === "register";
    var busy = !!ui.syncing;
    return '<div class="auth-page">' +
      '<div class="auth-brand">' +
        '<div class="auth-mark">' + '<svg viewBox="0 0 200 200" aria-hidden="true"><path fill="#EAF7FD" d="M101.4 21.0L100.1 22.5L98.9 23.9L97.8 25.4L96.8 27.0L95.8 28.6L94.8 30.2L94.0 31.8L93.1 33.5L92.4 35.2L91.7 36.9L91.0 38.6L90.5 40.4L89.9 42.1L89.4 43.9L89.0 45.7L88.6 47.5L88.3 49.3L88.0 51.1L87.7 53.0L87.5 54.8L87.3 56.6L87.2 58.5L87.1 60.3L87.0 62.2L86.9 64.0L86.9 65.8L86.8 67.7L86.8 69.5L86.8 71.3L86.8 73.2L86.9 75.0L86.9 76.8L86.9 78.6L87.0 80.4L87.0 82.2L87.0 84.0L87.1 85.8L87.1 87.6L87.1 89.4L87.1 91.1L87.1 92.9L87.1 94.6L87.1 96.3L87.1 98.0L87.0 99.7L86.9 101.4L86.8 103.1L86.7 104.7L86.6 106.4L86.4 108.0L86.2 109.6L86.0 111.1L85.8 112.7L85.5 114.2L85.2 115.8L84.9 117.2L84.5 118.7L84.1 120.2L83.7 121.6L83.3 123.0L82.8 124.4L82.3 125.8L81.8 127.2L81.2 128.6L80.6 129.9L79.9 131.2L79.3 132.6L78.6 133.9L77.8 135.2L77.0 136.5L76.2 137.8L75.3 139.1L124.7 160.9L125.6 158.0L126.4 155.2L127.1 152.4L127.7 149.6L128.2 146.8L128.7 144.1L129.1 141.4L129.4 138.7L129.6 136.0L129.7 133.4L129.8 130.8L129.8 128.3L129.8 125.8L129.7 123.3L129.5 120.9L129.3 118.5L129.1 116.1L128.7 113.8L128.4 111.5L128.0 109.2L127.6 107.0L127.2 104.8L126.7 102.7L126.2 100.6L125.6 98.5L125.1 96.5L124.5 94.5L123.9 92.6L123.3 90.6L122.7 88.7L122.1 86.9L121.5 85.0L120.9 83.2L120.2 81.4L119.6 79.7L119.0 78.0L118.3 76.3L117.7 74.6L117.1 72.9L116.5 71.3L115.9 69.7L115.3 68.2L114.7 66.6L114.2 65.1L113.6 63.6L113.1 62.1L112.6 60.6L112.1 59.2L111.7 57.7L111.2 56.3L110.8 54.9L110.4 53.6L110.1 52.2L109.7 50.9L109.4 49.5L109.2 48.2L108.9 46.9L108.7 45.6L108.6 44.3L108.4 43.0L108.3 41.7L108.3 40.4L108.3 39.1L108.3 37.8L108.4 36.5L108.5 35.2L108.7 33.8L109.0 32.5L109.3 31.1L109.7 29.8L110.1 28.4L110.6 27.0Z"/><path fill="none" stroke="#A8E0F7" stroke-width="16" stroke-linecap="round" d="M18 164q20-14 40 0t40 0t40 0t40 0"/></svg>' + "</div>" +
        "<h1>长流</h1>" +
        '<p>' + (isReg ? "建个账号，账本跟着你走" : "每一笔都算数") + "</p>" +
      "</div>" +

      '<div class="auth-card">' +
        '<div class="auth-field">' +
          "<label>用户名</label>" +
          '<input data-act="authUser" autocomplete="username" placeholder="3–20 位字母或数字" value="' + esc(ui.authUser) + '">' +
        "</div>" +
        '<div class="auth-field">' +
          "<label>密码</label>" +
          '<input data-act="authPwd" type="password" autocomplete="' + (isReg ? "new-password" : "current-password") +
            '" placeholder="' + (isReg ? "至少 6 位" : "输入密码") + '" value="' + esc(ui.authPwd) + '">' +
        "</div>" +
        '<button class="auth-submit" data-act="doAuth"' + (busy ? " disabled" : "") + ">" +
          (busy ? "处理中…" : (isReg ? "注册并登录" : "登录")) +
        "</button>" +
      "</div>" +

      '<div class="auth-switch" data-act="switchAuth">' +
        (isReg ? "已有账号？去登录" : "还没有账号？立即注册") +
      "</div>" +

      '<div class="auth-note">' +
        "账本加密后才上传，服务端也解不开<br>换手机登录同一个账号，数据自动回来" +
      "</div>" +
    "</div>";
  }

  /* ================= 个人资料（昵称 + 头像） ================= */

  /* 头像不用上传照片：账本类应用要相册权限没有道理，也没有图片存储。
     做法是「昵称首字 + 一组海天蓝渐变」，换底色就是另一个头像。
     广场上别人只有打码名，所以在本机按名字算同一个色——不同人一眼能分开。 */
  var PROFILE_KEY = "sz.profile.v1";
  var AVATAR_TONES = [
    ["#0E3550", "#2F8CB5"], ["#17557A", "#4FB3DE"], ["#123F5C", "#2E86AE"],
    ["#155E75", "#22A6B3"], ["#1E7A58", "#5BC49A"], ["#2F7D6E", "#6FC2A8"],
    ["#7A5C2E", "#C7912F"], ["#8A5A2B", "#D08A4A"], ["#5B4B8A", "#8E7BC4"],
    ["#8A3B52", "#C4557A"], ["#334155", "#64748B"], ["#1F3A5F", "#4A7BB0"]
  ];

  function loadProfile() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null"); } catch (e) { p = null; }
    if (!p || typeof p !== "object") p = {};
    var tone = Number(p.tone);
    if (!isFinite(tone) || tone < 0 || tone >= AVATAR_TONES.length) tone = 0;
    return { nick: typeof p.nick === "string" ? p.nick : "", tone: tone };
  }

  function saveProfile(p) {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify({
        nick: String((p && p.nick) || "").slice(0, 12),
        tone: Number(p && p.tone) || 0
      }));
    } catch (e) { /* 存不下不影响记账 */ }
  }

  /* 显示名：自己设的昵称优先，没设就用登录账号名 */
  function myName() {
    var p = loadProfile();
    if (p.nick) return p.nick;
    if (auth && auth.username) return auth.username;
    return "我";
  }

  function firstChar(str) {
    var t = String(str || "").trim();
    if (!t) return "我";
    return t.slice(0, 1).toUpperCase();
  }

  function toneOf(str) {
    var h = 0, t = String(str || "");
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973;
    return h % AVATAR_TONES.length;
  }

  function avatarHTML(name, tone, cls) {
    var i = Number(tone);
    if (!isFinite(i)) i = toneOf(name);
    i = ((i % AVATAR_TONES.length) + AVATAR_TONES.length) % AVATAR_TONES.length;
    var t = AVATAR_TONES[i];
    return '<span class="avatar ' + (cls || "") + '" aria-hidden="true" style="background:linear-gradient(140deg,' +
      t[0] + "," + t[1] + ')">' + esc(firstChar(name)) + "</span>";
  }

  /* 输昵称时只改预览，不整页重绘——整页重绘会把输入焦点丢掉 */
  function paintProfilePreview() {
    var nick = ui.pfNick === undefined ? loadProfile().nick : ui.pfNick;
    var fallback = (auth && auth.username) || "我";
    var av = document.querySelector(".pf-preview .avatar");
    if (av) av.textContent = firstChar(String(nick || "").trim() || fallback);
    var nm = document.querySelector(".pf-preview .pf-name");
    if (nm) nm.textContent = String(nick || "").trim() || fallback;
  }

  /* ================= 视图：设置 ================= */

  /* 微信里做不了强制刷新，页面被旧版 Service Worker 缓存锁住时用户只能干瞪眼。
     这个按钮把缓存和 SW 全部清掉再重载，等于一次干净的重新安装。 */
  function forceUpdate() {
    toast("正在更新…", null, null, 2000);
    function done() { location.reload(); }
    var jobs = [];
    try {
      if (window.caches && caches.keys) {
        jobs.push(caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        }).catch(function () {}));
      }
    } catch (e) {}
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
          return Promise.all(rs.map(function (r) { return r.unregister(); }));
        }).catch(function () {}));
      }
    } catch (e) {}
    Promise.all(jobs).then(done).catch(done);
    setTimeout(done, 1500);   // 兜底：清缓存卡住也要重载
  }

  /* 设置改成两层：一层只放分组入口，点进去才是具体开关。
     原来一屏堆了 18 行（账号、账户、分类、导出、恢复、CSV、清空、暂存、版本…），
     手机上得滑三屏，常用的和一辈子点一次的挤在一起。 */
  function sizeKB() {
    var n = 0;
    try { n = (localStorage.getItem(STORE_KEY) || "").length; } catch (e) { n = 0; }
    return (n / 1024).toFixed(1);
  }

  function syncAgo(ts) {
    if (!ts) return "还没同步过";
    var diff = Date.now() - ts;
    if (diff < 60000) return "刚刚";
    if (diff < 3600000) return Math.floor(diff / 60000) + " 分钟前";
    if (diff < 86400000) return Math.floor(diff / 3600000) + " 小时前";
    return Math.floor(diff / 86400000) + " 天前";
  }

  function setHead(title) {
    return '<div class="topbar"><div class="icon-btn" data-act="setBack">‹</div>' +
      "<h1>" + title + '</h1><div class="icon-btn"></div></div>';
  }

  function viewConfig() {
    var sub = parseHash().params.p || "";
    if (sub === "profile") return viewProfile();
    if (sub === "account") return viewSetAccount();
    if (sub === "data") return viewSetData();
    if (sub === "about") return viewSetAbout();
    return viewSetHome();
  }

  /* 一层：个人卡 + 四组入口 + 暂存账本 */
  function viewSetHome() {
    var pf = loadProfile();
    var who = auth ? myName() : "还没登录";
    var sub = auth
      ? "@" + auth.username + " · 数据加密后才上云"
      : "数据只在本机，登录后可跨设备同步";

    var stomp = (function () {
      var o = readOrphan();
      if (!o) return "";
      var when = new Date(o.at);
      return '<div class="card ov-card"><div class="card-title">暂存的本机账本</div>' +
        '<div class="list-row"><span>' + esc(String(o.entries || 0)) + " 条流水 · " +
          esc(String(o.holdings || 0)) + " 只持仓</span>" +
          '<span class="hint">' + esc((when.getMonth() + 1) + "月" + when.getDate() + "日") + "暂存</span></div>" +
        '<div class="list-row"><span>这是另一份账本</span><span class="hint">云端优先，不会自动上传</span></div>' +
        '<div class="list-row" data-act="mergeOrphan"><span>并入当前账号</span><span class="hint">合并后一起备份 ›</span></div>' +
        '<div class="list-row" data-act="exportOrphan"><span>导出成 JSON</span><span class="hint">先存下来再说 ›</span></div>' +
        '<div class="list-row" data-act="dropOrphan"><span>丢弃</span><span class="hint">删掉这份暂存 ›</span></div>' +
        "</div>";
    })();

    return '<div class="topbar"><div><h1>设置</h1><div class="sub">数据都在本机</div></div></div>' +
      '<div class="card ov-card profile-card" data-act="setGo" data-p="profile">' +
        avatarHTML(myName(), pf.tone, "lg") +
        '<div class="body"><div class="nm">' + esc(who) + "</div>" +
          '<div class="sub">' + esc(sub) + "</div></div>" +
        '<span class="hint">编辑 ›</span>' +
      "</div>" +
      '<div class="card ov-card">' +
        '<div class="list-row" data-act="setGo" data-p="account"><span>账号与同步</span>' +
          '<span class="hint">' + (auth ? syncAgo(auth.lastSyncAt) + " ›" : "未登录 ›") + "</span></div>" +
        '<div class="list-row" data-act="setGo" data-p="data"><span>数据备份</span>' +
          '<span class="hint">' + db.entries.length + " 条 · " + sizeKB() + " KB ›</span></div>" +
        '<div class="list-row" data-act="goWallets"><span>账户</span>' +
          '<span class="hint">' + db.wallets.length + " 个 ›</span></div>" +
        '<div class="list-row" data-act="goTags"><span>分类</span>' +
          '<span class="hint">' + db.tags.length + " 个 ›</span></div>" +
        '<div class="list-row" data-act="goAutoRules"><span>自动记账规则</span>' +
          '<span class="hint">' + (ruleCount() ? ruleCount() + " 条 ›" : "还没有 ›") + "</span></div>" +
        '<div class="list-row" data-act="setGo" data-p="about"><span>关于与更新</span>' +
          '<span class="hint">v' + APP_VERSION + " ›</span></div>" +
      "</div>" +
      stomp;
  }

  /* 二层：昵称 + 头像 */
  function viewProfile() {
    var pf = loadProfile();
    var nick = ui.pfNick === undefined ? pf.nick : ui.pfNick;
    var tone = ui.pfTone === undefined ? pf.tone : ui.pfTone;
    var shown = String(nick || "").trim() || (auth && auth.username) || "我";
    var tones = AVATAR_TONES.map(function (t, i) {
      return '<span class="tone' + (i === tone ? " on" : "") + '" data-act="pfTone" data-i="' + i +
        '" style="background:linear-gradient(140deg,' + t[0] + "," + t[1] + ')"></span>';
    }).join("");
    return setHead("个人资料") +
      '<div class="card ov-card pf-preview">' +
        avatarHTML(shown, tone, "xl") +
        '<div class="pf-name">' + esc(shown) + "</div>" +
        '<div class="pf-sub">' + (auth ? "@" + esc(auth.username) : "未登录也能用，登录后别人能看到") + "</div>" +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">昵称</div>' +
        '<div class="field-row"><label>显示名</label>' +
          '<input data-act="pfNick" maxlength="12" placeholder="起个名字" value="' + esc(nick) + '"></div>' +
        '<div class="list-row"><span>账号</span>' +
          '<span class="hint">' + esc(auth ? auth.username : "未登录") + "（登录用，不可改）</span></div>" +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">头像底色</div>' +
        '<div class="tone-pick">' + tones + "</div>" +
        '<div class="list-row"><span>头像怎么来的</span>' +
          '<span class="hint">昵称首字 + 底色，不上传照片</span></div>' +
      "</div>" +
      '<button class="btn-primary" data-act="pfSave">保存</button>' +
      (pf.nick || pf.tone ? '<button class="btn-ghost" data-act="pfReset">恢复默认</button>' : "");
  }

  /* 二层：账号与同步（登录 / 注册 / 同步 / 退出 / 注销） */
  function viewSetAccount() {
    if (!auth) {
      if (ui.authPanel === "login" || ui.authPanel === "register") {
        var isReg = ui.authPanel === "register";
        return setHead("账号与同步") + '<div class="card ov-card"><div class="card-title">账号</div>' +
          '<div class="field-row"><label>用户名</label>' +
            '<input data-act="authUser" autocomplete="username" placeholder="3–20 位字母数字" value="' + esc(ui.authUser) + '"></div>' +
          '<div class="field-row"><label>密码</label>' +
            '<input data-act="authPwd" type="password" autocomplete="' + (isReg ? "new-password" : "current-password") +
            '" placeholder="' + (isReg ? "至少 6 位" : "输入密码") + '" value="' + esc(ui.authPwd) + '"></div>' +
          '<button class="btn-primary" data-act="doAuth">' + (isReg ? "注册并登录" : "登录") + "</button>" +
          '<div class="list-row" data-act="switchAuth"><span>' + (isReg ? "已有账号" : "还没有账号") +
            '</span><span class="hint">' + (isReg ? "去登录 ›" : "去注册 ›") + "</span></div>" +
        "</div>";
      }
      return setHead("账号与同步") + '<div class="card ov-card"><div class="card-title">账号</div>' +
        '<div class="list-row" data-act="openAuth"><span>登录 / 注册</span>' +
          '<span class="hint">登录后跨设备同步 ›</span></div>' +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">说明</div>' +
        '<div class="list-row"><span>不登录也能记</span><span class="hint">数据全在本机</span></div>' +
        '<div class="list-row"><span>登录之后</span><span class="hint">加密后上传，云端解不开</span></div>' +
      "</div>";
    }

    return setHead("账号与同步") +
      '<div class="card ov-card"><div class="card-title">账号</div>' +
        '<div class="mrow">' +
          avatarHTML(myName(), loadProfile().tone, "") +
          '<div class="body"><div class="nm">' + esc(myName()) + "</div>" +
            '<div class="sub">@' + esc(auth.username) + "</div></div>" +
          '<span class="mrow-act" data-act="setGo" data-p="profile">改名</span>' +
        "</div>" +
        '<div class="list-row"><span>上次同步</span>' +
          '<span class="hint">' + syncAgo(auth.lastSyncAt) + " · v" + (auth.revision || 0) + "</span></div>" +
        '<div class="list-row" data-act="syncNow"><span>立即同步</span><span class="hint">›</span></div>' +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">退出与注销</div>' +
        '<div class="list-row" data-act="logoutAccount"><span>退出登录</span>' +
          '<span class="hint">本机数据保留</span></div>' +
        '<div class="list-row" data-act="deleteAccount"><span>注销账号</span>' +
          '<span class="hint">清空云端并删除 ›</span></div>' +
      "</div>";
  }

  /* 二层：数据备份（导出 / 恢复 / CSV / 清空） */
  function viewSetData() {
    return setHead("数据备份") +
      '<div class="card ov-card"><div class="card-title">现在有多少</div>' +
        '<div class="list-row"><span>记录条数</span><span class="hint">' + db.entries.length + " 条</span></div>" +
        '<div class="list-row"><span>占用空间</span><span class="hint">' + sizeKB() + " KB</span></div>" +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">备份与还原</div>' +
        '<div class="list-row" data-act="exportData"><span>导出备份</span><span class="hint">下载 JSON ›</span></div>' +
        '<div class="list-row" data-act="importJson"><span>恢复备份</span><span class="hint">从 JSON 还原 ›</span></div>' +
        '<div class="list-row" data-act="exportCsv"><span>导出 CSV</span><span class="hint">Excel 可打开 ›</span></div>' +
        '<div class="list-row" data-act="importCsv"><span>导入 CSV（自定义表）</span><span class="hint">日期+金额表头 ›</span></div>' +
        // 2026-12-20 · A8 微信/支付宝账单 CSV 导入
        '<div class="list-row" data-act="importBillCsv"><span>导入微信/支付宝账单</span><span class="hint">按交易单号去重 ›</span></div>' +
      "</div>" +
      '<div class="card ov-card"><div class="card-title">危险操作</div>' +
        '<div class="list-row" data-act="resetData"><span>清空重来</span>' +
          '<span class="hint">全部记录与账户重置 ›</span></div>' +
      "</div>";
  }

  /* ---------- 应用内更新 ----------
     先回答一个常见疑问：APK 是侧载装的，安卓不会替它自动更新，
     所以「网页改了但另一部手机没反应」是正常的——网页跟 Service Worker 自动更新，
     APK 只能重装。这里把版本号放到站点的 version.json，App 里的网页自己去比：
     站点版本更高 → 给一个按钮，点一下让 APK 自己下载自己装（JS 桥 installUpdate）。
     不在 APK 里（浏览器打开）就给下载链接，顺手能复制地址给另一部手机。 */

  var UPDATE_JSON = "version.json";
  var UPDATE_TTL = 60 * 1000;

  /* 当前页面是不是跑在「长流·自动记账」APK 里；是的话顺带拿到它的版本号 */
  function nativeApk() {
    try {
      if (window.SZCollectorNative && typeof window.SZCollectorNative.apkVersion === "function") {
        return {
          v: String(window.SZCollectorNative.apkVersion() || ""),
          code: Number(window.SZCollectorNative.apkVersionCode() || 0),
          canInstall: typeof window.SZCollectorNative.canInstall === "function"
            ? !!window.SZCollectorNative.canInstall() : true
        };
      }
    } catch (e) {}
    return null;
  }

  function updateState(force) {
    if (!ui.upd) ui.upd = { at: 0, latest: null, err: "", loading: false };
    var u = ui.upd;
    if (!force && (u.loading || (u.at && Date.now() - u.at < UPDATE_TTL))) return u;
    u.loading = true;
    fetch(UPDATE_JSON + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        u.loading = false;
        u.at = Date.now();
        if (j && j.versionCode) { u.latest = j; u.err = ""; }
        else { u.latest = null; u.err = "站点上没有更新信息"; }
        if (parseHash().view === "config") render();
      })
      .catch(function () {
        u.loading = false;
        u.at = Date.now();
        u.err = "网络不通，查不到最新版本";
        if (parseHash().view === "config") render();
      });
    return u;
  }

  /* 复制到剪贴板：WebView 里 navigator.clipboard 经常不可用，退回老办法 */
  function copyText(txt) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt);
        return true;
      }
    } catch (e) {}
    try {
      var ta = document.createElement("textarea");
      ta.value = txt;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function apkUrlOf(latest) {
    var name = (latest && latest.apk) || "changliu-collector-1.2.apk";
    return location.origin + "/" + name;
  }

  function startApkUpdate() {
    var u = updateState(false);
    var url = apkUrlOf(u.latest);
    var nat = nativeApk();
    if (nat) {
      try {
        window.SZCollectorNative.installUpdate(url);
        toast(nat.canInstall ? "正在下载更新包，完成后会提示安装" : "先允许本应用安装应用，再点一次");
        return;
      } catch (e) {}
    }
    window.open(url, "_blank");
    toast("已打开更新包，装完就是最新版");
  }

  /* 二层：关于与更新 */
  function viewSetAbout() {
    var nat = nativeApk();
    var u = ui.upd || {};
    var latest = u.latest;
    var newer = !!(nat && latest && Number(latest.versionCode) > nat.code);
    var apkLine = nat ? "v" + nat.v + "（" + nat.code + "）" : "网页里打开 · 不在 App 内";
    var latestLine = latest
      ? "v" + (latest.versionName || "?") + "（" + latest.versionCode + "）"
      : (u.loading ? "查询中…" : (u.err || "点下面「检查更新」"));
    setTimeout(function () { updateState(false); }, 0);

    return setHead("关于与更新") +
      '<div class="card ov-card"><div class="card-title">版本</div>' +
        '<div class="list-row"><span>网页版本</span><span class="hint">' + APP_VERSION + "</span></div>" +
        '<div class="list-row"><span>构建</span><span class="hint">' + BUILD_ID + "</span></div>" +
        '<div class="list-row"><span>App 版本</span><span class="hint">' + esc(apkLine) + "</span></div>" +
        '<div class="list-row"><span>最新 App 版本</span><span class="hint">' + esc(latestLine) + "</span></div>" +
        (newer
          ? '<div class="list-row upd-cta" data-act="apkUpdate"><span>有新版本 v' +
            esc(latest.versionName || "") + "</span><span class=\"hint\">下载并安装 ›</span></div>"
          : "") +
        '<div class="list-row" data-act="forceUpdate"><span>检查更新</span>' +
          '<span class="hint">' + (newer ? "有新版，点上面那条装" : "清缓存并重新加载 ›") + "</span></div>" +
        '<div class="list-row" data-act="copyApkUrl"><span>复制更新包地址</span>' +
          '<span class="hint">给另一部手机装 ›</span></div>' +
      "</div>" +
      (latest && latest.notes
        ? '<div class="card ov-card"><div class="card-title">这一版改了什么</div>' +
          '<div class="fine-inline" style="padding:0 18px 16px">' + esc(latest.notes) + "</div></div>"
        : "") +
      '<div class="card ov-card"><div class="card-title">条款</div>' +
        '<a class="list-row" href="privacy.html"><span>隐私政策与用户协议</span><span class="hint">›</span></a>' +
        '<a class="list-row" href="guide.html"><span>新手指引</span><span class="hint">›</span></a>' +
      "</div>";
  }

  /* ================= 账户管理 ================= */

  function viewWallets() {
    var bal = walletBalances();
    var rows = db.wallets.map(function (w) {
      var used = db.entries.filter(function (e) {
        return e.walletId === w.id || e.toWalletId === w.id;
      }).length;
      return '<div class="mrow" data-act="editWallet" data-id="' + esc(w.id) + '">' +
        '<div class="g"' + gStyle(w, false) + ">" + iconOf(w.id, iconOf("w_cash")) + "</div>" +
        '<div class="body">' +
          '<div class="nm">' + esc(w.name) + "</div>" +
          '<div class="sub">期初 ' + cash(w.opening) + (used ? " · " + used + " 笔" : " · 还没用过") + "</div>" +
        "</div>" +
        '<div class="bal">' + cash(bal[w.id] || 0) + "</div>" +
        '<span class="mrow-act del" aria-label="删除" data-act="delWallet" data-id="' + esc(w.id) + '">' + iconOf("trash") + "</span>" +
      "</div>";
    }).join("");

    var editing = ui.editWalletId ? db.wallets.filter(function (w) { return w.id === ui.editWalletId; })[0] : null;

    return (
      '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>账户</h1><div class="icon-btn"></div></div>' +
      '<div class="card ov-card"><div class="card-title">现有账户</div>' + rows + "</div>" +
      '<div class="card ov-card"><div class="card-title">' + (editing ? "改「" + esc(editing.name) + "」" : "新增账户") + "</div>" +
        '<div class="field-row"><label>名称</label><input data-act="wName" placeholder="比如 招商银行" value="' + esc(ui.wName) + '"></div>' +
        '<div class="field-row"><label>期初余额</label><input data-act="wOpening" type="number" inputmode="decimal" placeholder="0" value="' + esc(ui.wOpening) + '"></div>' +
      "</div>" +
      '<button class="btn-primary" data-act="saveWallet">' + (editing ? "保存修改" : "添加账户") + "</button>" +
      (editing ? '<button class="btn-ghost" data-act="cancelWallet">取消</button>' : "") +
      '<div class="card ov-card"><div class="card-title">说明</div>' +
        '<div class="list-row"><span>期初余额</span><span class="hint">开始记账时这个账户里有多少钱</span></div>' +
        '<div class="list-row"><span>删除</span><span class="hint">有记录的账户不能删，先改记录</span></div>' +
      "</div>"
    );
  }

  function saveWallet() {
    var name = String(ui.wName || "").trim();
    if (!name) { toast("填个名字"); return; }
    var opening = parseFloat(ui.wOpening);
    if (!isFinite(opening)) opening = 0;
    var openingCents = Math.round(opening * 100);

    if (ui.editWalletId) {
      var w = db.wallets.filter(function (x) { return x.id === ui.editWalletId; })[0];
      if (!w) return;
      w.name = name;
      w.opening = openingCents;
      toast("已保存");
    } else {
      if (db.wallets.some(function (x) { return x.name === name; })) { toast("已有同名账户", null, null, 2400); return; }
      db.wallets.push({
        id: uid("w"), name: name, glyph: "•", opening: openingCents,
        color: "#767680", tint: "#F1F1F4"
      });
      toast("已添加 " + name);
    }
    ui.wName = ""; ui.wOpening = ""; ui.editWalletId = "";
    save();
    render();
  }

  function delWallet(id) {
    var w = db.wallets.filter(function (x) { return x.id === id; })[0];
    if (!w) return;
    var used = db.entries.filter(function (e) {
      return e.walletId === id || e.toWalletId === id;
    }).length;
    if (used) { toast("「" + w.name + "」还有 " + used + " 笔记录在用，先改到别的账户", null, null, 3000); return; }
    if (db.wallets.length <= 1) { toast("至少留一个账户", null, null, 2400); return; }
    askConfirm({
      title: "删除账户「" + w.name + "」？",
      body: "账户下没有记录才能删。删掉之后历史备份里仍然有。",
      ok: "删除", danger: true,
      onOK: function () {
        db.wallets = db.wallets.filter(function (x) { return x.id !== id; });
        save();
        render();
        toast("已删除");
      }
    });
  }

  /* ================= 分类管理 ================= */

  var TAG_ICON_CHOICES = ["t_food", "t_car", "t_buy", "t_home", "t_fun", "t_med", "t_study", "t_misc", "t_pay", "t_div"];

  function viewTags() {
    var editing = ui.editTagId ? db.tags.filter(function (t) { return t.id === ui.editTagId; })[0] : null;
    var flow = editing ? editing.flow : (ui.tagFlow || "out");

    function group(f, label) {
      var list = db.tags.filter(function (t) { return t.flow === f; });
      if (!list.length) return "";
      return '<div class="card ov-card"><div class="card-title">' + label + "（" + list.length + "）</div>" +
        list.map(function (t) {
          var used = db.entries.filter(function (e) { return e.tagId === t.id; }).length;
          return '<div class="mrow" data-act="editTag" data-id="' + esc(t.id) + '">' +
            '<div class="g"' + gStyle(t, false) + ">" + tagIcon(t) + "</div>" +
            '<div class="body"><div class="nm">' + esc(t.name) + "</div>" +
              '<div class="sub">' + (used ? used + " 笔记录" : "还没用过") + "</div></div>" +
            '<span class="mrow-act del" aria-label="删除" data-act="delTag" data-id="' + esc(t.id) + '">' + iconOf("trash") + "</span>" +
          "</div>";
        }).join("") + "</div>";
    }

    var iconPick = TAG_ICON_CHOICES.map(function (ic) {
      return '<span class="icon-pick' + (ui.tagIcon === ic ? " on" : "") + '" data-act="pickTagIcon" data-v="' + ic + '">' +
        iconOf(ic) + "</span>";
    }).join("");

    return (
      '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>分类</h1><div class="icon-btn"></div></div>' +
      group("out", "支出") + group("in", "收入") +
      '<div class="card ov-card"><div class="card-title">' + (editing ? "改「" + esc(editing.name) + "」" : "新增分类") + "</div>" +
        '<div class="field-row"><label>名称</label><input data-act="tagName" placeholder="比如 宠物" value="' + esc(ui.tagName) + '"></div>' +
        '<div class="field-row"><label>类型</label>' +
          '<span class="seg-inline">' +
            '<span class="si' + (flow === "out" ? " on" : "") + '" data-act="setTagFlow" data-v="out">支出</span>' +
            '<span class="si' + (flow === "in" ? " on" : "") + '" data-act="setTagFlow" data-v="in">收入</span>' +
          "</span>" +
        "</div>" +
        '<div class="field-row icon-row"><label>图标</label></div>' +
        '<div class="icon-grid">' + iconPick + "</div>" +
      "</div>" +
      '<button class="btn-primary" data-act="saveTag">' + (editing ? "保存修改" : "添加分类") + "</button>" +
      (editing ? '<button class="btn-ghost" data-act="cancelTag">取消</button>' : "") +
      '<div class="card ov-card"><div class="card-title">说明</div>' +
        '<div class="list-row"><span>删除</span><span class="hint">有记录的分类不能删</span></div>' +
        '<div class="list-row"><span>转账</span><span class="hint">转账不需要分类</span></div>' +
      "</div>"
    );
  }

  function saveTag() {
    var name = String(ui.tagName || "").trim();
    if (!name) { toast("填个名字"); return; }
    var flow = ui.tagFlow === "in" ? "in" : "out";
    var icon = ui.tagIcon || "t_misc";
    if (ui.editTagId) {
      var t = db.tags.filter(function (x) { return x.id === ui.editTagId; })[0];
      if (!t) return;
      var dup = db.tags.some(function (x) { return x.id !== t.id && x.name === name && x.flow === flow; });
      if (dup) { toast("同类下已有这个名字", null, null, 2400); return; }
      t.name = name; t.flow = flow; t.customIcon = icon;
      toast("已保存");
    } else {
      if (db.tags.some(function (x) { return x.name === name && x.flow === flow; })) { toast("同类下已有这个名字", null, null, 2400); return; }
      db.tags.push({
        id: uid("t"), name: name, glyph: "•", flow: flow,
        seq: 99, color: "#767680", tint: "#F1F1F4", customIcon: icon
      });
      toast("已添加 " + name);
    }
    ui.tagName = ""; ui.editTagId = ""; ui.tagIcon = "";
    save();
    render();
  }

  function delTag(id) {
    var t = db.tags.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    var used = db.entries.filter(function (e) { return e.tagId === id; }).length;
    if (used) { toast("「" + t.name + "」还有 " + used + " 笔记录在用，先改分类", null, null, 3000); return; }
    var sameFlow = db.tags.filter(function (x) { return x.flow === t.flow; });
    if (sameFlow.length <= 1) { toast("这类至少留一个分类", null, null, 2400); return; }
    askConfirm({
      title: "删除分类「" + t.name + "」？",
      body: "分类下没有记录才能删。",
      ok: "删除", danger: true,
      onOK: function () {
        db.tags = db.tags.filter(function (x) { return x.id !== id; });
        save();
        render();
        toast("已删除");
      }
    });
  }

  /* ================= 搜索 =================
     记录一多就只能一个月一个月翻，这是记账软件最容易缺的一环。
     备注 / 分类名 / 账户名 / 金额 / 日期 都能搜，跨全部月份。 */

  function matchEntry(e, kw) {
    if (!kw) return false;
    var t = tagById(e.tagId);
    var w = walletById(e.walletId);
    var tw = e.toWalletId ? walletById(e.toWalletId) : null;
    var hay = [
      e.memo || "", t.name || "", w.name || "", tw ? tw.name : "",
      (e.cents / 100).toFixed(2), e.day || ""
    ].join(" ").toLowerCase();
    if (hay.indexOf(kw) >= 0) return true;
    // 金额只输整数也要命中：388 能搜到 388.00 / 388.50
    var num = parseFloat(kw);
    if (isFinite(num) && num > 0) {
      if (Math.abs(e.cents - Math.round(num * 100)) <= 1) return true;
    }
    return false;
  }

  function searchRowsHtml(q) {
    var kw = String(q || "").trim().toLowerCase();
    if (!kw) return '<div class="empty">备注、分类、账户、金额都能搜</div>';
    var hits = db.entries.filter(function (e) { return matchEntry(e, kw); });
    hits.sort(function (a, b) {
      if (a.day !== b.day) return a.day < b.day ? 1 : -1;
      return (b.at || 0) - (a.at || 0);
    });
    if (!hits.length) return '<div class="empty">没找到「' + esc(q) + '」</div>';

    var sumOut = 0, sumIn = 0;
    hits.forEach(function (e) {
      if (e.flow === "out") sumOut += e.cents;
      else if (e.flow === "in") sumIn += e.cents;
    });
    var head = '<div class="search-sum">共 <b>' + hits.length + "</b> 笔" +
      (sumOut ? " · 支出 ¥" + money(sumOut) : "") +
      (sumIn ? " · 收入 ¥" + money(sumIn) : "") + "</div>";

    var rows = hits.slice(0, 300).map(function (e) {
      var t = tagById(e.tagId);
      var w = walletById(e.walletId);
      var tw = e.toWalletId ? walletById(e.toWalletId) : null;
      var title = esc(t.name) + (e.memo ? " · " + esc(e.memo) : "");
      var sub = e.day + " · " + esc(e.flow === "move" ? w.name + " → " + (tw ? tw.name : "?") : w.name);
      var amt = e.flow === "out" ? "-¥" + money(e.cents)
        : e.flow === "in" ? "+¥" + money(e.cents)
        : "¥" + money(e.cents);
      return '<div class="mrow" data-act="openEntry" data-id="' + esc(e.id) + '">' +
        '<div class="g"' + gStyle(t, false) + ">" + tagIcon(t) + "</div>" +
        '<div class="body"><div class="nm">' + title + "</div>" +
          '<div class="sub">' + sub + "</div></div>" +
        '<div class="bal ' + (e.flow === "in" ? "in" : "") + '">' + amt + "</div>" +
      "</div>";
    }).join("");

    return head + rows +
      (hits.length > 300 ? '<div class="search-more">只显示最近 300 笔，关键词再收窄一点</div>' : "");
  }

  function viewSearch() {
    return (
      '<div class="topbar"><div class="icon-btn" data-act="back">‹</div><h1>搜索</h1><div class="icon-btn"></div></div>' +
      '<div class="search-box"><input data-act="searchQ" type="search" inputmode="search" ' +
        'autocomplete="off" placeholder="备注、分类、账户或金额" value="' + esc(ui.searchQ) + '"></div>' +
      '<div class="search-results">' + searchRowsHtml(ui.searchQ) + "</div>"
    );
  }

  /* 只重画结果区：整页 render 会让输入框失焦 */
  function paintSearch() {
    var box = document.querySelector(".search-results");
    if (box) box.innerHTML = searchRowsHtml(ui.searchQ);
  }

  /* ================= 路由与渲染 ================= */

  var TABS = [
    { href: "#/book", key: "book", ic: "nav_book", name: "账本" },
    { href: "#/assets", key: "assets", ic: "nav_stats", name: "统计" },
    { href: "#/invest", key: "invest", ic: "nav_fund", name: "投资" },
    { href: "#/decide", key: "decide", ic: "nav_decide", name: "决策" },
    { href: "#/config", key: "config", ic: "nav_config", name: "设置" }
  ];

  function parseHash() {
    var h = (location.hash || "#/book").replace(/^#/, "");
    var qs = "";
    var qi = h.indexOf("?");
    if (qi >= 0) { qs = h.slice(qi + 1); h = h.slice(0, qi); }
    var params = {};
    qs.split("&").forEach(function (kv) {
      if (!kv) return;
      var p = kv.split("=");
      params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || "");
    });
    var seg = h.split("/").filter(Boolean);
    return { view: seg[0] || "book", params: params };
  }

  /* 二级页的上一级：返回按钮回到自己所属的那一页，
     别不管从哪儿来都甩回账本——从资产点进持仓，退回资产才是对的。 */
  var VIEW_PARENT = {
    overview: "invest",
    holdings: "invest",
    wallet: "assets",
    wallets: "config",
    tags: "config",
    auto: "book",
    search: "book"
  };

  VIEW_PARENT.stock = "holdings";
  VIEW_PARENT.holdingnew = "holdings";   // 添加持仓退回持仓页
  VIEW_PARENT.holdingedit = "holdings";  // 修改持仓退回持仓页
  VIEW_PARENT.plan = "invest";           // 测算退回投资页
  VIEW_PARENT.autorules = "config";      // 规则退回设置
  VIEW_PARENT.pick = "invest";           // 选股退回投资页
  VIEW_PARENT.compound = "invest";       // 复利计算器退回投资页
  VIEW_PARENT.stats = "assets";          // 老链接 #/stats
  VIEW_PARENT.report = "assets";         // 2026-12-27 · D3 报表退回统计页
  VIEW_PARENT.entry = "book";            // 记一笔退回账本

  /* 记「这一页是从哪页进来的」：返回时优先回那一页。
     典型场景：从「选股榜单」点进个股，返回该回榜单；从「持仓」点进同一只个股，返回该回持仓。
     一页只存一条（最后一次来源），刷新后自然失效，退回下面声明的上级。 */
  var _navFrom = {};
  var _navLast = "";

  function noteNav(view) {
    if (!view) return;
    if (view !== _navLast) {
      if (_navLast) _navFrom[view] = _navLast;
      _navLast = view;
    }
  }

  function goBack() {
    var v = parseHash().view;
    /* 记账页要先清表单，否则下次进来还是上次那笔 */
    if (v === "entry") {
      resetEntryForm();
      location.hash = "#/" + (VIEW_PARENT.entry || "book");
      return;
    }
    /* 设置页的二级页（账号/备份/关于）都是 #/config?p=xxx，返回就是设置主页 */
    if (v === "config") { location.hash = "#/config"; return; }

    var from = _navFrom[v];
    var parent = VIEW_PARENT[v] || "book";
    /* 来源页就是自己（比如同页刷新）就别用它 */
    if (from && from !== v) { location.hash = "#/" + from; return; }
    location.hash = "#/" + parent;
  }

  /* 上一次渲染的路由标识，用来判断是「换页」还是「同页重绘」 */
  var lastRoute = "";

  /* ================= 首次启动隐私同意（国内商店硬性要求） ================= */
  var CONSENT_KEY = "sz.consent.v1";

  function consentOK() {
    try { return localStorage.getItem(CONSENT_KEY) === "1"; } catch (e) { return true; }
  }

  function renderConsent() {
    var app = document.getElementById("app");
    app.className = "phone auth-mode";
    app.innerHTML =
      "<div class='consent-page'>" +
        "<div class='consent-brand'>" +
          "<div class='auth-mark'>" +
            "<svg viewBox='0 0 200 200' aria-hidden='true'><path fill='#EAF7FD' d='M101.4 21.0L100.1 22.5L98.9 23.9L97.8 25.4L96.8 27.0L95.8 28.6L94.8 30.2L94.0 31.8L93.1 33.5L92.4 35.2L91.7 36.9L91.0 38.6L90.5 40.4L89.9 42.1L89.4 43.9L89.0 45.7L88.6 47.5L88.3 49.3L88.0 51.1L87.7 53.0L87.5 54.8L87.3 56.6L87.2 58.5L87.1 60.3L87.0 62.2L86.9 64.0L86.9 65.8L86.8 67.7L86.8 69.5L86.8 71.3L86.8 73.2L86.9 75.0L86.9 76.8L86.9 78.6L87.0 80.4L87.0 82.2L87.0 84.0L87.1 85.8L87.1 87.6L87.1 89.4L87.1 91.1L87.1 92.9L87.1 94.6L87.1 96.3L87.1 98.0L87.0 99.7L86.9 101.4L86.8 103.1L86.7 104.7L86.6 106.4L86.4 108.0L86.2 109.6L86.0 111.1L85.8 112.7L85.5 114.2L85.2 115.8L84.9 117.2L84.5 118.7L84.1 120.2L83.7 121.6L83.3 123.0L82.8 124.4L82.3 125.8L81.8 127.2L81.2 128.6L80.6 129.9L79.9 131.2L79.3 132.6L78.6 133.9L77.8 135.2L77.0 136.5L76.2 137.8L75.3 139.1L124.7 160.9L125.6 158.0L126.4 155.2L127.1 152.4L127.7 149.6L128.2 146.8L128.7 144.1L129.1 141.4L129.4 138.7L129.6 136.0L129.7 133.4L129.8 130.8L129.8 128.3L129.8 125.8L129.7 123.3L129.5 120.9L129.3 118.5L129.1 116.1L128.7 113.8L128.4 111.5L128.0 109.2L127.6 107.0L127.2 104.8L126.7 102.7L126.2 100.6L125.6 98.5L125.1 96.5L124.5 94.5L123.9 92.6L123.3 90.6L122.7 88.7L122.1 86.9L121.5 85.0L120.9 83.2L120.2 81.4L119.6 79.7L119.0 78.0L118.3 76.3L117.7 74.6L117.1 72.9L116.5 71.3L115.9 69.7L115.3 68.2L114.7 66.6L114.2 65.1L113.6 63.6L113.1 62.1L112.6 60.6L112.1 59.2L111.7 57.7L111.2 56.3L110.8 54.9L110.4 53.6L110.1 52.2L109.7 50.9L109.4 49.5L109.2 48.2L108.9 46.9L108.7 45.6L108.6 44.3L108.4 43.0L108.3 41.7L108.3 40.4L108.3 39.1L108.3 37.8L108.4 36.5L108.5 35.2L108.7 33.8L109.0 32.5L109.3 31.1L109.7 29.8L110.1 28.4L110.6 27.0Z'/><path fill='none' stroke='#A8E0F7' stroke-width='16' stroke-linecap='round' d='M18 164q20-14 40 0t40 0t40 0t40 0'/></svg>" +
          "</div>" +
          "<h1>长流</h1>" +
          "<p>开始之前，请先看清我们怎么处理你的数据</p>" +
        "</div>" +
        "<div class='consent-card'>" +
          "<div class='consent-row'><b>账本</b><span>记录在本机；加密后才上传，云端和我们都解不开</span></div>" +
          "<div class='consent-row'><b>账号</b><span>只存用户名和密码的哈希，不存明文</span></div>" +
          "<div class='consent-row'><b>自动记账</b><span>需你手动开启无障碍权限；只读支付结果页的文字与截图，只取金额、商户、时间；不读聊天、不读其他应用</span></div>" +
        "<div class='consent-row'><b>银行短信</b><span>开短信权限后，只读收到的那一条，取金额/商户/时间；不读历史短信、不读验证码，原文不上传</span></div>" +
          "<div class='consent-row'><b>第三方</b><span>截图识别会发给第三方视觉服务（DeepSeek / 火山方舟），仅传图像，不带你的账号信息</span></div>" +
          "<div class='consent-row'><b>你的权利</b><span>随时导出全部数据、随时注销并删除云端数据</span></div>" +
        "</div>" +
        "<button class='auth-submit' data-act='consentAgree'>我已阅读并同意</button>" +
        "<div class='consent-links'>" +
          "<a href='privacy.html' target='_blank'>隐私政策全文</a>" +
          "<span>·</span>" +
          "<a href='guide.html' target='_blank'>使用说明</a>" +
        "</div>" +
        "<div class='consent-note'>不同意就无法使用本应用（记账需要账号与云端同步）</div>" +
      "</div>";
    return true;
  }

  /* 哪些功能对这个账号开放：目前只有"吃修复"板块要白名单。
     后端 /feature/repair 判定，前端只负责藏起来——真正的闸在后端，改前端绕不过去。 */
  var _featureLoading = false;
  function loadFeatures() {
    if (!auth || !auth.token) { return; }
    _featureLoading = true;
    apiFetch("/feature/repair", {})
      .then(function (r) {
        _featureLoading = false;
        if (r.ok && r.body) {
          auth.canRepair = !!r.body.allowed;
          render();
        }
      })
      .catch(function () { _featureLoading = false; });
  }

  function render() {
    if (auth && auth.canRepair === undefined && !_featureLoading) loadFeatures();
    var r = parseHash();
    var app = document.getElementById("app");

    // 未同意隐私条款：只显示同意页，别的什么都不渲染
    if (!consentOK()) { renderConsent(); return; }

    /* 没登录就只有登录页：不渲染任何 tab、任何账本内容。
       数据本来就在本机 localStorage 里，不登录也没有"泄露"问题，
       但产品上要像钱往那样——账号是入口。 */
    if (!auth) {
      var showEnter = lastRoute !== "auth";
      lastRoute = "auth";
      app.className = "phone auth-mode";
      app.innerHTML = '<div class="view' + (showEnter ? " enter" : "") + '">' + viewAuth() + "</div>";
      if (showEnter) {
        var av = app.querySelector(".view");
        if (av) setTimeout(function () { av.classList.remove("enter"); }, 300);
      }
      return;
    }
    if (lastRoute === "auth") lastRoute = "";

    var body;
    if (r.view === "entry") body = viewEntry(r.params);
    else if (r.view === "stats") body = viewAssets();
    else if (r.view === "assets") body = viewAssets();
    else if (r.view === "holdings") body = viewHoldings();
    else if (r.view === "holdingnew") body = viewHoldingNew();
    else if (r.view === "holdingedit") body = viewHoldingEdit();
    else if (r.view === "plan") body = viewPlan();
    else if (r.view === "autorules") body = viewAutoRules();
    else if (r.view === "pick") body = viewPick();
    else if (r.view === "invest") body = viewInvest();
    else if (r.view === "compound") body = viewCompound();
    else if (r.view === "stock") body = viewStock(normCode(r.params.code || ""));
    else if (r.view === "wallet") body = viewWalletDetail(r.params);
    else if (r.view === "overview") body = viewOverview();
    else if (r.view === "wallets") body = viewWallets();
    else if (r.view === "tags") body = viewTags();
    else if (r.view === "search") body = viewSearch();
    else if (r.view === "decide") body = viewDecide();
    else if (r.view === "auto") body = viewAuto();
    // 2026-12-18 · F1 分红日历 / F2 分红进度（路由挂在 view 表里）
    else if (r.view === "dividendcal") body = viewDividendCal(r.params);
    else if (r.view === "divprogress") body = viewDivProgress(r.params);
    // 2026-12-19 · D1 收支日历 / B1 预算 / A5 周期记账
    else if (r.view === "calendar") body = viewCalendar(r.params);
    else if (r.view === "budget") body = viewBudget(r.params);
    else if (r.view === "recur") body = viewRecur(r.params);
    // 2026-12-19b · B3 存钱计划
    else if (r.view === "saving") body = viewSaving(r.params);
    // 2026-12-20b · B4 分期/借贷
    else if (r.view === "installment") body = viewInstallment(r.params);
    // 2026-12-27 · D3 自定义报表
    else if (r.view === "report") body = viewReport(r.params);
    else if (r.view === "config") body = viewConfig();
    else body = viewBook();

    // 离开自动识别页就停掉轮询，别在别的页面白跑请求
    /* 进「自动识别」页立刻拉一次待确认。

       以前这里只启动 8 秒轮询，首次进入什么都不拉——用户点通知跳转过来，
       看到的是一个空页面，以为没识别到，就退出去了，等 8 秒轮询到的时候人已经走了。
       这就是"点通知进来没东西"的真正原因。 */
    if (r.view === "auto") {
      startPendingPoll();
      setTimeout(function () { loadPendingRaw(); }, 0);
    } else {
      stopPendingPoll();
    }
    if (r.view === "decide") startDecidePoll(); else { stopDecidePoll(); stopCommentPoll(); }
    var _dId = Number(r.params && r.params.id || 0);
    if (r.view === "decide" && _dId) startCommentPoll(_dId); else if (!_dId) stopCommentPoll();

    var isEntry = r.view === "entry";
    // 持仓 / 财务全景是从「资产」进的二级页，底部 tab 仍高亮资产，避免全暗
    // 老链接 #/stats 也高亮「统计」所在的资产页
    var activeKey = (r.view === "stats" || r.view === "wallet" || r.view === "report") ? "assets"
      : (r.view === "invest" || r.view === "compound") ? "invest"
      : (r.view === "pick" || r.view === "holdings" || r.view === "holdingnew" || r.view === "holdingedit" ||
         r.view === "overview" || r.view === "stock" || r.view === "plan") ? "assets"
      : (r.view === "wallets" || r.view === "tags" || r.view === "config" || r.view === "autorules") ? "config"
      : r.view === "search" ? "book"
      : r.view;
    var tabs = isEntry
      ? ""
      : '<nav class="tabbar">' + TABS.map(function (t) {
          return '<a class="tab ' + (t.key === activeKey ? "on" : "") + '" href="' + t.href + '">' +
            '<span class="ic">' + iconSolid(t.ic) + "</span><span>" + t.name + "</span></a>";
        }).join("") + "</nav>";

    // ＋ 只留在账本页：分析页是看数据的地方，多个悬浮按钮会压住右侧金额
    var fab = (r.view === "book")
      ? '<a class="fab" href="#/entry" aria-label="记一笔">＋</a>'
      : "";

    app.className = "phone" + (isEntry ? " entry-page" : "");
    // 只有「换页」才播放入场动画；同页重绘（切分类/切账户）不重放，避免闪屏
    noteNav(r.view);
    var routeKey = r.view + (r.params.id || "");
    var isRouteChange = routeKey !== lastRoute;
    lastRoute = routeKey;
    var keepY = isRouteChange ? 0 : window.scrollY;
    app.innerHTML = '<div class="view' + (isRouteChange ? " enter" : "") + '">' + body + "</div>" + tabs + fab;
    if (!isRouteChange && keepY) window.scrollTo(0, keepY);
    // 动画只播一次：播完立刻摘掉 class，之后任何重建都不会重播（否则切分类时会整页闪）
    if (isRouteChange) {
      var v = app.querySelector(".view");
      if (v) setTimeout(function () { v.classList.remove("enter"); }, 300);
    }
    // 行情页自动轮询：换到别的页会把定时器停掉，不白跑请求
    startQuotePoll();
    // 进设置页顺手对一次云端，别的设备刚记的账才看得见
    if (r.view === "config") pullMergeIfNeeded();
    // 进持仓页顺手把股票索引拉到本地，等用户点搜索时就是 0 延迟
    if (r.view === "holdings" || r.view === "holdingnew") ensureStockIdx();
    /* 决策广场也要预取：在账本/资产页停留一秒后悄悄拉一次，
       等用户点「决策」时内容已经在内存里，不用等网络。 */
    if (auth && r.view !== "decide" && !decideState().loaded) {
      clearTimeout(window._dcPre);
      window._dcPre = setTimeout(function () {
        if (auth && !decideState().loading && !decideState().loaded) {
          loadDecideFeed(false, true);
        }
      }, 200);
    }
  }

  /* ================= 交互 ================= */

  var _toastEl = null, _toastTimer = null;
  /* 带动作的提示：用于「删除后可撤销」这类操作，停留时间更长，点按钮才执行 */
  function toast(msg, actionText, onAction, ms) {
    if (_toastEl) { _toastEl.remove(); _toastEl = null; }
    if (_toastTimer) { clearTimeout(_toastTimer); _toastTimer = null; }
    var el = document.createElement("div");
    el.className = "toast show";
    var span = document.createElement("span");
    span.textContent = typeof msg === "string" ? msg : errText(msg, "出错了，稍后再试");
    el.appendChild(span);
    if (actionText) {
      el.classList.add("has-action");
      var btn = document.createElement("button");
      btn.className = "toast-action";
      btn.textContent = actionText;
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        el.remove();
        if (_toastEl === el) _toastEl = null;
        if (_toastTimer) { clearTimeout(_toastTimer); _toastTimer = null; }
        if (typeof onAction === "function") onAction();
      });
      el.appendChild(btn);
    }
    document.body.appendChild(el);
    _toastEl = el;
    _toastTimer = setTimeout(function () {
      el.className = "toast" + (actionText ? " has-action" : "");
      _toastTimer = setTimeout(function () {
        el.remove();
        if (_toastEl === el) _toastEl = null;
      }, 220);
    }, actionText ? 5000 : (ms || 1200));
  }

  /* 多行内容用底部面板展示：alert 在手机上装不下、不能滚动、不能复制 */
  function reportSheet(title, sub, lines) {
    var old = document.querySelector(".sheet-mask");
    if (old) old.remove();
    var mask = document.createElement("div");
    mask.className = "sheet-mask";
    var sheet = document.createElement("div");
    sheet.className = "sheet";
    sheet.innerHTML =
      '<div class="sheet-grab"></div>' +
      "<h2></h2>" +
      '<div class="sheet-sub"></div>' +
      '<div class="sheet-list"></div>' +
      '<div class="sheet-acts">' +
        '<button class="btn-ghost" data-sheet="copy">复制</button>' +
        '<button class="btn-primary" data-sheet="close">知道了</button>' +
      "</div>";
    sheet.querySelector("h2").textContent = title;
    sheet.querySelector(".sheet-sub").textContent = sub || "";
    var list = sheet.querySelector(".sheet-list");
    (lines || []).forEach(function (x) {
      var row = document.createElement("div");
      row.textContent = x;
      list.appendChild(row);
    });
    function close() { mask.remove(); }
    mask.addEventListener("click", function (ev) { if (ev.target === mask) close(); });
    sheet.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-sheet]");
      if (!b) return;
      if (b.getAttribute("data-sheet") === "close") { close(); return; }
      var text = title + "\n" + (sub || "") + "\n" + (lines || []).join("\n");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast("已复制"); }, function () { toast("复制不了，长按文字选", null, null, 2600); });
      } else {
        toast("复制不了，长按文字选", null, null, 2600);
      }
    });
    mask.appendChild(sheet);
    document.body.appendChild(mask);
  }

  /* 连点月份按钮时把多次位移合并成一次渲染：
     否则第一次点击就把按钮节点换掉，后面的点击会落在已脱离文档的旧节点上而丢失 */
  var _monthQueue = 0, _monthTimer = null;
  function shiftMonth(delta) {
    _monthQueue += delta;
    if (_monthTimer) clearTimeout(_monthTimer);
    _monthTimer = setTimeout(function () {
      var d0 = _monthQueue;
      _monthQueue = 0;
      _monthTimer = null;
      if (!d0) return;
      var p = ui.month.split("-");
      var d = new Date(Number(p[0]), Number(p[1]) - 1 + d0, 1);
      ui.month = d.getFullYear() + "-" + pad(d.getMonth() + 1);
      render();
    }, 0);
  }

  /* 2026-12-19 · A1 金额表达式：2*3+0.5 → 6.5，非法返回 null */
  function evalExpression(s) {
    if (!s) return null;
    // 只允许数字、小数点、+-*/()
    if (!/^[0-9+\-*/().\s]+$/.test(s)) return null;
    try {
      var v = Function('"use strict"; return (' + s + ')')();
      if (typeof v !== 'number' || !isFinite(v) || v <= 0) return null;
      return Math.round(v * 100) / 100;
    } catch (e) { return null; }
  }

  /* 只重绘金额，不重建整页——按键时才不会闪、不会跳、不会丢焦点 */
  function paintAmount() {
    var el = document.querySelector(".amount-display .num");
    if (!el) return;
    if (!ui.draft) {
      el.textContent = "0.00";
      el.className = "num placeholder";
      return;
    }
    // 2026-12-19 · A1：含运算符时显示「表达式 = 结果」，非法红框
    if (/[+\-*/]/.test(ui.draft)) {
      var v = evalExpression(ui.draft);
      if (v !== null) {
        el.textContent = ui.draft + " = " + money(Math.round(v * 100));
        el.className = "num";
      } else {
        el.textContent = ui.draft + " = ?";
        el.className = "num invalid";   // 非法红框
      }
      return;
    }
    el.textContent = money(Math.round(parseFloat(ui.draft || "0") * 100));
    el.className = "num";
  }

  function keyInput(k) {
    // 2026-12-19 · A1：4 个运算符键（表达式模式）
    if (k === "op+" || k === "op-" || k === "op*" || k === "op/") {
      ui.draft += k.slice(2);   // op+ → +, op- → -, op* → *, op/ → /
      paintAmount();
      return;
    }
    if (k === "⌫") {
      ui.draft = ui.draft.slice(0, -1);
    } else if (k === "清空") {
      ui.draft = "";
    } else if (k === "00") {
      if (ui.draft && ui.draft.indexOf(".") < 0) ui.draft += "00";
    } else if (k === ".") {
      if (ui.draft.indexOf(".") < 0) ui.draft = (ui.draft || "0") + ".";
    } else {
      // 表达式模式下（含运算符），长度放开到 20 位
      var isExpr = /[+\-*/]/.test(ui.draft || "");
      var dot = ui.draft.indexOf(".");
      if (!isExpr) {
        if (dot >= 0 && ui.draft.length - dot > 2) return;   // 小数最多两位
        if (ui.draft.length >= 9) return;                     // 整数位上限
      } else {
        if (ui.draft.length >= 20) return;
      }
      if (ui.draft === "0") ui.draft = k;
      else ui.draft += k;
    }
    paintAmount();
  }

  function saveEntry(editingId, stayHere) {
    // 2026-12-19 · A1：如果 draft 是表达式（含运算符），先 eval 再存
    var cents;
    if (/[+\-*/]/.test(ui.draft || "")) {
      var v = evalExpression(ui.draft);
      if (v === null) { toast("金额表达式不对"); return; }
      cents = Math.round(v * 100);
    } else {
      cents = Math.round(parseFloat(ui.draft || "0") * 100);
    }
    var val = cents;
    if (!val || val <= 0) { toast("先输入金额"); return; }
    if (ui.flow === "move" && ui.walletId === ui.toWalletId) { toast("转出转入不能一样"); return; }

    var payload = {
      flow: ui.flow,
      cents: val,
      tagId: ui.flow === "move" ? (db.tags[0] ? db.tags[0].id : "t_misc") : ui.tagId,
      walletId: ui.walletId,
      toWalletId: ui.flow === "move" ? ui.toWalletId : undefined,
      day: ui.day,
      memo: ui.memo
    };
    // 只有新建才写 origin；编辑保留原值（否则 csv 导入的「导入」标记会被洗掉）
    if (!editingId) payload.origin = "manual";

    // 2026-12-20b · A9 可报销开关
    if (ui.flow === "out" && ui.claimOn) {
      payload.claim = { on: true, status: ui.claimStatus === "paid" ? "paid" : "pending" };
    } else {
      // 老 entry 可能没 claim；关掉就把 claim 设为 null（避免脏数据）
      payload.claim = null;
    }
    // 2026-12-20b · A10 优惠/原价
    var origCents = parseFloat(ui.origCents || "0");
    if (ui.flow === "out" && origCents > 0 && !isNaN(origCents)) {
      payload.origCents = Math.round(origCents * 100);
    } else {
      payload.origCents = null;
    }
    // 2026-12-20b · A10 转账手续费
    var feeCents = parseFloat(ui.fee || "0");
    if (ui.flow === "move" && feeCents > 0 && !isNaN(feeCents)) {
      payload.fee = Math.round(feeCents * 100);
    } else {
      payload.fee = null;
    }

    if (editingId) {
      db.entries = db.entries.map(function (e) {
        return e.id === editingId ? Object.assign({}, e, payload) : e;
      });
      toast("已保存");
    } else {
      payload.id = uid("e");
      payload.at = Date.now();
      db.entries.unshift(payload);
      toast("记下了");
    }
    vibrate(8);   // 2026-12-18 · Android 触感反馈
    save();

    /* 「再记」：留在记账页继续下一笔。
       分类 / 账户 / 日期都不动（连着记同类很常见），只清金额和备注。 */
    if (stayHere) {
      ui.draft = "";
      ui.memo = "";
      var memoInput = document.querySelector('[data-act="setMemo"]');
      if (memoInput) memoInput.value = "";
      paintAmount();
      toast("已记下，接着记下一笔", null, null, 1600);
      return;
    }

    // 记到了别的月份时，把账本跳到那个月，否则用户会以为没记上
    var savedMonth = String(payload.day).slice(0, 7);
    var monthChanged = savedMonth !== ui.month;
    if (monthChanged) ui.month = savedMonth;
    resetEntryForm();
    location.hash = "#/book";
    if (monthChanged) {
      toast("已记到 " + savedMonth.slice(0, 4) + " 年 " + Number(savedMonth.slice(5)) + " 月");
    }
  }

  /* 补记昨天/前天的账：一键把日期挪过去，不用打开原生日历 */
  function setDayOffset(offset) {
    var d = new Date();
    d.setDate(d.getDate() - offset);
    ui.day = ymd(d);
    render();
  }

  /* 离开记账页时把表单恢复默认，下次进来是干净的一笔（否则会沿用上次的收入/账户/日期） */
  function resetEntryForm() {
    ui.draft = "";
    ui.memo = "";
    ui.day = ymd(new Date());
    ui.flow = "out";
    var f = db.tags.filter(function (t) { return t.flow === "out"; })[0] || db.tags[0];
    ui.tagId = f ? f.id : "t_food";
    // 账户可能被用户删过，不能写死 id
    var ws = db.wallets || [];
    ui.walletId = ws[0] ? ws[0].id : "w_pay";
    ui.toWalletId = ws[1] ? ws[1].id : (ws[0] ? ws[0].id : "w_bank");
    ui._loaded = false;
  }

  /* ---------- 应用内确认弹层 ----------
     原生 confirm() 在安卓 WebView 里可能根本不弹（没设 WebChromeClient 时直接返回 false），
     表现就是"点了没反应、怎么删都删不掉"。所以确认一律走这个弹层：
     askConfirm 异步回调 onOK；confirmApp 供 "if (!confirmApp(...)) return;" 这种同步写法用，
     它永远返回 false（让调用处先 return），用户点「确定」后再回调。 */
  function askConfirm(opts) {
    closeConfirm();
    var o = opts || {};
    var wrap = document.createElement("div");
    wrap.id = "sz-confirm";
    wrap.className = "cf-mask";
    wrap.innerHTML =
      '<div class="cf-box">' +
        '<div class="cf-title">' + esc(o.title || "确认") + "</div>" +
        (o.body ? '<div class="cf-body">' + esc(o.body) + "</div>" : "") +
        '<div class="cf-acts">' +
          '<button class="cf-btn" data-cf="0">' + esc(o.cancel || "取消") + "</button>" +
          '<button class="cf-btn ' + (o.danger ? "danger" : "ok") + '" data-cf="1">' +
            esc(o.ok || "确定") + "</button>" +
        "</div>" +
      "</div>";
    document.body.appendChild(wrap);
    wrap.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-cf]");
      if (!b) { if (ev.target === wrap) closeConfirm(); return; }
      var yes = b.getAttribute("data-cf") === "1";
      closeConfirm();
      if (yes && typeof o.onOK === "function") {
        try { o.onOK(); } catch (e) {}
      }
    });
  }

  function closeConfirm() {
    var d = document.getElementById("sz-confirm");
    if (d && d.parentNode) d.parentNode.removeChild(d);
  }

  function confirmApp(title, body, okText, onOK, danger) {
    askConfirm({ title: title, body: body, ok: okText || "确定", danger: !!danger, onOK: onOK });
    return false;   // 一律先拦下，等用户点「确定」再做事
  }

  /* 换页就收掉，避免切走了弹层还盖在上面 */
  window.addEventListener("hashchange", function () { closeConfirm(); });

  function deleteEntry(id) {
    var gone = db.entries.filter(function (e) { return e.id === id; })[0];
    if (!gone) return;
    askConfirm({
      title: "删除这笔记录？",
      body: [gone.day, cash(gone.cents), gone.memo || ""].filter(Boolean).join(" · "),
      ok: "删除", danger: true,
      onOK: function () {
        db.entries = db.entries.filter(function (e) { return e.id !== id; });
        save();
        location.hash = "#/book";
        // 删错了能救回来：5 秒内点「撤销」原样放回
        toast("已删除", "撤销", function () {
          db.entries.push(gone);
          save();
          render();
          toast("已恢复");
        });
      }
    });
  }

  function exportData() {
    var blob = new Blob([JSON.stringify(db, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "长流备份-" + ymd(new Date()) + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  /* ================= 备份恢复 =================
     能导出不能导入 = 备份没有意义。这里做完整还原：
     先校验结构，再让用户确认覆盖，最后整份替换。 */

  function importJson() {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (input.parentNode) input.parentNode.removeChild(input);
      if (!file) return;
      var reader = new FileReader();
      reader.onerror = function () { toast("文件读取失败"); };
      reader.onload = function () {
        var raw = null;
        try { raw = JSON.parse(String(reader.result || "null")); } catch (e) { raw = null; }
        if (!raw || !Array.isArray(raw.entries)) {
          reportSheet(
            "这个文件不是长流的备份",
            "备份文件里必须有 entries 数组。请选「导出备份」下载的那个 .json 文件。",
            ["选中的文件：解析" + (raw ? "成功，但没有 entries 数组" : "失败，不是合法 JSON"),
             "从别的记账软件导出的数据，可以走「导入 CSV」"]
          );
          return;
        }
        var n = raw.entries.length;
        var nw = Array.isArray(raw.wallets) ? raw.wallets.length : 0;
        var nt = Array.isArray(raw.tags) ? raw.tags.length : 0;
        var nh = Array.isArray(raw.holdings) ? raw.holdings.length : 0;
        var msg = "将用备份覆盖当前数据：\n\n" +
          "备份里有 " + n + " 条记录、" + nw + " 个账户、" + nt + " 个分类" +
          (nh ? "、" + nh + " 只持仓" : "") + "\n" +
          "当前有 " + db.entries.length + " 条记录\n\n" +
          "覆盖后当前数据无法找回，继续？";
        askConfirm({
          title: "用备份覆盖当前数据？",
          body: msg,
          ok: "覆盖", danger: true,
          onOK: function () {
            db = {
              wallets: raw.wallets && raw.wallets.length ? raw.wallets : DEFAULTS.wallets.slice(),
              tags: mergeTags(raw.tags),
              entries: raw.entries,
              holdings: Array.isArray(raw.holdings) ? raw.holdings : []
            };
            save();
            render();
            toast("已恢复 " + n + " 条记录");
          }
        });
      };
      reader.readAsText(file, "UTF-8");
    });
    input.click();
  }

  /* ================= CSV 导入 / 导出 =================
     导出的列固定为 日期,方向,金额,分类,账户,备注（金额单位元，两位小数）。
     导入按表头别名识别列，逐行校验，失败的行集中报出来，不静默丢。 */

  /* 列名映射。后几组是微信/支付宝导出账单的原始列名——
     直接导官方账单就能认，不用先改模板。 */
  var CSV_HEAD = {
    day: ["日期", "date", "day", "时间", "交易时间", "交易创建时间", "付款时间", "创建时间"],
    flow: ["方向", "flow", "type", "收支", "类型", "收/支", "收／支", "收支类型"],
    cents: ["金额", "amount", "money", "金额(元)", "金额（元）", "交易金额", "发生金额", "金额(元)"],
    tag: ["分类", "category", "tag", "类别", "标签", "交易分类", "交易类型"],
    wallet: ["账户", "account", "wallet", "支付方式", "账户(卡)", "收/付款方式", "付款方式", "资金渠道"],
    merchant: ["交易对方", "对方", "商户", "收款方", "商家", "对方账号"],
    memo: ["备注", "memo", "note", "remark", "说明", "商品", "商品说明"]
  };

  /* 微信/支付宝的导出文件前面有十几行说明，表头不在第一行。
     扫前 40 行，找同时出现「日期/时间」和「金额」的那一行当表头。 */
  function findHeaderRow(rows) {
    var limit = Math.min(rows.length, 40);
    for (var i = 0; i < limit; i++) {
      var joined = (rows[i] || []).join(",");
      if (/(日期|时间)/.test(joined) && /金额/.test(joined)) return i;
    }
    return 0;
  }

  var TAG_ALIAS = {
    "餐饮": "t_food", "伙食": "t_food", "外卖": "t_food", "吃": "t_food",
    "交通": "t_car", "车费": "t_car", "打车": "t_car",
    "日用": "t_buy", "网购": "t_buy",
    "房租": "t_home", "住房": "t_home", "居住": "t_home", "水电": "t_home",
    "娱乐": "t_fun", "电影": "t_fun", "游戏": "t_fun",
    "医疗": "t_med", "药": "t_med", "健康": "t_med",
    "教育": "t_study", "课程": "t_study",
    "其他": "t_misc", "其它": "t_misc", "杂费": "t_misc",
    "薪水": "t_pay", "薪资": "t_pay",
    "分红": "t_div", "利息": "t_int",
    "兼职": "t_side", "红包": "t_gift", "礼金": "t_gift"
  };

  var WALLET_ALIAS = {
    "微信": "w_pay", "微信支付": "w_pay", "支付宝": "w_pay", "花呗": "w_pay", "零钱通": "w_pay",
    "钱包": "w_cash", "零钱": "w_cash",
    "银行": "w_bank", "银行卡": "w_bank", "信用卡": "w_bank", "借记卡": "w_bank",
    "股票": "w_fund", "基金": "w_fund", "证券": "w_fund", "投资": "w_fund"
  };

  function csvCell(v) {
    var s = String(v == null ? "" : v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function flowName(f) {
    return f === "in" ? "收入" : f === "move" ? "转账" : "支出";
  }

  function exportCsv() {
    if (!db.entries.length) { toast("还没有记录"); return; }
    var rows = db.entries.slice().sort(function (a, b) {
      if (a.day !== b.day) return a.day < b.day ? -1 : 1;
      return (a.at || 0) - (b.at || 0);
    });
    var lines = [["日期", "方向", "金额", "分类", "账户", "备注"]];
    rows.forEach(function (e) {
      var t = tagById(e.tagId);
      var w = walletById(e.walletId);
      var acc = w.name;
      if (e.flow === "move") acc = w.name + "→" + walletById(e.toWalletId).name;
      lines.push([e.day, flowName(e.flow), (e.cents / 100).toFixed(2), t.name, acc, e.memo || ""]);
    });
    var text = "\uFEFF" + lines.map(function (r) {
      return r.map(csvCell).join(",");
    }).join("\r\n");
    var blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "长流_" + ymd(new Date()).replace(/-/g, "") + ".csv";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast("已导出 " + db.entries.length + " 条");
  }

  /* 逐字符解析，支持引号包裹的逗号、换行和转义引号 */
  function parseCsvText(text) {
    var rows = [], row = [], cell = "", inQuote = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (inQuote) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') { cell += '"'; i++; }
          else inQuote = false;
        } else cell += ch;
      } else if (ch === '"') inQuote = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\r") { /* 等 \n */ }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) {
      return r.some(function (c) { return String(c).trim() !== ""; });
    });
  }

  function mapHeader(row) {
    var idx = {};
    row.forEach(function (h, i) {
      var name = String(h || "").replace(/^\uFEFF/, "").trim().toLowerCase();
      Object.keys(CSV_HEAD).forEach(function (k) {
        if (idx[k] != null) return;
        for (var j = 0; j < CSV_HEAD[k].length; j++) {
          if (CSV_HEAD[k][j].toLowerCase() === name) { idx[k] = i; return; }
        }
      });
    });
    return idx;
  }

  function normDay(raw) {
    // 允许带时间：「2026-10-01 12:31:05」「2026/10/1」「2026年10月1日」都认
    var m = /(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/.exec(String(raw || "").trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return y + "-" + pad(mo) + "-" + pad(d);
  }

  function normCents(raw) {
    var t = String(raw || "").replace(/[¥￥,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    var v = parseFloat(t);
    if (!isFinite(v) || v <= 0) return null;
    return Math.round(v * 100);
  }

  function normFlow(raw) {
    var t = String(raw || "").trim().toLowerCase();
    if (/支出|expense|out|pay|花/.test(t)) return "out";
    if (/收入|income|^in$|收/.test(t)) return "in";
    if (/转账|transfer|move|转/.test(t)) return "move";
    return null;
  }

  function matchTag(name) {
    var n = String(name || "").trim();
    if (!n) return null;
    var exact = db.tags.filter(function (t) { return t.name === n; })[0];
    if (exact) return exact;
    if (TAG_ALIAS[n]) {
      var hit = db.tags.filter(function (t) { return t.id === TAG_ALIAS[n]; })[0];
      if (hit) return hit;
    }
    // 再退一步：按关键词模糊认（"餐饮美食"→吃饭，"超市"→购物）
    var KEYS = [
      ["t_food", /餐|饭|吃|外卖|food/i],
      ["t_car", /交通|地铁|公交|打车|车费|油|car|taxi/i],
      ["t_buy", /购物|网购|日用|超市|买|buy|shop/i],
      ["t_home", /房租|住房|物业|水电|租金|home|rent/i],
      ["t_fun", /娱乐|电影|游戏|玩|fun|movie/i],
      ["t_med", /医|药|看病|体检|med/i],
      ["t_study", /学习|教育|课程|书|study|book/i],
      ["t_misc", /其他|其它|杂|misc/i],
      ["t_pay", /工资|薪|salary|payroll/i],
      ["t_div", /股息|分红|dividend/i],
      ["t_int", /利息|interest/i],
      ["t_side", /外快|兼职|side/i],
      ["t_gift", /红包|礼|gift/i]
    ];
    for (var i = 0; i < KEYS.length; i++) {
      if (KEYS[i][1].test(n)) {
        var t2 = db.tags.filter(function (t) { return t.id === KEYS[i][0]; })[0];
        if (t2) return t2;
      }
    }
    return null;
  }

  function matchWallet(name) {
    var n = String(name || "").trim();
    if (!n) return null;
    var exact = db.wallets.filter(function (w) { return w.name === n; })[0];
    if (exact) return exact;
    if (WALLET_ALIAS[n]) {
      var hit = db.wallets.filter(function (w) { return w.id === WALLET_ALIAS[n]; })[0];
      if (hit) return hit;
    }
    // "招商银行""工行卡"这类具体银行名，按关键词归到储蓄卡
    var KEYS = [
      ["w_cash", /现金|现钞|钱包/],
      ["w_pay", /微信|支付宝|花呗|零钱通|pay|alipay/i],
      ["w_bank", /银行|卡|储蓄|信用|bank/i],
      ["w_fund", /股票|基金|证券|投资|fund|stock/i]
    ];
    for (var i = 0; i < KEYS.length; i++) {
      if (KEYS[i][1].test(n)) {
        var w2 = db.wallets.filter(function (w) { return w.id === KEYS[i][0]; })[0];
        if (w2) return w2;
      }
    }
    return null;
  }

  /* ================= A8 · 微信/支付宝账单 CSV 导入（2026-12-20） =================
     微信列：交易时间 / 交易类型 / 交易对方 / 商品 / 收/支 / 金额(元) / 支付方式 / 当前状态 / 交易单号
     支付宝列：交易创建时间 / 交易对方 / 商品说明 / 金额 / 收/支 / 交易状态 / 交易订单号
     注意 CSV 前面有一堆「---」说明行先剥掉 */
  function loadImportedBillIds() {
    try { return JSON.parse(localStorage.getItem("bill_imported_v1") || "[]"); } catch (e) { return []; }
  }
  function saveImportedBillIds(l) { localStorage.setItem("bill_imported_v1", JSON.stringify(l)); }

  // 剥 BOM / 说明行（「---」之前） / 表头
  function stripBillHeader(text) {
    var lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
    // 找第一行「---」之后的第一行
    var start = 0;
    for (var i = 0; i < lines.length; i++) {
      if (/^-+$/.test(lines[i].trim())) { start = i + 1; break; }
    }
    // start 之后第一行是表头，第二行起是数据
    // 但有时表头在 --- 之前，或 --- 之后隔几行才有表头
    // 直接找到含「交易时间」或「交易创建时间」或「收/支」的行
    var hdrIdx = -1;
    for (var j = start; j < Math.min(lines.length, start + 20); j++) {
      if (lines[j].indexOf("收/支") >= 0 || lines[j].indexOf("收 支") >= 0) {
        hdrIdx = j; break;
      }
    }
    if (hdrIdx < 0) return { header: [], rows: [] };
    var header = parseCsvLine(lines[hdrIdx]);
    var rows = [];
    for (var k = hdrIdx + 1; k < lines.length; k++) {
      var ln = lines[k].trim();
      if (!ln) continue;
      if (/^-+$/.test(ln)) break;  // 尾部「---」说明
      rows.push(parseCsvLine(lines[k]));
    }
    return { header: header, rows: rows };
  }

  // 单行 CSV 解析（引号包裹的逗号）
  function parseCsvLine(line) {
    var out = []; var cur = ""; var inQ = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (inQ) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') inQ = false;
        else cur += c;
      } else {
        if (c === '"') inQ = true;
        else if (c === ",") { out.push(cur.trim()); cur = ""; }
        else cur += c;
      }
    }
    out.push(cur.trim());
    return out;
  }

  // 「¥ 12.50」→ 1250 分；「12.50」→ 1250 分
  function parseYuan(s) {
    if (!s) return 0;
    var m = String(s).replace(/[¥\s,]/g, "");
    var v = parseFloat(m);
    if (isNaN(v)) return 0;
    return Math.round(v * 100);
  }

  // 按「商品/交易对方」关键词猜分类
  function guessTag(text) {
    var t = String(text || "");
    var rules = [
      ["t_food", /餐饮|美食|美团|饿了么|外卖|肯德基|麦当劳|星巴克|瑞幸|咖啡|烧烤|火锅|面|饭|菜|零食|便利店|7-11|全家/i],
      ["t_transport", /打车|滴滴|地铁|公交|高铁|火车票|飞机|航空|加油|停车|etc|高速|租车|共享单车|哈啰/i],
      ["t_shop", /淘宝|京东|拼多多|天猫|唯品会|苏宁|亚马逊|小米|华为|苹果|专卖店|商场/i],
      ["t_fun", /电影|美团|ktv|演唱会|live|bar|酒吧|游戏|steam|腾讯视频|爱奇艺|优酷|bilibili|抖音/i],
      ["t_medical", /医院|药|诊所|挂号|体检|牙科|眼科|药店/i],
      ["t_home", /房租|水电|燃气|物业|宽带|电费|水费|煤气|暖气/i],
      ["t_school", /学费|培训|课程|书|文具|考试|报名/i],
      ["t_invest", /基金|股票|证券|理财|基金定投|股票买入|证券买入/i]
    ];
    for (var i = 0; i < rules.length; i++) {
      if (rules[i][1].test(t)) {
        var tag = db.tags.filter(function (x) { return x.id === rules[i][0]; })[0];
        if (tag) return tag;
      }
    }
    return null;
  }

  /* ================= A6 · 语音记账（2026-12-27） =================
     用 Web Speech API 把「早饭 12」变成金额 + 备注 + 分类。
     不支持 / 没权限就藏按钮，不弹任何提示；识别失败只 toast 一句。 */
  function parseVoiceText(text) {
    var raw = String(text || "").trim();
    if (!raw) return null;
    var nums = raw.match(/\d+(?:\.\d{1,2})?/g);
    var cents = 0;
    if (nums && nums.length) {
      var v = parseFloat(nums[nums.length - 1]);
      if (isFinite(v) && v > 0) cents = Math.round(v * 100);
    }
    var words = raw
      .replace(/[0-9.]+/g, " ")
      .replace(/元|块钱|块|毛|角|整|一共|总共|花了|花|付了|付|消费|支付|买了|买|大概|大约|没花|钱/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return { cents: cents, words: words, raw: raw };
  }

  function startVoiceEntry() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { ui.voiceOff = true; render(); return; }
    if (ui._voiceRec) {                      // 再点一次 = 停
      try { ui._voiceRec.stop(); } catch (e) {}
      return;
    }
    var rec = new SR();
    rec.lang = "zh-CN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    ui._voiceRec = rec;
    rec.onresult = function (ev) {
      var txt = "";
      try {
        txt = (ev.results && ev.results[0] && ev.results[0][0] &&
          ev.results[0][0].transcript) || "";
      } catch (e) {}
      var r = parseVoiceText(txt);
      if (!r) { toast("没听清"); return; }
      var tag = guessTag(r.words || txt);
      // 既没金额也没认出分类，别把一句废话填进备注
      if (!r.cents && !tag) { toast("没听清"); return; }
      if (r.cents > 0) ui.draft = (r.cents / 100).toFixed(2);
      if (r.words) ui.memo = r.words;
      if (tag) { ui.tagId = tag.id; ui.flow = tag.flow; }
      toast(txt ? "听到「" + txt + "」，看一眼再记下" : "没听清");
      render();
    };
    rec.onerror = function (ev) {
      ui._voiceRec = null;
      var err = (ev && ev.error) || "";
      // 没权限 / 服务不可用：藏掉按钮，不打扰
      if (err === "not-allowed" || err === "service-not-allowed") {
        ui.voiceOff = true;
        render();
        return;
      }
      if (err === "no-speech" || err === "audio-capture") toast("没听清");
    };
    rec.onend = function () { ui._voiceRec = null; };
    try {
      rec.start();
      toast("说吧，比如「早饭 12」");
    } catch (e) {
      ui._voiceRec = null;
      ui.voiceOff = true;
      render();
    }
  }

  function importBillCsv() {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (input.parentNode) input.parentNode.removeChild(input);
      if (!file) return;
      var reader = new FileReader();
      reader.onerror = function () { toast("文件读取失败"); };
      reader.onload = function () {
        var text = String(reader.result || "");
        if (text.indexOf("\uFFFD") >= 0 || text.indexOf("\uFFFD") >= 0) {
          var r2 = new FileReader();
          r2.onload = function () { doImportBillCsv(String(r2.result || "")); };
          r2.readAsText(file, "GBK");
          return;
        }
        doImportBillCsv(text);
      };
      reader.readAsText(file, "UTF-8");
    });
    input.click();
  }

  function doImportBillCsv(text) {
    var parsed = stripBillHeader(text);
    if (!parsed.rows.length) {
      reportSheet(
        "没找到账单数据",
        "这个 CSV 不像微信/支付宝账单（没找到「收/支」列）。",
        ["识别到的表头：" + (parsed.header || []).join(" | "),
         "微信导出：钱包 → 账单 → 右上角「...」→ 导出账单",
         "支付宝导出：我的 → 账单 → 右上角「...」→ 开具交易流水证明"]
      );
      return;
    }
    // 找列索引
    var hdr = parsed.header;
    function colIdx(names) {
      for (var i = 0; i < hdr.length; i++) {
        for (var j = 0; j < names.length; j++) {
          if (hdr[i].indexOf(names[j]) >= 0) return i;
        }
      }
      return -1;
    }
    var iTime = colIdx(["交易时间", "交易创建时间"]);
    var iPeer = colIdx(["交易对方"]);
    var iItem = colIdx(["商品", "商品说明"]);
    var iFlow = colIdx(["收/支"]);
    var iCents = colIdx(["金额(元)", "金额"]);
    var iId = colIdx(["交易单号", "交易订单号"]);

    if (iTime < 0 || iFlow < 0 || iCents < 0) {
      reportSheet(
        "表头不全",
        "至少需要「交易时间」「收/支」「金额」三列",
        ["识别到的表头：" + hdr.join(" | ")]
      );
      return;
    }

    // 已导入过的单号（去重）
    var seen = loadImportedBillIds();
    var seenMap = {};
    seen.forEach(function (id) { seenMap[id] = 1; });

    // 默认分类（用户挑）：默认第一个 out 分类
    var defaultTag = db.tags.filter(function (t) { return t.flow === "out"; })[0] || db.tags[0];

    var added = 0, skipped = 0;
    var nowTs = Date.now();
    parsed.rows.forEach(function (r) {
      var flow = (r[iFlow] || "").trim();
      var id = (r[iId] || "").trim();
      if (!flow || flow === "不计收支" || flow === "中性") return;
      if (id && seenMap[id]) { skipped++; return; }
      var timeStr = (r[iTime] || "").trim();
      // 微信: 2026-12-19 14:30:00 → 2026-12-19
      // 支付宝: 2026-12-19 14:30 → 2026-12-19
      var day = timeStr.slice(0, 10);
      if (!day || day.length < 10) return;
      var cents = parseYuan(r[iCents]);
      if (!cents) return;
      var isIn = flow === "收入";
      var itemTxt = (r[iItem] || "") + " " + (r[iPeer] || "");
      var guessed = guessTag(itemTxt);
      var tag = guessed || defaultTag;
      var entry = {
        id: "e_" + nowTs.toString(36) + "_" + added.toString(36) + (id ? "_" + id : ""),
        flow: isIn ? "in" : "out",
        tagId: tag.id,
        walletId: db.wallets[0] ? db.wallets[0].id : "w_pay",
        cents: isIn ? cents : -cents,
        memo: (r[iItem] || "").trim() + (id ? " [" + id + "]" : ""),
        day: day,
        at: nowTs
      };
      db.entries.unshift(entry);
      added++;
      if (id) seenMap[id] = 1;
    });

    // 写回 seen
    saveImportedBillIds(Object.keys(seenMap));
    save();

    reportSheet(
      "导入完成",
      "新增 " + added + " 条，跳过已导入 " + skipped + " 条",
      ["按交易单号去重：下次导同一份不会重复",
       "分类按商品关键词猜（美团→餐饮、滴滴→打车等），猜不出用「" + (defaultTag ? defaultTag.name : "默认") + "」",
       "不满意的在账单页改分类就行"]
    );
    render();
  }

  function importCsv() {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (input.parentNode) input.parentNode.removeChild(input);
      if (!file) return;
      var reader = new FileReader();
      reader.onerror = function () { toast("文件读取失败"); };
      reader.onload = function () {
        var text = String(reader.result || "");
        if (text.indexOf("\uFFFD") >= 0) {
          // Excel 存的 ANSI CSV 按 UTF-8 读会出乱码，改用 GBK 再读一次
          var r2 = new FileReader();
          r2.onerror = function () { toast("文件读取失败"); };
          r2.onload = function () { doImportCsv(String(r2.result || "")); };
          r2.readAsText(file, "GBK");
          return;
        }
        doImportCsv(text);
      };
      reader.readAsText(file, "UTF-8");
    });
    input.click();
  }

  function doImportCsv(text) {
    var rows = parseCsvText(String(text || "").replace(/^\uFEFF/, ""));
    if (rows.length < 2) { toast("这个文件里只有表头，没有数据行", null, null, 2600); return; }

    var hdr = findHeaderRow(rows);
    var cols = mapHeader(rows[hdr] || []);
    var missing = [];
    if (cols.day == null) missing.push("日期");
    if (cols.cents == null) missing.push("金额");
    if (missing.length) {
      reportSheet(
        "表头少了必需的列",
        "至少要有「日期」和「金额」两列；方向、分类、账户、备注是可选的。",
        ["这次没找到：" + missing.join("、"),
         "识别到的表头：" + (rows[hdr] || []).join(" | "),
         "可以直接用「导出 CSV」下载的模板改，表头就是标准写法。"]
      );
      return;
    }

    var tagOut = db.tags.filter(function (t) { return t.flow === "out"; })[0] || db.tags[0];
    var tagIn = db.tags.filter(function (t) { return t.flow === "in"; })[0] || db.tags[0];
    var valid = [];
    var errors = [];

    for (var i = hdr + 1; i < rows.length; i++) {
      var r = rows[i];
      var lineNo = i + 1;
      var cellAt = function (k) { return cols[k] == null ? "" : String(r[cols[k]] || "").trim(); };

      // 账单里的说明行（标题、汇总、分隔线、空行）不是脏数据，静默跳过
      var nonEmpty = r.filter(function (c) { return String(c || "").trim(); }).length;
      if (nonEmpty < 2) continue;
      if (!cellAt("day")) continue;

      var day = normDay(cellAt("day"));
      if (!day) { errors.push("第 " + lineNo + " 行 · 日期：" + (cellAt("day") || "空") + " 认不出"); continue; }

      var cents = normCents(cellAt("cents"));
      if (cents == null) { errors.push("第 " + lineNo + " 行 · 金额：" + (cellAt("cents") || "空") + " 不是正数"); continue; }

      var flow = "out";
      var rawFlow = cellAt("flow");
      if (rawFlow) {
        flow = normFlow(rawFlow);
        if (!flow) { errors.push("第 " + lineNo + " 行 · 方向：" + rawFlow + " 不认识"); continue; }
      }

      var tag = null, wallet = null, toWallet = null;

      if (flow === "move") {
        var parts = cellAt("wallet").split(/→|->|＞|>/).map(function (x) { return x.trim(); });
        wallet = matchWallet(parts[0]);
        toWallet = matchWallet(parts[1]);
        if (!wallet) { errors.push("第 " + lineNo + " 行 · 账户：" + (parts[0] || "空") + " 对不上"); continue; }
        if (!toWallet) { errors.push("第 " + lineNo + " 行 · 账户：转账要写成「转出→转入」"); continue; }
        tag = tagOut;
      } else {
        var rawTag = cellAt("tag");
        tag = rawTag ? matchTag(rawTag) : null;
        /* 账单自带的分类常常认不出来——微信那列是「交易类型」（商户消费/转账/红包），
           不是消费分类。认不出就用商户名走智能分类，最后才落默认分类。 */
        if (!tag) {
          var mName = cellAt("merchant") || cellAt("memo");
          if (mName && window.SZAuto) {
            var g = window.SZAuto.guessTag(mName, flow, cents, 12, db.autoRules || {});
            tag = db.tags.filter(function (t) { return t.id === g.tagId; })[0] || null;
          }
        }
        if (!tag) tag = flow === "in" ? tagIn : tagOut;
        if (tag.flow !== flow) tag = flow === "in" ? tagIn : tagOut;

        var rawW = cellAt("wallet");
        wallet = rawW ? matchWallet(rawW) : db.wallets[0];
        if (!wallet) { errors.push("第 " + lineNo + " 行 · 账户：" + rawW + " 对不上"); continue; }
      }

      valid.push({
        flow: flow, cents: cents, tagId: tag.id,
        walletId: wallet.id, toWalletId: toWallet ? toWallet.id : undefined,
        day: day, memo: cellAt("merchant") || cellAt("memo")
      });
    }

    if (!valid.length) {
      reportSheet("没有可导入的行", "文件读到了，但一行都没能识别。",
        errors.length ? errors.slice(0, 200) : ["文件里只有表头。"]);
      return;
    }

    // 重复判定：日期 + 金额(分) + 备注 完全相同
    var seen = {};
    db.entries.forEach(function (e) { seen[e.day + "|" + e.cents + "|" + (e.memo || "")] = 1; });
    var dup = 0;
    var fresh = [];
    valid.forEach(function (v) {
      var k = v.day + "|" + v.cents + "|" + v.memo;
      if (seen[k]) { dup++; return; }
      seen[k] = 1;
      fresh.push(v);
    });

    var msg = "将导入 " + valid.length + " 条记录，其中 " + dup + " 条与现有记录重复" +
      (dup ? "（重复的会跳过，实际写入 " + fresh.length + " 条）" : "") + "。";
    if (errors.length) msg += "\n另有 " + errors.length + " 行解析失败，导入后会列出。";

    if (!fresh.length) {
      reportSheet("这些记录之前都导过了",
        "全部 " + dup + " 条与现有记录重复，不会重复写入。",
        errors.length ? ["解析失败 " + errors.length + " 行："].concat(errors.slice(0, 200)) : ["没有需要新增的记录。"]);
      return;
    }
    askConfirm({
      title: "导入 " + fresh.length + " 条记录？",
      body: msg,
      ok: "导入",
      onOK: function () {
        var now = Date.now();
        fresh.forEach(function (v, i) {
          db.entries.push({
            id: uid("e"), flow: v.flow, cents: v.cents, tagId: v.tagId,
            walletId: v.walletId, toWalletId: v.toWalletId,
            day: v.day, memo: v.memo, origin: "csv", at: now + i
          });
        });
        save();
        toast("已导入 " + fresh.length + " 条");
        render();

        if (errors.length) {
          setTimeout(function () {
            reportSheet(
              "有 " + errors.length + " 行没有导入",
              "已成功写入 " + fresh.length + " 条。下面这些行没能识别，改好 CSV 可以再导一次（已经导入过的会自动跳过）。",
              errors.slice(0, 200)
            );
          }, 120);
        }
      }
    });
  }

  /* ================= 持仓增删 ================= */

  /* 输入代码自动带出股票名称：省得手打，也避免名称填错。
     查过就记住，同一个代码不重复请求。 */
  var _lookupTimer = null, _nameLooked = "", _autoName = "";

  function scheduleNameLookup() {
    if (_lookupTimer) clearTimeout(_lookupTimer);
    _lookupTimer = setTimeout(function () {
      _lookupTimer = null;
      lookupHoldingName();
    }, 600);
  }

  function lookupHoldingName() {
    var norm = normCode(ui.hCode);
    var hint = document.querySelector(".name-hint");
    if (!/^[0-9]{6}\.(SH|SZ|BJ)$/.test(norm)) {
      if (hint) { hint.textContent = ""; hint.classList.remove("live"); }
      // 代码被清空/改坏：把之前自动填的名称也撤掉
      if (_autoName && ui.hName === _autoName) {
        ui.hName = "";
        _autoName = "";
        var el0 = document.querySelector('[data-act="hName"]');
        if (el0) el0.value = "";
      }
      return;
    }
    if (_nameLooked === norm) return;
    _nameLooked = norm;

    if (hint) { hint.textContent = "查询中…"; hint.classList.remove("live"); }

    fetch(QUOTE_API + "?codes=" + encodeURIComponent(norm), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var q = j && j.quotes && j.quotes[norm];
        var name = q && q.name;
        var h = document.querySelector(".name-hint");
        if (!name) {
          if (h) { h.textContent = ""; h.classList.remove("live"); }
          return;
        }
        // 用户已经自己填了名字就不覆盖
        if (ui.hName && ui.hName.trim() && ui.hName !== _autoName) {
          if (h) { h.textContent = ""; h.classList.remove("live"); }
          return;
        }
        ui.hName = name;
        _autoName = name;
        var input = document.querySelector('[data-act="hName"]');
        if (input) input.value = name;
        if (h) { h.textContent = "已自动填好"; h.classList.add("live"); }
      })
      .catch(function () {
        var h = document.querySelector(".name-hint");
        if (h) { h.textContent = ""; h.classList.remove("live"); }
      });
  }

  /* 模糊搜索：记不住代码就输名字。走后端 /stocks?keyword=，
     代码和名称都能匹配，点一条直接填好代码+名称。 */
  var _ssTimer = null, _ssSeq = 0;

  /* ---------- 股票搜索：本地索引优先 ----------
     慢的从来不是 SQL，是整条链路往返（实测 healthz 都要 600ms）。
     所以把全量「代码 + 名称」一次拉到本地，之后每敲一个字都是 0 延迟。
     索引约 120KB，缓存 24 小时；没用上就不再请求第二次。 */

  var STOCK_IDX_KEY = "sz.stockIdx.v1";
  var STOCK_IDX_TTL = 24 * 3600 * 1000;
  var _stockIdx = null;
  var _stockIdxLoading = null;

  function readStockIdx() {
    if (_stockIdx) return _stockIdx;
    try {
      var o = JSON.parse(localStorage.getItem(STOCK_IDX_KEY) || "null");
      if (o && Array.isArray(o.items) && o.at && (Date.now() - o.at) < STOCK_IDX_TTL) {
        _stockIdx = o.items;
        return _stockIdx;
      }
    } catch (e) {}
    return null;
  }

  function ensureStockIdx() {
    var cached = readStockIdx();
    if (cached) return Promise.resolve(cached);
    if (_stockIdxLoading) return _stockIdxLoading;
    _stockIdxLoading = fetch(AUTH_API + "/stocks/index", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        _stockIdxLoading = null;
        if (!j || !Array.isArray(j.items) || !j.items.length) return null;
        _stockIdx = j.items;
        try {
          localStorage.setItem(STOCK_IDX_KEY, JSON.stringify({ at: Date.now(), items: j.items }));
        } catch (e) { /* 存不下就只留内存，不影响这次搜索 */ }
        return _stockIdx;
      })
      .catch(function () { _stockIdxLoading = null; return null; });
    return _stockIdxLoading;
  }

  /* 排序规则：代码前缀 > 名称前缀 > 名称包含。
     用户打「600」想要 600xxx，打「茅台」想要贵州茅台，都对得上。 */
  function matchStockIdx(items, kw, limit) {
    var q = String(kw || "").trim().toLowerCase();
    if (!q) return [];
    var byCode = [], byHead = [], byAny = [];
    for (var i = 0; i < items.length; i++) {
      var code = String(items[i][0] || "");
      var name = String(items[i][1] || "");
      if (code.toLowerCase().indexOf(q) === 0) { byCode.push(items[i]); continue; }
      var pos = name.toLowerCase().indexOf(q);
      if (pos === 0) byHead.push(items[i]);
      else if (pos > 0) byAny.push(items[i]);
    }
    return byCode.concat(byHead).concat(byAny).slice(0, limit);
  }

  function renderStockList(items, raw, note) {
    var bb = document.querySelector(".ss-list");
    if (!bb) return;
    if (!items.length) {
      bb.innerHTML = '<div class="ss-empty">没找到「' + esc(raw) + '」</div>';
    } else {
      bb.innerHTML = items.map(function (x) {
        return '<div class="ss-item" data-act="pickStock" data-code="' + esc(x.ts_code) +
          '" data-name="' + esc(x.name) + '">' +
          '<span class="code">' + esc(x.ts_code) + "</span>" +
          '<span class="name">' + esc(x.name) + "</span></div>";
      }).join("") + (note ? '<div class="ss-note">' + esc(note) + "</div>" : "");
    }
    bb.classList.add("show");
  }

  function searchStocks(kw) {
    if (_ssTimer) clearTimeout(_ssTimer);
    var raw = String(kw || "").trim();
    var box = document.querySelector(".ss-list");
    if (!raw) {
      if (box) { box.innerHTML = ""; box.classList.remove("show"); }
      return;
    }

    /* 第一步：本地有索引就直接出结果。
       够 8 条就不再打网络——大多数输入都会走到这里，瞬间响应。 */
    var idx = readStockIdx();
    if (idx) {
      var local = matchStockIdx(idx, raw, 12);
      renderStockList(local.map(function (x) {
        return { ts_code: x[0], name: x[1] };
      }), raw, "");
      if (local.length >= 8) return;
    } else {
      // 没索引：后台拉一份，这次仍走网络
      ensureStockIdx();
    }

    // 第二步：本地命中太少（或没索引）才问服务端，补别名/拼音类的匹配
    _ssTimer = setTimeout(function () {
      var seq = ++_ssSeq;
      var b = document.querySelector(".ss-list");
      if (b && !idx) { b.innerHTML = '<div class="ss-loading">搜索中…</div>'; b.classList.add("show"); }
      fetch(AUTH_API + "/stocks?keyword=" + encodeURIComponent(raw) + "&limit=12", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (seq !== _ssSeq) return;                 // 输入又变了，丢弃过期结果
          var items = (j && j.items) || [];
          if (!items.length && idx) return;           // 本地已经显示过「没找到」，别闪一下
          renderStockList(items, raw, "");
        })
        .catch(function () {
          if (idx) return;                            // 本地有结果就别用错误覆盖
          var bb = document.querySelector(".ss-list");
          if (bb) bb.innerHTML = '<div class="ss-empty">搜索失败，检查网络</div>';
        });
    }, idx ? 120 : 280);
  }

  function pickStock(code, name) {
    ui.hCode = code;
    ui.hName = name;
    _autoName = name;
    _nameLooked = code;
    render();
  }

  function addHolding() {
    var code = normCode(ui.hCode);
    var name = String(ui.hName || "").trim();
    var shares = parseFloat(ui.hShares);
    var cost = parseFloat(ui.hCost);
    var fee = parseFloat(ui.hFee);
    if (!isFinite(fee) || fee < 0) fee = 0;
    /* 日期没填/填坏就用今天，不让一条坏日期毁掉整笔记录 */
    var buyDay = String(ui.hDay || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(buyDay)) buyDay = ymd(new Date());
    if (!code) { toast("先选股票"); return; }
    if (!isFinite(shares) || shares <= 0) { toast("股数不对"); return; }
    if (!isFinite(cost) || cost <= 0) { toast("成交价不对"); return; }

    var feeCents = Math.round(fee * 100);
    var costCents = Math.round(cost * 100);

    var exist = db.holdings.filter(function (h) { return h.code === code; })[0];
    if (exist) {
      /* 同一只再次买入：股数相加，成交价按股数加权，手续费累加。
         摊薄成本价由 holdingStats 统一按（股数×成交价+手续费）/股数 算，
         这里不重复实现，免得两处算出来不一样。 */
      var oldShares = exist.shares, oldCost = exist.costCents;
      exist.shares = oldShares + shares;
      exist.costCents = Math.round((oldShares * oldCost + shares * costCents) / exist.shares);
      exist.feeCents = Math.round((exist.feeCents || 0) + feeCents);
      /* 持有期从第一次买入算起：日期取更早的那个 */
      if (!exist.buyDay || buyDay < exist.buyDay) exist.buyDay = buyDay;
      if (name) exist.name = name;
      toast("已合并，摊薄成本 " + money(Math.round((exist.shares * exist.costCents + exist.feeCents) / exist.shares)));
    } else {
      db.holdings.push({
        id: uid("h"), code: code, name: name || code,
        shares: shares, costCents: costCents, feeCents: feeCents,
        buyDay: buyDay,
        priceCents: null, priceAt: 0
      });
      toast("已加 " + (name || code));
    }
    ui.hCode = ""; ui.hName = ""; ui.hShares = ""; ui.hCost = ""; ui.hFee = "";
    ui.hDay = ymd(new Date());
    _nameLooked = ""; _autoName = "";   // 重置查询缓存，下一只重新查
    save();
    /* 加完回持仓页看结果，别把人留在空表单上不知道该干嘛 */
    if (parseHash().view === "holdingnew") location.hash = "#/holdings";
    else render();
  }

  function saveHoldingEdit() {
    var hh = db.holdings.filter(function (x) { return x.id === ui.editHoldingId; })[0];
    if (!hh) { toast("这只持仓不在了"); location.hash = "#/holdings"; return; }
    var shares = parseFloat(ui.hShares);
    var cost = parseFloat(ui.hCost);
    var fee = parseFloat(ui.hFee);
    if (!isFinite(fee) || fee < 0) fee = 0;
    if (!isFinite(shares) || shares <= 0) { toast("股数不对"); return; }
    if (!isFinite(cost) || cost <= 0) { toast("成交价不对"); return; }
    var buyDay = String(ui.hDay || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(buyDay)) buyDay = ymd(new Date());

    hh.shares = shares;
    hh.costCents = Math.round(cost * 100);
    hh.feeCents = Math.round(fee * 100);
    hh.buyDay = buyDay;
    ui.editHoldingId = "";
    save();
    toast("已保存");
    location.hash = "#/holdings";
  }

  function delHolding(id) {
    var h = db.holdings.filter(function (x) { return x.id === id; })[0];
    if (!h) return;
    askConfirm({
      title: "删除持仓「" + (h.name || h.code) + "」？",
      body: fmtShares(h.shares) + " 股 · 成本 " + fmtPrice(h.costCents) +
        (h.feeCents ? " · 含手续费 " + money(h.feeCents) : "") +
        "\n删掉不影响已经记过的分红流水。",
      ok: "删除", danger: true,
      onOK: function () {
        db.holdings = db.holdings.filter(function (x) { return x.id !== id; });
        ui.editHoldingId = "";
        save();
        /* 在修改页删的，删完就别留在空表单上了 */
        if (parseHash().view === "holdingedit") location.hash = "#/holdings";
        else render();
        toast("已删除");
      }
    });
  }

  function resetData() {
    askConfirm({
      title: "清空所有记录、账户、持仓？",
      body: "清空前会自动留一份快照，点完 5 秒内能撤销。",
      ok: "清空", danger: true,
      onOK: function () {
        var snapshot = JSON.stringify(db);
        db = { wallets: DEFAULTS.wallets.slice(), tags: DEFAULTS.tags.slice(), entries: [], holdings: [] };
        save();
        toast("已清空", "撤销", function () {
          try { db = JSON.parse(snapshot); } catch (e) { return; }
          save();
          render();
          toast("已恢复");
        });
        render();
      }
    });
  }

  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-act]");
    if (!el) return;
    var act = el.getAttribute("data-act");
    var v = el.getAttribute("data-v");
    var id = el.getAttribute("data-id");

    /* ---- 胶囊（替掉了原生 select，点 span 只触发 click，不触发 change） ---- */
    /* ---- 流水类型：支出 / 收入 / 转账 ---- */
    if (act === "autoFlow" || act === "autoFlowLocal") {
      var aF = autoState();
      var iF = Number(el.getAttribute("data-id"));
      var vF = el.getAttribute("data-v") || "out";
      var bucketF = act === "autoFlow" ? aF.remote : aF.items;
      var targetF = bucketF && bucketF[iF];
      if (targetF) {
        targetF.flow = vF;
        if (vF === "move") {
          /* 转账：没有分类，改成"从哪个账户到哪个账户" */
          targetF.tagId = "";
          targetF.walletId = targetF.walletId || pickWallet(0);
          targetF.toWalletId = targetF.toWalletId || pickWallet(1);
        } else {
          delete targetF.toWalletId;
          // 换了方向，原来的分类可能不属于这个方向，重挑一个
          var t0 = tagsOf(vF)[0];
          targetF.tagId = t0 ? t0.id : "";
        }
      }
      render();
      return;
    }

    /* ---- 转账的转出 / 转入账户 ---- */
    if (act === "autoFrom" || act === "autoTo" || act === "autoFromLocal" || act === "autoToLocal") {
      var aW = autoState();
      var iW = Number(el.getAttribute("data-id"));
      var vW = el.getAttribute("data-v") || "";
      var isLocal = act.indexOf("Local") > 0;
      var bucketW = isLocal ? aW.items : aW.remote;
      var targetW = bucketW && bucketW[iW];
      if (targetW && vW) {
        if (act.indexOf("From") === 0 || act === "autoFromLocal") targetW.walletId = vW;
        else targetW.toWalletId = vW;
      }
      render();
      return;
    }

    /* 胶囊点击（原生 select 的 change 事件已不再触发） */
    if (act === "sdWalletPick") { stockState().walletId = el.getAttribute("data-v") || ""; render(); return; }
    if (act === "autoTag" || act === "autoRemoteTag") {
      var aChips = autoState();
      var iChips = Number(el.getAttribute("data-id"));
      var vChips = el.getAttribute("data-v") || "";
      var bucket = act === "autoTag" ? aChips.items : aChips.remote;
      if (bucket && bucket[iChips]) bucket[iChips].tagId = vChips;
      /* 同一商户的其它待确认一起改：一次付款被识别成两条、或者连着买几笔，
         不用一条条点。改了就算用户表态，顺手记进规则。 */
      var cur = bucket && bucket[iChips];
      if (cur && cur.merchant) {
        var same = 0;
        bucket.forEach(function (x, k) {
          if (k === iChips) return;
          if (String(x.merchant || "").trim() !== String(cur.merchant).trim()) return;
          if (x.flow === "move") return;
          x.tagId = vChips;
          same++;
        });
        saveRule(cur.merchant, vChips, cur.flow, cur.walletId);
        save();
        if (same > 0) toast("同商户另外 " + same + " 笔也改成这里了");
      }
      render();
      return;
    }

    if (act === "consentAgree") {
      try { localStorage.setItem(CONSENT_KEY, "1"); } catch (e) {}
      render();
      return;
    }
    if (act === "prevMonth") shiftMonth(-1);
    else if (act === "nextMonth") shiftMonth(1);
    else if (act === "setFlow") {
      ui.flow = v;
      if (v !== "move") {
        // 记住每种方向上次选的分类，切回来不丢
        var want = (ui._lastTag || {})[v];
        var f = db.tags.filter(function (t) { return t.id === want; })[0];
        if (!f) f = db.tags.filter(function (t) { return t.flow === (v === "in" ? "in" : "out"); })[0];
        if (f) ui.tagId = f.id;
      }
      render();
    }
    else if (act === "setTag") { ui.tagId = v; ui._lastTag = ui._lastTag || {}; ui._lastTag[ui.flow] = v; render(); }
    else if (act === "setWallet") { ui.walletId = v; render(); }
    else if (act === "setToWallet") { if (v === ui.walletId) { toast("与转出账户相同"); return; } ui.toWalletId = v; render(); }
    // 2026-12-20b · A9 切可报销开关
    else if (act === "toggleClaim") {
      ui.claimOn = !ui.claimOn;
      if (ui.claimOn && ui.claimStatus !== "paid") ui.claimStatus = "pending";
      vibrate(8);
      render();
    }
    // 2026-12-20b · A9 切已报销/未报销（直接改 db）
    else if (act === "markClaimed" || act === "markUnclaimed") {
      var entryId = ui._loadingEditId;
      if (!entryId) { toast("没找到这笔"); return; }
      var newStatus = act === "markClaimed" ? "paid" : "pending";
      db.entries = db.entries.map(function (e) {
        if (e.id !== entryId || !e.claim || !e.claim.on) return e;
        return Object.assign({}, e, { claim: { on: true, status: newStatus } });
      });
      save();
      ui.claimStatus = newStatus;
      ui._loadedNewFields = false;   // 让 viewEntry 重新读
      toast(newStatus === "paid" ? "已切已报销" : "已切未报销");
      vibrate(8);
      render();
    }
    // 2026-12-20b · A10 记一笔退款
    else if (act === "refundEntry") {
      var srcId = ui._loadingEditId;
      if (!srcId) { toast("没找到这笔"); return; }
      var src = db.entries.filter(function (e) { return e.id === srcId; })[0];
      if (!src) { toast("原账没了"); return; }
      var defaultAmt = (src.cents / 100).toFixed(2);
      var amt = parseFloat(prompt("退款金额（元）", defaultAmt));
      if (!amt || amt <= 0) { toast("金额不对"); return; }
      var refundCents = Math.round(amt * 100);
      var tag = tagById(src.tagId) || db.tags[0];
      var payload = {
        id: "e_" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),
        flow: "in",
        tagId: src.tagId,
        walletId: src.walletId,
        cents: refundCents,
        memo: "退款：" + (src.memo || tag.name),
        day: src.day,
        at: Date.now(),
        refundOf: srcId,
        origin: "manual"
      };
      db.entries.unshift(payload);
      save();
      toast("已记退款 ¥" + amt);
      vibrate(8);
      location.hash = "#/book";
    }
    else if (act === "key") keyInput(v);
    else if (act === "saveEntry") saveEntry(id || null);
    else if (act === "saveAndNew") saveEntry(null, true);
    else if (act === "dayOffset") setDayOffset(Number(v) || 1);
    else if (act === "delEntry") deleteEntry(id);
    else if (act === "editEntry") { ui._loaded = false; location.hash = "#/entry?id=" + encodeURIComponent(id); }
    else if (act === "back") { goBack(); }
    else if (act === "statsFlow") { ui.statsFlow = v; render(); }
    else if (act === "dcOpenForm") { var ds = decideState(); ds.panel = "post"; render(); }
    else if (act === "dcCloseForm") { decideState().panel = null; render(); }
    else if (act === "dcSubmit") submitDecision();
    else if (act === "dcVote") decideVote(Number(id), v);
    else if (act === "dcDecide") decideMine(Number(id), v);
    else if (act === "dcScope") { var d1 = decideState(); if (d1.scope !== v) { d1.scope = v; dcResetFeed(); } }
    else if (act === "dcSort") { var d2 = decideState(); if (d2.sort !== v) { d2.sort = v; dcResetFeed(); } }
    else if (act === "dcMore") loadDecideFeed(true);
    else if (act === "dcReload") { var d3 = decideState(); d3.error = ""; dcResetFeed(); }
    else if (act === "dcFormCat") { var d4 = decideState().form; d4.category = d4.category === v ? "" : v; render(); }
    else if (act === "dcFormAnon") { var d5 = decideState().form; d5.anonymous = !d5.anonymous; render(); }
    else if (act === "dcGoLogin") { ui.authPanel = "login"; location.hash = "#/config"; }
    else if (act === "dcOpenDetail") { location.hash = "#/decide?id=" + encodeURIComponent(id); }
    else if (act === "dcDelete") { decideDelete(Number(id)); }
    else if (act === "dcBackList") { decideState().detailId = 0; location.hash = "#/decide"; }
    else if (act === "dcDetailReload") { var d6 = decideState(); d6.detail = null; d6.detailError = ""; render(); }
    else if (act === "dcSendComment") submitDecisionComment();
    else if (act === "dcLike") decideLike(Number(id));
    else if (act === "dcReply") { startReply(id, el.getAttribute("data-who")); }
    else if (act === "dcReplyCancel") cancelReply();
    else if (act === "goAssets") { location.hash = "#/assets"; }
    else if (act === "goStats") { location.hash = "#/stats"; }
    else if (act === "goHoldings") { location.hash = "#/holdings"; }
    else if (act === "goWallet") { location.hash = "#/wallet?id=" + encodeURIComponent(id); }
    else if (act === "gotoMonth") { if (v) { ui.month = v; render(); } }
    else if (act === "goOverview") { location.hash = "#/overview"; }
    else if (act === "openStock") { location.hash = "#/stock?code=" + encodeURIComponent(el.getAttribute("data-code") || ""); }
    else if (act === "sdReload") { loadStockDetail(el.getAttribute("data-code") || "", true); }
    else if (act === "sdDivSync") { startDivSync(el.getAttribute("data-code") || ""); }
    else if (act === "sdDivConfirm") { commitDivSync(el.getAttribute("data-code") || ""); }
    else if (act === "sdDivCancel") { stockState().sync = null; render(); }
    else if (act === "hDayOffset") {
      /* 补记：一键把买入日期挪到昨天/前天 */
      var od = Number(el.getAttribute("data-v")) || 1;
      var dd = new Date();
      dd.setDate(dd.getDate() - od);
      ui.hDay = ymd(dd);
      render();
    }
    else if (act === "goHoldingNew") {
      /* 每次进来都是空表单：残留草稿会让人照错的数字再加一笔 */
      ui.hCode = ""; ui.hName = ""; ui.hShares = ""; ui.hCost = ""; ui.hFee = "";
      ui.hDay = ymd(new Date());
      _nameLooked = ""; _autoName = "";
      location.hash = "#/holdingnew";
    }
    else if (act === "addHolding") addHolding();
    else if (act === "saveHoldingEdit") saveHoldingEdit();
    else if (act === "editHolding") {
      /* 点「修改持仓」：把这只的数字预填进表单，日期没记过就默认今天 */
      var hh1 = db.holdings.filter(function (x) { return x.id === id; })[0];
      if (!hh1) { toast("这只持仓不在了"); return; }
      ui.editHoldingId = hh1.id;
      ui.hCode = hh1.code;
      ui.hName = hh1.name || hh1.code;
      ui.hShares = fmtShares(hh1.shares);
      ui.hCost = fmtPrice(hh1.costCents);
      ui.hFee = hh1.feeCents ? money(hh1.feeCents) : "";
      ui.hDay = hh1.buyDay || ymd(new Date());
      _nameLooked = hh1.code;
      _autoName = hh1.name || "";
      location.hash = "#/holdingedit";
    }
    else if (act === "addThisStock") {
      /* 个股页发现还没买：把代码名称带进添加表单，省得再搜一遍 */
      ui.editHoldingId = "";
      ui.hCode = el.getAttribute("data-code") || "";
      ui.hName = el.getAttribute("data-name") || "";
      ui.hShares = ""; ui.hCost = ""; ui.hFee = "";
      ui.hDay = ymd(new Date());
      _nameLooked = ui.hCode;
      _autoName = ui.hName;
      location.hash = "#/holdingnew";
    }
    else if (act === "sdKlineReload") klLoad(el.getAttribute("data-code") || "", true);
    else if (act === "goPlan") {
      var pg = planState();
      pg.scope = el.getAttribute("data-code") || "";
      pg.res = null;
      pg.err = "";
      location.hash = "#/plan";
    }
    else if (act === "planUseHoldings") { planState().scope = ""; planState().res = null; render(); }
    else if (act === "planSet") {
      var pk = el.getAttribute("data-k"), pv = Number(el.getAttribute("data-v")) || 0;
      var ps = planState();
      if (pk === "annual") ps.annual = pv;
      if (pk === "horizon") ps.horizon = pv;
      ps.res = null;
      render();
    }
    else if (act === "planRun") runPlan();
    else if (act === "planSave") {
      var ps2 = planState();
      db.plan = {
        annual: Number(ps2.annual) || 0,
        horizon: Number(ps2.horizon) || 0,
        cost: Number(ps2.cost) || 0,
        scope: ps2.scope || "",
        at: Date.now()
      };
      save();
      render();
      toast("已存为我的计划");
    }
    else if (act === "planClear") {
      askConfirm({
        title: "撤掉这个计划？",
        body: "只是不再显示，历史账本不受影响。",
        ok: "撤掉", danger: true,
        onOK: function () { delete db.plan; save(); render(); toast("已撤掉"); }
      });
    }
    else if (act === "klZoomIn" || act === "klZoomOut") {
      /* 按钮缩放：手机上万一手势被系统截走，这两个按钮一定点得动 */
      var wNow = KL.b - KL.a;
      klZoom(act === "klZoomIn" ? wNow * 0.68 : wNow * 1.45, 0.5);
    }
    else if (act === "klPanPrev" || act === "klPanNext") {
      var wP = KL.b - KL.a;
      klPanBy(Math.round(wP * 0.7) * (act === "klPanPrev" ? -1 : 1));
    }
    else if (act === "klPeriod") {
      var np = el.getAttribute("data-p") || "d";
      if (np === KL.period) return;
      KL.period = np;
      if (KL.src && KL.src.length) {
        KL.bars = klAgg(KL.src, np);
        KL.ma5 = klMA(KL.bars, 5);
        KL.ma20 = klMA(KL.bars, 20);
        KL.b = KL.bars.length;
        KL.a = Math.max(0, KL.bars.length - KL_DEFAULT_BARS);
      }
      KL.cross = -1;
      render();
    }
    else if (act === "hFeeQuick") {
      /* 快捷手续费：写进输入框并切高亮，只重画算账块 */
      ui.hFee = String(el.getAttribute("data-v") || "0");
      var fi = document.querySelector('[data-act="hFee"]');
      if (fi) fi.value = ui.hFee;
      var qs = document.querySelectorAll(".hfee-q");
      for (var qi = 0; qi < qs.length; qi++) {
        if (qs[qi] === el) qs[qi].classList.add("on"); else qs[qi].classList.remove("on");
      }
      paintHCalc();
    }
    else if (act === "pickStock") pickStock(el.getAttribute("data-code") || "", el.getAttribute("data-name") || "");
    else if (act === "delHolding") delHolding(id);
    else if (act === "refreshQuotes") refreshQuotes(true);
    else if (act === "apkUpdate") startApkUpdate();
    else if (act === "copyApkUrl") {
      var ul = apkUrlOf((ui.upd || {}).latest);
      toast(copyText(ul) ? "地址已复制，发到另一部手机打开" : ul);
    }
    else if (act === "goAutoRules") { location.hash = "#/autorules"; }
    else if (act === "goPick") { location.hash = "#/pick"; pickLoad(); }
    else if (act === "goCompound") { location.hash = "#/compound"; }
    // 2026-12-18 · F1/F2 入口
    else if (act === "goDivCal") { location.hash = "#/dividendcal"; }
    else if (act === "goDivProgress") { location.hash = "#/divprogress"; }
    // 2026-12-20b · B4 分期/借贷
    else if (act === "goInstallment") { location.hash = "#/installment"; }
    // 2026-12-19 · D1/B1/A5 入口（2026-12-20b 补回）
    else if (act === "goCalendar") { location.hash = "#/calendar"; }
    else if (act === "goBudget") { location.hash = "#/budget"; }
    else if (act === "goRecur") { location.hash = "#/recur"; }
    else if (act === "installmentNew") {
      var name = prompt("分期名称（如：花呗 / 房贷 / 亲友借款）", "花呗分期");
      if (!name) { toast("名称必填"); return; }
      var per = parseFloat(prompt("每期金额（元）", "500"));
      if (!per || per <= 0) { toast("金额不对"); return; }
      var periods = parseInt(prompt("期数（如 12 = 12 个月）", "12"), 10);
      if (!periods || periods <= 0) { toast("期数不对"); return; }
      var startMonth = prompt("起始月（YYYY-MM）", ymd(new Date()).slice(0, 7));
      if (!/^\d{4}-\d{2}$/.test(startMonth)) { toast("起始月格式不对"); return; }
      var list = loadInstallments();
      list.push({
        id: "i_" + Date.now().toString(36),
        name: name,
        perCents: Math.round(per * 100),
        periods: periods,
        startMonth: startMonth,
        _done: []
      });
      saveInstallments(list);
      toast("已加分期");
      render();
    }
    else if (act === "installmentDel") {
      var iid = el.getAttribute("data-v");
      var list2 = loadInstallments().filter(function (g) { return g.id !== iid; });
      saveInstallments(list2);
      toast("已删");
      render();
    }
    else if (act === "installmentConfirmOk") {
      var iid2 = el.getAttribute("data-v");
      var list3 = loadInstallments();
      var g = list3.filter(function (x) { return x.id === iid2; })[0];
      if (!g) { toast("分期不在了"); return; }
      var tag = db.tags.filter(function (t) { return t.flow === "out"; })[0] || db.tags[0];
      var payload = {
        id: "e_" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),
        flow: "out",
        tagId: tag.id,
        walletId: db.wallets[0] ? db.wallets[0].id : "w_pay",
        cents: g.perCents,
        memo: "分期：" + g.name,
        day: ymd(new Date()),
        at: Date.now(),
        origin: "manual"
      };
      db.entries.unshift(payload);
      g._done = g._done || [];
      var todayYm = ymd(new Date()).slice(0, 7);
      if (g._done.indexOf(todayYm) < 0) g._done.push(todayYm);
      saveInstallments(list3);
      save();
      toast("已入账 ¥" + money(g.perCents));
      vibrate(8);
      render();
    }
    else if (act === "installmentConfirmNo") {
      var iid3 = el.getAttribute("data-v");
      var list4 = loadInstallments();
      var g2 = list4.filter(function (x) { return x.id === iid3; })[0];
      if (g2) {
        g2._done = g2._done || [];
        var todayYm2 = ymd(new Date()).slice(0, 7);
        if (g2._done.indexOf(todayYm2) < 0) g2._done.push(todayYm2);
        saveInstallments(list4);
        toast("已忽略");
        vibrate(8);
        render();
      }
    }
    // 2026-12-20b · A9 点概览小卡看明细（先简单跳到账单页让用户翻）
    else if (act === "goClaimList") {
      // 简单处理：弹个 toast 提示用户怎么找（详情做：用 viewSearch 过滤）
      var claims = db.entries.filter(function (e) { return e.claim && e.claim.on && e.claim.status === "pending"; });
      if (!claims.length) { toast("没有待报销"); return; }
      reportSheet(
        "待报销明细（" + claims.length + " 笔）",
        "总额 ¥" + money(claims.reduce(function (a, e) { return a + e.cents; }, 0)),
        claims.slice(0, 20).map(function (e) {
          var t = tagById(e.tagId) || { name: "?" };
          return e.day + " · " + (e.memo || t.name) + " · ¥" + money(e.cents);
        })
      );
    }
    // 2026-12-19b · B3 存钱计划
    else if (act === "goSaving") { location.hash = "#/saving"; }
    // 2026-12-27 · D3 报表 / A6 语音记账
    else if (act === "goReport") { location.hash = "#/report"; }
    else if (act === "rpRange") { rpState().range = el.getAttribute("data-v") || "month"; render(); }
    else if (act === "rpFlow") {
      rpState().flow = el.getAttribute("data-v") === "in" ? "in" : "out";
      rpState().tag = "";   // 分类列表跟着 flow 换，旧 tag 会失效
      render();
    }
    else if (act === "rpGroup") { rpState().group = el.getAttribute("data-v") || "tag"; render(); }
    else if (act === "rpWallet") { rpState().wallet = el.getAttribute("data-v") || ""; render(); }
    else if (act === "rpTag") { rpState().tag = el.getAttribute("data-v") || ""; render(); }
    else if (act === "rpExport") { rpExportCsv(); }
    else if (act === "voiceEntry") { startVoiceEntry(); }
    else if (act === "savingNew") {
      var name = prompt("目标名称（如：旅行基金）", "旅行基金");
      var target = parseFloat(prompt("目标金额（元）", "10000"));
      if (!name || !target || target <= 0) { toast("名称和金额必填"); return; }
      var list = loadSavings();
      list.push({
        id: "g_" + Date.now().toString(36),
        name: name, target: Math.round(target * 100), saved: 0
      });
      saveSavings(list);
      toast("已加目标");
      render();
    }
    else if (act === "savingAdd") {
      var gid = el.getAttribute("data-v");
      var amt = parseFloat(prompt("这次存多少（元）", "100"));
      if (!amt || amt <= 0) { toast("金额不对"); return; }
      var list2 = loadSavings();
      var g = list2.filter(function (x) { return x.id === gid; })[0];
      if (!g) { toast("目标不在了"); return; }
      g.saved = (g.saved || 0) + Math.round(amt * 100);
      saveSavings(list2);
      toast("已存 ¥" + amt);
      vibrate(8);
      render();
    }
    else if (act === "savingDel") {
      var gid2 = el.getAttribute("data-v");
      var list3 = loadSavings().filter(function (x) { return x.id !== gid2; });
      saveSavings(list3);
      toast("已删");
      render();
    }
    // 收支日历翻月 / 点日
    else if (act === "calPrevMonth") {
      var p = calState.month.split("-"); var pd = new Date(Number(p[0]), Number(p[1]) - 2, 1);
      calState.month = pd.getFullYear() + "-" + pad(pd.getMonth() + 1);
      location.hash = "#/calendar?m=" + calState.month;
    }
    else if (act === "calNextMonth") {
      var p2 = calState.month.split("-"); var nd = new Date(Number(p2[0]), Number(p2[1]), 1);
      calState.month = nd.getFullYear() + "-" + pad(nd.getMonth() + 1);
      location.hash = "#/calendar?m=" + calState.month;
    }
    else if (act === "calPickDay") {
      var d = el.getAttribute("data-v");
      location.hash = "#/calendar?m=" + calState.month + "&d=" + d;
      vibrate(8);
    }
    // 预算输入
    else if (act === "budgetMonth") {
      var input = document.querySelector(".budget-input");
      if (!input) return;
      var v = parseFloat(input.value);
      if (!v || v <= 0) { toast("输入正数"); return; }
      var b = loadBudget();
      var m = new Date().getFullYear() + "-" + pad(new Date().getMonth() + 1);
      b.month[m] = Math.round(v * 100);
      saveBudget(b);
      toast("已设月预算 ¥" + v);
      vibrate(8);
      render();
    }
    // 周期记账新建/删除
    else if (act === "recurNew") {
      var cents = parseFloat(prompt("金额（元）", "50"));
      var tagId = prompt("分类 id（如 t_food）", "t_food");
      var freq = prompt("频率 monthly 或 weekly", "monthly");
      var day = prompt("每月几号（1~28）", "1");
      var list = loadRecurs();
      list.push({
        id: "r_" + Date.now().toString(36),
        tagId: tagId, cents: Math.round(cents * 100),
        freq: freq, day: Number(day) || 1, wday: 1,
        startDate: ymd(new Date()), endDate: "", _done: []
      });
      saveRecurs(list);
      toast("已加周期");
      render();
    }
    else if (act === "recurDel") {
      var rid = el.getAttribute("data-v");
      var list2 = loadRecurs().filter(function (r) { return r.id !== rid; });
      saveRecurs(list2);
      toast("已删");
      render();
    }
    // 2026-12-19b · A5 确认/忽略周期待确认条目
    else if (act === "recurConfirm") {
      var rid2 = el.getAttribute("data-v");
      var list3 = loadRecurs();
      var r = list3.filter(function (x) { return x.id === rid2; })[0];
      if (!r) { toast("周期不在了"); return; }
      // 入账：写一条 entry 到 db.entries
      var tag = tagById(r.tagId) || { id: r.tagId, flow: "out" };
      var walletId = db.wallets[0] ? db.wallets[0].id : "w_pay";
      var payload = {
        id: "e_" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),
        flow: tag.flow || "out",
        tagId: r.tagId,
        walletId: walletId,
        cents: r.cents,
        memo: "周期：" + (tag.name || ""),
        day: ymd(new Date()),
        at: Date.now()
      };
      db.entries.unshift(payload);
      // 幂等：把 today 写进 _done
      r._done = r._done || [];
      if (r._done.indexOf(ymd(new Date())) < 0) r._done.push(ymd(new Date()));
      saveRecurs(list3);
      save();
      toast("已入账 ¥" + money(r.cents));
      vibrate(8);
      render();
    }
    else if (act === "recurIgnore") {
      var rid3 = el.getAttribute("data-v");
      var list4 = loadRecurs();
      var r2 = list4.filter(function (x) { return x.id === rid3; })[0];
      if (r2) {
        r2._done = r2._done || [];
        if (r2._done.indexOf(ymd(new Date())) < 0) r2._done.push(ymd(new Date()));
        saveRecurs(list4);
        toast("已忽略");
        vibrate(8);
        render();
      }
    }
    // 分红日历翻月
    else if (act === "dcPrevMonth") {
      var p = dcState.month.split("-"); var pd = new Date(Number(p[0]), Number(p[1]) - 2, 1);
      dcState.month = pd.getFullYear() + "-" + pad(pd.getMonth() + 1);
      render();
    }
    else if (act === "dcNextMonth") {
      var p2 = dcState.month.split("-"); var nd = new Date(Number(p2[0]), Number(p2[1]), 1);
      dcState.month = nd.getFullYear() + "-" + pad(nd.getMonth() + 1);
      render();
    }
    else if (act === "dcPickDay") { vibrate(8); }
    // F3 · 快捷记账
    else if (act === "qkApply") {
      var idx = Number(el.getAttribute("data-v") || "0");
      var t = qkUsage()[idx];
      if (!t) return;
      ui._loaded = false;
      ui.flow = t.flow;
      ui.tagId = t.tagId;
      ui.walletId = t.walletId;
      ui.draft = (t.cents / 100).toFixed(2);
      ui.memo = t.memo || "";
      vibrate(8);
      location.hash = "#/entry";
    }
    else if (act === "qkRepeatLast") {
      var last = qkLast();
      if (!last) { toast("还没有可复记的账"); return; }
      ui._loaded = false;
      ui.flow = last.flow;
      ui.tagId = last.tagId;
      ui.walletId = last.walletId;
      ui.draft = (last.cents / 100).toFixed(2);
      ui.memo = last.memo || "";
      vibrate(8);
      location.hash = "#/entry";
    }
    else if (act === "cpSet") {
      var ck = el.getAttribute("data-k") || "";
      var cv = Number(el.getAttribute("data-v")) || 0;
      var cs = compoundState();
      if (ck) cs[ck] = cv;
      render();
    }
    else if (act === "cpMode") { compoundState().mode = el.getAttribute("data-v") || "month"; render(); }
    else if (act === "pickReload") pickLoad();
    else if (act === "pickFilter") { var _pf = pickState(); _pf.filters = !_pf.filters; render(); }
    else if (act === "goPickStrategy") {
      /* 从投资页/个股页点进来，直接落到对应档位并重新拉一遍 */
      var _gps = pickState();
      _gps.strategy = el.getAttribute("data-v") || "dividend";
      _gps.sort = _gps.strategy === "dividend" ? "dy" : "pb";
      _gps.res = null;
      location.hash = "#/pick";
      pickLoad();
    }
    else if (act === "pickStrategy") {
      /* 换的是"看哪拨人的问题"，排序也跟着换默认值：
         吃分红按股息率、吃修复按 PB 分位、综合按六维综合分。 */
      var _ps = pickState();
      _ps.strategy = el.getAttribute("data-v") || "";
      _ps.sort = _ps.strategy === "dividend" ? "dy" : _ps.strategy === "repair" ? "pb" : "total2";
      _ps.res = null;
      /* 换档就把上一档的门槛清掉：吃修复里设的"便宜度≥12"留到吃分红，
         用户会以为自己筛过股息，其实筛的是另一套口径 */
      _ps.minValue = 0; _ps.minYield = 0; _ps.minScore = 0; _ps.maxPb = 0; _ps.minDyPct = 0;
      pickLoad();
    }
    else if (act === "pickSort") { pickState().sort = el.getAttribute("data-v") || "score"; pickLoad(); }
    else if (act === "pickMinScore") { pickState().minScore = Number(el.getAttribute("data-v")) || 0; pickLoad(); }
    else if (act === "pickMinYield") { pickState().minYield = Number(el.getAttribute("data-v")) || 0; pickLoad(); }
    else if (act === "pickMaxPb") { var _mp = pickState(); _mp.maxPb = Number(el.getAttribute("data-v")) || 0; pickLoad(); }
    else if (act === "pickLine") {
      var _ml = pickState();
      _ml.line = el.getAttribute("data-v") || "";
      _ml.res = null;   // 换了线就是换了股票池，先清空再拉，别让旧结果闪一下
      pickLoad();
    }
    else if (act === "pickMinDyPct") { var _md = pickState(); _md.minDyPct = Number(el.getAttribute("data-v")) || 0; pickLoad(); }
    else if (act === "pickMinValue") {
      /* 设了便宜度门槛就顺手把排序切到「便宜度」：
         筛出便宜货却还按"综合"（含估值权重）排，用户会觉得两边在打架。
         他之后仍可以自己改回其它排序，这里只在"综合"时联动。 */
      var _pv = pickState();
      _pv.minValue = Number(el.getAttribute("data-v")) || 0;
      if (_pv.minValue > 0 && _pv.sort === "total2") _pv.sort = "value";
      pickLoad();
    }
    else if (act === "pickIndustry") { pickState().industry = el.getAttribute("data-v") || ""; pickLoad(); }
    else if (act === "toggleMenu") { location.hash = "#/config"; }
    else if (act === "setGo") { location.hash = "#/config?p=" + encodeURIComponent(el.getAttribute("data-p") || ""); }
    else if (act === "setBack") { location.hash = "#/config"; }
    else if (act === "pfTone") { ui.pfTone = Number(el.getAttribute("data-i")) || 0; render(); }
    else if (act === "pfSave") {
      var nickNow = String(ui.pfNick === undefined ? loadProfile().nick : ui.pfNick || "").trim().slice(0, 12);
      var toneNow = ui.pfTone === undefined ? loadProfile().tone : ui.pfTone;
      saveProfile({ nick: nickNow, tone: toneNow });
      ui.pfNick = undefined;
      ui.pfTone = undefined;
      /* hash 没变的话 hashchange 不会触发，得自己重绘一次 */
      if (location.hash === "#/config") render(); else location.hash = "#/config";
      toast("存好了");
    }
    else if (act === "pfReset") {
      saveProfile({ nick: "", tone: 0 });
      ui.pfNick = undefined;
      ui.pfTone = undefined;
      render();
      toast("已恢复默认");
    }
    else if (act === "exportData") exportData();
    else if (act === "exportCsv") exportCsv();
    // 2026-12-20 · A8 微信/支付宝账单导入
    else if (act === "importBillCsv") importBillCsv();
    else if (act === "importCsv") importCsv();
    else if (act === "resetData") resetData();
    else if (act === "goAuto") {
      /* 点「去确认」是用户明确要看账单：别受 10 秒节流和旧指纹影响，
         立刻清空旧列表、标成加载中，进去就开始拉。 */
      var av = autoState();
      av.parsed = false;
      av.remote = null;      // null = 加载中（界面显示「正在拉取…」）
      av._rawSig = "";
      av._rawAt = 0;
      loadPendingRaw();
      location.hash = "#/auto";
    }
    else if (act === "autoBack") { autoState().parsed = false; goBack(); }
    else if (act === "autoRemoteCommit") autoRemoteCommit();
    else if (act === "autoRemoteIgnoreAll") autoRemoteIgnoreAll();
    else if (act === "dropAutoRule") {
      var dk = el.getAttribute("data-k") || "";
      askConfirm({
        title: "删掉「" + dk + "」的规则？",
        body: "以后这个商户不再自动填分类。",
        ok: "删除", danger: true,
        onOK: function () {
          delete db.autoRules[dk];
          save();
          render();
          toast("已删除");
        }
      });
    }
    else if (act === "dropAllAutoRules") {
      askConfirm({
        title: "清空全部规则？",
        body: "共 " + ruleCount() + " 条。清空后新识别的商户不再自动填分类。",
        ok: "清空", danger: true,
        onOK: function () {
          db.autoRules = {};
          save();
          render();
          toast("已清空");
        }
      });
    }
    else if (act === "autoRemoteDrop") {
      var ar = autoState();
      var idx = Number(id);
      var target = (ar.remote || [])[idx];
      if (target && target.rawId) {
        rememberDropped(target.rawId);
        markRawDone(target.rawId, "ignored");
      }
      (ar.remote || []).splice(idx, 1);
      ar._rawSig = (ar.remote || []).map(function (x) { return x.rawId; }).join(",");
      render();
    }
    else if (act === "autoShot") autoPickImage();
    else if (act === "goEntryManual") { ui._loaded = false; location.hash = "#/entry"; }
    else if (act === "autoRead") autoReadClipboard();
    else if (act === "autoRun") { runAutoParse(); render(); }
    else if (act === "autoCommit") autoCommit();
    else if (act === "autoDrop") {
      var au = autoState();
      au.items.splice(Number(id), 1);
      render();
    }
    else if (act === "goSearch") { ui.searchQ = ""; location.hash = "#/search"; }
    else if (act === "openEntry") { ui._loaded = false; location.hash = "#/entry?id=" + id; }
    else if (act === "importJson") importJson();
    else if (act === "goWallets") { ui.editWalletId = ""; ui.wName = ""; ui.wOpening = ""; location.hash = "#/wallets"; }
    else if (act === "goTags") { ui.editTagId = ""; ui.tagName = ""; ui.tagIcon = ""; location.hash = "#/tags"; }
    else if (act === "saveWallet") saveWallet();
    else if (act === "editWallet") {
      var w0 = db.wallets.filter(function (x) { return x.id === id; })[0];
      ui.editWalletId = id;
      ui.wName = w0 ? w0.name : "";
      ui.wOpening = w0 ? String((w0.opening || 0) / 100) : "";
      render();
    }
    else if (act === "delWallet") delWallet(id);
    else if (act === "cancelWallet") { ui.editWalletId = ""; ui.wName = ""; ui.wOpening = ""; render(); }
    else if (act === "saveTag") saveTag();
    else if (act === "editTag") {
      var t0 = db.tags.filter(function (x) { return x.id === id; })[0];
      ui.editTagId = id;
      ui.tagName = t0 ? t0.name : "";
      ui.tagFlow = t0 ? t0.flow : "out";
      ui.tagIcon = t0 ? (t0.customIcon || (ICONS[t0.id] ? t0.id : "t_misc")) : "";
      render();
    }
    else if (act === "delTag") delTag(id);
    else if (act === "cancelTag") { ui.editTagId = ""; ui.tagName = ""; ui.tagIcon = ""; render(); }
    else if (act === "pickTagIcon") { ui.tagIcon = v; render(); }
    else if (act === "setTagFlow") { ui.tagFlow = v; render(); }
    else if (act === "openAuth") { ui.authPanel = "login"; ui.authUser = ""; ui.authPwd = ""; render(); }
    else if (act === "switchAuth") {
      ui.authPanel = ui.authPanel === "register" ? "login" : "register";
      ui.authPwd = "";
      render();
    }
    else if (act === "doAuth") doAuth(ui.authPanel === "register" ? "register" : "login");
    else if (act === "logoutAccount") logoutAccount();
    else if (act === "deleteAccount") deleteAccount();
    else if (act === "syncNow") syncNow();
    else if (act === "forceUpdate") forceUpdate();
    else if (act === "mergeOrphan") mergeOrphan();
    else if (act === "exportOrphan") exportOrphan();
    else if (act === "dropOrphan") {
      askConfirm({
        title: "丢弃暂存账本？",
        body: "这份数据会永久删除，建议先导出 JSON。",
        ok: "丢弃", danger: true,
        onOK: function () { dropOrphan(); render(); toast("已丢弃"); }
      });
    }
  });

  /* ================= 下拉刷新 =================
     只在"这一页真的要联网"时才响应用户的下拉——
     记账页、设置页这类纯本地页面下拉没有任何意义，硬加反而让人以为在刷新什么。

     手势：从顶部下拉超过 64px 松手触发；跟随手指但带 0.55 阻尼（拉不动才自然）。
     刷新做完后指示器收起，不等真实 Promise——各页面的刷新函数返回的不是统一 Promise，
     硬等会导致不同页面反馈时间差很多，反而不如给一个稳定的 800ms 反馈。 */

  var PULL_MAX = 96;
  var PULL_TRIGGER = 64;
  var _pull = { active: false, startY: 0, dist: 0, busy: false };

  function pullTipEl() {
    var el = document.getElementById("pullTip");
    if (!el) {
      el = document.createElement("div");
      el.id = "pullTip";
      el.className = "pull-tip";
      document.body.appendChild(el);
    }
    return el;
  }

  /* 这一页下拉该刷新什么。返回 null 表示这页不联网、不响应下拉。 */
  function pullAction() {
    var h = parseHash();
    var v = h.view;
    if (v === "decide") {
      var pid = Number(h.params.id || 0);
      if (pid) return function () { loadDecisionDetail(pid); };
      return function () { dcResetFeed(); };
    }
    if (v === "stock") {
      var code = normCode(h.params.code || "");
      if (!code) return null;
      return function () {
        loadStockDetail(code, true);
        loadStockQuote(code, true);
      };
    }
    if (v === "holdings") return function () { refreshQuotes(true); };
    if (v === "auto") return function () { loadPendingRaw(); };
    if (v === "book") {
      return function () {
        refreshPendingCount(true);
        if (auth && auth.token) syncPull().then(function () { render(); }).catch(function () {});
      };
    }
    if (v === "assets" || v === "overview" || v === "stats") {
      return function () { holdingStats(); refreshQuotes(true); render(); };
    }
    if (v === "config" || v === "wallets" || v === "tags") {
      return function () { render(); };
    }
    return null;
  }

  function paintPull(d) {
    var el = pullTipEl();
    if (d <= 0) {
      el.className = "pull-tip";
      el.style.transform = "translate(-50%, -100%)";
      el.textContent = "";
      return;
    }
    el.className = "pull-tip show" + (d >= PULL_TRIGGER ? " ready" : "");
    el.style.transform = "translate(-50%, " + Math.round(d - 44) + "px)";
    el.textContent = d >= PULL_TRIGGER ? "松开刷新" : "下拉刷新";
  }

  function doPullRefresh() {
    var fn = pullAction();
    if (!fn) { paintPull(0); return; }
    _pull.busy = true;
    var el = pullTipEl();
    el.className = "pull-tip show busy";
    el.style.transform = "translate(-50%, 0)";
    el.textContent = "正在刷新…";
    try {
      fn();
    } catch (e) { /* 刷新失败不影响当前页面 */ }
    setTimeout(function () {
      _pull.busy = false;
      paintPull(0);
    }, 800);
  }

  document.addEventListener("touchstart", function (ev) {
    if (ev.touches.length !== 1) return;
    if (_pull.busy) return;
    var sc = document.scrollingElement || document.documentElement;
    if (sc && sc.scrollTop > 0) return;
    if (!pullAction()) return;
    _pull.active = true;
    _pull.startY = ev.touches[0].clientY;
    _pull.dist = 0;
  }, { passive: true });

  document.addEventListener("touchmove", function (ev) {
    if (!_pull.active || _pull.busy) return;
    var dy = ev.touches[0].clientY - _pull.startY;
    if (dy <= 0) {
      _pull.dist = 0;
      paintPull(0);
      return;
    }
    _pull.dist = Math.min(PULL_MAX, dy * 0.55);
    paintPull(_pull.dist);
    /* 下拉时把浏览器的原生回弹/下拉刷新压住，否则两套手势打架 */
    if (ev.cancelable && dy > 8) ev.preventDefault();
  }, { passive: false });

  document.addEventListener("touchend", function () {
    if (!_pull.active) return;
    var d = _pull.dist;
    _pull.active = false;
    if (d >= PULL_TRIGGER) doPullRefresh();
    else paintPull(0);
  }, { passive: true });

  document.addEventListener("touchcancel", function () {
    if (!_pull.active) return;
    _pull.active = false;
    paintPull(0);
  }, { passive: true });

  document.addEventListener("input", function (ev) {
    var el = ev.target;
    var act = el.getAttribute && el.getAttribute("data-act");
    if (act === "setDay") ui.day = el.value;
    else if (act === "setMemo") ui.memo = el.value;
    // 2026-12-20b · A9/A10 输入
    else if (act === "setOrig") ui.origCents = el.value;
    else if (act === "setFee") ui.fee = el.value;
    else if (act === "hCode") { ui.hCode = el.value; scheduleNameLookup(); searchStocks(el.value); }
    else if (act === "hName") ui.hName = el.value;
    else if (act === "hShares") { ui.hShares = el.value; paintHCalc(); }
    else if (act === "hCost") { ui.hCost = el.value; paintHCalc(); }
    else if (act === "hFee") { ui.hFee = el.value; paintHCalc(); }
    else if (act === "hDay") ui.hDay = el.value;
    else if (act === "planAnnual") { planState().annual = Number(el.value) || 0; planState().res = null; }
    else if (act === "planHorizon") { planState().horizon = Number(el.value) || 0; planState().res = null; }
    else if (act === "planCost") { planState().cost = Number(el.value) || 0; planState().res = null; }
    else if (act === "cpPrincipal") { compoundState().principal = Number(el.value) || 0; }
    else if (act === "cpMonthly") { compoundState().monthly = Number(el.value) || 0; }
    else if (act === "cpRate") { compoundState().rate = Number(el.value) || 0; }
    else if (act === "cpYears") { compoundState().years = Number(el.value) || 0; }
    else if (act === "wName") ui.wName = el.value;
    else if (act === "wOpening") ui.wOpening = el.value;
    else if (act === "tagName") ui.tagName = el.value;
    else if (act === "searchQ") { ui.searchQ = el.value; paintSearch(); }
    else if (act === "authUser") ui.authUser = el.value;
    else if (act === "authPwd") ui.authPwd = el.value;
    else if (act === "pfNick") { ui.pfNick = el.value; paintProfilePreview(); }
    else if (act === "dcFormTitle") decideState().form.title = el.value;
    else if (act === "dcFormAmount") decideState().form.amount = el.value;
    else if (act === "dcFormReason") decideState().form.reason = el.value;
    else if (act === "dcComment") decideState().commentDraft = el.value;
    else if (act === "autoText") autoState().text = el.value;
    else if (act === "auNameLocal") {
      var au1 = autoState();
      var i1 = Number(el.getAttribute("data-id"));
      if (au1.items[i1]) { au1.items[i1].merchant = el.value; au1.items[i1].memo = el.value; }
    }
    else if (act === "auNameRemote") {
      var au2 = autoState();
      var i2 = Number(el.getAttribute("data-id"));
      if (au2.remote && au2.remote[i2]) { au2.remote[i2].merchant = el.value; au2.remote[i2].memo = el.value; }
    }
  });

  document.addEventListener("change", function (ev) {
    var el = ev.target;
    var act = el.getAttribute && el.getAttribute("data-act");
    if (act === "sdWallet") { stockState().walletId = el.value; return; }
    // 2026-12-27 · D3 自定义起止日
    if (act === "rpFrom") { rpState().from = el.value; rpState().range = "custom"; render(); return; }
    if (act === "rpTo") { rpState().to = el.value; rpState().range = "custom"; render(); return; }
  });

  window.addEventListener("hashchange", function () { ui._loaded = false; render(); });

  /* 多标签页 / 多窗口数据同步：
     localStorage 是共享的，但改动的那个标签不会收到 storage 事件，
     只有「其他」标签会收到——正好用来同步，否则两边各写各的会把数据覆盖掉 */
  var _syncTimer = null;
  window.addEventListener("storage", function (ev) {
    if (ev.key !== STORE_KEY) return;
    if (_syncTimer) clearTimeout(_syncTimer);
    _syncTimer = setTimeout(function () {
      _syncTimer = null;
      load();
      render();
      toast("已同步其他窗口的改动");
    }, 200);
  });

  /* ================= 启动 ================= */

  load();
  if (!location.hash) location.hash = "#/book";
  render();

  /* 访客计数：只为了运营看板知道「今天来了几个人」。
     串是本机随机生成的，换浏览器/清缓存就是另一个人；不带账号、不带 IP、不记看了哪页。
     每个标签页每会话只报一次，自己别把自己的数刷上去。 */
  var VISITOR_KEY = "sz.visitor.v1";
  function pingVisit() {
    try {
      if (sessionStorage.getItem("sz.pvPinged") === "1") return;
      sessionStorage.setItem("sz.pvPinged", "1");
    } catch (e) {}
    var v = "";
    try {
      v = localStorage.getItem(VISITOR_KEY) || "";
      if (!v) {
        v = "v" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
        localStorage.setItem(VISITOR_KEY, v);
      }
    } catch (e) { return; }
    apiFetch("/pageview/ping", {
      method: "POST",
      body: JSON.stringify({ visitor: v })
    }).catch(function () { /* 记不上就算了，不影响记账 */ });
  }
  pingVisit();
  /* 登录态在的时候顺手看一眼有没有待确认，进 App 首页就能看到提示条 */
  setTimeout(function () { refreshPendingCount(true); }, 1500);
})();
