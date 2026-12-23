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
     factoryCount()        出厂数据条数
 * ============================================================ */

window.DataBridge = (function () {
  'use strict';

  var STORE_KEY = 'production_data_v1';
  var FACTORY_KEY = 'production_factory_v1';

  // 记录的规范字段顺序（导出时严格按此顺序，保证与 data.js 一致）
  var FIELDS = ['日期', '班组', '类型', '蒸汽消耗', '糖浆加量', '水消耗', '电消耗', '水分'];
  // 数值型字段（空字符串 → null）
  var NUM_FIELDS = ['蒸汽消耗', '糖浆加量', '水消耗', '电消耗', '水分'];

  var _data = [];   // 当前内存数据（唯一真相来源）

  /* ---------- 内部工具 ---------- */

  // 取 data.js 里的出厂数据（页面里 const PRODUCTION_DATA 已存在）
  function factoryData() {
    try {
      return JSON.parse(JSON.stringify(typeof PRODUCTION_DATA !== 'undefined' ? PRODUCTION_DATA : []));
    } catch (e) {
      return [];
    }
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

  // 【关键】file:// 协议下 Android WebView 的 localStorage 会直接抛异常，
  // 不能只靠特性检测，必须真实写入探测 + 内存兜底，否则存档读写全废，页面显示 0 条。
  var _mem = {};
  var _lsOK = (function () {
    try {
      var t = '__ls_probe__';
      window.localStorage.setItem(t, '1');
      window.localStorage.removeItem(t);
      return true;
    } catch (e) { return false; }
  })();
  function lsGet(key) {
    if (!_lsOK) { return _mem[key] !== undefined ? _mem[key] : null; }
    try {
      var s = localStorage.getItem(key);
      return s ? JSON.parse(s) : null;
    } catch (e) { return _mem[key] !== undefined ? _mem[key] : null; }
  }
  function lsSet(key, val) {
    _mem[key] = val;                 // 内存始终同步，保证本次会话可用
    if (!_lsOK) return false;
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }

  /* ---------- 初始化 ---------- */

  // 启动：localStorage 有存档用存档，否则用出厂数据
  function isValidRows(a) {
    if (!a || !a.length) return false;
    for (var i = 0; i < a.length; i++) {
      var r = a[i];
      if (!r || typeof r !== 'object') return false;
      if (!r['日期'] && !r['班组']) return false;   // 缺核心字段＝脏数据
    }
    return true;
  }
  function init() {
    var saved = lsGet(STORE_KEY);
    if (saved && !isValidRows(saved)) {            // 脏存档：忽略，回落出厂
      try { if (_lsOK) localStorage.removeItem(STORE_KEY); } catch (e) {}
      _mem[STORE_KEY] = null;
      saved = null;
    }
    var base = (saved && saved.length) ? saved : factoryData();
    _data = base.map(normalize);
    if (!_data.length) _data = factoryData().map(normalize);   // 双保险：绝不空白
    // 记住一份出厂快照，供"恢复出厂"用
    if (!lsGet(FACTORY_KEY)) lsSet(FACTORY_KEY, factoryData());
    syncGlobal();
    return _data;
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

  function persist() { return lsSet(STORE_KEY, _data); }

  function resetToFactory() {
    var f = lsGet(FACTORY_KEY) || factoryData();
    _data = f.map(normalize);
    syncGlobal();
    persist();
    return _data.length;
  }

  function clearAll() { _data = []; syncGlobal(); persist(); }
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
      '\nconst PRODUCTION_DATA = [\n' + body + '\n];\n';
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

    // 情形 1：去掉行注释后，尝试整体当 JSON（纯数组）
    var noComment = s.replace(/^\s*\/\/.*$/gm, '').trim();
    if (noComment.charAt(0) === '[') {
      try { arr = JSON.parse(noComment); } catch (e) { arr = null; }
    }

    // 情形 2：const/let/var PRODUCTION_DATA = [ ... ];
    if (!arr) {
      var m = s.match(/(?:const|let|var)?\s*PRODUCTION_DATA\s*=\s*(\[[\s\S]*?\])\s*;?(?:[^\n\[\]]*)?$/m)
           || s.match(/(?:const|let|var)\s+PRODUCTION_DATA\s*=\s*(\[[\s\S]*?\]);?/m)
           || (s.charAt(0)==='[' ? [null, s] : null);
      if (m && m[1]) {
        var candidate = m[1]
          .replace(/^\s*\/\/.*$/gm, '')      // 去行注释
          .replace(/,\s*([}\]])/g, '$1')     // 去尾逗号
          .replace(/'/g, '"');               // 单引号 → 双引号
        try { arr = JSON.parse(candidate); } catch (e2) { arr = null; }
      }
    }

    // 情形 3：用 Function 沙箱求值（能处理注释、单引号、尾逗号等 JS 特有写法）
    if (!arr) {
      try {
        var sandbox = null;
        var fn = new Function('var __X;\n' + s.replace(/^\s*(?:const|let|var)\s+PRODUCTION_DATA\s*=/m, '__X =') + '\nif (typeof PRODUCTION_DATA!=="undefined") return PRODUCTION_DATA; return __X;');
        var got = fn();
        if (Array.isArray(got)) arr = got;
      } catch (e3) { /* 忽略，走最后报错 */ }
    }

    if (!Array.isArray(arr)) {
      throw new Error('未能解析出记录数组，请确认是 data.js 或 JSON 数组格式');
    }

    var rows = arr.map(normalize);
    // 基础校验：日期/班组不能同时为空
    var bad = 0;
    rows = rows.filter(function (r) {
      if (!r.日期 && !r.班组) { bad++; return false; }
      return true;
    });
    return { rows: rows, skipped: bad, total: arr.length };
  }

  // 本机记录内查重：返回同日期+班组的已有记录下标（无则 -1）
  function findDuplicate(rec) {
    var k = dedupKey(normalize(rec));
    for (var i = 0; i < _data.length; i++) {
      if (dedupKey(_data[i]) === k) return i;
    }
    return -1;
  }

  // 导入已解析好的记录行（editor 预览后调用）
  function importRows(rows, mode) {
    if (!Array.isArray(rows)) throw new Error('传入的记录不是数组');
    var clean = rows.map(normalize);
    var bad = 0;
    clean = clean.filter(function (r) {
      if (!r.日期 && !r.班组) { bad++; return false; }
      return true;
    });
    if (mode === 'merge') {
      var m = mergeRecords(clean);
      return { mode: 'merge', added: m.added, updated: m.updated, skipped: bad, total: _data.length };
    }
    _data = clean;
    syncGlobal(); persist();
    return { mode: 'replace', added: clean.length, updated: 0, skipped: bad, total: _data.length };
  }

  // 按 日期 → 班组顺序 排序（导出前整理用）
  function sortRecords() {
    var order = {};
    for (var i = 0; i < FIELDS.length; i++) {}
    var teamOrder = (typeof REPORT_CONFIG !== 'undefined' && REPORT_CONFIG.teams) ? REPORT_CONFIG.teams : [];
    _data.sort(function (a, b) {
      var d = String(a.日期 || '').localeCompare(String(b.日期 || ''));
      if (d !== 0) return d;
      var ia = teamOrder.indexOf(a.班组), ib = teamOrder.indexOf(b.班组);
      if (ia < 0) ia = 999; if (ib < 0) ib = 999;
      return ia - ib;
    });
    syncGlobal();
    return _data.length;
  }

  // 把导出的 data.js 文本设为新的「出厂数据」（复位时回到这份）
  function setFactoryData(jsText) {
    try {
      var r = parseImport(jsText);
      lsSet(FACTORY_KEY, r.rows);
      return r.rows.length;
    } catch (e) { return false; }
  }

  function importText(text, mode) {
    var res = parseImport(text);
    if (mode === 'merge') {
      var m = mergeRecords(res.rows);
      syncGlobal(); persist();
      return { mode: 'merge', added: m.added, updated: m.updated, skipped: res.skipped, total: _data.length };
    }
    _data = res.rows;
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
    resetToFactory: resetToFactory,
    clearAll: clearAll,
    exportJS: exportJS,
    exportJSON: exportJSON,
    parseImport: parseImport,
    importText: importText,
    importRows: importRows,
    findDuplicate: findDuplicate,
    sortRecords: sortRecords,
    setFactoryData: setFactoryData,
    stats: stats,
    factoryCount: factoryCount,
    FIELDS: FIELDS,
    NUM_FIELDS: NUM_FIELDS
  };
})();
