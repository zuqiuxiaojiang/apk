/* ============================================================
 *  theme.js —— 全局页面模式（白天 / 夜晚 / 自动）
 *  必须在 <head> 里、styles.css 之后、其余脚本之前引入。
 *  原理：在 <html> 上打 data-theme="light|dark"，CSS 用属性选择器覆盖。
 *        "auto" 跟随系统 prefers-color-scheme，并监听实时变化。
 *  存储：localStorage['aw_theme']（不可用则本会话内有效）
 * ============================================================ */
(function (global) {
  'use strict';
  var KEY = 'aw_theme';
  var media = null;
  var mem = null;
  var ok = true;

  function lsGet(k) { try { return global.localStorage.getItem(k); } catch (e) { return mem; } }
  function lsSet(k, v) { try { global.localStorage.setItem(k, v); } catch (e) { mem = v; ok = false; } }

  function systemDark() {
    try { return !!(media && media.matches); } catch (e) { return false; }
  }

  /** 当前有效模式：light / dark（auto 会被解析成实际值） */
  function effective() {
    var m = lsGet(KEY) || 'auto';
    if (m === 'light' || m === 'dark') return m;
    return systemDark() ? 'dark' : 'light';
  }

  /** 用户选择的模式：light / dark / auto */
  function mode() {
    var m = lsGet(KEY);
    return (m === 'light' || m === 'dark' || m === 'auto') ? m : 'auto';
  }

  function apply() {
    var d = document.documentElement;
    var eff = effective();
    d.setAttribute('data-theme', eff);
    d.style.colorScheme = eff;          // 让滚动条/表单控件跟着变
    d.setAttribute('data-theme-mode', mode());
    return eff;
  }

  function set(m) {
    if (m !== 'light' && m !== 'dark' && m !== 'auto') m = 'auto';
    lsSet(KEY, m);
    apply();
    global.dispatchEvent(new CustomEvent('themechange', { detail: { mode: m, effective: effective() } }));
    return m;
  }

  function toggle() { return set(effective() === 'dark' ? 'light' : 'dark'); }

  function init() {
    try { media = global.matchMedia('(prefers-color-scheme: dark)'); } catch (e) { media = null; }
    if (media) {
      var onChg = function () { if (mode() === 'auto') apply(); };
      if (media.addEventListener) media.addEventListener('change', onChg);
      else if (media.addListener) media.addListener(onChg);
    }
    apply();
  }

  global.Theme = { init: init, apply: apply, set: set, get: mode, effective: effective, toggle: toggle,
                   LABEL: { light: '☀️ 白天', dark: '🌙 夜晚', auto: '🖥 自动' } };

  /* 尽早执行，避免闪白 */
  init();

  /* 渲染后挂载：把 .theme-switch 容器填成三段切换器 */
  function mount() {
    var boxes = document.querySelectorAll('.theme-switch');
    if (!boxes.length) return;
    var cur = mode();
    boxes.forEach(function (box) {
      box.innerHTML = '';
      ['light', 'dark', 'auto'].forEach(function (m) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'theme-opt' + (cur === m ? ' on' : '');
        b.setAttribute('data-m', m);
        b.textContent = global.Theme.LABEL[m];
        b.addEventListener('click', function () {
          global.Theme.set(m);
          document.querySelectorAll('.theme-switch').forEach(function (o) {
            o.querySelectorAll('.theme-opt').forEach(function (x) {
              x.classList.toggle('on', x.getAttribute('data-m') === m);
            });
          });
        });
        box.appendChild(b);
      });
    });
  }

  global.Theme.mount = mount;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  global.addEventListener('themechange', mount);
})(window);
