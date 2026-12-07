window.__mcNativeLoaded = true;
/* Мост для Android-приложения: уведомления через системные (WebView их не умеет). В браузере ничего не делает. */
(function () {
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  const LN = C.Plugins && C.Plugins.LocalNotifications;
  if (!LN) return;
  let perm = 'default', seq = 1;
  LN.checkPermissions().then((r) => { perm = r.display === 'granted' ? 'granted' : r.display === 'denied' ? 'denied' : 'default'; }).catch(() => {});
  function N(title, opts) {
    opts = opts || {};
    LN.schedule({ notifications: [{ id: (seq++) % 2147483000, title: String(title), body: String(opts.body || ''), extra: { chatId: (opts.data && opts.data.chatId) || null }, smallIcon: 'ic_stat_icon', schedule: { at: new Date(Date.now() + 200) } }] }).catch(() => {});
    this.close = () => {};
  }
  Object.defineProperty(N, 'permission', { get: () => perm });
  N.requestPermission = async () => { try { const r = await LN.requestPermissions(); perm = r.display === 'granted' ? 'granted' : 'denied'; } catch { perm = 'denied'; } return perm; };
  window.Notification = N;
  try { LN.addListener('localNotificationActionPerformed', (e) => { const id = e && e.notification && e.notification.extra && e.notification.extra.chatId; if (id && typeof openChat === 'function') { try { openChat(id); } catch { /* ignore */ } } }); } catch { /* ignore */ }
  // системная кнопка "назад": закрыть окно/чат, на главном экране - свернуть
  try {
    const A = C.Plugins.App;
    if (A) A.addListener('backButton', () => {
      const m = document.querySelectorAll('.modal'); if (m.length) return m[m.length - 1].remove();
      if (typeof S !== 'undefined' && S.active && typeof closeChat === 'function') return closeChat();
      A.minimizeApp && A.minimizeApp();
    });
  } catch { /* ignore */ }
})();

