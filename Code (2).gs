/* =====================================================================
   KATAKILAS — toko ebook berbasis Google Apps Script
   Satu proyek Apps Script berisi dua file:
     • Code.gs   (file ini)  : server, database, email
     • Index.html            : tampilan toko + dashboard penjual
   Database : Google Sheets (spreadsheet tempat skrip ini dipasang)
   File     : Google Drive, folder "KataKilas Ebook" (privat) dan
              "KataKilas Gambar" (cover & preview, bisa dilihat publik)
   Email    : Gmail akunmu (MailApp)

   Pasang:
   1. Ekstensi → Apps Script. Tempel file ini ke Code.gs.
   2. Klik + → HTML, beri nama Index, tempel isi Index.html.
   3. Jalankan fungsi setup sekali, beri izin.
   4. Terapkan → Deployment baru → Aplikasi web,
      Jalankan sebagai: Saya, Akses: Siapa saja. URL /exec = alamat tokomu.

   Masuk dashboard: ketuk logo di bagian paling bawah toko 5 kali
   (atau buka URL-tokomu?p=dapur-katakilas), lalu isi kode akses
   "katakilas", username "owner", password "katakilas123".
   Segera ganti ketiganya di Pengaturan.
   Lupa? Jalankan fungsi resetAksesPenjual dari editor ini.
   ===================================================================== */

const SHEETS = {
  Produk:     ["id","no","pub","c","s","t","a","g","th","hal","pnb","bhs","usia","sts","d","price","r","fmts","img","infoimg","prev","ts","vol","tone"],
  Series:     ["name","d","img"],
  Pesanan:    ["id","ts","e","items","sub","disc","voucher","kode","total","st","paidAt","sent","manual","claim","note","dtok"],
  Unduhan:    ["tok","orderId","e","cnt","ts","exp"],
  Voucher:    ["kode","tipe","nilai","min","kuota","exp","aktif","ket","ts"],
  Klaim:      ["id","ts","e","pid","t","orderId","st"],
  Komentar:   ["id","ts","n","b","s","t","st","pin","src","sm"],
  Request:    ["id","ts","t","a","g","st"],
  Pengaturan: ["key","value"]
};
const JSONF = {fmts:1, prev:1, items:1, value:1, cnt:1};
const BOOLF = {pub:1, r:1, pin:1, manual:1, sm:1, aktif:1, claim:1};
const NUMF  = {id:1, no:1, vol:1, price:1, ts:1, kode:1, total:1, s:1, paidAt:1, sent:1, sub:1, disc:1, nilai:1, min:1, kuota:1, exp:1, pid:1};
const PRIVATE_SETTINGS = ["notifEmail", "secret"];
const DEF_USER = "owner", DEF_PASS = "katakilas123", DEF_DOOR = "dapur-katakilas", DEF_CODE = "katakilas";
const SESSION_DAYS = 30, SESSION_SHORT_H = 12;
const MAX_ATTACH = 18 * 1024 * 1024;     // total lampiran per email
const CHUNK = 4 * 1024 * 1024;           // potongan unduhan
const UP_CHUNK = 4 * 1024 * 1024;        // potongan unggahan (kelipatan 256 KB)

/* ---------- Setup ---------- */
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(name => sheet_(name));
  folder_("folder", "KataKilas Gambar");
  folder_("ebook", "KataKilas Ebook");
  MailApp.getRemainingDailyQuota();
  DriveApp.getRootFolder();
  ScriptApp.getOAuthToken();
  try { UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/about?fields=user", {headers: {Authorization: "Bearer " + ScriptApp.getOAuthToken()}, muteHttpExceptions: true}); } catch (e) {}
  const def = ss.getSheetByName("Sheet1") || ss.getSheetByName("Lembar1");
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  Logger.log("Setup selesai. Sekarang Terapkan → Deployment baru → Aplikasi web.");
}

function resetAksesPenjual() {
  const p = PropertiesService.getScriptProperties();
  p.deleteProperty("auth"); p.deleteProperty("code");
  p.getKeys().filter(k => k.indexOf("s_") === 0).forEach(k => p.deleteProperty(k));
  const S = getSettings_(); delete S.secret; putSettings_(S); bust_();
  Logger.log("Akses kembali ke bawaan: alamat #dapur-katakilas, kode katakilas, owner / katakilas123.");
}
function resetPasswordPenjual() { resetAksesPenjual(); }

