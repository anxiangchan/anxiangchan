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
  turn: 'slide', bgImage: null, bgRemoved: false, bgCover: 65, ttsRate: 0, ttsVoice: 'system', autoNext: true, repeatOne: false, audioLoop: false, selColor: 'yellow', battAsked: false };
var COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'];
var TAG_PRESET = ['重点', '疑惑', '心得', '可背诵', '修行', '知见'];
var PAD = 20; // 与 CSS #pageArea 左右内边距一致

var S = null;          // settings
var catalog = [];
var bookCache = {};
var cur = { book: null, bookId: '', chapter: 0, blocks: [], chapterTitles: [], total: 0, page: 0, pages: 1, pageW: 0, pageH: 0, anchor: 0, ready: false, animToken: 0 };
var tts = { active: false, state: 'idle', mode: 'online', idx: 0, sentences: [], rate: 0, curRange: null, autoStarting: false, min: false };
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

// ====================== 启动 ======================
window.onload = function () {
  var raw = loadJSON('ax_settings', {}) || {};
  S = Object.assign({}, DEFAULT_SETTINGS, raw);
  if (S.ttsVoice !== 'yunyang' && S.ttsVoice !== 'system') S.ttsVoice = 'system';
  // 1.8.6 曾把默认语速误设为 -45%，老存档里可能留了该值；还原为 0%（之后手动调整仍会保存）
  if (raw.ttsRate === -45) S.ttsRate = 0;
  // 旧版本存档没有 bgRemoved 标记：没自定义过图片的用户也启用内置默认背景图（遮盖度同时用新默认值）
  if (raw.bgRemoved === undefined && !raw.bgImage) { S.bgRemoved = false; S.bgCover = DEFAULT_SETTINGS.bgCover; }
  applySettings();
  try {
    catalog = JSON.parse(Android.readAsset('catalog.json')) || [];
  } catch (e) { catalog = []; }
  renderShelf();
  var last = loadJSON('ax_last', null);
  if (last && last.bookId) {
    var pos = loadJSON('ax_pos_' + last.bookId, null);
    openBook(last.bookId, true, pos || last);
  }
  // 静默检查更新（24 小时内只查一次，有新版本才弹窗）
  setTimeout(function () { checkUpdate(false); }, 2500);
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
}
function persist() { saveJSON('ax_settings', S); }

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
      bl = { t: bl.t, x: bl.x, s: acc, e: acc + bl.x.length };
      acc += bl.x.length;
      c._blocks.push(bl);
    });
    c._len = acc;
    b._total += acc;
  });
  bookCache[id] = b;
  return b;
}
function openBook(id, resume, posOverride) {
  var b; try { b = getBook(id); } catch (e) { toast('书籍数据加载失败'); return; }
  cur.book = b; cur.bookId = id; cur.ready = false;
  audio.min = false;
  if (!AUDIO_BOOKS[id] && (audio.active || audio.state === 'playing' || audio.state === 'paused' || audio.state === 'loading')) audioStop();
  $('shelf').classList.add('hidden'); $('reader').classList.remove('hidden');
  $('tbBook').textContent = b.title;
  var pos = posOverride || loadJSON('ax_pos_' + id, null);
  var ch = 0, off = 0, page = 0;
  if (resume && pos) { ch = clamp(pos.chapter || 0, 0, b.chapters.length - 1); off = pos.offset || 0; page = pos.page || 0; }
  loadChapter(ch, { offset: off, page: page, restore: true, animate: false });
  applySettings();
  saveLast();
}
function loadChapter(idx, opt) {
  opt = opt || {};
  var b = cur.book; if (!b) return;
  idx = clamp(idx, 0, b.chapters.length - 1);
  cur.chapter = idx;
  var c = b.chapters[idx];
  cur.blocks = c._blocks;
  cur.chapterTitle = c.title;
  // 卷/编名与章名相同时（如 附录）不重复显示；超长的卷编名（如 卷一 · 心要 · 第三编　前行 · 打地基的方便法）不挤进顶栏，让顶栏优先显示章名，完整卷编名在正文标题下展示
  var _vd = (c.vol && c.vol !== c.title) ? c.vol : '';
  var _tv = (_vd && _vd.length <= 12) ? _vd + ' · ' : '';
  $('tbChapter').textContent = _tv + c.title + (c.sub ? ' · ' + c.sub : '');
  // 渲染
  var h = '<h1 class="ch-title">' + esc(c.title) + '</h1>';
  if (c.sub) h += '<div class="ch-sub">' + esc(c.sub) + '</div>';
  if (_vd && c.blocks.some && !c.sub) h += '<div class="ch-vol">' + esc(_vd) + '</div>';
  var _ac = AUDIO_BOOKS[cur.bookId];
  if (_ac && _ac.card && idx === 0) {
    h += '<div class="audio-card"><div class="ac-t">' + _ac.card.t + '</div>' +
      '<div class="ac-s">' + _ac.card.s + '</div>' +
      '<button class="ac-btn" onclick="App.audioPlay(0)">' + _ac.card.btn + '</button></div>';
  }
  c._blocks.forEach(function (bl, i) {
    var cls = bl.t === 'h2' ? 'bh2' : bl.t === 'h3' ? 'bh3' : bl.t === 'v' ? 'bv' : 'bp';
    h += '<div class="' + cls + '" data-i="' + i + '">' + esc(bl.x) + '</div>';
  });
  var content = $('content');
  content.innerHTML = h;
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
    content.style.transform = ''; content.style.transition = ''; content.style.opacity = ''; content.style.height = ''; content.style.width = ''; content.style.columnWidth = ''; content.style.columnFill = '';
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
  // 裁剪由外层 #pageClip 负责（不随平移），这里只量总列宽
  content.style.transform = 'translate3d(0,0,0)';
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
  if (!animate) {
    content.style.transition = 'none'; content.style.opacity = '1';
    content.style.transformOrigin = '0 0';
    content.style.transform = 'translate3d(' + (-p * cur.pageW) + 'px,0,0)';
    cur.page = p; updatePageUI(); afterPageChange();
    if (tts.active) scheduleOverlay(60);
    return;
  }
  var mode = S.turn;
  var target = 'translate3d(' + (-p * cur.pageW) + 'px,0,0)';
  if (mode === 'fade') {
    content.style.transition = 'opacity .12s linear'; content.style.opacity = '0';
    setTimeout(function () {
      if (token !== cur.animToken) return;
      content.style.transition = 'none'; content.style.transform = target; content.style.opacity = '0';
      void content.offsetWidth;
      content.style.transition = 'opacity .22s ease'; content.style.opacity = '1';
      cur.page = p; updatePageUI(); afterPageChange();
      if (tts.active) scheduleOverlay(260);
    }, 125);
    return;
  }
  if (mode === 'sim') {
    content.style.transition = 'none';
    content.style.transform = target;
    content.style.transformOrigin = dir > 0 ? '0% 50%' : '100% 50%';
    try {
      content.animate([
        { transform: 'perspective(1300px) ' + target + ' rotateY(' + (dir > 0 ? -26 : 26) + 'deg)', opacity: 0.75 },
        { transform: 'perspective(1300px) ' + target + ' rotateY(0deg)', opacity: 1 }
      ], { duration: 430, easing: 'cubic-bezier(.2,.72,.3,1)' });
    } catch (e) { content.style.transition = 'transform .3s ease'; content.style.transform = target; }
    setTimeout(function () { if (token === cur.animToken) content.style.transformOrigin = '0 0'; }, 460);
    cur.page = p; updatePageUI(); afterPageChange();
    if (tts.active) scheduleOverlay(440);
    return;
  }
  if (mode === 'cover') {
    content.style.transformOrigin = '0 0';
    content.style.transition = 'transform .42s cubic-bezier(.22,.72,.25,1)';
    content.style.transform = target;
    var edge = $('coverEdge'); if (edge) { edge.style.opacity = '0.9'; setTimeout(function () { edge.style.opacity = '0'; }, 380); }
    cur.page = p; updatePageUI(); afterPageChange();
    if (tts.active) scheduleOverlay(440);
    return;
  }
  // slide 默认
  content.style.transformOrigin = '0 0';
  content.style.transition = 'transform .32s cubic-bezier(.22,.61,.36,1)';
  content.style.transform = target;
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
  [380, 560, 800, 1100, 1500].forEach(function (ms) { selTurnTimers.push(setTimeout(draw, ms)); });
  var c = $('content');
  if (c && c.addEventListener) {
    var onEnd = function (e) { if (e && e.target !== c) return; c.removeEventListener('transitionend', onEnd); draw(); };
    c.addEventListener('transitionend', onEnd);
    selTurnTimers.push(setTimeout(function () { c.removeEventListener('transitionend', onEnd); }, 1800));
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
function onAppPause() { try { if (cur.book && cur.ready) savePosition(); } catch (e) {} }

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
function setDefaultRate(v) { S.ttsRate = +v; persist(); syncSettingsUI(); if (tts.active) try { Android.ttsSetRate(S.ttsRate); } catch (e) {} }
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
var lastToolbarTouch = 0;
function onSelectionMaybeChanged() {
  setTimeout(evaluateSelection, 60);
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
  if (sel && sel.custom) { clearSelectionOnly(); }
  var range = selection.getRangeAt(0);
  var content = $('content');
  if (!content.contains(range.commonAncestorContainer) && !(range.startContainer === content || range.endContainer === content)) { hideSel(); return; }
  var a = offsetInContent(range.startContainer, range.startOffset, false);
  var b = offsetInContent(range.endContainer, range.endOffset, true);
  if (a == null || b == null || b <= a) { hideSel(); return; }
  var text = range.toString().replace(/\s+/g, '');
  if (!text) { hideSel(); return; }
  // 不自动翻页：选到本页最后一个字时只提示「下一页 ▸」，由用户点一下才翻（一次只翻一页）
  extAnchor = null;
  sel = { start: a, end: b, text: range.toString() };
  showSelToolbar(range);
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
// 第 p 页最后一个可见字的偏移 + 1（拖选自动翻页用）
function pageEndOffsetAt(p) {
  if (S.turn === 'scroll') return pageEndOffset(p);
  var bs = cur.blocks; if (!bs.length) return 0;
  var lastE = bs[bs.length - 1].e;
  if (p >= cur.pages - 1) return lastE;   // 最后一页直接到章末（末行行末的插入点 rect 可能越出列宽，二分会少算几个字）
  var lo = 0, hi = lastE - 1, ans = 0;
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    if (pointPageIdx(mid) <= p) { ans = mid + 1; lo = mid + 1; } else hi = mid - 1;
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
function selHandleRect(off) {
  // 手柄定位：off 处字符在本页看不见（列尾空白/跨列边界）时往前找，保证手柄始终落在可见的选区末端附近
  for (var k = 0; k < 10 && off >= 0; k++, off--) {
    var q = rectAtCharOff(off);
    if (q) return q;
  }
  return null;
}
function hideSelHandle() { var hd = $('selHandle'); if (hd) hd.style.display = 'none'; }
function drawCustomSel() {
  var layer = $('selLayer'); if (!layer) return;
  layer.innerHTML = '';
  var hd = $('selHandle');
  if (!sel || !sel.custom || !cur.ready) { if (hd) hd.style.display = 'none'; return; }
  var r = makeRange(sel.start, sel.end);
  if (!r) { if (hd) hd.style.display = 'none'; return; }
  var area = $('pageArea').getBoundingClientRect(), clip = $('pageClip').getBoundingClientRect();
  var L = S.turn === 'scroll' ? area.left : Math.max(area.left, clip.left);
  var R = S.turn === 'scroll' ? area.right : Math.min(area.right, clip.right);
  var T = S.turn === 'scroll' ? area.top : Math.max(area.top, clip.top);
  var B = S.turn === 'scroll' ? area.bottom : Math.min(area.bottom, clip.bottom);
  var rects = r.getClientRects();
  for (var i = 0; i < rects.length; i++) {
    var q = rects[i]; if (q.width < 1 || q.height < 1) continue;
    var l = Math.max(q.left, L), rr = Math.min(q.right, R), t = Math.max(q.top, T), bb = Math.min(q.bottom, B);
    if (rr - l < 1 || bb - t < 1) continue;
    var d = document.createElement('div'); d.className = 'sel-hl';
    d.style.left = (l - area.left) + 'px'; d.style.top = (t - area.top) + 'px';
    d.style.width = (rr - l) + 'px'; d.style.height = (bb - t) + 'px';
    layer.appendChild(d);
  }
  // 手柄使用常驻节点 #selHandle（挂在 #reader 下，不被 pageArea 裁剪）：不再每次重画时重建 DOM，
  // 拖动中的 pointer capture 不会被打断（修复「拖到一半卡死拉不动」）
  var er = selHandleRect(sel.end - 1);
  if (hd) {
    if (er) {
      var rb = $('reader').getBoundingClientRect();
      hd.style.display = 'block';
      hd.style.left = (er.right - rb.left - 4) + 'px';
      hd.style.top = (er.bottom - rb.top - 10) + 'px';
    } else hd.style.display = 'none';
  }
  positionSelToolbarPinned();
  // 已经选到本页最后一个字时，「下一页 ▸」按钮闪动提示：点它翻到下一页接着选
  var eb = $('selExtendBtn');
  if (eb) {
    var lastE = cur.blocks[cur.blocks.length - 1].e;
    var atEnd = false;
    if (S.turn === 'scroll') atEnd = sel.end >= lastE;
    else atEnd = (cur.page + 1 >= cur.pages) ? (sel.end >= lastE) : (sel.end >= Math.min(lastE, pageEndOffsetAt(cur.page)));
    eb.classList.toggle('pulse', atEnd);
  }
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
  var delay = changed ? (S.turn === 'scroll' ? 140 : 380) : 40;
  setTimeout(function () { if (sel && sel.custom) { drawCustomSel(); vibrate(6); } }, delay);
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
  selDrag = { id: e.pointerId || 1 };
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
function hideSel() { $('selToolbar').classList.add('hidden'); var sl = $('selLayer'); if (sl) sl.innerHTML = ''; hideSelHandle(); var rd = $('reader'); if (rd) rd.classList.remove('sel-dragging'); if (sel) { sel = null; } extAnchor = null; lastAutoEnd = -1; selDrag = null; }
function clearSelectionOnly() {
  try { window.getSelection().removeAllRanges(); } catch (e) {}
  $('selToolbar').classList.add('hidden'); var sl = $('selLayer'); if (sl) sl.innerHTML = '';
  hideSelHandle();
  var rd = $('reader'); if (rd) rd.classList.remove('sel-dragging');
  sel = null; extAnchor = null; lastAutoEnd = -1; selDrag = null;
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
  if (action === 'copy') { Android.copyText(s.text); clearSelectionOnly(); return; }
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
    var p = pageOfOffset(n.start); setPage(p, true, p >= cur.page ? 1 : -1);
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
    syncMinis(); positionTtsBar(); return;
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
}

// ====================== 朗读 ======================
function splitLong(text, base) {
  // text: 片段字符串；返回 [{x,s,e}]
  var out = [];
  if (text.length <= 96) { out.push({ x: text, s: base, e: base + text.length }); return out; }
  var parts = text.split(/(?<=[，,、：:；;])/);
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
  // 原音在播时先暂停，避免两个声音叠在一起
  if (audio.state === 'playing' || audio.state === 'loading') { try { if (window.Android && Android.audioPause) Android.audioPause(); } catch (e) {} }
  var sents = buildSentences();
  if (!sents.length) { toast('本章没有可朗读的内容'); return; }
  tts.sentences = sents;
  tts.curRange = null; clearOverlay();
  var off = (typeof fromChar === 'number') ? fromChar : cur.anchor;
  var idx = 0;
  for (var i = 0; i < sents.length; i++) { if (sents[i].e > off + 1) { idx = i; break; } idx = i; }
  // 若当前位置恰好在句首之前，选包含它的句子
  for (var j = 0; j < sents.length; j++) { if (off >= sents[j].s && off < sents[j].e) { idx = j; break; } }
  tts.idx = idx; tts.active = true; tts.state = 'loading'; tts.min = false;
  // 每句后的分隔类型：s=句号结束，p=段落结束，c=超长句按逗号拆开
  var seps = [];
  for (var q = 0; q < sents.length; q++) {
    var nx = sents[q + 1];
    if (!nx) seps.push('p');
    else if (sents[q].soft) seps.push('c');
    else if (nx.block !== sents[q].block) seps.push('p');
    else seps.push('s');
  }
  var payload = { texts: sents.map(function (x) { return x.x; }), starts: sents.map(function (x) { return x.s; }), ends: sents.map(function (x) { return x.e; }), blocks: sents.map(function (x) { return x.block; }), seps: seps, book: cur.book.title, chapter: cur.chapterTitle, engine: (S.ttsVoice === 'system') ? 'offline' : 'online' };
  tts.mode = payload.engine;
  showTtsBar();
  updateTtsBar();
  askBatteryOnce();
  try { Android.ttsSpeak(JSON.stringify(payload), idx, S.ttsRate); } catch (e) { toast('朗读启动失败'); tts.active = false; hideTtsBar(); }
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
  try { Android.ttsStop(); } catch (e) {}
  resetTtsUI();
}
function resetTtsUI() {
  tts.active = false; tts.state = 'idle'; tts.curRange = null; tts.sentences = []; tts.autoStarting = false; tts.min = false;
  clearOverlay(); hideTtsBar(); updateTtsButton();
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
}
function hideTtsBar() {
  $('ttsBar').classList.add('hidden'); $('ttsBar').classList.remove('lift');
  var mini = $('ttsMini'); if (mini) mini.classList.add('hidden');
  syncMinis();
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
  mode.textContent = mname + ' · ' + (tts.state === 'loading' ? '准备中…' : tts.state === 'paused' ? '已暂停' : tts.state === 'playing' ? '朗读中' : '');
  var s = tts.sentences[tts.idx];
  if (s) { var t = s.x; $('ttsTitle').textContent = t.length > 26 ? t.slice(0, 26) + '…' : t; }
  var sr = $('ttsRate'); if (sr) { sr.value = S.ttsRate; $('ttsRateVal').textContent = fmtRate(S.ttsRate); }
}
function onTtsRateInput(v) { $('ttsRateVal').textContent = fmtRate(v); }
function onTtsRateChange(v) { setDefaultRate(+v); }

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
      showSentence(payload.start, payload.end);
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
      setTimeout(function () { if (!tts.active) startTTS(0); }, 220);
      return;
    }
    if (S.autoNext && cur.chapter + 1 < cur.book.chapters.length) {
      // 自动续读下一篇
      var next = cur.chapter + 1;
      tts.active = false; hideTtsBar(); updateTtsButton();
      loadChapter(next, { page: 0 });
      setTimeout(function () { if (!tts.active) startTTS(0); }, 150);
      return;
    }
  }
  if (ended) {
    if (cur.book && cur.chapter + 1 >= cur.book.chapters.length) toast('本书已读完（已是最后一篇）');
    else toast('本章已读完');
    try { Android.ttsStop(); } catch (e) {}
  }
  resetTtsUI();
}

// ====================== 版本更新提醒 ======================
function checkUpdate(manual) {
  manual = (manual === true);
  if (!UPDATE_URL) {
    if (manual) toast('尚未配置更新地址：把更新清单 update.json 发到公网后填入地址即可', 2600);
    return;
  }
  if (!window.Android || !Android.checkUpdate) { if (manual) toast('当前环境不支持检查更新'); return; }
  if (!manual) {
    var last = loadJSON('ax_upd', 0);
    if (Date.now() - (last || 0) < 86400000) return; // 静默检查 24 小时最多一次
  }
  saveJSON('ax_upd', Date.now());
  try {
    Android.checkUpdate(UPDATE_URL, !manual);
    if (manual) toast('正在检查更新…', 1400);
  } catch (e) { if (manual) toast('检查更新失败'); }
}

// ====================== 返回与导航 ======================
function saveAndGoShelf() {
  savePosition();
}
function backToShelf() {
  if (cur.book && cur.ready) savePosition();
  if (tts.active) stopTts();
  if (audio.active || audio.state === 'playing' || audio.state === 'paused' || audio.state === 'loading') audioStop();
  clearSelectionOnly();
  closePanels(); closeAbout(); closeNoteEditor();
  $('reader').classList.add('hidden'); $('shelf').classList.remove('hidden');
  syncAudioBar();
  barsHidden = false; ['topBar', 'bottomBar', 'pageInfo'].forEach(function (id) { $(id).style.visibility = 'visible'; });
  cur.ready = false;
  renderShelf();
}
function continueReading() {
  var last = loadJSON('ax_last', null);
  if (!last || !last.bookId) return;
  openBook(last.bookId, true);
}
function openBookFromShelf(id, resume) { openBook(id, resume); }
function handleBack() {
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
  var arr = String(q || '').trim().split(/\s+/).filter(function (t) { return t.length > 0; });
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
function runSearch(q) {
  var box = $('searchResults'), info = $('searchInfo');
  var terms = srchTerms(q);
  if (!terms.length) {
    box.innerHTML = '<div class="sr-empty">输入关键词，可搜索书名、篇名与正文；多个词用空格隔开（须同时出现）。</div>';
    info.textContent = '';
    return;
  }
  var lows = terms.map(function (t) { return t.toLowerCase(); });
  var ids = (srch.scope === 'book' && cur.bookId) ? [cur.bookId] : catalog.map(function (x) { return x.id; });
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
  if (!cur.book || cur.bookId !== bid || $('reader').classList.contains('hidden')) openBook(bid, false);
  var b = cur.book;
  ch = clamp(ch, 0, b.chapters.length - 1);
  var c = b.chapters[ch];
  var off = (bi >= 0 && c._blocks && c._blocks[bi]) ? (c._blocks[bi].s || 0) : 0;
  loadChapter(ch, { offset: off });
  if (bi >= 0) {
    var el = contentEl(bi);
    if (el) {
      el.classList.add('search-flash');
      setTimeout(function () { el.classList.remove('search-flash'); }, 2800);
      if (S.turn === 'scroll' && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
    }
  }
  saveLast();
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
  alignH: 'center', alignV: 'mid', overlay: 'none', opacity: 60, photoSrc: '', photoImg: null,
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
  diary.scale = 100; diary.alignH = 'center'; diary.alignV = 'mid'; diary.font = 'song'; diary.colChars = 20;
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
  diary.alignH = 'center'; diary.alignV = 'mid';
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
  diary.overlay = v || 'none';
  if (diary.overlay === 'photo') { diaryPickPhoto(); return; } // 选相册图片：打开选图，选好后记为用户默认叠加图
  diarySavePrefs();
  diarySyncUI(); diaryEnsureOverlay(function () { diaryScheduleRender(true); });
}
function diaryPickPhoto() {
  try {
    if (window.Android && Android.pickDiaryImage) Android.pickDiaryImage();
    else toast('当前环境不支持选择图片', 1500);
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
  onSliderInput: function (v) { if (cur.ready) setPage(+v, true, (+v) >= cur.page ? 1 : -1); },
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
  checkUpdate: checkUpdate,
  // 朗读
  toggleTts: toggleTts, ttsToggle: ttsToggle, stopTts: stopTts, ttsPrev: ttsPrev, ttsNext: ttsNext, minTtsBar: minTtsBar, restoreTtsBar: restoreTtsBar, onTtsRateInput: onTtsRateInput, onTtsRateChange: onTtsRateChange,
  // 系统
  nativeEvent: nativeEvent, onAppPause: onAppPause
};
// 兼容 HTML 里 onclick="App.openBook" 直接传入
})();
