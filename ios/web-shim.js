/* 安祥禅 · 电子书 —— 网页版 / iPhone·iPad（Safari「添加到主屏幕」）适配层
 * 用浏览器能力实现原 Android WebView 的原生桥 window.Android：
 *   资源读取（同步 XHR）、朗读（Web Speech API 系统语音）、原音（HTMLAudio）、
 *   复制文字、选图、保存/分享日签、检查更新；并注册 Service Worker 以支持离线。
 */
(function () {
  'use strict';
  var VER_CODE = 51, VER_NAME = '1.11.15';

  function fire(ev, payload) {
    try { if (window.App && App.nativeEvent) App.nativeEvent(ev, payload); } catch (e) {}
  }
  function flat(p) { return String(p || '').replace(/\//g, '_'); }
  function toast(msg, ms) { try { if (window.toast) window.toast(msg, ms); } catch (e) {} }

  // ---------- 剪贴板 ----------
  function copyText(t) {
    t = String(t == null ? '' : t);
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = t; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        try { ta.setSelectionRange(0, t.length); } catch (e) {}
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
        if (ok) toast('已复制', 1200);
        else { try { window.prompt('请长按全选复制：', t); } catch (e2) {} }
      } catch (e) {}
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { toast('已复制', 1200); }, fallback);
        return;
      }
    } catch (e) {}
    fallback();
  }

  // ---------- 选图（背景 / 日签叠加图）：input[type=file] + 压缩到最长边 1400 ----------
  function pickImageFile(cb) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(inp);
    inp.onchange = function () {
      var f = inp.files && inp.files[0];
      if (!f) { try { document.body.removeChild(inp); } catch (e) {} return; }
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var M = 1400, w = img.naturalWidth, h = img.naturalHeight;
            var sc = Math.min(1, M / Math.max(w, h));
            w = Math.max(1, Math.round(w * sc)); h = Math.max(1, Math.round(h * sc));
            var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
            cv.getContext('2d').drawImage(img, 0, 0, w, h);
            cb(cv.toDataURL('image/jpeg', 0.86));
          } catch (e) { cb(fr.result); }
          try { document.body.removeChild(inp); } catch (e) {}
        };
        img.onerror = function () { cb(fr.result); try { document.body.removeChild(inp); } catch (e) {} };
        img.src = fr.result;
      };
      fr.onerror = function () { try { document.body.removeChild(inp); } catch (e) {} };
      fr.readAsDataURL(f);
    };
    inp.click();
  }

  // ---------- 朗读：Web Speech API（系统语音） ----------
  var T = { on: false, texts: [], starts: [], ends: [], idx: 0, rate: 0, voice: null };
  var synth = (typeof window !== 'undefined' && window.speechSynthesis) ? window.speechSynthesis : null;

  function pickVoice() {
    if (!synth) return;
    try {
      var vs = synth.getVoices() || [];
      if (!vs.length) return;
      var zh = vs.filter(function (v) { return /^(zh|cmn)/i.test(v.lang || '') || /Chinese|中文|普通话|國語/i.test(v.name || ''); });
      if (!zh.length) { T.voice = null; return; }
      var local = zh.filter(function (v) { return v.localService; });
      // 优先本机离线语音（iOS 的婷婷等），避免某些只在线的 Google 语音
      var prefer = (local.length ? local : zh).filter(function (v) { return !/Google/i.test(v.name || ''); });
      T.voice = prefer[0] || local[0] || zh[0];
    } catch (e) {}
  }
  function ttsRateVal() { return Math.max(0.5, Math.min(2, 1 + (T.rate || 0) / 100)); }
  function finishTts(ended) {
    if (!T.on) return;
    T.on = false;
    fire('ttsState', { state: ended ? 'ended' : 'stopped', mode: 'offline' });
  }
  function speakIdx(i) {
    if (!T.on) return;
    if (!synth || i < 0 || i >= T.texts.length) { finishTts(true); return; }
    T.idx = i;
    fire('ttsSentence', { index: i, start: T.starts[i], end: T.ends[i] });
    var u = new SpeechSynthesisUtterance(T.texts[i]);
    u.lang = 'zh-CN';
    if (T.voice) { try { u.voice = T.voice; } catch (e) {} }
    u.rate = ttsRateVal(); u.pitch = 1; u.volume = 1;
    u.onend = function () { if (T.on && T.idx === i) speakIdx(i + 1); };
    u.onerror = function (ev) {
      if (!T.on || T.idx !== i) return;
      var err = ev && ev.error;
      if (err === 'canceled' || err === 'interrupted') return;
      if (i + 1 < T.texts.length) speakIdx(i + 1); else finishTts(true);
    };
    try { synth.speak(u); } catch (e) {}
  }
  var ttsApi = {
    ttsSpeak: function (payloadJson, idx, rate) {
      var p = {}; try { p = JSON.parse(payloadJson); } catch (e) {}
      if (synth) { try { synth.cancel(); } catch (e) {} }
      T.texts = p.texts || []; T.starts = p.starts || []; T.ends = p.ends || [];
      T.rate = +rate || 0; T.on = true; T.idx = Math.max(0, +idx || 0);
      if (!synth) { T.on = false; fire('ttsState', { state: 'error', message: '当前浏览器不支持语音朗读' }); return; }
      pickVoice();
      if (!(synth.getVoices() || []).length) { try { synth.onvoiceschanged = function () { pickVoice(); }; } catch (e) {} }
      fire('ttsEngine', { mode: 'offline' });
      fire('ttsState', { state: 'playing', mode: 'offline' });
      setTimeout(function () { speakIdx(T.idx); }, 60);
    },
    ttsPause: function () { if (synth && T.on) { try { synth.pause(); } catch (e) {} fire('ttsState', { state: 'paused', mode: 'offline' }); } },
    ttsResume: function () { if (synth && T.on) { try { synth.resume(); } catch (e) {} fire('ttsState', { state: 'playing', mode: 'offline' }); } },
    ttsStop: function () { T.on = false; if (synth) { try { synth.cancel(); } catch (e) {} } fire('ttsState', { state: 'stopped', mode: 'offline' }); },
    ttsNext: function () { if (!T.on) return; if (synth) { try { synth.cancel(); } catch (e) {} } speakIdx(T.idx + 1); },
    ttsPrev: function () { if (!T.on) return; if (synth) { try { synth.cancel(); } catch (e) {} } speakIdx(Math.max(0, T.idx - 1)); },
    ttsSetRate: function (r) { T.rate = +r || 0; if (T.on && synth) { try { synth.cancel(); } catch (e) {} speakIdx(T.idx); } },
    ttsSeek: function (i) { if (!T.on) return; if (synth) { try { synth.cancel(); } catch (e) {} } speakIdx(Math.max(0, Math.min(T.texts.length - 1, +i || 0))); },
    isTtsRunning: function () { return !!(T.on && synth); }
  };

  // ---------- 内置原音：HTMLAudio ----------
  var A = { el: null, asset: null };
  function audioLoopOn() { try { return !!(window.S && window.S.audioLoop); } catch (e) { return false; } }
  var audioApi = {
    audioPlay: function (asset, name, sub) {
      try { if (A.el) { A.el.onended = A.el.onpause = A.el.onplaying = A.el.onerror = null; A.el.pause(); A.el = null; } } catch (e) {}
      A.asset = asset;
      var el = new Audio(flat(asset));
      A.el = el; el.loop = audioLoopOn(); el.preload = 'auto';
      el.onplaying = function () { if (A.el === el) fire('audioState', { state: 'playing', asset: asset }); };
      el.onpause = function () { if (A.el === el && !el.ended) fire('audioState', { state: 'paused', asset: asset }); };
      el.onended = function () { if (A.el !== el) return; if (el.loop) return; fire('audioState', { state: 'idle', asset: asset }); };
      el.onerror = function () { if (A.el === el) fire('audioState', { state: 'error', asset: asset, message: '音频加载失败' }); };
      var pr = el.play();
      if (pr && pr.catch) pr.catch(function () { if (A.el === el) fire('audioState', { state: 'error', asset: asset, message: '请再点一次播放按钮' }); });
    },
    audioPause: function () { if (A.el && !A.el.paused) { try { A.el.pause(); } catch (e) {} } },
    audioResume: function () {
      if (!A.el) return;
      var p = A.el.play();
      if (p && p.catch) p.catch(function () { fire('audioState', { state: 'paused', asset: A.asset }); });
    },
    audioStop: function () {
      try { if (A.el) { A.el.onended = A.el.onpause = A.el.onplaying = A.el.onerror = null; A.el.pause(); } } catch (e) {}
      A.el = null; A.asset = null;
      fire('audioState', { state: 'stopped' });
    },
    audioSetLoop: function (b) { if (A.el) A.el.loop = !!b; },
    audioToggle: function () { if (!A.el) return; if (A.el.paused) audioApi.audioResume(); else audioApi.audioPause(); }
  };

  // ---------- 日签：保存 / 分享 ----------
  function dataUrlToBlob(d) {
    var p = String(d || '').split(','), b = atob(p[1] || ''), n = b.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = b.charCodeAt(i);
    return new Blob([u], { type: 'image/jpeg' });
  }
  function saveDiaryImage(data, share) {
    var fname = '安祥禅日签.jpg';
    function download(blob) {
      try {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = fname;
        a.style.cssText = 'position:fixed;left:-9999px;';
        document.body.appendChild(a); a.click();
        setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(a.href); } catch (e) {} }, 2500);
        fire('diarySaved', { ok: true, share: false });
        toast('日签图片已生成：已开始下载（iPhone 可在「文件」中查看，或长按图片存到相册）', 2600);
      } catch (e) { toast('保存失败，请长按图片保存', 1800); }
    }
    try {
      var blob = dataUrlToBlob(data);
      var file = null;
      try { file = new File([blob], fname, { type: 'image/jpeg' }); } catch (e) {}
      if (share && navigator.share && file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: '安祥禅日签' }).then(function () { fire('diarySaved', { ok: true, share: true }); }, function (err) { if (!(err && err.name === 'AbortError')) download(blob); });
        return;
      }
      if (share && navigator.share) {
        navigator.share({ title: '安祥禅日签', text: '安祥禅日签', files: file ? [file] : undefined }).then(function () { fire('diarySaved', { ok: true, share: true }); }, function (err) { if (!(err && err.name === 'AbortError')) download(blob); });
        return;
      }
      download(blob);
    } catch (e) { toast('保存失败，请长按图片保存', 1800); }
  }

  // ---------- 资源读取（路径扁平化：books/axc1.json → books_axc1.json） ----------
  // 网页版先 fetchAsset 异步取回放进内存，再同步 readAsset 读内存：
  // iOS Safari / WKWebView 对同步 XHR 强制 10 秒超时，直接同步取大文件或网络慢时会整页白屏（书架为空），
  // 所以启动、开书、搜索、问书、经典摘录都先异步预取；同步 XHR 只作兜底。
  var MEM = {};
  var FETCHING = {};
  function fetchAsset(path) {
    var url = flat(path);
    if (Object.prototype.hasOwnProperty.call(MEM, url)) return Promise.resolve(MEM[url]);
    if (FETCHING[url]) return FETCHING[url];
    var p = fetch(url).then(function (r) {
      if (!r.ok) throw new Error('fetchAsset failed: ' + url + ' ' + r.status);
      return r.text();
    }).then(function (t) { MEM[url] = t; delete FETCHING[url]; return t; }, function (e) { delete FETCHING[url]; throw e; });
    FETCHING[url] = p;
    return p;
  }
  function readAsset(path) {
    var url = flat(path);
    if (Object.prototype.hasOwnProperty.call(MEM, url)) return MEM[url];
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, false);
      xhr.send(null);
      if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText)) { MEM[url] = xhr.responseText; return xhr.responseText; }
    } catch (e) {}
    throw new Error('readAsset failed: ' + url);
  }

  // ---------- 检查更新（网页版始终随页面更新；如线上有更新更高版本则提示下载安卓包） ----------
  function checkUpdate(url, silent) {
    if (!window.fetch) return;
    fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + '_=' + Date.now()).then(function (r) { return r.json(); }).then(function (j) {
      if (!j) return;
      fire('updateChecked', { ok: true, hasNew: j.versionCode > VER_CODE });
      if (j.versionCode > VER_CODE) {
        if (!silent) {
          try {
            var go = window.confirm('发现新版本 v' + j.versionName + '（安卓安装包）\n\n' + (j.notes || '') + '\n\n是否打开下载页？');
            if (go && j.url) window.open(j.url, '_blank');
          } catch (e) {}
        }
      } else if (!silent) toast('已是最新版本（网页版随页面自动更新）', 1800);
    }).catch(function () { fire('updateChecked', { ok: false }); if (!silent) toast('检查更新失败：请检查网络', 1600); });
  }

  // ---------- 问书答案朗读（系统语音） ----------
  var plainSpeech = { on: false };
  function stopPlain() {
    plainSpeech.on = false;
    try { if (synth) synth.cancel(); } catch (e) {}
    fire('plainTtsState', { state: 'stopped' });
  }
  function speakPlain(text, rate) {
    text = String(text == null ? '' : text);
    if (!synth) { fire('plainTtsState', { state: 'error' }); return; }
    try { synth.cancel(); } catch (e) {}
    pickVoice();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    if (T.voice) { try { u.voice = T.voice; } catch (e) {} }
    u.rate = Math.max(0.5, Math.min(2, 1 + (+rate || 0) / 100)); u.pitch = 1; u.volume = 1;
    plainSpeech.on = true;
    u.onend = function () { if (plainSpeech.on) { plainSpeech.on = false; fire('plainTtsState', { state: 'done' }); } };
    u.onerror = function () { if (plainSpeech.on) { plainSpeech.on = false; fire('plainTtsState', { state: 'error' }); } };
    fire('plainTtsState', { state: 'speaking' });
    try { synth.speak(u); } catch (e) { plainSpeech.on = false; fire('plainTtsState', { state: 'error' }); }
  }

  // ---------- 语音输入：浏览器支持 Web Speech Recognition 时可用（Chrome / Edge；iOS Safari 不支持） ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function startVoiceInput(prompt, target) {
    if (!SR) {
      fire('voiceResult', { ok: false, target: target || '', error: '当前浏览器不支持语音识别：请点输入框，用键盘上的麦克风听写，或直接打字' });
      return;
    }
    try {
      var rec = new SR();
      rec.lang = 'zh-CN'; rec.interimResults = false; rec.maxAlternatives = 5;
      var done = false;
      rec.onresult = function (ev) {
        var rs = [];
        try { var res = ev.results[0]; for (var i = 0; i < res.length; i++) rs.push(res[i].transcript); } catch (e) {}
        done = true;
        fire('voiceResult', { ok: rs.length > 0, target: target || '', results: rs, error: rs.length ? '' : '没听清，请再说一次' });
      };
      rec.onerror = function (ev) {
        if (done) return; done = true;
        fire('voiceResult', { ok: false, target: target || '', cancelled: !!(ev && ev.error === 'aborted'), error: '语音识别失败，请用键盘听写或直接打字' });
      };
      rec.onend = function () { if (!done) { done = true; fire('voiceResult', { ok: false, target: target || '', cancelled: true }); } };
      rec.start();
    } catch (e) {
      fire('voiceResult', { ok: false, target: target || '', error: '语音识别启动失败，请直接打字' });
    }
  }

  // ---------- 经典摘录（原名“今日法语”；网页版：无本地定时推送，打开即见；设置项只读提示） ----------
  var dailyWebState = '{"web":true,"enabled":false,"times":[420,720,1140],"notifOn":true,"exact":true,"count":0}';
  var dailyApi = {
    getDailyLaunch: function () { return ''; },
    setDailyPush: function () { },
    getDailyPush: function () { return dailyWebState; },
    testDailyNotification: function () { toast('苹果版（网页版）不能定时推送通知；打开网页即可看到「经典摘录」', 2800); },
    openAppNotificationSettings: function () { toast('网页版无需设置通知权限', 2000); },
    pickTime: function (curMinutes, slot) {
      var h = Math.floor((+curMinutes || 0) / 60), m = (+curMinutes || 0) % 60;
      var def = ('0' + Math.min(23, Math.max(0, h))).slice(-2) + ':' + ('0' + Math.min(59, Math.max(0, m))).slice(-2);
      var s = window.prompt('输入' + (slot === 0 ? '早' : slot === 1 ? '午' : '晚') + '的推送时间（24 小时制，时:分）', def);
      if (!s) return;
      var mm = /^(\d{1,2})[:：](\d{1,2})$/.exec(String(s).trim());
      if (!mm) { toast('格式不对，请照 07:00 这样输入', 1800); return; }
      var hh = +mm[1], mi = +mm[2];
      if (hh > 23 || mi > 59) { toast('时间超出范围', 1600); return; }
      fire('dailyTimePicked', { slot: slot, minutes: hh * 60 + mi });
    }
  };

  var Android = {
    versionCode: function () { return VER_CODE; },
    versionName: function () { return VER_NAME; },
    readAsset: readAsset,
    fetchAsset: fetchAsset,
    hasAsset: function (path) { return Object.prototype.hasOwnProperty.call(MEM, flat(path)); },
    toast: function (m) { toast(m); },
    copyText: copyText,
    setSystemBarsColor: function () {},
    isIgnoringBatteryOptimizations: function () { return true; },
    requestIgnoreBatteryOptimization: function () {},
    openTtsSettings: function () { toast('苹果版使用手机系统语音；可在「设置 › 辅助功能 › 朗读内容」里更换声音', 2800); },
    openUrl: function (u) { try { window.open(u, '_blank'); } catch (e) {} },
    speakPlain: speakPlain, stopPlain: stopPlain, startVoiceInput: startVoiceInput,
    pickImage: function () { pickImageFile(function (d) { fire('bgImage', { data: d }); }); },
    pickDiaryImage: function () { pickImageFile(function (d) { fire('diaryImage', { data: d }); }); },
    saveDiaryImage: saveDiaryImage,
    setAsrLang: function () {},
    checkUpdate: checkUpdate
  };
  var k;
  for (k in ttsApi) Android[k] = ttsApi[k];
  for (k in audioApi) Android[k] = audioApi[k];
  for (k in dailyApi) Android[k] = dailyApi[k];
  window.Android = Android;

  // ---------- Service Worker（离线缓存） ----------
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        try { navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {}
      }, 800);
    });
  }
})();
