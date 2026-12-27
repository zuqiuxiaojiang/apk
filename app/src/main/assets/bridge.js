/* ============================================================
 *  bridge.js —— 数据读写桥接层（编辑 / 导入 / 导出 的核心）
 * ============================================================
 *
 *  设计原则：
 *   1. 【不动原逻辑】index.html 里的 calcTeamStats 等只认全局变量
 *      PRODUCTION_DATA，所以这里仍然维护这个全局变量，只是把数据源
 *      从"写死的 data.js"换成"可读写、可持久化的存储层"。
 *   2. 【格式完全兼容】导出出来的就是标准 data.js 文本：
 *        const PRODUCTION_DATA = [ {...}, {...} ];
 *      字段顺序、命名、null 语义与原文件一致，改完能直接覆盖回工程。
 *   3. 【存储优先级】内存(当前编辑) → localStorage(本地留存)
 *      首次启动：localStorage 没有数据时，回落到 data.js 的原始值。
 *
 *  对外主要 API（挂在 window.DataBridge）：
 *     getData()             取当前全部记录（数组，浅拷贝）
 *     addRecord(rec)        新增一条
 *     updateRecord(i, rec)  改第 i 条
 *     deleteRecord(i)       删第 i 条
 *     persist()             存到 localStorage
 *     resetToFactory()      恢复成 data.js 出厂数据
 *     exportJS()            导出 data.js 文本
 *     exportJSON()          导出 JSON 文本
 *     parseImport(text)     解析导入文本（兼容 data.js / JSON / 纯数组）
 *     importText(text, mode)导入：mode = 'replace' | 'merge'
 *     stats()               条数统计
 * ============================================================ */