/* ---------- Sheet helpers ---------- */
function sheet_(name) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(name);
  const cols = SHEETS[name];
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold");
    sh.setFrozenRows(1);
  } else {
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const miss = cols.filter(c => head.indexOf(c) < 0);
    if (miss.length) sh.getRange(1, head.length + 1, 1, miss.length).setValues([miss]).setFontWeight("bold");
  }
  return sh;
}
function head_(sh) { return sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String); }
function cast_(k, v) {
  if (v === "" || v === null || v === undefined) {
    if (JSONF[k]) return k === "value" ? null : (k === "cnt" ? {} : []);
    if (BOOLF[k]) return k === "pub" || k === "aktif";
    return "";
  }
  v = String(v);
  if (JSONF[k]) { try { return JSON.parse(v); } catch (e) { return k === "value" ? v : []; } }
  if (BOOLF[k]) return v === "true" || v === "TRUE" || v === "1";
  if (NUMF[k] && /^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}
function enc_(k, v) {
  if (v === undefined || v === null) return "";
  if (JSONF[k]) return JSON.stringify(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}
function readAll_(name) {
  const sh = sheet_(name), n = sh.getLastRow();
  if (n < 2) return [];
  const head = head_(sh), vals = sh.getRange(2, 1, n - 1, head.length).getDisplayValues();
  return vals.filter(r => r.some(x => x !== "")).map(r => {
    const o = {};
    head.forEach((h, i) => { if (h) o[h] = cast_(h, r[i]); });
    return o;
  });
}
function writeAll_(name, arr) {
  const sh = sheet_(name), head = head_(sh), n = sh.getLastRow();
  if (n > 1) sh.getRange(2, 1, n - 1, head.length).clearContent();
  if (!arr.length) return;
  const rows = arr.map(o => head.map(h => (SHEETS[name].indexOf(h) >= 0 ? enc_(h, o[h]) : "")));
  const rg = sh.getRange(2, 1, rows.length, head.length);
  rg.setNumberFormat("@");
  rg.setValues(rows);
}
function getSettings_() {
  const o = {};
  readAll_("Pengaturan").forEach(r => { if (r.key) o[r.key] = r.value; });
  return o;
}
function putSettings_(obj) { writeAll_("Pengaturan", Object.keys(obj).map(k => ({key: k, value: obj[k]}))); }
function seriesObj_() {
  const m = {};
  readAll_("Series").forEach(r => { if (r.name) m[r.name] = {d: r.d || "", img: r.img || ""}; });
  return m;
}
function putSeries_(m) {
  writeAll_("Series", Object.keys(m || {}).map(n => ({name: n, d: (m[n] || {}).d || "", img: (m[n] || {}).img || ""})));
}

/* ---------- HTTP ---------- */
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function storeUrl_() { try { return ScriptApp.getService().getUrl() || ""; } catch (e) { return ""; } }

/* Membuka URL /exec menampilkan toko. ?p=halaman membuka halaman tertentu,
   misalnya ?p=katalog, ?p=buku/15, ?p=unduh/<kode>, atau ?p=<alamat rahasia>. */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.a === "pub") {
    try { return out_({ok: true, ...pub_()}); } catch (err) { return out_({ok: false, err: String(err && err.message || err)}); }
  }
  const page = String(p.p || "").replace(/[^\w\-\/%. ]/g, "").slice(0, 200);
  const boot = JSON.stringify({url: storeUrl_(), page}).replace(/</g, "\\u003c");
  const html = HtmlService.createHtmlOutputFromFile("Index").getContent().replace("/*KK_BOOT*/null", boot);
  return HtmlService.createHtmlOutput(html)
    .setTitle("KataKilas Ebook Terjemahan")
    .addMetaTag("viewport", "width=device-width, initial-scale=1, viewport-fit=cover")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* Dipanggil dari halaman toko lewat google.script.run */
function api(json) {
  let d = {};
  try { d = JSON.parse(json || "{}"); } catch (err) { return JSON.stringify({ok: false, err: "Data tidak valid"}); }
  return JSON.stringify(handle_(d));
}
function pubData() {
  try { return JSON.stringify({ok: true, ...pub_()}); } catch (err) { return JSON.stringify({ok: false, err: String(err && err.message || err)}); }
}

/* Tetap bisa dipakai dari website luar (Vercel/Netlify) lewat config.js */
function doPost(e) {
  let d = {};
  try { d = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { return out_({ok: false, err: "Data tidak valid"}); }
  return out_(handle_(d));
}
function handle_(d) {
  try {
    const fn = PUBLIC[d.a] || (ADMIN[d.a] && (session_(d.tok) ? ADMIN[d.a] : null));
    if (!fn) return {ok: false, err: ADMIN[d.a] ? "AUTH" : "Aksi tidak dikenal"};
    return {ok: true, ...(fn(d) || {})};
  } catch (err) {
    return {ok: false, err: String(err && err.message || err)};
  }
}

function lock_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(25000);
  try { return fn(); } finally { l.releaseLock(); }
}
function bust_() { try { CacheService.getScriptCache().remove("pub"); } catch (e) {} }
function hex_(bytes) { return bytes.map(b => ((b + 256) % 256).toString(16).padStart(2, "0")).join(""); }
function sha_(s) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
function rnd_() { return Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "").slice(0, 8); }

/* ---------- Data publik ---------- */
function pubFmts_(fmts) { return (fmts || []).map(f => ({k: f.k, size: f.size || ""})); }
function pub_() {
  const c = CacheService.getScriptCache(), hit = c.get("pub");
  if (hit) return JSON.parse(hit);
  const s = getSettings_();
  const door = String(s.secret || DEF_DOOR);
  PRIVATE_SETTINGS.forEach(k => delete s[k]);
  s.doorH = sha_(door);
  s.hasVoucher = readAll_("Voucher").some(v => v.aktif !== false && (!v.exp || v.exp > Date.now()));
  const data = {
    products: readAll_("Produk").filter(p => p.pub !== false).map(p => ({...p, fmts: pubFmts_(p.fmts)})),
    seriesMeta: seriesObj_(),
    settings: s,
    reviews: readAll_("Komentar").filter(r => r.st === "show"),
    at: Date.now()
  };
  const j = JSON.stringify(data);
  if (j.length < 95000) { try { c.put("pub", j, 300); } catch (e) {} }
  return data;
}

/* ---------- Login ---------- */
function hash_(pw, salt) { return sha_(salt + "|" + pw); }
function auth_() { const v = PropertiesService.getScriptProperties().getProperty("auth"); return v ? JSON.parse(v) : null; }
function code_() { const v = PropertiesService.getScriptProperties().getProperty("code"); return v ? JSON.parse(v) : null; }
function session_(tok) {
  if (!tok || !/^[\w-]{20,}$/.test(String(tok))) return false;
  const p = PropertiesService.getScriptProperties(), v = p.getProperty("s_" + tok);
  if (!v) return false;
  if (Date.now() > Number(v)) { p.deleteProperty("s_" + tok); return false; }
  return true;
}
function checkPw_(u, pw) {
  const a = auth_();
  return a ? (u === a.u && hash_(pw, a.salt) === a.h) : (u === DEF_USER && pw === DEF_PASS);
}
function checkCode_(code) {
  const c = code_();
  return c ? hash_(String(code), c.salt) === c.h : String(code) === DEF_CODE;
}