/* ---------- автообновление интерфейса (без переустановки APK) ---------- */
(function () {
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  let tries = 0;
  (function wait() { const CU = C.Plugins && C.Plugins.CapacitorUpdater; if (CU) return init(CU); if (++tries < 60) setTimeout(wait, 150); })();
  function init(CU) {
  // СРАЗУ сообщаем плагину, что интерфейс запустился: иначе через несколько секунд он откатит обновление и оно будет качаться по кругу
  try { CU.notifyAppReady(); } catch { /* ignore */ }
  const BASE = 'https://speeky-a0653.web.app';
  const num = (v) => String(v).split('.').reduce((a, x) => a * 1000 + (parseInt(x, 10) || 0), 0);
  const cur = () => { const m = document.querySelector('meta[name=ui-version]'); return m ? m.content : '0.0.0'; };
  let busy = false;
  const say = (t) => { try { if (typeof toast === 'function') toast(t); } catch { /* ignore */ } };
  async function apply(j, manual) {
    if (busy) return;
    if (manual) { try { localStorage.removeItem('mc_upd_try_' + j.version); } catch { /* ignore */ } }
    // защита от бесконечного скачивания: одну и ту же версию пробуем не больше 3 раз
    let tr = 0; const key = 'mc_upd_try_' + j.version;
    try { tr = +localStorage.getItem(key) || 0; } catch { /* ignore */ }
    if (tr >= 3) return;
    try { localStorage.setItem(key, String(tr + 1)); } catch { /* ignore */ }
    busy = true;
    try {
      say('Скачиваю обновление ' + j.version + '…');
      const b = await CU.download({ url: BASE + '/' + j.zip.replace(/^\//, ''), version: j.version, checksum: j.checksum || '' });
      if (manual) { try { await CU.next({ id: b.id }); } catch (e2) { try { await CU.next(b); } catch (e3) { /* ignore */ } } busy = false; say('Обновление скачано. Полностью закройте приложение и откройте снова, чтобы оно установилось'); return; }
      say('Обновление готово, перезапускаю…');
      setTimeout(() => CU.set(b), 1200);
    } catch (e) { busy = false; say('Не удалось обновить интерфейс'); }
  }
  window.__nativeUpdate = apply;
  async function check() {
    try {
      const r = await fetch(BASE + '/update/version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
      const j = await r.json(); if (num(j.version) > num(cur())) apply(j);
    } catch { /* нет сети */ }
  }
  setTimeout(check, 4000);
  try { const A = C.Plugins.App; if (A) A.addListener('appStateChange', (s) => { if (s && s.isActive) setTimeout(check, 1500); }); } catch { /* ignore */ }
  setInterval(check, 30 * 60 * 1000);
  }
})();

/* ---------- автообновление самого приложения (APK) ---------- */
(function () {
  const C = window.Capacitor, N = window.MCNative;
  if (!C || !C.isNativePlatform || !C.isNativePlatform() || !N) return;
  const BASE = 'https://speeky-a0653.web.app';
  const say = (t) => { try { if (typeof toast === 'function') toast(t); } catch { /* ignore */ } };
  let busy = false, tried = '', waitTimer = 0, askedOnce = false;
  window.__apkState = (s) => {
    if (s === 'ready') say('Новая версия скачана — подтвердите установку');
    else if (s === 'error') { busy = false; say('Не удалось скачать обновление приложения'); }
  };
  async function check() {
    if (busy) return;
    try {
      const r = await fetch(BASE + '/apk.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
      const j = await r.json(); if (!(j.versionCode > N.versionCode())) return;
      if (tried === String(j.versionCode)) return;
      if (!N.canInstall()) {
        tried = '';
        if (!waitTimer) {
          say('Разрешите MinoChat устанавливать обновления, затем вернитесь в приложение');
          if (!askedOnce) { askedOnce = true; setTimeout(() => N.allowInstall(), 1800); }
          waitTimer = setInterval(() => { try { if (N.canInstall()) { clearInterval(waitTimer); waitTimer = 0; check(); } } catch { /* ignore */ } }, 10000);
        }
        return;
      }
      if (waitTimer) { clearInterval(waitTimer); waitTimer = 0; }
      tried = String(j.versionCode); busy = true;
      say('Скачиваю новую версию приложения ' + (j.versionName || '') + '…');
      N.install(/^https:/.test(j.file || '') ? j.file : BASE + '/' + (j.file || 'MinoChat.apk'));
      setTimeout(() => { busy = false; }, 120000);
    } catch { /* нет сети */ }
  }
  window.mcApkCheck = async function () {
    try {
      const r = await fetch(BASE + '/apk.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return 'Не удалось проверить обновления приложения';
      const j = await r.json(), cur = N.versionCode();
      const nm = (c) => Math.floor(c / 10000) + '.' + (Math.floor(c / 100) % 100) + '.' + (c % 100);
      if (!(j.versionCode > cur)) return '✅ Установлена последняя версия приложения (' + nm(cur) + ')';
      tried = ''; busy = false;
      const ok = N.canInstall();
      check();
      return ok ? '⬇ Скачиваю версию ' + (j.versionName || nm(j.versionCode)) + '… потом подтвердите установку' : 'Вышла версия ' + (j.versionName || nm(j.versionCode)) + '. Разрешите установку из этого источника и вернитесь в приложение — скачивание начнётся само';
    } catch (e) { return 'Нет связи с сервером обновлений'; }
  };
  setTimeout(check, 7000);
  try { const A = C.Plugins.App; if (A) A.addListener('appStateChange', (s) => { if (s && s.isActive) setTimeout(check, 2000); }); } catch { /* ignore */ }
  setInterval(check, 30 * 60 * 1000);
})();

/* ---------- push (FCM): токен устройства и открытие из уведомления/звонка ---------- */
(function () {
  const C = window.Capacitor, P = window.MCPush;
  if (!C || !P) return;
  window.mcPushToken = function () { try { return P.token() || ''; } catch (e) { return ''; } };
  window.mcFullScreenOk = function () { try { return P.fullScreenOk(); } catch (e) { return true; } };
  window.mcAllowFullScreen = function () { try { P.allowFullScreen(); } catch (e) {} };
  window.mcClearCall = function () { try { P.clearCall(); } catch (e) {} };
  window.mcSetSecure = function (v) { try { P.setSecure(!!v); } catch (e) {} };
  function pull() {
    let s = ''; try { s = P.pending(); } catch (e) {}
    if (!s) return;
    let o; try { o = JSON.parse(s); } catch (e) { return; }
    if (typeof window.onMcPush === 'function') window.onMcPush(o); else window.__mcPending = o;
  }
  window.__mcPush = pull;
  setTimeout(pull, 1500);
  try { C.Plugins.App.addListener('resume', () => setTimeout(pull, 300)); } catch (e) {}
})();
