/* 安祥禅 · 电子书 —— 界面与阅读逻辑（原生桥: window.Android） */
(function () {
'use strict';

// ====================== 基础常量 ======================
var THEMES = [
  { id: 'green', name: '护眼绿', bg: '#CCE8CF', sw: '#CCE8CF', ink: '#22382B', light: true },
  { id: 'yellow', name: '杏仁黄', bg: '#F5EFD9', sw: '#F5EFD9', ink: '#3A3122', light: true },
  { id: 'celadon', name: '青瓷', bg: '#D9E8E2', sw: '#D9E8E2', ink: '#1E3634', light: true },
  { id: 'white', name: '素白', bg: '#FAF8F2', sw: '#FAF8F2', ink: '#2A2A2A', light: true },
  { id: 'night', name: '夜读', bg: '#14181B', sw: '#14181B', ink: '#B9C4BB', light: false }
];
var FONTS = {
  serif: '"Noto Serif CJK SC","Source Han Serif SC","Songti SC","SimSun",serif',
  sans: '"Noto Sans CJK SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif',
  kai: '"AXKai","KaiTi","STKaiti","Kaiti SC","Noto Serif CJK SC",serif'
};
// 更新清单地址（公网可访问的 update.json：{"versionCode":5,"versionName":"1.2.1","notes":"...","url":"https://.../AnXiangEbook.apk"}）
// 留空则不会联网检查；发布更新清单后把地址填在这里重新打包即可。
var UPDATE_URL = 'https://anxiangchan.github.io/anxiangchan/update.json';
// 带内置原音的书（按书 id）：大悲咒、心经
var AUDIO_BOOKS = {
  dabeizhou: {
    card: { t: '耕云导师亲诵原音', s: '耕云导师大悲咒超慢教学版 · 约 3 分 17 秒<br>点下方播放；也可在底部播放条控制', btn: '▶ 播放导师原音' },
    tracks: [
      { asset: 'audio_dabeizhou_teacher.mp3', name: '耕云导师 · 大悲咒超慢教学版', sub: '耕云导师原音 · 约 3 分 17 秒' }
    ]
  },
  xinjing: {
    card: { t: '耕云导师亲诵原音', s: '耕云导师亲诵 · 心经 · 约 1 分 37 秒<br>点下方播放；也可在底部播放条控制', btn: '▶ 播放导师原音' },
    tracks: [
      { asset: 'audio_xinjing_teacher.mp3', name: '耕云导师亲诵 · 心经', sub: '耕云导师原音 · 约 1 分 37 秒' }
    ]
  }
};
var BG_DEFAULT = 'img_bg_default.jpg'; // 内置默认背景图（可在设置里更换或移除）
var audio = { idx: 0, state: 'idle', active: false, title: '', baseSub: '', min: false };
var DEFAULT_SETTINGS = { theme: 'green', fontSize: 20, lineHeight: 1.8, font: 'serif', brightness: 100,
  turn: 'slide', bgImage: null, bgRemoved: false, bgCover: 65, ttsRate: 0, ttsVoice: 'system', autoNext: true, repeatOne: false, audioLoop: false, selColor: 'yellow', battAsked: false, followSec: 0, foldDefault: 'closed', wakeOn: true, anOnline: false, asrLang: 'zh-CN' };
var COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'];
var TAG_PRESET = ['重点', '疑惑', '心得', '可背诵', '修行', '知见'];
var PAD = 20; // 与 CSS #pageArea 左右内边距一致

var S = null;          // settings
var catalog = [];
var bookCache = {};
var cur = { book: null, bookId: '', chapter: 0, blocks: [], chapterTitles: [], total: 0, page: 0, pages: 1, pageW: 0, pageH: 0, anchor: 0, ready: false, animToken: 0 };
var tts = { active: false, state: 'idle', mode: 'online', idx: 0, sentences: [], rate: 0, curRange: null, autoStarting: false, min: false, sleepAt: 0, sleepTimer: 0, followWait: false, holdFollow: false };
var sel = null;        // {start,end,text}
var editor = null;     // 笔记编辑状态
var noteFilter = 'all';
var saveTimer = null;
var overlayRedrawTimer = null;

// ====================== 小工具 ======================
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function loadJSON(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
var toastTimer = null;
function toast(msg, ms) {
  var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.add('hidden'); }, ms || 1800);
}
function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 12); } catch (e) {} }

// ====================== 资源预取（网页版 PWA：绕开 iOS 同步 XHR 10 秒超时） ======================
// 安卓 WebView：Android 只有同步 readAsset，assetAsyncOk() 为 false，以下逻辑全部直接走原同步路径。
// 网页版：Android.fetchAsset 用异步 fetch 把 JSON 取回内存，preloadAssets 完成后同步 readAsset 即可立即返回。
function assetAsyncOk() { return !!(window.Android && Android.fetchAsset); }
function preloadAssets(paths, done) {
  if (!assetAsyncOk()) { done(true); return; }
  var left = paths.length, ok = true;
  if (!left) { done(true); return; }
  paths.forEach(function (p) {
    var one = function (good) { if (!good) ok = false; if (--left <= 0) done(ok); };
    try { Android.fetchAsset(p).then(function () { one(true); }, function () { one(false); }); } catch (e) { one(false); }
  });
}

// 已缓存的书记忆读取；网页版没缓存时抛错（不触发同步网络请求），安卓照常同步加载
function getBookCached(id) {
  if (bookCache[id]) return bookCache[id];
  if (assetAsyncOk()) throw new Error('book not loaded yet');
  return getBook(id);
}

// ====================== 启动 ======================
window.onload = function () {
  tradInit();
  var raw = loadJSON('ax_settings', {}) || {};
  S = Object.assign({}, DEFAULT_SETTINGS, raw);
  if (S.ttsVoice !== 'yunyang' && S.ttsVoice !== 'system') S.ttsVoice = 'system';
  if (S.foldDefault !== 'open') S.foldDefault = 'closed';
  S.wakeOn = (S.wakeOn !== false); S.anOnline = !!S.anOnline;
  if (S.asrLang !== 'yue-Hant-HK' && S.asrLang !== 'zh-TW') S.asrLang = 'zh-CN';
  // 1.8.6 曾把默认语速误设为 -45%，老存档里可能留了该值；还原为 0%（之后手动调整仍会保存）
  if (raw.ttsRate === -45) S.ttsRate = 0;
  // 旧版本存档没有 bgRemoved 标记：没自定义过图片的用户也启用内置默认背景图（遮盖度同时用新默认值）
  if (raw.bgRemoved === undefined && !raw.bgImage) { S.bgRemoved = false; S.bgCover = DEFAULT_SETTINGS.bgCover; }
  applySettings();
  try { forceUpdateCheckSaved(); } catch (e) {}
  var afterCatalog = function () {
    try {
      catalog = JSON.parse(Android.readAsset('catalog.json')) || [];
    } catch (e) { catalog = []; }
    renderShelf();
    // 网页版：经典摘录数据异步预取好再渲染；安卓仍同步
    if (assetAsyncOk()) preloadAssets(['daily.json'], function () { try { dailyInit(); } catch (e) {} });
    else { try { dailyInit(); } catch (e) {} }
    var last = loadJSON('ax_last', null);
    if (last && last.bookId) {
      var pos = loadJSON('ax_pos_' + last.bookId, null);
      openBook(last.bookId, true, pos || last);
    }
    // 静默检查更新（24 小时内只查一次，有新版本才弹窗）
    setTimeout(function () { checkUpdate(false); }, 2500);
    // 后台预热「问书」索引（首次查询就不用等）
    if (assetAsyncOk()) preloadAssets(['ask_index.json'], function () { try { askEnsure(); } catch (e) {} });
    else setTimeout(function () { try { askEnsure(); } catch (e) {} }, 1500);
    // 如意待命：用 App 时喊“如意”即可唤醒（已有麦克风权限才自动开始，不弹权限框）
    setTimeout(function () {
      try {
        if (S.anOnline && window.Android && Android.anOnline) Android.anOnline(true);
        syncAsrLang();
        syncWake();
      } catch (e) {}
    }, 1200);
    // 待命看门狗：每 1.5 秒确认一次“该听时确实在听”，掉了就自动补上（不用等用户去开关面板）
    setInterval(function () { try { wakeTick(); } catch (e) {} }, 1500);
  };
  if (assetAsyncOk()) {
    preloadAssets(['catalog.json'], function (ok) {
      if (!ok) toast('书架加载失败，请检查网络后重试', 2400);
      afterCatalog();
    });
  } else afterCatalog();
};

// ====================== 主题与设置 ======================
function bgImageUrl() { return S.bgRemoved ? null : (S.bgImage || BG_DEFAULT); }
function applySettings() {
  document.body.setAttribute('data-theme', S.theme);
  var root = document.documentElement.style;
  root.setProperty('--reader-size', S.fontSize + 'px');
  root.setProperty('--reader-lh', S.lineHeight);
  root.setProperty('--reader-font', FONTS[S.font] || FONTS.serif);
  // 亮度
  var dim = (1 - S.brightness / 100) * 0.72;
  var dl = $('dimLayer'); if (dl) dl.style.opacity = dim;
  // 背景
  var bi = $('bgImg'), pb = $('paperBg');
  if (bi) {
    var bgUrl = bgImageUrl();
    if (bgUrl) { bi.style.backgroundImage = 'url("' + bgUrl + '")'; bi.style.opacity = 1; pb.style.opacity = clamp(S.bgCover / 100, 0, 1); }
    else { bi.style.backgroundImage = 'none'; bi.style.opacity = 0; pb.style.opacity = 1; }
  }
  var th = THEMES.filter(function (x) { return x.id === S.theme; })[0] || THEMES[0];
  try { if (window.Android && Android.setSystemBarsColor) Android.setSystemBarsColor(th.bg, th.light); } catch (e) {}
  syncSettingsUI();
}
function syncSettingsUI() {
  // 主题
  var row = $('themeRow');
  if (row) {
    row.innerHTML = THEMES.map(function (t) {
      return '<button class="theme-sw' + (t.id === S.theme ? ' active' : '') + '" style="background:' + t.sw + ';color:' + t.ink + '" onclick="App.setTheme(\'' + t.id + '\')">' + t.name + '</button>';
    }).join('');
  }
  var fr = $('fontRow'); if (fr) [].forEach.call(fr.children, function (b) { b.classList.toggle('active', b.getAttribute('data-font') === S.font); });
  var frd = $('foldRow'); if (frd) [].forEach.call(frd.children, function (b) { b.classList.toggle('active', b.getAttribute('data-fold') === (S.foldDefault === 'open' ? 'open' : 'closed')); });
  try { syncAnUI(); } catch (e) {}
  var tr = $('turnRow'); if (tr) [].forEach.call(tr.children, function (b) { b.classList.toggle('active', b.getAttribute('data-turn') === S.turn); });
  var el;
  if ((el = $('fontSize'))) { el.value = S.fontSize; $('fontSizeVal').textContent = S.fontSize; }
  if ((el = $('lineHeight'))) { el.value = S.lineHeight; $('lineHeightVal').textContent = Number(S.lineHeight).toFixed(1); }
  if ((el = $('brightness'))) { el.value = S.brightness; $('brightVal').textContent = S.brightness + '%'; }
  if ((el = $('bgCover'))) { el.value = S.bgCover; $('bgCoverVal').textContent = S.bgCover + '%'; }
  if ($('bgState')) $('bgState').textContent = S.bgImage ? '已设置' : (S.bgRemoved ? '未设置' : '默认');
  if ((el = $('setRate'))) { el.value = S.ttsRate; $('setRateVal').textContent = fmtRate(S.ttsRate); }
  if ($('autoNextBtn')) $('autoNextBtn').textContent = '读完自动续读下一篇：' + (S.autoNext ? '开' : '关');
  if ($('repeatBtn')) $('repeatBtn').textContent = '本篇循环朗读：' + (S.repeatOne ? '开' : '关');
  updateLoopChips(); updateAudioLoopUI();
  if ((el = $('ttsRate'))) { el.value = S.ttsRate; $('ttsRateVal').textContent = fmtRate(S.ttsRate); }
  if ($('engineVal')) $('engineVal').textContent = (S.ttsVoice === 'yunyang') ? '云扬声（云扬原声 · 需联网）' : '手机系统语音（默认 · 离线可用）';
  if ((el = $('voiceYunyangBtn'))) el.classList.toggle('active', S.ttsVoice === 'yunyang');
  if ((el = $('voiceSystemBtn'))) el.classList.toggle('active', S.ttsVoice !== 'yunyang');
  syncTtsExtras();
  renderLangGrid();
}
function persist() { saveJSON('ax_settings', S); }

// ====================== 语言（Language）：中文默认；外语语言包后续逐个上线 ======================
// ready=false 表示语言包还没上线（翻译制作中）；上线后改成 true 并在 setLang 里接下载/切换
var LANGS = [
  { id: 'zh', name: '简体中文', ready: true },
  { id: 'zh-hant', name: '繁體中文', ready: true },
  { id: 'en', name: 'English', ready: false },
  { id: 'vi', name: 'Tiếng Việt', ready: false },
  { id: 'th', name: 'ไทย', ready: false },
  { id: 'id', name: 'Bahasa Indonesia', ready: false },
  { id: 'my', name: 'မြန်မာ', ready: false },
  { id: 'es', name: 'Español', ready: false },
  { id: 'pt', name: 'Português', ready: false },
  { id: 'ja', name: '日本語', ready: false },
  { id: 'ko', name: '한국어', ready: false },
  { id: 'fr', name: 'Français', ready: false },
  { id: 'de', name: 'Deutsch', ready: false },
  { id: 'ru', name: 'Русский', ready: false },
  { id: 'ar', name: 'العربية', ready: false }
];
function langById(id) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i].id === id) return LANGS[i]; return null; }
function langCur() { var id = loadJSON('ax_lang', 'zh'); if (id !== 'zh' && !(langById(id) && langById(id).ready)) id = 'zh'; return id; }
function renderLangGrid() {
  var g = $('langGrid'); if (!g) return;
  var cur = langCur();
  g.innerHTML = LANGS.map(function (l) {
    var on = l.id === cur, soon = !l.ready;
    return '<button class="lang-chip' + (on ? ' active' : '') + '" data-lang="' + l.id + '" onclick="App.setLang(\'' + l.id + '\')">' +
      '<span class="lang-name">' + l.name + '</span>' + (soon ? '<span class="lang-soon">准备中</span>' : '') + '</button>';
  }).join('');
  var cv = $('langCurVal'); if (cv) { var c0 = langById(cur); cv.textContent = c0 ? c0.name : '简体中文'; }
}
function setLang(id) {
  var l = langById(id); if (!l) return;
  var cur = langCur();
  if (id === cur) { toast('当前已是' + l.name, 1600); return; }
  if (!l.ready) { toast(l.name + ' 语言包正在翻译制作中，做好后这里就能一键切换；当前仍是简体中文', 2800); return; }
  saveJSON('ax_lang', id);
  // 简体 / 标准繁体：当场切换、不用重启 —— 界面、书架、正文、目录、关于页全部换成所选文字；当前读到哪一页、打开的面板都不动
  try { applyLangSwitch(); } catch (e) {}
  try { renderLangGrid(); } catch (e) {}
  try { syncSettingsUI(); } catch (e) {}
  toast('已切换为 ' + l.name, 1800);
}

// ====================== 繁體中文（標準繁體：只轉字形、語彙不改） ======================
// trad_map.js（构建时由 OpenCC 词典按本书语料裁剪生成）：AX_S2T_P 词级简→繁、AX_S2T_C 字级简→繁、AX_T2S_C 字级繁→简。
// 显示：DOM 文字与 placeholder/title 等属性经 MutationObserver 自动转繁体（字长不变，选区/高亮偏移不受影响）；
// 输入：搜索、问书、语音指令、按句选段先把繁体输入转回简体再对简体原文做匹配；复制出去的文字在繁体模式下转成繁体。
var TRAD = false, TRAD_MODES = null;
function tradMode() { return langCur() === 'zh-hant'; }
function tradModesInit() {
  if (TRAD_MODES) return;
  TRAD_MODES = { ph: {}, first: {}, ch: {}, t2s: {}, max: 0 };
  (function () {
    var addPh = function (str) {
      if (!str) return;
      var parts = String(str).split('|');
      for (var k = 0; k < parts.length; k++) {
        var p = parts[k].split('>'); if (p.length !== 2 || !p[0]) continue;
        var f = p[0].charAt(0); (TRAD_MODES.first[f] = TRAD_MODES.first[f] || []).push(p);
        if (p[0].length > TRAD_MODES.max) TRAD_MODES.max = p[0].length;
      }
    };
    var addMap = function (str, map) {
      if (!str) return;
      var parts = String(str).split('|');
      for (var k = 0; k < parts.length; k++) { var p = parts[k].split('>'); if (p.length === 2 && p[0]) map[p[0]] = p[1]; }
    };
    addPh(window.AX_S2T_P || '');
    addMap(window.AX_S2T_C || '', TRAD_MODES.ch);
    addMap(window.AX_T2S_C || '', TRAD_MODES.t2s);
    Object.keys(TRAD_MODES.first).forEach(function (k) { TRAD_MODES.first[k].sort(function (a, b) { return b[0].length - a[0].length; }); });
  })();
}
function tradInit() {
  TRAD = tradMode();
  tradModesInit();
  if (!TRAD) { try { document.documentElement.setAttribute('lang', 'zh-CN'); } catch (e) {} return; }
  document.documentElement.setAttribute('lang', 'zh-Hant');
  tradObserve();
  tradEl(document.body);
}
function s2tText(s) {
  s = String(s == null ? '' : s);
  if (!TRAD || !TRAD_MODES || !s) return s;
  var out = '', i = 0, n = s.length, first = TRAD_MODES.first, ch = TRAD_MODES.ch;
  while (i < n) {
    var cands = first[s.charAt(i)], hit = null;
    if (cands) {
      for (var k = 0; k < cands.length; k++) {
        var src = cands[k][0];
        if (i + src.length <= n && s.substr(i, src.length) === src) { hit = cands[k]; break; }
      }
    }
    if (hit) { out += hit[1]; i += hit[0].length; }
    else { var c = s.charAt(i), t = ch[c]; out += (t !== undefined ? t : c); i++; }
  }
  return out;
}
function t2sText(s) {
  s = String(s == null ? '' : s);
  if (!TRAD_MODES || !s) return s;
  var map = TRAD_MODES.t2s, out = '';
  for (var i = 0; i < s.length; i++) { var c = s.charAt(i), t = map[c]; out += (t !== undefined ? t : c); }
  return out;
}
function toSimp(s) { return TRAD ? t2sText(s) : String(s == null ? '' : s); }
var TRAD_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
function tradEl(el) {
  // 简体 → 繁体：转换每个文本节点 / 属性，并把原来的简体记在节点上（__axS / __axA），切回简体时原样还原
  if (!TRAD || !el) return;
  if (el.nodeType === 3) {
    var v = el.nodeValue;
    if (v && /[\u4e00-\u9fff]/.test(v)) {
      if (el.__axT === v) return;              // 已经是转换后的文字，别重复转
      var c = s2tText(v);
      if (c !== v) { el.__axS = v; el.__axT = c; el.nodeValue = c; }
    }
    return;
  }
  if (el.nodeType !== 1) return;
  var tag = el.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return;
  for (var a = 0; a < TRAD_ATTRS.length; a++) {
    var at = TRAD_ATTRS[a], av = el.getAttribute ? el.getAttribute(at) : null;
    if (av && /[\u4e00-\u9fff]/.test(av)) {
      var cv = s2tText(av);
      if (cv !== av) { var st = el.__axA || (el.__axA = {}); st[at] = av; el.setAttribute(at, cv); }
    }
  }
  for (var ch = el.firstChild; ch; ch = ch.nextSibling) tradEl(ch);
}
function restoreSimpEl(el) {
  // 繁体 → 简体：还原当时记下的简体原文（不用字表反推，像“著名/头发”这些词不会被转错）
  if (!el) return;
  if (el.nodeType === 3) {
    if (el.__axS != null) { try { el.nodeValue = el.__axS; } catch (e) {} el.__axS = null; el.__axT = null; }
    return;
  }
  if (el.nodeType !== 1) return;
  var tag = el.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return;
  var o = el.__axA;
  if (o) { for (var k in o) { if (o.hasOwnProperty(k)) { try { el.setAttribute(k, o[k]); } catch (e) {} } } el.__axA = null; }
  for (var ch = el.firstChild; ch; ch = ch.nextSibling) restoreSimpEl(ch);
}
function tradObserve() {
  if (!TRAD || !window.MutationObserver || window.__tradObs) return;
  try {
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'characterData') tradEl(m.target);
        else if (m.type === 'childList') { for (var j = 0; j < m.addedNodes.length; j++) tradEl(m.addedNodes[j]); }
        else if (m.type === 'attributes' && m.target && m.target.nodeType === 1) {
          var av = m.target.getAttribute(m.attributeName);
          if (av && /[\u4e00-\u9fff]/.test(av)) { var cv = s2tText(av); if (cv !== av) { var st = m.target.__axA || (m.target.__axA = {}); st[m.attributeName] = av; m.target.setAttribute(m.attributeName, cv); } }
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: TRAD_ATTRS });
    window.__tradObs = obs;
  } catch (e) {}
}
function applyLangSwitch() {
  // 切换语言不用重启：繁体 → 把当前已显示的所有文字转成繁体；简体 → 把记下的简体原文还原。
  var want = tradMode();
  if (want === !!TRAD) return;
  if (want) {
    TRAD = true; tradModesInit();
    try { document.documentElement.setAttribute('lang', 'zh-Hant'); } catch (e) {}
    tradObserve();
    tradEl(document.body);
  } else {
    if (window.__tradObs) { try { window.__tradObs.disconnect(); } catch (e) {} window.__tradObs = null; }
    TRAD = false;
    try { document.documentElement.setAttribute('lang', 'zh-CN'); } catch (e) {}
    restoreSimpEl(document.body);
  }
}
function copyOut(text) {
  // 复制到剪贴板：繁体模式下转成繁体再复制
  var t = TRAD ? s2tText(String(text == null ? '' : text)) : String(text == null ? '' : text);
  try { if (window.Android && Android.copyText) Android.copyText(t); } catch (e) {}
  return t;
}

// ====================== 书架 ======================
function bookProgress(id) {
  var pos = loadJSON('ax_pos_' + id, null);
  if (!pos) return null;
  var b = catalog.filter(function (x) { return x.id === id; })[0];
  var pct = b && b.chars ? clamp(Math.round((pos.global || 0) / b.chars * 100), 0, 100) : 0;
  return { pos: pos, pct: pct, started: true };
}
function renderShelf() {
  var list = $('shelfList'); if (!list) return;
  var html = '', lastGroup = '';
  catalog.forEach(function (b, i) {
    if (b.group !== lastGroup) {
      if (lastGroup) html += '</div>';
      html += '<div class="group-title">' + esc(b.group) + '</div><div>'; lastGroup = b.group;
    }
    var pr = bookProgress(b.id);
    var meta = b.chapters + ' 篇 · 约 ' + (b.chars >= 10000 ? (b.chars / 10000).toFixed(1) + ' 万字' : b.chars + ' 字');
    html += '<div class="book-card" onclick="App.openBook(\'' + b.id + '\',true)">' +
      '<div class="book-cover">' + esc(shortTitle(b.title)) + '</div>' +
      '<div class="book-info"><div class="book-name">' + esc(b.title) + '</div>' +
      '<div class="book-sub">' + esc(b.subtitle) + '</div>' +
      '<div class="book-meta">' + meta + (pr ? ' · 已读 ' + pr.pct + '%' : '') + '</div>' +
      (pr ? '<div class="book-prog"><i style="width:' + pr.pct + '%"></i></div>' : '') +
      '</div>' + (pr && pr.pct > 96 ? '<div class="book-tag">读完</div>' : '') + '</div>';
  });
  if (lastGroup) html += '</div>';
  list.innerHTML = html;
  // 继续阅读卡
  var last = loadJSON('ax_last', null), card = $('continueCard');
  if (last && last.bookId && card) {
    var pos = loadJSON('ax_pos_' + last.bookId, null) || last;
    var b = catalog.filter(function (x) { return x.id === last.bookId; })[0];
    if (b) {
      card.classList.remove('hidden');
      $('ccTitle').textContent = '《' + b.title + '》';
      $('ccSub').textContent = (pos.chapterTitle || '') + ' · 第 ' + ((pos.page || 0) + 1) + ' 页 / 共 ' + (pos.pages || 1) + ' 页';
    }
  } else if (card) card.classList.add('hidden');
  try { renderDailyCard(); } catch (e) {}
}
function shortTitle(t) {
  t = String(t).replace(/^安祥禅·/, '').replace(/^耕云/, '');
  return t.length > 4 ? t.slice(0, 4) : t;
}

// ====================== 书籍打开与章节 ======================
function getBook(id) {
  if (bookCache[id]) return bookCache[id];
  var raw = Android.readAsset('books/' + id + '.json');
  var b = JSON.parse(raw);
  // 预处理：每章累计字数、首个块偏移
  b._total = 0;
  b.chapters.forEach(function (c) {
    c._s = b._total;
    c._blocks = [];
    var acc = 0;
    (c.blocks || []).forEach(function (bl) {
      var g = bl.g;
      bl = { t: bl.t, x: bl.x, s: acc, e: acc + bl.x.length };
      if (g) bl.g = g;
      acc += bl.x.length;
      c._blocks.push(bl);
    });
    c._len = acc;
    b._total += acc;
  });
  bookCache[id] = b;
  return b;
}
// ====================== 可折叠内容（如《杂阿含经》白话译文） ======================
// 约定：块带 g（折叠组 id，如 't'）表示属于该折叠组；t='fold' 的块是章内的「展开/收起」按钮（x 为空，只占位不参与文字）。
// 折叠时组内块不渲染、也不进 cur.blocks —— 朗读、选段、分页、进度都只作用于看得见的正文（默认只读原文）；
// 折叠组固定放在章末，这样可见块拼起来的字符偏移与整章偏移完全一致（语音选段、笔记定位不用换算）。
function foldState(c) {
  if (!c._foldOpen) {
    c._foldOpen = {};
    (c.folds || []).forEach(function (f) { c._foldOpen[f.id] = (S.foldDefault === 'open'); });
  }
  return c._foldOpen;
}
function visibleBlocksFor(c) {
  if (!c.folds || !c.folds.length) return c._blocks;
  var st = foldState(c);
  return c._blocks.filter(function (bl) { return bl.t === 'fold' || !bl.g || st[bl.g]; });   // 按钮块（t='fold'）始终显示
}
function foldGroupAtOffset(c, off) {
  if (!c.folds || !c.folds.length) return null;
  var bs = c._blocks || [];
  for (var i = 0; i < bs.length; i++) { if (bs[i].g && off >= bs[i].s && off < bs[i].e) return bs[i].g; }
  return null;
}
function chapterHtml(c) {
  var h = '<h1 class="ch-title">' + esc(c.title) + '</h1>';
  if (c.sub) h += '<div class="ch-sub">' + esc(c.sub) + '</div>';
  var _vd = (c.vol && c.vol !== c.title) ? c.vol : '';
  if (_vd && c.blocks.some && !c.sub) h += '<div class="ch-vol">' + esc(_vd) + '</div>';
  if (c.meta) h += '<div class="ch-meta">' + esc(c.meta) + '</div>';
  var _ac = AUDIO_BOOKS[cur.bookId];
  if (_ac && _ac.card && cur.chapter === 0) {
    h += '<div class="audio-card"><div class="ac-t">' + _ac.card.t + '</div>' +
      '<div class="ac-s">' + _ac.card.s + '</div>' +
      '<button class="ac-btn" onclick="App.audioPlay(0)">' + _ac.card.btn + '</button></div>';
  }
  var fm = {}; (c.folds || []).forEach(function (f) { fm[f.id] = f; });
  var st = foldState(c);
  var openG = null;
  cur.blocks.forEach(function (bl, i) {
    if (bl.t === 'fold') {
      var on = !!st[bl.g];
      var f = fm[bl.g] || { name: '白话译文' };
      h += '<div class="fold-bar' + (on ? ' open' : '') + '" data-i="' + i + '"><button type="button" class="fold-btn" data-g="' + esc(bl.g) + '" onclick="App.toggleFold(\'' + esc(bl.g) + '\')"><span class="fold-arrow">▾</span><span class="fold-txt">' + (on ? '收起' : '展开') + esc(f.name) + '</span></button></div>';
      return;
    }
    if (bl.g) {
      if (openG !== bl.g) { if (openG) h += '</div>'; h += '<div class="fold-body" data-g="' + esc(bl.g) + '">'; openG = bl.g; }
    } else if (openG) { h += '</div>'; openG = null; }
    var cls = bl.t === 'h2' ? 'bh2' : bl.t === 'h3' ? 'bh3' : bl.t === 'v' ? 'bv' : bl.t === 'abs' ? 'babs' : bl.t === 'note' ? 'bnote' : 'bp';
    if (bl.g) cls += ' bfold';
    h += '<div class="' + cls + '" data-i="' + i + '">' + esc(bl.x) + '</div>';
  });
  if (openG) h += '</div>';
  return h;
}
function rerenderChapterAfterFold(off) {
  // 折叠状态变化后重绘当前章：把页面停在偏移 off 所在的位置
  var c = cur.book.chapters[cur.chapter];
  cur.blocks = visibleBlocksFor(c);
  $('content').innerHTML = chapterHtml(c);
  clearOverlay(); tts.curRange = null;
  renderMarks();
  layout();
  setPage(clamp(pageOfOffset(off), 0, cur.pages - 1), false, 0);
}
function setFoldDefault(v) {
  v = (v === 'open') ? 'open' : 'closed';
  if (S.foldDefault === v) { syncSettingsUI(); return; }
  S.foldDefault = v; persist(); syncSettingsUI();
  // 清掉各书章节的折叠状态，让新默认对之后打开的每章生效
  Object.keys(bookCache).forEach(function (id) {
    ((bookCache[id] || {}).chapters || []).forEach(function (c) { c._foldOpen = null; });
  });
  if (!cur.book || !cur.ready) return;
  var c = cur.book.chapters[cur.chapter];
  if (!c || !c.folds || !c.folds.length) return;
  if (tts.active) stopTts();
  clearSelectionOnly();
  rerenderChapterAfterFold(cur.anchor);
  toast(v === 'open' ? '白话译文：默认展开（每经仍可点按钮收起）' : '白话译文：默认折叠（先读原文，点按钮再展开）', 2000);
}
function toggleFold(g) {
  if (!cur.book || !cur.ready) return;
  var c = cur.book.chapters[cur.chapter];
  if (!c || !c.folds || !c.folds.length) return;
  var st = foldState(c);
  if (!(g in st)) return;
  var foldBlk = null;
  for (var i = 0; i < cur.blocks.length; i++) { if (cur.blocks[i].t === 'fold' && cur.blocks[i].g === g) { foldBlk = cur.blocks[i]; break; } }
  if (!foldBlk) return;
  if (tts.active) stopTts();
  clearSelectionOnly();
  st[g] = !st[g];
  cur.blocks = visibleBlocksFor(c);
  $('content').innerHTML = chapterHtml(c);
  clearOverlay(); tts.curRange = null;
  renderMarks();
  layout();
  // 停在折叠按钮所在的那一页：展开后按钮下方就是译文开头；收起后仍停在按钮处，方便再点开
  var idx = cur.blocks.indexOf(foldBlk);
  var p = idx >= 0 ? blockPageIdx(idx) : 0;
  setPage(clamp(p, 0, cur.pages - 1), false, 0);
  vibrate(6);
}
function openBook(id, resume, posOverride, after) {
  // 网页版（PWA）：书还没取过时先异步 fetch，避免 iOS 同步 XHR 10 秒超时；取好后走原同步流程
  if (assetAsyncOk() && !bookCache[id]) {
    var wt = ''; try { wt = (catalog.filter(function (x) { return x.id === id; })[0] || {}).title || ''; } catch (e) {}
    toast('正在打开《' + (wt || id) + '》…', 1600);
    preloadAssets(['books/' + id + '.json'], function (ok) {
      if (!ok) { toast('书籍数据加载失败，请检查网络后重试', 2200); return; }
      openBookNow(id, resume, posOverride, after);
    });
    return;
  }
  openBookNow(id, resume, posOverride, after);
}
function openBookNow(id, resume, posOverride, after) {
  var b; try { b = getBook(id); } catch (e) { toast('书籍数据加载失败'); return; }
  var pos = posOverride || loadJSON('ax_pos_' + id, null);
  var ch = 0, off = 0, page = 0;
  if (resume && pos) { ch = clamp(pos.chapter || 0, 0, b.chapters.length - 1); off = pos.offset || 0; page = pos.page || 0; }
  // 换了书或换了篇：之前记住的选段起点作废，避免同名句子串到别的篇
  if (cur.bookId !== id || cur.chapter !== ch) { if (resetVoiceSelState()) toast('已换到另一篇，之前记住的起点已取消（选段只在当前这一篇内）', 2800); }
  cur.book = b; cur.bookId = id; cur.ready = false;
  audio.min = false;
  if (!AUDIO_BOOKS[id] && (audio.active || audio.state === 'playing' || audio.state === 'paused' || audio.state === 'loading')) audioStop();
  $('shelf').classList.add('hidden'); $('reader').classList.remove('hidden');
  $('tbBook').textContent = b.title;
  loadChapter(ch, { offset: off, page: page, restore: true, animate: false });
  applySettings();
  saveLast();
  syncVoiceFab();
  if (after) { try { after(); } catch (e) {} }
}
function loadChapter(idx, opt) {
  opt = opt || {};
  var b = cur.book; if (!b) return;
  idx = clamp(idx, 0, b.chapters.length - 1);
  // 换篇（翻到上一篇/下一篇、语音续读、目录跳转等）：选段只认当前这一篇，之前记住的起点作废
  if (cur.ready && idx !== cur.chapter) { if (resetVoiceSelState()) toast('已换到另一篇，之前记住的起点已取消（选段只在当前这一篇内）', 2800); }
  cur.chapter = idx;
  var c = b.chapters[idx];
  try { agent.lastTarget = { bookId: cur.bookId, ch: idx, title: c.title }; } catch (e) {}
  var st = foldState(c);
  // 定位偏移落在折叠区里（搜索命中译文 / 笔记在译文里 / 续读上次位置）→ 自动展开该组
  if (typeof opt.offset === 'number') { var _fg = foldGroupAtOffset(c, opt.offset); if (_fg) st[_fg] = true; }
  if (opt.folds) Object.keys(opt.folds).forEach(function (k) { if (k in st) st[k] = !!opt.folds[k]; });
  cur.blocks = visibleBlocksFor(c);
  cur.chapterTitle = c.title;
  // 卷/编名与章名相同时（如 附录）不重复显示；超长的卷编名（如 卷一 · 心要 · 第三编　前行 · 打地基的方便法）不挤进顶栏，让顶栏优先显示章名，完整卷编名在正文标题下展示
  var _vd = (c.vol && c.vol !== c.title) ? c.vol : '';
  var _tv = (_vd && _vd.length <= 12) ? _vd + ' · ' : '';
  $('tbChapter').textContent = _tv + c.title + (c.sub ? ' · ' + c.sub : '');
  // 渲染
  var content = $('content');
  content.innerHTML = chapterHtml(c);
  // 清空朗读高亮 / 选区
  clearOverlay(); tts.curRange = null; clearSelectionOnly();
  cur.ready = true;
  renderMarks();
  layout();
  var target = 0;
  if (opt.offset) target = pageOfOffset(opt.offset);
  else if (opt.page) target = clamp(opt.page, 0, cur.pages - 1);
  if (opt.chapterIdx === undefined && opt.fromTts) target = 0;
  setPage(target, false, 0);
  updateTocPanel();
  syncAudioBar();
}
function pageOfOffset(off) {
  // 找包含 off 的块（块起点所在页）
  var area = $('pageArea'), content = $('content');
  if (S.turn === 'scroll') {
    var el = blockElAtOffset(off);
    return el ? clamp(Math.round(el.offsetTop / (area.clientHeight || 1)), 0, cur.pages - 1) : 0;
  }
  var cr = content.getBoundingClientRect();
  var el = blockElAtOffset(off);
  if (!el) return 0;
  var r = el.getBoundingClientRect();
  var pg = Math.round((r.left - cr.left) / (cur.pageW || 1));
  return clamp(pg, 0, cur.pages - 1);
}
function blockElAtOffset(off) {
  var bs = cur.blocks;
  if (!bs.length) return null;
  if (off <= 0) return contentEl(0);
  for (var i = 0; i < bs.length; i++) { if (off < bs[i].e) return contentEl(i); }
  return contentEl(bs.length - 1);
}
function contentEl(i) { return $('content').querySelector('[data-i="' + i + '"]'); }

// ====================== 排版与翻页 ======================
function layout() {
  var area = $('pageArea'), content = $('content');
  if (!cur.ready) return;
  if (S.turn === 'scroll') {
    area.classList.add('scrollmode'); content.classList.add('scrollmode');
    content.style.transform = ''; content.style.left = ''; content.style.transition = ''; content.style.opacity = ''; content.style.height = ''; content.style.width = ''; content.style.columnWidth = ''; content.style.columnFill = '';
    var ph = area.clientHeight || 1;
    cur.pageW = content.clientWidth; cur.pageH = ph;
    cur.pages = Math.max(1, Math.ceil((content.scrollHeight + 2) / ph));
    return;
  }
  area.classList.remove('scrollmode'); content.classList.remove('scrollmode');
  area.scrollTop = 0;
  var innerW = Math.max(120, area.clientWidth - PAD * 2);
  var innerH = Math.max(120, area.clientHeight - 20);
  content.style.transition = 'none'; content.style.opacity = '1'; content.style.columnFill = 'auto';
  content.style.width = innerW + 'px'; content.style.height = innerH + 'px';
  content.style.columnWidth = innerW + 'px'; content.style.columnGap = '0px';
  // 翻页位置用 left 平移（不用 transform / will-change）：整章是一条几千到两万像素宽的大合成层，
  // Android WebView 翻页时会残留旧页画面叠在新页文字上（文字错乱）；改用 left 后只重绘可见的一页，不再错乱
  content.style.transform = ''; content.style.transformOrigin = '';
  content.style.left = '0px';
  void content.offsetWidth;
  var sw = content.scrollWidth;
  cur.pageW = innerW; cur.pageH = innerH;
  cur.pages = Math.max(1, Math.ceil((sw - 1) / innerW));
  void content.offsetWidth;
}

function setPage(p, animate, dir) {
  p = clamp(p, 0, cur.pages - 1);
  var area = $('pageArea'), content = $('content');
  var token = ++cur.animToken;
  if (S.turn === 'scroll') {
    cur.page = p;
    try { area.scrollTo({ top: p * cur.pageH, behavior: animate ? 'smooth' : 'auto' }); } catch (e) { area.scrollTop = p * cur.pageH; }
    updatePageUI(); afterPageChange();
    if (tts.active) { scheduleOverlay(animate ? 420 : 60); }
    return;
  }
  var leftTarget = (-p * cur.pageW) + 'px';
  content.style.transform = '';
  if (!animate) {
    content.style.transition = 'none'; content.style.opacity = '1';
    content.style.left = leftTarget;
    cur.page = p; updatePageUI(); afterPageChange();
    if (tts.active) scheduleOverlay(60);
    return;
  }
  var mode = S.turn;
  if (mode === 'fade') {
    content.style.transition = 'opacity .12s linear'; content.style.opacity = '0';
    setTimeout(function () {
      if (token !== cur.animToken) return;
      content.style.transition = 'none'; content.style.left = leftTarget; content.style.opacity = '0';
      void content.offsetWidth;
      content.style.transition = 'opacity .22s ease'; content.style.opacity = '1';
      cur.page = p; updatePageUI(); afterPageChange();
      if (tts.active) scheduleOverlay(260);
    }, 125);
    return;
  }
  if (mode === 'sim') {
    // 仿真：旧版用 3D 旋转整章大图层，WebView 上容易残影/错乱；改为快速翻到新页并轻微淡入
    content.style.transition = 'none'; content.style.left = leftTarget; content.style.opacity = '0.62';
    void content.offsetWidth;
    content.style.transition = 'opacity .34s cubic-bezier(.2,.72,.3,1)'; content.style.opacity = '1';
    cur.page = p; updatePageUI(); afterPageChange();
    if (tts.active) scheduleOverlay(380);
    return;
  }
  if (mode === 'cover') {
    content.style.transition = 'left .42s cubic-bezier(.22,.72,.25,1)';
    content.style.left = leftTarget;
    var edge = $('coverEdge'); if (edge) { edge.style.opacity = '0.9'; setTimeout(function () { edge.style.opacity = '0'; }, 380); }
    cur.page = p; updatePageUI(); afterPageChange();
    if (tts.active) scheduleOverlay(440);
    return;
  }
  // slide 默认：平移（left 过渡）
  content.style.transition = 'left .32s cubic-bezier(.22,.61,.36,1)';
  content.style.left = leftTarget;
  cur.page = p; updatePageUI(); afterPageChange();
  if (tts.active) scheduleOverlay(340);
}

var selTurnTimers = [];
function scheduleSelRedrawAfterTurn() {
  // 翻页动画期间布局还在移动，绘制会落空；在动画结束（transitionend）及之后多个时间点补画，确保手柄/高亮一定出现
  if (!sel || !sel.custom) return;
  selTurnTimers.forEach(function (t) { clearTimeout(t); });
  selTurnTimers = [];
  var draw = function () { if (sel && sel.custom && cur.ready) drawCustomSel(); };
  [120, 320, 480, 700, 1000, 1500, 2200, 3000].forEach(function (ms) { selTurnTimers.push(setTimeout(draw, ms)); });
  var c = $('content');
  if (c && c.addEventListener) {
    var onEnd = function (e) { if (e && e.target !== c) return; c.removeEventListener('transitionend', onEnd); draw(); };
    c.addEventListener('transitionend', onEnd);
    selTurnTimers.push(setTimeout(function () { c.removeEventListener('transitionend', onEnd); draw(); }, 3200));
  }
}
function afterPageChange() {
  // 自绘选区跨页时重画高亮与手柄（工具条常驻，不会消失）
  if (sel && sel.custom && cur.ready) { if (S.turn === 'scroll') scheduleCustomSelDraw(80); else scheduleSelRedrawAfterTurn(); }
  // 记录当前页锚点（首页块的字符偏移）
  updateAnchorFromPage();
  // 锚点更新后重算「全书 %」（updatePageUI 在 setPage 里先于本函数调用，那时锚点还是旧值）
  if (cur.ready && cur.blocks.length) {
    var pi = $('pageInfo');
    if (pi) { pi.textContent = '第 ' + (cur.page + 1) + ' 页 / 共 ' + cur.pages + ' 页 · 全书 ' + overallPct() + '%'; }
  }
  savePositionDebounced();
}
function updateAnchorFromPage() {
  var p = cur.page, area = $('pageArea'), content = $('content');
  var bs = cur.blocks; if (!bs.length) { cur.anchor = 0; return; }
  if (S.turn === 'scroll') {
    var top = area.scrollTop;
    for (var i = 0; i < bs.length; i++) { var el = contentEl(i); if (el && el.offsetTop + el.offsetHeight > top + 4) { cur.anchor = bs[i].s; return; } }
    cur.anchor = 0; return;
  }
  var cr = content.getBoundingClientRect();
  for (var j = 0; j < bs.length; j++) {
    var e = contentEl(j); if (!e) continue;
    var r = e.getBoundingClientRect();
    var pg = Math.round((r.left - cr.left) / cur.pageW);
    if (pg >= p) { cur.anchor = bs[j].s; return; }
  }
  cur.anchor = bs[bs.length - 1].s;
}
function ttsSeekToPage(p) {
  // 朗读中把阅读进度条拖到某一页：停在那一页，并从这一页最上面那句接着读（发 ttsSeek 给朗读服务）
  if (!tts.active || !cur.ready) return;
  p = clamp(+p, 0, cur.pages - 1);
  tts.holdFollow = true;
  setPage(p, false, 0);
  var off = 0, i;
  try { off = (p <= 0) ? 0 : (S.turn === 'scroll' ? pageEndOffset(p - 1) : pageEndOffsetAt(p - 1)); } catch (e) { off = cur.anchor || 0; }
  var sents = tts.sentences || [], idx = -1;
  for (i = 0; i < sents.length; i++) { if (sents[i].e > off + 1) { idx = i; break; } }
  if (idx < 0 && sents.length) idx = sents.length - 1;
  if (idx >= 0) {
    tts.idx = idx;
    var sr = sents[idx]; if (sr) { tts.curRange = { start: sr.s, end: sr.e }; }
    try { if (window.Android && Android.ttsSeek) Android.ttsSeek(idx); } catch (e) {}
    if (sr) { try { drawOverlay(); } catch (e) {} }
    toast('从这一页接着读', 1200);
  }
  setTimeout(function () { tts.holdFollow = false; }, 700);
}
function onSliderChange(v) { if (tts.active && cur.ready) ttsSeekToPage(+v); }

function updatePageUI() {
  var pi = $('pageInfo');
  var overall = overallPct();
  pi.textContent = '第 ' + (cur.page + 1) + ' 页 / 共 ' + cur.pages + ' 页 · 全书 ' + overall + '%';
  var sl = $('pageSlider'); sl.max = Math.max(0, cur.pages - 1); sl.value = cur.page;
}
function overallPct() {
  var b = cur.book; if (!b || !b._total) return 0;
  return clamp(Math.round((b.chapters[cur.chapter]._s + cur.anchor) / b._total * 100), 0, 100);
}

function nextPage() {
  if (!cur.ready) return;
  if (cur.page + 1 < cur.pages) setPage(cur.page + 1, true, 1);
  else if (cur.chapter + 1 < cur.book.chapters.length) {
    loadChapter(cur.chapter + 1, { page: 0 });
  } else toast('已是最后一页');
}
function prevPage() {
  if (!cur.ready) return;
  if (cur.page > 0) setPage(cur.page - 1, true, -1);
  else if (cur.chapter > 0) {
    loadChapter(cur.chapter - 1, {});
    setPage(cur.pages - 1, false, 0); afterPageChange();
  } else toast('已是第一页');
}

// ====================== 位置保存 ======================
function saveLast() {
  if (!cur.book) return;
  var last = loadJSON('ax_last', null) || {};
  last = { bookId: cur.bookId, chapter: cur.chapter, chapterTitle: cur.chapterTitle, page: cur.page, pages: cur.pages, ts: Date.now() };
  saveJSON('ax_last', last);
}
function savePosition() {
  if (!cur.book || !cur.ready) return;
  var b = cur.book;
  var pos = { chapter: cur.chapter, chapterTitle: cur.chapterTitle, offset: cur.anchor, page: cur.page, pages: cur.pages,
    global: (b.chapters[cur.chapter]._s + cur.anchor), pct: overallPct(), ts: Date.now() };
  saveJSON('ax_pos_' + cur.bookId, pos);
  saveLast();
}
function savePositionDebounced() {
  savePosition();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(savePosition, 600);
}
function onAppPause() { appFg = false; if (tts.active) asst.readGuard = true; try { syncWakeGuard(); } catch (e) {} try { if (cur.book && cur.ready) savePosition(); } catch (e) {} try { syncWake(); } catch (e) {} }

// ====================== 目录 ======================
function openToc() {
  if (!cur.book) return;
  updateTocPanel();
  $('tocPanel').classList.remove('hidden'); $('mask').classList.remove('hidden');
}
function updateTocPanel() {
  var list = $('tocList'); if (!list || !cur.book) return;
  var h = '', lastVol = null;
  cur.book.chapters.forEach(function (c, i) {
    var vol = c.vol || '';
    if (vol && vol !== lastVol) h += '<div class="toc-vol-head">' + esc(vol) + '</div>';
    lastVol = vol;
    h += '<div class="toc-item' + (i === cur.chapter ? ' cur' : '') + '" onclick="App.jumpChapter(' + i + ')">' +
      '<div><div>' + esc(c.title) + '</div>' +
      (c.sub ? '<div class="toc-sub">' + esc(c.sub) + '</div>' : '') + '</div>' +
      (i === cur.chapter ? '<span style="font-size:11px">当前</span>' : '') + '</div>';
  });
  list.innerHTML = h;
  var curEl = list.querySelector('.cur'); if (curEl && curEl.scrollIntoView) try { curEl.scrollIntoView({ block: 'center' }); } catch (e) {}
}
function jumpChapter(i) {
  closePanels();
  if (tts.active) stopTts();
  loadChapter(i, { page: 0 });
}
function closePanels() {
  ['tocPanel', 'notesPanel', 'settingsPanel', 'searchPanel'].forEach(function (id) { $(id).classList.add('hidden'); });
  var mask = $('mask'); // 仅当没有其他面板打开时隐藏遮罩
  if (['tocPanel', 'notesPanel', 'settingsPanel', 'searchPanel'].every(function (id) { return $(id).classList.contains('hidden'); })) mask.classList.add('hidden');
}
function openSettings() {
  syncSettingsUI();
  $('settingsPanel').classList.remove('hidden'); $('mask').classList.remove('hidden');
}
function openAbout() { $('aboutModal').classList.remove('hidden'); var c = $('aboutModal').querySelector('.about-text'); if (c) c.scrollTop = 0; }
function closeAbout() { $('aboutModal').classList.add('hidden'); }

// ====================== 设置项操作 ======================
function relayoutKeep() {
  if (!cur.book || !cur.ready) return;
  var off = cur.anchor;
  var wasScroll = S.turn === 'scroll';
  layout();
  var p = pageOfOffset(off);
  setPage(p, false, 0);
}
function setTheme(id) { S.theme = id; persist(); applySettings(); }
function setFont(f) { S.font = f; persist(); applySettings(); relayoutKeep(); }
function setFontSize(v) {
  S.fontSize = +v; persist(); $('fontSizeVal').textContent = S.fontSize;
  document.documentElement.style.setProperty('--reader-size', S.fontSize + 'px');
  relayoutKeep(); syncSettingsUI();
}
function setLineHeight(v) {
  S.lineHeight = +v; persist(); $('lineHeightVal').textContent = Number(S.lineHeight).toFixed(1);
  document.documentElement.style.setProperty('--reader-lh', S.lineHeight);
  relayoutKeep(); syncSettingsUI();
}
function setBrightness(v) {
  S.brightness = +v; persist(); $('brightVal').textContent = S.brightness + '%';
  $('dimLayer').style.opacity = (1 - S.brightness / 100) * 0.72;
}
function setTurn(t) {
  var old = S.turn; S.turn = t; persist(); applySettings();
  if (old === 'scroll' && t !== 'scroll') { relayoutKeep(); }
  else if (old !== 'scroll' && t === 'scroll') { layout(); var p = pageOfOffset(cur.anchor); setPage(p, false, 0); }
  else relayoutKeep();
}
function setBgCover(v) { S.bgCover = +v; persist(); $('bgCoverVal').textContent = S.bgCover + '%'; applySettings(); }
function removeBgImage() { S.bgImage = null; S.bgRemoved = true; persist(); applySettings(); toast('已恢复纯色背景'); }
function fmtRate(v) { v = +v || 0; return (v > 0 ? '+' : '') + v + '%'; }
function setDefaultRate(v) {
  // 先改语速并通知朗读服务（正在朗读时立即按新语速重读当前句），再刷新界面；界面刷新出错也不影响调语速
  v = clamp(+v || 0, -60, 60);
  var changed = (v !== (+S.ttsRate || 0));
  S.ttsRate = v; persist();
  if (tts.active && changed) { try { if (window.Android && Android.ttsSetRate) Android.ttsSetRate(v); } catch (e) {} }
  try { syncSettingsUI(); } catch (e) {}
}
function openTtsSettings() {
  try { if (window.Android && Android.openTtsSettings) Android.openTtsSettings(); else toast('当前环境不支持', 1400); } catch (e) { toast('无法打开系统语音设置', 1600); }
}
function setTtsVoice(v) {
  v = (v === 'yunyang') ? 'yunyang' : 'system';
  if (S.ttsVoice === v) { toast(v === 'system' ? '当前已是手机系统语音' : '当前已是云扬声（云扬原声）', 1400); return; }
  S.ttsVoice = v; persist(); syncSettingsUI();
  toast(v === 'system' ? '朗读声音：手机系统语音（离线可用）' : '朗读声音：云扬声（云扬原声 · 需联网）', 1900);
  if (tts.active) { var was = tts.state; stopTts(); if (was === 'playing' || was === 'loading') setTimeout(function () { startTTS(); }, 400); }
}
function updateLoopChips() {
  var a = $('ttsAutoChip'), r = $('ttsRepeatChip');
  if (a) a.classList.toggle('on', !!S.autoNext && !S.repeatOne);
  if (r) r.classList.toggle('on', !!S.repeatOne);
}
function toggleAutoNext() {
  S.autoNext = !S.autoNext; if (S.autoNext) S.repeatOne = false; persist(); syncSettingsUI();
  toast(S.autoNext ? '读完本篇会自动接着读下一篇' : '已关闭自动续读', 1500);
}
function toggleRepeat() {
  S.repeatOne = !S.repeatOne; if (S.repeatOne) S.autoNext = false; persist(); syncSettingsUI();
  toast(S.repeatOne ? '本篇循环：读完后自动从头再读一遍' : '已关闭本篇循环', 1600);
}

// ====================== 划线 / 笔记 / 标签 ======================
function notesKey(id) { return 'ax_notes_' + id; }
function getNotes(id) { return loadJSON(notesKey(id), []); }
function saveNotes(id, arr) { saveJSON(notesKey(id), arr); }
function noteById(id) { return getNotes(cur.bookId).filter(function (n) { return n.id === id; })[0]; }

function renderMarks() {
  if (!cur.ready || !cur.book) return;
  var c = cur.book.chapters[cur.chapter];
  var list = getNotes(cur.bookId).filter(function (n) { return n.chapter === cur.chapter; });
  var content = $('content');
  cur.blocks.forEach(function (bl, i) {
    if (bl.t === 'fold') return;   // 折叠按钮块不是正文文字，别被 textContent 冲掉
    var el = contentEl(i); if (!el) return;
    if (!list.length) { el.textContent = bl.x; return; }
    var bs = bl.s, be = bl.e, len = bl.x.length;
    var cuts = [0, len];
    var rel = [];
    list.forEach(function (n, oi) {
      var a = Math.max(n.start, bs) - bs, b = Math.min(n.end, be) - bs;
      if (a < b) { rel.push({ a: a, b: b, n: n, oi: oi }); cuts.push(a, b); }
    });
    if (!rel.length) { el.textContent = bl.x; return; }
    cuts.sort(function (x, y) { return x - y; });
    var uniq = []; cuts.forEach(function (x) { if (!uniq.length || uniq[uniq.length - 1] !== x) uniq.push(x); });
    var out = '';
    for (var k = 0; k < uniq.length - 1; k++) {
      var a = uniq[k], b = uniq[k + 1]; if (b <= a) continue;
      var cover = null;
      for (var z = 0; z < rel.length; z++) { if (rel[z].a <= a && rel[z].b >= b) { if (!cover || rel[z].oi > cover.oi) cover = rel[z]; } }
      var seg = esc(bl.x.slice(a, b));
      if (!cover) { out += seg; continue; }
      var n = cover.n;
      var attrs = ' data-id="' + esc(n.id) + '"';
      if (n.type === 'ul') out += '<span class="ul c-' + n.color + '"' + attrs + '>' + seg + '</span>';
      else out += '<mark class="hl c-' + n.color + (n.note ? ' hasnote' : '') + '"' + attrs + '>' + seg + '</mark>';
    }
    el.innerHTML = out;
  });
}

function addAnnotation(a) {
  var arr = getNotes(cur.bookId);
  a.id = 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  a.ts = Date.now();
  arr.push(a); saveNotes(cur.bookId, arr);
  renderMarks();
  return a;
}
function deleteAnnotation(id) {
  var arr = getNotes(cur.bookId).filter(function (n) { return n.id !== id; });
  saveNotes(cur.bookId, arr); renderMarks();
  if (!$('notesPanel').classList.contains('hidden')) renderNotes();
}

// ====================== 选中文字工具条 ======================
var lastToolbarTouch = 0, evalSelTimer = 0, lastConvSig = '';
function onSelectionMaybeChanged() {
  // 等选区稳定下来（长按/拖动过程中系统会连续发很多次 selectionchange），停下约 0.18 秒再处理
  clearTimeout(evalSelTimer);
  evalSelTimer = setTimeout(evaluateSelection, 180);
}
function evaluateSelection() {
  // 正在拖动手柄：浏览器偶尔会冒出一条原生 selectionchange，此时绝不能清掉自绘选区
  if (selDrag) return;
  // 刚点了浮动工具条：原生选择可能瞬间塌陷，此时保留上次的 sel 供按钮动作使用
  if (Date.now() - lastToolbarTouch < 600) return;
  var selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) {
    if (sel && sel.custom) return; // 自绘选区模式不依赖原生选区
    hideSel(); return;
  }
  var range = selection.getRangeAt(0);
  var content = $('content');
  if (!content.contains(range.commonAncestorContainer) && !(range.startContainer === content || range.endContainer === content)) { hideSel(); return; }
  var a = offsetInContent(range.startContainer, range.startOffset, false);
  var b = offsetInContent(range.endContainer, range.endOffset, true);
  if (a == null || b == null || b <= a) { hideSel(); return; }
  var text = range.toString().replace(/\s+/g, '');
  if (!text) { hideSel(); return; }
  // 系统自带的长按选区（原生手柄）在多栏排版里会把末端手柄画到页顶/错位、拖到页末还乱跳 →
  // 一检测到就换成自绘选区：高亮、起点/末端两个圆形手柄都由文字矩形自己算位置，跨页沿用同一套。
  var sig = a + ':' + b;
  if (sel && sel.custom && sig === lastConvSig) return;   // 清掉原生选区后系统补发的同一条 selectionchange，忽略
  lastConvSig = sig;
  // 不自动翻页：选到本页最后一个字时只提示「下一页 ▸」，由用户点一下才翻（一次只翻一页）
  enterCustomSel(a, b, cur.page);
}
function offsetInContent(node, off, isEnd) {
  var el = node.nodeType === 1 ? node : node.parentElement;
  var block = el && el.closest ? el.closest('[data-i]') : null;
  if (!block) return null;
  var i = +block.getAttribute('data-i');
  var bl = cur.blocks[i]; if (!bl) return null;
  var pre = document.createRange();
  pre.selectNodeContents(block);
  try { pre.setEnd(node, off); } catch (e) { return null; }
  var local = pre.toString().length;
  return bl.s + clamp(local, 0, bl.x.length);
}
// 跨页选区：选区锚点（起点）在连续扩选时保持不变
var extAnchor = null;
function textBetween(start, end) {
  var parts = [];
  cur.blocks.forEach(function (bl) {
    var a = Math.max(start, bl.s), b = Math.min(end, bl.e);
    if (a < b) parts.push(bl.x.slice(a - bl.s, b - bl.s));
  });
  return parts.join('\n');
}
function blockPageIdx(i) {
  var el = contentEl(i); if (!el) return 0;
  if (S.turn === 'scroll') return Math.floor(el.offsetTop / (cur.pageH || 1));
  var cr = $('content').getBoundingClientRect(), r = el.getBoundingClientRect();
  return Math.round((r.left - cr.left) / (cur.pageW || 1));
}
function pageEndOffset(p) {
  // 第 p 页（含跨页段落的开头在本页的段落）最后一个块的末尾偏移
  var bs = cur.blocks, end = 0;
  for (var i = 0; i < bs.length; i++) { if (blockPageIdx(i) <= p) end = bs[i].e; }
  return end;
}
// ===== 拖选到页末自动翻页 =====
var autoTurnAt = 0, lastAutoEnd = -1;
function selSpansLines(range) {
  var rects = range.getClientRects(), lines = [], i, k, q;
  for (i = 0; i < rects.length; i++) {
    q = rects[i]; if (q.width < 2 || q.height < 2) continue;
    var dup = false;
    for (k = 0; k < lines.length; k++) if (Math.abs(lines[k] - q.top) < q.height * 0.5) { dup = true; break; }
    if (!dup) lines.push(q.top);
  }
  return lines.length >= 2;
}
function selEndAtPageBottom(range) {
  var area = $('pageArea').getBoundingClientRect();
  var clip = $('pageClip').getBoundingClientRect();
  var cr = range.cloneRange(); cr.collapse(false);
  var qs = cr.getClientRects(), q = qs.length ? qs[qs.length - 1] : cr.getBoundingClientRect();
  if (!q || q.height < 2) return false;
  // 选区末端（光标）必须落在本页可见范围内
  if (q.left < area.left - 6 || q.left > area.right + 12 || q.bottom < area.top || q.bottom > clip.bottom + 10) return false;
  var cs = getComputedStyle($('content'));
  var lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 20) * (S.lineHeight || 1.8);
  // 与可见的最后一行比较：距栏底不足 1.35 行即视为到达本页最后一行
  var rects = range.getClientRects(), bottom = 0, i, r;
  for (i = 0; i < rects.length; i++) {
    r = rects[i]; if (r.width < 2 || r.height < 2) continue;
    if (r.left >= area.left - 4 && r.right <= area.right + 4 && r.top >= area.top - 4 && r.bottom <= clip.bottom + 8) {
      if (r.bottom > bottom) bottom = r.bottom;
    }
  }
  return bottom >= clip.bottom - lh * 1.35 - 4;
}
function pointPageIdx(off) {
  var bs = cur.blocks; if (!bs.length) return 0;
  var bl = null, idx = -1, i;
  for (i = 0; i < bs.length; i++) { if (off >= bs[i].s && off < bs[i].e) { bl = bs[i]; idx = i; break; } }
  if (!bl) return cur.pages;
  var el = contentEl(idx); if (!el) return cur.pages;
  var p = pointAt(el, clamp(off - bl.s, 0, bl.x.length));
  var rg = document.createRange();
  try { rg.setStart(p.node, p.offset); rg.collapse(true); } catch (e) { return cur.pages; }
  var q = rg.getClientRects()[0] || rg.getBoundingClientRect();
  var cr = $('content').getBoundingClientRect();
  return Math.floor((q.left - cr.left + 2) / (cur.pageW || 1));
}
// 第 p 页最后一个可见字的偏移 + 1（选段跨页 / 拖动翻页用）
function pageEndOffsetAt(p) {
  if (S.turn === 'scroll') return pageEndOffset(p);
  var bs = cur.blocks; if (!bs.length) return 0;
  var lastE = bs[bs.length - 1].e;
  if (p >= cur.pages - 1) return lastE;   // 最后一页直接到章末
  var cr = $('content').getBoundingClientRect(), pw = cur.pageW || 1;
  var ans = 0;
  for (var i = 0; i < bs.length; i++) {
    var el = contentEl(i); if (!el) continue;
    var r = el.getBoundingClientRect();
    var colL = Math.round((r.left - cr.left) / pw);
    var colR = Math.max(colL, Math.round((r.right - cr.left - 0.5) / pw) - 1);
    if (colL > p) break;                           // 后面的块都在下一页
    if (colR <= p) { ans = bs[i].e; continue; }    // 整块落在本页或更前
    // 这个块跨列：只在块内二分找最后一个属于第 p 页的字（避免整章二分被个别字的位置误差带偏）
    var bl = bs[i], lo = bl.s, hi = bl.e - 1, best = bl.s;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (pointPageIdx(mid) <= p) { best = mid + 1; lo = mid + 1; } else hi = mid - 1;
    }
    ans = best;
    break;
  }
  return ans;
}
// ===== 自绘选区（跨页扩选）：高亮自己画、带可拖动光标手柄、工具条常驻 =====
var selDrawTimer = 0, selDrag = null, lastSelAutoTurn = 0, lastSelDragEnd = 0;
function scheduleCustomSelDraw(ms) {
  clearTimeout(selDrawTimer);
  selDrawTimer = setTimeout(function () { if (sel && sel.custom && cur.ready) drawCustomSel(); }, ms || 60);
}
function rectAtCharOff(off) {
  // 取偏移 off 处字符（[off, off+1)）在当前页可视区域内的矩形；不在本页则返回 null
  if (off < 0 || off >= cur.blocks[cur.blocks.length - 1].e) return null;
  var r = makeRange(off, off + 1); if (!r) return null;
  var rects = r.getClientRects(); if (!rects.length) return null;
  var area = $('pageArea').getBoundingClientRect(), clip = $('pageClip').getBoundingClientRect();
  var L = S.turn === 'scroll' ? area.left : Math.max(area.left, clip.left);
  var R = S.turn === 'scroll' ? area.right : Math.min(area.right, clip.right);
  var T = S.turn === 'scroll' ? area.top : Math.max(area.top, clip.top);
  var B = S.turn === 'scroll' ? area.bottom : Math.min(area.bottom, clip.bottom);
  for (var i = 0; i < rects.length; i++) {
    var q = rects[i];
    if (q.width < 1 || q.height < 1) continue;
    if (q.right > L + 2 && q.left < R - 2 && q.bottom > T + 2 && q.top < B - 2) {
      var l = Math.max(q.left, L), rr = Math.min(q.right, R), t = Math.max(q.top, T), bb = Math.min(q.bottom, B);
      if (rr - l > 1 && bb - t > 1) return { left: l, right: rr, top: t, bottom: bb };
    }
  }
  return null;
}
function positionSelToolbarPinned() {
  var tb = $('selToolbar'); if (!tb) return;
  tb.classList.remove('hidden');
  tb.style.transform = 'translateX(-50%)';
  tb.style.left = '50%';
  var pa = $('pageArea').getBoundingClientRect();
  var er = (sel && sel.custom) ? selHandleRect(sel.end - 1) : null;
  var th = tb.offsetHeight || 108;
  // 手柄在底部区域时，工具条挪到页面顶部，避免挡住手柄和最后几行
  var nearBottom = !!(er && er.bottom > window.innerHeight - (th + 92));
  var baseBottom = 60;
  var bar = $('ttsBar'); if (bar && !bar.classList.contains('hidden')) { var br = bar.getBoundingClientRect(); baseBottom = Math.max(baseBottom, window.innerHeight - br.top + 8); }
  var ab = $('audioBar'); if (ab && !ab.classList.contains('hidden')) { var ar = ab.getBoundingClientRect(); baseBottom = Math.max(baseBottom, window.innerHeight - ar.top + 8); }
  var bot = $('bottomBar'); if (bot) { var rr = bot.getBoundingClientRect(); baseBottom = Math.max(baseBottom, window.innerHeight - rr.top + 8); }
  if (nearBottom) {
    tb.style.top = Math.round(pa.top + 4) + 'px'; tb.style.bottom = 'auto';
  } else {
    tb.style.top = 'auto'; tb.style.bottom = Math.round(baseBottom) + 'px';
  }
  [].forEach.call($('selColors').children, function (d, i) { d.classList.toggle('active', COLORS[i] === (S.selColor || 'yellow')); });
}
function rectAtCharOffLoose(off) {
  // 兜底定位：不要求整落在裁剪框内，只要和页面区域有交集就算（列尾/页边取整导致 rectAtCharOff 取不到时用）
  if (off < 0 || off >= cur.blocks[cur.blocks.length - 1].e) return null;
  var r = makeRange(off, off + 1); if (!r) return null;
  var rects = r.getClientRects(); if (!rects.length) return null;
  var area = $('pageArea').getBoundingClientRect();
  for (var i = 0; i < rects.length; i++) {
    var q = rects[i]; if (q.width < 1 || q.height < 1) continue;
    if (q.right > area.left + 2 && q.left < area.right - 2 && q.bottom > area.top + 2 && q.top < area.bottom - 2) {
      return { left: Math.max(q.left, area.left), right: Math.min(q.right, area.right), top: q.top, bottom: q.bottom };
    }
  }
  return null;
}
function selHandleRect(off) {
  // 手柄定位：off 处字符在本页看不见（列尾空白/跨列边界）时往前找，保证手柄始终落在可见的选区末端附近
  var o0 = off;
  for (var k = 0; k < 14 && off >= 0; k++, off--) {
    var q = rectAtCharOff(off);
    if (q) return q;
  }
  if (S.turn !== 'scroll') {
    for (var k2 = 0; k2 < 6 && o0 - k2 >= 0; k2++) {
      var q2 = rectAtCharOffLoose(o0 - k2);
      if (q2) return q2;
    }
  }
  return null;
}
function hideSelHandle() { var hd = $('selHandle'); if (hd) hd.style.display = 'none'; var hs = $('selHandleStart'); if (hs) hs.style.display = 'none'; }
function drawCustomSel() {
  var layer = $('selLayer'); if (!layer) return;
  var hd = $('selHandle'), hs = $('selHandleStart'), tb = $('selToolbar');
  if (!sel || !sel.custom || !cur.ready) { layer.innerHTML = ''; if (hd) hd.style.display = 'none'; if (hs) hs.style.display = 'none'; return; }
  var r = makeRange(sel.start, sel.end);
  if (!r) { if (hd) hd.style.display = 'none'; if (hs) hs.style.display = 'none'; return; } // 一时量不出来：保留上次高亮，不清空
  layer.innerHTML = '';
  var area = $('pageArea').getBoundingClientRect(), clip = $('pageClip').getBoundingClientRect();
  var L = S.turn === 'scroll' ? area.left : Math.max(area.left, clip.left);
  var R = S.turn === 'scroll' ? area.right : Math.min(area.right, clip.right);
  var T = S.turn === 'scroll' ? area.top : Math.max(area.top, clip.top);
  var B = S.turn === 'scroll' ? area.bottom : Math.min(area.bottom, clip.bottom);
  var rects = r.getClientRects(), anyHl = false;
  for (var i = 0; i < rects.length; i++) {
    var q = rects[i]; if (q.width < 1 || q.height < 1) continue;
    var l = Math.max(q.left, L), rr = Math.min(q.right, R), t = Math.max(q.top, T), bb = Math.min(q.bottom, B);
    if (rr - l < 1 || bb - t < 1) continue;
    var d = document.createElement('div'); d.className = 'sel-hl';
    d.style.left = (l - area.left) + 'px'; d.style.top = (t - area.top) + 'px';
    d.style.width = (rr - l) + 'px'; d.style.height = (bb - t) + 'px';
    layer.appendChild(d); anyHl = true;
  }
  // 手柄使用常驻节点 #selHandle（末端）/ #selHandleStart（起点），都挂在 #reader 下、不被裁剪：
  // 每次重画只改位置不重建 DOM，拖动中的 pointer capture 不会被打断
  var rb = $('reader').getBoundingClientRect();
  var er = selHandleRect(sel.end - 1);
  if (hd) {
    if (er) {
      hd.style.display = 'block';
      hd.style.left = (er.right - rb.left - 4) + 'px';
      hd.style.top = (er.bottom - rb.top - 10) + 'px';
    } else hd.style.display = 'none';
  }
  // 起点手柄（前光标）：可往上/往下拖动微调从哪个字开始；只在本页可见时显示
  var sr = rectAtCharOff(sel.start);
  if (hs) {
    if (sr) {
      hs.style.display = 'block';
      hs.style.left = (sr.left - rb.left + 2) + 'px';
      hs.style.top = (sr.bottom - rb.top - 10) + 'px';
    } else hs.style.display = 'none';
  }
  // 选区在当前页有可见部分（高亮或末端手柄）才显示工具条；翻走了就先藏起来，翻回来 afterPageChange 会自动重画
  if (anyHl || er) positionSelToolbarPinned();
  else if (tb) tb.classList.add('hidden');
  // 已经选到本页最后一个字时，「下一页 ▸」按钮闪动提示：点它翻到下一页接着选
  var eb = $('selExtendBtn');
  if (eb) {
    var lastE = cur.blocks[cur.blocks.length - 1].e;
    var atEnd = false;
    if (S.turn === 'scroll') atEnd = sel.end >= lastE;
    else atEnd = (cur.page + 1 >= cur.pages) ? (sel.end >= lastE) : (sel.end >= Math.min(lastE, pageEndOffsetAt(cur.page)));
    eb.classList.toggle('pulse', atEnd);
  }
  syncVoiceFab();
}
// ====================== 语音选段：说「从…到…」自动选中并复制 ======================
var voiceSel = { from: '', to: '', armed: false, fromPos: null };   // fromPos: 说/填起点时记下的位置（字符偏移），翻页后按它算，不会因同句重复跑偏
var VSEL_PUNCT = /[\s\u3000，。！？、；：""''「」『』（）()《》〈〉【】·.,!?;:~…—\-]/g;
function normPhrase(s) { return toSimp(String(s || '')).replace(VSEL_PUNCT, ''); }
function chapterTextAll() { var s = ''; cur.blocks.forEach(function (b) { s += b.x; }); return s; }
function normInfo(txt) {
  var norm = '', idx = [], re = /[\s\u3000，。！？、；：""''「」『』（）()《》〈〉【】·.,!?;:~…—\-]/;
  for (var i = 0; i < txt.length; i++) {
    var c = txt.charAt(i);
    if (re.test(c)) continue;
    norm += c; idx.push(i);
  }
  return { norm: norm, idx: idx };
}
function lcsLen(a, b) {
  var m = a.length, n = b.length;
  if (!m || !n) return 0;
  var prev = new Array(n + 1), cur = new Array(n + 1), i, j;
  for (j = 0; j <= n; j++) prev[j] = 0;
  for (i = 1; i <= m; i++) {
    cur[0] = 0;
    for (j = 1; j <= n; j++) {
      cur[j] = (a.charAt(i - 1) === b.charAt(j - 1)) ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    }
    var tmp = prev; prev = cur; cur = tmp;
  }
  return prev[n];
}
var VSEL_SENT_END = '。！？!?…；;';
var VSEL_SENT_CLOSE = '”’」』）)》〉】"\')';
function vselBlockAt(off) {
  var bs = cur.blocks || [];
  for (var b = 0; b < bs.length; b++) if (off >= bs[b].s && off < bs[b].e) return bs[b];
  return null;
}
function vselSnapStart(s) {
  // 开头 1–2 字被语音听错/漏掉时：若离句首很近（≤4 字），回到句首（块首或句末标点后）
  var b = vselBlockAt(s); if (!b) return s;
  var txt = b.x, off = s - b.s, min = Math.max(0, off - 4);
  for (var k = off - 1; k >= min; k--) {
    var ch = txt.charAt(k);
    if (VSEL_SENT_END.indexOf(ch) >= 0) return b.s + k + 1;
    if (VSEL_SENT_CLOSE.indexOf(ch) >= 0 && k > 0 && VSEL_SENT_END.indexOf(txt.charAt(k - 1)) >= 0) return b.s + k + 1;
  }
  if (off <= 4) return b.s;
  return s;
}
function vselExtendEnd(e) {
  // 结尾补齐到本句句末（含标点）：向后最多看 4 个字；遇到逗号/顿号/冒号则视为本来就在句中，不多补
  var b = vselBlockAt(e - 1); if (!b) return e;
  var txt = b.x, off = e - b.s, max = Math.min(txt.length, off + 4);
  for (var k = off; k < max; k++) {
    var ch = txt.charAt(k);
    if (VSEL_SENT_END.indexOf(ch) >= 0) {
      var j = k + 1;
      while (j < txt.length && (VSEL_SENT_CLOSE.indexOf(txt.charAt(j)) >= 0 || VSEL_SENT_END.indexOf(txt.charAt(j)) >= 0)) j++;
      return b.s + j;
    }
    if ('，、,：:'.indexOf(ch) >= 0) return e;
  }
  return e;
}
function vselLcsAlign(P, W) {
  var pl = P.length, wl = W.length;
  if (!pl || !wl) return [];
  var dp = [], i, j;
  for (i = 0; i <= pl; i++) { dp.push([]); for (j = 0; j <= wl; j++) dp[i].push(0); }
  for (i = 1; i <= pl; i++) {
    for (j = 1; j <= wl; j++) {
      dp[i][j] = (P.charAt(i - 1) === W.charAt(j - 1)) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  var pairs = [];
  i = pl; j = wl;
  while (i > 0 && j > 0) {
    if (P.charAt(i - 1) === W.charAt(j - 1)) { pairs.push([i - 1, j - 1]); i--; j--; }
    else if (dp[i - 1][j] >= dp[i][j - 1]) i--; else j--;
  }
  pairs.reverse();
  return pairs;
}
// ===== 读音（同音字）匹配：语音听成“安详之美”也能对上书里的“安祥之美” =====
function vselPinyinMap() {
  if (window.__axPyMap) return window.__axPyMap;
  var raw = '';
  try { raw = (typeof AX_PINYIN_STR !== 'undefined') ? AX_PINYIN_STR : (window.AX_PINYIN_STR || ''); } catch (e) { raw = window.AX_PINYIN_STR || ''; }
  var m = {}, re = /([\u4e00-\u9fff])([a-z\/]+)/g, x;
  while ((x = re.exec(raw))) m[x[1]] = x[2].split('/');
  window.__axPyMap = m; return m;
}
function vselProns(info) {
  if (info._prons) return info._prons;
  var map = vselPinyinMap(), norm = info.norm, pr = new Array(norm.length), i;
  for (i = 0; i < norm.length; i++) pr[i] = map[norm.charAt(i)] || null;
  info._prons = pr;
  return pr;
}
function vselPyBySyl(info) {
  if (info._bySyl) return info._bySyl;
  var pr = vselProns(info), by = {}, i, k;
  for (i = 0; i < pr.length; i++) {
    if (!pr[i]) continue;
    for (k = 0; k < pr[i].length; k++) {
      var s = pr[i][k];
      if (!by[s]) by[s] = [];
      if (by[s][by[s].length - 1] !== i) by[s].push(i);
    }
  }
  info._bySyl = by;
  return by;
}
function vselSylHit(rd, syl) {
  if (!rd || !rd.length) return false;
  for (var i = 0; i < rd.length; i++) if (rd[i] === syl) return true;
  return false;
}
function vselSylOverlap(a, b) {
  if (!a || !b) return false;
  for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) return true;
  return false;
}
function vselPyFind(info, P, startI) {
  var map = vselPinyinMap(), pr = vselProns(info), n = P.length, i, k, j;
  if (!n || !pr.length) return null;
  var pRead = [];
  for (i = 0; i < n; i++) { var rd = map[P.charAt(i)]; if (!rd) return null; pRead.push(rd); }
  var by = vselPyBySyl(info), starts = [];
  for (k = 0; k < pRead[0].length; k++) {
    var arr = by[pRead[0][k]] || [];
    for (j = 0; j < arr.length; j++) if (arr[j] >= startI) starts.push(arr[j]);
  }
  starts.sort(function (x, y) { return x - y; });
  for (var si = 0; si < starts.length; si++) {
    var s = starts[si];
    if (s + n > pr.length) continue;
    var ok = true;
    for (i = 0; i < n; i++) {
      if (i === 0) { if (!vselSylOverlap(pr[s], pRead[0])) { ok = false; break; } }
      else if (!vselSylHit(pr[s + i], pRead[i][0]) && !vselSylOverlap(pr[s + i], pRead[i])) { ok = false; break; }
    }
    if (ok) return { s: info.idx[s], e: info.idx[s + n - 1] + 1, ns: s, ne: s + n, score: 0.95, fuzzy: false, pinyin: true, leadMiss: false, tailMiss: false };
  }
  return null;
}
function fuzzyFind(info, phrase, fromNorm) {
  var norm = info.norm, idx = info.idx, P = normPhrase(phrase);
  if (!P || !norm.length) return null;
  var startI = Math.max(0, fromNorm || 0);
  var posExact = norm.indexOf(P, startI);
  if (posExact >= 0) return { s: idx[posExact], e: idx[posExact + P.length - 1] + 1, ns: posExact, ne: posExact + P.length, score: 1, fuzzy: false, leadMiss: false, tailMiss: false };
  // 同音字不匹配（如“安详之美”↔“安祥之美”）：按读音对回原字
  var pyHit = vselPyFind(info, P, startI);
  if (pyHit) return pyHit;
  var pl = P.length, n = norm.length;
  if (pl < 2) return null;
  // 语音识别有同音/吞字时：以首字/末字/首二字/末二字 为锚，取对齐窗口做 LCS 对齐，只取“真正对上的首尾”
  var anchors = [], guard;
  function collect(sub, off) {
    if (!sub) return;
    var pos = norm.indexOf(sub, startI), g = 0;
    while (pos >= 0 && g < 240) { anchors.push(pos - off); pos = norm.indexOf(sub, pos + 1); g++; }
  }
  collect(P.charAt(0), 0);
  collect(P.charAt(pl - 1), pl - 1);
  if (pl >= 3) { collect(P.substr(0, 2), 0); collect(P.substr(pl - 2), pl - 2); }
  var seen = {}, best = null;
  for (var k = 0; k < anchors.length; k++) {
    var ws = anchors[k] - 2;
    if (ws < startI) ws = startI;
    if (ws > n - 1) ws = n - 1;
    if (seen['w' + ws]) continue; seen['w' + ws] = 1;
    var wl = Math.min(pl + 5, n - ws);
    var W = norm.substr(ws, wl);
    var pairs = vselLcsAlign(P, W);
    if (pairs.length < 2) continue;
    var sc = pairs.length / pl;
    if (sc < 0.62) continue;
    var firstPi = pairs[0][0], lastPi = pairs[pairs.length - 1][0];
    var firstWi = pairs[0][1], lastWi = pairs[pairs.length - 1][1];
    var cand = {
      a: ws + firstWi, b: ws + lastWi + 1, sc: sc,
      edgeOK: (firstPi === 0 ? 1 : 0) + (lastPi === pl - 1 ? 1 : 0),
      spanDiff: Math.abs((lastWi - firstWi + 1) - pl), ws: ws,
      leadMiss: firstPi > 0, tailMiss: lastPi < pl - 1
    };
    var better = false;
    if (!best) better = true;
    else if (cand.sc > best.sc + 1e-9) better = true;
    else if (Math.abs(cand.sc - best.sc) <= 1e-9) {
      if (cand.edgeOK > best.edgeOK) better = true;
      else if (cand.edgeOK === best.edgeOK && cand.spanDiff < best.spanDiff) better = true;
      else if (cand.edgeOK === best.edgeOK && cand.spanDiff === best.spanDiff && cand.a < best.a) better = true;
    }
    if (better) best = cand;
  }
  if (!best) return null;
  return { s: idx[best.a], e: idx[best.b - 1] + 1, ns: best.a, ne: best.b, score: best.sc, fuzzy: true, leadMiss: best.leadMiss, tailMiss: best.tailMiss };
}
function parseVoiceFromTo(raw) {
  var s = String(raw || '').replace(/\s+/g, '').replace(/^(嗯|啊|呃|那个|就是|请|帮我|给我)+/g, '');
  var m = s.match(/^(?:从|由|自)?(.{2,}?)(?:开始|起)?[，,。]?(?:一直|然后|再)?(?:到|至)(.{2,}?)(?:结束|为止|那里|那里结束|那里为止)?[。!！]?$/);
  if (m) {
    var a = m[1].replace(/^(从|由|自)/, ''), b = m[2];
    if (a.length >= 2 && b.length >= 2) return { from: a, to: b };
  }
  var m2 = s.match(/^(.{2,}?)(?:开始|起)[，,。]?(.{2,}?)(?:结束|为止)$/);
  if (m2 && m2[1].length >= 2 && m2[2].length >= 2) return { from: m2[1], to: m2[2] };
  return null;
}
function resetVoiceSelState() {
  var had = !!(voiceSel.armed || voiceSel.from || voiceSel.to || voiceSel.fromPos);
  voiceSel.armed = false; voiceSel.from = ''; voiceSel.to = ''; voiceSel.fromPos = null;
  if ($('vselFrom')) $('vselFrom').value = '';
  if ($('vselTo')) $('vselTo').value = '';
  updateVoiceArmedUI();
  return had;
}
function vselPageRange() {
  // 当前页的字符偏移区间 [s, e]（e 为本页最后一个字之后）
  if (!cur.ready || !cur.blocks || !cur.blocks.length) return null;
  var s, e;
  if (S.turn === 'scroll') { e = pageEndOffset(cur.page); s = cur.page <= 0 ? 0 : pageEndOffset(cur.page - 1); }
  else { e = pageEndOffsetAt(cur.page); s = cur.page <= 0 ? 0 : pageEndOffsetAt(cur.page - 1); }
  if (!(e > s)) return null;
  return { s: s, e: e };
}
function vselNormAt(info, charOff) {
  // 字符偏移 → 规范化文本下标（第一个字符偏移 >= charOff 的规范化字）
  var idx = info.idx, lo = 0, hi = idx.length;
  while (lo < hi) { var mid = (lo + hi) >> 1; if (idx[mid] < charOff) lo = mid + 1; else hi = mid; }
  return lo;
}
function vselFindPage(info, phrase, fromNorm) {
  // 只在当前页里找：命中位置必须落在当页（同一篇里别页有相同语句时，优先当页、不跑去别页）
  var pg = vselPageRange(); if (!pg) return null;
  var pi = vselNormAt(info, pg.s);
  var r = fuzzyFind(info, phrase, Math.max(pi, fromNorm || 0));
  if (r && r.s >= pg.s && r.s < pg.e) return r;
  return null;
}
function vselFindBest(info, phrase, fromNorm) {
  // 当页优先，但不能“将就”：当页命中的把握 >= 全章最佳时才用当页的（当页只是模糊蹭上、别处有更准的原句时仍用全章的）
  var rAll = fuzzyFind(info, phrase, fromNorm || 0);
  var rp = vselFindPage(info, phrase, fromNorm);
  if (rp && (!rAll || rp.score >= rAll.score - 1e-9)) return rp;
  return rAll;
}
function vselArmPos(rp, text) {
  // 记下起点的实际位置（字符偏移）：翻到别的页再说终点时按这里算，不会因同句重复而选偏
  return { s: (rp.fuzzy && rp.leadMiss) ? vselSnapStart(rp.s) : rp.s, e: rp.e, text: text, ch: cur.chapter, book: cur.bookId };
}
function vselFromPosValid(text) {
  var fp = voiceSel.fromPos, lastE = cur.blocks && cur.blocks.length ? cur.blocks[cur.blocks.length - 1].e : 0;
  return !!(voiceSel.armed && fp && fp.text === text && fp.ch === cur.chapter && fp.book === cur.bookId && fp.s >= 0 && fp.s < lastE && fp.e <= lastE);
}
function vselResolveFrom(info, text) {
  // 起点：已记住的起点位置优先（同一篇内）；否则先找当页、再找全章
  var r1 = null;
  if (vselFromPosValid(text)) {
    var fp = voiceSel.fromPos;
    r1 = { s: fp.s, e: fp.e, ns: vselNormAt(info, fp.s), ne: vselNormAt(info, fp.e), score: 1, leadMiss: false, saved: true };
  }
  if (!r1) r1 = vselFindBest(info, text, 0);
  if (!r1) return null;
  var startE = (r1.fuzzy && r1.leadMiss) ? vselSnapStart(r1.s) : r1.s;
  var ne = (typeof r1.ne === 'number') ? r1.ne : vselNormAt(info, r1.e);
  return { r1: r1, startE: startE, ne: ne };
}
function tryArmFrom(text) {
  var t = String(text || '').trim();
  if (normPhrase(t).length < 2) { toast('没听清，请再说一次', 2200); return; }
  if (!cur.book || !cur.ready) return;
  var info = normInfo(chapterTextAll());
  var r1 = vselFindBest(info, t, 0);
  if (!r1) { toast('这一章里没找到「' + t + '」，换一句试试（比如这句话开头的几个字）', 3200); return; }
  voiceSel.from = t; voiceSel.to = ''; voiceSel.armed = true;
  voiceSel.fromPos = vselArmPos(r1, t);
  var f = $('vselFrom'), tt = $('vselTo'); if (f) f.value = t; if (tt) tt.value = '';
  closeVoiceSel();
  updateVoiceArmedUI();
  toast('已记住起点。往后翻到要停的那一页，点顶部提示条或顶栏 🎤：说最后一句（也可说“到这里”选到本页末尾）', 3600);
}
function updateVoiceArmedUI() {
  var btn = document.querySelector('.tb-voice'); if (btn) btn.classList.toggle('armed', !!voiceSel.armed);
  var h = $('voiceHint'); if (!h) return;
  if (voiceSel.armed) {
    var t = voiceSel.from || '';
    if (t.length > 14) t = t.slice(0, 14) + '…';
    var el = $('voiceHintText'); if (el) el.textContent = '已记住起点「' + t + '」— 翻页后点这里：说最后一句';
    h.classList.remove('hidden');
  } else h.classList.add('hidden');
}
function clearVoiceArm(silent) {
  resetVoiceSelState();
  if (!silent) toast('已取消记住的起点', 1800);
}
function asstShowTab(tab, keepListen) {
  tab = (tab === 'sel') ? 'sel' : 'say';
  if (tab !== 'sel' && vselListen && vselListen.active && !keepListen) vselListenCancel();
  asst.tab = tab;
  var root = document.querySelector('#voiceSelModal .vsel-assistant');
  if (root) { root.classList.toggle('tab-say', tab === 'say'); root.classList.toggle('tab-sel', tab === 'sel'); }
  var ts = $('asstTabSay'), tl = $('asstTabSel');
  if (ts) ts.classList.toggle('active', tab === 'say');
  if (tl) tl.classList.toggle('active', tab === 'sel');
  var pane = $('asstPaneSay'); if (pane) pane.classList.toggle('hidden', tab !== 'say');
  var box = $('vselSelBox'); if (box) box.classList.toggle('hidden', tab !== 'sel');
  if (tab === 'sel' && typeof vselListenUI === 'function') vselListenUI();
  syncVselMoreLabel();
}
function asstTab(tab) { asstShowTab(tab); }
function toggleVselMore(force) {
  var b = $('vselSelBox'); if (!b) return;
  var toSel = (force === true) ? true : (force === false ? false : b.classList.contains('hidden'));
  asstShowTab(toSel ? 'sel' : 'say');
}
function syncVselMoreLabel() {
  var m = $('vselMore'), b = $('vselSelBox'); if (!m) return;
  var open = b && !b.classList.contains('hidden');
  m.textContent = '按句选段并复制（说“从……到……”）' + (open ? ' ▴' : ' ▾');
}
function openVoiceSel(auto) {
  var tv = voiceSel.to && voiceSel.to.indexOf('__') !== 0 ? voiceSel.to : '';
  if ($('vselFrom')) $('vselFrom').value = voiceSel.from || '';
  if ($('vselTo')) $('vselTo').value = tv;
  var hasFrom = !!(voiceSel.from && normPhrase(voiceSel.from).length >= 2);
  // 只有“已记住起点”（armed）才自动落到按句选段页；只是输入框里剩过字的不算，免得点开语音助手没法直接说指令
  var selMode = !!voiceSel.armed && hasFrom;
  var tip = $('vselArmedTip');
  if (tip) {
    if (voiceSel.armed && voiceSel.from) { tip.textContent = '已记住起点「' + voiceSel.from + '」——翻到要停的那一页，说最后一句；只记得开头就说「到这里」'; tip.classList.remove('hidden'); }
    else tip.classList.add('hidden');
  }
  var ai = $('asstInput'); if (ai) ai.value = '';
  $('voiceSelModal').classList.remove('hidden');
  // 已记住起点 / 已填起点：面板直接落到「按句选段复制」页；否则落到「说指令」页
  var vbx = document.querySelector('#voiceSelModal .vsel-assistant');
  if (vbx) vbx.classList.toggle('armed-mode', !!voiceSel.armed);
  asstShowTab(selMode ? 'sel' : 'say');
  asst.open = true;
  asst.stopByUser = false;      // 每次打开面板都默认“持续聆听”
  asstSyncContUI();
  if (asst.lastRaw || asst.lastReply) asstRenderLast(asst.lastRaw, asst.lastReply, asst.lastRes);
  if (!asst.listening) {
    asstShowLive(asst.tab === 'sel' ? '点麦克风说起点/终点' : '马上开始听，直接说就行…', '');
    asstShowHint(asst.tab === 'sel' ? ASST_HINT_DEF : ASST_HINT_DEF);
  }
  asstUpdateMicUI();
  syncVoiceFab();
  syncWake();
  if (auto) autoListenForPanel();
}
function autoListenForPanel() {
  // 点开语音助手 / 顶栏小麦克风：马上开始收音，不用再点圆形麦克风；说完一句自动接着听下一句（持续聆听）
  if (!asst.open) return;
  asst.stopByUser = false;
  if (asst.tab === 'sel') {
    setTimeout(function () {
      if (!asst.open || asst.tab !== 'sel' || asst.listening || vselListen.active) return;
      voiceSay((voiceSel.armed && normPhrase(voiceSel.from).length >= 2) ? 'to' : 'from');
    }, 80);
    return;
  }
  setTimeout(function () {
    if (!asst.open || asst.tab !== 'say' || asst.listening || vselListen.active) return;
    asstStartListen();
  }, 60);
}
function closeVoiceSel() {
  if (vselListen && vselListen.active) vselListenCancel();
  var m = $('voiceSelModal'); if (m) m.classList.add('hidden');
  asst.open = false;
  if (asst.relistenTimer) { clearTimeout(asst.relistenTimer); asst.relistenTimer = 0; }
  asst.relistenAfterReply = false;
  if (asst.listening) {
    if (window.Android && Android.speechCancel) { try { Android.speechCancel(); } catch (e) {} }
    asst.listening = false; asst.phase = '';
  }
  asstUpdateMicUI();
  asst.wakeListenPending = false; asst.nativeAckPending = false;
  try { syncWake(); } catch (e) {}
  setTimeout(function () { try { syncWake(); } catch (e) {} }, 600);
}
var vselListen = { target: '', active: false, phase: '', partial: '' };
function vselInputSync() {
  var f = $('vselFrom'), t = $('vselTo');
  if (f) { var nf = f.value.trim(); if (nf !== voiceSel.from) { voiceSel.from = nf; voiceSel.fromPos = null; } }
  if (t) {
    var tv = t.value.trim();
    if (tv.indexOf('（本页末尾）') < 0 && tv.indexOf('（本篇结尾）') < 0) voiceSel.to = tv;
  }
}
function vselInputFor(t) { return t === 'from' ? $('vselFrom') : (t === 'to' ? $('vselTo') : (t === 'ask' ? $('askInput') : null)); }
function vselLiveFor(t) { return t === 'ask' ? $('askLive') : $('vselLive'); }
function vselListenUI() {
  var on = !!(vselListen && vselListen.active), tg = vselListen ? vselListen.target : '';
  var bs = document.querySelectorAll('[data-vsel-listen]');
  [].forEach.call(bs, function (b) { b.classList.toggle('listening', on && b.getAttribute('data-vsel-listen') === tg); });
  var inps = document.querySelectorAll('.vsel-input.listening');
  [].forEach.call(inps, function (x) { x.classList.remove('listening'); });
  if (!on) {
    var l1 = $('vselLive'), l2 = $('askLive');
    if (l1) { l1.classList.add('hidden'); l1.textContent = ''; }
    if (l2) { l2.classList.add('hidden'); l2.textContent = ''; }
    return;
  }
  var el = vselLiveFor(tg); if (!el) return;
  el.classList.remove('hidden');
  var inp = vselInputFor(tg); if (inp) inp.classList.add('listening');
  if (vselListen.phase === 'processing') el.textContent = '听清了，正在填入…';
  else if (vselListen.partial) el.innerHTML = '🎤 听到：<b>' + asstEsc(vselListen.partial) + '</b>';
  else {
    var who = tg === 'from' ? '起点那句话' : (tg === 'to' ? '最后一句（也可说“到这里”）' : (tg === 'ask' ? '你的问题' : '“从……到……”'));
    el.innerHTML = '🎤 正在听，请说 <b>' + who + '</b>…（说完自动填入）';
  }
}
function vselOnState(st) {
  if (!vselListen.active) return;
  if (st === 'processing') vselListen.phase = 'processing';
  else if (st === 'ready' || st === 'speaking') vselListen.phase = 'listening';
  vselListenUI();
}
function vselOnPartial(text) {
  if (!vselListen.active || !text) return;
  vselListen.partial = text; vselListen.phase = 'heard';
  var inp = vselInputFor(vselListen.target); if (inp) inp.value = text;
  vselListenUI();
}
function vselListenEnd() {
  vselListen.active = false; vselListen.target = ''; vselListen.phase = ''; vselListen.partial = '';
  vselListenUI();
}
function vselListenCancel() {
  if (vselListen.active) { try { if (window.Android && Android.speechCancel) Android.speechCancel(); } catch (e) {} }
  vselListenEnd();
}
function voiceSay(target) {
  target = target || 'all';
  if (!window.Android) { toast('当前环境不支持系统语音识别，可以直接打字，或用输入法的语音输入（键盘上的麦克风）', 3000); return; }
  // 再点同一个 🎤：停止收音，已听到的内容会交回来
  if (vselListen.active && vselListen.target === target) {
    try { if (Android.speechStop) Android.speechStop(); } catch (e) {}
    vselListen.phase = 'processing'; vselListenUI();
    return;
  }
  if (vselListen.active) vselListenCancel();
  if (asst.listening) asstStopListen(true);
  if (ask.speaking) stopPlainSpeech();
  var avail = false;
  try { if (Android.speechAvailable) avail = !!Android.speechAvailable(); } catch (e) {}
  if (avail && Android.speechStart) {
    // 应用内实时听写（与语音助手同一个引擎）：不弹系统界面，边说边出字
    vselListen = { target: target, active: true, phase: 'starting', partial: '' };
    vselListenUI();
    setTimeout(function () { var lv = vselLiveFor(target); if (lv && lv.scrollIntoView) { try { lv.scrollIntoView({ block: 'center' }); } catch (e) {} } }, 30);
    try { Android.speechStart(target); }
    catch (e) { vselListenEnd(); toast('语音识别启动失败，可以直接打字', 2400); }
    return;
  }
  if (Android.startVoiceInput) {
    var prompt = target === 'from' ? '请说起始的那句话' : (target === 'to' ? '请说结束的那句话' : (target === 'ask' ? '请说出你的问题，比如：妄念很多怎么办' : '请说：从……到……'));
    try { Android.startVoiceInput(prompt, target); } catch (e) { toast('语音识别启动失败，可以直接打字', 2400); }
    return;
  }
  toast('当前环境不支持系统语音识别，可以直接打字，或用输入法的语音输入', 3000);
}
function vselPickCandidate(rs, fromNorm) {
  // 语音识别常给多个候选：选“能在本章对上（含同音字）”的那条，都能对上时优先当前页的；都不对上时退回第一条
  var info = normInfo(chapterTextAll()), best = '', bestSc = -1;
  for (var i = 0; i < rs.length && i < 8; i++) {
    var t = String(rs[i] || '').trim(); if (!t) continue;
    var rp = vselFindPage(info, t, fromNorm || 0);
    var ra = fuzzyFind(info, t, fromNorm || 0);
    var r = (rp && (!ra || rp.score >= ra.score - 1e-9)) ? rp : ra;
    if (r) { var sc = r.score + (r.pinyin ? 0.04 : 0) + (r === rp ? 0.2 : 0); if (sc > bestSc) { bestSc = sc; best = t; } }
  }
  if (best) return best;
  for (var k = 0; k < rs.length; k++) { var s = String(rs[k] || '').trim(); if (s) return s; }
  return '';
}
function onVoiceResult(p) {
  if (!p) return;
  var tgt = p.target || 'from';
  if (tgt === 'wake') { onWakeResult(p); return; }
  if (tgt === 'assistant') { asstOnVoiceResult(p); return; }
  vselListenEnd();
  if (!p.ok) { if (!p.cancelled) toast(p.error || '没听清，请再说一次', 2600); return; }
  var rs = p.results || [];
  if (tgt === 'all') {
    for (var i = 0; i < rs.length; i++) {
      var pr = parseVoiceFromTo(rs[i]);
      if (pr) { $('vselFrom').value = pr.from; $('vselTo').value = pr.to; voiceSel.from = pr.from; voiceSel.to = pr.to; voiceSelectGo(); return; }
    }
    // 没听出「从…到…」：把这句话当作起点记住（面板收起，翻页后再说终点）
    if (rs.length) { tryArmFrom(rs[0]); }
    return;
  }
  if (tgt === 'ask') { var pk = rs[0] || ''; if (pk) { if ($('askInput')) $('askInput').value = pk; askStart(pk, true); } return; }
  if (tgt === 'from') {
    if (!rs.length) return;
    var pf = vselPickCandidate(rs, 0);
    if (!pf) return;
    $('vselFrom').value = pf; voiceSel.from = pf; tryArmFrom(pf); return;
  }
  // 终点：先看有没有“到这里/到本页末尾”，否则挑最对得上的候选
  if (!rs.length) return;
  var pick = '';
  for (var e0 = 0; e0 < rs.length; e0++) { var s0 = String(rs[e0] || '').trim(); if (isChapEndPhrase(s0) || isPageEndPhrase(s0)) { pick = s0; break; } }
  if (!pick) pick = vselPickCandidate(rs, 0) || String(rs[0] || '').trim();
  if (!pick) return;
  var fr = (($('vselFrom') && $('vselFrom').value) || voiceSel.from || '').trim();
  if (isChapEndPhrase(pick)) {
    $('vselTo').value = '（本篇结尾）'; voiceSel.to = '__CHAP_END__';
    if (normPhrase(fr).length >= 2) { voiceSelectPageEnd('chap'); return; }
  } else if (isPageEndPhrase(pick)) {
    $('vselTo').value = '（本页末尾）'; voiceSel.to = '__PAGE_END__';
    if (normPhrase(fr).length >= 2) { voiceSelectPageEnd('page'); return; }
  }
  $('vselTo').value = pick; voiceSel.to = pick;
  if (normPhrase(fr).length >= 2) voiceSelectGo();   // 起点已记住 → 直接选中并复制
  else toast('已识别终点：' + pick + '；还差起点，请点①的 🎤 说起点', 2600);
}
function isPageEndPhrase(s) {
  var t = asstClean(s);
  return /^(到这里|到这|就到这里|到这页|到这页结束|到这一页|到这一页结束|到这一页最后|到这一页为止|到本页|到本页末尾|到本页最后|到本页结束|到本页为止|到页末|到页尾|到页尾结束|到此为止|到这里为止|到这里结束|就这样|就这样吧|好了|够了|可以了|选到这一页|选到本页|选到这里|到这里停)$/.test(t);
}
function isChapEndPhrase(s) {
  var t = asstClean(s);
  return /^(到本篇结尾|到本章结尾|到这一章结束|到这一篇结束|到本篇末尾|到本章末尾|到章末|到篇尾|到篇末|到结尾|到最末尾|到章末结束|选到本篇结尾|选到本章结尾|选到章末|到这一章最后|到这一篇最后)$/.test(t);
}
function finishVoiceSelect(start, end) {
  closeVoiceSel();
  voiceSel.armed = false; voiceSel.from = ''; voiceSel.to = ''; voiceSel.fromPos = null;
  if ($('vselFrom')) $('vselFrom').value = '';
  if ($('vselTo')) $('vselTo').value = '';
  updateVoiceArmedUI();
  enterCustomSel(start, end, pageOfOffset(start));
  var out = textBetween(start, end);
  copyOut(out);
  setTimeout(function () { toast('已选中并复制 ' + out.length + ' 字 · 可点「高亮 / 日签」', 2600); }, 600);
}
function voiceSelectGo() {
  if (!cur.book || !cur.ready) { toast('请先打开一本书'); return; }
  var f = ($('vselFrom').value || '').trim(), t = ($('vselTo').value || '').trim();
  voiceSel.from = f; voiceSel.to = t;
  if (normPhrase(f).length < 2) { toast('请先说说「从哪句话开始」', 2400); return; }
  var info = normInfo(chapterTextAll());
  var fr = vselResolveFrom(info, f);
  if (!fr) { toast('这一章里没找到「' + f + '」，换一句试试（比如这句话开头的几个字）', 3200); return; }
  var r1 = fr.r1, startE = fr.startE;
  voiceSel.fromPos = { s: startE, e: r1.e, text: f, ch: cur.chapter, book: cur.bookId };
  var lastE = cur.blocks.length ? cur.blocks[cur.blocks.length - 1].e : 0;
  var isChap = (t === '（本篇结尾）' || t === '__CHAP_END__' || isChapEndPhrase(t));
  if (t === '（本页末尾）' || t === '__PAGE_END__' || isPageEndPhrase(t) || isChap) {
    var endE = isChap ? lastE : pageEndOffsetAt(cur.page);
    if (endE <= startE + 1) { toast(isChap ? '起点已经是本篇最后一个字了' : '本页到起点就结束了，请翻到下一页再说「到这里」', 2600); return; }
    finishVoiceSelect(startE, endE); return;
  }
  if (normPhrase(t).length < 2) { toast('请再说说「到哪句话结束」，也可以说「到这里」选到本页末尾', 2800); return; }
  // 终点：优先当前页（起点之后、当页以内）且把握不低于全章最佳的；否则往起点之后的全章找
  var r2 = vselFindBest(info, t, fr.ne);
  if (!r2) {
    var r2b = fuzzyFind(info, t, 0);
    if (r2b && r2b.e > r1.s + 1) r2 = r2b;
  }
  if (!r2) { toast('在起点之后没找到「' + t + '」这句；也可以说「到这里」选到本页末尾', 3200); return; }
  if (r2.e <= startE) { toast('终点在起点前面了，请把两句顺序换一下', 2600); return; }
  var endE2 = vselExtendEnd(r2.e);
  if (endE2 <= startE + 1) endE2 = r2.e;
  finishVoiceSelect(startE, endE2);
}
// 选到本页末尾 / 本篇结尾：不记得（或说不出）最后一句也能选完
function voiceSelectPageEnd(which) {
  if (!cur.book || !cur.ready) { toast('请先打开一本书'); return; }
  var f = (($('vselFrom') && $('vselFrom').value) || voiceSel.from || '').trim();
  if (normPhrase(f).length < 2) { toast('请先说说从哪句话开始（点①的 🎤 说起点）', 2600); return; }
  var info = normInfo(chapterTextAll());
  var fr = vselResolveFrom(info, f);
  if (!fr) { toast('这一章里没找到「' + f + '」，换一句试试（比如开头几个字）', 3000); return; }
  var startE = fr.startE;
  var lastE = cur.blocks.length ? cur.blocks[cur.blocks.length - 1].e : 0;
  var end = (which === 'chap') ? lastE : pageEndOffsetAt(cur.page);
  if (end <= startE + 1) { toast(which === 'chap' ? '起点已经是本篇最后一个字了' : '本页到起点就结束了，请翻到你要停的那一页再说「到这里」', 2600); return; }
  finishVoiceSelect(startE, end);
}
function minVoiceSel() {
  vselInputSync();
  var f = voiceSel.from || '';
  if (!voiceSel.armed && cur.book && cur.ready && normPhrase(f).length >= 2) {
    // 手动打了起点再收起：本章里找得到就照样记住（优先当页），翻页回来还在
    var info = normInfo(chapterTextAll());
    var rp = vselFindBest(info, f, 0);
    if (rp) { voiceSel.armed = true; voiceSel.fromPos = vselArmPos(rp, f); }
  }
  var armed = !!voiceSel.armed;
  vselListenCancel();
  closeVoiceSel();
  updateVoiceArmedUI();
  if (armed) toast('已记住起点。翻到要停的那一页，点顶部提示条或顶栏 🎤：说最后一句（也可说“到这里”）', 2800);
  else toast('已收起，点顶栏 🎤 可再打开', 1600);
}
function enterCustomSel(anchor, end, targetPage) {
  if (!cur.blocks.length) return;
  var lastE = cur.blocks[cur.blocks.length - 1].e;
  end = clamp(end, anchor + 1, lastE);
  lastToolbarTouch = Date.now();
  try { window.getSelection().removeAllRanges(); } catch (e) {}
  var changed = targetPage != null && targetPage !== cur.page;
  sel = { start: anchor, end: end, text: textBetween(anchor, end), custom: true };
  extAnchor = anchor; lastAutoEnd = -1;
  $('selLayer').innerHTML = '';
  hideSelHandle();
  $('selToolbar').classList.add('hidden');
  if (changed) {
    if (S.turn === 'scroll') { cur.page = targetPage; var area = $('pageArea'); try { area.scrollTo({ top: targetPage * cur.pageH, behavior: 'smooth' }); } catch (e) { area.scrollTop = targetPage * cur.pageH; } updatePageUI(); afterPageChange(); }
    else setPage(targetPage, true, targetPage > cur.page ? 1 : -1);
  }
  syncVoiceFab();
  var delay = changed ? (S.turn === 'scroll' ? 140 : 380) : 40;
  setTimeout(function () { if (sel && sel.custom) { drawCustomSel(); vibrate(6); } }, delay);
  if (changed) {
    // 翻页动画/布局落定后再补画几次，保证下一页的高亮与手柄一定出现（个别机型 transitionend 不触发或来得晚）
    [700, 1200, 2000, 3000].forEach(function (ms) {
      setTimeout(function () { if (sel && sel.custom && cur.ready) drawCustomSel(); }, ms);
    });
  }
}
function offsetFromPoint(x, y) {
  var r = null;
  try {
    if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(x, y);
    else if (document.caretPositionFromPoint) { var p = document.caretPositionFromPoint(x, y); if (p && p.offsetNode) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); } }
  } catch (e) { r = null; }
  if (!r) return null;
  var el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
  if (!el || !el.closest || !el.closest('[data-i]')) return null;
  return offsetInContent(r.startContainer, r.startOffset, false);
}
function onSelDragMove(e) {
  if (!selDrag || !sel || !sel.custom) return;
  if (selDrag.id && e.pointerId != null && e.pointerId !== selDrag.id) return; // 只认开始拖动的那根手指
  if (e.cancelable) { try { e.preventDefault(); } catch (x) {} }
  if (e.pointerType === 'mouse' && e.buttons === 0) { onSelDragEnd(e); return; } // 鼠标在窗口外松开：结束拖动
  var t = (e.touches && e.touches.length) ? e.touches[0] : e;
  var x = t.clientX, y = t.clientY;
  var clip = $('pageClip').getBoundingClientRect();
  var lastE = cur.blocks[cur.blocks.length - 1].e;
  if (selDrag.which === 'start') {
    // 拖起点手柄（前光标）：在起点所在页内移动；手指到第一行以上 = 本页第一个字；始终至少保留 1 个字
    var soff = null;
    if (S.turn !== 'scroll') {
      var pageFirst = cur.page <= 0 ? 0 : pageEndOffsetAt(cur.page - 1);
      var fr = rectAtCharOff(pageFirst);
      if (fr && y <= fr.top + 6) soff = pageFirst;
    }
    if (soff == null) {
      soff = offsetFromPoint(x, y);
      if (soff == null) soff = offsetFromPoint(clamp(x, clip.left + 3, clip.right - 3), clamp(y, clip.top + 3, clip.bottom - 3));
      if (soff == null) return;
      soff = clamp(soff, 0, sel.end - 1);
      // 候选必须在本页可见（防 caret 在空白/页外拿到别页的偏移导致跳动），否则保持原选区不动
      if (soff < sel.end - 1 && !rectAtCharOff(soff)) return;
    }
    if (soff > sel.end - 1) soff = sel.end - 1;
    if (soff < 0) soff = 0;
    if (soff !== sel.start) {
      sel.start = soff; extAnchor = soff; sel.text = textBetween(sel.start, sel.end);
      drawCustomSel();
    }
    return;
  }
  var maxEnd = (S.turn === 'scroll') ? lastE : Math.min(lastE, pageEndOffsetAt(cur.page));
  if (maxEnd <= sel.start) return;
  var off = null;
  if (S.turn !== 'scroll') {
    // 手指进入本页最后一行（或更低）就视为拖到本页最后一个字：
    // 末行右侧/页底空白区里 caretRangeFromPoint 会返回 null 或乱跳到上一行/别的页，造成光标乱窜、回缩
    var lastR = rectAtCharOff(maxEnd - 1);
    if (lastR && y >= lastR.top - 4) off = maxEnd;
  }
  if (off == null) {
    off = offsetFromPoint(x, y);
    if (off == null) {
      // 手指滑出文本区域（页边空白、段落空隙）时取不到字：把坐标夹回页面内再取一次，避免拖到一半突然「卡死」
      off = offsetFromPoint(clamp(x, clip.left + 3, clip.right - 3), clamp(y, clip.top + 3, clip.bottom - 3));
    }
    if (off == null) return;
    off = clamp(off, sel.start + 1, maxEnd);
    // 校验候选位置确实落在本页可见文字上；否则是 caret 拿到了别的页/空白的偏移，丢弃（保持原选区不动）
    if (off < maxEnd && !rectAtCharOff(off)) return;
  }
  off = clamp(off, sel.start + 1, maxEnd);
  if (off !== sel.end) {
    sel.end = off; sel.text = textBetween(sel.start, sel.end);
    drawCustomSel();
  }
}
function onSelDragEnd(e) {
  if (!selDrag) return;
  if (e && e.pointerId != null && selDrag.id != null && e.pointerId !== selDrag.id) return;
  selDrag = null;
  lastSelDragEnd = Date.now();
  window.removeEventListener('pointermove', onSelDragMove);
  window.removeEventListener('pointerup', onSelDragEnd);
  window.removeEventListener('pointercancel', onSelDragEnd);
  var rd = $('reader'); if (rd) rd.classList.remove('sel-dragging');
  if (sel && sel.custom) {
    // 清掉系统自己的原生选区：否则松手后它会冒出来把自绘的跨页选区顶掉
    try { window.getSelection().removeAllRanges(); } catch (x) {}
    lastToolbarTouch = Date.now(); drawCustomSel();
  }
}
function onSelLayerDown(e) {
  var h = e.target && e.target.closest ? e.target.closest('.sel-handle') : null;
  if (!h || !sel || !sel.custom) return;
  e.preventDefault(); e.stopPropagation();
  if (e.pointerId != null && h.setPointerCapture) { try { h.setPointerCapture(e.pointerId); } catch (x) {} }
  selDrag = { id: e.pointerId || 1, which: (h.id === 'selHandleStart') ? 'start' : 'end' };
  lastToolbarTouch = Date.now();
  var rd = $('reader'); if (rd) rd.classList.add('sel-dragging'); // 拖动时隐藏工具条，让出手指空间
  window.addEventListener('pointermove', onSelDragMove, { passive: false });
  window.addEventListener('pointerup', onSelDragEnd);
  window.addEventListener('pointercancel', onSelDragEnd);
}
function selExtend() {
  if (!sel || !cur.ready || !cur.blocks.length) return;
  if (extAnchor == null) extAnchor = sel.start;
  var anchor = extAnchor;
  var lastE = cur.blocks[cur.blocks.length - 1].e;
  if (S.turn === 'scroll' || cur.page + 1 >= cur.pages) {
    if (sel.end >= lastE) { toast('已选到本章末尾（共 ' + sel.text.length + ' 字）', 2000); return; }
    if (sel.custom) {
      sel.end = lastE; sel.text = textBetween(anchor, lastE);
      drawCustomSel(); vibrate(6);
    } else {
      enterCustomSel(anchor, lastE, cur.page);
    }
    return;
  }
  // 点一次只翻一页：翻到下一页，并在下一页开头先保留约 12 个字，光标停在那里，可继续往下拉
  var target = cur.page + 1;
  var nextStart = pageEndOffsetAt(cur.page);
  // 校准 nextStart 到“目标页第一个字”：个别机型列边界取整会让末尾偏移差几个字，不校准的话下一页可能整页没选中、手柄也不出来
  var g = 0;
  while (nextStart < lastE && pointPageIdx(nextStart) < target && g++ < 200) nextStart++;
  while (nextStart > 0 && pointPageIdx(nextStart - 1) >= target && g++ < 400) nextStart--;
  var end = Math.min(lastE, nextStart + 12);
  if (end <= anchor) end = Math.min(lastE, anchor + 12);
  if (end <= anchor) return;
  enterCustomSel(anchor, end, target);
}
function showSelToolbar(range) {
  var tb = $('selToolbar'); tb.classList.remove('hidden');
  tb.style.transform = ''; tb.style.bottom = '';
  // 跨页选区只取当前页（视口）内可见的片段来定位工具条
  var area = $('pageArea').getBoundingClientRect();
  var rects = range.getClientRects(), vis = [], i, q;
  for (i = 0; i < rects.length; i++) {
    q = rects[i];
    if (q.width < 2 || q.height < 2) continue;
    if (q.right > area.left - 2 && q.left < area.right + 2 && q.bottom > area.top + 2 && q.top < area.bottom - 2) vis.push(q);
  }
  var th = tb.offsetHeight || 86, tw = tb.offsetWidth || 300;
  var left, top;
  if (!vis.length) {
    var r = range.getBoundingClientRect();
    left = clamp(r.left + r.width / 2 - tw / 2, 8, Math.max(8, window.innerWidth - tw - 8));
    top = clamp(r.top - th - 10, 8, Math.max(8, window.innerHeight - th - 8));
  } else {
    var first = vis[0], last = vis[vis.length - 1];
    left = clamp((first.left + last.right) / 2 - tw / 2, 8, Math.max(8, window.innerWidth - tw - 8));
    top = first.top - th - 10;
    if (top < 8) top = last.bottom + 12;
    top = clamp(top, 8, Math.max(8, window.innerHeight - th - 8));
  }
  tb.style.left = left + 'px'; tb.style.top = top + 'px';
  // 颜色选中态
  [].forEach.call($('selColors').children, function (d, i) { d.classList.toggle('active', COLORS[i] === (S.selColor || 'yellow')); });
}
function hideSel() { $('selToolbar').classList.add('hidden'); var sl = $('selLayer'); if (sl) sl.innerHTML = ''; hideSelHandle(); var rd = $('reader'); if (rd) rd.classList.remove('sel-dragging'); if (sel) { sel = null; } extAnchor = null; lastAutoEnd = -1; selDrag = null; lastConvSig = ''; syncVoiceFab(); }
function clearSelectionOnly() {
  try { window.getSelection().removeAllRanges(); } catch (e) {}
  $('selToolbar').classList.add('hidden'); var sl = $('selLayer'); if (sl) sl.innerHTML = '';
  hideSelHandle();
  var rd = $('reader'); if (rd) rd.classList.remove('sel-dragging');
  sel = null; extAnchor = null; lastAutoEnd = -1; selDrag = null; lastConvSig = '';
  syncVoiceFab();
}
function setSelColor(c) {
  S.selColor = c; persist();
  if (!sel) return;
  // 已选颜色立即转为高亮
  selAction('hl');
}
function selAction(action) {
  if (!sel) return;
  var s = sel;
  if (action === 'copy') { copyOut(s.text); clearSelectionOnly(); return; }
  if (action === 'hl' || action === 'ul') {
    addAnnotation({ chapter: cur.chapter, start: s.start, end: s.end, text: s.text, type: action, color: S.selColor || 'yellow', note: '', tags: [] });
    clearSelectionOnly(); vibrate(10); toast(action === 'hl' ? '已高亮' : '已划线');
    return;
  }
  if (action === 'note' || action === 'tag') {
    openNoteEditor(null, { mode: 'new', type: (action === 'tag' ? 'hl' : 'hl'), noteOnly: action === 'note', tagFocus: action === 'tag', sel: s });
    return;
  }
  if (action === 'speak') {
    var from = s.start;
    clearSelectionOnly();
    startTTS(from);
    return;
  }
  if (action === 'diary') {
    clearSelectionOnly();
    openDiaryModal({ text: s.text, bookId: cur.bookId, chapter: cur.chapter });
    return;
  }
}

// ====================== 笔记编辑弹窗 ======================
function allTags() {
  var set = {};
  TAG_PRESET.forEach(function (t) { set[t] = 1; });
  getNotes(cur.bookId).forEach(function (n) { (n.tags || []).forEach(function (t) { set[t] = 1; }); });
  return Object.keys(set);
}
function openNoteEditor(id, opt) {
  opt = opt || {};
  if (id) {
    var n = noteById(id); if (!n) return;
    editor = { id: id, mode: 'edit', type: n.type, color: n.color, note: n.note || '', tags: (n.tags || []).slice(), sel: { start: n.start, end: n.end, text: n.text }, chapter: n.chapter };
  } else {
    editor = { id: null, mode: 'new', type: opt.type || 'hl', color: S.selColor || 'yellow', note: '', tags: [], sel: opt.sel, chapter: cur.chapter, tagFocus: !!opt.tagFocus };
  }
  $('noteEditorTitle').textContent = editor.tagFocus && !id ? '添加标签' : (id ? '编辑笔记' : '笔记');
  $('noteQuote').textContent = editor.sel.text.length > 120 ? editor.sel.text.slice(0, 120) + '…' : editor.sel.text;
  $('noteText').value = editor.note;
  $('noteTags').value = '';
  $('noteDeleteBtn').classList.toggle('hidden', !id);
  renderTagSuggest();
  renderNoteColors();
  $('noteEditor').classList.remove('hidden');
  if (editor.tagFocus) setTimeout(function () { try { $('noteTags').focus(); } catch (e) {} }, 120);
  else if (!id) setTimeout(function () { try { $('noteText').focus(); } catch (e) {} }, 120);
}
function renderTagSuggest() {
  var box = $('tagSuggest');
  box.innerHTML = allTags().map(function (t) {
    var on = editor.tags.indexOf(t) >= 0;
    return '<span class="ntag' + (on ? ' on' : '') + '" onclick="App.toggleEditorTag(\'' + esc(t) + '\')">' + esc(t) + '</span>';
  }).join('');
}
function renderNoteColors() {
  [].forEach.call($('noteColors').children, function (d) { d.classList.toggle('active', d.getAttribute('data-c') === editor.color); });
}
function toggleEditorTag(t) {
  var i = editor.tags.indexOf(t); if (i >= 0) editor.tags.splice(i, 1); else editor.tags.push(t);
  renderTagSuggest();
}
function pickNoteColor(c) { editor.color = c; renderNoteColors(); }
function closeNoteEditor() { $('noteEditor').classList.add('hidden'); editor = null; }
function saveNoteEditor() {
  if (!editor) return;
  var note = ($('noteText').value || '').trim();
  var extra = ($('noteTags').value || '').split(/[\s,，、;；]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  var tags = editor.tags.slice();
  extra.forEach(function (t) { if (tags.indexOf(t) < 0) tags.push(t); });
  if (editor.mode === 'edit') {
    var arr = getNotes(cur.bookId);
    var n = arr.filter(function (x) { return x.id === editor.id; })[0];
    if (n) { n.note = note; n.tags = tags; n.color = editor.color; n.ts = editTs(n.ts); }
    saveNotes(cur.bookId, arr); renderMarks();
  } else {
    if (!note && !tags.length) { toast('请写点笔记或选个标签'); return; }
    addAnnotation({ chapter: editor.chapter, start: editor.sel.start, end: editor.sel.end, text: editor.sel.text, type: editor.type, color: editor.color, note: note, tags: tags });
    clearSelectionOnly();
  }
  closeNoteEditor();
  toast('已保存');
  if (!$('notesPanel').classList.contains('hidden')) renderNotes();
}
function editTs(t) { return Date.now(); }
function deleteEditingNote() {
  if (!editor || !editor.id) return;
  var id = editor.id; closeNoteEditor(); deleteAnnotation(id); toast('已删除');
}

// 点击已有标注
// 触摸左右滑动翻页（仅分页模式；正在选字时不触发）
var touchStart = null, lastSwipeAt = 0;
function onAreaTouchStart(e) {
  if (S.turn === 'scroll' || !e.touches || e.touches.length !== 1) { touchStart = null; return; }
  var selection = window.getSelection();
  if (selection && !selection.isCollapsed) { touchStart = null; return; }
  var t = e.touches[0];
  touchStart = { x: t.clientX, y: t.clientY, t: Date.now() };
}
function onAreaTouchEnd(e) {
  if (!touchStart || !e.changedTouches || !e.changedTouches.length) { touchStart = null; return; }
  var t = e.changedTouches[0];
  var dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y, dt = Date.now() - touchStart.t;
  touchStart = null;
  if (dt > 800) return;
  var selection = window.getSelection();
  if (selection && !selection.isCollapsed) return;
  if (sel && !sel.custom) return;
  if (Math.abs(dx) > 55 && Math.abs(dy) < 60) {
    lastSwipeAt = Date.now();
    if (dx < 0) nextPage(); else prevPage();
  }
}
function onContentClick(e) {
  if (sel && sel.custom) { if (Date.now() - lastSelDragEnd < 400) return; clearSelectionOnly(); return; }
  if (sel || Date.now() - lastSwipeAt < 380) return;
  var t = e.target;
  if (t && t.closest && t.closest('.fold-btn')) return; // 点「展开/收起白话译文」按钮不触发翻页/沉浸切换
  if (t && t.closest && t.closest('.audio-card')) return; // 原音卡片内的点击不触发翻页/沉浸切换
  var id = t && t.getAttribute ? (t.getAttribute('data-id') || (t.closest ? (t.closest('[data-id]') || { getAttribute: function () { return null; } }).getAttribute('data-id') : null)) : null;
  if (id) {
    var n = noteById(id);
    if (n) { openNoteEditor(id); e.stopPropagation(); return; }
  }
  // 翻页 / 沉浸切换
  var selection = window.getSelection();
  if (selection && !selection.isCollapsed) return;
  if (S.turn === 'scroll') { toggleBars(); return; }
  var area = $('pageArea'); var r = area.getBoundingClientRect();
  var x = (e.clientX - r.left) / r.width;
  if (x < 0.24) prevPage();
  else if (x > 0.76) nextPage();
  else toggleBars();
}
var barsHidden = false;
function toggleBars() {
  barsHidden = !barsHidden;
  ['topBar', 'bottomBar', 'pageInfo'].forEach(function (id) { $(id).style.visibility = barsHidden ? 'hidden' : 'visible'; });
  syncVoiceFab();
}

// ====================== 笔记面板 ======================
function openNotes() {
  if (!cur.book) return;
  renderNotes();
  $('notesPanel').classList.remove('hidden'); $('mask').classList.remove('hidden');
}
function setNoteFilter(f) {
  noteFilter = f;
  [].forEach.call($('notesFilter').children, function (b) { b.classList.toggle('active', b.getAttribute('data-f') === f); });
  renderNotes();
}
function renderNotes() {
  var list = $('notesList'); if (!list) return;
  var arr = getNotes(cur.bookId).slice();
  if (noteFilter === 'note') arr = arr.filter(function (n) { return n.note && n.note.trim(); });
  if (noteFilter === 'hl') arr = arr.filter(function (n) { return !(n.note && n.note.trim()); });
  arr.sort(function (a, b) { return (a.chapter - b.chapter) || (a.start - b.start); });
  if (!arr.length) {
    list.innerHTML = '<div class="empty-tip">还没有笔记或划线。<br>阅读时长按选中文字，就能高亮、划线、写笔记、加标签、复制，或从那句话开始朗读。</div>';
    return;
  }
  var chapterCache = {};
  list.innerHTML = arr.map(function (n) {
    var ct = cur.book.chapters[n.chapter] ? cur.book.chapters[n.chapter].title : '';
    var dt = new Date(n.ts || Date.now());
    var ds = (dt.getMonth() + 1) + '-' + dt.getDate();
    var quote = n.text.length > 64 ? n.text.slice(0, 64) + '…' : n.text;
    var tags = (n.tags || []).map(function (t) { return '<span class="ntag">' + esc(t) + '</span>'; }).join('');
    return '<div class="note-card">' +
      '<div class="note-top"><span class="note-chapter">' + esc(ct) + '</span><span>' + (n.type === 'ul' ? '划线' : '高亮') + ' · ' + ds + '</span></div>' +
      '<div class="note-quote ' + (n.type === 'ul' ? 'ul ' : '') + 'c-' + n.color + '" onclick="App.jumpToNote(\'' + n.id + '\')">' + esc(quote) + '</div>' +
      (n.note ? '<div class="note-text">' + esc(n.note) + '</div>' : '') +
      (tags ? '<div class="note-tags">' + tags + '</div>' : '') +
      '<div class="note-actions"><button onclick="App.diaryFromNote(\'' + n.id + '\')">日签</button><button onclick="App.jumpToNote(\'' + n.id + '\')">定位</button><button onclick="App.editNote(\'' + n.id + '\')">编辑</button>' +
      '<button class="danger" onclick="App.removeNote(\'' + n.id + '\')">删除</button></div>' +
      '</div>';
  }).join('');
}
function jumpToNote(id) {
  var n = noteById(id); if (!n) return;
  closePanels();
  if (tts.active) stopTts();
  if (n.chapter !== cur.chapter) {
    loadChapter(n.chapter, { offset: n.start });
  } else {
    var c = cur.book.chapters[cur.chapter];
    var g = foldGroupAtOffset(c, n.start);
    if (g && c.folds && c._foldOpen && !c._foldOpen[g]) {
      c._foldOpen[g] = true;
      rerenderChapterAfterFold(n.start);
    } else {
      var p = pageOfOffset(n.start); setPage(p, true, p >= cur.page ? 1 : -1);
    }
  }
}
function editNote(id) { openNoteEditor(id); }
function removeNote(id) { deleteAnnotation(id); toast('已删除'); }

// ====================== 内置原音（大悲咒 · 耕云导师亲诵等） ======================
var audioSwitchTimer = null;
function audioCfg() { return (cur && AUDIO_BOOKS[cur.bookId]) || null; }
function syncAudioBar() {
  var bar = $('audioBar'), mini = $('audioMini'); if (!bar) return;
  var cfg = audioCfg();
  var avail = cfg && !$('reader').classList.contains('hidden');
  if (!avail) {
    bar.classList.add('hidden'); audio.min = false;
    if (mini) mini.classList.add('hidden');
    syncMinis(); positionTtsBar(); syncVoiceFab(); return;
  }
  var tr = cfg.tracks[audio.idx] || cfg.tracks[0];
  $('audioTitle').textContent = audio.title || tr.name;
  var st = audio.state === 'playing' ? '播放中' : audio.state === 'loading' ? '缓冲中…' : audio.state === 'paused' ? '已暂停' : audio.state === 'error' ? '播放出错' : '待播放';
  $('audioSub').textContent = (audio.baseSub || tr.sub) + ' · ' + st;
  $('audioToggleBtn').textContent = (audio.state === 'playing' || audio.state === 'loading') ? '⏸' : '▶';
  $('audioTracks').innerHTML = cfg.tracks.map(function (t, i) {
    return '<button class="audio-track' + (i === audio.idx ? ' on' : '') + '" onclick="App.audioPlay(' + i + ')">' + esc(t.name) + '</button>';
  }).join('');
  updateAudioLoopUI();
  var minimized = !!audio.min;
  bar.classList.toggle('hidden', minimized);
  if (mini) {
    mini.classList.toggle('hidden', !minimized);
    var active = audio.state === 'playing' || audio.state === 'loading';
    mini.textContent = (active ? '原音播放中' : audio.state === 'paused' ? '原音已暂停' : '原音') + ' ▴';
    mini.classList.toggle('on', active);
  }
  syncMinis();
  positionTtsBar();
  syncVoiceFab();
}
// 朗读条避让原音播放条（原音条高度随屏宽变化，按实际高度算）
function positionTtsBar() {
  var tb = $('ttsBar'), ab = $('audioBar');
  if (!tb) return;
  if (ab && !ab.classList.contains('hidden') && !tb.classList.contains('hidden')) tb.style.bottom = (ab.offsetHeight + 66 + 8) + 'px';
  else tb.style.bottom = '';
}
function audioPlay(idx) {
  if (idx === undefined || idx === null) idx = audio.idx;
  var cfg = audioCfg(); if (!cfg) return;
  var tr = cfg.tracks[idx]; if (!tr) return;
  var switching = audio.active || audio.state === 'playing' || audio.state === 'paused' || audio.state === 'loading';
  if (ask.speaking) stopPlainSpeech();
  if (tts.active) stopTts();
  clearTimeout(audioSwitchTimer);
  audio.idx = idx; audio.title = tr.name; audio.baseSub = tr.sub; audio.state = 'loading'; audio.active = true;
  syncAudioBar();
  if (!window.Android || !Android.audioPlay) { audio.state = 'idle'; audio.active = false; syncAudioBar(); toast('当前环境不支持播放原音'); return; }
  if (switching) {
    try { Android.audioStop(); } catch (e) {}
    audioSwitchTimer = setTimeout(function () {
      audio.state = 'loading'; audio.active = true; syncAudioBar();
      try { Android.audioPlay(tr.asset, tr.name, tr.sub); pushAudioLoop(); } catch (e) { audio.state = 'error'; syncAudioBar(); toast('原音播放失败'); }
    }, 280);
  } else {
    try { Android.audioPlay(tr.asset, tr.name, tr.sub); pushAudioLoop(); } catch (e) { audio.state = 'error'; syncAudioBar(); toast('原音播放失败'); }
  }
}
function audioToggle() {
  var cfg = audioCfg(); if (!cfg) return;
  if (audio.state === 'playing' || audio.state === 'loading') { try { Android.audioPause(); } catch (e) {} }
  else if (audio.state === 'paused') { try { Android.audioResume(); } catch (e) {} }
  else audioPlay(audio.idx);
}
function audioStop() {
  clearTimeout(audioSwitchTimer);
  if (window.Android && Android.audioStop) { try { Android.audioStop(); } catch (e) {} }
  audio.state = 'idle'; audio.active = false; audio.min = false; syncAudioBar();
}
function pushAudioLoop() { try { if (window.Android && Android.audioSetLoop) Android.audioSetLoop(!!S.audioLoop); } catch (e) {} }
function updateAudioLoopUI() {
  var c = $('audioLoopChip'); if (!c) return;
  c.classList.toggle('on', !!S.audioLoop);
  c.textContent = '循环播放：' + (S.audioLoop ? '开' : '关');
}
function toggleAudioLoop() {
  S.audioLoop = !S.audioLoop; persist(); syncSettingsUI(); pushAudioLoop();
  toast(S.audioLoop ? '原音循环播放：开（播完自动重播）' : '原音循环播放：关（播完停止）', 1800);
}
function minAudioBar() { if (!audioCfg()) return; audio.min = true; syncAudioBar(); }
function restoreAudioBar() { audio.min = false; syncAudioBar(); }
function syncMinis() {
  var tm = $('ttsMini'), am = $('audioMini');
  if (tm && am) tm.classList.toggle('bump', !am.classList.contains('hidden') && !tm.classList.contains('hidden'));
}
function onAudioState(payload) {
  if (!payload) return;
  var st = payload.state || 'idle';
  if (st !== 'playing' && st !== 'loading' && st !== 'paused' && st !== 'idle' && st !== 'stopped' && st !== 'error') return;
  var was = audio.state;
  audio.state = st;
  var cfg = audioCfg();
  if (cfg && payload.asset) {
    for (var i = 0; i < cfg.tracks.length; i++) {
      if (cfg.tracks[i].asset === payload.asset) {
        audio.idx = i;
        if (audio.state !== 'stopped' && audio.state !== 'idle') { audio.title = cfg.tracks[i].name; audio.baseSub = cfg.tracks[i].sub; }
        break;
      }
    }
  }
  if (audio.state === 'playing' || audio.state === 'loading' || audio.state === 'paused') audio.active = true;
  else {
    audio.active = false;
    if (audio.state === 'error') toast('原音播放出错' + (payload.message ? '：' + payload.message : ''));
    else if (audio.state === 'idle' && was === 'playing') toast('原音播放完毕');
  }
  syncAudioBar();
  try { syncWake(); } catch (e) {}
}

// ====================== 朗读 ======================
function splitLong(text, base) {
  // text: 片段字符串；返回 [{x,s,e}]
  var out = [];
  if (text.length <= 96) { out.push({ x: text, s: base, e: base + text.length }); return out; }
  // 不用后顾正则（Safari/iOS 16.4 以前不支持，会整份脚本语法报错），手动按标点切
  var parts = [], _st = 0;
  for (var _ci = 0; _ci < text.length; _ci++) {
    var _ch = text.charAt(_ci);
    if (_ch === '，' || _ch === ',' || _ch === '、' || _ch === '：' || _ch === ':' || _ch === '；' || _ch === ';') {
      parts.push(text.slice(_st, _ci + 1)); _st = _ci + 1;
    }
  }
  if (_st < text.length) parts.push(text.slice(_st));
  if (!parts.length) parts.push(text);
  var buf = '', bs = base;
  function flush() {
    if (!buf) return;
    if (buf.length > 96) {
      for (var k = 0; k < buf.length; k += 96) out.push({ x: buf.slice(k, k + 96), s: bs + k, e: bs + Math.min(buf.length, k + 96) });
    } else out.push({ x: buf, s: bs, e: bs + buf.length });
    bs += buf.length; buf = '';
  }
  parts.forEach(function (p) { if (buf.length + p.length > 96) flush(); buf += p; });
  flush();
  return out;
}
function buildSentences() {
  var sents = [];
  var ENDS = '。！？!?；;…', TAIL = '”’」』）)]', CONT = '，,、：:';
  cur.blocks.forEach(function (bl, bi) {
    var text = bl.x, n = text.length, i = 0, pieces = [];
    if (bl.t === 'fold' || bl.t === 'note') return;   // 折叠按钮、校勘记不朗读
    if (!/[\u4e00-\u9fffA-Za-z0-9]/.test(text)) return;   // 至少要有一个可读的字（纯标点/符号的块跳过）
    // 逐字扫描断句：句末标点(+连续标点/收尾引号括号)才算断句；
    // 若标点后紧跟逗号/顿号/冒号（如“……，”“什么？”、“什么？”），说明还在句中，不断开
    while (i < n) {
      if (text.charAt(i) === '\n') { i++; continue; }
      var st = i, j = i, hi = -1;
      while (j < n) {
        var ch = text.charAt(j);
        if (ch === '\n') { hi = j; break; }
        if (ENDS.indexOf(ch) >= 0) {
          var k = j + 1;
          while (k < n && ENDS.indexOf(text.charAt(k)) >= 0) k++;
          while (k < n && TAIL.indexOf(text.charAt(k)) >= 0) k++;
          if (k < n && CONT.indexOf(text.charAt(k)) >= 0) { j = k; continue; }
          hi = k; break;
        }
        j++;
      }
      if (hi < 0) hi = n;
      pieces.push([st, hi]);
      i = hi;
    }
    pieces.forEach(function (rg) {
      var s = rg[0], e = rg[1];
      var raw = text.slice(s, e);
      var lead = raw.length - raw.replace(/^\s+/, '').length;
      var body = raw.trim();
      if (!body) return;
      if (!/[\u4e00-\u9fffA-Za-z0-9]/.test(body)) return; // 纯标点片段（如单独一个“。”）不送去朗读
      var base = bl.s + s + lead;
      var mLead = body.match(/^[，,、：:；;。.]+/);   // 片段开头残留的标点不送去朗读（避免 TTS 从逗号起读）
      if (mLead) { base += mLead[0].length; body = body.slice(mLead[0].length); }
      if (!body) return;
      var arr = splitLong(body, base);
      arr.forEach(function (x, k) { x.block = bi; x.soft = (k < arr.length - 1); sents.push(x); });
    });
  });
  return sents;
}
function startTTS(fromChar) {
  if (!cur.book || !cur.ready) return;
  // 问书朗读 / 原音在播时先停掉，避免两个声音叠在一起
  if (ask.speaking) stopPlainSpeech();
  if (audio.state === 'playing' || audio.state === 'loading') { try { if (window.Android && Android.audioPause) Android.audioPause(); } catch (e) {} }
  var sents = buildSentences();
  if (!sents.length) { toast('本章没有可朗读的内容'); return; }
  tts.sentences = sents; tts.holdFollow = false;
  tts.curRange = null; clearOverlay();
  var off = (typeof fromChar === 'number') ? fromChar : cur.anchor;
  var idx = 0;
  for (var i = 0; i < sents.length; i++) { if (sents[i].e > off + 1) { idx = i; break; } idx = i; }
  // 若当前位置恰好在句首之前，选包含它的句子
  for (var j = 0; j < sents.length; j++) { if (off >= sents[j].s && off < sents[j].e) { idx = j; break; } }
  tts.idx = idx; tts.active = true; tts.state = 'loading'; tts.min = false; tts.followWait = false;
  asst.readGuard = true; syncWakeGuard();   // 朗读期间让原生守住麦克风权限：息屏也能喊“如意”
  // 每句后的分隔类型：s=句号结束，p=段落结束，c=超长句按逗号拆开
  var seps = [];
  for (var q = 0; q < sents.length; q++) {
    var nx = sents[q + 1];
    if (!nx) seps.push('p');
    else if (sents[q].soft) seps.push('c');
    else if (nx.block !== sents[q].block) seps.push('p');
    else seps.push('s');
  }
  var payload = { texts: sents.map(function (x) { return x.x; }), starts: sents.map(function (x) { return x.s; }), ends: sents.map(function (x) { return x.e; }), blocks: sents.map(function (x) { return x.block; }), seps: seps, book: cur.book.title, chapter: cur.chapterTitle, engine: (S.ttsVoice === 'system') ? 'offline' : 'online', followMs: (+S.followSec > 0 ? Math.round(+S.followSec * 1000) : 0) };
  tts.mode = payload.engine;
  showTtsBar();
  updateTtsBar();
  askBatteryOnce();
  try { Android.ttsSpeak(JSON.stringify(payload), idx, S.ttsRate); } catch (e) { toast('朗读启动失败'); tts.active = false; hideTtsBar(); }
  // 已有定时关闭：把剩余时间交给朗读服务（跨句/跨篇保持），并刷新朗读条上的状态
  if (tts.sleepAt && tts.sleepAt > Date.now() && window.Android && Android.ttsSetSleepTimer) {
    try { Android.ttsSetSleepTimer(tts.sleepAt - Date.now()); } catch (e) {}
  }
  syncTtsExtras(); syncVoiceFab();
  try { syncWake(); } catch (e) {}
}
function askBatteryOnce() {
  if (S.battAsked) return;
  S.battAsked = true; persist();
  try {
    if (window.Android && Android.isIgnoringBatteryOptimizations && !Android.isIgnoringBatteryOptimizations() && Android.requestIgnoreBatteryOptimization) Android.requestIgnoreBatteryOptimization();
  } catch (e) {}
}
function toggleTts() {
  if (!tts.active) { startTTS(); return; }
  if (tts.state === 'playing' || tts.state === 'loading') { try { Android.ttsPause(); } catch (e) {} }
  else if (tts.state === 'paused') { try { Android.ttsResume(); } catch (e) {} }
  else { startTTS(); }
}
function ttsToggle() {
  if (!tts.active) { startTTS(); return; }
  if (tts.state === 'playing' || tts.state === 'loading') { try { Android.ttsPause(); } catch (e) {} }
  else { try { Android.ttsResume(); } catch (e) {} }
}
function stopTts() {
  clearSleepTimer(true);
  try { Android.ttsStop(); } catch (e) {}
  resetTtsUI();
}
function resetTtsUI() {
  tts.active = false; tts.state = 'idle'; tts.curRange = null; tts.sentences = []; tts.autoStarting = false; tts.min = false; tts.followWait = false; tts.holdFollow = false;
  // 在 App 里停止朗读：朗读守护可以收起；息屏时先留着，等回到 App 再收（免得息屏中重新开读要起前台服务被系统拦）
  if (appFg) asst.readGuard = false;
  syncWakeGuard();
  clearOverlay(); hideTtsBar(); updateTtsButton(); syncTtsExtras(); syncVoiceFab();
  try { syncWake(); } catch (e) {}
}
function ttsPrev() { if (!tts.active) return; try { Android.ttsPrev(); } catch (e) {} }
function ttsNext() { if (!tts.active) return; try { Android.ttsNext(); } catch (e) {} }
function showTtsBar() {
  var bar = $('ttsBar'), mini = $('ttsMini');
  if (!tts.active) { hideTtsBar(); updateTtsButton(); return; }
  var minimized = !!tts.min;
  bar.classList.toggle('hidden', minimized);
  if (mini) {
    mini.classList.toggle('hidden', !minimized);
    var playing = tts.state === 'playing' || tts.state === 'loading';
    mini.textContent = (playing ? '朗读中' : tts.state === 'paused' ? '已暂停' : '朗读') + ' ▴';
    mini.classList.toggle('on', playing);
  }
  updateTtsButton();
  syncMinis();
  positionTtsBar();
  syncVoiceFab();
}
function hideTtsBar() {
  $('ttsBar').classList.add('hidden'); $('ttsBar').classList.remove('lift');
  var mini = $('ttsMini'); if (mini) mini.classList.add('hidden');
  syncMinis();
  syncVoiceFab();
}
function minTtsBar() { if (!tts.active) return; tts.min = true; showTtsBar(); }
function restoreTtsBar() { tts.min = false; showTtsBar(); updateTtsBar(); }
function updateTtsButton() {
  var b = $('btnTts'); if (!b) return;
  b.classList.toggle('on', tts.active);
  b.textContent = tts.active ? '朗读中' : '朗读';
}
function updateTtsBar() {
  if (!tts.active) return;
  var tg = $('ttsToggle');
  var playing = tts.state === 'playing' || tts.state === 'loading';
  tg.textContent = playing ? '⏸' : '▶';
  var mode = $('ttsMode');
  var mname = tts.mode === 'online' ? '云扬声（云扬原声）' : '手机系统语音';
  var stTxt = tts.state === 'loading' ? '准备中…' : tts.state === 'paused' ? '已暂停' : tts.state === 'playing' ? '朗读中' : '';
  if (tts.followWait && (tts.state === 'playing' || tts.state === 'loading')) stTxt = '跟读停顿中 · 请朗读（' + (+S.followSec || 4) + ' 秒后继续）';
  mode.textContent = mname + ' · ' + stTxt;
  var s = tts.sentences[tts.idx];
  if (s) { var t = s.x; $('ttsTitle').textContent = t.length > 26 ? t.slice(0, 26) + '…' : t; }
  var sr = $('ttsRate'); if (sr) { sr.value = S.ttsRate; $('ttsRateVal').textContent = fmtRate(S.ttsRate); }
  syncTtsExtras();
}
var rateInputTimer = 0;
function onTtsRateInput(v) {
  $('ttsRateVal').textContent = fmtRate(v);
  // 拖动时停一下（260ms）就立即按新语速重读，不等松手也能听出快慢
  clearTimeout(rateInputTimer);
  if (tts.active) rateInputTimer = setTimeout(function () { setDefaultRate(+v); }, 260);
}
function onTtsRateChange(v) { clearTimeout(rateInputTimer); setDefaultRate(+v); }

// --- 高亮当前朗读句 ---
function pointAt(blockEl, local) {
  var walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT, null, false);
  var node, acc = 0;
  while ((node = walker.nextNode())) {
    var len = node.nodeValue.length;
    if (local <= acc + len) return { node: node, offset: clamp(local - acc, 0, len) };
    acc += len;
  }
  return { node: blockEl, offset: blockEl.childNodes.length };
}
function locateBlock(off, isEnd) {
  var bs = cur.blocks;
  for (var i = 0; i < bs.length; i++) {
    if (isEnd) { if (off <= bs[i].e && off > bs[i].s) return bs[i]; }
    else { if (off < bs[i].e && off >= bs[i].s) return bs[i]; }
  }
  return isEnd ? bs[bs.length - 1] : bs[0];
}
function makeRange(start, end) {
  if (!cur.blocks.length) return null;
  var b1 = locateBlock(start, false), b2 = locateBlock(end, true);
  if (!b1 || !b2) return null;
  var e1 = contentEl(cur.blocks.indexOf(b1)), e2 = contentEl(cur.blocks.indexOf(b2));
  if (!e1 || !e2) return null;
  var p1 = pointAt(e1, clamp(start - b1.s, 0, b1.x.length));
  var p2 = pointAt(e2, clamp(end - b2.s, 0, b2.x.length));
  var r = document.createRange();
  try { r.setStart(p1.node, p1.offset); r.setEnd(p2.node, p2.offset); } catch (e) { return null; }
  return r;
}
function clearOverlay() { var l = $('ttsLayer'); if (l) l.innerHTML = ''; }
function drawOverlay() {
  var layer = $('ttsLayer'); if (!layer) return;
  layer.innerHTML = '';
  if (!tts.active || !tts.curRange) return;
  var r = makeRange(tts.curRange.start, tts.curRange.end); if (!r) return;
  var area = $('pageArea'); var ar = area.getBoundingClientRect();
  var rects = r.getClientRects();
  if (window.__ovDebug) {
    window.__ovLog = (window.__ovLog || []).concat([{ t: Date.now(), n: rects.length, r: [].slice.call(rects).slice(0, 4).map(function (q) { return [Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.height)]; }), ar: [Math.round(ar.left), Math.round(ar.top), Math.round(ar.right), Math.round(ar.bottom)], page: cur.page, tf: $('content').style.transform, range: [tts.curRange.start, tts.curRange.end] }]);
  }
  for (var i = 0; i < rects.length; i++) {
    var q = rects[i];
    if (q.width < 1 || q.height < 1) continue;
    if (q.right < ar.left || q.left > ar.right || q.bottom < ar.top || q.top > ar.bottom) continue;
    var d = document.createElement('div'); d.className = 'tts-hl';
    d.style.left = (q.left - ar.left - 1) + 'px'; d.style.top = (q.top - ar.top + 1) + 'px';
    d.style.width = (Math.min(q.width, ar.right - 1) - Math.max(0, ar.left - q.left) + 0) + 'px';
    d.style.height = (q.height - 2) + 'px';
    d.style.width = Math.max(4, (q.right - q.left)) + 'px';
    layer.appendChild(d);
  }
}
function scheduleOverlay(ms) {
  clearTimeout(overlayRedrawTimer);
  overlayRedrawTimer = setTimeout(drawOverlay, ms || 80);
}
function showSentence(start, end) {
  tts.curRange = { start: start, end: end };
  var s = tts.sentences[tts.idx];
  if (s) { var t = s.x; $('ttsTitle').textContent = t.length > 26 ? t.slice(0, 26) + '…' : t; }
  drawOverlay();
  autoPageForRange(start, end);
}
function autoPageForRange(start, end) {
  if (tts.holdFollow) return;   // 用户正拖着阅读进度条看别处：先别让朗读把页拽回去，松手后按新位置续读
  var area = $('pageArea'), ar = area.getBoundingClientRect();
  var r = makeRange(start, end); if (!r) return;
  var rects = r.getClientRects(); if (!rects.length) return;
  if (S.turn === 'scroll') {
    var q = rects[0];
    var topInContent = area.scrollTop + (q.top - ar.top);
    if (q.top < ar.top + 30 || q.bottom > ar.bottom - 40) {
      try { area.scrollTo({ top: Math.max(0, topInContent - cur.pageH * 0.3), behavior: 'smooth' }); } catch (e) { area.scrollTop = Math.max(0, topInContent - cur.pageH * 0.3); }
      scheduleOverlay(420);
      var p = clamp(Math.round((Math.max(0, topInContent - cur.pageH * 0.3)) / cur.pageH), 0, cur.pages - 1);
      cur.page = p; updatePageUI(); afterPageChange();
    }
    return;
  }
  // 句首所在列：以当前页左沿为原点换算（rel 为负表示句首在更前面的页，须用 floor 而不是 ceil）
  var first = rects[0];
  var rel = (first.left - ar.left - PAD) / cur.pageW;
  var pg = clamp(cur.page + Math.floor(rel + 0.02), 0, cur.pages - 1);
  if (pg !== cur.page) {
    setPage(pg, true, pg > cur.page ? 1 : -1);
    scheduleOverlay(460);
  } else if (first.left < ar.left - 2 || first.right > ar.right + 2) {
    // 仍在当前页外（跨列误差），用矩形中心校正一次
    var rel2 = (first.right - ar.left) / cur.pageW;
    var pg2 = clamp(cur.page + Math.round(rel2 - 0.5), 0, cur.pages - 1);
    if (pg2 !== cur.page) { setPage(pg2, true, pg2 > cur.page ? 1 : -1); scheduleOverlay(460); }
  }
}

// --- 原生事件 ---
function nativeEvent(event, payload) {
  try {
    if (event === 'ttsState') {
      if (!payload) return;
      tts.state = payload.state || 'idle';
      if (payload.mode) tts.mode = payload.mode;
      if (typeof payload.rate === 'number') { tts.rate = payload.rate; }
      if (tts.state !== 'playing') tts.followWait = false;
      if (tts.state === 'loading' || tts.state === 'playing' || tts.state === 'paused') {
        if (!tts.active && payload.state !== 'stopped') { tts.active = true; }
        showTtsBar(); updateTtsBar(); updateTtsButton();
      }
      if (tts.state === 'ended' || tts.state === 'stopped') {
        handleTtsFinished(tts.state === 'ended');
      } else if (tts.state === 'error') {
        toast('朗读出错：' + (payload.message || '未知错误')); resetTtsUI();
      }
    } else if (event === 'ttsSentence') {
      if (!payload) return;
      tts.idx = payload.index || 0; tts.curRange = { start: payload.start, end: payload.end };
      tts.followWait = false;
      showSentence(payload.start, payload.end);   // 用户正拖着进度条时，showSentence 不自动翻页
      tts.holdFollow = false;
      updateTtsBar();
    } else if (event === 'ttsEngine') {
      if (!payload) return;
      var prevMode = tts.mode;
      tts.mode = payload.mode || tts.mode; updateTtsBar();
      if (payload.mode && payload.mode !== prevMode) {
        if (payload.mode === 'offline') toast('当前没有网络，已改用手机系统语音', 2600);
        else if (payload.mode === 'online') toast('已改用云扬声（联网）', 2400);
      }
    } else if (event === 'ttsRate') {
      if (payload && typeof payload.rate === 'number') { tts.rate = payload.rate; }
      try { updateTtsBar(); } catch (e) {}
    } else if (event === 'ttsChapterEnd') {
      // 结束后由 ttsState=ended 统一处理
    } else if (event === 'bgImage') {
      if (payload && payload.data) {
        S.bgImage = payload.data; S.bgRemoved = false; S.bgCover = 65; persist(); applySettings(); toast('背景已更换');
      } else toast('图片处理失败，请换一张试试');
    } else if (event === 'audioState') {
      onAudioState(payload);
    } else if (event === 'diaryImage') {
      if (payload && payload.data) diaryOnNativeImage(payload.data);
      else toast('图片处理失败，请换一张试试');
    } else if (event === 'diarySaved') {
      if (payload && payload.ok && !payload.share) toast('已保存到相册（相册 › 安祥禅日签）', 2000);
    } else if (event === 'voiceResult') {
      onVoiceResult(payload);
    } else if (event === 'ttsFollowWait') {
      tts.followWait = true; updateTtsBar();
    } else if (event === 'ttsSleep') {
      onSleepFired();
    } else if (event === 'plainTtsState') {
      var pst = (payload && payload.state) || '';
      if (pst === 'speaking') ask.speaking = true;
      else { ask.speaking = false; ask.speakingIdx = -1; }
      askSyncSpeakBtns();
      try { dailySyncSpeakBtn(); } catch (e) {}
      // 语音助手说完回话 → 连续听模式下接着听下一条
      if (pst !== 'speaking' && asst.relistenAfterReply) {
        asst.relistenAfterReply = false;
        if (asstCanHearNow()) asstScheduleRelisten(380);
      }
      // 喊“如意”唤醒后应了一声“如意在，请说”→ 说完立刻开始听指令（原生 ackAndListen 会自己接到听指令，这里不重复起）
      if (pst !== 'speaking' && asst.wakeListenPending) {
        asst.wakeListenPending = false;
        if (!asst.nativeAckPending && asst.open && asst.tab === 'say') asstStartListen();
        asst.nativeAckPending = false;
      }
      try { syncWake(); } catch (e) {}
    } else if (event === 'asrLangFallback') {
      // 手机语音识别不支持所选方言：原生已自动换回普通话，这里同步设置与界面
      if (S) { S.asrLang = 'zh-CN'; persist(); try { syncAnUI(); } catch (e) {} }
      toast('手机语音识别不支持所选方言，已自动改回普通话识别', 2800);
    } else if (event === 'speechState') {
      if (vselListen.active) vselOnState(payload && payload.state); else asstOnState(payload && payload.state);
    } else if (event === 'speechRms') {
      var amic = $('asstMic');
      if (amic && payload) amic.style.setProperty('--lv', String(Math.max(0, Math.min(10, +payload.level || 0))));
    } else if (event === 'speechPartial') {
      if (vselListen.active) vselOnPartial(payload && payload.text); else asstOnPartial(payload && payload.text);
    } else if (event === 'openDaily') {
      if (payload) openDaily(payload.slot, typeof payload.idx === 'number' ? payload.idx : undefined); else openDaily();
    } else if (event === 'dailyTimePicked') {
      onDailyTimePicked(payload);
    } else if (event === 'updateChecked') {
      // 原生完成一次更新检查后才计入节流时间：成功 3 小时内不重查，失败 10 分钟后重试（旧逻辑请求前就锁 24 小时，网络差一天都不再查）
      if (payload && payload.ok) saveJSON('ax_upd2', { t: Date.now(), ok: true });
      else saveJSON('ax_upd2', { t: Date.now(), ok: false });
      if (payload && payload.ok) {
        if (payload.force && payload.hasNew) {
          // 服务端要求强制更新：记下来并全屏拦截，更新到新版之前不能使用
          var fi = { code: +payload.versionCode || 0, name: payload.versionName || '', url: payload.url || '', notes: payload.notes || '' };
          saveJSON(FORCE_UPD_KEY, fi);
          forceUpdateShow(fi);
        } else if (!payload.hasNew) {
          try { localStorage.removeItem(FORCE_UPD_KEY); } catch (e) {}
          var fb = $('forceUpd'); if (fb) fb.classList.add('hidden'); forceUpdInfo = null;
        }
      }
    }
  } catch (e) { try { toast('事件处理异常：' + e.message); } catch (x) {} }
}
function handleTtsFinished(ended) {
  clearOverlay(); tts.curRange = null;
  if (ended && cur.book) {
    if (S.repeatOne) {
      // 单篇循环：本篇读完，回到开头重新朗读
      tts.active = false; hideTtsBar(); updateTtsButton();
      loadChapter(cur.chapter, { page: 0 });
      toast('单篇循环 · 重新朗读本篇', 1400);
      startTTS(0);   // 直接续读（不用 setTimeout：息屏时 JS 定时器会被节流）
      return;
    }
    if (S.autoNext && cur.chapter + 1 < cur.book.chapters.length) {
      // 自动续读下一篇
      var next = cur.chapter + 1;
      tts.active = false; hideTtsBar(); updateTtsButton();
      loadChapter(next, { page: 0 });
      startTTS(0);   // 直接续读（不用 setTimeout：息屏时 JS 定时器会被节流）
      return;
    }
  }
  if (ended) {
    if (cur.book && cur.chapter + 1 >= cur.book.chapters.length) toast('本书已读完（已是最后一篇）');
    else toast('本章已读完');
    try { Android.ttsStop(); } catch (e) {}
  }
  clearSleepTimer(true);
  resetTtsUI();
}

// ====================== 版本更新提醒 ======================
var FORCE_UPD_KEY = 'ax_force_upd';
var forceUpdInfo = null;
function curVerCode() { try { return (window.Android && Android.versionCode) ? (+Android.versionCode() || 0) : 0; } catch (e) { return 0; } }
// 强制更新：全屏遮罩，没有关闭按钮，只能点「立即更新」去下载；保存过强制标记的每次启动都先拦截
function forceUpdateShow(info) {
  if (!info) return;
  forceUpdInfo = info;
  var box = $('forceUpd'); if (!box) return;
  var cur = curVerCode();
  var ver = $('fuVer');
  if (ver) ver.textContent = '最新版本：' + (info.name || ('#' + info.code)) + (cur ? '　·　当前版本：v' + cur : '');
  var nt = $('fuNotes'); if (nt) nt.textContent = info.notes || '';
  box.classList.remove('hidden');
  try { if (tts.active) stopTts(); } catch (e) {}
}
function forceUpdateCheckSaved() {
  var f = loadJSON(FORCE_UPD_KEY, null);
  if (f && f.code && f.code > curVerCode()) forceUpdateShow(f);
}
function forceUpdateGo() {
  var u = (forceUpdInfo && forceUpdInfo.url) || UPDATE_URL.replace(/update\.json.*$/, 'AnXiangEbook.apk');
  try {
    // 安卓：让原生重新弹出强制更新框（会自动后台下载新版，下载完直接拉起安装）
    if (window.Android && Android.startUpdateDownload) { Android.startUpdateDownload(); return; }
    if (window.Android && Android.openUrl) Android.openUrl(u);
    else window.location.href = u;
  } catch (e) { try { window.location.href = u; } catch (x) {} }
}
var UPD_OK_GAP = 3 * 3600000;   // 检查成功后 3 小时内不重复静默检查
var UPD_FAIL_GAP = 10 * 60000;  // 检查失败（无网/超时等）10 分钟后重试，网络恢复后能及时收到更新
function checkUpdate(manual) {
  manual = (manual === true);
  if (!UPDATE_URL) {
    if (manual) toast('尚未配置更新地址：把更新清单 update.json 发到公网后填入地址即可', 2600);
    return;
  }
  if (!window.Android || !Android.checkUpdate) { if (manual) toast('当前环境不支持检查更新'); return; }
  if (!manual) {
    var st = loadJSON('ax_upd2', null);
    if (st && st.t) {
      var gap = st.ok ? UPD_OK_GAP : UPD_FAIL_GAP;
      if (Date.now() - st.t < gap) return;
    }
  }
  try {
    // 带时间戳参数，避免被 CDN/系统缓存住旧清单
    Android.checkUpdate(UPDATE_URL + (UPDATE_URL.indexOf('?') >= 0 ? '&' : '?') + '_=' + Date.now(), !manual);
    if (manual) toast('正在检查更新…', 1400);
  } catch (e) { if (manual) toast('检查更新失败'); }
}
function onAppResume() {
  appFg = true;
  if (!tts.active) asst.readGuard = false;
  try { syncWakeGuard(); } catch (e) {}
  try { if (S && S.anOnline && window.Android && Android.anOnline) Android.anOnline(true); } catch (e) {}
  try { syncWake(); } catch (e) {}
  // 从后台切回前台时也静默检查一次（受节流控制）：只在冷启动查一次的话，App 长期驻留后台就永远收不到更新提示
  try { checkUpdate(false); } catch (e) {}
  try { if (daily.open) dailySyncSetUI(); else renderDailyCard(); } catch (e) {}
}

// ====================== 返回与导航 ======================
function saveAndGoShelf() {
  savePosition();
}
function backToShelf() {
  if (cur.book && cur.ready) savePosition();
  if (ask.speaking) stopPlainSpeech();
  if (tts.active) stopTts();
  if (audio.active || audio.state === 'playing' || audio.state === 'paused' || audio.state === 'loading') audioStop();
  clearSelectionOnly();
  closePanels(); closeAbout(); closeNoteEditor(); closeAsk(); closeVoiceSel();
  $('reader').classList.add('hidden'); $('shelf').classList.remove('hidden');
  syncAudioBar();
  barsHidden = false; ['topBar', 'bottomBar', 'pageInfo'].forEach(function (id) { $(id).style.visibility = 'visible'; });
  cur.ready = false;
  renderShelf();
  syncVoiceFab();
}
function continueReading() {
  var last = loadJSON('ax_last', null);
  if (!last || !last.bookId) return;
  openBook(last.bookId, true);
}
function openBookFromShelf(id, resume) { openBook(id, resume); }
function handleBack() {
  if (!$('sleepSheet').classList.contains('hidden')) { closeSleepSheet(); return 'handled'; }
  if (!$('diaryModal').classList.contains('hidden')) { closeDiary(); return 'handled'; }
  if (!$('dailyModal').classList.contains('hidden')) { closeDaily(); return 'handled'; }
  if (!$('askModal').classList.contains('hidden')) { closeAsk(); return 'handled'; }
  if (!$('voiceSelModal').classList.contains('hidden')) { closeVoiceSel(); return 'handled'; }
  if (!$('noteEditor').classList.contains('hidden')) { closeNoteEditor(); return 'handled'; }
  if (!$('aboutModal').classList.contains('hidden')) { closeAbout(); return 'handled'; }
  var anyPanel = ['tocPanel', 'notesPanel', 'settingsPanel', 'searchPanel'].some(function (id) { return !$(id).classList.contains('hidden'); });
  if (anyPanel) { closePanels(); return 'handled'; }
  if (!$('reader').classList.contains('hidden')) { backToShelf(); return 'handled'; }
  return 'exit';
}

// ====================== 搜索（书名 / 篇名 / 正文） ======================
var srch = { scope: 'all', timer: null };
function openSearch() {
  $('searchPanel').classList.remove('hidden'); $('mask').classList.remove('hidden');
  var inBook = !!(cur.book && !$('reader').classList.contains('hidden'));
  var sb = $('searchScope').querySelector('[data-s="book"]');
  if (sb) sb.style.display = inBook ? '' : 'none';
  if (!inBook && srch.scope === 'book') srch.scope = 'all';
  syncSearchScope();
  var inp = $('searchInput');
  setTimeout(function () { try { inp.focus(); } catch (e) {} }, 120);
  if (inp.value.trim()) runSearch(inp.value);
}
function closeSearch() {
  $('searchPanel').classList.add('hidden');
  clearTimeout(srch.timer);
  var ids = ['tocPanel', 'notesPanel', 'settingsPanel', 'searchPanel'];
  if (ids.every(function (id) { return $(id).classList.contains('hidden'); })) $('mask').classList.add('hidden');
}
function setSearchScope(sc) {
  var inBook = !!(cur.book && !$('reader').classList.contains('hidden'));
  srch.scope = (sc === 'book' && inBook) ? 'book' : 'all';
  syncSearchScope();
  var v = $('searchInput').value;
  if (v.trim()) runSearch(v);
}
function syncSearchScope() {
  [].forEach.call($('searchScope').children, function (b) {
    b.classList.toggle('active', b.getAttribute('data-s') === srch.scope);
  });
}
function onSearchInput(v) {
  $('searchClear').classList.toggle('hidden', !v);
  clearTimeout(srch.timer);
  srch.timer = setTimeout(function () { runSearch(v); }, 160);
}
function onSearchKey(e) {
  if (e.key === 'Enter' || e.keyCode === 13) {
    e.preventDefault(); clearTimeout(srch.timer); runSearch($('searchInput').value);
    try { $('searchInput').blur(); } catch (er) {}
  }
}
function clearSearch() {
  $('searchInput').value = ''; $('searchClear').classList.add('hidden');
  clearTimeout(srch.timer); runSearch('');
  try { $('searchInput').focus(); } catch (e) {}
}
function escRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function srchTerms(q) {
  var arr = toSimp(String(q || '')).trim().split(/\s+/).filter(function (t) { return t.length > 0; });
  var out = [];
  arr.forEach(function (t) { if (out.length < 4 && out.indexOf(t) < 0) out.push(t); });
  return out;
}
function srchHl(raw, terms) {
  var e = esc(raw);
  if (!terms.length) return e;
  var pat = terms.map(function (t) { return escRe(esc(t)); }).join('|');
  try { return e.replace(new RegExp('(' + pat + ')', 'gi'), '<mark class="sr-mark">$1</mark>'); } catch (er) { return e; }
}
function srchSnip(raw, terms) {
  var low = raw.toLowerCase(), pos = -1;
  terms.forEach(function (t) { var p = low.indexOf(t.toLowerCase()); if (p >= 0 && (pos < 0 || p < pos)) pos = p; });
  if (pos < 0) pos = 0;
  var st = Math.max(0, pos - 18), en = Math.min(raw.length, pos + 58);
  return (st > 0 ? '…' : '') + srchHl(raw.slice(st, en), terms) + (en < raw.length ? '…' : '');
}
function runSearch(q, skipPreload) {
  var box = $('searchResults'), info = $('searchInfo');
  var terms = srchTerms(q);
  if (!terms.length) {
    box.innerHTML = '<div class="sr-empty">输入关键词，可搜索书名、篇名与正文；多个词用空格隔开（须同时出现）。</div>';
    info.textContent = '';
    return;
  }
  var lows = terms.map(function (t) { return t.toLowerCase(); });
  var ids = (srch.scope === 'book' && cur.bookId) ? [cur.bookId] : catalog.map(function (x) { return x.id; });
  // 网页版（PWA）：先把要搜的书异步取进内存（iOS 同步 XHR 有 10 秒超时，全书同步加载会失败/卡死）
  if (assetAsyncOk() && !skipPreload) {
    var missing = ids.filter(function (id) { return !bookCache[id]; });
    if (missing.length) {
      box.innerHTML = '<div class="sr-empty">正在加载书籍数据（首次搜索需联网取回全书，请稍候）…</div>';
      info.textContent = '正在加载…';
      srch.token = (srch.token || 0) + 1;
      var tk = srch.token;
      preloadAssets(missing.map(function (id) { return 'books/' + id + '.json'; }), function (ok) {
        if (tk !== srch.token) return;
        if (!ok) { box.innerHTML = '<div class="sr-empty">部分书籍数据加载失败，请检查网络后重试。</div>'; info.textContent = ''; return; }
        runSearch(q, true);
      });
      return;
    }
  }
  var MAX = 150, total = 0, truncated = false, h = '';
  for (var bi = 0; bi < ids.length && !truncated; bi++) {
    var id = ids[bi], b;
    try { b = getBook(id); } catch (e) { continue; }
    var btLow = String(b.title).toLowerCase();
    if (lows.every(function (w) { return btLow.indexOf(w) >= 0; })) {
      total++;
      h += '<div class="sr-item sr-title" onclick="App.searchJump(\'' + id + '\',0,-1)">' +
        '<div class="sr-head"><span class="sr-book">' + srchHl('《' + b.title + '》', terms) + '</span><span class="sr-kind">书名</span></div>' +
        '<div class="sr-snip">点击打开这本书</div></div>';
    }
    for (var ci = 0; ci < b.chapters.length && !truncated; ci++) {
      var c = b.chapters[ci], blks = c._blocks || [];
      var ct = (c.vol ? c.vol + ' ' : '') + c.title + (c.sub ? ' ' + c.sub : '');
      var ctLow = ct.toLowerCase();
      var titleMatch = lows.every(function (w) { return ctLow.indexOf(w) >= 0; });
      var rowHits = '';
      for (var k = 0; k < blks.length; k++) {
        var x = blks[k].x, xl = x.toLowerCase(), ok = true;
        for (var w = 0; w < lows.length; w++) { if (xl.indexOf(lows[w]) < 0) { ok = false; break; } }
        if (!ok) continue;
        if (total >= MAX) { truncated = true; break; }
        total++;
        rowHits += '<div class="sr-item" onclick="App.searchJump(\'' + id + '\',' + ci + ',' + k + ')">' +
          '<div class="sr-snip' + ((blks[k].t === 'h2' || blks[k].t === 'h3') ? ' sr-h' : '') + '">' + srchSnip(x, terms) + '</div></div>';
      }
      if (!rowHits && !titleMatch) continue;
      if (!rowHits && titleMatch) { if (total >= MAX) { truncated = true; break; } total++; }
      h += '<div class="sr-grp" onclick="App.searchJump(\'' + id + '\',' + ci + ',-1)">' +
        '<span class="sr-book">' + esc(b.title) + '</span>' +
        (c.vol ? '<span class="sr-vol">' + esc(c.vol) + '</span>' : '') +
        '<span class="sr-ch">' + srchHl(c.title + (c.sub ? ' · ' + c.sub : ''), terms) + '</span>' +
        (titleMatch ? '<span class="sr-kind">篇名</span>' : '') + '</div>' + rowHits;
    }
  }
  box.innerHTML = h || ('<div class="sr-empty">没有找到「' + esc(terms.join(' ')) + '」相关内容，换个关键词试试。</div>');
  var scopeName = srch.scope === 'book' ? ('《' + esc(cur.book.title) + '》') : '全部书籍';
  info.innerHTML = total
    ? ('在' + scopeName + '找到 <b>' + total + '</b> 处' + (truncated ? '（结果较多，仅显示前 ' + MAX + ' 处，可加关键词缩小范围）' : ''))
    : ('在' + scopeName + '未找到匹配内容');
}
function searchJump(bid, ch, bi) {
  closeSearch();
  if (tts.active) stopTts();
  clearSelectionOnly();
  var go = function () {
    var b = cur.book; if (!b) return;
    ch = clamp(ch, 0, b.chapters.length - 1);
    var c = b.chapters[ch];
    var off = (bi >= 0 && c._blocks && c._blocks[bi]) ? (c._blocks[bi].s || 0) : 0;
    loadChapter(ch, { offset: off });
    if (bi >= 0) {
      var el = contentEl(cur.blocks.indexOf(c._blocks[bi]));
      if (el) {
        el.classList.add('search-flash');
        setTimeout(function () { el.classList.remove('search-flash'); }, 2800);
        if (S.turn === 'scroll' && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
      }
    }
    saveLast();
  };
  if (!cur.book || cur.bookId !== bid || $('reader').classList.contains('hidden')) openBook(bid, false, null, go);
  else go();
}


// ====================== 安祥禅日签 ======================
var LUNAR_TABLE = {2020:[[2020,1,25],[29,30,30,30,29,30,29,29,30,29,30,29,30],4],2021:[[2021,2,12],[29,30,30,29,30,29,30,29,30,29,30,29],0],2022:[[2022,2,1],[30,29,30,29,30,30,29,30,29,30,29,30],0],2023:[[2023,1,22],[29,30,29,29,30,30,29,30,30,29,30,29,30],2],2024:[[2024,2,10],[29,30,29,29,30,29,30,30,29,30,30,29],0],2025:[[2025,1,29],[30,29,30,29,29,30,29,30,29,30,30,30,29],6],2026:[[2026,2,17],[30,29,30,29,29,30,29,29,30,30,30,29],0],2027:[[2027,2,6],[30,30,29,30,29,29,30,29,29,30,30,29],0],2028:[[2028,1,26],[30,30,30,29,30,29,29,30,29,29,30,30,29],5],2029:[[2029,2,13],[30,30,29,30,29,30,29,30,29,29,30,30],0],2030:[[2030,2,3],[29,30,29,30,30,29,30,29,30,29,30,29],0],2031:[[2031,1,23],[29,30,30,29,30,29,30,30,29,30,29,30,29],3],2032:[[2032,2,11],[30,29,29,30,29,30,30,29,30,30,29,30],0],2033:[[2033,1,31],[29,30,29,29,30,29,30,29,30,30,30,29,30],11],2034:[[2034,2,19],[29,30,29,29,30,29,30,29,30,30,29,30],0],2035:[[2035,2,8],[30,29,30,29,29,30,29,29,30,30,29,30],0],2036:[[2036,1,28],[30,30,29,30,29,29,30,29,29,30,29,30,30],6],2037:[[2037,2,15],[30,30,29,30,29,29,30,29,29,30,29,30],0],2038:[[2038,2,4],[30,30,29,30,29,30,29,30,29,29,30,29],0],2039:[[2039,1,24],[30,30,29,30,30,29,30,29,30,29,30,29,29],5],2040:[[2040,2,12],[30,29,30,30,29,30,29,30,30,29,30,29],0],2041:[[2041,2,1],[29,30,29,30,29,30,30,29,30,30,29,30],0],2042:[[2042,1,22],[29,30,29,29,30,29,30,29,30,30,29,30,30],2],2043:[[2043,2,10],[29,30,29,29,30,29,29,30,30,29,30,30],0],2044:[[2044,1,30],[30,29,30,29,29,30,29,29,30,29,30,30,30],7],2045:[[2045,2,17],[30,29,30,29,29,30,29,29,30,29,30,30],0],2046:[[2046,2,6],[30,29,30,29,30,29,30,29,29,30,29,30],0],2047:[[2047,1,26],[30,29,30,30,29,30,29,30,29,29,30,29,30],5],2048:[[2048,2,14],[29,30,30,29,30,30,29,30,29,29,30,29],0],2049:[[2049,2,2],[30,29,30,29,30,30,29,30,30,29,30,29],0],2050:[[2050,1,23],[29,30,29,30,29,30,29,30,30,29,30,30,29],3],2051:[[2051,2,11],[30,29,29,30,29,29,30,30,29,30,30,30],0],2052:[[2052,2,1],[29,30,29,29,30,29,29,30,29,30,30,30,30],8],2053:[[2053,2,19],[29,30,29,29,30,29,29,30,29,30,30,30],0],2054:[[2054,2,8],[29,30,30,29,29,30,29,29,30,29,30,30],0],2055:[[2055,1,28],[29,30,30,29,30,29,30,29,29,30,29,30,29],6],2056:[[2056,2,15],[30,30,30,29,30,29,30,29,29,30,29,30],0],2057:[[2057,2,4],[29,30,30,29,30,29,30,29,30,29,30,29],0],2058:[[2058,1,24],[30,29,30,29,30,29,30,30,29,30,30,29,29],4],2059:[[2059,2,12],[30,29,30,29,30,29,30,29,30,30,30,29],0],2060:[[2060,2,2],[30,29,29,30,29,29,30,29,30,30,30,29],0]};
var DIARY_FONT_FAM = {
  song: '"Noto Serif SC","Noto Serif CJK SC","Source Han Serif SC","STSong","Songti SC","SimSun",serif',
  kai: '"AXKai","KaiTi","STKaiti","Kaiti SC","Noto Serif CJK SC",serif',
  sans: '"Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif'
};
var DIARY_FONT_NAMES = { song: '宋体', kai: '楷体', sans: '黑体' };
var DIARY_ART_NAMES = { lotus: '荷韵', plum: '梅影', moon: '松月', bamboo: '竹影', xuan: '宣纸', gold: '鎏金', qingshi: '青石' };
var DIARY_TPL = {
  topbar: { name: '顶栏墨绿', orient: 'h', bg: '#fbf9f3', band: '#3f5d57', color: '#1e2822', sub: '#2f4238', title: '#f7f2e6', bandSub: 'rgba(247,242,230,.86)', darkTitle: false, overlay: 'none', opacity: 60, bandName: '顶栏色' },
  goldband: { name: '暖金顶带', orient: 'h', bg: '#fbf7ee', band: '#e3c894', color: '#221b14', sub: '#4a3828', title: '#3a2c1b', bandSub: '#5a472f', darkTitle: true, overlay: 'none', opacity: 60, bandName: '顶带色' },
  clean: { name: '素白细线', orient: 'h', bg: '#fcfbf5', band: null, color: '#1d2721', sub: '#33463b', title: '#1f2a24', bandSub: '#727970', darkTitle: true, overlay: 'none', opacity: 60, bandName: null },
  redbar: { name: '朱砂侧栏', orient: 'v', bg: '#fbf7ef', band: '#b5342a', color: '#1c2721', sub: '#36473d', title: '#fdf6ea', bandSub: '#6f6c63', darkTitle: false, overlay: 'none', opacity: 60, bandName: '侧栏色' },
  lotus: { name: '青岚', orient: 'h', bg: '#e6f3ed', band: null, color: '#16241d', sub: '#2f463c', title: '#1c2a24', bandSub: '#557067', darkTitle: true, overlay: 'none', opacity: 60, bandName: null },
  plum: { name: '暖杏', orient: 'h', bg: '#fdf2e2', band: null, color: '#231c16', sub: '#4b382a', title: '#2a211a', bandSub: '#8a735d', darkTitle: true, overlay: 'none', opacity: 60, bandName: null }
};
var diary = {
  open: false, text: '', source: '', bookId: '', chapter: 0, tpl: 'topbar', size: '3:4', colorTarget: null, colChars: 20,
  bg: '#fbf9f3', band: '#3f5d57', color: '#1e2822', font: 'song', scale: 100,
  alignH: 'left', alignV: 'mid', overlay: 'none', opacity: 60, photoSrc: '', photoImg: null,
  seed: (Date.now() & 0x7fffffff) ^ 0x5bd1e995, jitter: 0, imgs: {}, raf: 0, inited: false, lastDataUrl: ''
};

function diaryHexRgb(hex) {
  hex = String(hex || '').trim();
  if (hex.charAt(0) === '#') hex = hex.slice(1);
  if (hex.length === 3) hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
  var n = parseInt(hex, 16); if (isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function diaryRgba(hex, a) { var c = diaryHexRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
function diaryShade(hex, p) {
  var c = diaryHexRgb(hex), t = p > 0 ? 255 : 0, f = Math.abs(p);
  return '#' + [0, 1, 2].map(function (i) { var v = Math.round(c[i] + (t - c[i]) * f); return ('0' + v.toString(16)).slice(-2); }).join('');
}
function diaryCleanText(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }
function diaryCleanCh(t) { return String(t || '').split(' · ')[0].replace(/ · .*$/, '').trim(); }
function quoteSourceName(bookId, chapterIdx) {
  try {
    if (bookId === 'gc') return '观潮随笔';
    if (bookId === 'airen') return '爱的人生';
    if (bookId === 'shujian') return '耕云书笺';
    if (assetAsyncOk() && !bookCache[bookId]) { var cb0 = catalog.filter(function (x) { return x.id === bookId; })[0]; return cb0 ? cb0.title : ''; }
    var b = getBook(bookId);
    if (bookId === 'axc1' || bookId === 'axc2' || bookId === 'axc3') {
      var c0 = b.chapters[chapterIdx]; return c0 ? diaryCleanCh(c0.title) : b.title;
    }
    var c = b.chapters[chapterIdx];
    if (c && c.title) return diaryCleanCh(c.title);
    return b.title;
  } catch (e) { return ''; }
}
function lunarText(y, m, d) {
  var ty = y, t = LUNAR_TABLE[ty];
  if (!t) return '';
  var date = Date.UTC(y, m - 1, d);
  var cny = Date.UTC(t[0][0], t[0][1] - 1, t[0][2]);
  if (date < cny) { ty = y - 1; t = LUNAR_TABLE[ty]; if (!t) return ''; cny = Date.UTC(t[0][0], t[0][1] - 1, t[0][2]); }
  var nx = LUNAR_TABLE[ty + 1]; if (!nx) return '';
  if (date >= Date.UTC(nx[0][0], nx[0][1] - 1, nx[0][2])) return '';
  var days = Math.round((date - cny) / 86400000), ms = t[1], k = 0, leap = t[2], rm = 1, rd = 1, isLeap = false;
  for (var mo = 1; mo <= 12; mo++) {
    var len = ms[k++];
    if (days < len) { rm = mo; rd = days + 1; break; }
    days -= len;
    if (mo === leap) { var ll = ms[k++]; if (days < ll) { rm = mo; rd = days + 1; isLeap = true; break; } days -= ll; }
  }
  var gan = '甲乙丙丁戊己庚辛壬癸', zhi = '子丑寅卯辰巳午未申酉戌亥';
  var yGZ = gan[((ty - 4) % 10 + 10) % 10] + zhi[((ty - 4) % 12 + 12) % 12];
  var mn = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
  var dn = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
  return '农历' + yGZ + '年' + (isLeap ? '闰' : '') + mn[rm - 1] + dn[rd - 1];
}
function diaryDateLines() {
  var now = new Date();
  var wk = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][now.getDay()];
  var d1 = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + wk;
  var lu = lunarText(now.getFullYear(), now.getMonth() + 1, now.getDate());
  return { d1: d1, d2: lu };
}

function diaryRnd(seed) { var s = (seed >>> 0) || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function diaryLoadImg(src, cb) {
  if (!src) { cb(null); return; }
  var v = diary.imgs[src];
  if (v && v !== 'loading' && v !== 'error') { cb(v); return; }
  if (v === 'loading') { setTimeout(function () { diaryLoadImg(src, cb); }, 60); return; }
  if (v === 'error') { cb(null); return; }
  diary.imgs[src] = 'loading';
  var im = new Image();
  im.onload = function () { diary.imgs[src] = im; cb(im); };
  im.onerror = function () { diary.imgs[src] = 'error'; cb(null); };
  im.src = src;
}
function diaryArtSrc(name) { return 'diary_art_' + name + '.jpg'; }

function diarySetFont(ctx, kind, weight, size) { ctx.font = weight + ' ' + Math.round(size) + 'px ' + (DIARY_FONT_FAM[kind] || DIARY_FONT_FAM.song); }
function diarySpacedWidth(ctx, text, ls) {
  var w = 0; for (var i = 0; i < text.length; i++) w += ctx.measureText(text.charAt(i)).width;
  return w + Math.max(0, text.length - 1) * ls;
}
function diaryDrawSpaced(ctx, text, x, y, ls, align) {
  var w = diarySpacedWidth(ctx, text, ls);
  var sx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  var prev = ctx.textAlign; ctx.textAlign = 'left';
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    ctx.fillText(ch, sx, y);
    sx += ctx.measureText(ch).width + ls;
  }
  ctx.textAlign = prev;
  return w;
}
function diaryWrapH(ctx, text, maxW) {
  var lines = [], cur = '', CLOSE = '，。！？；：、）》」』”’…,.!?;:';
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    if (ch === '\n') { lines.push(cur); cur = ''; continue; }
    if (ctx.measureText(cur + ch).width > maxW && cur.length) {
      if (CLOSE.indexOf(ch) >= 0) { cur += ch; lines.push(cur); cur = ''; continue; }
      lines.push(cur); cur = ch;
    } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines;
}
function diaryPackV(text, maxChars) {
  // 竖排分列：每列尽量等长（版面平衡），标点不另起列
  var CLOSE = '，。！？；：、）》」』”’…,.!?;:';
  var raw = String(text).split('\n'), cols = [];
  raw.forEach(function (seg) {
    seg = seg.trim(); if (!seg) return;
    var n = seg.length, i = 0;
    if (n <= maxChars) { cols.push(seg); return; }
    while (i < n) {
      var rem = n - i;
      var leftCols = Math.max(1, Math.ceil(rem / maxChars));
      var aim = Math.ceil(rem / leftCols);
      var k = Math.min(maxChars, aim, rem);
      while (i + k < n && CLOSE.indexOf(seg.charAt(i + k)) >= 0 && k < maxChars) k++;
      cols.push(seg.slice(i, i + k));
      i += k;
    }
  });
  return cols;
}
function diaryDrawSeal(ctx, x, y, w, color, fg, big) {
  var h = big ? Math.round(w * 1.12) : w, r = Math.round(w * 0.16);
  ctx.save();
  ctx.fillStyle = color;
  var xx = x, yy = y, ww = w, hh = h, rr = r;
  ctx.beginPath();
  ctx.moveTo(xx + rr, yy); ctx.lineTo(xx + ww - rr, yy); ctx.quadraticCurveTo(xx + ww, yy, xx + ww, yy + rr);
  ctx.lineTo(xx + ww, yy + hh - rr); ctx.quadraticCurveTo(xx + ww, yy + hh, xx + ww - rr, yy + hh);
  ctx.lineTo(xx + rr, yy + hh); ctx.quadraticCurveTo(xx, yy + hh, xx, yy + hh - rr);
  ctx.lineTo(xx, yy + rr); ctx.quadraticCurveTo(xx, yy, xx + rr, yy); ctx.closePath(); ctx.fill();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  var fs = Math.round(w * (big ? 0.43 : 0.40));
  diarySetFont(ctx, 'song', '700', fs);
  ctx.fillText('安', x + w / 2, y + h * 0.29);
  ctx.fillText('祥', x + w / 2, y + h * 0.70);
  ctx.restore();
}
function diaryDrawCover(ctx, img, W, H, zoom, dx, dy, flip, alpha, blend) {
  if (!img) return;
  var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  var s = Math.max(W / iw, H / ih) * (zoom || 1);
  var dw = iw * s, dh = ih * s;
  var ox = (W - dw) / 2 + (dx || 0), oy = (H - dh) / 2 + (dy || 0);
  ctx.save();
  if (alpha != null) ctx.globalAlpha = alpha;
  if (blend) ctx.globalCompositeOperation = blend;
  if (flip) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  ctx.drawImage(img, ox, oy, dw, dh);
  ctx.restore();
}
function diaryGrain(ctx, W, H, rnd) {
  // 随机纸纹 + 微色偏：每次生成像素都不同（保证同一模板/同一文字导出的图片 MD5 也不一样）
  var g = document.createElement('canvas'); g.width = 140; g.height = 140;
  var gc = g.getContext('2d'), id = gc.createImageData(140, 140);
  for (var i = 0; i < 140 * 140; i++) {
    var v = rnd(), a = v < 0.55 ? 0 : Math.floor(rnd() * 22);
    var col = v < 0.78 ? 0 : 255;
    id.data[i * 4] = col; id.data[i * 4 + 1] = col; id.data[i * 4 + 2] = col; id.data[i * 4 + 3] = a;
  }
  gc.putImageData(id, 0, 0);
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = ctx.createPattern(g, 'repeat');
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.010 + rnd() * 0.008;
  ctx.fillStyle = 'rgb(' + (120 + Math.floor(rnd() * 80)) + ',' + (120 + Math.floor(rnd() * 80)) + ',' + (100 + Math.floor(rnd() * 80)) + ')';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function diaryDrawTextFit(ctx, text, opt) {
  // 横排正文：自动缩字适配区域；返回占用区域信息
  var fs = Math.round(opt.base * opt.scale);
  var lhF = opt.lhF || 2.15, ls = opt.ls != null ? opt.ls : 3;
  var lines, lh, totalH, minFs = Math.max(26, Math.round(opt.base * 0.58));
  for (; fs >= minFs; fs -= 2) {
    diarySetFont(ctx, opt.font, opt.weight || '400', fs);
    lines = diaryWrapH(ctx, text, opt.maxW);
    lh = fs * lhF; totalH = lines.length * lh;
    if (opt.maxLines && lines.length <= opt.maxLines && totalH <= opt.areaH) break;
    if (!opt.maxLines && totalH <= opt.areaH) break;
  }
  if (fs < minFs) fs = minFs;
  diarySetFont(ctx, opt.font, opt.weight || '400', fs);
  lines = diaryWrapH(ctx, text, opt.maxW);
  lh = fs * lhF;
  var maxLines = Math.max(1, Math.floor(opt.areaH / lh));
  if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…'; }
  totalH = lines.length * lh;
  var pad = (opt.areaH - totalH);
  var top = opt.areaTop + pad * (opt.alignV === 'top' ? 0.12 : opt.alignV === 'bottom' ? 0.88 : 0.5) + lh * 0.22;
  ctx.save();
  ctx.fillStyle = opt.color; ctx.textBaseline = 'middle';
  if (opt.halo) { ctx.shadowColor = opt.halo; ctx.shadowBlur = 10; }
  var startX = opt.alignH === 'left' ? opt.colLeft : opt.alignH === 'right' ? opt.colRight : opt.centerX;
  var al = opt.alignH === 'left' ? 'left' : opt.alignH === 'right' ? 'right' : 'center';
  for (var i = 0; i < lines.length; i++) {
    var y = top + i * lh;
    if (ls) diaryDrawSpaced(ctx, lines[i], startX, y, ls, al); else { ctx.textAlign = al; ctx.fillText(lines[i], startX, y); }
  }
  ctx.restore();
  return { fs: fs, top: top - lh * 0.2, bottom: top + (lines.length - 1) * lh + lh * 0.25, left: opt.colLeft, right: opt.colRight };
}

function diaryDrawTextV(ctx, text, opt) {
  var fs = Math.round(opt.base * opt.scale), minFs = Math.max(28, Math.round(opt.base * 0.58));
  var cap = clamp(Math.round(diary.colChars || 20), 8, 26);
  var ls, gap, cols, totalW, colHMax, charAdv, maxLen;
  function layout(size, maxC) {
    ls = Math.round(size * 0.21); gap = Math.round(size * 1.25); charAdv = size + ls;
    cols = diaryPackV(text, maxC);
    totalW = cols.length * size + (cols.length - 1) * gap;
    maxLen = 0; cols.forEach(function (c) { if (c.length > maxLen) maxLen = c.length; });
    colHMax = (maxLen - 1) * charAdv + size;
  }
  for (; fs >= minFs; fs -= 2) {
    layout(fs, cap);
    if (totalW <= opt.areaW && colHMax <= opt.areaH) break;
  }
  if (fs < minFs) fs = minFs;
  layout(fs, cap);
  if (colHMax > opt.areaH) {
    // 字号已到下限仍放不下：按可容纳字数收短每列，避免溢出
    var fit = Math.max(4, Math.floor((opt.areaH - fs) / Math.max(1, fs + Math.round(fs * 0.21))) + 1);
    if (fit < cap) { cap = fit; layout(fs, cap); }
  }
  var blockLeft = opt.alignH === 'left' ? opt.areaLeft : opt.alignH === 'right' ? opt.areaRight - totalW : opt.areaLeft + (opt.areaW - totalW) / 2;
  var blockTop = opt.areaTop + (opt.areaH - colHMax) * (opt.alignV === 'top' ? 0.12 : opt.alignV === 'bottom' ? 0.88 : 0.5);
  ctx.save();
  ctx.fillStyle = opt.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (opt.halo) { ctx.shadowColor = opt.halo; ctx.shadowBlur = 10; }
  diarySetFont(ctx, opt.font, opt.weight || '400', fs);
  for (var ci = 0; ci < cols.length; ci++) {
    var colX = blockLeft + totalW - ci * (fs + gap) - fs / 2;
    for (var k = 0; k < cols[ci].length; k++) ctx.fillText(cols[ci].charAt(k), colX, blockTop + k * charAdv + fs / 2);
  }
  ctx.restore();
  return { fs: fs, left: blockLeft, right: blockLeft + totalW, top: blockTop, bottom: blockTop + colHMax };
}

function diaryDrawBase(ctx, W, H, tpl, rnd) {
  ctx.fillStyle = diary.bg; ctx.fillRect(0, 0, W, H);
  // 叠加图
  var ov = diary.overlay;
  if (ov && ov !== 'none') {
    var a = Math.max(0, Math.min(1, diary.opacity / 100));
    var jx = (rnd() - 0.5) * 14, jy = (rnd() - 0.5) * 14;
    if (ov.indexOf('art:') === 0) {
      var art = ov.slice(4);
      var im = diary.imgs[diaryArtSrc(art)];
      if (im && im !== 'loading' && im !== 'error') {
        var z = 1.02 + (diary.jitter || 0) * 0.02 + rnd() * 0.015;
        diaryDrawCover(ctx, im, W, H, z, jx, jy, false, a, 'multiply');
      }
    } else if (ov === 'photo' && diary.photoImg) {
      diaryDrawCover(ctx, diary.photoImg, W, H, 1.0 + (diary.jitter || 0) * 0.03, jx, jy, false, a, 'source-over');
    }
    diarySoftWash(ctx, W, H, 0.72); // 让文字始终清晰地盖在叠加图之上
  }
}
function diarySoftWash(ctx, W, H, strength) {
  var g = ctx.createRadialGradient(W * 0.45, H * 0.42, 40, W * 0.45, H * 0.42, Math.max(W, H) * 0.62);
  g.addColorStop(0, 'rgba(255,253,247,' + (0.62 * strength) + ')');
  g.addColorStop(0.55, 'rgba(255,253,247,' + (0.28 * strength) + ')');
  g.addColorStop(1, 'rgba(255,253,247,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function diaryDrawFrame(ctx, W, H, color) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.strokeRect(44.5, 44.5, W - 89, H - 89); ctx.restore();
}
function diaryDrawFoot(ctx, W, H, y, alignRight, color, srcName, sealColor, opt) {
  opt = opt || {};
  var fs = opt.fs || 28, txt = '—— 摘自《' + srcName + '》';
  diarySetFont(ctx, opt.font || 'song', '600', fs);
  var tw = diarySpacedWidth(ctx, txt, 2);
  var sealW = opt.smallSeal ? 44 : 0, gap = opt.smallSeal ? 16 : 0;
  var total = tw + gap + sealW;
  var x0 = alignRight ? W - 84 - total : (opt.center ? (W - total) / 2 : 84);
  ctx.save(); ctx.fillStyle = color; ctx.textBaseline = 'middle';
  if (opt.halo) { ctx.shadowColor = opt.halo; ctx.shadowBlur = 12; }
  diaryDrawSpaced(ctx, txt, x0, y, 2, 'left');
  ctx.restore();
  if (opt.smallSeal) diaryDrawSeal(ctx, x0 + tw + gap, y - 22, 44, sealColor, '#fff8ef', false);
  return total;
}

var DIARY_DRAW = {
  topbar: function (ctx, W, H, tpl, rnd, date) {
    diaryDrawBase(ctx, W, H, tpl, rnd);
    var bandH = 152, pad = 76;
    ctx.fillStyle = diary.band; ctx.fillRect(0, 0, W, bandH);
    ctx.fillStyle = 'rgba(0,0,0,.06)'; ctx.fillRect(0, bandH - 2, W, 2);
    ctx.save(); ctx.fillStyle = tpl.title; ctx.textBaseline = 'middle';
    diarySetFont(ctx, 'song', '500', 44); diaryDrawSpaced(ctx, '安祥禅日签', pad, bandH / 2 + 1, 8, 'left');
    ctx.fillStyle = tpl.bandSub; diarySetFont(ctx, 'sans', '400', 21);
    ctx.textAlign = 'right'; ctx.fillText(date.d1 + ' · ' + date.d2, W - pad, bandH / 2 + 2); ctx.restore();
    diaryDrawTextFit(ctx, diary.text, {
      base: 46, scale: diary.scale / 100, font: diary.font, color: diary.color, alignH: diary.alignH, alignV: diary.alignV,
      maxW: 720, areaTop: bandH + 110, areaH: H - bandH - 110 - 240, colLeft: W / 2 - 360, colRight: W / 2 + 360, centerX: W / 2, ls: 3
    });
    diaryDrawFoot(ctx, W, H, H - 115, true, tpl.sub, diary.source, '#b5342a', { fs: 28, smallSeal: true });
  },
  goldband: function (ctx, W, H, tpl, rnd, date) {
    diaryDrawBase(ctx, W, H, tpl, rnd);
    var bandH = Math.round(H * 0.175);
    var g = ctx.createLinearGradient(0, 0, W, bandH);
    g.addColorStop(0, diaryShade(diary.band, 0.22)); g.addColorStop(0.55, diary.band); g.addColorStop(1, diaryShade(diary.band, -0.08));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, bandH);
    ctx.fillStyle = 'rgba(110,84,45,.22)'; ctx.fillRect(0, bandH, W, 2);
    var big = H >= 1800;
    ctx.save(); ctx.fillStyle = diaryShade(tpl.title, 0);
    diarySetFont(ctx, 'song', '500', big ? 58 : 50); ctx.textBaseline = 'middle';
    diaryDrawSpaced(ctx, '安祥禅日签', 88, bandH * 0.37, 11, 'left');
    ctx.fillStyle = tpl.bandSub; diarySetFont(ctx, 'sans', '400', big ? 24 : 21);
    diaryDrawSpaced(ctx, date.d1 + ' · ' + date.d2, 90, bandH * 0.64, 1.5, 'left'); ctx.restore();
    diaryDrawTextFit(ctx, diary.text, {
      base: 48, scale: diary.scale / 100, font: diary.font, color: diary.color, alignH: diary.alignH, alignV: diary.alignV,
      maxW: 720, areaTop: bandH + 90, areaH: H - bandH - 90 - 330, colLeft: W / 2 - 360, colRight: W / 2 + 360, centerX: W / 2, ls: 3
    });
    diaryDrawFoot(ctx, W, H, H - 140, true, tpl.sub, diary.source, '#b5342a', { fs: 30, smallSeal: true });
  },
  clean: function (ctx, W, H, tpl, rnd, date) {
    diaryDrawBase(ctx, W, H, tpl, rnd);
    var yT = H * 0.095;
    ctx.save(); ctx.fillStyle = tpl.title; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    diarySetFont(ctx, 'song', '600', 50); diaryDrawSpaced(ctx, '安祥禅日签', W / 2, yT, 13, 'center');
    ctx.fillStyle = tpl.bandSub; diarySetFont(ctx, 'sans', '400', 22);
    diaryDrawSpaced(ctx, date.d1 + ' · ' + date.d2, W / 2, yT + 64, 2, 'center');
    ctx.restore();
    var yL = yT + 98, rw = 780, rx = (W - rw) / 2;
    ctx.fillStyle = 'rgba(44,53,48,.24)'; ctx.fillRect(rx, yL, rw, 1.5);
    ctx.fillStyle = diary.color; ctx.fillRect(rx, yL, rw * 0.15, 1.8);
    var top = yL + 110, bottom = H - 230;
    diaryDrawTextFit(ctx, diary.text, {
      base: 46, scale: diary.scale / 100, font: diary.font, color: diary.color, alignH: diary.alignH, alignV: diary.alignV,
      maxW: 720, areaTop: top, areaH: bottom - top, colLeft: W / 2 - 360, colRight: W / 2 + 360, centerX: W / 2, ls: 3
    });
    diaryDrawFoot(ctx, W, H, H - 115, true, tpl.sub, diary.source, diary.band || '#b5342a', { fs: 28, smallSeal: true });
  },
  redbar: function (ctx, W, H, tpl, rnd, date) {
    diaryDrawBase(ctx, W, H, tpl, rnd);
    ctx.fillStyle = diary.band; ctx.fillRect(0, 0, 152, H);
    ctx.save(); ctx.fillStyle = tpl.title; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    diarySetFont(ctx, 'song', '500', 44);
    var chars = '安祥禅日签', step = 44 + 17, total = chars.length * step - 17, y0 = (H - total) / 2 + 22;
    for (var i = 0; i < chars.length; i++) ctx.fillText(chars.charAt(i), 76, y0 + i * step);
    ctx.fillStyle = tpl.bandSub; diarySetFont(ctx, 'sans', '400', 22); ctx.textAlign = 'left';
    ctx.fillText(date.d1 + ' · ' + date.d2, 236, 106); ctx.restore();
    var area = { left: 236, right: W - 116, top: 232, bottom: H - 152 };
    diaryDrawTextV(ctx, diary.text, {
      base: 52, scale: diary.scale / 100, font: diary.font, color: diary.color, alignH: diary.alignH, alignV: diary.alignV,
      areaLeft: area.left, areaRight: area.right, areaTop: area.top, areaH: area.bottom - area.top, areaW: area.right - area.left
    });
    diaryDrawFoot(ctx, W, H, H - 104, true, tpl.sub, diary.source, '#b5342a', { fs: 28, smallSeal: true });
  },
  lotus: function (ctx, W, H, tpl, rnd, date) {
    diaryDrawBase(ctx, W, H, tpl, rnd);
    diaryDrawFrame(ctx, W, H, 'rgba(40,80,68,.22)');
    ctx.save(); ctx.textBaseline = 'middle';
    diaryDrawSeal(ctx, 92, 100, 42, '#b5342a', '#fff8ef', false);
    ctx.fillStyle = tpl.title; diarySetFont(ctx, 'song', '600', 46); diaryDrawSpaced(ctx, '安祥禅日签', 152, 122, 7, 'left');
    ctx.fillStyle = tpl.bandSub; diarySetFont(ctx, 'sans', '400', 22);
    diaryDrawSpaced(ctx, date.d1 + ' · ' + date.d2, 92, 175, 1.6, 'left'); ctx.restore();
    ctx.fillStyle = 'rgba(44,84,70,.42)'; ctx.fillRect(92, 205, 620, 1.5);
    var top = 300, bottom = H - 220;
    diaryDrawTextFit(ctx, diary.text, {
      base: 46, scale: diary.scale / 100, font: diary.font, color: diary.color, alignH: diary.alignH, alignV: diary.alignV,
      maxW: 720, areaTop: top, areaH: bottom - top, colLeft: W / 2 - 360, colRight: W / 2 + 360, centerX: W / 2, ls: 3, halo: 'rgba(255,255,255,.7)'
    });
    diaryDrawFoot(ctx, W, H, H - 108, true, tpl.sub, diary.source, '#b5342a', { fs: 28 });
  },
  plum: function (ctx, W, H, tpl, rnd, date) {
    diaryDrawBase(ctx, W, H, tpl, rnd);
    ctx.save(); ctx.textBaseline = 'middle';
    diarySetFont(ctx, 'song', '600', 48);
    var tw = diarySpacedWidth(ctx, '安祥禅日签', 8);
    var blockW = 40 + 16 + tw, x0 = (W - blockW) / 2;
    diaryDrawSeal(ctx, x0, 102, 40, '#b5342a', '#fff8ef', false);
    ctx.fillStyle = tpl.title; diaryDrawSpaced(ctx, '安祥禅日签', x0 + 56, 123, 8, 'left');
    ctx.fillStyle = tpl.bandSub; diarySetFont(ctx, 'sans', '400', 22);
    diaryDrawSpaced(ctx, date.d1 + ' · ' + date.d2, W / 2, 182, 1.6, 'center'); ctx.restore();
    ctx.fillStyle = 'rgba(138,115,93,.4)'; ctx.fillRect(W / 2 - 300, 214, 600, 1.5);
    var top = 300, bottom = H - 210;
    diaryDrawTextFit(ctx, diary.text, {
      base: 48, scale: diary.scale / 100, font: diary.font, color: diary.color, alignH: diary.alignH, alignV: diary.alignV,
      maxW: 720, areaTop: top, areaH: bottom - top, colLeft: W / 2 - 360, colRight: W / 2 + 360, centerX: W / 2, ls: 3, halo: 'rgba(255,252,245,.85)'
    });
    diaryDrawFoot(ctx, W, H, H - 108, true, tpl.sub, diary.source, '#b5342a', { fs: 28 });
  }
};

function diaryRender(forceNewSeed) {
  if (!diary.open) return;
  var cv = $('diaryCanvas'); if (!cv) return;
  var W = 1080, H = diary.size === '9:16' ? 1920 : 1440;
  cv.width = W; cv.height = H;
  var ctx = cv.getContext('2d');
  if (forceNewSeed) diary.seed = ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  var rnd = diaryRnd(diary.seed);
  var tpl = DIARY_TPL[diary.tpl] || DIARY_TPL.topbar;
  var date = diaryDateLines();
  ctx.save();
  try {
    (DIARY_DRAW[diary.tpl] || DIARY_DRAW.topbar)(ctx, W, H, tpl, rnd, date);
    diaryGrain(ctx, W, H, rnd);
  } catch (e) { try { toast('日签生成出错：' + e.message); } catch (x) {} }
  ctx.restore();
  try { diary.lastDataUrl = cv.toDataURL('image/jpeg', 0.93); } catch (e) { diary.lastDataUrl = ''; }
}
function diaryScheduleRender(force) {
  diary.seed = ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  if (diary.raf) cancelAnimationFrame(diary.raf);
  diary.raf = requestAnimationFrame(function () { diary.raf = 0; diaryRender(false); });
}
function diaryEnsureOverlay(cb) {
  var ov = diary.overlay;
  if (ov && ov.indexOf('art:') === 0) {
    diaryLoadImg(diaryArtSrc(ov.slice(4)), function () { cb(); });
  } else if (ov === 'photo' && diary.photoSrc && !diary.photoImg) {
    diaryLoadImg(diary.photoSrc, function (im) { diary.photoImg = im; cb(); });
  } else cb();
}
function diarySyncUI() {
  if (!diary.open) return;
  var tpl = DIARY_TPL[diary.tpl] || DIARY_TPL.topbar;
  var box = $('diaryTpls');
  if (box) [].forEach.call(box.children, function (b) { b.classList.toggle('active', b.getAttribute('data-t') === diary.tpl); });
  var s34 = $('diarySz34'), s916 = $('diarySz916');
  if (s34) s34.classList.toggle('active', diary.size === '3:4');
  if (s916) s916.classList.toggle('active', diary.size === '9:16');
  var fb = $('diaryFonts');
  if (fb) [].forEach.call(fb.children, function (b) { b.classList.toggle('active', b.getAttribute('data-f') === diary.font); });
  if ($('diaryScale')) { $('diaryScale').value = diary.scale; $('diaryScaleVal').textContent = diary.scale + '%'; }
  var _cr = $('diaryColsRow');
  if (_cr) _cr.style.display = (tpl.orient === 'v') ? '' : 'none';
  if ($('diaryCols')) $('diaryCols').value = diary.colChars || 20;
  if ($('diaryColsVal')) $('diaryColsVal').textContent = (diary.colChars || 20) + ' 字';
  var _swc = $('dswColor'), _swb = $('dswBg'), _swk = $('dswBandWrap');
  if (_swc) { _swc.firstChild.style.background = diary.color; _swc.classList.toggle('active', diary.colorTarget === 'color'); }
  if (_swb) { _swb.firstChild.style.background = diary.bg; _swb.classList.toggle('active', diary.colorTarget === 'bg'); }
  if (_swk) { _swk.firstChild.style.background = diary.band; _swk.classList.toggle('active', diary.colorTarget === 'band'); _swk.style.display = tpl.bandName ? '' : 'none'; }
  diarySyncPicker();
  var ab = $('diaryAlignH'); if (ab) [].forEach.call(ab.children, function (b) { b.classList.toggle('active', b.getAttribute('data-v') === diary.alignH); });
  var vb = $('diaryAlignV'); if (vb) [].forEach.call(vb.children, function (b) { b.classList.toggle('active', b.getAttribute('data-v') === diary.alignV); });
  if ($('diaryOverlay')) $('diaryOverlay').value = diary.overlay;
  if ($('diaryOpacity')) { $('diaryOpacity').value = diary.opacity; $('diaryOpacityVal').textContent = diary.opacity + '%'; }
  if ($('diarySrcLabel')) $('diarySrcLabel').textContent = diary.source ? ('—— 摘自《' + diary.source + '》') : '';
  var ta = $('diaryText'); if (ta && document.activeElement !== ta) ta.value = diary.text;
  if ($('diaryBandLabel')) $('diaryBandLabel').textContent = tpl.bandName || '主色';
}
var dpState = { h: 0, s: 0, v: 0 }, dpDragEl = null, dpSyncFromColor = false;
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
  if (d > 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h: h, s: mx > 0 ? d / mx * 100 : 0, v: mx * 100 };
}
function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 100) / 100; v = clamp(v, 0, 100) / 100;
  var c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
function rgbToHex(r, g, b) { return '#' + [r, g, b].map(function (x) { return ('0' + clamp(Math.round(x), 0, 255).toString(16)).slice(-2); }).join(''); }
function diaryPickerLabel(t) { return t === 'bg' ? '背景色' : t === 'band' ? ((DIARY_TPL[diary.tpl] || {}).bandName || '色块') : '文字颜色'; }
function diarySyncPicker() {
  var pk = $('diaryPicker'); if (!pk) return;
  if (!diary.colorTarget) { pk.classList.add('hidden'); return; }
  pk.classList.remove('hidden');
  if (dpSyncFromColor) {
    var c0 = diaryHexRgb(diary[diary.colorTarget] || '#000000');
    var hv0 = rgbToHsv(c0[0], c0[1], c0[2]);
    dpState.h = hv0.h; dpState.s = hv0.s; dpState.v = hv0.v; dpSyncFromColor = false;
  }
  var h = dpState.h, s = dpState.s, v = dpState.v;
  var pure = hsvToRgb(h, 100, 100);
  var pureStr = 'rgb(' + pure[0] + ',' + pure[1] + ',' + pure[2] + ')';
  var cur = hsvToRgb(h, s, v), hex = rgbToHex(cur[0], cur[1], cur[2]);
  var sv = $('dpSv');
  if (sv) sv.style.background = 'linear-gradient(to right, #fff 0%, ' + pureStr + ' 100%)';
  var hd = $('dpHueDot'); if (hd) { hd.style.left = '50%'; hd.style.top = (h / 360 * 100) + '%'; }
  var sd = $('dpSvDot'); if (sd) { sd.style.left = s + '%'; sd.style.top = (100 - v) + '%'; }
  var lb = $('dpLight');
  if (lb) lb.style.background = 'linear-gradient(to right, #000 0%, ' + 'rgb(' + hsvToRgb(h, s, 100).join(',') + ') 100%)';
  var ld = $('dpLightDot'); if (ld) { ld.style.left = v + '%'; ld.style.top = '50%'; }
  var pv = $('dpPreview'); if (pv) pv.style.background = hex;
  var hx = $('dpHex'); if (hx) hx.textContent = hex.toUpperCase();
  var tg = $('dpTarget'); if (tg) tg.textContent = '正在调整：' + diaryPickerLabel(diary.colorTarget);
}
function diaryPickerApply() {
  if (!diary.colorTarget) return;
  var cur = hsvToRgb(dpState.h, dpState.s, dpState.v);
  diary[diary.colorTarget] = rgbToHex(cur[0], cur[1], cur[2]);
  diarySyncUI(); diaryScheduleRender(false);
}
function dpBind() {
  var map = {
    dpHue: function (x, y) { dpState.h = clamp(y * 360, 0, 359.9); },
    dpSv: function (x, y) { dpState.s = clamp(x * 100, 0, 100); dpState.v = clamp((1 - y) * 100, 0, 100); },
    dpLight: function (x, y) { dpState.v = clamp(x * 100, 0, 100); }
  };
  Object.keys(map).forEach(function (id) {
    var el = $(id); if (!el) return;
    function move(e) {
      var r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      var t = (e.touches && e.touches.length) ? e.touches[0] : e;
      var x = clamp((t.clientX - r.left) / r.width, 0, 1), y = clamp((t.clientY - r.top) / r.height, 0, 1);
      map[id](x, y); dpSyncFromColor = false; diaryPickerApply();
    }
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      dpDragEl = el; try { el.setPointerCapture(e.pointerId); } catch (x) {}
      move(e);
    });
    el.addEventListener('pointermove', function (e) { if (dpDragEl !== el) return; if (e.cancelable) e.preventDefault(); move(e); });
    el.addEventListener('pointerup', function () { if (dpDragEl === el) dpDragEl = null; });
    el.addEventListener('pointercancel', function () { if (dpDragEl === el) dpDragEl = null; });
  });
}
function diaryPickColor(target) {
  if (!target) { diary.colorTarget = null; diarySyncUI(); return; }
  if (diary.colorTarget === target && !$('diaryPicker').classList.contains('hidden')) { diary.colorTarget = null; diarySyncUI(); return; }
  diary.colorTarget = target;
  var c = diaryHexRgb(diary[target] || '#000000'), hv = rgbToHsv(c[0], c[1], c[2]);
  dpState.h = hv.h; dpState.s = hv.s; dpState.v = hv.v; dpSyncFromColor = false;
  diarySyncUI();
  var pk = $('diaryPicker'); if (pk && pk.scrollIntoView) { try { pk.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }
}
function diaryResetDefaults() {
  var t = DIARY_TPL[diary.tpl] || DIARY_TPL.topbar;
  diary.bg = t.bg; diary.color = t.color; diary.band = t.band || '#b5342a';
  diary.scale = 100; diary.alignH = 'left'; diary.alignV = 'mid'; diary.font = 'song'; diary.colChars = 20;
  dpSyncFromColor = true;
  diarySyncUI(); diaryScheduleRender(false);
  toast('已还原为默认配色与版式', 1700);
}
function copyQQ(num) {
  try {
    if (window.Android && Android.copyText) { Android.copyText(String(num)); toast('已复制群号：' + num, 1600); }
    else toast('QQ 群号：' + num, 1800);
  } catch (e) { toast('QQ 群号：' + num, 1800); }
}

function diarySavePrefs() {
  // 记住用户选过的叠加图与透明度（下次打开日签默认沿用 → 每个人做出来都不一样）
  saveJSON('ax_diary_prefs', { overlay: diary.overlay || 'none', opacity: diary.opacity, photoSrc: (diary.overlay === 'photo' ? (diary.photoSrc || '') : '') });
}
function diaryLoadPrefs() {
  var p = loadJSON('ax_diary_prefs', null);
  if (p && p.overlay) {
    if (p.overlay === 'photo' && !p.photoSrc) { diary.overlay = 'none'; }
    else { diary.overlay = p.overlay; diary.photoSrc = p.photoSrc || ''; }
    if (typeof p.opacity === 'number') diary.opacity = clamp(p.opacity, 0, 100);
  }
}
function diaryApplyTplDefaults(tplId) {
  var t = DIARY_TPL[tplId] || DIARY_TPL.topbar;
  diary.tpl = tplId;
  diary.bg = t.bg; diary.band = t.band || '#b5342a'; diary.color = t.color;
  dpSyncFromColor = true;
  // 模板不带图：叠加图与透明度沿用用户上次的选择
  diary.alignH = 'left'; diary.alignV = 'mid';
}
function openDiaryModal(opt) {
  opt = opt || {};
  diary.text = diaryCleanText(opt.text || '');
  if (diary.text.length > 220) diary.text = diary.text.slice(0, 220);
  diary.source = opt.source || quoteSourceName(opt.bookId || cur.bookId, opt.chapter != null ? opt.chapter : cur.chapter);
  diary.bookId = opt.bookId || cur.bookId || ''; diary.chapter = opt.chapter != null ? opt.chapter : cur.chapter;
  if (!diary.inited) {
    diary.inited = true;
    diaryApplyTplDefaults('topbar');
    diaryLoadPrefs();
    diary.font = 'song'; diary.scale = 100; diary.size = '3:4';
    var box = $('diaryTpls');
    if (box) box.innerHTML = Object.keys(DIARY_TPL).map(function (k) { return '<button class="dchip" data-t="' + k + '" onclick="App.diaryTpl(\'' + k + '\')">' + DIARY_TPL[k].name + '</button>'; }).join('');
    var ov = $('diaryOverlay');
    if (ov) {
      var oh = '<option value="none">无</option>';
      Object.keys(DIARY_ART_NAMES).forEach(function (k) { oh += '<option value="art:' + k + '">水墨 · ' + DIARY_ART_NAMES[k] + '</option>'; });
      oh += '<option value="photo">相册选图（自定义叠加图）</option>';
      ov.innerHTML = oh;
    }
  }
  if (diary.overlay !== 'photo') diary.photoImg = null;
  diary.colorTarget = null;
  diary.open = true;
  $('diaryModal').classList.remove('hidden');
  diarySyncUI();
  diaryEnsureOverlay(function () { diaryScheduleRender(true); });
  if (diary.font && diary.font === 'kai') { try { document.fonts.load('40px AXKai'); } catch (e) {} }
}
function closeDiary() { diary.open = false; diary.colorTarget = null; var pk = $('diaryPicker'); if (pk) pk.classList.add('hidden'); $('diaryModal').classList.add('hidden'); }
function diaryFromNote(id) { var n = noteById(id); if (!n) return; openDiaryModal({ text: n.text, bookId: cur.bookId, chapter: n.chapter }); }
function diaryTpl(id) { if (!DIARY_TPL[id]) return; diaryApplyTplDefaults(id); diarySyncUI(); diaryEnsureOverlay(function () { diaryScheduleRender(true); }); }
function diarySize(sz) { diary.size = sz === '9:16' ? '9:16' : '3:4'; diarySyncUI(); diaryScheduleRender(false); }
function diaryFont(f) { diary.font = DIARY_FONT_FAM[f] ? f : 'song'; diarySyncUI(); if (f === 'kai') { try { document.fonts.load('40px AXKai').then(function () { diaryScheduleRender(false); }); } catch (e) {} } diaryScheduleRender(false); }
function diarySet(k, v) {
  if (k === 'scale') diary.scale = clamp(+v || 100, 70, 140);
  else if (k === 'cols') diary.colChars = clamp(Math.round(+v) || 20, 8, 26);
  else if (k === 'opacity') { diary.opacity = clamp(+v || 0, 0, 100); diarySavePrefs(); }
  else if (k === 'bg') { diary.bg = v; dpSyncFromColor = true; }
  else if (k === 'band') { diary.band = v; dpSyncFromColor = true; }
  else if (k === 'color') { diary.color = v; dpSyncFromColor = true; }
  else if (k === 'alignH') diary.alignH = v;
  else if (k === 'alignV') diary.alignV = v;
  else if (k === 'text') { diary.text = diaryCleanText(v); if (diary.text.length > 220) { diary.text = diary.text.slice(0, 220); var ta = $('diaryText'); if (ta) ta.value = diary.text; } }
  diarySyncUI(); diaryScheduleRender(k === 'scale' || k === 'text' || k === 'cols');
}
function diaryOverlay(v) {
  v = v || 'none';
  if (v === 'photo') {
    // 选相册图片：先打开选图，选好后才真正切到相册图；下拉框立刻回到当前真实状态，
    // 免得停在“相册选图”上、下次再选同一项不触发 change（以前就是这样导致选不了图）
    diarySyncUI();
    diaryPickPhoto();
    return;
  }
  diary.overlay = v;
  diarySavePrefs();
  diarySyncUI(); diaryEnsureOverlay(function () { diaryScheduleRender(true); });
}
function diaryPickPhoto() {
  try {
    if (window.Android && Android.pickDiaryImage) { Android.pickDiaryImage(); return; }
    toast('当前环境不支持选择图片', 1500);
  } catch (e) { toast('无法打开图片选择器', 1500); }
}
function diaryShuffle() {
  diary.jitter = Math.random();
  diary.seed = ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  // 随机微调文字位置与叠加图位置/透明度（可见变化，但保持版面平衡）
  var hs = ['left', 'center', 'right'], vs = ['top', 'mid', 'bottom'];
  diary.alignH = hs[Math.floor(Math.random() * 3)]; diary.alignV = vs[Math.floor(Math.random() * 3)];
  if (diary.overlay !== 'none') diary.opacity = clamp(Math.round(diary.opacity + (Math.random() * 24 - 12)), 25, 95);
  diarySyncUI(); diaryScheduleRender(false);
}
function diaryGetDataUrl() {
  diaryRender(true);
  var cv = $('diaryCanvas'); if (!cv) return '';
  try { return cv.toDataURL('image/jpeg', 0.93); } catch (e) { return diary.lastDataUrl; }
}
function diarySave() {
  var data = diaryGetDataUrl(); if (!data) { toast('日签生成失败'); return; }
  if (window.Android && Android.saveDiaryImage) { Android.saveDiaryImage(data, false); }
  else { diary.lastDataUrl = data; toast('已生成日签图片（当前环境不支持保存）', 1800); }
}
function diaryShare() {
  var data = diaryGetDataUrl(); if (!data) { toast('日签生成失败'); return; }
  if (window.Android && Android.saveDiaryImage) { Android.saveDiaryImage(data, true); }
  else { diary.lastDataUrl = data; toast('已生成日签图片（当前环境不支持分享）', 1800); }
}
function diaryOnNativeImage(dataUrl) {
  if (!dataUrl) return;
  diary.photoSrc = dataUrl; diary.photoImg = null;
  diary.overlay = 'photo';
  diarySavePrefs();
  diaryLoadImg(dataUrl, function (im) { diary.photoImg = im; diarySyncUI(); diaryScheduleRender(true); });
}

// ====================== 离线问书（本地问答/章节索引；不联网） ======================
var ASK_PUNCT = /[\s\u3000，。！？、；：\u201c\u201d\u2018\u2019「」『』（）()《》〈〉【】·.,!?;:~…—\-]+/g;
var ASK_FILLERS = ['请问一下', '我想问一下', '我想问', '想问一下', '想问', '请问', '耕云导师', '耕云老师', '耕云先生', '耕云', '导师', '老师',
  '书里', '书上', '书中', '书本里', '里面', '帮我查一下', '帮我查查', '帮我找一下', '帮我找找', '帮我看看', '帮我', '查一下', '查查',
  '找一下', '找找', '搜一下', '搜搜', '看看', '告诉我', '说一下', '说说', '讲讲', '讲一讲', '关于', '对于', '有关', '到底', '究竟',
  '怎么办才好', '怎么办', '怎么对治', '如何对治', '怎么处理', '该怎么', '应该怎么', '应该怎么办', '要怎么办', '怎么做', '如何做',
  '怎么修', '如何修', '怎样才能', '怎么才能', '如何才能', '什么叫', '什么是', '啥叫', '啥是', '是什么意思', '是什么', '为什么', '为啥',
  '怎么样', '怎么', '如何', '什么', '心里', '心中', '老是', '总是', '经常', '一直', '觉得', '感觉', '自己', '我们',
  '的', '了', '吗', '呢', '啊', '呀', '吧', '嘛', '哦', '我', '你', '您'];
ASK_FILLERS.sort(function (a, b) { return b.length - a.length; });
var ask = { idx: null, docs: null, df: null, N: 0, q: '', found: [], speaking: false, speakingIdx: -1, open: false };
var BOOK_TITLE_CACHE = {};

function clipText(t, n) { t = String(t || ''); return t.length > n ? t.slice(0, n) + '…' : t; }
function bookTitle(id) {
  if (BOOK_TITLE_CACHE[id]) return BOOK_TITLE_CACHE[id];
  var b = null;
  for (var i = 0; i < catalog.length; i++) if (catalog[i].id === id) { b = catalog[i]; break; }
  return BOOK_TITLE_CACHE[id] = (b ? b.title : id);
}
function askClean(s) {
  s = String(s || '');
  for (var i = 0; i < ASK_FILLERS.length; i++) s = s.split(ASK_FILLERS[i]).join('');
  return s.replace(ASK_PUNCT, '');
}
function askBigrams(s) {
  var out = [], i; s = String(s || '');
  if (s.length <= 1) { if (s) out.push(s); return out; }
  for (i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}
function askEnsure() {
  if (ask.docs) return !!ask.idx;
  var idx = null;
  try { idx = JSON.parse(Android.readAsset('ask_index.json')); } catch (e) { idx = null; }
  if (!idx || !idx.faqs) { ask.idx = null; return false; }
  ask.idx = idx;
  var docs = [], i;
  for (i = 0; i < idx.faqs.length; i++) {
    var f = idx.faqs[i];
    docs.push({ k: 'faq', i: i, id: i, q: f.q, body: f.q + ' ' + f.q + ' ' + f.a, f: f });
  }
  var base = idx.faqs.length;
  var chs = idx.chs || [];
  for (i = 0; i < chs.length; i++) {
    var c = chs[i];
    docs.push({ k: 'ch', i: i, id: base + i, q: c.t, body: c.t + ' ' + c.t + ' ' + c.t + ' ' + (c.x || ''), f: c });
  }
  ask.docs = docs; ask.N = docs.length; ask.df = null;
  return true;
}
function askEnsureDf() {
  if (ask.df) return;
  var df = {}, i, j;
  for (i = 0; i < ask.docs.length; i++) {
    var gs = askBigrams(ask.docs[i].body), seen = {};
    for (j = 0; j < gs.length; j++) { var g = gs[j]; if (!seen[g]) { seen[g] = 1; df[g] = (df[g] || 0) + 1; } }
  }
  ask.df = df;
}
function askCount(s, g) {
  var c = 0, p = 0;
  while (c < 3) { var k = s.indexOf(g, p); if (k < 0) break; c++; p = k + g.length; }
  return c;
}
function askSearch(q, topn) {
  q = toSimp(String(q || ''));
  if (!askEnsure()) return [];
  askEnsureDf();
  var core = askClean(q); if (!core) return [];
  var base = {}, gs = askBigrams(core), i, j, g;
  for (i = 0; i < gs.length; i++) base[gs[i]] = 1;
  var syn = ask.idx.syn || [];
  for (i = 0; i < syn.length; i++) {
    var grp = syn[i], hit = false;
    for (j = 0; j < grp.length; j++) if (grp[j].length >= 2 && core.indexOf(grp[j]) >= 0) { hit = true; break; }
    if (!hit) continue;
    for (j = 0; j < grp.length; j++) {
      if (grp[j].length < 2 || core.indexOf(grp[j]) >= 0) continue;
      var g2 = askBigrams(grp[j]);
      for (var k = 0; k < g2.length; k++) if (!base[g2[k]]) base[g2[k]] = 0.4;
    }
  }
  var terms = [], tot = 0;
  for (g in base) {
    var c = ask.df[g] || 0;
    if (c > 0) { var idf = Math.log(1 + ask.N / c); terms.push({ g: g, w: base[g], idf: idf }); tot += idf * base[g]; }
  }
  if (!terms.length) return [];
  var boost = {}, guides = ask.idx.guides || [];
  for (i = 0; i < guides.length; i++) {
    var kws = guides[i].kw || [], hit2 = false;
    for (j = 0; j < kws.length; j++) if (core.indexOf(kws[j]) >= 0) { hit2 = true; break; }
    if (hit2) { var ids = guides[i].ids || []; for (j = 0; j < ids.length; j++) boost[ids[j]] = (boost[ids[j]] || 0) + 1.0; }
  }
  var out = [];
  for (i = 0; i < ask.docs.length; i++) {
    var d = ask.docs[i], matched = 0, pm = 0;
    for (j = 0; j < terms.length; j++) {
      var tm = terms[j], cnt = askCount(d.body, tm.g);
      if (cnt) matched += tm.idf * tm.w * (1 + 0.05 * Math.min(cnt - 1, 2));
      if (d.q.indexOf(tm.g) >= 0) pm += tm.idf;
    }
    var bst = boost[d.id] || 0;
    if (!matched && !bst) continue;
    var cov = tot ? matched / tot : 0;
    var bonus = 0;
    if (core.length >= 2) {
      if (d.q.indexOf(core) >= 0) bonus += 0.9;
      else if (d.q.length >= 2 && core.indexOf(d.q) >= 0) bonus += 0.7;
      else if (d.body.indexOf(core) >= 0) bonus += 0.25;
    }
    var score = cov + 0.22 * (pm / tot) + bonus + bst;
    if (d.k === 'faq') score *= 1.04;
    if (score > 0.25) out.push({ d: d, sc: score });
  }
  out.sort(function (a, b) { return b.sc - a.sc; });
  var res = [], lim = Math.min(topn || 4, out.length);
  for (i = 0; i < lim; i++) res.push(out[i].d);
  return res;
}

// ---- 问书界面 ----
function stopPlainSpeech() {
  try { if (window.Android && Android.stopPlain) Android.stopPlain(); } catch (e) {}
  if (ask.speaking) { ask.speaking = false; ask.speakingIdx = -1; askSyncSpeakBtns(); }
}
function askAskSay() {}
function askReadText(d) {
  if (!d) return '';
  if (d.k === 'faq') return '《' + bookTitle(d.f.b) + '》。问：' + d.f.q + ' 答：' + String(d.f.a).replace(/\s+/g, ' ');
  return '《' + bookTitle(d.f.b) + '》' + d.f.t + '。' + (d.f.x || '');
}
function askSyncSpeakBtns() {
  var btns = document.querySelectorAll('#askBody .ask-speak');
  for (var i = 0; i < btns.length; i++) {
    var b = btns[i], on = ask.speaking && (+b.getAttribute('data-i')) === ask.speakingIdx;
    b.textContent = on ? '⏹ 停止朗读' : '🔊 听答案';
    b.classList.toggle('on', !!on);
  }
}
function askSpeak(idx) {
  var d = ask.found[idx]; if (!d) return;
  if (ask.speaking) { stopPlainSpeech(); return; }
  if (tts.active) stopTts();
  if (audio.state === 'playing' || audio.state === 'loading') { try { if (window.Android && Android.audioPause) Android.audioPause(); } catch (e) {} }
  ask.speaking = true; ask.speakingIdx = idx; askSyncSpeakBtns();
  if (window.Android && Android.speakPlain) {
    try { Android.speakPlain(askReadText(d), S.ttsRate); }
    catch (e) { ask.speaking = false; ask.speakingIdx = -1; askSyncSpeakBtns(); toast('朗读失败'); }
  } else {
    ask.speaking = false; ask.speakingIdx = -1; askSyncSpeakBtns();
    toast('当前环境不支持语音朗读');
  }
}
function askHotChips() {
  var hot = (ask.idx && ask.idx.hot) || [];
  if (!hot.length) return '';
  var h = '<div class="ask-hot-t">可以直接点下面这些问题：</div><div class="asst-chips">';
  for (var i = 0; i < hot.length; i++) h += '<button class="asst-chip" onclick="App.askHot(' + i + ')">' + esc(hot[i]) + '</button>';
  return h + '</div>';
}
function askCardHtml(d, idx, primary) {
  var f = d.f, isFaq = d.k === 'faq';
  var src = '《' + bookTitle(f.b) + '》' + (isFaq && f.ct ? ' · ' + f.ct : '');
  var q = isFaq ? f.q : f.t;
  var ans = isFaq ? f.a : (f.x || '');
  if (!primary) ans = clipText(String(ans).replace(/\n/g, ' '), 92);
  var speaking = ask.speaking && ask.speakingIdx === idx;
  return '<div class="ask-card' + (primary ? ' primary' : '') + '">' +
    '<div class="ask-src">' + esc(src) + '</div>' +
    '<div class="ask-q">' + (isFaq ? '问：' : '') + esc(q) + '</div>' +
    '<div class="ask-a">' + esc(ans).replace(/\n/g, '<br>') + '</div>' +
    '<div class="ask-acts">' +
      '<button class="ask-btn ask-speak' + (speaking ? ' on' : '') + '" data-i="' + idx + '" onclick="App.askSpeak(' + idx + ')">' + (speaking ? '⏹ 停止朗读' : '🔊 听答案') + '</button>' +
      '<button class="ask-btn primary" onclick="App.askJump(' + idx + ')">看原文 ›</button>' +
    '</div></div>';
}
function askRender() {
  var body = $('askBody'), info = $('askInfo'); if (!body) return;
  if (!ask.q) {
    if (info) info.textContent = '离线检索 · 不联网';
    body.innerHTML = '<div class="ask-intro">不知道问什么？点下面的问题试试；也可以点输入框右边的 🎤 直接说。</div>' + askHotChips();
    return;
  }
  if (!ask.found.length) {
    if (info) info.textContent = '没有找到很贴切的原文';
    body.innerHTML = '<div class="ask-empty">书里没找到和「' + esc(ask.q) + '」很贴近的整段原话。<br>换个说法再试，比如用书里的词：观心、保任、安祥、忏悔、业障、持诵……</div>' + askHotChips();
    return;
  }
  var h = '<div class="ask-lead">下面都是书里的原话（按贴近程度排序）：</div>';
  h += askCardHtml(ask.found[0], 0, true);
  if (ask.found.length > 1) {
    h += '<div class="ask-more-t">其他相关</div>';
    for (var i = 1; i < ask.found.length; i++) h += askCardHtml(ask.found[i], i, false);
  }
  body.innerHTML = h;
  body.scrollTop = 0;
  if (info) info.textContent = '找到 ' + ask.found.length + ' 条相关原文（离线检索）';
}
function askOpenModal() {
  closeVoiceSel();
  ask.open = true;
  var m = $('askModal'); if (m) m.classList.remove('hidden');
  syncVoiceFab();
}
function closeAsk() {
  ask.open = false;
  var m = $('askModal'); if (m) m.classList.add('hidden');
  if (ask.speaking) stopPlainSpeech();
  syncVoiceFab();
}
function askRun(q, fromVoice) {
  q = String(q || '').trim();
  if (!ask.open) askOpenModal();
  // 网页版（PWA）：问书索引还没异步取回时先加载，好了再自动继续问（不让 iOS 同步 XHR 超时）
  if (assetAsyncOk() && !ask.idx && !ask._fail && !(Android.hasAsset && Android.hasAsset('ask_index.json'))) {
    if (!ask._loading) {
      ask._loading = true;
      var ab = $('askBody'); if (ab) ab.innerHTML = '<div class="sr-empty">正在加载问书索引…</div>';
      preloadAssets(['ask_index.json'], function (ok) {
        ask._loading = false;
        if (!ok) { ask._fail = true; toast('问书索引加载失败，请检查网络', 1800); }
        else { try { askEnsure(); } catch (e) {} }
        askRun(q, fromVoice);
      });
      return;
    }
    return;
  }
  if (!askEnsure()) {
    closeAsk();
    toast('问答索引不可用，已改用全文搜索', 2000);
    openSearch();
    srch.scope = 'all'; syncSearchScope();
    var si = $('searchInput'); if (si) si.value = q;
    runSearch(q);
    return;
  }
  ask.q = q;
  if (ask.speaking) stopPlainSpeech();
  ask.found = q ? askSearch(q, 4) : [];
  askRender();
  if (fromVoice && ask.found.length) setTimeout(function () { if (ask.open && ask.q === q && ask.found.length) askSpeak(0); }, 320);
}
function askStart(q, fromVoice) {
  askOpenModal();
  var inp = $('askInput'); if (inp) inp.value = q || '';
  askRun(q || '', fromVoice);
}
function askInputGo() {
  var q = ($('askInput') && $('askInput').value || '').trim();
  if (!q) { toast('请先说或输入你的问题', 1800); return; }
  askRun(q, false);
}
function askHot(i) {
  var hot = (ask.idx && ask.idx.hot) || []; var q = hot[i]; if (!q) return;
  if ($('askInput')) $('askInput').value = q;
  askRun(q, false);
}
function askSay() {
  voiceSay('ask');
}
function askJump(idx) {
  var d = ask.found[idx]; if (!d) return;
  closeAsk();
  if (tts.active) stopTts();
  clearSelectionOnly();
  var bookId = d.f.b;
  var go = function () {
    var b = cur.book; if (!b) return;
    var ci = clamp(d.f.c, 0, b.chapters.length - 1);
    if (d.k === 'faq') {
      loadChapter(ci, { offset: d.f.s });
      enterCustomSel(d.f.s, d.f.e, pageOfOffset(d.f.s));
      setTimeout(function () { toast('已定位到原文（可听、可复制、可做日签）', 2200); }, 520);
    } else {
      loadChapter(ci, { page: 0 });
      toast('已打开：' + d.f.t, 1700);
    }
    saveLast();
    syncVoiceFab();
  };
  if (!cur.book || cur.bookId !== bookId || $('reader').classList.contains('hidden')) openBook(bookId, false, null, go);
  else go();
}

// ====================== 全局语音管家（翻页/朗读/开书/搜索/笔记/日签/听经） ======================
var BOOK_ALIASES = {
  axc1: ['安祥禅第一集', '第一集', '安祥禅一'], axc2: ['安祥禅第二集', '第二集', '安祥禅二'], axc3: ['安祥禅第三集', '第三集', '安祥禅三'],
  gc: ['观潮随笔'], jiehuo: ['耕云解惑录', '解惑录'], airen: ['爱的人生'], shujian: ['耕云书笺', '书笺'],
  jingang: ['金刚经'], tanjing: ['六祖坛经', '坛经'], xinjing: ['心经'],
  dabeizhou: ['大悲咒'], xinyao: ['圆悟心要', '心要'], zhengfa: ['正法心传']
};
function buildBookAliases() {
  var arr = [], seen = {};
  for (var i = 0; i < catalog.length; i++) {
    var b = catalog[i], list = (BOOK_ALIASES[b.id] || []).slice();
    list.push(String(b.title || '').replace(/[·\s《》]/g, ''));
    for (var j = 0; j < list.length; j++) {
      var a = String(list[j]).replace(/[·\s《》]/g, '');
      if (a.length < 2 || seen[a]) continue;
      seen[a] = 1; arr.push({ a: a, id: b.id });
    }
  }
  arr.sort(function (x, y) { return y.a.length - x.a.length; });
  return arr;
}
function findBookByVoice(t) {
  if (/^(搜索|搜一下|搜搜|查一下|查查|找一下|找找|查找)/.test(t)) return null;
  var clean = String(t).replace(/[《》\s]/g, '');
  var mp = clean.match(/^(请|帮我|给我|我要|我想|想|现在|开始|来)+/);
  if (mp) clean = clean.slice(mp[0].length);
  var aliases = buildBookAliases(), hit = null, i;
  // ① 整句就是书名（如“心经”“观潮随笔”）：先按书名认
  for (i = 0; i < aliases.length; i++) { if (aliases[i].a === clean) { hit = aliases[i]; break; } }
  var act = '', rest0 = clean;
  if (!hit) {
    // ② 开头的动作词（可能重复说：“读读X”“读一读X”“念念X”“打开X”“翻到X”“跳到X”）
    for (var pass = 0; pass < 3; pass++) {
      var ma = rest0.match(AGENT_ACT_RE);
      if (!ma) break;
      if (!act) act = ma[1];
      rest0 = rest0.slice(ma[1].length);
    }
    // 倒装：“证道歌读给我听”“心经打开”→“把证道歌读给我听”去掉“把”后动作词在后面
    if (!act) {
      var mi = rest0.match(/^(.+?)(读给我听|读一读|读读|读一下|朗读一下|朗读|诵读|打开|念一念|念念|念一下|念|听一听|听听|听|看)$/);
      if (mi && mi[1].length >= 2) { rest0 = mi[1]; act = mi[2]; }
    }
    rest0 = rest0.replace(/^(?:找出|找到|找|翻出|翻到|跳到|跳去|跳转到|切到|切换到|转到|进入|那本|这本书的|书里的)/, '');
    rest0 = rest0.replace(/^(?:一下|一遍|一读|这(?:一)?(?:篇|章|品|本)?|那(?:一)?(?:篇|章|品)?)/, '');
    // ②b 泛指“打开某一篇文章 / 读一篇 / 看看那篇文章”→ 反问要哪一篇（接着听回答）
    if (act && /^(?:文章|篇|一篇|一篇文章|某一篇|某一篇文章|某篇|某篇文章|哪篇|哪一篇|哪一篇文章|那篇|那篇文章|这篇|这篇文章|其中一篇|书里的一篇)$/.test(rest0)) {
      return { askWhich: true, act: act, wantRead: /(朗读|读|念|诵|阅读|看|听)/.test(act), wantAudio: false };
    }
    rest0 = rest0.replace(/(这本书|这一章|这一篇|那篇文章|这篇文章|一篇文章|那(?:一)?篇|那(?:一)?章|全篇|全文|原文|原音|吧|给我听|听听|看看|看一下|读读|读一下|听一下|一下|一遍|一遍原文)+$/g, '');
    if (rest0) {
      // ②c 书名 + 篇名：“读观潮随笔里的义犬”“打开观潮随笔之冬令进补”
      var sb = asstStripBookPrefix(rest0);
      if (sb.bookId && sb.rest && sb.rest.length >= 2) {
        var bHits = agentFindChapters(sb.rest, sb.bookId);
        if (!bHits.length) { var bPy = agentPyHits(sb.rest, sb.bookId); if (bPy.length) bHits = bPy; }
        if (bHits.length) {
          var bt = bHits[0];
          var bAudio = !!AUDIO_BOOKS[sb.bookId] && /(原音|播放|放一遍|放一下|听|听听)/.test(act);
          var bRead = /(朗读|读|念|诵|阅读|看|听)/.test(act);
          return { id: sb.bookId, act: act, ch: bt.ch, wantAudio: bAudio && bt.ch === 0, wantRead: !bAudio && bRead };
        }
      }
      for (i = 0; i < aliases.length; i++) { if (rest0.indexOf(aliases[i].a) >= 0) { hit = aliases[i]; break; } }
    }
    if (hit && !act && rest0 !== hit.a) hit = null;
  }
  if (hit) {
    var id = hit.id;
    var wantAudio = !!AUDIO_BOOKS[id] && /(原音|播放|放一遍|放一下|听|听听)/.test(act);
    var wantRead = !wantAudio && /(朗读|读|念|诵|阅读|看|听)/.test(act);
    return { id: id, act: act, wantAudio: wantAudio, wantRead: wantRead };
  }
  // ③ 不是整本书，而是某一本书里的一篇（如“读读证道歌”→《正法心传》的《永嘉证道歌》、“念一念冬令进补”→《观潮随笔》）
  if (!act || !rest0 || rest0.length < 2) return null;
  var hits = agentFindChapters(rest0);
  if (!hits.length) {
    // 字面没对上：按读音猜（“一拳”→义犬、“永佳证道歌”→永嘉证道歌…）
    var pyh = agentPyHits(rest0);
    if (pyh.length) hits = pyh;
    else { var sg = agentTitleSuggest(rest0); if (sg) hits = [{ bookId: sg.bookId, book: sg.book, ch: sg.ch, title: sg.title, score: 0.86 }]; }
  }
  if (!hits.length) return null;
  var top = hits[0];
  var wRead = /(朗读|诵读|阅读|读|念|诵|看|听)/.test(act);
  // 好几篇都像、头一个又不是经论原典 → 不瞎猜，列出来问“要哪一个？”
  var ambiguous = hits.length > 1 && !AGENT_CLSBOOK[top.bookId] && (top.score - hits[1].score) < 0.25;
  if (ambiguous) return { pick: true, act: act, wantRead: wRead, wantAudio: false, options: hits.slice(0, 3) };
  var wAudio = !!AUDIO_BOOKS[top.bookId] && /(原音|播放|放一遍|放一下|听|听听)/.test(act);
  return { id: top.bookId, act: act, ch: top.ch, wantAudio: wAudio && top.ch === 0, wantRead: !wAudio && wRead };
}
function assistantOpenBook(m) {
  var title = bookTitle(m.id);
  var chTitle = '';
  if (m.ch != null) {
    try {
      var gbo = (assetAsyncOk() ? bookCache[m.id] : getBook(m.id));
      chTitle = (gbo && gbo.chapters[m.ch] || {}).title || '';
    } catch (e) {}
  }
  var label = '《' + title + '》' + (chTitle ? ' · ' + chTitle : '');
  var openAnd = function (afterOpen) {
    var done = function () {
      if (m.ch != null && cur.bookId === m.id && cur.ready) jumpChapter(m.ch);
      agent.lastTarget = { bookId: m.id, ch: (m.ch != null ? m.ch : 0), title: chTitle || title };
      if (afterOpen) { try { afterOpen(); } catch (e) {} }
    };
    if (cur.bookId !== m.id || !cur.ready) openBook(m.id, false, null, done);
    else done();
  };
  if (m.wantAudio && AUDIO_BOOKS[m.id]) {
    asst.pausedTts = false;
    openAnd(function () { audioPlay(0); });
    toast('播放原音：' + label, 1800);
    return;
  }
  if (m.wantRead) {
    asst.pausedTts = false;
    openAnd(function () { if (cur.bookId === m.id && cur.ready) startTTS(0); });   // 直接开读（不靠 setTimeout：息屏时定时器会被节流）
    toast('开始朗读：' + label, 1800);
    return;
  }
  openAnd(null);
  toast('已打开：' + label, 1600);
}
// ---------- 语音助手：实时听写 / 连续听 / 口头指令容错 ----------
var ASST_HINT_DEF = '可以直接说：读读证道歌 · 慢一点 · 下一页 · 复制义犬全文 · 打开某一篇文章 · 我刚才说到哪了';
var asst = {
  cont: (loadJSON('ax_asst_cont', true) !== false),   // 连续听：执行完一条，接着听下一条
  open: false, listening: false, phase: '', heard: false, errCount: 0,
  pausedTts: false, relistenTimer: 0, relistenAfterReply: false, triedLegacy: false,
  stopByUser: false,   // 用户手动点了“停止聆听”：面板开着也不再自动听，再点一下麦克风恢复
  readGuard: false, nativeAckPending: false, _guard: false,
  lastText: '', lastRaw: '', lastReply: '', lastRes: null, tab: 'say'
};

// 语音识别的常见同音/近音误写（只用于指令匹配，不改显示给用户的原话）
var ASST_FIX = [
  ['烦页', '翻页'], ['反页', '翻页'], ['番页', '翻页'], ['翻叶', '翻页'], ['翻夜', '翻页'],
  ['下一叶', '下一页'], ['上一叶', '上一页'], ['下一夜', '下一页'], ['上一夜', '上一页'],
  ['书家', '书架'], ['输架', '书架'], ['书驾', '书架'],
  ['木录', '目录'], ['目路', '目录'], ['目露', '目录'], ['目陆', '目录'],
  ['音亮', '音量'], ['阴凉', '音量'], ['声因', '声音'], ['生音', '声音'],
  ['朗度', '朗读'], ['狼读', '朗读'], ['郎读', '朗读'], ['朗犊', '朗读'],
  ['解或录', '解惑录'], ['解货录', '解惑录'], ['观潮随比', '观潮随笔'], ['观潮随闭', '观潮随笔'],
  ['圆悟新要', '圆悟心要'], ['正法新传', '正法心传'],
  ['六组坛经', '六祖坛经'], ['六祖谈经', '六祖坛经'], ['六祖潭经', '六祖坛经'], ['坛精', '坛经'], ['檀经', '坛经'],
  ['金刚精', '金刚经'], ['大悲洲', '大悲咒'], ['大悲昼', '大悲咒'], ['大悲皱', '大悲咒'],
  ['杂阿含金', '杂阿含经'], ['跟毒', '跟读'], ['根读', '跟读'], ['日千', '日签'], ['日迁', '日签'],
  ['定时关毕', '定时关闭'], ['继需', '继续'], ['暂听', '暂停'], ['听只', '停止'], ['关调', '关掉'],
  ['大深一点', '大声一点'], ['小深一点', '小声一点']
];
var ASST_PUNCT = /[\s\u3000，。！？、；：,.!?;:~…\-—─－"“”'‘’「」『』（）()《》〈〉【】\[\]·]/g;
function asstNorm(raw) {
  var t = toSimp(String(raw == null ? '' : raw));
  try { if (t.normalize) t = t.normalize('NFKC'); } catch (e) {}
  t = t.replace(ASST_PUNCT, '');
  for (var i = 0; i < ASST_FIX.length; i++) {
    var f = ASST_FIX[i][0];
    if (t.indexOf(f) >= 0) t = t.split(f).join(ASST_FIX[i][1]);
  }
  return t;
}
function asstClean(raw) {
  var t = asstNorm(raw), prev;
  do {
    prev = t;
    t = t.replace(/^(?:嗯|啊|呃|喂|哎|诶|那个|就是|然后|好的|好|行)+/, '');
    t = t.replace(/^(?:请|麻烦|帮我|帮忙|你给我|给我|你|您|能不能|可不可以|可以|我想|我要|现在|那就|那|就|先|顺便)+/, '');
    t = t.replace(/(?:吧|呀|啊|呢|嘛|哦|哈|哟|好吗|行吗|可以吗|好不好|行不行|谢谢|谢谢你)$/, '');
  } while (t && t !== prev);
  return t;
}
// ===== 方言/口音容错：按读音把听错的字猜回来（不计声调；zh/z、ch/c、sh/s、r/l、n/l、前后鼻音不分） =====
function pyFz(s) {
  s = String(s || '').toLowerCase();
  if (!s) return '';
  s = s.replace(/^zh/, 'z').replace(/^ch/, 'c').replace(/^sh/, 's');
  s = s.replace(/^[rn]/, 'l');
  s = s.replace(/ng$/, 'n');
  return s;
}
function pySeqFz(s) {
  s = String(s || ''); var out = [], i, v; pyCharInit();
  for (i = 0; i < s.length; i++) { v = PY_CHAR[s.charAt(i)]; if (!v) return null; var sy = v.split('/')[1] || ''; if (!sy) return null; out.push(pyFz(sy)); }
  return out;
}
var ASST_PY_CMDS = null;
function asstPyCanon(t) {
  // 整句短指令按读音对回标准说法（如“福至全篇”→复制全篇、“夏一夜”→下一页、“大慨问书”→打开问书、“停指”→停止）
  t = String(t || '');
  if (!t || t.length > 12 || !/^[\u4e00-\u9fff]+$/.test(t)) return '';
  if (!ASST_PY_CMDS) {
    ASST_PY_CMDS = {};
    ['上一页', '下一页', '上一句', '下一句', '上一篇', '下一篇', '上一章', '下一章', '翻页', '停止', '暂停', '继续', '复制', '复制全篇', '复制全文', '复制这一篇', '复制这一节', '复制这一章', '复制全章', '打开', '目录', '笔记', '笔记页', '书架', '回书架', '返回书架', '搜索', '定时关闭', '跟读', '经典摘录', '日签', '做日签', '做成日签', '打开问书', '问书', '帮助', '朗读', '读这一章', '读这一篇', '读这一节', '静音', '夜间模式', '换一换', '退出', '返回', '关掉', '关闭', '读读', '打开目录', '打开笔记', '打开问书页面', '大声一点', '小声一点', '快一点', '慢一点'].forEach(function (c) {
      var q = pySeqFz(c); if (q && q.length) ASST_PY_CMDS[q.join('|')] = c;
    });
  }
  var p = pySeqFz(t); if (!p) return '';
  return ASST_PY_CMDS[p.join('|')] || '';
}
var ASST_VERBS = ['打开', '复制', '拷贝', '翻到', '跳到', '朗读', '暂停', '停止', '继续', '播放', '搜索', '进入', '关闭', '取消'];
function asstPyVerbFix(t) {
  // 句首两字动词按读音纠错（“福至全篇”→“复制全篇”、“大慨心经”→“打开心经”）：只换动词，不改后面的书名/篇名/小节名
  t = String(t || '');
  if (t.length < 2) return t;
  var pre = t.slice(0, 2);
  if (!/^[\u4e00-\u9fff]{2}$/.test(pre)) return t;
  var pk = pySeqFz(pre); if (!pk) return t; var key = pk.join('|');
  for (var i = 0; i < ASST_VERBS.length; i++) {
    var vk = pySeqFz(ASST_VERBS[i]);
    if (vk && vk.join('|') === key) return ASST_VERBS[i] + t.slice(2);
  }
  return t;
}
function asstLooksLikeQuestion(raw) {
  var s = asstNorm(raw);
  if (!s) return false;
  if (/(吗|呢|怎么|怎样|如何|为什么|为啥|什么叫|什么是|什么意思|是什么|是不是|能不能|可不可以|要不要|该不该|有没有|对不对|好不好|行不行|多少|咋|哪|谁|为何|何为|何以|怎么会|怎么办|什么|哪些|哪里|哪儿|几)/.test(s)) return true;
  return s.length >= 12;
}

// ---------- 语音助手面板：实时文字 / 麦克风动画 / 连续听 ----------
function asstEsc(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function asstShowLive(text, cls) {
  var el = $('asstLive'); if (!el) return;
  el.textContent = text;
  el.className = 'vasst-live' + (cls ? ' ' + cls : '');
}
function asstShowHint(text) { var h = $('asstHint'); if (h) h.textContent = text; }
function asstSyncContUI() {
  var cb = $('asstContBtn');
  if (cb) { cb.classList.toggle('on', !!asst.cont); cb.textContent = asst.cont ? '连续听 开' : '连续听 关'; }
}
function asstUpdateMicUI() {
  var mic = $('asstMic'); if (!mic) return;
  mic.classList.toggle('listening', !!asst.listening);
  mic.classList.toggle('thinking', !!(asst.listening && asst.phase === 'processing'));
  var lb = $('asstMicLabel');
  if (lb) lb.textContent = asst.listening ? (asst.phase === 'processing' ? '听懂了，马上执行…' : '正在听…（说完自动执行，可以一直说；点 ■ 停）') : (asst.stopByUser ? '已暂停聆听，点麦克风继续' : '点一下，说一句话');
  asstSyncContUI();
}
function asstToggleCont() {
  asst.cont = !asst.cont;
  saveJSON('ax_asst_cont', !!asst.cont);
  asstSyncContUI();
  toast(asst.cont ? '持续聆听已开：说完一条自动接着听，可以一直说下去' : '持续聆听已关：每说完一条，点麦克风再说', 2200);
  if (asst.cont) asst.stopByUser = false;
  if (asst.cont && asst.open && !asst.listening && asstCanHearNow()) asstScheduleRelisten(450);
}
function asstRenderLast(raw, reply, res) {
  asst.lastRaw = raw || ''; asst.lastReply = reply || ''; asst.lastRes = res || asst.lastRes;
  var el = $('asstLast'); if (!el) return;
  if (!raw && !reply) { el.classList.add('hidden'); return; }
  var h = '';
  if (raw) h += '<div class="vasst-you"><b>你说</b><span>' + asstEsc(raw) + '</span></div>';
  if (reply) h += '<div class="vasst-res' + (res && res.unknown ? ' warn' : '') + '"><b>助手</b><span>' + asstEsc(reply) + '</span></div>';
  el.innerHTML = h; el.classList.remove('hidden');
}
function asstOtherModalOpen() {
  // 别的弹窗开着（关于/经典摘录/日签/拍照确认…）：先别收音
  try {
    var ms = document.querySelectorAll('.modal');
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i]; if (m.id === 'voiceSelModal') continue;
      if (!m.classList.contains('hidden')) return true;
    }
  } catch (e) {}
  return false;
}
function asstCanHearNow() {
  // 面板开着等指令 / 等回答（对/不/第几个）时：没按停就可以继续听
  if (!asst.open || asst.listening || asst.stopByUser) return false;
  if (asst.tab !== 'say') return false;
  if (vselListen && vselListen.active) return false;
  if (asstOtherModalOpen()) return false;
  if (ask.speaking) return false;
  return true;
}
function asstTtsBarge() {
  // 朗读中“插话”聆听：收到的不是指令（多半是朗读声/杂音）就安静忽略，不回“没听懂”
  return !!(tts.active && (tts.state === 'playing' || tts.state === 'loading') && asst.open && asst.cont && !asst.stopByUser);
}
function asstScheduleRelisten(ms) {
  if (asst.relistenTimer) { clearTimeout(asst.relistenTimer); asst.relistenTimer = 0; }
  var wait = typeof ms === 'number' ? ms : 550;
  if (!asstCanHearNow()) return;
  if (window.Android && Android.speechStartLater) {
    // 原生定时器：息屏/后台时 JS 的 setTimeout 会被系统节流（甚至一分钟才跑），续听必须交给原生
    try {
      asst.listening = true; asst.phase = 'starting';
      asstShowLive(asstTtsBarge() ? '正在听…（想说什么直接说，比如“停”“慢一点”）' : '正在听，请说…', 'live');
      asstUpdateMicUI();
      Android.speechStartLater('assistant', wait);
      return;
    } catch (e) { asst.listening = false; asst.phase = ''; asstUpdateMicUI(); }
  }
  asst.relistenTimer = setTimeout(function () {
    asst.relistenTimer = 0;
    if (!asstCanHearNow()) return;
    asstStartListen(true);     // 续听：朗读中就边读边听，不暂停朗读
  }, wait);
}
function asstStopListen(silent) {
  if (asst.relistenTimer) { clearTimeout(asst.relistenTimer); asst.relistenTimer = 0; }
  asst.relistenAfterReply = false;
  if (window.Android && Android.speechCancel) { try { Android.speechCancel(); } catch (e) {} }
  var was = asst.listening;
  asst.listening = false; asst.phase = '';
  asstUpdateMicUI();
  if (asst.pausedTts) {
    asst.pausedTts = false;
    if (tts.active && tts.state === 'paused') { try { if (window.Android && Android.ttsResume) Android.ttsResume(); } catch (e) {} }
  }
  if (was && !silent) asstShowLive('已暂停聆听，点麦克风继续说', '');
}
function asstStartListen(barge) {
  if (!window.Android) { toast('当前环境不支持系统语音识别，可以直接打字，或用输入法的语音输入', 3000); return; }
  if (asst.listening) return;
  if (asst.relistenTimer) { clearTimeout(asst.relistenTimer); asst.relistenTimer = 0; }
  if (!barge) { asst.stopByUser = false; asst.pausedTts = false; }
  // 手动点麦克风/刚打开面板时，正在朗读就先暂停（专心听你说）；续听（barge）时朗读中照听，不打断朗读
  if (!barge && tts.active && tts.state === 'playing') { try { Android.ttsPause(); asst.pausedTts = true; } catch (e) {} }
  if (ask.speaking) stopPlainSpeech();
  asst.heard = false; asst.phase = 'starting'; asst.triedLegacy = false; asst.errCount = 0;
  var avail = false;
  try { if (Android.speechAvailable) avail = !!Android.speechAvailable(); } catch (e) {}
  if (avail && Android.speechStart) {
    asst.listening = true;
    asstShowLive(asstTtsBarge() ? '正在听…（想说什么直接说，比如“停”“慢一点”）' : '正在听，请说…（说完自动执行，可以一直说；点 ■ 停）', 'live');
    asstShowHint(ASST_HINT_DEF);
    asstUpdateMicUI();
    try { Android.speechStart('assistant'); }
    catch (e) { asst.listening = false; asstUpdateMicUI(); asstShowLive('语音识别启动失败，可以直接打字', 'err'); }
    return;
  }
  if (Android.startVoiceInput) {
    // 没有应用内识别时退回系统识别界面（网页版也走这里）
    asstShowLive('请在弹出的界面里说话…', 'live');
    try { Android.startVoiceInput('请说一句话，比如：下一页、大声一点、读这一章、打开心经、妄念很多怎么办', 'assistant'); }
    catch (e) { asstShowLive('语音识别启动失败，可以直接打字', 'err'); toast('语音识别启动失败，可以直接打字', 2200); }
    return;
  }
  toast('当前环境不支持系统语音识别，可以直接打字，或用输入法的语音输入', 3000);
  asstShowLive('点下面的输入框打字也可以', '');
}
function asstOnState(st) {
  if (!st) return;
  if (st === 'listening' || st === 'ready') {
    asst.listening = true; asst.phase = 'ready';
    if (!asst.heard) asstShowLive('正在听，请说…', 'live');
  } else if (st === 'speaking') {
    asst.listening = true; asst.phase = 'speaking';
    if (!asst.heard) asstShowLive('在听…', 'live');
  } else if (st === 'processing') {
    asst.phase = 'processing'; asstShowLive('听懂了，马上执行…', 'live');
  }
  asstUpdateMicUI();
}
function asstOnPartial(text) {
  if (!text || !asst.open) return;
  asst.heard = true; asst.listening = true; asst.phase = 'heard';
  asstShowLive(text, 'heard');
  asstUpdateMicUI();
}
function asstErr(msg, code) {
  toast(msg || '没听清，请再说一次', 2600);
  asstShowLive('没听清', 'err');   // 先显示短句，下面按原因补提示
  var live = $('asstLive'); if (live) live.textContent = msg || '没听清，请再说一次';
  if (!asst.open) return;
  if (code === 'NO_SERVICE') {
    asstShowHint('本机缺少系统语音识别服务：可以点下面输入框打字，或用键盘上的语音输入');
    if (window.Android && Android.startVoiceInput && !asst.triedLegacy) {
      // 应用内识别不可用：自动退回系统语音识别界面再试一次
      asst.triedLegacy = true;
      try { Android.startVoiceInput('请说一句话，比如：下一页、大声一点、读这一章', 'assistant'); return; } catch (e) {}
    }
    return;
  }
  if (code === 'PERM' || code === 'EX' || code === 'AUDIO' || code === 'NO_SERVICE') {
    asst.stopByUser = true;
    asstShowHint('可以点下面输入框打字，或用键盘上的语音输入');
    return;
  }
  // 等指令/等回答：没听清 / 超时 / 忙 / 网络抖动 → 自己接着听（只有手动点停或关面板才停）
  if (code === 'NETWORK') { asstShowLive('网络不太好，等一下就继续听…', 'live'); asstScheduleRelisten(1500); return; }
  if (asst.open && !asst.stopByUser) {
    asst.errCount = (asst.errCount || 0) + 1;
    asstShowLive(asstTtsBarge() ? '在听…' : '没听清，继续听…（直接再说一遍就行）', 'live');
    asstScheduleRelisten(code === 'TIMEOUT' ? 120 : (code === 'BUSY' ? 600 : 260));
    return;
  }
  asstShowLive('没听清。点麦克风再说，或直接打字', 'err');
  if (asst.pausedTts) {
    asst.pausedTts = false;
    if (tts.active && tts.state === 'paused') { try { Android.ttsResume(); } catch (e) {} }
  }
}
function asstOnVoiceResult(p) {
  asst.listening = false; asst.phase = ''; asstUpdateMicUI();
  if (!p.ok) {
    if (p.cancelled) {
      if (asst.pausedTts) { asst.pausedTts = false; if (tts.active && tts.state === 'paused') { try { Android.ttsResume(); } catch (e) {} } }
      asstShowLive(asst.stopByUser ? '已暂停聆听，点麦克风继续说' : '已停止，点麦克风再说', '');
      return;
    }
    asstErr(p.error || '没听清，请再说一次', p.code || '');
    return;
  }
  var rs = p.results || [];
  if (!rs.length) { asstErr('没听清，请再说一次', 'NO_MATCH'); return; }
  asst.errCount = 0;
  asstHandleHeard(rs);
}
function asstHandleHeard(rs) {
  var raw = String(rs[0] || '').trim();
  if (!raw) return;
  asst.lastText = raw;
  asstShowLive(raw, 'heard');
  try { return assistantRun(raw, true, rs); }
  catch (e) { toast('执行出错：' + (e && e.message || e), 2600); return null; }
}
function assistantSay() {
  if (asst.listening) { asst.stopByUser = true; asstStopListen(); return; }
  asst.stopByUser = false;
  if ($('voiceSelModal').classList.contains('hidden')) openVoiceSel();
  if (asst.tab !== 'say') asstShowTab('say');
  asstStartListen();
}
function assistantRunInput() {
  var v = ($('asstInput') && $('asstInput').value || '').trim();
  if (!v) { toast('请先说一句话，或输入文字', 1400); return; }
  if ($('asstInput')) $('asstInput').value = '';
  assistantRun(v, false);
}
function assistantChip(text) { assistantRun(text, false); }
// ====================== 如意：唤醒词 / 待命（用 App 时喊“如意”即可唤醒） ======================
var appFg = true;
var wake = { active: false, lastAt: 0, lastHit: '', retryAt: 0 };
var PY_CHAR = null;
function pyCharInit() {
  if (PY_CHAR) return;
  PY_CHAR = {};
  var s = window.AX_PINYIN_STR || '', cur = '', buf = '';
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if ((c >= 'a' && c <= 'z') || c === '/') { buf += c; continue; }
    if (cur) PY_CHAR[cur] = '/' + buf + '/';
    cur = c; buf = '';
  }
  if (cur) PY_CHAR[cur] = '/' + buf + '/';
}
function pyMatch(c, py) { pyCharInit(); var v = PY_CHAR[c]; return !!v && v.indexOf('/' + py + '/') >= 0; }
// 唤醒词「如意」：语音识别常把同音字写成“如已 / 如一 / 如义 / 如艺…” → 第二字按读音认（ru + yi）；
// 为免把“如一盘散沙”这类句子误当唤醒词：第二字不是“意”时，后面必须断开（标点/停顿）或紧接着又是“如意”。
// 唤醒首字“如”的同音/近音（方言口音常把 r 读成 l、y）：如茹儒孺… + 卢路陆鲁露… + 于余鱼雨语玉… + 柔揉肉…
var WAKE_RU = '如茹儒孺入乳辱汝褥濡蠕洳溽缛蓐薷颥铷嚅卢泸炉芦庐颅轳胪舻鸬鲁卤虏橹六陆录禄碌鹿麓辘鹭露璐赂路潞于余予俞鱼渔愉榆瑜宇雨语玉遇育欲裕愈誉寓御狱浴喻谕峪钰娱愚盂虞禹芋郁柔揉糅蹂肉';
function wakeParse(raw) {
  var s = String(raw == null ? '' : raw);
  s = s.replace(/^[\s，,。.!！?？~～…、:：]+/, '');
  s = s.replace(/^(?:ok[\s,，]*)?(?:[rly]u[\s-]*yi)(?=$|[\s，,。.!！?？~～…、:：])/i, '如意');   // 英文识别偶尔写成 ruyi / lu yi / yu yi
  s = s.replace(/([\u4e00-\u9fff])[\s\u3000]+(?=[\u4e00-\u9fff])/g, '$1');   // “如 意” → “如意”
  for (var pass = 0; pass < 5; pass++) {
    var s2 = s.replace(/^(?:你好呀?|您好|喂喂|喂|嗨|嘿|hi|hello|hey|哎|诶|嗯|那个|请问|麻烦|劳驾|请|我说|叫|喊|小)[\s，,。.!！?？~～…、:：]*/i, '');
    if (s2 === s) break; s = s2;
  }
  var i = 0, n = s.length, hits = 0;
  for (var round = 0; round < 2; round++) {
    if (i + 1 >= n) break;
    var c1 = s.charAt(i), c2 = s.charAt(i + 1);
    if (WAKE_RU.indexOf(c1) < 0 || !pyMatch(c2, 'yi')) break;
    var strict = (c2 !== '意');
    var k = i + 2;
    var mSuf = s.slice(k).match(/^(?:呀|啊|哦|噢|喔|哪|呐|嘛|吧|呢|啦|咯|嘞|勒|哟|哈喽|儿啊|儿|在吗|在不在|在么|在嘛|你在吗|你在不在|你好|我在|我在呢|我来了|我在这里|我在的|早上好|上午好|中午好|下午好|晚上好)/);
    if (mSuf) k += mSuf[0].length;
    var p = k; while (p < n && /[\s，,。.!！?？~～…、:：]/.test(s.charAt(p))) p++;
    if (strict) {
      var linked = (p + 1 < n && WAKE_RU.indexOf(s.charAt(p)) >= 0 && pyMatch(s.charAt(p + 1), 'yi'));
      if (p === k && !linked && p < n) break;   // 同音字后面还紧接别的字 → 不是叫“如意”；整句就是“如一 / 如已 / 卢一”也算叫如意
    }
    hits++; i = p;
    if (strict) break;   // 同音变体只认一遍，后面直接当指令
  }
  if (!hits) return null;
  return { rest: s.slice(i).replace(/^[\s，,。.!！?？~～…、:：]+/, '').trim(), hits: hits };
}
function stripWakeWord(s) {
  var wp = wakeParse(s);
  return wp ? wp.rest : String(s == null ? '' : s);
}
function wakeOnly(raw) {
  var wp = wakeParse(raw);
  return !!wp && !wp.rest;
}
function syncWakeGuard() {
  // 朗读期间让原生开一个“麦克风类型”的前台服务：Android 11+ 只有前台服务/前台 App 才能用麦克风，
  // 否则息屏朗读时喊“如意”系统根本不让收音。停读且回到 App 后收起（长期在线另算）。
  try {
    if (!window.Android || !Android.wakeGuard) return;
    var want = !!((tts.active || (!appFg && asst.readGuard)) && S && S.wakeOn !== false);
    if (asst._guard === want) return;
    asst._guard = want;
    Android.wakeGuard(want);
  } catch (e) {}
}
function wakeWant() {
  if (!window.Android || !Android.speechStart) return false;
  if (!S || S.wakeOn === false) return false;
  if (asst.open || asst.listening) return false;
  if (vselListen && vselListen.active) return false;
  if (ask.speaking) return false;   // 助手正在念回话：等念完再待命，免得把自己的声音当成指令
  if (Date.now() < (wake.retryAt || 0)) return false;
  if (!(appFg || (S && S.anOnline) || tts.active || asst.readGuard)) return false;
  try { if (Android.hasMicPerm && !Android.hasMicPerm()) return false; } catch (e) {}
  var avail = false;
  try { if (Android.speechAvailable) avail = !!Android.speechAvailable(); } catch (e) {}
  return !!avail;
}
function syncWake() {
  if (!S) return;
  var want = false;
  try { want = wakeWant(); } catch (e) { want = false; }
  if (want && !wake.active) {
    var already = false;
    try { if (Android.speechActive) already = !!Android.speechActive(); } catch (e) {}
    wake.active = true; wake.lastAt = Date.now();
    if (!already) { try { Android.speechStart('wake'); } catch (e) { wake.active = false; } }
  } else if (!want && wake.active) {
    wake.active = false;
    try { if (Android.speechCancel) Android.speechCancel(); } catch (e) {}
  }
}
function wakeTick() {
  // 看门狗：待命“该听却没在听”（识别服务中途退出、权限刚给、系统掐了一次…）→ 自动重新开始
  if (!S) return;
  if (!wake.active) { try { if (wakeWant()) syncWake(); } catch (e) {} return; }
  var want = false; try { want = wakeWant(); } catch (e) {}
  if (!want) return;   // 面板打开/没权限/暂停期：交给各自的 syncWake 处理
  var alive = true;
  try { if (Android.speechActive) alive = !!Android.speechActive(); } catch (e) {}
  if (!alive && Date.now() - wake.lastAt > 1800) { wake.active = false; syncWake(); }
}
function onWakeResult(p) {
  if (!p || !p.ok) {
    // 待命识别报错（没权限 / 本机没有识别服务 / 启动失败）：清掉 active，稍后自动再试
    wake.active = false;
    var code = (p && p.code) || '';
    wake.retryAt = Date.now() + (code === 'NO_SERVICE' ? 20000 : 2500);
    try { if (Android.speechCancel) Android.speechCancel(); } catch (e) {}
    return;
  }
  var rs = p.results || [], hit = null, i;
  for (i = 0; i < rs.length; i++) {
    var raw = String(rs[i] || '').trim();
    var wp = wakeParse(toSimp(raw));
    if (wp) { hit = { raw: raw, rest: wp.rest }; break; }
  }
  if (!hit) return;   // 不是喊如意：原生层会接着待命聆听
  wake.active = false; wake.lastHit = hit.raw;
  try { if (Android.speechCancel) Android.speechCancel(); } catch (e) {}
  if (ask.speaking) stopPlainSpeech();
  if (tts.active && tts.state === 'playing') { try { Android.ttsPause(); asst.pausedTts = true; } catch (e) {} }
  openVoiceSel();            // 打开面板（不自动另起一路听，下面统一处理）
  asstShowTab('say');
  asst.open = true;
  var rest = String(hit.rest || '').trim();
  if (rest) {
    asstShowLive(rest, 'heard');
    asst.lastText = rest;
    try { assistantRun(rest, true, [rest]); }
    catch (e) { toast('执行出错：' + (e && e.message || e), 2600); }
    return;
  }
  // 只喊了“如意”：应一声“如意在，请说”，说完立刻听指令
  var ACK = '如意在，请说';
  asst.lastRaw = '如意'; asst.lastReply = ACK; asst.lastRes = { keep: true };
  asstRenderLast('如意', ACK, { keep: true });
  asstShowLive(ACK + '…', 'live');
  asst.listening = false; asst.phase = ''; asstUpdateMicUI();
  asst.wakeListenPending = true; asst.nativeAckPending = false;
  var spoke = false;
  if (window.Android && Android.ackAndListen) {
    // 原生：应一声“如意在，请说”，念完自己接着听指令（息屏时 JS 定时器会被节流，不能靠网页衔接）
    try { Android.ackAndListen(ACK, S.ttsRate); spoke = true; asst.nativeAckPending = true; } catch (e) { asst.nativeAckPending = false; }
  }
  if (!spoke && window.Android && Android.speakPlain) { try { Android.speakPlain(ACK, S.ttsRate); spoke = true; } catch (e) {} }
  if (!spoke) { asst.wakeListenPending = false; asstStartListen(); }
  else setTimeout(function () {
    // 兜底：万一本机 TTS 没有回调“说完”，3.5 秒后也自动开始听指令
    if (asst.wakeListenPending && !asst.nativeAckPending && asst.open && asst.tab === 'say' && !asst.listening) { asst.wakeListenPending = false; asstStartListen(); }
  }, 3500);
}
function setAnWake(on) {
  S.wakeOn = !!on; persist(); syncAnUI();
  if (on) wake.retryAt = 0; else asst.readGuard = false;
  syncWakeGuard();
  syncWake();
  toast(on ? '已开启：用 App 时喊“如意”就能唤醒' : '已关闭“如意”唤醒（可在设置里随时再开）', 2200);
}
function toggleAnOnline() {
  var want = !S.anOnline;
  if (want) {
    var hasP = true;
    try { if (window.Android && Android.hasMicPerm) hasP = !!Android.hasMicPerm(); } catch (e) {}
    if (!hasP) { toast('还没有麦克风权限：请先点一次语音助手麦克风并允许录音，再来开启长期在线', 3000); return; }
  }
  S.anOnline = want;
  if (S.anOnline && S.wakeOn === false) S.wakeOn = true;
  persist();
  if (window.Android && Android.anOnline) { try { Android.anOnline(!!S.anOnline); } catch (e) {} }
  if (S.anOnline) wake.retryAt = 0;
  syncAnUI(); syncWake();
  if (S.anOnline) toast('如意长期在线：已开启（退出 App、息屏也会待命；通知栏常驻「如意待命中」，会更耗电）', 3000);
  else toast('已关闭如意长期在线（只在用 App 时待命）', 2200);
}
// 语音识别语言 / 方言（手机语音识别引擎支持与否取决于机型；不支持时原生会自动换回普通话并通知这里）
var ASR_LANGS = [
  { id: 'zh-CN', name: '普通话' },
  { id: 'yue-Hant-HK', name: '粤语' },
  { id: 'zh-TW', name: '台湾国语' }
];
function asrLangName(id) { for (var i = 0; i < ASR_LANGS.length; i++) if (ASR_LANGS[i].id === id) return ASR_LANGS[i].name; return '普通话'; }
function syncAsrLang() {
  try { if (window.Android && Android.setAsrLang && S) Android.setAsrLang(S.asrLang || 'zh-CN'); } catch (e) {}
}
function setAsrLang(id) {
  var ok = false; for (var i = 0; i < ASR_LANGS.length; i++) if (ASR_LANGS[i].id === id) ok = true;
  if (!ok) id = 'zh-CN';
  S.asrLang = id; persist();
  syncAsrLang();
  // 切换识别语言后：正在待命的用新语言重新开始听
  try { if (wake.active) { wake.active = false; syncWake(); } } catch (e) {}
  syncAnUI();
  toast('语音识别语言：' + asrLangName(id) + (id === 'zh-CN' ? '（带口音的普通话也会按读音猜）' : '（手机不支持时会自动换回普通话）'), 2600);
}
function syncAnUI() {
  if (!S) return;
  var on = S.wakeOn !== false, onl = !!S.anOnline;
  var b1 = $('wakeOnBtn'), b2 = $('wakeOffBtn'), b3 = $('anOnlineBtn');
  if (b1) b1.classList.toggle('active', on);
  if (b2) b2.classList.toggle('active', !on);
  if (b3) { b3.classList.toggle('active', onl); b3.textContent = '如意长期在线（息屏/后台也待命）：' + (onl ? '开' : '关'); }
  var row = $('asrLangRow');
  if (row) [].forEach.call(row.children, function (b) { b.classList.toggle('active', b.getAttribute('data-asr') === (S.asrLang || 'zh-CN')); });
}

function cnNum(s) {
  s = String(s || '').trim(); if (!s) return NaN;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  var map = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  var total = 0, num = 0, seen = false;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (map[ch] !== undefined) { num = map[ch]; seen = true; }
    else if (ch === '十') { total += (num || 1) * 10; num = 0; seen = true; }
    else if (ch === '百') { total += (num || 1) * 100; num = 0; seen = true; }
    else if (ch === '半') { total += 0.5; seen = true; }
    else return NaN;
  }
  return seen ? total + num : NaN;
}
function parseSleepMinutes(t) {
  if (!/(停|暂停|关闭|定时)/.test(t) && !/^(听|读|念|放|播|诵)/.test(t)) return 0;
  if (!/(分钟|分|小时|钟头)/.test(t)) return 0;
  var m = String(t).match(/([0-9一二两三四五六七八九十百]+)?\s*(半)?\s*个?\s*(半)?\s*(分钟|分|小时|钟头)/);
  if (!m) return 0;
  var n = m[1] ? cnNum(m[1]) : 0; if (isNaN(n)) n = 0;
  if (m[2]) n += 0.5;           // 半小时
  if (m[3]) n += 0.5;           // 一个半小时
  if (!n) return 0;
  if (m[4] === '小时' || m[4] === '钟头') n *= 60;
  return Math.round(n);
}
function parseVoiceTags(raw) {
  var tags = [], s = String(raw || ''), out = s;
  var re = /(?:标签|标记|归类)(?:是|为|叫|写成|设为)?[：:，,\s]*([^\s，,。；;]+)/g, m;
  while ((m = re.exec(s))) {
    var parts = m[1].split(/[、\/]+/);
    for (var i = 0; i < parts.length; i++) { var x = parts[i].replace(/[。.]+$/, '').trim(); if (x && tags.indexOf(x) < 0) tags.push(x); }
    out = out.replace(m[0], ' ');
  }
  return { tags: tags, rest: out };
}
function assistantQuote() {
  if (!cur.book || !cur.ready) return null;
  if (sel && sel.custom) return { start: sel.start, end: sel.end, text: sel.text, chapter: cur.chapter, from: 'sel' };
  if (tts.active && tts.curRange) {
    var s0 = tts.curRange.start, e0 = tts.curRange.end;
    return { start: s0, end: e0, text: textBetween(s0, e0), chapter: cur.chapter, from: 'tts' };
  }
  var off = cur.anchor || 0, blk = locateBlock(off, false);
  if (!blk) return null;
  var bs = blk.s, txt = blk.x;
  var m = txt.match(/^[^。！？!?；;\n]{4,}[。！？!?；;]?/);
  var qtxt = m ? m[0] : txt.slice(0, 60);
  return { start: bs, end: bs + qtxt.length, text: qtxt, chapter: cur.chapter, from: 'page' };
}
function assistantNote(raw) {
  if (!cur.book || !cur.ready || $('reader').classList.contains('hidden')) { toast('请先打开一本书，选中要记的那段话', 2200); return; }
  var pt = parseVoiceTags(raw), tags = pt.tags;
  var s = pt.rest.replace(/\s+/g, ' ').trim();
  var body = s.replace(/^(请|帮我|给我)?(写一条笔记|写个笔记|写点笔记|写笔记|记笔记|记录一下|记录下来|记一下|记下来|记下|记到笔记里?|加入笔记|收藏这段(话)?|把这段(话)?记下来|把这一段记下来|把这段(话)?记下|把这句话记下来|记住这段(话)?)[：:，,。.\s]*/, '');
  body = body.replace(/^[：:，,。.\s]+|[，,。.\s]+$/g, '').trim();
  var q = assistantQuote();
  if (!q) { toast('请先打开一本书', 1800); return; }
  if (!body && !tags.length) tags = ['重点'];
  addAnnotation({ chapter: q.chapter, start: q.start, end: q.end, text: q.text, type: 'hl', color: S.selColor || 'yellow', note: body, tags: tags });
  clearSelectionOnly();
  var msg = '已记到笔记';
  if (tags.length) msg += '（标签：' + tags.join('、') + '）';
  if (!body) msg += q.from === 'page' ? ' · 摘录当前页开头' : (q.from === 'tts' ? ' · 摘录正在读的这句' : '');
  toast(msg, 2500);
}
function assistantDiary(raw) {
  var q = assistantQuote();
  if (!q) { toast('请先打开一本书或选中一段话', 2000); return; }
  var t = String(raw || '');
  openDiaryModal({ text: q.text, bookId: cur.bookId, chapter: q.chapter });
  clearSelectionOnly();
  var maps = [['暖杏', 'plum'], ['青岚', 'lotus'], ['暖金', 'goldband'], ['朱砂', 'redbar'], ['侧栏', 'redbar'], ['素白', 'clean'], ['顶栏', 'topbar'], ['墨绿', 'topbar']], used = '';
  for (var i = 0; i < maps.length; i++) if (t.indexOf(maps[i][0]) >= 0) { diaryTpl(maps[i][1]); used = DIARY_TPL[maps[i][1]].name; break; }
  if (/竖版|竖屏|9[:：比]16/.test(t)) diarySize('9:16');
  else if (/横版|3[:：比]4/.test(t)) diarySize('3:4');
  if (/大字|字大一点/.test(t)) diarySet('scale', clamp(diary.scale + 10, 70, 140));
  toast('已按这段话生成日签' + (used ? ' · ' + used : ''), 2000);
}

// ---------- 指令识别：先“听懂”再执行（容错：语气词、标点、同音字、“把”字句、长句） ----------
// ====================== 语音复制：全篇 / 指定篇 / 篇内小节 ======================
function copyChapterBody(c, visibleOnly) {
  // 当前篇按当前显示的文字复制（如杂阿含经折叠时只含原文）；别的篇取整篇文字
  var title = c.title || '', parts = [];
  if (visibleOnly && cur.book && c === cur.book.chapters[cur.chapter]) {
    var lastE = cur.blocks.length ? cur.blocks[cur.blocks.length - 1].e : 0;
    return { title: title, body: textBetween(0, lastE) };
  }
  (c._blocks || []).forEach(function (bl) { if (bl.x && bl.t !== 'fold') parts.push(bl.x); });
  return { title: title, body: parts.join('\n') };
}
function chapterRangeText(c, sIdx, eIdx) {
  var bs = c._blocks || c.blocks || [], parts = [];
  for (var i = sIdx; i < eIdx && i < bs.length; i++) { var bl = bs[i]; if (bl.x && bl.t !== 'fold') parts.push(bl.x); }
  return parts.join('\n');
}
function chapterSectionsOf(c) {
  // 按篇内小标题切小节：有 h2 就以 h2 为“大节”（内可含 h3 小组），没有 h2 就按 h3
  var bs = c._blocks || c.blocks || [], hs = [], out = { top: null, secs: [], subs: [] };
  bs.forEach(function (bl, i) { if (bl.t === 'h2' || bl.t === 'h3') hs.push({ i: i, t: bl.t, x: String(bl.x || '') }); });
  if (!hs.length) return out;
  out.top = hs.some(function (h) { return h.t === 'h2'; }) ? 'h2' : 'h3';
  for (var k = 0; k < hs.length; k++) {
    var h = hs[k], end = bs.length, q;
    for (q = k + 1; q < hs.length; q++) { if (out.top === 'h2') { if (hs[q].t === 'h2') { end = hs[q].i; break; } } else { end = hs[q].i; break; } }
    out.secs.push({ title: h.x, s: h.i, e: end, idx: out.secs.length + 1, level: out.top });
    if (out.top === 'h2' && h.t === 'h3') {
      var end3 = (k + 1 < hs.length) ? hs[k + 1].i : bs.length;
      out.subs.push({ title: h.x, s: h.i, e: end3, idx: out.subs.length + 1, level: 'h3' });
    }
  }
  return out;
}
function chTitleNorm(t) { return String(t || '').replace(ASST_PUNCT, ''); }
function secNorm2(s) {
  // 去掉开头序号再比较：“一、安祥是什么？” / “(一) 安祥是法的现量” → 只留标题文字
  return chTitleNorm(s).replace(/^第?[0-9一二三四五六七八九十百]+[、.．]?/, '').replace(/^[0-9一二三四五六七八九十百]+(?=[\u4e00-\u9fff])/, '');
}
function asstBookByExactName(name) {
  var clean = String(name || '').replace(/[《》「」『』\s]/g, '');
  var aliases = buildBookAliases();
  for (var i = 0; i < aliases.length; i++) { if (aliases[i].a === clean) return aliases[i].id; }
  return null;
}
function asstStripBookPrefix(name) {
  var clean = String(name || '').replace(/[《》「」『』\s]/g, '');
  var aliases = buildBookAliases(), i;
  for (i = 0; i < aliases.length; i++) {
    var a = aliases[i].a;
    if (a.length >= 2 && clean.indexOf(a) === 0 && clean.length > a.length + 1) return { bookId: aliases[i].id, rest: clean.slice(a.length).replace(/^(?:里面|里边|里头|里的|中的|里|中|内|的|之|·|、|，|,|\s)+/, '') };
  }
  return { bookId: null, rest: clean };
}
function findChapterForCopy(name, preferClassic) {
  var pre = asstStripBookPrefix(name || '');
  var qraw = String(pre.rest || '').replace(/^[《》「」『』\s]+|[《》「」『』\s]+$/g, '');
  // “第 28 篇 / 第 28 章”先记下，别把末尾的“篇/章”当限定词削掉
  var mo0 = qraw.match(/^第?([0-9一二两三四五六七八九十百零〇]+)(?:篇|章|品|经|课|则)$/);
  var q = qraw.replace(/(?:的)?(?:这一?篇|这一?章|这一?品|一整篇|整篇|全篇|全文|文章|篇|章|品)$/g, '').trim();
  if (!q && !mo0) return { ok: false, reply: '没听清要复制哪一篇，可以说“复制第 8 篇”或“复制冬令进补全篇”' };
  // 书名就是篇名 / 整本书只有一篇（如《心经》）
  if (!pre.bookId) {
    var exactBook = asstBookByExactName(q);
    if (exactBook) {
      var eb; try { eb = getBookCached(exactBook); } catch (e) { eb = null; }
      if (eb) {
        if (eb.chapters.length === 1) return { ok: true, bookId: exactBook, ch: 0, c: eb.chapters[0] };
        return { ok: false, reply: '《' + eb.title + '》一共 ' + eb.chapters.length + ' 篇，请说篇名或第几篇，比如“复制' + eb.title + '第一篇”' };
      }
    }
  }
  // 第 N 篇 / 第 N 章 / 第 N 品
  var mo = mo0 || q.match(/^第?([0-9一二两三四五六七八九十百零〇]+)(?:篇|章|品|经|课|则)$/);
  if (mo) {
    var num = cnNum(mo[1]);
    if (!(num >= 1)) return { ok: false, reply: '没听清第几篇' };
    var bid = pre.bookId || cur.bookId || (agent.lastTarget && agent.lastTarget.bookId), bb;
    try { bb = getBookCached(bid); } catch (e) { bb = null; }
    if (!bb) return { ok: false, reply: '请先打开一本书，再说第几篇' };
    if (num > bb.chapters.length) return { ok: false, reply: '《' + bb.title + '》一共 ' + bb.chapters.length + ' 篇' };
    return { ok: true, bookId: bid, ch: num - 1, c: bb.chapters[num - 1] };
  }
  var nq = chTitleNorm(q), nq2 = secNorm2(q);
  if (nq.length < 2) return { ok: false, reply: '没听清要复制哪一篇，可以说“复制第 8 篇”或“复制冬令进补全篇”' };
  var ids = [];
  if (pre.bookId) ids.push(pre.bookId); else catalog.forEach(function (b) { ids.push(b.id); });
  if (cur.bookId && ids.indexOf(cur.bookId) > 0) { ids.splice(ids.indexOf(cur.bookId), 1); ids.unshift(cur.bookId); }
  var hits = [], i, k;
  for (i = 0; i < ids.length; i++) {
    var id = ids[i], b; try { b = getBookCached(id); } catch (e) { continue; }
    var chs = b.chapters;
    for (k = 0; k < chs.length; k++) {
      var t1 = chTitleNorm(chs[k].title), t2 = secNorm2(chs[k].title);
      if (t1 === nq || (nq2 && t2 && t2 === nq2 && nq2.length >= 2)) hits.push({ bookId: id, ch: k, c: chs[k], exact: true });
      else if (t1.indexOf(nq) >= 0 || (nq2 && nq2.length >= 2 && t2 && t2.indexOf(nq2) >= 0)) hits.push({ bookId: id, ch: k, c: chs[k], exact: false });
    }
    if (!preferClassic && hits.some(function (h) { return h.exact; })) break;   // 当前书有精确命中就不再往后找（语音读篇要全书找齐，好挑经论原典）
  }
  if (!hits.length) {
    // 字面没找到 → 按读音找（如“复制一拳全文”→ 义犬；同音多篇且分不出高下时列出来让用户选）
    var pyh = agentPyHits(q, pre.bookId);
    if (pyh.length) {
      var p0 = pyh[0];
      if (pyh.length > 1 && (p0.score - pyh[1].score) < 0.05) {
        var pn = pyh.slice(0, 3).map(function (h) { return '《' + h.title + '》'; }).join('、');
        return { ok: false, reply: '听音有好几篇：' + pn + '，请说第几篇或说全名' };
      }
      var pgb; try { pgb = getBookCached(p0.bookId); } catch (e) { pgb = null; }
      if (pgb && pgb.chapters[p0.ch]) return { ok: true, bookId: p0.bookId, ch: p0.ch, c: pgb.chapters[p0.ch] };
    }
    return { ok: false, reply: '没找到「' + q + '」这一篇：可以说“复制第 8 篇”，或带上书名，比如“复制观潮随笔 冬令进补全篇”' };
  }
  if (preferClassic && hits.length > 1) {
    // 语音“读读X”：同名的篇有好几处时，优先经论原典（如“证道歌”→《正法心传》的《永嘉证道歌》，而不是《观潮随笔》里的同名随笔）
    var CLSBOOK = { zhengfa: 1, xinyao: 1, tanjing: 1, jingang: 1, xinjing: 1, dabeizhou: 1 };
    var sc = function (h) { var t = chTitleNorm(h.c.title); return (CLSBOOK[h.bookId] ? 2 : 0) + (t.slice(-nq.length) === nq ? 1 : 0) + (h.exact ? 0.5 : 0); };
    hits = hits.slice().sort(function (a, b) { return sc(b) - sc(a); });
    return { ok: true, bookId: hits[0].bookId, ch: hits[0].ch, c: hits[0].c };
  }
  var ex = hits.filter(function (h) { return h.exact; });
  if (ex.length === 1) return { ok: true, bookId: ex[0].bookId, ch: ex[0].ch, c: ex[0].c };
  if (ex.length > 1) hits = ex;
  var uniq = [], seen = {};
  hits.forEach(function (h) { var key = h.bookId + '|' + h.c.title; if (!seen[key]) { seen[key] = 1; uniq.push(h); } });
  if (uniq.length === 1) return { ok: true, bookId: uniq[0].bookId, ch: uniq[0].ch, c: uniq[0].c };
  var names = uniq.slice(0, 3).map(function (h) { return '《' + h.c.title + '》'; }).join('、');
  return { ok: false, reply: '找到好几篇对得上的：' + names + '，请说得更具体些（比如“复制第几篇”或说全名）' };
}
function parseAsstCopy(t) {
  // 识别“复制全篇 / 复制冬令进补全篇 / 冬令进补全文 / 复制第 8 篇 / 复制第一节 / 复制《安祥是什么》这一节”
  var hasCopy = /(复制|拷贝|抄写|抄一遍|抄下来)/.test(t);
  if (!hasCopy) {
    if (!/(全篇|全文)$/.test(t) || /^(读|念|朗读|播放|听|看|打开|找|搜|查)/.test(t)) return null;
  }
  var s = t.replace(/^(?:把|将)/, '');
  var m = s.match(/^(?:复制|拷贝|抄写|抄下来|抄一遍)(.*)$/);
  var obj;
  if (m) obj = m[1];
  else if (!hasCopy) obj = s;
  else {
    var m2 = s.match(/^(.*?)(?:复制|拷贝|抄写|抄下来|抄一遍)(?:下来|一遍|一下)?$/);
    if (!m2) return null;
    obj = m2[1];
  }
  obj = String(obj || '').trim();
  // 起始客套：“复制一下义犬全文”“把义犬那篇复制下来”
  obj = obj.replace(/^(?:一下|一遍|一份|这个|那个|这篇|那篇|这篇文章|那篇文章|这(?:一)?篇|那(?:一)?篇|这(?:一)?章|那(?:一)?章)+/, '').trim();
  if (!obj) return null;
  // 末尾限定词：全篇 / 全文 / 这一篇 / 那篇 …
  var mq = obj.match(/^(.*?)(?:的)?(全篇|全文|整篇|一整篇|这一篇全文|这一篇|这篇|那(?:一)?篇|这一章|这章|那一?章|整章|全章|全品|整个篇|全部内容|全部文字|这一篇文章|这篇文章|那(?:一)?篇文章|整篇全文)$/);
  if (mq) obj = mq[1].trim(); else obj = obj.replace(/(?:的)?(?:下来|一遍|一下|吧|了)+$/g, '').trim();
  obj = obj.replace(/^[《》「」『』\s]+|[《》「」『』\s]+$/g, '').trim();
  // 当前这一篇全篇
  if (!obj || /^(?:这一?篇|本篇|当前篇|当前这一篇|当前|这一?章|本章|这一本|整篇|整章|全章|全篇|全文|全部|全部内容|全部文字)$/.test(obj)) return { kind: 'copy_chapter' };
  // “把这段/这句/这个复制下来”不是整篇复制，交给后面的选段/未知处理
  if (/^(?:这|那|它|此)(?:段|句|段话|句话|一句|一段|个|里|儿|部分|些|截)$/.test(obj)) return null;
  // 小节：这一节 / 第 N 节 / 第 N 段 / 按小节标题（标题听错字按读音猜）
  if (/^(?:这?一?个?小?章节|这?一?个?小节|这?一?节|这一?节|本节|当前小?节|当前这一?节|这个小节|这一个小节|小节|小章节)$/.test(obj)) return { kind: 'copy_section', here: true };
  var mN = obj.match(/^第?([0-9一二两三四五六七八九十百零〇]+)(?:个)?(?:小章节|小节|节|段)$/);
  if (mN) { var sn = cnNum(mN[1]); if (sn >= 1) return { kind: 'copy_section', n: sn }; }
  var mSN = obj.match(/^(.+?)(?:这一?个小?章节|这一?个小?节|这一?个小?节|这一?小节|这一?节|那个?小章节|那个?个小?节|那个?小节|那一?节|这节|那节|小章节|小节|这一?段|这段)$/);
  if (mSN && mSN[1].trim().length >= 1) return { kind: 'copy_section', name: mSN[1].trim() };
  // 指定某一篇：第 N 篇 / 第 N 章 / 第 N 品
  var mC = obj.match(/^第?([0-9一二两三四五六七八九十百零〇]+)(?:篇|章|品|经|课|则)$/);
  if (mC) { var cn2 = cnNum(mC[1]); if (cn2 >= 1) return { kind: 'copy_named', n: cn2 }; }
  if (obj.length < 2) return null;
  return { kind: 'copy_named', name: obj };
}

// ====================== 篇内小章节（小节）：语音打开 / 复制，听错字按读音猜 ======================
var SEC_ALL = null;
function secHeadingOffset(c, sec) {
  var bs = c._blocks || c.blocks || [], bl = bs[sec.s];
  return bl ? (bl.s || 0) : 0;
}
function secEntriesOfChapter(bookId, ch, c) {
  var info = chapterSectionsOf(c), out = [], seen = {};
  info.secs.concat(info.subs).forEach(function (sec) {
    var key = sec.s + '|' + sec.e + '|' + sec.title; if (seen[key]) return; seen[key] = 1;
    var n = chTitleNorm(sec.title), n2 = secNorm2(sec.title) || n;
    var py = pySeqFz(n2) || pySeqOf(n2) || [];
    var btype = ((c._blocks || c.blocks || [])[sec.s] || {}).t || info.top;
    out.push({ bookId: bookId, ch: ch, c: c, sec: sec, title: sec.title, n: n, n2: n2, py: py, pyF: py.map(pyFz), isSub: sec.level === 'h3', top: btype === info.top });
  });
  return out.filter(function (e) { return e.n2 && e.n2.length >= 1; });
}
function secScoreEntry(e, qn, qn2, qpy, qf) {
  if (e.n === qn) return 1.0;
  if (e.n2 && qn2 && e.n2 === qn2 && qn2.length >= 2) return 0.98;
  var sc = 0;
  if (qn2.length >= 2 && e.n2.indexOf(qn2) >= 0) sc = 0.86;
  else if (e.n2.length >= 2 && qn2.indexOf(e.n2) >= 0 && qn2.length - e.n2.length <= 2) sc = 0.8;
  var L = qpy ? qpy.length : 0;
  if (L >= 2 && e.py && e.py.length === L) {
    var eq = true, eqF = true;
    for (var k = 0; k < L; k++) { if (e.py[k] !== qpy[k]) eq = false; if (e.pyF[k] !== qf[k]) eqF = false; }
    if (eq) return Math.max(sc, 0.94);
    if (eqF) return Math.max(sc, 0.9);
  }
  if (L >= 2 && e.py && e.py.length >= L) {
    var r = agentPyScore(qpy, e.py); if (r >= 0.8) sc = Math.max(sc, 0.62 + r * 0.24);
    else { var r2 = agentPyScore(qf, e.pyF); if (r2 >= 0.8) sc = Math.max(sc, 0.58 + r2 * 0.24); }
  }
  return sc;
}
function secAllEntries() {
  if (SEC_ALL) return SEC_ALL;
  SEC_ALL = [];
  catalog.forEach(function (b) {
    var bk; try { bk = getBookCached(b.id); } catch (e) { return; }
    (bk.chapters || []).forEach(function (c, i) { SEC_ALL = SEC_ALL.concat(secEntriesOfChapter(b.id, i, c)); });
  });
  return SEC_ALL;
}
function findSectionForVoice(name, opts) {
  // 找篇内小节：当前这一篇 → 当前这本书 → 所有书；先按字面，找不到/字不对按读音猜（错别字、口音都行）
  opts = opts || {};
  var raw = String(name || '').replace(/^[《》「」『』\s]+|[《》「」『』\s]+$/g, '');
  var pre = asstStripBookPrefix(raw);
  var bookIdHint = opts.bookId || pre.bookId || null;
  var q = pre.rest || raw;
  q = q.replace(/^(?:的|之|里|中|内)+/, '').replace(/(?:的)?(?:这一?个小?章节|这一?个小?节|这一?小节|这一?节|那个?小章节|那个?小节|那一?节|这节|那节|小章节|小节|这一?段|这段)$/g, '').trim();
  if (!q) return { ok: false, reply: '没听清要哪一小节' };
  var qn = chTitleNorm(q), qn2 = secNorm2(q) || qn;
  if (qn.length < 2) return { ok: false, reply: '没听清要哪一小节' };
  var qpy = (pySeqFz(qn2) || pySeqOf(qn2)) || [];
  if (!qpy.length) qpy = (pySeqFz(qn) || pySeqOf(qn) || []);
  var qf = qpy.map(pyFz);
  var minSc = opts.minScore || 0.8, scopes = [];
  if (opts.onlyCurrent) {
    if (cur.book && cur.ready) scopes.push({ list: secEntriesOfChapter(cur.bookId, cur.chapter, cur.book.chapters[cur.chapter]), bonus: 0 });
  } else if (bookIdHint) {
    var bb = null; try { bb = getBookCached(bookIdHint); } catch (e) {}
    if (bb) {
      var blist = [];
      bb.chapters.forEach(function (c, i) { blist = blist.concat(secEntriesOfChapter(bookIdHint, i, c)); });
      scopes.push({ list: blist, bonus: 0 });
    }
  } else {
    if (cur.book && cur.ready) scopes.push({ list: secEntriesOfChapter(cur.bookId, cur.chapter, cur.book.chapters[cur.chapter]), bonus: 0.04 });
    if (cur.bookId) {
      var cb = null; try { cb = getBookCached(cur.bookId); } catch (e) {}
      if (cb) {
        var clist = [];
        cb.chapters.forEach(function (c, i) { if (i !== cur.chapter) clist = clist.concat(secEntriesOfChapter(cur.bookId, i, c)); });
        scopes.push({ list: clist, bonus: 0.015 });
      }
    }
    scopes.push({ list: secAllEntries(), bonus: 0 });
  }
  for (var s = 0; s < scopes.length; s++) {
    var list = scopes[s].list, bonus = scopes[s].bonus, hits = [];
    for (var i = 0; i < list.length; i++) {
      var sc = secScoreEntry(list[i], qn, qn2, qpy, qf);
      if (sc >= minSc) hits.push({ e: list[i], score: sc + bonus });
    }
    if (!hits.length) continue;
    hits.sort(function (x, y) { return y.score - x.score || (x.e.n2.length - y.e.n2.length); });
    var top = hits[0];
    if (hits.length > 1 && (top.score - hits[1].score) < 0.025 && (top.e.ch !== hits[1].e.ch || top.e.bookId !== hits[1].e.bookId)) {
      var names = [], seenT = {};
      for (var h = 0; h < hits.length && names.length < 3; h++) { var nm = hits[h].e.title; if (!seenT[nm]) { seenT[nm] = 1; names.push('「' + nm + '」'); } }
      if (names.length > 1) return { ok: false, ambiguous: true, reply: '有好几节都对得上：' + names.join('、') + '，请说得更具体些' };
    }
    return { ok: true, e: top.e, score: top.score };
  }
  return { ok: false, reply: '没找到「' + q + '」这一节' };
}

// ====================== 如意小 Agent：上下文记忆 / 复合指令 / 澄清确认 / 智能兜底 ======================
// 思路：语音指令不再只认“整句台词”，而是 意图 + 实体（书名/篇名/数字，按读音容错）+ 上下文 + 可拆分的多步 + 不确定就问。
var AGENT_ACT_RE = /^(播放原音|读给我听|读一读|读一下|读读|朗读|诵读|阅读|打开|翻开|跳到|跳转到|翻到|翻出|切到|切换到|转到|进入|念一念|念一遍|念一下|念念|聆听|听一听|听一下|听听|看看|放一遍|放一下|播放|念|诵|读|看|听|放)/;
var AGENT_CLSBOOK = { zhengfa: 1, xinyao: 1, tanjing: 1, jingang: 1, xinjing: 1, dabeizhou: 1 };
var agent = { pending: null, lastTarget: null, lastKind: '', lastRaw: '', lastReply: '', hist: [] };
var AGENT_TITLES = null;
function pyOfChar(c) { pyCharInit(); var v = PY_CHAR[c]; if (!v) return ''; return v.split('/')[1] || ''; }
function pySeqOf(s) { s = String(s || ''); var out = []; for (var i = 0; i < s.length; i++) out.push(pyOfChar(s.charAt(i))); return out; }
function agentPyScore(qpy, tpy) {
  // 提问读音在篇名里“连着一整段”的对得上的比例（0–1）：如“正道歌”对上“永嘉证道歌”
  if (!qpy || !tpy || !qpy.length || tpy.length < qpy.length) return 0;
  var L = qpy.length, mx = 0;
  for (var s = 0; s <= tpy.length - L; s++) {
    var cnt = 0;
    for (var k = 0; k < L; k++) if (qpy[k] && tpy[s + k] === qpy[k]) cnt++;
    if (cnt > mx) mx = cnt;
  }
  return mx / L;
}
function agentTitlesInit() {
  if (AGENT_TITLES) return;
  AGENT_TITLES = [];
  catalog.forEach(function (b) {
    var bk; try { bk = getBookCached(b.id); } catch (e) { return; }
    (bk.chapters || []).forEach(function (c, i) {
      var n = chTitleNorm(c.title); if (!n) return;
      AGENT_TITLES.push({ bookId: b.id, book: b.title, ch: i, title: c.title, n: n, py: pySeqOf(n) });
    });
  });
}
function agentFindChapters(name, onlyBookId) {
  // 按字面对书名/篇名找篇（全书/指定书），给出打分：精确 1.0、篇名以它结尾 0.9、包含 0.8；经论原典 +0.6
  var q = String(name || '').replace(/[《》「」『』\s]/g, '');
  q = q.replace(/(?:的)?(?:这一?篇|这一?章|这一?品|一整篇|整篇|全篇|全文|文章|篇|章|品)$/g, '').trim();
  var nq = chTitleNorm(q), nq2 = secNorm2(q);
  if (nq.length < 2) return [];
  var out = [];
  catalog.forEach(function (b) {
    if (onlyBookId && b.id !== onlyBookId) return;
    var bk; try { bk = getBookCached(b.id); } catch (e) { return; }
    (bk.chapters || []).forEach(function (c, k) {
      var t1 = chTitleNorm(c.title), t2 = secNorm2(c.title), sc = 0;
      if (t1 === nq || (nq2 && t2 && t2 === nq2 && nq2.length >= 2)) sc = 1;
      else if (nq.length <= t1.length && t1.slice(-nq.length) === nq) sc = 0.9;
      else if (t1.indexOf(nq) >= 0) sc = 0.8;
      else if (nq2.length >= 2 && t2 && t2.indexOf(nq2) >= 0) sc = 0.75;
      if (sc > 0) { if (AGENT_CLSBOOK[b.id]) sc += 0.6; out.push({ bookId: b.id, book: b.title, ch: k, title: c.title, score: sc }); }
    });
  });
  out.sort(function (a, b) { return b.score - a.score; });
  return out;
}
function agentPyHits(q, onlyBookId) {
  // 按读音找篇（同音/近音：一拳→义犬、永佳证道歌→永嘉证道歌…）：两字全同音 1.0，口音近音 0.92，滑动相似 0.8+ → 0.6–0.9；经论原典 +0.06
  var nq = chTitleNorm(q); if (nq.length < 2) return [];
  var qpy = pySeqOf(nq); if (qpy.length < 2) return [];
  var qf = qpy.map(pyFz);
  agentTitlesInit();
  var out = [];
  for (var i = 0; i < AGENT_TITLES.length; i++) {
    var it = AGENT_TITLES[i]; if (onlyBookId && it.bookId !== onlyBookId) continue;
    var tpy = it.py; if (!tpy || tpy.length < 2) continue;
    var sc = 0;
    if (tpy.length === qpy.length) {
      var eq = true, eqF = true;
      for (var k = 0; k < qpy.length; k++) {
        if (!qpy[k] || qpy[k] !== tpy[k]) eq = false;
        if (!qf[k] || qf[k] !== pyFz(tpy[k])) eqF = false;
      }
      if (eq) sc = 1.0; else if (eqF) sc = 0.92;
    }
    if (!sc) {
      var r = agentPyScore(qpy, tpy); if (r >= 0.8) sc = 0.6 + r * 0.3;
      if (!sc) { var r2 = agentPyScore(qf, tpy.map(pyFz)); if (r2 >= 0.8) sc = 0.56 + r2 * 0.28; }
    }
    if (!sc) continue;
    if (AGENT_CLSBOOK[it.bookId]) sc += 0.06;
    out.push({ bookId: it.bookId, book: it.book, ch: it.ch, title: it.title, score: sc });
  }
  out.sort(function (a, b) { return b.score - a.score; });
  return out;
}
function agentTitleSuggest(q) {
  // 听错了字也能猜：按读音在全书篇名里找最像的（“永佳证道歌”“六阻坛经”…）
  var qq = String(q || '').replace(/[《》「」『』\s]/g, '').replace(AGENT_ACT_RE, '')
    .replace(/^(?:一下|一遍|这(?:一)?(?:篇|章|品|本)?)/, '').replace(/(这本书|这一章|这一篇|全篇|全文|原文|原音|吧)+$/g, '');
  var nq = chTitleNorm(qq); if (nq.length < 2 || nq.length > 14) return null;
  var qpy = pySeqOf(nq); if (qpy.length < 2) return null;
  agentTitlesInit();
  var best = null, bs = 0;
  for (var i = 0; i < AGENT_TITLES.length; i++) {
    var it = AGENT_TITLES[i], sc = 0;
    if (it.n.indexOf(nq) >= 0) sc = 0.98;
    else if (it.n.length >= 2 && it.n.length <= nq.length && nq.indexOf(it.n) >= 0) sc = 0.9;
    else { var r = agentPyScore(qpy, it.py); if (r >= 0.75) sc = 0.7 + r * 0.2; }
    if (sc > 0 && AGENT_CLSBOOK[it.bookId]) sc += 0.03;
    if (sc > bs) { bs = sc; best = it; }
  }
  return (best && bs >= 0.86) ? best : null;
}
function agentSplit(t) {
  // 复合指令拆分：“读读心经，然后慢一点，三十分钟后停” → 三步；纯书名里带逗号/“之后”的不拆（先整体能认就不拆）
  var s = String(t || '').trim(); if (!s) return [];
  var rawParts = s.split(/(?:然后|接着|再然后|随后|之后|同时|另外|并且|而且|顺便|最后|再帮我|再给我|再帮我把|再把|再去)/);
  var segs = [];
  rawParts.forEach(function (p) {
    p = p.trim(); if (!p) return;
    var subs = p.split(/[，,。；;！!]+/).map(function (x) { return x.trim(); }).filter(function (x) { return !!x; });
    var i = 0;
    while (i < subs.length) {
      var joined = subs[i], k = i;
      if (!agentQuickMatch(joined)) {
        while (k + 1 < subs.length) {
          var tryJ = joined + subs[k + 1];
          if (agentQuickMatch(tryJ)) { joined = tryJ; k++; break; }
          if (tryJ.length > 22) break;
          joined = tryJ; k++;
        }
      }
      segs.push(joined); i = k + 1;
    }
  });
  segs = segs.filter(function (x) { return asstClean(x).length > 0; });
  // 至少两步里得有一步真能执行，否则按单句处理（避免把正常长句拆碎）
  if (segs.length > 1) {
    var ok = 0;
    for (var j = 0; j < segs.length; j++) if (agentQuickMatch(segs[j]) || agentTitleSuggest(segs[j])) ok++;
    if (!ok) return [s];
  }
  return segs.length ? segs : [s];
}
function agentQuickMatch(seg) {
  var c = asstClean(seg); if (!c) return false;
  try { return !!assistantMatch(c, seg); } catch (e) { return false; }
}
function agentBookLabel(m) {
  var t = ''; try { t = bookTitle(m.id); } catch (e) {}
  var ct = ''; if (m.ch != null) { try { var gbl = (assetAsyncOk() ? bookCache[m.id] : getBook(m.id)); ct = (gbl.chapters[m.ch] || {}).title || ''; } catch (e) {} }
  var l = '《' + t + '》' + (ct ? ' · ' + ct : '');
  return (m.wantAudio && AUDIO_BOOKS[m.id] ? '播放原音：' : (m.wantRead ? '开始朗读：' : '已打开：')) + l;
}
function agentSuggestAct(t, raw) {
  // 没对上任何指令时：按读音猜一个最像的篇名，问一句“你是想读《X》吗？”——说“对”就开始
  if (!t) return null;
  var sg = agentTitleSuggest(t);
  if (!sg) return null;
  var openOnly = /^(打开|翻开|看看|看)/.test(t) && !/(读|念|诵|听)/.test(t);
  var act = { kind: 'book', m: { id: sg.bookId, act: openOnly ? '打开' : '读', ch: sg.ch, wantRead: !openOnly, wantAudio: false } };
  agent.pending = { type: 'confirm', act: act, raw: raw };
  return { kind: 'confirm', reply: '没听太清。你是想' + (openOnly ? '打开' : '读') + '《' + sg.book + '》的《' + sg.title + '》吗？说“对”就开始，说“不”就算了', keep: true, speak: true };
}
function agentRunAct(act, raw, fromVoice) {
  try { return assistantExec(act, raw, fromVoice); }
  catch (e) { return { kind: 'unknown', reply: '执行出错：' + (e && e.message || e), keep: true, speak: true }; }
}
function agentResolvePending(raw, fromVoice) {
  // 上一句助手在等回答（确认 / 几个候选挑一个）：处理“对 / 不 / 第一个 / 篇名”
  var pend = agent.pending; if (!pend) return null;
  var t = asstClean(raw), n = asstNorm(raw);
  if (!t) return null;
  if (/^(取消|算了|不用了|不要了|不要|不了|不是|不对|错了|不读了|不打开|别了|别读了|不听了)$/.test(t) || (/^(不|不是|不对|不用|不要|算了)/.test(t) && t.length <= 6)) {
    agent.pending = null;
    return { kind: 'cancel_pending', reply: '好，算了。还想听什么直接说。', keep: true, speak: true };
  }
  if (pend.type === 'open_chapter') {
    // “打开某一篇文章”的反问：接下来这句就是篇名或第几篇
    var fq = findChapterForCopy(t, true);
    if (!fq.ok) {
      return { kind: 'confirm', reply: '没找到「' + t.replace(/^(?:复制|拷贝|打开|读|念)+/, '') + '」这一篇。请再说一遍篇名，或说“第几篇”', keep: true, speak: true };
    }
    agent.pending = null;
    return agentRunAct({ kind: 'book', m: { id: fq.bookId, act: pend.act || '打开', ch: fq.ch, wantRead: !!pend.wantRead, wantAudio: false } }, raw, fromVoice);
  }
  if (pend.type === 'confirm') {
    if (/^(对|是|是的|对的|对呀|对啊|好|好的|好啊|嗯|嗯嗯|行|可以|要|要的|读吧|打开吧|开始|读|打开|没错|就是这样|继续|就它|就是它|读它|ok|OK)/.test(t)) {
      agent.pending = null;
      return agentRunAct(pend.act, raw, fromVoice);
    }
    agent.pending = null;   // 说的不是确认：当新指令处理
    return null;
  }
  if (pend.type === 'pick') {
    var opts = pend.options || [], idx = -1, i;
    var m1 = n.match(/^第?([0-9一二两三四五六七八九十]+)(?:个|篇|本|部|章|条|种)?$/);
    if (m1) idx = cnNum(m1[1]) - 1;
    if (!(idx >= 0 && idx < opts.length)) {
      var q = chTitleNorm(t), qpy = pySeqOf(q);
      for (i = 0; i < opts.length; i++) {
        var o = opts[i], on = chTitleNorm(o.title), bn = chTitleNorm(o.book || '');
        if (on === q || (q.length >= 2 && on.indexOf(q) >= 0) || (on.length >= 2 && q.indexOf(on) >= 0) || (bn && q.indexOf(bn) >= 0 && (on.indexOf(q) >= 0 || q.length <= 4))) { idx = i; break; }
      }
      if (idx < 0 && qpy.length >= 2) { for (i = 0; i < opts.length; i++) { if (agentPyScore(qpy, pySeqOf(chTitleNorm(opts[i].title))) >= 0.8) { idx = i; break; } } }
    }
    if (!(idx >= 0 && idx < opts.length)) { agent.pending = null; return null; }
    agent.pending = null;
    var pick = opts[idx];
    return agentRunAct({ kind: 'book', m: { id: pick.bookId, act: pend.act || '', ch: pick.ch, wantRead: pend.wantRead !== false, wantAudio: false } }, raw, fromVoice);
  }
  agent.pending = null; return null;
}
function agentRunSteps(steps, fromVoice, raw) {
  // 多步依次执行；每步走原来的单句匹配/执行，最后把各步回话合成一句
  var replies = [], kinds = [], last = null, reading = false;
  for (var i = 0; i < steps.length; i++) {
    var st = steps[i], t = asstClean(st); if (!t) continue;
    var m = null;
    try { m = assistantMatch(t, st); } catch (e) { m = null; }
    if (!m) { var sg = agentSuggestAct(t, st); if (sg) m = sg; }
    if (!m) { if (!asstTtsBarge()) replies.push('没听懂「' + st + '」'); continue; }
    if (m.kind === 'ask' || m.kind === 'select_fromto') break;
    var r = null;
    try { r = assistantExec(m, st, fromVoice); } catch (e) { r = { kind: 'unknown', reply: '执行出错：' + (e && e.message || e), keep: true }; }
    if (m.kind === 'book' && r && r.kind === 'book') {
      if (m.m && m.m.pick) { if (r.reply) replies.push(r.reply); break; }   // 有歧义：问了就停，等回答
      replies.push(agentBookLabel(m.m));
      if (m.m && (m.m.wantRead || m.m.wantAudio)) reading = true;
    } else if (r && r.reply && !r.quiet) replies.push(r.reply);
    if (m.kind === 'read_chapter' || m.kind === 'read_restart' || m.kind === 'read_from_here') reading = true;
    kinds.push(m.kind); last = r || last;
  }
  if (!last) return null;
  if (!replies.length) return { kind: 'multi', kinds: kinds, quiet: true, keep: true };
  return { kind: 'multi', kinds: kinds, reply: replies.join('；'), keep: true, speak: !reading };
}

function assistantMatch(t, raw) {
  var inReader = !!(cur.book && cur.ready && !$('reader').classList.contains('hidden'));
  // 方言/口音容错：整句短指令按读音对回标准说法；句首动词听错也按读音纠正（“福至全篇”→“复制全篇”）
  var pc0 = asstPyCanon(t); if (pc0 && pc0 !== t) t = pc0; else t = asstPyVerbFix(t);
  // “把”字句：把声音调大一点 → 声音调大一点（把这段…/把经典摘录… 保持原句）
  if (/^(把|将)/.test(t)) {
    var t1 = t.replace(/^(把|将)/, '');
    if (t1 && !/^(这|那|它|刚才|当前|今日|今天|每日|这句|这一)/.test(t1)) t = t1;
  }
  // 已记住选段起点时：说“到这里 / 到本页末尾”直接选到本页最后（不必记得结尾那句）
  if (voiceSel.armed && inReader && (isPageEndPhrase(t) || isChapEndPhrase(t))) return { kind: 'select_pageend', which: isChapEndPhrase(t) ? 'chap' : 'page' };
  // 帮助
  if (/^(帮助|怎么用|你能做什么|能做什么|你会什么|会做什么|有什么功能|指令|命令|语音指令|语音帮助|帮助我|使用说明|你能干啥|你都会啥|你都会什么|你都能做什么|怎么用语音控制|语音助手帮助)$/.test(t)) return { kind: 'help' };

  // 状态问答：读到哪了 / 第几页 / 这一篇多少页 / 这本书多少篇 / 你刚才说什么
  if (/^(现在|当前|我)?(读|看)?到哪(里|儿|了|啦)?[了啦吗呢]?$|^(现在|当前)?读到(哪|第几)(篇|章|页|了|哪儿|哪里)?[了啦吗呢?？]?$|^(现在|正在)?读的?(是)?(什么|啥|哪一本|哪本书|哪一篇|哪篇|哪一章)[?？]?$|^(这|现在)?(是)?哪(一)?(篇|章|本|页)[?？]?$|^现在(读到|在|是)第几页[了啦?？]?$|^现在读的哪一篇[?？]?$|^读到哪里了[?？]?$/.test(t)) return { kind: 'where' };
  if (/^(这|本)?(本)?书(一共|总共|共有|有)?(多少|几)(篇|章|品|集)|^这本书(多长|有多少|几篇|多少篇|多少字)/.test(t) || /^(这一?篇|这章|这篇)(一共|总共)?(有)?(多少|几)(页|字|句话)/.test(t) || /^这(一)?篇(多长|有多少字|多少字)/.test(t)) return { kind: 'howmany' };
  if (/^(你|刚才|刚刚|之前)(说|讲|回答)(的)?(是)?(什么|啥)[?？]?$/.test(t)) return { kind: 'repeat_reply' };

  // 指代上文：刚才那篇 / 再读一下刚才那篇
  if (/(刚才|刚刚|上次)(读|看|打开|念|听)?的?那?(一)?(篇|章|本|个)$/.test(t) || /^(再读|重读|再打开|再念|再听)(刚才|刚刚|上次)?那?(一)?(篇|章|本)$/.test(t)) {
    if (agent.lastTarget) {
      var lt = agent.lastTarget, wr2 = !/^(打开|看)/.test(t);
      return { kind: 'book', m: { id: lt.bookId, act: wr2 ? '读' : '打开', ch: lt.ch, wantRead: wr2, wantAudio: false } };
    }
  }

  // 复制（全篇 / 指定篇 / 篇内小节）
  var cp = parseAsstCopy(t);
  if (cp) return cp;

  // 经典摘录（旧称“今日法语 / 每日法语”也仍然听得懂）
  if (/^(把)?(经典摘录|今日摘录|每日摘录|今天的摘录|今日经典|每日经典|经典法语|今日法语|今天法语|每日法语|今天的法语)(做成|做|生成)(一张|个|张)?(日签)?$/.test(t) || /^(经典摘录|今日摘录|每日摘录|今日经典|今日法语|每日法语)日签$/.test(t)) return { kind: 'daily_diary' };
  if (/^(读|念|朗读|听)(一下|一遍)?(经典摘录|今日摘录|每日摘录|今天的摘录|今日经典|每日经典|今日法语|今天法语|每日法语|今天的法语)$/.test(t)) return { kind: 'daily_read' };
  if (/^(下一句法语|法语下一句|下一条法语|换一句法语|法语换一句|再来一句法语|下一条今日法语|下一句今日法语|下一句摘录|下一条摘录|换一条摘录|换一句摘录|下一条经典|下一句经典|再摘一句|再读一条摘录)$/.test(t)) return { kind: 'daily_next' };
  if (/^(上一句法语|法语上一句|上一条法语|上一条今日法语|上一句今日法语|上一句摘录|上一条摘录|上一条经典|上一句经典)$/.test(t)) return { kind: 'daily_prev' };
  if (/^(经典摘录|今日摘录|每日摘录|今天的摘录|今日经典|每日经典|经典法语|打开经典摘录|看经典摘录|看一下经典摘录|经典摘录是什么|经典摘录呢|今日法语|今天法语|每日法语|今天的法语|打开今日法语|看今日法语|今日一语|今天的一句法语|每日一句|今日法语是什么|今日法语呢|看一下今日法语)$/.test(t)) return { kind: 'daily_open' };

  // 定时关闭 / 跟读 / 单篇循环
  if (/^(取消定时|关闭定时|取消定时关闭|不用定时了|取消定时停止|停止定时|取消定时器?)$/.test(t)) return { kind: 'sleep_cancel' };
  if (/^(关闭跟读|取消跟读|不要跟读|关掉跟读|退出跟读|关闭跟读模式|关跟读|不用跟读)$/.test(t)) return { kind: 'follow_off' };
  if (/(跟读|每句|跟读模式)/.test(t) || /(读一句|每读一句|读完一句|念一句|每句).*(停|停顿|等).*(秒)/.test(t)) {
    var mf = t.match(/(?:停|停顿|等|间隔)([0-9一二两三四五六七八九十]+)秒/);
    var sec = mf ? cnNum(mf[1]) : 0;
    if (mf && !(sec >= 1 && sec <= 15)) sec = 0;
    return { kind: 'follow', sec: sec };
  }
  if (/^(定时关闭|定时停止|定时|定时暂停|开始定时|定时关)$/.test(t)) return { kind: 'sleep', min: 0 };
  var sm = parseSleepMinutes(t);
  if (sm) { if (sm > 600) sm = 600; return { kind: 'sleep', min: sm }; }
  if (/(单篇循环|循环读这一篇|这一篇循环|重复读这一篇|循环朗读|循环读|循环播放|单篇重复)/.test(t)) {
    if (/(关闭|取消|不要|别|关掉)/.test(t)) return { kind: 'loop_off' };
    return { kind: 'loop_on' };
  }

  // 按句选段（从……到……）
  if (/^(语音选段|选段|选中文字|选择文字|按句选段|选一段|选字|按句选|选一段文字|摘抄一段|复制一段文字)$/.test(t)) return { kind: 'select_mode' };
  var mv = parseVoiceFromTo(raw || t);
  if (mv && inReader && /^(从|由|自|选)/.test(t)) return { kind: 'select_fromto', from: mv.from, to: mv.to };

  // 字号（先于音量：“字大一点”）
  var fontHit = false;
  if (/(字号|字体)/.test(t)) fontHit = true;
  else if (/字/.test(t) && /(大一点|小一点|大点|小点|大些|小些|放大|缩小|放大一点|缩小一点|调大|调小|调大一点|调小一点|加大|减小|再大一点|再小一点|太大|太小)(了|啦|呀|啊)?$/.test(t)) fontHit = true;
  else if (/^(大一点|小一点|大点|小点|放大|缩小)(字|字体|字号)$/.test(t)) fontHit = true;
  if (fontHit) {
    if (/(默认|重置|还原|恢复正常|正常|恢复默认)/.test(t)) return { kind: 'font_reset' };
    if (/(太大|大过头|大了一点)/.test(t) && !/(小一点)/.test(t)) return { kind: 'font_down' };
    if (/(太小|小过头|小了一点)/.test(t) && !/(大一点)/.test(t)) return { kind: 'font_up' };
    var fBig = /(放大|调大|加大|增大|变大|大一点|大点|大些|再大|大)/.test(t), fSmall = /(缩小|调小|减小|变小|小一点|小点|小些|再小|小)/.test(t);
    if (fBig && !fSmall) return { kind: 'font_up' };
    if (fSmall && !fBig) return { kind: 'font_down' };
  }

  // 音量（系统媒体音量：朗读 / 原音 / 普通语音都生效）
  var volCtx = /(音量|声音|大声|小声|声大|声小|响一点|响点|大点声|小点声|静音|听不见|听不清|听不到|太小声|太大声|太响|太吵|轻一点|轻点|声音再|声再|声儿|响度)/.test(t) ||
    /^(大一点|小一点|大点|小点|大些|小些|高一点|低一点|响一点|轻一点|大声点|小声点|再大一点|再小一点|大声|小声|最大声|最小声|静音|太大声了?|太小声了?|太响|太吵|再大声|再小声)$/.test(t);
  if (volCtx) {
    if (/(最大声|调到最大|开到最大|声音全开|音量全开|调到最高|声音最大|音量最大|最大音量|最大声音)$/.test(t) || /(调到最大|开到最大|声音全开|音量全开)/.test(t)) return { kind: 'vol_max' };
    if (/(静音|调到最小|最小声|调到最低|声音最小|音量最小|最小音量|最小声音)$/.test(t) || /(静音|调到最小|调到最低)/.test(t) || /^(?:音量|声音)?(?:调到|调成|调为|设为|设成|改到|改成|加到|开到|到)?(?:百分之)?0(?:%|％)?$/.test(t)) return { kind: 'vol_mute' };
    if (/^(音量|声音|当前音量|现在音量|音量多少|声音多大|音量多大|声音大小|音量大小|音量是多少|声音是多大|现在声音多大|现在音量多少|音量几格|几格音量|音量怎么样|声音怎么样)$/.test(t)) return { kind: 'vol_query' };
    var mv1 = t.match(/^(?:音量|声音)(?:调到|调成|调为|设为|设成|改到|改成|加到|开到|到|调)?(?:百分之)?([0-9]+)(?:%|百分之)?$/);
    if (mv1) { var pn = cnNum(mv1[1]); if (!isNaN(pn)) return { kind: 'vol_set', pct: pn }; }
    var mv2 = t.match(/^(?:音量|声音)(?:调到|调成|调为|设为|设成|改到|改成|加到|开到|到)?(?:百分之)?([一二两三四五六七八九十百]+)(?:%|百分之)?$/);
    if (mv2) { var pn2 = cnNum(mv2[1]); if (!isNaN(pn2)) return { kind: 'vol_set', pct: pn2 }; }
    if (/(太大声|太响|太吵|刺耳|声音太大|音量太大|声太大|声大了|大过头)/.test(t)) return { kind: 'vol_down' };
    if (/(听不见|听不到|听不清|声音太小|音量太小|太小了|太小声|声太小|声小了|小过头)/.test(t)) return { kind: 'vol_up' };
    var hasUp = /(大|升|高|加|增|响|放大)/.test(t), hasDown = /(小|降|减|低|轻|细)/.test(t);
    if (hasUp && !hasDown) return { kind: 'vol_up' };
    if (hasDown && !hasUp) return { kind: 'vol_down' };
  }

  // 语速
  if (/^(语速|语速多少|现在语速|语速是多少|朗读速度|读的速度|语速怎么样|现在语速多少)$/.test(t)) return { kind: 'rate_query' };
  if (/(语速|朗读速度)(默认|正常|重置|复位|还原|恢复默认|恢复|正常|调到?0)|^(正常语速|默认语速|恢复默认语速|语速正常|语速还原|语速复位)$/.test(t)) return { kind: 'rate_reset' };
  if (/(慢一点|慢点|慢些|读慢|念慢|放慢|说得慢|说慢点|读得慢|太快了|读太快|快过头|慢一些|慢一点读|读的慢一点)/.test(t)) return { kind: 'slower' };
  if (/(快一点|快点|快些|读快|念快|加快|读得快点|说得快|太慢了|太慢|快一些|语速快点|语速太慢)/.test(t)) return { kind: 'faster' };

  // 主题
  if (/(夜间模式|夜间|夜读|黑色背景|黑底|晚上模式|暗色|深色|黑暗模式|夜里模式)/.test(t)) return { kind: 'theme', name: 'night' };
  if (/(白天模式|护眼模式|护眼绿|绿色背景|日间模式|浅色|白底|默认主题|恢复默认主题)/.test(t)) return { kind: 'theme', name: 'green' };
  if (/(杏仁黄|黄色背景|米黄|暖黄|羊皮纸)/.test(t)) return { kind: 'theme', name: 'yellow' };
  if (/(青瓷)/.test(t)) return { kind: 'theme', name: 'celadon' };
  if (/(素白|白色背景|纯白)/.test(t)) return { kind: 'theme', name: 'white' };

  // 目录 / 笔记 / 书架（先于“搜索/查”，避免“查看目录”被当成搜索）
  if (/^(目录|打开目录|看目录|章节目录|目录页|打开章节目录|显示目录|查看目录|看章节目录|打开目录页)$/.test(t)) return { kind: 'toc' };
  if (/^(打开笔记|看笔记|我的笔记|笔记|查看笔记|打开我的笔记|看看笔记|笔记呢|打开我的笔记页)$/.test(t)) return { kind: 'notes_open' };
  if (/^(回书架|返回书架|回到书架|去书架|书架|返回|退出阅读|关闭书|退出|退回书架|回到书架页|回到书目|返回书目)$/.test(t)) return { kind: 'shelf' };

  // 显式问书（“打开问书 / 问书 / 我要问书 / 问书 妄念很多怎么办”）
  var mq = t.match(/^(?:打开|进入|去|到|开|看看|看一下|显示|调出|带我去|帮我打开)?(?:问书页面|问书页|问书界面|问书|问答页面|问答页|问答|提问|问个问题|问问题|问一下书|问问书|书里怎么说|师父怎么说|耕云导师怎么说|导师怎么说|请开示|查书|翻书|书上怎么说|书里怎么讲|经典里怎么说)(?:页面|页|界面)?(.*)$/);
  if (mq) return { kind: 'ask', q: mq[1] || '' };

  // 篇内小章节：读/打开“这一节”、第 N 节、或按小节标题（“打开安祥是什么这一节”“打开第三节”；听错字按读音猜）
  var secReadVerb = /^(读|念|朗读|听|播放)|读读|读一读|念一念|念一遍/.test(t);
  if (/^(读|念|朗读|听|播放|打开|看|翻到)(?:这?一?个?小?节|这一?节|这?一?个小?节|本节|当前小?节|当前这一?节)$/.test(t)) return { kind: 'goto_section', here: true, wantRead: /^(读|念|朗读|听|播放)/.test(t) };
  var msecOrd = t.match(/^(?:打开|翻开|翻到|跳到|跳转到|去|到|读读|读一读|读|念一念|念一遍|念|朗读|看|看看|听|听听|播放)?第?([0-9一二两三四五六七八九十百零〇]+)(?:个)?(?:小章节|小节|节)$/);
  if (msecOrd) { var msn0 = cnNum(msecOrd[1]); if (msn0 >= 1) return { kind: 'goto_section', n: msn0, wantRead: secReadVerb }; }
  var msecName = t.match(/^(打开|翻开|翻到|跳到|跳转到|去|到|读读|读一读|读|念一念|念一遍|念|朗读|看|看看|听|听听)?(.+?)(?:这一?个小?章节|这一?个小?节|这一?个小?节|这一?小节|这一?节|那个?小章节|那个?个小?节|那个?小节|那一?节|这节|那节|小章节|小节)$/);
  if (msecName && msecName[2]) {
    var snm = msecName[2].replace(/^(?:的|之|里|中|内)+/, '').replace(/[，,。.!！?？\s]+$/g, '').trim();
    if (snm.length >= 2) return { kind: 'goto_section', name: snm, wantRead: secReadVerb };
  }

  // 打开书 / 朗读某篇（先于搜索：“找冬令进补读给我听”是读那一篇，不是搜索）
  var mb = findBookByVoice(t);
  if (mb) return { kind: 'book', m: mb };

  // 篇名没对上、但当前这一篇的小节里有同名的 → 当作打开那一小节（如“打开安祥是什么”）
  if (/^(打开|翻开|翻到|跳到|读读|读一读|读|念一念|念|看看|看)/.test(t) && !/^(打开|翻开|翻到|跳到|读读|读一读|读|念一念|念|看看|看)(这一?章|这一?篇|这一?页)/.test(t)) {
    var nm0 = t.replace(/^(打开|翻开|翻到|跳到|读读|读一读|读|念一念|念|看看|看)(一下|一遍)?/, '').replace(/^(?:的|之)+/, '');
    if (nm0.length >= 2) {
      var fsec0 = findSectionForVoice(nm0, { onlyCurrent: true, minScore: 0.9 });
      if (fsec0 && fsec0.ok && fsec0.score >= 0.95) return { kind: 'goto_section', name: nm0, resolved: fsec0, wantRead: /^(读|念)/.test(t) || /读读|读一读|念一念/.test(t) };
    }
  }

  // 搜索
  var ms = t.match(/^(搜索|搜一下|搜一搜|搜搜|查一下|查一查|查查|查找|找一下|找一找|找找|搜|查|找)(.*)$/);
  if (ms) return { kind: 'search', q: ms[2] || '' };

  // 翻页 / 章节 / 页码
  if (/^(上一页|上页|前一页|往前翻|向前翻|往回翻|翻回去|回上一页|退一页|往前一页|向前一页|上一页吧|翻到上一页)$/.test(t)) return { kind: 'prev_page' };
  if (/^(下一页|下页|后一页|往后翻|向后翻|翻页|翻过去|翻到下一页|翻一页|继续翻|往后一页|向后一页|翻下一页|翻到下页|翻一翻|往后翻一页|向后翻一页|翻下去)$/.test(t)) return { kind: 'next_page' };
  if (/^(上一篇|上一章|前一章|上一品|前一篇|上一节)$/.test(t)) return { kind: 'prev_chap' };
  if (/^(下一篇|下一章|后一章|下一品|后一篇|下一节)$/.test(t)) return { kind: 'next_chap' };
  if (/^(最后一页|翻到最后一页|最后一章|最后一篇|最后页|到最后|翻到最后|翻到末尾|末尾|最后面)$/.test(t)) return { kind: 'last_page' };
  if (/^(回到开头|从头开始|回到第一页|第一页|回开头|回到首页|翻到第一页|回最前|翻回第一页|从头翻|回到最前面|回到开头页|翻到开头)$/.test(t)) return { kind: 'first_page' };
  var mp = t.match(/第?([0-9一二两三四五六七八九十百零〇]+)页/);
  if (mp && /(翻到|跳到|去|到|回|翻|跳)/.test(t) && !/上一页|下一页|最后一页|第一页|这一页|这页|此页|本页|那一页/.test(t)) return { kind: 'goto_page', n: cnNum(mp[1]) };
  var mc = t.match(/第?([0-9一二两三四五六七八九十百零〇]+)(章|篇|品)/);
  if (mc && (/(翻到|跳到|去|到|打开|读|看|回到|翻|跳)/.test(t) || /^第?[0-9一二两三四五六七八九十百零〇]+(章|篇|品)$/.test(t)) && !/(上一|下一|前一|后一|最后|第一)/.test(t) && !/(这|此|本|那)(一)?(章|篇|品)/.test(t)) return { kind: 'goto_chap', n: cnNum(mc[1]) };

  // 继续上次阅读
  if (/^(继续上次阅读|继续上次读|接着上次读|上次读到哪|上次读到哪里|接着读上次的|继续上次|上次读到哪了|上次读哪了)$/.test(t)) return { kind: 'continue_read' };

  // 朗读控制
  if (/^(暂停|暂停朗读|暂停播放|先暂停一下|暂停一下|暂停阅读|先暂停|暂停念|暂停一下朗读|先暂停朗读|停一下别读|先别读了|先停一下)$/.test(t)) return { kind: 'pause' };
  if (/^(停止|停下来|停止朗读|停止播放|别读了|不要读了|不读了|别念了|不要念了|停|停下|停一下|别放了|关闭声音|关掉声音|不要声音了|安静|安静点|别说了|不用读了|停止阅读|停读|别读|好了不读了|可以停了|停吧|停掉|停一停|别播了|不要播了|别念|不念了|结束朗读|退出朗读|关闭朗读|不要放了|别再读了|别念啦|不要念啦|停了吧)$/.test(t)) return { kind: 'stop' };
  if (/^(继续|继续读|接着读|继续朗读|继续播放|接着播放|恢复朗读|接着念|继续念|往下读|继续吧|继续播放朗读|接着来|继续下去|往下念|接着放|继续放|再接着读|从这儿继续读)$/.test(t)) return { kind: 'resume' };
  if (/^(上一句|前一句|上句|前一句呢|上一句吧|退回上一句|回上一句|再听一遍上一句)$/.test(t)) return { kind: 'prev_sent' };
  if (/^(下一句|后一句|下句|下一句吧|跳过这一句|换下一句|再读下一句)$/.test(t)) return { kind: 'next_sent' };
  if (/^(从头读|重新读|重新朗读|从头开始读|重新读这一篇|重新读这一章|重读这一章|重读|再读一遍|重新念|从头念|从头开始念|从新读|重读一遍|再念一遍|再来一遍|再读一次|再念一次|再读一下|重新读一遍|再读读|再读读这一章|再读读这一篇|再读读这一页)$/.test(t)) return { kind: 'read_restart' };
  if (/^(从这(里|儿|段|一段)?开始读|从这里读|从这一段读|从当前读|从选中的开始读|从选中处读|从这读|从这里开始念|从这开始读|从当前页开始读)$/.test(t)) return { kind: 'read_from_here' };
  if (/^(读这一章|读这一篇|读这一页|读一下|朗读|开始朗读|朗读这一章|朗读这一篇|读给我听|念一下|念这一章|念这一篇|读吧|读起来|给我读|读|念|念书|读书|开始读|念给我听|读来听|念来听|朗读一下|读一下这章|读这章|读这篇|念这章|朗读吧|开始念|开始读吧|念吧|读一遍|读一遍这一章|读一下这一页|念一下这一章|念一段)$/.test(t)) return { kind: 'read_chapter' };

  // 笔记 / 日签
  if (/^(写一条笔记|写笔记|写点笔记|写个笔记|记笔记|记一下|记下来|记下|记录下来|记录一下|记到笔记|记到笔记里|加入笔记|收藏这(段|段话|一句|一段|句话)|把?这(段|段话|一句|一段|句话)记|记住这(段|段话|一句)|写一条心得|口述心得|记一条|记个笔记|记这句|记这一段|帮我记|写下来|记一下这段|记一下这句|记下来这段|收藏这句话)/.test(t)) return { kind: 'note_add' };
  if (/^(做成日签|生成日签|做日签|做一张日签|制作日签|用这段做日签|把这段做成日签|日签|做个日签|做张日签|生成一张日签|把这段做日签|用这段生成日签|用这段话做日签|把这段话做成日签|做成一张日签|把这一句做成日签|生成一张日签|做一张|做成一张|生成日签图|做成日签图|把这句话做成日签|用这句话做成日签|把这一段做成日签)/.test(t)) return { kind: 'diary_make' };

  return null;
}

// ---------- 执行 ----------
function asstResumePausedTts(res) {
  if (!asst.pausedTts) return false;
  asst.pausedTts = false;
  var k = (res && res.kind) || '';
  var okKinds = { vol_up: 1, vol_down: 1, vol_set: 1, vol_max: 1, vol_mute: 1, vol_query: 1, slower: 1, faster: 1, rate_reset: 1, rate_query: 1, font_up: 1, font_down: 1, font_reset: 1, theme: 1, sleep: 1, sleep_cancel: 1, help: 1,
    next_page: 1, prev_page: 1, prev_chap: 1, next_chap: 1, goto_page: 1, goto_chap: 1, goto_section: 1, last_page: 1, first_page: 1,
    loop_on: 1, loop_off: 1, follow: 1, follow_off: 1, copy_chapter: 1, copy_named: 1, copy_section: 1, note_add: 1, diary_make: 1 };
  if (okKinds[k] && tts.active && tts.state === 'paused') { try { if (window.Android && Android.ttsResume) Android.ttsResume(); } catch (e) {} return true; }
  return false;
}
function asstResumeForTransport() {
  asst.pausedTts = false;
  if (tts.active && tts.state === 'paused') { try { if (window.Android && Android.ttsResume) Android.ttsResume(); } catch (e) {} }
}
function asstStayKind(k) {
  // 还需要用户接着回答（对/不/第几个）或没听懂要再说一遍的：面板不收、继续听
  return k === 'confirm' || k === 'pick' || k === 'unknown' || k === 'wake';
}
function assistantFeedback(raw, res, fromVoice) {
  if (!res) return;
  if (res.quiet) {
    if (res.kind === 'ignored') {
      if (fromVoice) { if (asst.open && !asst.stopByUser) asstScheduleRelisten(res.afterMs || 300); }
      else if (!res.keep) closeVoiceSel();
      return;
    }
    if (fromVoice) {
      // 静默指令（翻页/开书/复制…）若刚才喊如意时暂停了朗读：该继续读的恢复朗读
      asstResumePausedTts(res);
      // 语音指令执行完：自动收起面板，回到“喊如意再展开”；需要接着选/答的留在面板里继续听
      if (res.stay && asst.open) asstScheduleRelisten(res.afterMs || 200);
      else if (asst.open) closeVoiceSel();
      else { try { syncWake(); } catch (e) {} }
      return;
    }
    if (!res.keep) closeVoiceSel();
    return;
  }
  var reply = res.reply || '';
  if (reply) toast(reply, 2000);
  asstRenderLast(raw, reply, res);
  var resumed = asstResumePausedTts(res);
  if (!fromVoice) {
    if (!res.keep) closeVoiceSel();
    return;
  }
  asst.errCount = 0;
  var stay = asstStayKind(res.kind);
  var canSpeak = !!reply && !!window.Android && !!Android.speakPlain && !res.speakOff && res.speak !== false &&
    !(tts.active && res.kind !== 'pause' && res.kind !== 'stop') && !resumed;
  if (stay) {
    if (canSpeak) {
      asst.relistenAfterReply = true;
      try { ask.speaking = true; Android.speakPlain(reply, S.ttsRate); }
      catch (e) { asst.relistenAfterReply = false; ask.speaking = false; asstScheduleRelisten(350); }
    } else if (asstCanHearNow()) {
      asstScheduleRelisten(res.resumeMs || (resumed ? 600 : 350));
    }
    return;
  }
  // 一次性指令：执行完自动收起面板（正在用 App 时也一样），之后喊“如意”再展开
  var speaking = false;
  if (canSpeak) {
    try { ask.speaking = true; Android.speakPlain(reply, S.ttsRate); speaking = true; }
    catch (e) { ask.speaking = false; }
  }
  if (asst.open) closeVoiceSel();
  else if (!speaking) { try { syncWake(); } catch (e) {} }
}
function asstVolGet() {
  try {
    if (window.Android && Android.volumePercent) { var v = Android.volumePercent(); if (typeof v === 'number' && v >= 0) return v; }
  } catch (e) {}
  return -1;
}
function asstVolumeExec(m) {
  var k = m.kind, pct = -1, old = asstVolGet();
  if (!window.Android || !Android.adjustVolume) {
    return { kind: k, reply: '网页版请用手机侧边的音量键调节', keep: true, speak: false };
  }
  if (k === 'vol_query') {
    if (old < 0) return { kind: k, reply: '读不到当前音量', keep: true, speak: false };
    return { kind: k, reply: '现在音量是百分之 ' + old, keep: true, speak: true };
  }
  if (k === 'vol_up' || k === 'vol_down') {
    var dir = k === 'vol_up' ? 1 : -1;
    try { pct = Android.adjustVolume(dir); } catch (e) { pct = -1; }
    if (pct < 0) return { kind: k, reply: '调音量失败，可以用手机侧边的音量键', keep: true, speak: false };
    if (dir > 0 && old >= 0 && pct <= old) return { kind: k, reply: '已经是最大声了', keep: true, speak: true };
    if (dir < 0 && pct <= 0) return { kind: k, reply: '已经是最小（静音）了', keep: true, speak: true };
    return { kind: k, reply: (dir > 0 ? '已调大声，' : '已调小声，') + '音量百分之 ' + pct, keep: true, speak: true };
  }
  var target = k === 'vol_max' ? 100 : (k === 'vol_mute' ? 0 : clamp(Math.round(m.pct), 0, 100));
  try { pct = Android.setVolumePercent ? Android.setVolumePercent(target) : -1; } catch (e) { pct = -1; }
  if (pct < 0) return { kind: k, reply: '调音量失败，可以用手机侧边的音量键', keep: true, speak: false };
  if (k === 'vol_mute') return { kind: k, reply: '已静音', keep: true, speak: false };
  if (k === 'vol_max') return { kind: k, reply: '已调到最大声', keep: true, speak: true };
  return { kind: k, reply: '音量已调到百分之 ' + pct, keep: true, speak: true };
}
function asstRateExec(m) {
  var k = m.kind, cur = +S.ttsRate || 0;
  if (k === 'rate_query') return { kind: k, reply: '现在语速是 ' + fmtRate(S.ttsRate), keep: true, speak: true };
  if (k === 'rate_reset') { setDefaultRate(0); return { kind: k, reply: '语速已恢复正常', keep: true, speak: true }; }
  if (k === 'slower') {
    if (cur <= -60) return { kind: k, reply: '已经是最慢语速了', keep: true, speak: false };
    setDefaultRate(clamp(cur - 10, -60, 60));
    return { kind: k, reply: '语速已调慢：' + fmtRate(S.ttsRate), keep: true, speak: true };
  }
  if (cur >= 60) return { kind: k, reply: '已经是最快语速了', keep: true, speak: false };
  setDefaultRate(clamp(cur + 10, -60, 60));
  return { kind: k, reply: '语速已调快：' + fmtRate(S.ttsRate), keep: true, speak: true };
}
function asstOpenSection(e, wantRead) {
  // 打开篇内某一小节：跨书/跨篇自动切过去，定位到小节标题所在页并闪一下，想读就从这里开始朗读
  var off = secHeadingOffset(e.c, e.sec);
  var done = function () {
    if (!cur.book || cur.bookId !== e.bookId) return;
    var ch = clamp(e.ch, 0, cur.book.chapters.length - 1);
    if (cur.chapter !== ch || !cur.ready) loadChapter(ch, { offset: off });
    else { var pg = pageOfOffset(off); if (pg !== cur.page) setPage(pg, true, pg > cur.page ? 1 : -1); }
    var el = null, wantN = chTitleNorm(e.title);
    for (var q = 0; q < cur.blocks.length; q++) { var bl = cur.blocks[q]; if ((bl.t === 'h2' || bl.t === 'h3') && chTitleNorm(bl.x) === wantN) { el = contentEl(q); break; } }
    if (el) {
      el.classList.add('search-flash'); setTimeout(function () { el.classList.remove('search-flash'); }, 2600);
      if (S.turn === 'scroll' && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (x) {} }
    }
    if (wantRead) { asst.pausedTts = false; if (tts.active) stopTts(); startTTS(off); }
  };
  if (!cur.book || cur.bookId !== e.bookId || $('reader').classList.contains('hidden')) openBook(e.bookId, false, null, done);
  else done();
  return '《' + (e.c.title || '') + '》的「' + e.title + '」';
}
function asstFindSectionHere() {
  // 当前这一页（当前 anchor）所在的小节
  if (!cur.book || !cur.ready) return null;
  var c = cur.book.chapters[cur.chapter], list = secEntriesOfChapter(cur.bookId, cur.chapter, c);
  if (!list.length) return null;
  var bs = c._blocks || [], anchor = cur.anchor || 0, hit = null;
  for (var i = 0; i < list.length; i++) {
    var st = bs[list[i].sec.s] ? (bs[list[i].sec.s].s || 0) : 0;
    if (st <= anchor + 40) hit = list[i]; else break;
  }
  return hit || list[0];
}
function assistantExec(m, raw, fromVoice) {
  var k = m.kind, inReader = !!(cur.book && cur.ready && !$('reader').classList.contains('hidden'));
  switch (k) {
    case 'help':
      openVoiceSel();
      return { kind: k, reply: '我是如意。可以叫我“如意”再说指令：翻页、读这一章、停、大声一点、小声一点、快一点、慢一点、字大一点、打开某本书、打开问书、搜索、目录、复制全篇、复制某一篇、复制某一节、打开或复制篇内小节（说“打开第三节”“打开安祥是什么这一节”“复制安祥是什么这一节”）、记笔记、做日签、定时关闭、跟读、经典摘录，也能回答书里的问题。', keep: true, speak: true };
    case 'daily_open': openDaily(); return { kind: k, quiet: true };
    case 'daily_read': openDaily(); setTimeout(function () { if (!ask.speaking) dailySpeak(); }, 350); return { kind: k, quiet: true };
    case 'daily_next': if (!daily.open) openDaily(); dailyNext(); return { kind: k, quiet: true };
    case 'daily_prev': if (!daily.open) openDaily(); dailyPrev(); return { kind: k, quiet: true };
    case 'daily_diary': dailyDiary(); return { kind: k, quiet: true };
    case 'sleep_cancel':
      if (tts.sleepAt || tts.sleepTimer) { clearSleepTimer(true); return { kind: k, reply: '已取消定时关闭', keep: true, speak: true }; }
      return { kind: k, reply: '现在没有定时', keep: true, speak: true };
    case 'sleep':
      if (!m.min) {
        openSleepSheet();
        return { kind: k, reply: '请选择多久后暂停朗读', keep: false, speak: true };
      }
      setSleepTimer(m.min, true);
      return { kind: k, reply: '已定时：' + fmtSleep(m.min * 60000) + '后暂停朗读', keep: true, speak: true };
    case 'select_pageend':
      if (!voiceSel.armed) return { kind: k, reply: '还没有记住起点，请先说「从……开始」', keep: true, speak: true };
      voiceSelectPageEnd(m.which);
      return { kind: k, quiet: true };
    case 'follow_off': setFollowSec(0, true); return { kind: k, reply: '已关闭跟读模式', keep: false, speak: true };
    case 'follow':
      if (!tts.active && !inReader) return { kind: k, reply: '请先打开一本书再开始跟读', keep: true, speak: true };
      setFollowSec(m.sec || 4, true);
      return { kind: k, reply: '跟读模式：读一句停 ' + (m.sec || 4) + ' 秒', keep: false, speak: true };
    case 'loop_on':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      if (!S.repeatOne) toggleRepeat();
      return { kind: k, reply: '已开启单篇循环', keep: false, speak: true };
    case 'loop_off':
      if (S.repeatOne) toggleRepeat();
      return { kind: k, reply: '已关闭单篇循环', keep: true, speak: true };
    case 'select_mode':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      openVoiceSel(); toggleVselMore(true);
      return { kind: k, reply: '说：从……开始，到……结束', keep: true, speak: true };
    case 'select_fromto':
      if ($('vselFrom')) $('vselFrom').value = m.from;
      if ($('vselTo')) $('vselTo').value = m.to;
      voiceSel.from = m.from; voiceSel.to = m.to; voiceSelectGo();
      return { kind: k, quiet: true };
    case 'font_reset': setFontSize(DEFAULT_SETTINGS.fontSize || 20); return { kind: k, reply: '字号已恢复默认：' + S.fontSize, keep: true, speak: true };
    case 'font_up':
      if (S.fontSize >= 34) return { kind: k, reply: '已经是最大字号了', keep: true, speak: true };
      setFontSize(clamp(S.fontSize + 2, 14, 34));
      return { kind: k, reply: '字大了一点：' + S.fontSize, keep: true, speak: true };
    case 'font_down':
      if (S.fontSize <= 14) return { kind: k, reply: '已经是最小字号了', keep: true, speak: true };
      setFontSize(clamp(S.fontSize - 2, 14, 34));
      return { kind: k, reply: '字小了一点：' + S.fontSize, keep: true, speak: true };
    case 'vol_up': case 'vol_down': case 'vol_set': case 'vol_max': case 'vol_mute': case 'vol_query':
      return asstVolumeExec(m);
    case 'slower': case 'faster': case 'rate_reset': case 'rate_query':
      return asstRateExec(m);
    case 'theme': {
      var tn = { night: '夜间模式', green: '护眼绿', yellow: '杏仁黄', celadon: '青瓷', white: '素白' }[m.name] || '主题';
      setTheme(m.name);
      return { kind: k, reply: '已切换' + tn, keep: true, speak: true };
    }
    case 'book':
      if (m.m && m.m.askWhich) {
        agent.pending = { type: 'open_chapter', wantRead: !!m.m.wantRead, act: m.m.act || '打开', raw: raw };
        return { kind: 'confirm', reply: '要' + (m.m.wantRead ? '读' : '打开') + '哪一篇？直接说篇名（比如“义犬”），或说“第几篇”', keep: true, speak: true };
      }
      if (m.m && m.m.pick) {
        var aopts = m.m.options || [];
        agent.pending = { type: 'pick', options: aopts, act: m.m.act, wantRead: m.m.wantRead !== false, raw: raw };
        var onames = aopts.map(function (o, oi) { return (oi + 1) + '.《' + o.title + '》（' + (o.book || '') + '）'; }).join('  ');
        return { kind: 'pick', reply: '找到好几篇：' + onames + '。要哪一篇？说“第 1 个”或者说篇名', keep: true, speak: true };
      }
      assistantOpenBook(m.m); return { kind: k, quiet: true };
    case 'confirm': return { kind: k, reply: m.reply || '', keep: true, speak: true };
    case 'shelf':
      if (inReader) backToShelf(); else toast('已经在书架了', 1200);
      return { kind: k, quiet: true };
    case 'toc':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      openToc(); return { kind: k, quiet: true };
    case 'notes_open':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      openNotes(); return { kind: k, quiet: true };
    case 'search': {
      var qs = m.q || '';
      openSearch();
      if (!qs) return { kind: k, quiet: true };
      srch.scope = 'all'; syncSearchScope();
      var si = $('searchInput'); if (si) si.value = qs;
      var sc = $('searchClear'); if (sc) sc.classList.remove('hidden');
      runSearch(qs); toast('搜索：' + qs, 1400);
      return { kind: k, quiet: true };
    }
    case 'ask': asst.pausedTts = false; askStart(m.q || '', fromVoice); return { kind: k, quiet: true };
    case 'prev_page':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      prevPage(); toast('上一页', 900); return { kind: k, quiet: true };
    case 'next_page':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      nextPage(); toast('下一页', 900); return { kind: k, quiet: true };
    case 'prev_chap':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      if (cur.chapter > 0) { var wp1 = tts.active; jumpChapter(cur.chapter - 1); if (wp1) { asst.pausedTts = false; startTTS(0); } toast('上一篇', 1000); return { kind: k, quiet: true }; }
      return { kind: k, reply: '已是第一篇', keep: true, speak: true };
    case 'next_chap':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      if (cur.chapter + 1 < cur.book.chapters.length) { var wn1 = tts.active; jumpChapter(cur.chapter + 1); if (wn1) { asst.pausedTts = false; startTTS(0); } toast('下一篇', 1000); return { kind: k, quiet: true }; }
      return { kind: k, reply: '已是最后一篇', keep: true, speak: true };
    case 'last_page':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      loadChapter(cur.book.chapters.length - 1, { page: 0 }); setPage(cur.pages - 1, false, 0); toast('已到最后一页', 1200);
      return { kind: k, quiet: true };
    case 'first_page':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      setPage(0, true, -1); toast('已回到开头', 1200); return { kind: k, quiet: true };
    case 'goto_page': {
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      var pn = m.n;
      if (!(pn >= 1)) return { kind: k, reply: '没听清页码', keep: true, speak: true };
      if (pn > cur.pages) return { kind: k, reply: '这一篇一共 ' + cur.pages + ' 页', keep: true, speak: true };
      setPage(pn - 1, true, (pn - 1) >= cur.page ? 1 : -1); toast('第 ' + pn + ' 页', 1000);
      return { kind: k, quiet: true };
    }
    case 'goto_section': {
      // 书架（没开书）时也可以按小节名跨书打开（如“打开观潮随笔里的云阁观潮这一节”）；按编号找当前篇小节须先开书
      if (!inReader && (!m.name || m.here || typeof m.n === 'number')) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      var secHit = null, secBad = '';
      if (m.resolved && m.resolved.ok) secHit = m.resolved.e;
      else if (m.here) secHit = asstFindSectionHere();
      else if (typeof m.n === 'number' && !isNaN(m.n)) {
        var gc = cur.book.chapters[cur.chapter], ginfo = chapterSectionsOf(gc);
        if (!ginfo.secs.length) return { kind: k, reply: '这一篇没有分小节', keep: true, speak: true };
        var gtops = secEntriesOfChapter(cur.bookId, cur.chapter, gc).filter(function (x) { return x.top; });
        if (!gtops.length) gtops = secEntriesOfChapter(cur.bookId, cur.chapter, gc);
        if (!(m.n >= 1 && m.n <= gtops.length)) return { kind: k, reply: '这一篇的' + (ginfo.top === 'h2' ? '大节' : '小节') + '一共 ' + gtops.length + ' 节', keep: true, speak: true };
        secHit = gtops[m.n - 1];
      } else if (m.name) {
        var fsx = findSectionForVoice(m.name, {});
        if (fsx && fsx.ok) secHit = fsx.e; else secBad = (fsx && fsx.reply) || ('没找到「' + m.name + '」这一节');
      }
      if (!secHit) return { kind: k, reply: secBad || '这一篇没有分小节', keep: true, speak: true };
      var slab = asstOpenSection(secHit, !!m.wantRead);
      if (m.wantRead) return { kind: k, reply: '开始朗读：' + slab, keep: false, speak: false };
      return { kind: k, reply: '已打开：' + slab, keep: false, speak: false };
    }
    case 'goto_chap': {
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      var cn = m.n, total = cur.book.chapters.length;
      if (!(cn >= 1)) return { kind: k, reply: '没听清第几篇', keep: true, speak: true };
      if (cn > total) return { kind: k, reply: '这本书一共 ' + total + ' 篇（章）', keep: true, speak: true };
      var wg1 = tts.active; jumpChapter(cn - 1); if (wg1) { asst.pausedTts = false; startTTS(0); } toast('第 ' + cn + ' 篇', 1000);
      return { kind: k, quiet: true };
    }
    case 'continue_read': {
      var last = loadJSON('ax_last', null);
      if (!last || !last.bookId) return { kind: k, reply: '还没有阅读记录', keep: true, speak: true };
      continueReading();
      return { kind: k, reply: '已回到上次读到的位置', keep: false, speak: true };
    }
    case 'pause':
      if (tts.active) { asst.pausedTts = false; try { Android.ttsPause(); } catch (e) {} return { kind: k, reply: '已暂停朗读', keep: true, speak: true }; }
      if (audio.state === 'playing') { try { Android.audioPause(); } catch (e) {} return { kind: k, reply: '已暂停播放', keep: true, speak: true }; }
      return { kind: k, reply: '现在没有在朗读', keep: true, speak: true };
    case 'stop': {
      var did = false;
      if (tts.active) { stopTts(); did = true; }
      if (ask.speaking) { stopPlainSpeech(); did = true; }
      if (audio.state === 'playing' || audio.state === 'paused' || audio.state === 'loading') { audioStop(); did = true; }
      asst.pausedTts = false;
      return { kind: k, reply: did ? '已停止' : '现在没有在播放', keep: true, speak: true };
    }
    case 'resume':
      asst.pausedTts = false;
      if (tts.active && tts.state === 'paused') { try { Android.ttsResume(); } catch (e) {} return { kind: k, quiet: true }; }
      if (audio.state === 'paused') { try { Android.audioResume(); } catch (e) {} return { kind: k, quiet: true }; }
      if (!tts.active && inReader) { startTTS(cur.anchor); return { kind: k, quiet: true }; }
      return { kind: k, reply: '现在没有可以继续的内容', keep: true, speak: true };
    case 'prev_sent':
      if (tts.active) { asstResumeForTransport(); ttsPrev(); return { kind: k, quiet: true }; }
      return { kind: k, reply: '现在没有在朗读', keep: true, speak: true };
    case 'next_sent':
      if (tts.active) { asstResumeForTransport(); ttsNext(); return { kind: k, quiet: true }; }
      return { kind: k, reply: '现在没有在朗读', keep: true, speak: true };
    case 'read_chapter':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      asst.pausedTts = false;
      startTTS();
      return { kind: k, quiet: true };
    case 'read_restart':
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      asst.pausedTts = false;
      if (tts.active) stopTts();
      loadChapter(cur.chapter, { page: 0 });
      startTTS(0); toast('从头开始朗读', 1500);
      return { kind: k, quiet: true };
    case 'read_from_here': {
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      var fromOff = (sel && sel.custom) ? sel.start : cur.anchor;
      asst.pausedTts = false;
      clearSelectionOnly(); startTTS(fromOff);
      return { kind: k, quiet: true };
    }
    case 'copy_chapter': {
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      var cc0 = cur.book.chapters[cur.chapter];
      var ct0 = copyChapterBody(cc0, true);
      copyOut((ct0.title ? ct0.title + '\n\n' : '') + ct0.body);
      return { kind: k, reply: '已复制《' + cc0.title + '》全文（' + ct0.body.length + ' 字）', keep: true, speak: true };
    }
    case 'copy_named': {
      var fcn = null;
      if (typeof m.n === 'number' && !isNaN(m.n)) {
        if (!inReader) return { kind: k, reply: '请先打开一本书，再说第几篇', keep: true, speak: true };
        var totalC = cur.book.chapters.length;
        if (!(m.n >= 1 && m.n <= totalC)) return { kind: k, reply: '这本书一共 ' + totalC + ' 篇（章）', keep: true, speak: true };
        fcn = { ok: true, bookId: cur.bookId, ch: m.n - 1, c: cur.book.chapters[m.n - 1] };
      } else fcn = findChapterForCopy(m.name || '');
      if (!fcn.ok) return { kind: k, reply: fcn.reply, keep: true, speak: true };
      var ct1 = copyChapterBody(fcn.c, fcn.bookId === cur.bookId && inReader);
      copyOut((ct1.title ? ct1.title + '\n\n' : '') + ct1.body);
      return { kind: k, reply: '已复制《' + fcn.c.title + '》全文（' + ct1.body.length + ' 字）', keep: true, speak: true };
    }
    case 'copy_section': {
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      var cc2 = cur.book.chapters[cur.chapter];
      var secInfo = chapterSectionsOf(cc2), pickEntry = null;
      if (m.here) pickEntry = asstFindSectionHere();
      else if (typeof m.n === 'number' && !isNaN(m.n)) {
        var ctops = secEntriesOfChapter(cur.bookId, cur.chapter, cc2).filter(function (x) { return x.top; });
        if (ctops.length && m.n <= ctops.length) pickEntry = ctops[m.n - 1];
        else if (ctops.length) return { kind: k, reply: '这一篇一共 ' + ctops.length + ' 节', keep: true, speak: true };
      } else if (m.name) {
        var fs2 = findSectionForVoice(m.name, {});
        if (fs2 && fs2.ok) pickEntry = fs2.e;
        else if (fs2 && fs2.ambiguous) return { kind: k, reply: fs2.reply, keep: true, speak: true };
      }
      if (!pickEntry) {
        if (!secInfo.secs.length) {
          var ct3 = copyChapterBody(cc2, true);
          copyOut((ct3.title ? ct3.title + '\n\n' : '') + ct3.body);
          return { kind: k, reply: '这一篇没有分小节，已复制全篇（' + ct3.body.length + ' 字）', keep: true, speak: true };
        }
        return { kind: k, reply: '这一篇里没找到「' + (m.name || ('第 ' + m.n + ' 节')) + '」这一节；可以说“复制第 1 节、第 2 节…”或小节标题', keep: true, speak: true };
      }
      var pickSec = pickEntry.sec, pickC = pickEntry.c || cc2;
      var stxt = chapterRangeText(pickC, pickSec.s, pickSec.e);
      copyOut(stxt);   // stxt 已含小节标题
      var loc2 = (pickEntry.bookId && pickEntry.bookId !== cur.bookId) ? ('《' + bookTitle(pickEntry.bookId) + '》·《' + pickC.title + '》') : ('《' + pickC.title + '》');
      return { kind: k, reply: '已复制' + loc2 + '的「' + pickSec.title + '」这一节（' + stxt.length + ' 字）', keep: true, speak: true };
    }
    case 'where': {
      if (!inReader) return { kind: k, reply: '现在在书架，还没打开书。说“打开心经”或“读读证道歌”就可以开始。', keep: true, speak: true };
      var wcc = cur.book.chapters[cur.chapter];
      var wrep = '现在读《' + cur.book.title + '》的《' + wcc.title + '》，第 ' + (cur.page + 1) + ' 页，共 ' + cur.pages + ' 页';
      if (tts.active && tts.state === 'playing') wrep += '，正在朗读';
      if (tts.sleepAt && tts.sleepAt > Date.now()) wrep += '，定时 ' + fmtSleep(tts.sleepAt - Date.now()) + '后停';
      return { kind: k, reply: wrep, keep: true, speak: true };
    }
    case 'howmany': {
      if (!inReader) return { kind: k, reply: '请先打开一本书', keep: true, speak: true };
      var hcc = cur.book.chapters[cur.chapter];
      var hrep;
      if (/多少?页|几页|多少字|多少句话|多长/.test(raw)) hrep = '《' + hcc.title + '》这一篇一共 ' + cur.pages + ' 页，约 ' + (hcc._len || 0) + ' 字';
      else hrep = '《' + cur.book.title + '》一共 ' + cur.book.chapters.length + ' 篇';
      return { kind: k, reply: hrep, keep: true, speak: true };
    }
    case 'repeat_reply':
      return { kind: k, reply: '我刚才说的是：' + (asst.lastReply || '还没说什么'), keep: true, speak: true };
    case 'cancel_pending':
      return { kind: k, reply: m.reply || '好，算了。', keep: true, speak: true };
    case 'pick':
      return { kind: k, reply: m.reply || '', keep: true, speak: true };
    case 'note_add': assistantNote(raw); return { kind: k, quiet: true };
    case 'diary_make': assistantDiary(raw); return { kind: k, quiet: true };
  }
  return { kind: 'unknown', unknown: true, reply: '没听懂「' + raw + '」。可以这样说：如意，下一页；如意，读这一章；如意，复制全篇；大声一点；打开心经；回书架；复制义犬全文；打开某一篇文章。', keep: true, speak: true };
}
function assistantRun(raw, fromVoice, altResults) {
  var list = [];
  function push(x) { x = stripWakeWord(String(x == null ? '' : x)).trim(); if (x && list.indexOf(x) < 0) list.push(x); }
  push(raw);
  if (altResults && altResults.length) for (var i = 0; i < altResults.length; i++) push(altResults[i]);
  if (!list.length) {
    // 只喊了“如意”（没带指令）：应一声“如意在，请说”，接着听下一条
    if (wakeOnly(raw)) {
      var rw = { kind: 'wake', reply: '如意在，请说', keep: true, speak: true };
      assistantFeedback(String(raw == null ? '' : raw), rw, fromVoice);
      return rw;
    }
    return null;
  }
  var top0 = list[0];

  // ① 上一句助手在等回答（“对/不/第一个/篇名”）：先处理
  if (agent.pending) {
    var pres = null;
    try { pres = agentResolvePending(top0, fromVoice); } catch (e) { pres = null; }
    if (pres) { assistantFeedback(top0, pres, fromVoice); return pres; }
  }

  // ② 复合指令（“读读心经，然后慢一点，三十分钟后停”）：拆成多步依次执行
  var steps = [];
  try { steps = agentSplit(top0); } catch (e) { steps = [top0]; }
  if (steps.length > 1) {
    var mres = null;
    try { mres = agentRunSteps(steps, fromVoice, top0); } catch (e) { mres = null; }
    if (mres) { assistantFeedback(top0, mres, fromVoice); return mres; }
  }

  // ③ 单步：识别引擎会给几个候选，逐个试，取第一个能听懂的
  var chosen = null, m = null;
  for (var j = 0; j < list.length; j++) {
    var c = list[j], t = asstClean(c);
    if (!t) continue;
    var mm = assistantMatch(t, c);
    if (mm) { chosen = c; m = mm; break; }
  }
  if (!m) {
    // 朗读中“边读边听”（持续聆听）：听到的多半是朗读声/杂音——不是指令就安静忽略，不打断、不回“没听懂”
    if (asstTtsBarge()) {
      var rr = { kind: 'ignored', quiet: true, afterMs: 300 };
      assistantFeedback(top0, rr, fromVoice);
      return rr;
    }
    // 没对上任何指令：按读音猜篇名，问一句“你是想读《X》吗？说对就开始”
    var sug = null;
    try { sug = agentSuggestAct(asstClean(top0), top0); } catch (e) { sug = null; }
    if (sug) { assistantFeedback(top0, sug, fromVoice); return sug; }
    if (asstLooksLikeQuestion(top0)) {
      asst.pausedTts = false;
      closeVoiceSel();
      askStart(top0, fromVoice);
      return { kind: 'ask', quiet: true };
    }
    agent.pending = null;
    var r = { kind: 'unknown', unknown: true, reply: '没听懂「' + top0 + '」。可以这样说：如意，读读证道歌；慢一点；下一页；复制全篇；我刚才说到哪了。', keep: true, speak: true };
    assistantFeedback(top0, r, fromVoice);
    return r;
  }
  agent.lastKind = m.kind; agent.lastRaw = chosen || top0;
  var res;
  res = assistantExec(m, chosen, fromVoice);
  if (res && res.reply) agent.lastReply = res.reply;
  assistantFeedback(chosen, res, fromVoice);
  return res;
}

// ====================== 听经助手：定时关闭 + 跟读模式 ======================
var sleepCycle = 0;
function fmtSleep(ms) {
  var m = Math.max(1, Math.round(ms / 60000));
  if (m >= 60) { var h = Math.floor(m / 60), r = m % 60; return h + '小时' + (r ? r + '分' : ''); }
  return m + '分钟';
}
function syncTtsExtras() {
  var sc = $('ttsSleepChip');
  if (sc) {
    var on = tts.sleepAt && tts.sleepAt > Date.now();
    sc.classList.toggle('on', !!on);
    sc.textContent = on ? ('定时 ' + fmtSleep(tts.sleepAt - Date.now()) + '后停') : '定时关闭';
  }
  var fc = $('ttsFollowChip');
  if (fc) {
    var fs = +S.followSec || 0;
    fc.classList.toggle('on', fs > 0);
    fc.textContent = fs > 0 ? ('跟读：停 ' + fs + ' 秒') : '跟读模式';
  }
}
function setSleepTimer(min, quiet) {
  clearSleepTimer(true);
  min = Math.round(+min || 0);
  if (min <= 0) { if (!quiet) toast('已取消定时关闭', 1600); return; }
  if (min > 600) min = 600;
  var ms = min * 60000;
  tts.sleepAt = Date.now() + ms;
  tts.sleepTimer = setTimeout(function () {
    // 网页版 / 无原生定时器时兜底
    if (!window.Android || !Android.ttsSetSleepTimer) onSleepFired();
  }, ms + 80);
  if (window.Android && Android.ttsSetSleepTimer && tts.active) { try { Android.ttsSetSleepTimer(ms); } catch (e) {} }
  syncTtsExtras();
  if (!quiet) toast('已定时：' + fmtSleep(ms) + '后自动暂停朗读', 2400);
}
function clearSleepTimer(quiet) {
  var had = !!(tts.sleepTimer || tts.sleepAt);
  if (tts.sleepTimer) { clearTimeout(tts.sleepTimer); tts.sleepTimer = 0; }
  tts.sleepAt = 0;
  if (had && window.Android && Android.ttsSetSleepTimer) { try { Android.ttsSetSleepTimer(0); } catch (e) {} }
  syncTtsExtras();
  if (!quiet) toast('已取消定时关闭', 1500);
}
function onSleepFired() {
  if (tts.sleepTimer) { clearTimeout(tts.sleepTimer); tts.sleepTimer = 0; }
  tts.sleepAt = 0;
  if (tts.active && (tts.state === 'playing' || tts.state === 'loading')) { try { if (window.Android && Android.ttsPause) Android.ttsPause(); } catch (e) {} }
  syncTtsExtras();
  toast('定时已到，已暂停朗读', 2400);
}
function cycleSleepChip() {
  if (tts.sleepAt) { clearSleepTimer(); sleepCycle = 0; return; }
  var opts = [15, 30, 60];
  var m = opts[sleepCycle % opts.length]; sleepCycle++;
  setSleepTimer(m);
}
// 定时关闭：点朗读条「定时关闭」弹出可选面板（10–180 分钟任选 + 取消定时），不再只能 15/30/60 轮换
function openSleepSheet() {
  var sheet = $('sleepSheet'); if (!sheet) { cycleSleepChip(); return; }
  var tip = $('sleepSheetTip'), cb = $('sleepCancelBtn');
  var cur = tts.sleepAt && tts.sleepAt > Date.now();
  if (tip) tip.textContent = cur ? ('正在定时：还剩 ' + fmtSleep(tts.sleepAt - Date.now()) + '，到点自动暂停朗读') : '选多久后自动暂停朗读？';
  if (cb) cb.classList.toggle('hidden', !cur);
  syncTtsExtras();
  sheet.classList.remove('hidden');
}
function closeSleepSheet() { var s2 = $('sleepSheet'); if (s2) s2.classList.add('hidden'); }
function sleepPick(min) {
  closeSleepSheet();
  min = Math.round(+min || 0);
  if (!min) { if (tts.sleepAt || tts.sleepTimer) clearSleepTimer(); else toast('当前没有定时', 1400); return; }
  setSleepTimer(min);
}
function setFollowSec(sec, quiet) {
  sec = Math.max(0, Math.min(15, Math.round(+sec || 0)));
  S.followSec = sec; persist();
  syncTtsExtras();
  if (tts.active) restartTtsKeepPlace();
  if (!quiet) toast(sec > 0 ? ('跟读模式：读一句停 ' + sec + ' 秒，等你跟读完再读下一句') : '已关闭跟读模式', 2400);
}
function toggleFollowChip() { setFollowSec((+S.followSec || 0) > 0 ? 0 : 4); }
function restartTtsKeepPlace() {
  if (!cur.ready) return;
  var off = (tts.curRange && typeof tts.curRange.start === 'number') ? tts.curRange.start : cur.anchor;
  try { Android.ttsStop(); } catch (e) {}
  resetTtsUI();
  startTTS(off);   // 直接重读当前位置（不靠 setTimeout：息屏朗读时定时器会被节流）
}

// ====================== 经典摘录（原名“今日法语”：每天早/午/晚三条 + 本地定时推送） ======================
var DAILY_DEF = { enabled: true, times: [420, 720, 1140] };   // 07:00 / 12:00 / 19:00
var DAILY_LABELS = ['早', '午', '晚'];
var daily = { items: null, open: false, slot: 0, idx: 0, custom: false, setOpen: false, speaking: false };

function dailyCfg() {
  var c = loadJSON('ax_daily', null) || {};
  var t = (c.times && c.times.length === 3) ? c.times.map(function (v) { return clamp(Math.round(+v || 0), 0, 1439); }) : DAILY_DEF.times.slice();
  return { enabled: c.enabled !== false, times: t };
}
function dailySaveCfg(c) { saveJSON('ax_daily', { enabled: !!c.enabled, times: c.times }); }
function dailyFmt(min) { min = ((Math.round(+min || 0) % 1440) + 1440) % 1440; return ('0' + Math.floor(min / 60)).slice(-2) + ':' + ('0' + (min % 60)).slice(-2); }
function dailyEnsure() {
  if (daily.items && daily.items.length) return daily.items;
  if (assetAsyncOk() && !(Android.hasAsset && Android.hasAsset('daily.json'))) {
    if (!daily._loading) {
      daily._loading = true;
      preloadAssets(['daily.json'], function () {
        daily._loading = false; daily.items = null;
        try { dailyEnsure(); renderDailyCard(); dailySyncSetUI(); } catch (e) {}
        try { if (daily.open) openDaily(daily.slot, daily.custom ? daily.idx : undefined); } catch (e) {}
      });
    }
    return daily.items || [];
  }
  try { var j = JSON.parse(Android.readAsset('daily.json')); daily.items = (j && j.items) || []; } catch (e) { daily.items = []; }
  return daily.items;
}
function dailyCount() { return dailyEnsure().length; }
// 与安卓 DailyPush.indexFor 相同的轮换公式：idx = (epochDay * 3 + slot) % count
function dailyDayNum(dt) { dt = dt || new Date(); return Math.floor(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()) / 86400000); }
function dailyIdxFor(slot, dt) {
  var n = dailyCount(); if (!n) return 0;
  var v = (dailyDayNum(dt) * 3 + (+slot || 0)) % n;
  return v < 0 ? v + n : v;
}
function dailyCurSlot(dt) { dt = dt || new Date(); var m = dt.getHours() * 60 + dt.getMinutes(); return m < 720 ? 0 : (m < 1140 ? 1 : 2); }
function dailyItem() { var a = dailyEnsure(); if (!a.length) return null; return a[((daily.idx % a.length) + a.length) % a.length]; }
function dailySyncNative() {
  var c = dailyCfg();
  if (window.Android && Android.setDailyPush) { try { Android.setDailyPush(!!c.enabled, c.times.join(',')); } catch (e) {} }
}
function dailyNativeState() {
  try { if (window.Android && Android.getDailyPush) return JSON.parse(Android.getDailyPush() || '{}') || {}; } catch (e) {}
  return {};
}
function dailyInit() {
  dailyEnsure();
  dailySyncNative();   // 每次启动同步一次：升级后首次启动就自动排好三个每日闹钟
  renderDailyCard();
  dailySyncSetUI();
  var launch = '';
  try { if (window.Android && Android.getDailyLaunch) launch = Android.getDailyLaunch() || ''; } catch (e) {}
  if (launch) { try { var p = JSON.parse(launch); openDaily(p.slot, typeof p.idx === 'number' ? p.idx : undefined); } catch (e) {} }
}
function dailySlotOfNow() { return dailyCurSlot(); }
function renderDailyCard() {
  var card = $('dailyCard'); if (!card) return;
  var a = dailyEnsure(); if (!a.length) { card.classList.add('hidden'); return; }
  var c = dailyCfg(), slot = dailySlotOfNow(), it = a[dailyIdxFor(slot)];
  card.classList.remove('hidden');
  $('dcSlot').textContent = DAILY_LABELS[slot] + ' · ' + dailyFmt(c.times[slot]);
  $('dcText').textContent = it.t;
  $('dcSrc').textContent = '—— ' + it.s;
}
function openDaily(slot, idxOverride) {
  var a = dailyEnsure(); if (!a.length) { toast('经典摘录数据未找到', 1800); return; }
  var c = dailyCfg();
  if (slot === undefined || slot === null || slot === '' || isNaN(+slot)) slot = dailyCurSlot();
  slot = clamp(+slot, 0, 2);
  var idx = (typeof idxOverride === 'number' && idxOverride >= 0 && idxOverride < a.length) ? idxOverride : dailyIdxFor(slot);
  daily.slot = slot; daily.idx = idx; daily.custom = (idx !== dailyIdxFor(slot));
  daily.open = true;
  $('dailyModal').classList.remove('hidden');
  dailyRender();
  dailySyncSetUI();
}
function closeDaily() {
  if (ask.speaking) stopPlainSpeech();
  daily.open = false;
  $('dailyModal').classList.add('hidden');
  renderDailyCard();
}
function dailyRender() {
  var a = dailyEnsure(); if (!a.length) return;
  var it = a[((daily.idx % a.length) + a.length) % a.length];
  var c = dailyCfg(), dl = diaryDateLines();
  $('dailyDate').textContent = dl.d1 + (dl.d2 ? ' · ' + dl.d2 : '');
  var tabs = $('dailyTabs').querySelectorAll('.dtab');
  [].forEach.call(tabs, function (b) {
    var s = +b.getAttribute('data-slot');
    b.classList.toggle('active', s === daily.slot);
    b.textContent = DAILY_LABELS[s] + ' · ' + dailyFmt(c.times[s]);
  });
  $('dailyTheme').textContent = it.th || '摘录';
  $('dailyText').textContent = it.t;
  $('dailySrc').textContent = '—— ' + it.s;
  $('dailyCount').textContent = daily.custom ? ('正在看第 ' + (daily.idx + 1) + ' / ' + a.length + ' 条（' + (it.th || '') + '）· 点上面标签回到今天') : ('今日经典摘录（' + DAILY_LABELS[daily.slot] + '）· 第 ' + (daily.idx + 1) + ' / ' + a.length + ' 条');
  dailySyncSpeakBtn();
}
function dailySyncSpeakBtn() {
  var b = $('dailySpeakBtn'); if (!b) return;
  var on = !!ask.speaking;
  b.textContent = on ? '⏸ 停' : '🔊 听';
  b.classList.toggle('on', on);
}
function dailyTab(slot) {
  var a = dailyEnsure(); if (!a.length) return;
  if (ask.speaking) stopPlainSpeech();
  slot = clamp(+slot || 0, 0, 2);
  daily.slot = slot; daily.idx = dailyIdxFor(slot); daily.custom = false;
  dailyRender();
}
function dailyStep(d) {
  var a = dailyEnsure(); if (!a.length) return;
  if (ask.speaking) stopPlainSpeech();
  daily.idx = ((daily.idx + d) % a.length + a.length) % a.length; daily.custom = true;
  dailyRender();
}
function dailyNext() { dailyStep(1); }
function dailyPrev() { dailyStep(-1); }
function dailyRandom() {
  var a = dailyEnsure(); if (!a.length) return;
  if (ask.speaking) stopPlainSpeech();
  var n = a.length, j = daily.idx;
  for (var k = 0; k < 8 && j === daily.idx; k++) j = Math.floor(Math.random() * n);
  if (j === daily.idx) j = (daily.idx + 1 + Math.floor(Math.random() * Math.max(1, n - 1))) % n;
  daily.idx = j; daily.custom = true; dailyRender();
}
function dailyReadText(it) { return it.t + '　' + String(it.s || '').replace(/[《》]/g, '').replace(/·/g, '，'); }
function dailySpeak() {
  var it = dailyItem(); if (!it) return;
  if (ask.speaking) { stopPlainSpeech(); return; }
  if (window.Android && Android.speakPlain) { try { Android.speakPlain(dailyReadText(it), S.ttsRate); } catch (e) {} }
  else toast('当前环境不支持语音朗读', 1600);
  setTimeout(dailySyncSpeakBtn, 60);
}
function dailyCopy() {
  var it = dailyItem(); if (!it) return;
  var txt = it.t + '\n—— ' + it.s;
  if (window.Android && Android.copyText) { copyOut(txt); toast('已复制', 1200); }
  else toast('已复制', 1200);
}
function dailyDiarySource(it) {
  // 日签出处模板是「—— 摘自《书名 · 篇名》」，这里把总集出处去掉书名号、统一间隔号
  return String(it.s || '').replace(/[《》]/g, '').replace(/\s*·\s*/g, ' · ').replace(/\s+/g, ' ').trim();
}
function dailyDiary() {
  var it = dailyItem(); if (!it) return;
  if (!daily.open) openDaily(dailyCurSlot(), daily.idx >= 0 ? daily.idx : undefined);
  openDiaryModal({ text: it.t, source: dailyDiarySource(it), bookId: it.b, chapter: it.c });
  toast('已按这条经典摘录生成日签', 1800);
}
function dailyNormText(s) { return String(s || '').replace(/[\s\u3000，。、；：！？!?：:“”‘’「」『』（）()《》〈〉【】·.,;:~…—\-─]/g, ''); }
function dailyFindInChapter(text, ci) {
  var c = cur.book && cur.book.chapters[ci]; if (!c) return null;
  var nt = dailyNormText(text); if (!nt) return null;
  var blocks = c._blocks || [];
  for (var i = 0; i < blocks.length; i++) {
    var j = blocks[i].x.indexOf(text);
    if (j >= 0) return { s: blocks[i].s + j, e: blocks[i].s + j + text.length };
  }
  for (var k = 0; k < blocks.length; k++) {
    var bx = blocks[k].x, jj = dailyNormText(bx).indexOf(nt);
    if (jj < 0) continue;
    var cnt = 0, s0 = -1, e0 = -1;
    for (var p = 0; p < bx.length; p++) {
      if (dailyNormText(bx.charAt(p))) {
        if (cnt === jj && s0 < 0) s0 = p;
        cnt++;
        if (cnt === jj + nt.length) { e0 = p + 1; break; }
      }
    }
    if (s0 >= 0 && e0 > s0) return { s: blocks[k].s + s0, e: blocks[k].s + e0 };
  }
  return null;
}
function dailyJump() {
  var it = dailyItem(); if (!it) return;
  if (!it.b) { toast('这条经典摘录没有可跳转的原文', 1800); return; }
  if (ask.speaking) stopPlainSpeech();
  closeDaily();
  if (tts.active) stopTts();
  clearSelectionOnly();
  var go = function () {
    var b = cur.book; if (!b) return;
    var ci = clamp(it.c || 0, 0, b.chapters.length - 1);
    loadChapter(ci, { page: 0 });
    var off = dailyFindInChapter(it.t, ci);
    if (off) {
      // 直接定位到该句所在页（避免从第 1 页长距离翻页动画），再高亮选中
      loadChapter(ci, { offset: off.s });
      enterCustomSel(off.s, off.e, pageOfOffset(off.s));
      toast('已定位到原文（可听、可复制、可做日签）', 2200);
    } else {
      toast('已打开出处所在篇：' + cur.chapterTitle, 1800);
    }
    saveLast();
    syncVoiceFab();
  };
  if (!cur.book || cur.bookId !== it.b || $('reader').classList.contains('hidden')) openBook(it.b, false, null, go);
  else go();
}
function dailySyncSetUI() {
  var c = dailyCfg();
  var btn = $('dailyOnBtn'); if (!btn) return;
  btn.textContent = c.enabled ? '开' : '关'; btn.classList.toggle('off', !c.enabled);
  for (var i = 0; i < 3; i++) { var e = $('dailyT' + i); if (e) e.textContent = dailyFmt(c.times[i]); }
  var note = $('dailyStateNote');
  if (!note) return;
  if (!window.Android || !Android.setDailyPush) { note.textContent = '（网页版不支持本地定时推送；打开网页即见经典摘录）'; return; }
  var st = dailyNativeState();
  if (st.web) { note.textContent = '（网页版不支持本地定时推送；打开网页即见经典摘录）'; return; }
  if (!c.enabled) { note.textContent = '（已关闭）'; return; }
  if (st.notifOn === false) { note.textContent = '（通知权限被关闭了，请点下面「通知权限设置」打开）'; return; }
  if (st.exact === false) { note.textContent = '（系统未允许精确闹钟，推送可能晚几分钟）'; return; }
  note.textContent = '（已开启 · 到点推送）';
}
function toggleDailySet() {
  daily.setOpen = !daily.setOpen;
  var b = $('dailySetBody'); if (b) b.classList.toggle('hidden', !daily.setOpen);
  var a = $('dailySetArrow'); if (a) a.textContent = daily.setOpen ? '▴' : '▾';
  if (daily.setOpen) dailySyncSetUI();
}
function dailyToggle() {
  if (dailyNativeState().web) { toast('网页版不支持本地定时推送；打开网页即见经典摘录', 2600); return; }
  var c = dailyCfg(); c.enabled = !c.enabled; dailySaveCfg(c);
  dailySyncNative(); dailySyncSetUI(); dailyRender();
  toast(c.enabled ? ('已开启每日推送：早 ' + dailyFmt(c.times[0]) + ' · 午 ' + dailyFmt(c.times[1]) + ' · 晚 ' + dailyFmt(c.times[2])) : '已关闭每日推送', 2400);
}
function dailyPickTime(slot) {
  var c = dailyCfg(); slot = clamp(+slot || 0, 0, 2);
  if (window.Android && Android.pickTime) { try { Android.pickTime(c.times[slot], slot); return; } catch (e) {} }
  toast('当前环境不支持修改时间', 1600);
}
function onDailyTimePicked(p) {
  if (!p) return;
  var slot = clamp(+p.slot || 0, 0, 2), m = clamp(Math.round(+p.minutes || 0), 0, 1439);
  var c = dailyCfg(); c.times[slot] = m; dailySaveCfg(c);
  dailySyncNative(); dailySyncSetUI(); dailyRender(); renderDailyCard();
  toast('已把「' + DAILY_LABELS[slot] + '」的推送时间改为 ' + dailyFmt(m), 2000);
}
function dailyTest() {
  var it = dailyItem(); if (!it) return;
  if (!window.Android || !Android.testDailyNotification) { toast('当前环境不支持发送通知', 1600); return; }
  var st = dailyNativeState();
  if (st.web) { toast('网页版不能发系统通知；可以点「做日签」把这一句分享出去', 2600); return; }
  if (st.notifOn === false) { toast('通知权限被关闭了，请先点「通知权限设置」允许通知', 2800); return; }
  try { Android.testDailyNotification(daily.slot, daily.idx); toast('已发一条测试通知，请下拉通知栏查看', 2200); } catch (e) {}
}
function dailyOpenNotifSettings() {
  if (window.Android && Android.openAppNotificationSettings) { try { Android.openAppNotificationSettings(); } catch (e) {} }
  else toast('当前环境不支持', 1500);
}

// ====================== 悬浮语音按钮显隐 ======================
function syncVoiceFab() {
  var f = $('voiceFab'); if (!f) return;
  var hide = $('reader').classList.contains('hidden') || barsHidden || tts.active ||
    !$('audioBar').classList.contains('hidden') || !$('audioMini').classList.contains('hidden') || (sel && sel.custom);
  f.classList.toggle('hidden', !!hide);
}

// ====================== 事件绑定 ======================
document.addEventListener('DOMContentLoaded', function () {
  $('pageArea').addEventListener('click', onContentClick);
  $('pageArea').addEventListener('touchstart', onAreaTouchStart, { passive: true });
  $('pageArea').addEventListener('touchend', onAreaTouchEnd, { passive: true });
  ['mousedown', 'touchstart', 'pointerdown'].forEach(function (ev) {
    $('selToolbar').addEventListener(ev, function () { lastToolbarTouch = Date.now(); }, true);
  });
  dpBind();
  document.addEventListener('selectionchange', function () { if (cur.ready) onSelectionMaybeChanged(); });
  var shh = $('selHandle'); if (shh) shh.addEventListener('pointerdown', onSelLayerDown);
  var shs = $('selHandleStart'); if (shs) shs.addEventListener('pointerdown', onSelLayerDown);
  $('pageArea').addEventListener('scroll', function () {
    if (S.turn === 'scroll' && cur.ready) {
      var area = $('pageArea');
      var p = clamp(Math.round(area.scrollTop / (cur.pageH || 1)), 0, cur.pages - 1);
      if (p !== cur.page) { cur.page = p; updatePageUI(); afterPageChange(); }
      if (tts.active) scheduleOverlay(60);
      if (sel && sel.custom) scheduleCustomSelDraw(80);
      if (cur.book && cur.ready && !tts.active) { clearTimeout(saveTimer); saveTimer = setTimeout(savePosition, 400); }
    }
  });
  window.addEventListener('resize', function () { if ($('noteEditor').classList.contains('hidden') && cur.ready && !tts.active) { setTimeout(relayoutKeep, 120); } });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
});

// ====================== 暴露给 HTML ======================
window.App = {
  // 书架
  openBook: openBookFromShelf, continueReading: continueReading, openSettings: openSettings, openAbout: openAbout, closeAbout: closeAbout,
  // 阅读
  backToShelf: backToShelf, prevPage: prevPage, nextPage: nextPage, handleBack: handleBack,
  openToc: openToc, jumpChapter: jumpChapter, closePanels: closePanels,
  // 搜索
  openSearch: openSearch, closeSearch: closeSearch, setSearchScope: setSearchScope, onSearchInput: onSearchInput, onSearchKey: onSearchKey, clearSearch: clearSearch, searchJump: searchJump,
  onSliderInput: function (v) { if (cur.ready) { if (tts.active) tts.holdFollow = true; setPage(+v, true, (+v) >= cur.page ? 1 : -1); } },
  onSliderChange: onSliderChange, ttsSeekToPage: ttsSeekToPage,
  // 设置
  setTheme: setTheme, setFont: setFont, setFontSize: setFontSize, setLineHeight: setLineHeight, setBrightness: setBrightness, setTurn: setTurn,
  setBgCover: setBgCover, removeBgImage: removeBgImage, setDefaultRate: setDefaultRate, setTtsVoice: setTtsVoice, openTtsSettings: openTtsSettings, toggleAutoNext: toggleAutoNext, toggleRepeat: toggleRepeat,
  // 标注
  openNotes: openNotes, setNoteFilter: setNoteFilter, jumpToNote: jumpToNote, editNote: editNote, removeNote: removeNote,
  // 日签
  diaryFromNote: diaryFromNote, closeDiary: closeDiary, diaryTpl: diaryTpl, diarySize: diarySize, diaryFont: diaryFont,
  diarySet: diarySet, diaryOverlay: diaryOverlay, diaryPickPhoto: diaryPickPhoto, diaryShuffle: diaryShuffle, diarySave: diarySave, diaryShare: diaryShare,
  diaryPickColor: diaryPickColor, diaryResetDefaults: diaryResetDefaults, copyQQ: copyQQ,
  selAction: selAction, setSelColor: setSelColor, selExtend: selExtend,
  openVoiceSel: openVoiceSel, closeVoiceSel: closeVoiceSel, minVoiceSel: minVoiceSel, voiceSay: voiceSay, voiceSayAll: function () { voiceSay('all'); }, vselInputSync: vselInputSync, voiceSelectGo: voiceSelectGo, voiceSelectPageEnd: voiceSelectPageEnd, clearVoiceArm: clearVoiceArm,
  _vselState: function () { return { listening: !!vselListen.active, target: vselListen.target, phase: vselListen.phase, partial: vselListen.partial, from: voiceSel.from, to: voiceSel.to, armed: !!voiceSel.armed, fromPos: voiceSel.fromPos ? { s: voiceSel.fromPos.s, e: voiceSel.fromPos.e, ch: voiceSel.fromPos.ch, book: voiceSel.fromPos.book, text: voiceSel.fromPos.text } : null }; },
  _vselPage: function () { var pg = vselPageRange(); return { page: cur.page, pages: cur.pages, s: pg ? pg.s : 0, e: pg ? pg.e : 0, turn: S ? S.turn : '' }; },
  _vselFind: function (phrase, fromNorm) { var info = normInfo(chapterTextAll()); return fuzzyFind(info, phrase, fromNorm || 0); },
  toggleVselMore: toggleVselMore, asstTab: asstTab,
  assistantSay: assistantSay, assistantChip: assistantChip, assistantRunInput: assistantRunInput, assistantRun: assistantRun, asstToggleCont: asstToggleCont,
  _asstState: function () { return { open: asst.open, tab: asst.tab, cont: asst.cont, listening: asst.listening, phase: asst.phase, lastRaw: asst.lastRaw, lastReply: asst.lastReply, pausedTts: asst.pausedTts, relisten: !!asst.relistenTimer, relistenAfterReply: asst.relistenAfterReply, stopByUser: !!asst.stopByUser, vol: asstVolGet() }; },
  askStart: askStart, askRun: askRun, closeAsk: closeAsk, askInputGo: askInputGo, askSay: askSay, askHot: askHot, askSpeak: askSpeak, askJump: askJump,
  setSleepTimer: setSleepTimer, clearSleepTimer: clearSleepTimer, cycleSleepChip: cycleSleepChip, openSleepSheet: openSleepSheet, closeSleepSheet: closeSleepSheet, sleepPick: sleepPick, setFollowSec: setFollowSec, toggleFollowChip: toggleFollowChip,
  setLang: setLang, _langState: function () { var cur = langCur(); return { lang: cur, langs: LANGS.map(function (l) { return { id: l.id, name: l.name, ready: !!l.ready }; }) }; },
  toggleFold: toggleFold, setFoldDefault: setFoldDefault,
  setAnWake: setAnWake, toggleAnOnline: toggleAnOnline, setAsrLang: setAsrLang,
  _wakeState: function () { return { on: !!(S && S.wakeOn !== false), online: !!(S && S.anOnline), active: !!wake.active, fg: appFg, lastHit: wake.lastHit, open: !!asst.open, listening: !!asst.listening, wakePending: !!asst.wakeListenPending }; },
  _asrState: function () { return { lang: S ? S.asrLang : '', active: (document.querySelector('#asrLangRow .active') || {}).textContent || '' }; },
  _wakeKick: function () { wake.retryAt = 0; wake.active = false; try { syncWake(); } catch (e) {} return !!wake.active; },
  _wakeTick: wakeTick,
  _wakeWant: function () { try { return wakeWant(); } catch (e) { return 'ERR:' + e; } },
  _wakeSay: function (t) { var wp = wakeParse(t); return wp ? wp.rest : null; },
  _ttsState: function () { return { active: !!tts.active, state: tts.state, idx: tts.idx, hold: !!tts.holdFollow, rate: tts.rate, sentences: (tts.sentences || []).length }; },
  _agentState: function () { return { pending: agent.pending ? { type: agent.pending.type, n: (agent.pending.options || []).length } : null, lastTarget: agent.lastTarget ? { bookId: agent.lastTarget.bookId, ch: agent.lastTarget.ch, title: agent.lastTarget.title } : null, lastKind: agent.lastKind }; },
  _agentSplit: function (t) { return agentSplit(t); },
  _agentPendingClear: function () { agent.pending = null; },
  _langSwitch: function (id) { setLang(id); return langCur(); },
  _copyTry: function (text) { return assistantRun(text, false); },
  _foldState: function () {
    var c = cur.book && cur.book.chapters[cur.chapter];
    var o = { has: !!(c && c.folds && c.folds.length), open: {}, blocks: cur.blocks ? cur.blocks.length : 0, total: c ? (c._blocks || []).length : 0, page: cur.page, pages: cur.pages, anchor: cur.anchor, def: S ? S.foldDefault : '' };
    if (c && c.folds) { var st = foldState(c); c.folds.forEach(function (f) { o.open[f.id] = !!st[f.id]; }); }
    return o;
  },
  // 经典摘录
  openDaily: openDaily, closeDaily: closeDaily, dailyInit: dailyInit, dailyTab: dailyTab, dailyNext: dailyNext, dailyPrev: dailyPrev, dailyRandom: dailyRandom,
  dailySpeak: dailySpeak, dailyCopy: dailyCopy, dailyDiary: dailyDiary, dailyJump: dailyJump,
  toggleDailySet: toggleDailySet, dailyToggle: dailyToggle, dailyPickTime: dailyPickTime, dailyTest: dailyTest, dailyOpenNotifSettings: dailyOpenNotifSettings,
  _dailyState: function () { var it = dailyItem(), c = dailyCfg(); return { open: daily.open, slot: daily.slot, idx: daily.idx, custom: daily.custom, n: dailyCount(), enabled: c.enabled, times: c.times, text: it ? it.t : '', src: it ? it.s : '', th: it ? it.th : '', b: it ? it.b : '', c: it ? it.c : -1, speaking: !!ask.speaking, todayIdx: [dailyIdxFor(0), dailyIdxFor(1), dailyIdxFor(2)] }; },
  _askState: function () { return { q: ask.q, open: ask.open, n: ask.found.length, speaking: ask.speaking, idxLoaded: !!ask.docs, top: ask.found[0] ? { k: ask.found[0].k, q: ask.found[0].q, b: ask.found[0].f.b, c: ask.found[0].f.c } : null, all: ask.found.map(function (d) { return d.q; }) }; },
  _sel: function () { return sel ? { start: sel.start, end: sel.end, custom: !!sel.custom, len: sel.text.length } : null; },
  _dbg: function () {
    var out = { page: cur.page, pages: cur.pages, w: cur.pageW };
    if (sel) {
      out.sel = { s: sel.start, e: sel.end, custom: !!sel.custom };
      var r = makeRange(sel.start, sel.end);
      out.range = r ? r.getClientRects().length : -1;
      if (r) { var rr = r.getClientRects(); var a = []; for (var i = 0; i < Math.min(rr.length, 30); i++) a.push([Math.round(rr[i].left), Math.round(rr[i].top), Math.round(rr[i].width), Math.round(rr[i].height)]); out.rects = a; }
      var r2 = makeRange(sel.end - 1, sel.end);
      out.erRects = r2 ? [].slice.call(r2.getClientRects()).map(function (q) { return [Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.height)]; }) : null;
      out.er = selHandleRect(sel.end - 1);
      out.endPidx = pointPageIdx(sel.end - 1);
      out.peoa = pageEndOffsetAt(cur.page);
      out.lastE = cur.blocks[cur.blocks.length - 1].e;
    }
    var c = $('pageClip').getBoundingClientRect();
    out.clip = [Math.round(c.left), Math.round(c.top), Math.round(c.right), Math.round(c.bottom)];
    out.tf = $('content').style.transform;
    return JSON.stringify(out);
  },
  openNoteEditor: openNoteEditor, closeNoteEditor: closeNoteEditor, saveNoteEditor: saveNoteEditor, deleteEditingNote: deleteEditingNote,
  toggleEditorTag: toggleEditorTag, pickNoteColor: pickNoteColor,
  // 原音
  audioPlay: audioPlay, audioToggle: audioToggle, audioStop: audioStop, toggleAudioLoop: toggleAudioLoop, minAudioBar: minAudioBar, restoreAudioBar: restoreAudioBar,
  // 更新
  checkUpdate: checkUpdate, forceUpdateGo: forceUpdateGo,
  _forceUpdState: function () { var b = $('forceUpd'); return { visible: !!(b && !b.classList.contains('hidden')), info: forceUpdInfo, saved: loadJSON(FORCE_UPD_KEY, null), cur: curVerCode() }; },
  // 朗读
  toggleTts: toggleTts, ttsToggle: ttsToggle, stopTts: stopTts, ttsPrev: ttsPrev, ttsNext: ttsNext, minTtsBar: minTtsBar, restoreTtsBar: restoreTtsBar, onTtsRateInput: onTtsRateInput, onTtsRateChange: onTtsRateChange,
  // 系统
  nativeEvent: nativeEvent, onAppPause: onAppPause, onAppResume: onAppResume
};
// 兼容 HTML 里 onclick="App.openBook" 直接传入
})();