/* ---------- Drive ---------- */
function folder_(key, name) {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty(key);
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder(name);
  p.setProperty(key, f.getId());
  return f;
}
function saveImage_(dataUrl, name) {
  const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(String(dataUrl || ""));
  if (!m) throw new Error("Gambar tidak valid");
  const ext = m[1].split("/")[1].replace("jpeg", "jpg");
  const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], (name || "gambar") + "-" + Date.now() + "." + ext);
  const file = folder_("folder", "KataKilas Gambar").createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return "https://lh3.googleusercontent.com/d/" + file.getId();
}
function driveId_(link) {
  const s = String(link || "");
  const m = /\/d\/([\w-]{20,})/.exec(s) || /[?&]id=([\w-]{20,})/.exec(s);
  return m ? m[1] : "";
}
function fmtFile_(f) { return f ? (f.fid || driveId_(f.f)) : ""; }

/* ---------- Harga, diskon, voucher ---------- */
function price_(rawItems, code, prods, orders, S) {
  const live = prods.filter(p => p.pub !== false);
  const items = (rawItems || []).map(x => {
    const p = live.find(q => String(q.id) === String(x.id));
    if (!p) return null;
    const fm = (x.fm || []).filter(k => (p.fmts || []).some(f => f.k === k));
    return fm.length ? {id: p.id, t: p.t, fm, p: Number(p.price) || 0, s: p.c === "series" ? p.s : ""} : null;
  }).filter(Boolean);
  const sub = items.reduce((a, i) => a + i.p, 0);
  // Diskon beli lengkap satu series
  let sdisc = 0; const bundles = [];
  const pct = Number(S.seriesDisc) || 0;
  if (pct > 0) {
    const names = {};
    items.forEach(i => { if (i.s) names[i.s] = 1; });
    Object.keys(names).forEach(n => {
      const vols = live.filter(p => p.c === "series" && p.s === n);
      if (vols.length >= 2 && vols.every(v => items.some(i => String(i.id) === String(v.id)))) {
        const sum = items.filter(i => i.s === n).reduce((a, i) => a + i.p, 0);
        const d = Math.round(sum * pct / 100);
        sdisc += d; bundles.push({s: n, d});
      }
    });
  }
  // Voucher
  let vdisc = 0, vmsg = "", vcode = "";
  code = String(code || "").trim().toUpperCase();
  if (code) {
    const v = readAll_("Voucher").find(x => String(x.kode).toUpperCase() === code);
    const used = v ? orders.filter(o => String(o.voucher || "").toUpperCase() === code && o.st !== "BATAL").length : 0;
    const base = sub - sdisc;
    if (!v || v.aktif === false) vmsg = "Kode voucher tidak ditemukan";
    else if (v.exp && Date.now() > Number(v.exp)) vmsg = "Kode voucher sudah kedaluwarsa";
    else if (v.kuota && used >= Number(v.kuota)) vmsg = "Kuota voucher sudah habis";
    else if (v.min && sub < Number(v.min)) vmsg = "Minimal belanja " + rp_(v.min) + " untuk voucher ini";
    else {
      vdisc = v.tipe === "persen" ? Math.round(base * Math.min(100, Number(v.nilai) || 0) / 100) : Math.min(base, Number(v.nilai) || 0);
      vcode = String(v.kode).toUpperCase();
      vmsg = "Voucher " + vcode + " dipakai" + (v.ket ? " · " + v.ket : "");
    }
  }
  return {items, sub, sdisc, bundles, vdisc, vcode, vmsg, total: Math.max(0, sub - sdisc - vdisc)};
}