window.DataBridge = (function () {
  'use strict';

  var STORE_KEY = 'production_data_v1';
  var FACTORY_KEY = 'production_factory_v1';
  var SIG_KEY = 'aw_data_sig';
  var CLEAR_KEY = 'aw_cleared';

  // 记录的规范字段顺序（导出时严格按此顺序，保证与 data.js 一致）
  var FIELDS = ['日期', '班组', '类型', '蒸汽消耗', '糖浆加量', '水消耗', '电消耗', '水分'];
  // 数值型字段（空字符串 → null）
  var NUM_FIELDS = ['蒸汽消耗', '糖浆加量', '水消耗', '电消耗', '水分'];

  var _data = [];   // 当前内存数据（唯一真相来源）

  /* ---------- 内部工具 ---------- */

  // 取 data.js 里的出厂数据（页面里 const PRODUCTION_DATA 已存在）
  // 出厂数据 = 页面首次加载时 assets/data.js 的原始内容。
  // 必须在 init() 之前抓快照并冻结：之后 syncGlobal() 会把
  // window.PRODUCTION_DATA 改指向“当前库”，再读它就拿不到出厂数据了
  // （曾导致：导入/新增后快照被当前库覆盖，复位与签名判断全部失真）。
  var _FACTORY_SNAPSHOT = null;
  function captureFactory() {
    if (_FACTORY_SNAPSHOT) return _FACTORY_SNAPSHOT;
    try {
      var raw = (typeof PRODUCTION_DATA !== 'undefined' && PRODUCTION_DATA) ? PRODUCTION_DATA : [];
      _FACTORY_SNAPSHOT = JSON.parse(JSON.stringify(raw));
    } catch (e) { _FACTORY_SNAPSHOT = []; }
    return _FACTORY_SNAPSHOT;
  }
  function factoryData() {
    try { return JSON.parse(JSON.stringify(captureFactory() || [])); }
    catch (e) { return []; }
  }

  // 规范化一条记录：补齐字段、数值转型
  function normalize(rec) {
    var out = {};
    for (var i = 0; i < FIELDS.length; i++) {
      var k = FIELDS[i];
      var v = rec && rec[k] !== undefined ? rec[k] : null;
      if (NUM_FIELDS.indexOf(k) >= 0) {
        out[k] = (v === '' || v === undefined) ? null : cleanNumLocal(v);
      } else {
        out[k] = (v === null || v === undefined) ? '' : String(v).trim();
      }
    }
    return out;
  }

  // 本地精简版数值清洗（不依赖 index.html 的函数，避免加载顺序问题）
  function cleanNumLocal(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return isNaN(v) ? null : v;
    if (typeof v !== 'string') return null;
    var s = v.trim().replace(/^["'‘’“”]+|["'‘’“”]+$/g, '').replace(/[,，]/g, '');
    var m = s.match(/^-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }

  function lsGet(key) {
    try {
      var s = localStorage.getItem(key);
      return s ? JSON.parse(s) : null;
    } catch (e) { return null; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function lsRemove(k) { try { localStorage.removeItem(k); } catch (e) {} }

  /* ---------- 初始化 ---------- */

  // 启动：localStorage 有存档用存档，否则用出厂数据
  function init() {
    captureFactory();                 // 先冻结合厂数据，再往下走
    var cur = factoryData();
    var curSig = sigOf(cur);
    var saved = lsGet(STORE_KEY);

    // 出厂快照自愈：旧版首次启动把当时的 data.js 钉进 localStorage，
    // 之后 data.js 增补数据也读不到，"清空/复位"总是回到旧条数。
    var snap = lsGet(FACTORY_KEY);
    if (!snap || sigOf(snap) !== curSig) lsSet(FACTORY_KEY, cur);

    // 存档签名不符（data.js 已升级）→ 采用新的出厂数据
    var ss = lsGet(SIG_KEY);
    if (ss && ss !== curSig) { saved = null; }
    if (!ss && lsGet(CLEAR_KEY) && !saved) { _data = []; persist(); return _data; }
    _data = (saved && saved.length) ? saved.map(normalize) : cur.map(normalize);
    lsSet(SIG_KEY, curSig);
    lsRemove(CLEAR_KEY);
    syncGlobal();
    return _data;
  }

  // 只用于识别「data.js 文件本身被换过」：条数 + 首末两条 日期|班组。
  // 故意不哈希全部内容——否则用户删改几条后签名就变，重启会被
  // 误判成「出厂数据升级」，本地存档被整包丢弃（曾导致导入后变回旧数据）。
  function sigOf(arr) {
    try {
      var list = arr || [];
      var n = list.length;
      var head = n ? ((list[0]['日期'] || '') + '|' + (list[0]['班组'] || '')) : '';
      var tail = n > 1 ? ((list[n - 1]['日期'] || '') + '|' + (list[n - 1]['班组'] || '')) : '';
    } catch (e) { return '0:'; }
  }

  // 把当前数据写回全局变量（让原统计代码无感读取）
  function syncGlobal() {
    try { window.PRODUCTION_DATA = _data; } catch (e) {}
    return _data;
  }

  /* ---------- 增删改查 ---------- */

  function getData() { return _data.map(function (r) { return normalize(r); }); }

  function addRecord(rec) {
    _data.push(normalize(rec));
    syncGlobal();
    return _data.length - 1;
  }

  function updateRecord(idx, rec) {
    if (idx < 0 || idx >= _data.length) return false;
    _data[idx] = normalize(rec);
    syncGlobal();
    return true;
  }

  function deleteRecord(idx) {
    if (idx < 0 || idx >= _data.length) return false;
    _data.splice(idx, 1);
    syncGlobal();
    persist();          // 删除也要落盘，否则重启后记录又回来了
    return true;
  }

  // 按日期+班组去重合并（导入 merge 模式用）
  function dedupKey(r) { return (r.日期 || '') + '|' + (r.班组 || ''); }

  function mergeRecords(rows) {
    var map = {};
    var order = [];
    _data.forEach(function (r) {
      var k = dedupKey(r);
      if (!(k in map)) { map[k] = []; order.push(k); }
      map[k].push(r);
    });
    var added = 0, updated = 0;
    rows.forEach(function (nr) {
      var k = dedupKey(nr);
      if (map[k] && map[k].length) {
        // 同日期同班组：按条数对齐，有则更新，多出的追加
        map[k].forEach(function (old) { /* 保留第一条语义 */ });
        map[k][0] = normalize(nr);
        updated++;
      } else {
        map[k] = [normalize(nr)];
        order.push(k);
        added++;
      }
    });
    _data = [];
    order.forEach(function (k) { _data = _data.concat(map[k]); });
    syncGlobal();
    return { added: added, updated: updated };
  }

  var _storeWarned = false;
  function persist() {
    var ok = lsSet(STORE_KEY, _data);
    if (ok) {
      // 有任何成功写入（导入/新增/复位）→ 解除“清空标记”，否则重启会被当成清空态
      try { localStorage.removeItem(CLEAR_KEY); } catch (e0) {}
    }
    // 广播给同源其他页面（报表页收到后自动重绘）
    try { if (typeof localStorage !== 'undefined' && localStorage.setItem)
      localStorage.setItem('__data_version', String(Date.now())); } catch (e1) {}
    if (!ok && !_storeWarned) {
      _storeWarned = true;
      var kb = 0;
      try { kb = Math.round(JSON.stringify(_data).length / 1024); } catch (e) {}
      var msg = '本地存储写入失败（当前约 ' + kb + 'KB）。数据本次仍在，但重启可能丢失。\n'
              + '建议：导出备份后，分批导入（可先导入一半，用「合并」模式再导另一半）。';
      if (typeof alert === 'function') alert(msg);
      if (typeof console !== 'undefined' && console.warn) console.warn(msg);
    }
    return ok;
  }
  // 本地存储可用余量估算（KB）：用于导入前预检
  function storageInfo() {
    var used = 0, quota = 0;
    try {
      for (var k in localStorage) if (localStorage.hasOwnProperty(k)) used += (localStorage[k] || '').length;
      quota = 5 * 1024 * 1024; // WebView 常见 5MB 配额
    } catch (e) {}
    return { usedKB: Math.round(used / 1024), quotaKB: Math.round(quota / 1024),
             dataKB: Math.round(JSON.stringify(_data).length / 1024) };
  }

  function resetToFactory() {
    var cur = factoryData();
    lsSet(FACTORY_KEY, cur);
    lsSet(SIG_KEY, sigOf(cur));
    _data = cur.map(normalize);
    syncGlobal();
    persist();
    return _data.length;
  }

  // 真·清空：不回填任何出厂数据，清成 0 条
  function clearAll() {
    _data = [];
    syncGlobal();
    try {
      localStorage.removeItem(STORE_KEY);
      localStorage.removeItem(SIG_KEY);
      localStorage.setItem(CLEAR_KEY, "1");
    } catch (e) {}
    persist();
    return _data.length;
  }

  function factoryCount() { return factoryData().length; }

  /* ---------- 序列化：导出成 data.js 兼容格式 ---------- */

  // 单条 → 一行 JS 对象字面量（保持字段顺序与 null）
  function stringifyRecord(r, indent) {
    var pad = indent || '';
    var parts = [];
    for (var i = 0; i < FIELDS.length; i++) {
      var k = FIELDS[i];
      var v = r[k];
      var vs;
      if (v === null || v === undefined || v === '') {
        vs = (NUM_FIELDS.indexOf(k) >= 0) ? 'null' : "''";
      } else if (typeof v === 'number') {
        vs = String(v);
      } else {
        vs = "'" + String(v).replace(/'/g, "\\'") + "'";
      }
      parts.push(pad + '  ' + k + ': ' + vs);
    }
    return pad + '{ ' + parts.join(', ') + ' }';
  }

  var JS_HEADER = [
    '/* ============================================================',
    ' *  data.js —— 生产数据（日常维护只改这个文件）',
    ' * ============================================================',
    ' *',
    ' *  本文件由 App「导出」功能生成，格式与原始 data.js 完全兼容，',
    ' *  可直接覆盖工程里的 data.js，也可再次导入本 App。',
    ' *  导出时间：{TIME}',
    ' *  记录条数：{COUNT}',
    ' *  ============================================================ */',
    ''
  ].join('\n');

  function exportJS() {
    var body = _data.map(function (r) {
      return stringifyRecord(r, '  ');
    }).join(',\n');
    var now = new Date();
    var time = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0') + ' ' +
      String(now.getHours()).padStart(2, '0') + ':' +
      String(now.getMinutes()).padStart(2, '0');
    return JS_HEADER.replace('{TIME}', time).replace('{COUNT}', _data.length) +
      '\nconst PRODUCTION_DATA = [\n' + body + '\n\n];\n';
  }

  function exportJSON() {
    return JSON.stringify(_data, null, 2);
  }

  /* ---------- 反序列化：解析导入文本 ---------- */

  // 支持三种输入：
  //   1) data.js 全文（const PRODUCTION_DATA = [ ... ];）
  //   2) 纯 JSON 数组 [ {...}, {...} ]
  //   3) 带 var/window 赋值的变体
  function parseImport(text) {
    if (!text || !String(text).trim()) throw new Error('文件内容为空');
    var s = String(text).trim();

    // 去掉可能的 BOM 与代码块围栏
    s = s.replace(/^\uFEFF/, '');
    s = s.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();

    var arr = null;
    // 提取数组时按括号配对截取（文件里注释/字符串中出现 ] 不会把数组截断）
    function extractArray(t) {
      var st = t.indexOf('[');
      if (st < 0) return null;
      var d = 0, q = null, esc = false, lineC = false, blockC = false;
      for (var i = st; i < t.length; i++) {
        var c = t[i], nxt = t[i + 1];
        if (lineC) { if (c === '\n') lineC = false; continue; }
        if (blockC) { if (c === '*' && nxt === '/') { blockC = false; i++; } continue; }
        if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
        if (c === '/' && nxt === '/') { lineC = true; i++; continue; }
        if (c === '/' && nxt === '*') { blockC = true; i++; continue; }
        if (c === '"' || c === "'" || c === '`') { q = c; continue; }
        if (c === '[') d++;
        else if (c === ']') { d--; if (d === 0) return t.slice(st, i + 1); }
      }
      return null;
    }

    // 情形 1：去掉行注释后，尝试整体当 JSON（纯数组）
    var noComment = s.replace(/^\s*\/\/.*$/gm, '').trim();
    if (noComment.charAt(0) === '[') {
      try { arr = JSON.parse(noComment); } catch (e) { arr = null; }
    }

    // 情形 2：const/let/var PRODUCTION_DATA = [ ... ];
    if (!arr) {
      var m = extractArray(s);
      if (s.charAt(0) !== '[' && !/(?:const|let|var)?\s*PRODUCTION_DATA\s*=/m.test(s)) m = null;
      if (!m && s.charAt(0) === '[') m = s;
      if (m) {
        var candidate = (typeof m === 'string' ? m : m)
          .replace(/\/\*[\s\S]*?\*\//g, '')  // 去块注释
          .replace(/^\s*\/\/.*$/gm, '')      // 去行注释
          .replace(/,\s*([}\]])/g, '$1')     // 去尾逗号
          .replace(/'/g, '"');               // 单引号 → 双引号
        try { arr = JSON.parse(candidate); } catch (e2) { arr = null; }
      }
    }

    // 情形 3：用 Function 沙箱求值（能处理注释、单引号、尾逗号等 JS 特有写法）
    if (!arr) {
      try {
        // 用独立沙箱对象求值：不把页面全局的 PRODUCTION_DATA（指向当前库）
        // 混进来，否则内置只剩 N 条时，导入任何文件都只解析出 N 条
        var holder = {};
        var fn = new Function('$h', 'var PRODUCTION_DATA;\n' + s.replace(/^\s*(?:const|let|var)\s+PRODUCTION_DATA\s*=/m, 'PRODUCTION_DATA =') + '\n$h.rows = Array.isArray(PRODUCTION_DATA) ? PRODUCTION_DATA : (typeof __X!=="undefined" && Array.isArray(__X) ? __X : null);');
        fn.call(Object.create(null), holder);
        var got = holder.rows;
        if (Array.isArray(got)) arr = got;
      } catch (e3) { /* 忽略，走最后报错 */ }
    }

    if (!Array.isArray(arr)) {
      throw new Error('未能解析出记录数组，请确认是 data.js 或 JSON 数组格式');
    }

    var rows = [];
    var bad = 0, badSample = [];
    for (var i = 0; i < arr.length; i++) {
      var r = normalize(arr[i]);
      // 校验放宽：日期、班组有其一即可入库（原先要求二者不能同时为空，
      // 实际导致"只有日期没有班组"的整月数据被整批丢弃，看起来像"只能导入21条"）
      var hasDate = r.日期 !== '' && r.日期 !== null && r.日期 !== undefined;
      var hasTeam = r.班组 !== '' && r.班组 !== null && r.班组 !== undefined;
      if (!hasDate && !hasTeam) { bad++; if (badSample.length < 3) badSample.push('第' + (i + 1) + '行'); continue; }
      rows.push(r);
    }
    return { rows: rows, skipped: bad, badSample: badSample, total: arr.length, kept: rows.length };
  }

  function importText(text, mode) {
    var res = parseImport(text);
    if (mode === 'merge') {
      var m = mergeRecords(res.rows);
      syncGlobal(); persist();
      return { mode: 'merge', added: m.added, updated: m.updated, skipped: res.skipped, total: _data.length };
    }
    _data = Array.isArray(res.rows) ? res.rows : [];
    syncGlobal(); persist();
    return { mode: 'replace', added: res.rows.length, updated: 0, skipped: res.skipped, total: _data.length };
  }

  function stats() {
    var teams = {};
    _data.forEach(function (r) { teams[r.班组] = (teams[r.班组] || 0) + 1; });
    return { total: _data.length, teams: teams };
  }

  /* ---------- 启动 ---------- */
  init();

  return {
    getData: getData,
    addRecord: addRecord,
    updateRecord: updateRecord,
    deleteRecord: deleteRecord,
    persist: persist,
    storageInfo: storageInfo,
    resetToFactory: resetToFactory,
    clearAll: clearAll,
    clearAllData: clearAll,
    factoryCount: factoryCount,
    exportJS: exportJS,
    exportJSON: exportJSON,
    parseImport: parseImport,
    importText: importText,
    stats: stats,
    FIELDS: FIELDS,
    NUM_FIELDS: NUM_FIELDS
  };
})();