/* ---------- Unduhan ---------- */
function dlRow_(o) {
  const all = readAll_("Unduhan");
  let r = o.dtok && all.find(x => x.tok === o.dtok);
  if (r) return r;
  const S = getSettings_(), days = S.dlDays === undefined ? 30 : Number(S.dlDays) || 0;
  r = {tok: rnd_(), orderId: o.id, e: o.e, cnt: {}, ts: Date.now(), exp: days ? Date.now() + days * 864e5 : 0};
  all.unshift(r); writeAll_("Unduhan", all);
  const orders = readAll_("Pesanan"), x = orders.find(y => y.id === o.id);
  if (x) { x.dtok = r.tok; writeAll_("Pesanan", orders); }
  o.dtok = r.tok;
  return r;
}
function dlLink_(tok) {
  let u = String(getSettings_().storeUrl || "");
  if (!u || /script\.google(usercontent)?\.com|\/exec(\?|#|$)/.test(u)) {
    u = storeUrl_() || u;
    return u ? u.replace(/[?#].*$/, "") + "?p=unduh/" + tok : "";
  }
  return u.replace(/#.*$/, "") + "#unduh/" + tok;
}

/* ---------- Email ---------- */
function escH_(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function rp_(n) { return "Rp" + Number(n || 0).toLocaleString("id-ID"); }

function sendFiles_(o) {
  const prods = readAll_("Produk"), byId = {};
  prods.forEach(p => byId[String(p.id)] = p);
  const S = getSettings_(), attachOn = S.attach !== false;
  const rows = [], atts = [], missing = [];
  let size = 0;
  (o.items || []).forEach(it => {
    const p = byId[String(it.id)];
    (it.fm || []).forEach(k => {
      const f = p && (p.fmts || []).find(x => x.k === k);
      const fid = fmtFile_(f);
      if (!fid) { missing.push(it.t + " (" + k + ")"); return; }
      let attached = false;
      if (attachOn) {
        try {
          const file = DriveApp.getFileById(fid), sz = file.getSize();
          if (size + sz <= MAX_ATTACH) { const b = file.getBlob(); b.setName(f.name || file.getName()); atts.push(b); size += sz; attached = true; }
        } catch (e) {}
      }
      rows.push({t: it.t, k, attached});
    });
  });
  if (!rows.length) throw new Error("File belum diunggah untuk: " + missing.join(", "));
  const dl = lock_(() => dlRow_(o)), link = dlLink_(dl.tok);
  const html =
    '<div style="font-family:Arial,sans-serif;max-width:560px;color:#191919">' +
    '<h2 style="margin:0 0 6px;font-weight:600">' + (o.claim ? "Ini versi terbaru ebook-mu" : "Terima kasih sudah membeli di KataKilas!") + '</h2>' +
    '<p style="color:#555">Pesanan <b>' + escH_(o.id) + '</b>' + (o.total ? " (" + rp_(o.total) + ")" : "") + ' sudah siap. Ini daftar file-mu:</p>' +
    '<table style="border-collapse:collapse;width:100%;margin:10px 0">' +
    rows.map(r => '<tr><td style="padding:9px 0;border-bottom:1px solid #ececea"><b>' + escH_(r.t) + '</b></td><td style="padding:9px 0;border-bottom:1px solid #ececea;text-align:right;color:#7c7c79;font-size:13px">' +
      escH_(r.k) + (r.attached ? " · terlampir" : "") + '</td></tr>').join("") + '</table>' +
    (link ? '<p style="margin:18px 0"><a href="' + escH_(link) + '" style="background:#191919;color:#fff;padding:11px 20px;border-radius:99px;text-decoration:none;font-size:14px">Buka halaman unduhan</a></p>' +
      '<p style="color:#7c7c79;font-size:12.5px">Tiap file bisa diunduh sampai ' + (S.dlMax || 5) + ' kali' + (dl.exp ? ", link berlaku sampai " + Utilities.formatDate(new Date(dl.exp), "Asia/Jakarta", "d MMM yyyy") : "") + '.</p>' : "") +
    (missing.length ? '<p style="color:#8a2f1d">Menyusul: ' + escH_(missing.join(", ")) + '</p>' : "") +
    '<p style="color:#7c7c79;font-size:13px">Simpan email ini ya. Ada kendala? Balas saja email ini.</p>' +
    '<p style="font-weight:600">KataKilas · Ebook terjemahan berbahasa Indonesia</p></div>';
  MailApp.sendEmail({to: o.e, subject: (o.claim ? "Versi terbaru · " : "File ebook pesanan ") + o.id + " · KataKilas", htmlBody: html, name: "KataKilas", attachments: atts, replyTo: S.notifEmail || undefined});
  return {sent: Date.now(), warn: missing.length ? "Belum ada file untuk: " + missing.join(", ") : ""};
}
function markSent_(id, ts) {
  lock_(() => { const all = readAll_("Pesanan"), x = all.find(o => o.id === id); if (x) { x.sent = ts; writeAll_("Pesanan", all); } });
}
function notifyOwner_(subject, html) {
  const to = getSettings_().notifEmail;
  if (!to) return;
  try { MailApp.sendEmail({to, subject, htmlBody: html, name: "KataKilas Toko"}); } catch (e) {}
}

/* ---------- Aksi pembeli ---------- */
const okEmail_ = e => /^\S+@\S+\.\S+$/.test(String(e || ""));
function rate_(key, max) {
  const c = CacheService.getScriptCache(), n = Number(c.get(key) || 0);
  if (n >= max) throw new Error("Terlalu banyak permintaan. Coba lagi sebentar lagi.");
  c.put(key, String(n + 1), 60);
}
function newId_(pre) { return (pre || "KK") + "-" + Date.now().toString(36).toUpperCase().slice(-6) + Math.floor(Math.random() * 36).toString(36).toUpperCase(); }
function pubOrder_(o) { return {id: o.id, ts: o.ts, e: o.e, items: o.items, sub: o.sub, disc: o.disc, voucher: o.voucher, kode: o.kode, total: o.total, st: o.st, sent: o.sent}; }
function findBuyerOrder_(orders, id, e) {
  const o = orders.find(x => String(x.id).toUpperCase() === String(id || "").trim().toUpperCase() && String(x.e).toLowerCase() === String(e || "").trim().toLowerCase());
  if (!o) throw new Error("Pesanan tidak ditemukan. Cek lagi nomor pesanan dan email-nya.");
  return o;
}

const PUBLIC = {
  quote(d) {
    const S = getSettings_(), r = price_(d.items, d.code, readAll_("Produk"), readAll_("Pesanan"), S);
    return {sub: r.sub, sdisc: r.sdisc, bundles: r.bundles, vdisc: r.vdisc, vcode: r.vcode, vmsg: r.vmsg, total: r.total};
  },
  createOrder(d) {
    const e = String(d.e || "").trim();
    if (!okEmail_(e)) throw new Error("Email tidak valid");
    rate_("ord", 40);
    const o = lock_(() => {
      const S = getSettings_(), orders = readAll_("Pesanan");
      const r = price_(d.items, d.code, readAll_("Produk"), orders, S);
      if (!r.items.length) throw new Error("Keranjang kosong atau judul sudah tidak tersedia");
      if (d.code && !r.vcode) throw new Error(r.vmsg);
      const kode = 0; // tanpa kode unik: pembeli membayar persis sesuai total
      const o = {id: newId_(), ts: Date.now(), e, items: r.items.map(i => ({id: i.id, t: i.t, fm: i.fm, p: i.p})), sub: r.sub, disc: r.sdisc + r.vdisc, voucher: r.vcode, kode, total: r.total + kode, st: r.total + kode === 0 ? "LUNAS" : "BARU"};
      orders.unshift(o); writeAll_("Pesanan", orders);
      return o;
    });
    if (o.st === "LUNAS") { try { const m = sendFiles_(o); markSent_(o.id, m.sent); o.sent = m.sent; } catch (err) {} }
    return {order: pubOrder_(o)};
  },
  confirmPaid(d) {
    const res = lock_(() => {
      const orders = readAll_("Pesanan"), o = findBuyerOrder_(orders, d.id, d.e);
      if (o.st === "BARU") { o.st = "MENUNGGU"; o.paidAt = Date.now(); writeAll_("Pesanan", orders); }
      return o;
    });
    notifyOwner_("Pembayaran masuk? " + res.id + " · " + rp_(res.total),
      "<p>Pembeli <b>" + escH_(res.e) + "</b> bilang sudah bayar <b>" + rp_(res.total) + "</b>.</p><p>" +
      res.items.map(i => escH_(i.t) + " (" + escH_(i.fm.join(", ")) + ")").join("<br>") +
      "</p><p>Cek mutasi QRIS-mu, lalu ubah status pesanan jadi <b>Lunas</b> di dashboard supaya file terkirim otomatis.</p>");
    return {order: pubOrder_(res)};
  },
  track(d) {
    rate_("trk", 30);
    const o = findBuyerOrder_(readAll_("Pesanan"), d.id, d.e);
    return {order: pubOrder_(o), dtok: o.st === "LUNAS" && o.dtok ? o.dtok : ""};
  },
  resendMine(d) {
    rate_("rsm", 10);
    const o = findBuyerOrder_(readAll_("Pesanan"), d.id, d.e);
    if (o.st !== "LUNAS") throw new Error("Pesanan ini belum lunas");
    if (o.sent && Date.now() - Number(o.sent) < 10 * 60000) throw new Error("File baru saja dikirim. Cek folder Spam/Promosi, atau coba lagi 10 menit lagi.");
    const m = sendFiles_(o); markSent_(o.id, m.sent);
    return {};
  },
  dlInfo(d) {
    const r = readAll_("Unduhan").find(x => x.tok === String(d.tok || ""));
    if (!r) throw new Error("Link unduhan tidak valid");
    if (r.exp && Date.now() > Number(r.exp)) throw new Error("Link unduhan sudah kedaluwarsa. Hubungi penjual untuk link baru.");
    const o = readAll_("Pesanan").find(x => x.id === r.orderId);
    if (!o || o.st !== "LUNAS") throw new Error("Pesanan ini belum lunas");
    const S = getSettings_(), max = Number(S.dlMax) || 5, prods = readAll_("Produk");
    return {
      order: {id: o.id, e: o.e.replace(/^(.).*?(.)?@/, (m, a, b) => a + "•••" + (b || "") + "@"), claim: !!o.claim}, exp: r.exp, max,
      items: o.items.map(it => {
        const p = prods.find(x => String(x.id) === String(it.id)) || {};
        return {id: it.id, t: it.t, img: p.img || "", fmts: it.fm.map(k => {
          const f = (p.fmts || []).find(x => x.k === k) || {};
          return {k, name: f.name || "", size: f.size || "", ok: !!fmtFile_(f), left: max - (Number((r.cnt || {})[it.id + "|" + k]) || 0)};
        })};
      })
    };
  },
  dlChunk(d) {
    const tok = String(d.tok || ""), key = d.pid + "|" + d.k, i = Number(d.i) || 0;
    const info = lock_(() => {
      const all = readAll_("Unduhan"), r = all.find(x => x.tok === tok);
      if (!r) throw new Error("Link unduhan tidak valid");
      if (r.exp && Date.now() > Number(r.exp)) throw new Error("Link unduhan sudah kedaluwarsa");
      const o = readAll_("Pesanan").find(x => x.id === r.orderId);
      if (!o || o.st !== "LUNAS") throw new Error("Pesanan ini belum lunas");
      const it = o.items.find(x => String(x.id) === String(d.pid));
      if (!it || it.fm.indexOf(d.k) < 0) throw new Error("File ini tidak ada di pesananmu");
      const p = readAll_("Produk").find(x => String(x.id) === String(d.pid));
      const f = p && (p.fmts || []).find(x => x.k === d.k), fid = fmtFile_(f);
      if (!fid) throw new Error("File belum tersedia. Hubungi penjual.");
      const max = Number(getSettings_().dlMax) || 5;
      r.cnt = r.cnt || {};
      if (i === 0) {
        if ((Number(r.cnt[key]) || 0) >= max) throw new Error("Batas unduhan file ini sudah habis. Hubungi penjual.");
        r.cnt[key] = (Number(r.cnt[key]) || 0) + 1; writeAll_("Unduhan", all);
      }
      return {fid, name: (f.name || (it.t + " (" + d.k + ")")), t: it.t};
    });
    const file = DriveApp.getFileById(info.fid), blob = file.getBlob(), bytes = blob.getBytes();
    const n = Math.max(1, Math.ceil(bytes.length / CHUNK));
    const part = bytes.slice(i * CHUNK, (i + 1) * CHUNK);
    return {b64: Utilities.base64Encode(part), n, i, size: bytes.length, mime: blob.getContentType() || "application/octet-stream", name: info.name || file.getName()};
  },
  claim(d) {
    const e = String(d.e || "").trim().toLowerCase();
    if (!okEmail_(e)) throw new Error("Email tidak valid");
    rate_("clm", 10);
    const prods = readAll_("Produk"), p = prods.find(x => String(x.id) === String(d.pid) && x.pub !== false);
    if (!p) throw new Error("Judul tidak ditemukan");
    if (!p.r) throw new Error("Judul ini belum punya versi terjemahan ulang");
    const orders = readAll_("Pesanan");
    const bought = orders.some(o => o.st === "LUNAS" && !o.claim && String(o.e).toLowerCase() === e &&
      (o.items || []).some(i => String(i.id) === String(p.id) || String(i.t).trim().toLowerCase() === String(p.t).trim().toLowerCase()));
    if (!bought) throw new Error("Email ini belum tercatat pernah membeli judul ini. Pakai email yang sama saat membeli, atau hubungi penjual.");
    const kl = readAll_("Klaim");
    if (kl.some(k => k.e === e && String(k.pid) === String(p.id) && Date.now() - Number(k.ts) < 864e5)) throw new Error("Judul ini sudah kamu klaim hari ini. Cek email (termasuk folder Spam).");
    const o = lock_(() => {
      const all = readAll_("Pesanan");
      const o = {id: newId_("KLAIM"), ts: Date.now(), e, items: [{id: p.id, t: p.t, fm: (p.fmts || []).filter(f => fmtFile_(f)).map(f => f.k), p: 0}], sub: 0, disc: 0, kode: 0, total: 0, st: "LUNAS", claim: true, note: "Klaim terjemahan ulang"};
      if (!o.items[0].fm.length) throw new Error("File versi terbaru belum diunggah penjual. Coba lagi nanti.");
      all.unshift(o); writeAll_("Pesanan", all);
      return o;
    });
    const m = sendFiles_(o); markSent_(o.id, m.sent);
    lock_(() => { const k = readAll_("Klaim"); k.unshift({id: Date.now(), ts: Date.now(), e, pid: p.id, t: p.t, orderId: o.id, st: "terkirim"}); writeAll_("Klaim", k); });
    return {orderId: o.id};
  },
  addReview(d) {
    if (d.hp) return {st: "pending"};
    const n = String(d.n || "").trim().slice(0, 40), t = String(d.t || "").trim().slice(0, 600);
    if (!n || t.length < 5) throw new Error("Nama dan pesan wajib diisi");
    rate_("rv", 15);
    return lock_(() => {
      const S = getSettings_(), st = S.autoApprove ? "show" : "pending";
      const all = readAll_("Komentar");
      all.unshift({id: Date.now(), ts: Date.now(), n, t, b: String(d.b || "").slice(0, 120), s: Math.max(1, Math.min(5, Number(d.s) || 5)), st, src: "buyer"});
      writeAll_("Komentar", all);
      if (st === "show") bust_();
      return {st};
    });
  },
  addRequest(d) {
    const t = String(d.t || "").trim().slice(0, 150);
    if (!t) throw new Error("Judul wajib diisi");
    rate_("rq", 20);
    return lock_(() => {
      const all = readAll_("Request");
      all.unshift({id: Date.now(), ts: Date.now(), t, a: String(d.au || "").slice(0, 100), g: String(d.g || "").slice(0, 60), st: "baru"});
      writeAll_("Request", all);
      return {};
    });
  },
  login(d) {
    const c = CacheService.getScriptCache(), fails = Number(c.get("lf") || 0);
    if (fails >= 8) throw new Error("Terlalu banyak percobaan. Coba lagi dalam 5 menit.");
    const door = String(getSettings_().secret || DEF_DOOR);
    // Halaman masuk bisa dibuka lewat alamat rahasia atau ketuk logo 5x; yang menentukan tetap kode akses + username + password
    if (!checkCode_(d.code || "") || !checkPw_(String(d.u || "").trim(), String(d.p || ""))) {
      c.put("lf", String(fails + 1), 300);
      throw new Error("Kode akses, username, atau password salah");
    }
    c.remove("lf");
    const p = PropertiesService.getScriptProperties(), now = Date.now();
    Object.entries(p.getProperties()).forEach(([k, v]) => { if (k.indexOf("s_") === 0 && Number(v) < now) p.deleteProperty(k); });
    const tok = rnd_() + rnd_();
    p.setProperty("s_" + tok, String(now + (d.rem ? SESSION_DAYS * 864e5 : SESSION_SHORT_H * 36e5)));
    return {tok, u: (auth_() || {u: DEF_USER}).u};
  }
};

/* ---------- Aksi penjual (butuh login) ---------- */
function findOrder_(orders, id) { const o = orders.find(x => x.id === id); if (!o) throw new Error("Pesanan tidak ditemukan"); return o; }
function expireOld_() {
  lock_(() => {
    const orders = readAll_("Pesanan"), lim = Date.now() - 2 * 864e5;
    let n = 0;
    orders.forEach(o => { if (o.st === "BARU" && Number(o.ts) < lim) { o.st = "BATAL"; o.note = (o.note ? o.note + " · " : "") + "Otomatis batal: tidak dibayar 2 hari"; n++; } });
    if (n) writeAll_("Pesanan", orders);
  });
}
function upSession_(id, v) {
  const c = CacheService.getScriptCache();
  if (v === undefined) { const x = c.get("up_" + id); return x ? JSON.parse(x) : null; }
  c.put("up_" + id, JSON.stringify(v), 21600);
}

const ADMIN = {
  logout(d) { PropertiesService.getScriptProperties().deleteProperty("s_" + d.tok); return {}; },
  adminData() {
    expireOld_();
    return {
      products: readAll_("Produk"), seriesMeta: seriesObj_(), settings: getSettings_(),
      orders: readAll_("Pesanan"), reviews: readAll_("Komentar"), reqs: readAll_("Request"),
      vouchers: readAll_("Voucher"), claims: readAll_("Klaim"),
      downloads: readAll_("Unduhan").map(r => ({tok: r.tok, orderId: r.orderId, cnt: r.cnt, exp: r.exp})),
      user: (auth_() || {u: DEF_USER}).u, defPw: !auth_(), defCode: !code_(), quota: MailApp.getRemainingDailyQuota()
    };
  },
  upload(d) { return {url: saveImage_(d.data, d.name)}; },

  /* Unggah file ebook ke Drive (privat), dipotong-potong supaya file besar tetap bisa */
  upStart(d) {
    const name = String(d.name || "ebook").slice(0, 180), mime = String(d.mime || "application/octet-stream"), size = Number(d.size) || 0;
    if (!size) throw new Error("File kosong");
    if (size > 300 * 1024 * 1024) throw new Error("File terlalu besar (maksimal 300 MB)");
    const folder = folder_("ebook", "KataKilas Ebook");
    const res = UrlFetchApp.fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size", {
      method: "post", contentType: "application/json; charset=UTF-8",
      headers: {Authorization: "Bearer " + ScriptApp.getOAuthToken(), "X-Upload-Content-Type": mime, "X-Upload-Content-Length": String(size)},
      payload: JSON.stringify({name, parents: [folder.getId()]}), muteHttpExceptions: true
    });
    const loc = (res.getHeaders() || {}).Location || (res.getHeaders() || {}).location;
    if (res.getResponseCode() >= 300 || !loc) throw new Error("Gagal memulai unggahan (" + res.getResponseCode() + ")");
    const id = rnd_();
    upSession_(id, {loc, size, name, mime});
    return {upId: id, chunk: UP_CHUNK};
  },
  upChunk(d) {
    const s = upSession_(String(d.upId || ""));
    if (!s) throw new Error("Sesi unggahan habis. Ulangi unggah file.");
    const bytes = Utilities.base64Decode(String(d.b64 || "")), start = Number(d.start) || 0, end = start + bytes.length - 1;
    const res = UrlFetchApp.fetch(s.loc, {method: "put", contentType: s.mime, payload: bytes, headers: {"Content-Range": "bytes " + start + "-" + end + "/" + s.size}, muteHttpExceptions: true});
    const code = res.getResponseCode();
    if (code === 308) return {done: false, next: end + 1};
    if (code === 200 || code === 201) {
      const j = JSON.parse(res.getContentText() || "{}");
      return {done: true, fid: j.id, name: s.name, size: s.size};
    }
    throw new Error("Gagal mengunggah potongan file (" + code + ")");
  },
  /* Cadangan: unggah sekali jalan untuk file kecil */
  upOne(d) {
    const bytes = Utilities.base64Decode(String(d.b64 || ""));
    const f = folder_("ebook", "KataKilas Ebook").createFile(Utilities.newBlob(bytes, String(d.mime || "application/octet-stream"), String(d.name || "ebook")));
    return {fid: f.getId(), name: d.name, size: bytes.length};
  },
  fileInfo(d) {
    const f = DriveApp.getFileById(String(d.fid));
    return {name: f.getName(), size: f.getSize()};
  },

  saveCatalog(d) {
    return lock_(() => {
      if (!Array.isArray(d.products)) throw new Error("Data judul tidak valid");
      writeAll_("Produk", d.products);
      putSeries_(d.seriesMeta || {});
      putSettings_(d.settings || {});
      bust_();
      return {at: Date.now()};
    });
  },
  saveVouchers(d) {
    return lock_(() => {
      const list = (d.vouchers || []).map(v => ({...v, kode: String(v.kode || "").trim().toUpperCase()})).filter(v => v.kode);
      const seen = {};
      list.forEach(v => { if (seen[v.kode]) throw new Error("Kode voucher dobel: " + v.kode); seen[v.kode] = 1; });
      writeAll_("Voucher", list); bust_();
      return {vouchers: list};
    });
  },
  setOrder(d) {
    const o = lock_(() => {
      const orders = readAll_("Pesanan"), o = findOrder_(orders, d.id);
      if (d.st) o.st = d.st;
      if (d.note !== undefined) o.note = String(d.note).slice(0, 500);
      writeAll_("Pesanan", orders); return o;
    });
    let mail = null, mailErr = "";
    if (o.st === "LUNAS" && !o.sent && d.st && d.send !== false) {
      try { mail = sendFiles_(o); markSent_(o.id, mail.sent); o.sent = mail.sent; } catch (e) { mailErr = String(e.message || e); }
    }
    return {order: o, mail, mailErr};
  },
  resend(d) {
    const o = findOrder_(readAll_("Pesanan"), d.id);
    const mail = sendFiles_(o); markSent_(o.id, mail.sent); o.sent = mail.sent;
    return {order: readAll_("Pesanan").find(x => x.id === o.id) || o, mail};
  },
  resetDl(d) {
    return lock_(() => {
      const all = readAll_("Unduhan"), r = all.find(x => x.orderId === d.id);
      if (!r) throw new Error("Pesanan ini belum punya link unduhan");
      const S = getSettings_(), days = S.dlDays === undefined ? 30 : Number(S.dlDays) || 0;
      r.cnt = {}; r.exp = days ? Date.now() + days * 864e5 : 0;
      writeAll_("Unduhan", all);
      return {download: {tok: r.tok, orderId: r.orderId, cnt: r.cnt, exp: r.exp}};
    });
  },
  delOrder(d) { return lock_(() => { writeAll_("Pesanan", readAll_("Pesanan").filter(o => o.id !== d.id)); return {}; }); },
  addOrder(d) {
    const e = String(d.e || "").trim();
    if (!okEmail_(e)) throw new Error("Email tidak valid");
    const o = lock_(() => {
      const prods = readAll_("Produk");
      const items = (d.ids || []).map(i => prods.find(p => String(p.id) === String(i))).filter(Boolean)
        .map(p => ({id: p.id, t: p.t, fm: (p.fmts || []).map(f => f.k), p: Number(p.price) || 0}));
      if (!items.length) throw new Error("Pilih minimal satu judul");
      const sub = items.reduce((a, i) => a + i.p, 0);
      const o = {id: newId_(), ts: Date.now(), e, items, sub, disc: 0, kode: 0, total: sub, st: d.st || "LUNAS", manual: true, note: String(d.note || "")};
      const all = readAll_("Pesanan"); all.unshift(o); writeAll_("Pesanan", all);
      return o;
    });
    let mail = null, mailErr = "";
    if (o.st === "LUNAS" && d.send) {
      try { mail = sendFiles_(o); markSent_(o.id, mail.sent); o.sent = mail.sent; } catch (err) { mailErr = String(err.message || err); }
    }
    return {order: o, mail, mailErr};
  },
  setReview(d) {
    return lock_(() => {
      const all = readAll_("Komentar"), r = all.find(x => String(x.id) === String(d.id));
      if (!r) throw new Error("Komentar tidak ditemukan");
      if (d.st) { r.st = d.st; if (r.st !== "show") r.pin = false; }
      if (d.pin !== undefined) r.pin = !!d.pin;
      writeAll_("Komentar", all); bust_(); return {review: r};
    });
  },
  delReview(d) { return lock_(() => { writeAll_("Komentar", readAll_("Komentar").filter(r => String(r.id) !== String(d.id))); bust_(); return {}; }); },
  ownerReview(d) {
    return lock_(() => {
      const r = {id: Date.now(), ts: Date.now(), n: String(d.n || "").slice(0, 40), t: String(d.t || "").slice(0, 600), b: String(d.b || "").slice(0, 120), s: Number(d.s) || 5, st: "show", src: "owner"};
      if (!r.n || !r.t) throw new Error("Nama dan komentar wajib diisi");
      const all = readAll_("Komentar"); all.unshift(r); writeAll_("Komentar", all); bust_(); return {review: r};
    });
  },
  setReq(d) {
    return lock_(() => {
      const all = readAll_("Request"), r = all.find(x => String(x.id) === String(d.id));
      if (!r) throw new Error("Request tidak ditemukan");
      r.st = d.st; writeAll_("Request", all); return {};
    });
  },
  delReq(d) { return lock_(() => { writeAll_("Request", readAll_("Request").filter(r => String(r.id) !== String(d.id))); return {}; }); },
  delClaim(d) { return lock_(() => { writeAll_("Klaim", readAll_("Klaim").filter(r => String(r.id) !== String(d.id))); return {}; }); },
  saveAcc(d) {
    const u = String(d.u || "").trim(), cur = auth_() || {u: DEF_USER};
    if (!u) throw new Error("Username wajib diisi");
    if (!checkPw_(cur.u, String(d.old || ""))) throw new Error("Password sekarang salah");
    const nw = String(d.nw || "");
    if (nw && nw.length < 8) throw new Error("Password baru minimal 8 karakter");
    if (!nw && !auth_()) throw new Error("Buat password baru dulu (minimal 8 karakter)");
    const salt = Utilities.getUuid();
    PropertiesService.getScriptProperties().setProperty("auth", JSON.stringify({u, salt, h: hash_(nw || String(d.old), salt)}));
    return {u};
  },
  saveCode(d) {
    const cur = auth_() || {u: DEF_USER};
    if (!checkPw_(cur.u, String(d.pw || ""))) throw new Error("Password salah");
    const code = String(d.code || "");
    if (code.length < 6) throw new Error("Kode akses minimal 6 karakter");
    const salt = Utilities.getUuid();
    PropertiesService.getScriptProperties().setProperty("code", JSON.stringify({salt, h: hash_(code, salt)}));
    return {};
  },
  replaceAll(d) {
    return lock_(() => {
      if (!Array.isArray(d.products)) throw new Error("Data cadangan tidak valid");
      writeAll_("Produk", d.products);
      putSeries_(d.seriesMeta || {});
      putSettings_(d.settings || {});
      writeAll_("Pesanan", d.orders || []);
      writeAll_("Komentar", d.reviews || []);
      writeAll_("Request", d.reqs || []);
      if (Array.isArray(d.vouchers)) writeAll_("Voucher", d.vouchers);
      if (Array.isArray(d.claims)) writeAll_("Klaim", d.claims);
      bust_();
      return {};
    });
  },
  testEmail(d) {
    const to = String(d.to || getSettings_().notifEmail || "").trim();
    if (!okEmail_(to)) throw new Error("Isi email notifikasi dulu");
    MailApp.sendEmail({to, subject: "Tes email KataKilas", htmlBody: "<p>Email dari toko KataKilas sudah bisa terkirim. 🎉</p>", name: "KataKilas Toko"});
    return {quota: MailApp.getRemainingDailyQuota()};
  }
};
