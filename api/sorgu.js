/**
 * APK Token Botu — Vercel Serverless
 * • Admin APK yükler (Telegram'da saklanır)
 * • Free (3 hak) / Premium (sınırsız) bölümler
 * • Premium satın al → @suprapanel'e yönlendir
 * • % ilerleme (Telegram'da düzenleme ile)
 * • CPU/RAM düşük — serverless uyumlu
 */

// ═══════════════════════════════════════════════════════════════
// AYARLAR
// ═══════════════════════════════════════════════════════════════
const BOT_TOKEN = process.env.BOT_TOKEN || "9090035513:AAGN_-AelGReJ5SuEBlVtqlGlN7Z-cRhkDk";
const ADMIN_ID = 8764246995;
const ADMIN_USERNAME = "suprapanel";
const FREE_USES = 3;

// Global state (Vercel'de sıcak fonksiyonlarda kalır)
const USERS = global.__USERS__ || (global.__USERS__ = new Map());
const APKS = global.__APKS__ || (global.__APKS__ = []);
const PENDING = global.__PENDING__ || (global.__PENDING__ = new Map());

// Premium paketler (yıldızla)
const PREMIUM_PLANS = [
  { id: "p1d", days: 1,   stars: 50,   label: "1 Gün" },
  { id: "p7d", days: 7,   stars: 150,  label: "1 Hafta" },
  { id: "p30d", days: 30,  stars: 400,  label: "1 Ay" },
  { id: "p90d", days: 90,  stars: 900,  label: "3 Ay" },
  { id: "p365d", days: 365, stars: 2500, label: "1 Yıl" },
];

// ═══════════════════════════════════════════════════════════════
// TELEGRAM API (fetch — hafif)
// ═══════════════════════════════════════════════════════════════
async function tgApi(method, data) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return await r.json();
  } catch { return { ok: false }; }
}

async function tgSend(chatId, text, keyboard) {
  const body = { chat_id: chatId, text, parse_mode: "Markdown", disable_web_page_preview: true };
  if (keyboard) body.reply_markup = keyboard;
  return tgApi("sendMessage", body);
}

async function tgEdit(chatId, msgId, text, keyboard) {
  const body = { chat_id: chatId, message_id: msgId, text, parse_mode: "Markdown" };
  if (keyboard) body.reply_markup = keyboard;
  return tgApi("editMessageText", body);
}

async function tgAnswerCb(cbId) {
  return tgApi("answerCallbackQuery", { callback_query_id: cbId });
}

async function tgDownload(fileId) {
  try {
    const r = await tgApi("getFile", { file_id: fileId });
    if (!r.ok) return null;
    const url = `https://api.telegram.org/file/bot${BOT_TOKEN}/${r.result.file_path}`;
    const fileR = await fetch(url);
    if (!fileR.ok) return null;
    return Buffer.from(await fileR.arrayBuffer());
  } catch { return null; }
}

// ═══════════════════════════════════════════════════════════════
// DB (in-memory, Vercel'de kalıcı değil — kısa süreli)
// Not: Kalıcılık için harici DB (Redis/Supabase) gerekir
// ═══════════════════════════════════════════════════════════════
function getUser(uid) {
  if (!USERS.has(uid)) {
    USERS.set(uid, {
      uid, username: null, full_name: null,
      free_uses: FREE_USES, is_premium: false,
      premium_until: null, total_apk: 0,
    });
  }
  return USERS.get(uid);
}

function isPremium(u) {
  if (!u.is_premium) return false;
  if (!u.premium_until) return true;
  if (new Date(u.premium_until) > new Date()) return true;
  u.is_premium = false;
  u.premium_until = null;
  return false;
}

// ═══════════════════════════════════════════════════════════════
// KLAVYELER
// ═══════════════════════════════════════════════════════════════
function mainMenu(u, isAdmin) {
  const prem = isPremium(u);
  const uses = prem ? "∞" : u.free_uses;
  const rows = [
    [{ text: "🆓 Free APK", callback_data: "free:list" }],
    [{ text: "💎 Premium APK", callback_data: "prem:list" }],
    [{ text: `📊 Durum (${uses})`, callback_data: "status" }],
    [{ text: "⭐ Premium Al", callback_data: "buy_premium" }],
  ];
  if (isAdmin) rows.push([{ text: "🛠 Admin Paneli", callback_data: "admin:panel" }]);
  return { inline_keyboard: rows };
}

function adminMenu() {
  return {
    inline_keyboard: [
      [{ text: "📤 APK Yükle", callback_data: "admin:upload" }],
      [{ text: "📋 APK Listesi", callback_data: "admin:list" }],
      [{ text: "🗑 APK Sil", callback_data: "admin:delete" }],
      [{ text: "⭐ Premium Ver", callback_data: "admin:give" }],
      [{ text: "❌ Premium Sil", callback_data: "admin:revoke" }],
      [{ text: "◀️ Ana Menü", callback_data: "home" }],
    ],
  };
}

function apkList(u, premiumOnly) {
  const isAdmin = u.uid === ADMIN_ID;
  const filtered = APKS.filter(a => premiumOnly ? a.premium : true);
  if (filtered.length === 0) {
    return { inline_keyboard: [[{ text: "◀️ Geri", callback_data: "home" }]] };
  }
  const rows = filtered.map((a, i) => ([{
    text: `📱 ${a.name} (${a.size_mb || "?"} MB)`,
    callback_data: `apk:${a.id}`,
  }]));
  rows.push([{ text: "◀️ Geri", callback_data: "home" }]);
  return { inline_keyboard: rows };
}

function premiumBuyMenu() {
  const rows = PREMIUM_PLANS.map(p => ([{
    text: `💎 ${p.label} — ${p.stars} ⭐`,
    callback_data: `pay:${p.id}`,
  }]));
  rows.push([{ text: "💬 @suprapanel ile iletişim", url: "https://t.me/suprapanel" }]);
  rows.push([{ text: "◀️ Geri", callback_data: "home" }]);
  return { inline_keyboard: rows };
}

function cancelMenu() {
  return { inline_keyboard: [[{ text: "❌ İptal", callback_data: "home" }]] };
}

// ═══════════════════════════════════════════════════════════════
// APK ENJEKSİYON (Vercel'de bellek içi)
// ═══════════════════════════════════════════════════════════════
// Not: Vercel'de zip açma için "adm-zip" veya "jszip" gerekir
// package.json'a ekle: "adm-zip": "^0.5.16"

async function injectApk(templateBuffer, token, appId, progressCb) {
  try {
    const AdmZip = (await import("adm-zip")).default;
    const zip = new AdmZip(templateBuffer);

    if (progressCb) progressCb(20, "📦 APK açıldı");
    await new Promise(r => setTimeout(r, 200));

    // assets/token.txt
    if (progressCb) progressCb(40, "🔑 token.txt yazılıyor");
    zip.updateFile("assets/token.txt", Buffer.from(token, "utf-8"));
    if (!zip.getEntry("assets/token.txt")) {
      zip.addFile("assets/token.txt", Buffer.from(token, "utf-8"));
    }
    await new Promise(r => setTimeout(r, 300));

    // assets/id.txt
    if (progressCb) progressCb(60, "🆔 id.txt yazılıyor");
    zip.updateFile("assets/id.txt", Buffer.from(appId, "utf-8"));
    if (!zip.getEntry("assets/id.txt")) {
      zip.addFile("assets/id.txt", Buffer.from(appId, "utf-8"));
    }
    await new Promise(r => setTimeout(r, 300));

    if (progressCb) progressCb(80, "📦 Paketleniyor");
    const outBuf = zip.toBuffer();
    await new Promise(r => setTimeout(r, 200));

    if (progressCb) progressCb(100, "✅ Hazır");
    return outBuf;
  } catch (e) {
    console.error("APK inject:", e);
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════
// MESAJ İŞLEME
// ═══════════════════════════════════════════════════════════════
async function handleUpdate(update) {
  const botInfo = await tgApi("getMe", {});
  const botName = botInfo.ok ? botInfo.result.first_name : "APK Bot";

  // ═══ MESAJ ═══
  if (update.message) {
    const msg = update.message;
    const chatId = msg.chat.id;
    const text = (msg.text || "").trim();
    const uid = msg.from.id;
    const u = getUser(uid);
    u.username = msg.from.username;
    u.full_name = msg.from.first_name;
    const isAdmin = uid === ADMIN_ID;

    // /start
    if (text === "/start") {
      await tgSend(chatId,
        `📱 *${botName}*\n\n` +
        `Merhaba ${msg.from.first_name}!\n\n` +
        `🆓 Free: ${FREE_USES} hak\n` +
        `💎 Premium: Sınırsız\n\n` +
        `Durum: ${isPremium(u) ? "💎 Premium" : `🆓 ${u.free_uses} hak`}`,
        mainMenu(u, isAdmin));
      return;
    }

    // Bekleyen işlem var mı?
    const pending = PENDING.get(uid);
    if (pending) {
      PENDING.delete(uid);

      // Admin: APK yükleme
      if (pending.type === "admin_upload" && msg.document && isAdmin) {
        const doc = msg.document;
        if (!doc.file_name || !doc.file_name.toLowerCase().endsWith(".apk")) {
          await tgSend(chatId, "❌ Lütfen APK dosyası gönder.");
          return;
        }
        const apkId = Date.now().toString();
        const sizeMb = Math.round(doc.file_size / 1024 / 1024 * 10) / 10;

        // Premium mu? Pending'den al
        const isPremiumApk = pending.premium || false;

        APKS.push({
          id: apkId,
          name: doc.file_name,
          file_id: doc.file_id,
          size_mb: sizeMb,
          premium: isPremiumApk,
          uploaded_at: new Date().toISOString(),
        });

        await tgSend(chatId,
          `✅ APK yüklendi!\n\n📱 ${doc.file_name}\n📦 ${sizeMb} MB\n${isPremiumApk ? "💎 Premium" : "🆓 Free"}`,
          adminMenu());
        return;
      }

      // APK oluşturma: token geldi
      if (pending.type === "apk_token") {
        if (text.length < 4) {
          await tgSend(chatId, "❌ Token 4+ karakter olmalı. Tekrar gönder:");
          PENDING.set(uid, { type: "apk_token", apk: pending.apk });
          return;
        }
        PENDING.set(uid, { type: "apk_id", apk: pending.apk, token: text });
        await tgSend(chatId, "🆔 Şimdi *ID* gönder:", cancelMenu());
        return;
      }

      // APK oluşturma: ID geldi → APK üret
      if (pending.type === "apk_id") {
        const apk = pending.apk;
        const token = pending.token;
        const appId = text;

        if (appId.length < 1 || appId.length > 200) {
          await tgSend(chatId, "❌ ID 1-200 karakter. Tekrar:");
          PENDING.set(uid, { type: "apk_id", apk, token });
          return;
        }

        // Kredi kontrolü
        if (apk.premium && !isPremium(u)) {
          await tgSend(chatId, "💎 Premium gerekli! /start → Premium Al");
          return;
        }
        if (!apk.premium && !isPremium(u) && u.free_uses <= 0) {
          await tgSend(chatId, "❌ Free hakkın bitti! /start → Premium Al");
          return;
        }

        const statusMsg = await tgSend(chatId, "⏳ *APK oluşturuluyor...*\n\n[░░░░░░░░░░] 0%\n📦 Başlıyor");

        // İndir + inject
        const templateBuf = await tgDownload(apk.file_id);
        if (!templateBuf) {
          await tgEdit(chatId, statusMsg.result.message_id, "❌ APK indirilemedi.");
          return;
        }

        const prog = async (pct, label) => {
          const bar = "█".repeat(Math.floor(pct / 10)) + "░".repeat(10 - Math.floor(pct / 10));
          try {
            await tgEdit(chatId, statusMsg.result.message_id,
              `⏳ *APK oluşturuluyor...*\n\n[${bar}] ${pct}%\n${label}`);
          } catch {}
        };

        const outBuf = await injectApk(templateBuf, token, appId, prog);
        if (!outBuf) {
          await tgEdit(chatId, statusMsg.result.message_id, "❌ APK oluşturulamadı.");
          return;
        }

        // Dosyayı gönder
        const outName = `${apk.name.replace(".apk", "")}_${uid}_${Date.now()}.apk`;
        await tgEdit(chatId, statusMsg.result.message_id, "📤 Gönderiliyor...");

        const fd = new FormData();
        fd.append("chat_id", chatId);
        fd.append("document", new Blob([outBuf]), outName);
        fd.append("caption", `✅ APK hazır!\n\n📱 ${apk.name}\n🆔 ID: ${appId}\n🔑 Token: ${token.slice(0,10)}...`);

        const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendDocument`, {
          method: "POST", body: fd,
        });

        if (r.ok) {
          // Kredi düş
          if (isPremium(u)) u.total_apk++;
          else u.free_uses = Math.max(0, u.free_uses - 1);
          await tgEdit(chatId, statusMsg.result.message_id, "✅ Video tamamlandı!");
        } else {
          await tgEdit(chatId, statusMsg.result.message_id, "❌ Gönderilemedi.");
        }
        return;
      }
    }

    await tgSend(chatId, "Menüden bir işlem seç veya /start yaz.", mainMenu(u, isAdmin));
    return;
  }

  // ═══ CALLBACK ═══
  if (update.callback_query) {
    const cb = update.callback_query;
    const chatId = cb.message.chat.id;
    const uid = cb.from.id;
    const u = getUser(uid);
    u.username = cb.from.username;
    u.full_name = cb.from.first_name;
    const isAdmin = uid === ADMIN_ID;
    await tgAnswerCb(cb.id);

    const data = cb.data;

    // Ana menü
    if (data === "home") {
      await tgEdit(chatId, cb.message.message_id,
        `📱 *Ana Menü*\n\nDurum: ${isPremium(u) ? "💎 Premium" : `🆓 ${u.free_uses} hak`}`,
        mainMenu(u, isAdmin));
      return;
    }

    // Durum
    if (data === "status") {
      const prem = isPremium(u);
      const txt = prem
        ? `💎 *Premium*\nBitiş: ${u.premium_until?.slice(0,10) || "∞"}\nToplam APK: ${u.total_apk}`
        : `🆓 *Free*\nKalan: ${u.free_uses}\nToplam: ${u.total_apk}\n\n⭐ Premium ile sınırsız!`;
      await tgEdit(chatId, cb.message.message_id, txt,
        { inline_keyboard: [[{ text: "◀️ Geri", callback_data: "home" }]] });
      return;
    }

    // Free liste
    if (data === "free:list") {
      const freeApks = APKS.filter(a => !a.premium);
      if (freeApks.length === 0) {
        await tgEdit(chatId, cb.message.message_id,
          "📭 Henüz APK yüklenmemiş. Admin yüklediğinde burada görünecek.",
          { inline_keyboard: [[{ text: "◀️ Geri", callback_data: "home" }]] });
        return;
      }
      const rows = freeApks.map(a => ([{
        text: `📱 ${a.name} (${a.size_mb} MB)`,
        callback_data: `apk:${a.id}`,
      }]));
      rows.push([{ text: "◀️ Geri", callback_data: "home" }]);
      await tgEdit(chatId, cb.message.message_id, "🆓 *Free APK Listesi*",
        { inline_keyboard: rows });
      return;
    }

    // Premium liste
    if (data === "prem:list") {
      if (!isPremium(u) && !isAdmin) {
        await tgEdit(chatId, cb.message.message_id,
          "💎 *Premium Gerekli*\n\nBu bölüm sadece premium üyelere açıktır.\n\n⭐ Satın almak için butona bas.",
          { inline_keyboard: [
            [{ text: "⭐ Premium Al", callback_data: "buy_premium" }],
            [{ text: "◀️ Geri", callback_data: "home" }],
          ]});
        return;
      }
      const premApks = APKS.filter(a => a.premium);
      if (premApks.length === 0) {
        await tgEdit(chatId, cb.message.message_id,
          "📭 Henüz premium APK yüklenmemiş.",
          { inline_keyboard: [[{ text: "◀️ Geri", callback_data: "home" }]] });
        return;
      }
      const rows = premApks.map(a => ([{
        text: `💎 ${a.name} (${a.size_mb} MB)`,
        callback_data: `apk:${a.id}`,
      }]));
      rows.push([{ text: "◀️ Geri", callback_data: "home" }]);
      await tgEdit(chatId, cb.message.message_id, "💎 *Premium APK Listesi*",
        { inline_keyboard: rows });
      return;
    }

    // APK seç
    if (data.startsWith("apk:")) {
      const apkId = data.slice(4);
      const apk = APKS.find(a => a.id === apkId);
      if (!apk) {
        await tgEdit(chatId, cb.message.message_id, "❌ APK bulunamadı.",
          { inline_keyboard: [[{ text: "◀️ Geri", callback_data: "home" }]] });
        return;
      }
      if (apk.premium && !isPremium(u) && !isAdmin) {
        await tgEdit(chatId, cb.message.message_id,
          "💎 Premium gerekli!",
          { inline_keyboard: [
            [{ text: "⭐ Premium Al", callback_data: "buy_premium" }],
            [{ text: "◀️ Geri", callback_data: "home" }],
          ]});
        return;
      }
      PENDING.set(uid, { type: "apk_token", apk });
      await tgEdit(chatId, cb.message.message_id,
        `📱 *${apk.name}*\n\n🔑 Şimdi **token** gönder:`,
        cancelMenu());
      return;
    }

    // Premium satın al
    if (data === "buy_premium") {
      await tgEdit(chatId, cb.message.message_id,
        "⭐ *Premium Paketler*\n\n" +
        "Ödeme için aşağıdan paket seç:\n" +
        "Veya doğrudan @suprapanel ile iletişime geç.",
        premiumBuyMenu());
      return;
    }

    // Ödeme (Stars)
    if (data.startsWith("pay:")) {
      const planId = data.slice(4);
      const plan = PREMIUM_PLANS.find(p => p.id === planId);
      if (!plan) return;
      // Telegram Stars ile invoice gönder
      try {
        await tgApi("sendInvoice", {
          chat_id: chatId,
          title: `💎 Premium ${plan.label}`,
          description: `${plan.days} gün sınırsız APK`,
          payload: plan.id,
          currency: "XTR",
          prices: [{ label: `${plan.days} gün`, amount: plan.stars }],
          provider_token: "",
        });
        await tgEdit(chatId, cb.message.message_id, "💳 Ödeme ekranı açıldı.");
      } catch {
        await tgEdit(chatId, cb.message.message_id,
          `💬 *Ödeme Hatası*\n\nLütfen doğrudan @suprapanel ile iletişime geç.`,
          { inline_keyboard: [
            [{ text: "💬 @suprapanel", url: "https://t.me/suprapanel" }],
            [{ text: "◀️ Geri", callback_data: "home" }],
          ]});
      }
      return;
    }

    // Admin
    if (data === "admin:panel") {
      if (!isAdmin) {
        await tgEdit(chatId, cb.message.message_id, "⛔ Yetkin yok.");
        return;
      }
      await tgEdit(chatId, cb.message.message_id, "🛠 *Admin Panel*", adminMenu());
      return;
    }

    if (data === "admin:upload") {
      if (!isAdmin) return;
      await tgEdit(chatId, cb.message.message_id,
        "📤 *APK Yükle*\n\nAPK dosyasını gönder.\n\nFree mi Premium mu?",
        { inline_keyboard: [
          [{ text: "🆓 Free APK", callback_data: "admin:upload:free" }],
          [{ text: "💎 Premium APK", callback_data: "admin:upload:premium" }],
          [{ text: "◀️ Geri", callback_data: "admin:panel" }],
        ]});
      return;
    }

    if (data === "admin:upload:free" || data === "admin:upload:premium") {
      if (!isAdmin) return;
      const isPremiumApk = data.endsWith("premium");
      PENDING.set(uid, { type: "admin_upload", premium: isPremiumApk });
      await tgEdit(chatId, cb.message.message_id,
        `📤 *APK Yükle* (${isPremiumApk ? "💎 Premium" : "🆓 Free"})\n\nDosyayı gönder:`,
        cancelMenu());
      return;
    }

    if (data === "admin:list") {
      if (!isAdmin) return;
      if (APKS.length === 0) {
        await tgEdit(chatId, cb.message.message_id, "📭 APK yok.", adminMenu());
        return;
      }
      const list = APKS.map((a, i) =>
        `${i+1}. ${a.premium ? "💎" : "🆓"} ${a.name} (${a.size_mb} MB)`
      ).join("\n");
      await tgEdit(chatId, cb.message.message_id, `📋 *APK Listesi*\n\n${list}`, adminMenu());
      return;
    }

    if (data === "admin:delete") {
      if (!isAdmin) return;
      if (APKS.length === 0) {
        await tgEdit(chatId, cb.message.message_id, "📭 APK yok.", adminMenu());
        return;
      }
      const rows = APKS.map((a, i) => ([{
        text: `🗑 ${a.name}`,
        callback_data: `admin:del:${i}`,
      }]));
      rows.push([{ text: "◀️ Geri", callback_data: "admin:panel" }]);
      await tgEdit(chatId, cb.message.message_id, "🗑 *Silmek için seç:*",
        { inline_keyboard: rows });
      return;
    }

    if (data.startsWith("admin:del:")) {
      if (!isAdmin) return;
      const idx = parseInt(data.slice(10));
      if (idx >= 0 && idx < APKS.length) {
        const removed = APKS.splice(idx, 1)[0];
        await tgEdit(chatId, cb.message.message_id,
          `✅ Silindi: ${removed.name}`, adminMenu());
      }
      return;
    }

    if (data === "admin:give") {
      if (!isAdmin) return;
      PENDING.set(uid, { type: "admin_give" });
      await tgEdit(chatId, cb.message.message_id,
        "⭐ *Premium Ver*\n\nKullanıcı ID veya @username gönder:",
        cancelMenu());
      return;
    }

    if (data === "admin:revoke") {
      if (!isAdmin) return;
      PENDING.set(uid, { type: "admin_revoke" });
      await tgEdit(chatId, cb.message.message_id,
        "❌ *Premium Sil*\n\nKullanıcı ID veya @username gönder:",
        cancelMenu());
      return;
    }

    await tgEdit(chatId, cb.message.message_id, "Menü:", mainMenu(u, isAdmin));
    return;
  }

  // ═══ ÖDEME ═══
  if (update.pre_checkout_query) {
    await tgApi("answerPreCheckoutQuery", {
      pre_checkout_query_id: update.pre_checkout_query.id,
      ok: true,
    });
    return;
  }

  if (update.message?.successful_payment) {
    const sp = update.message.successful_payment;
    const uid = update.message.from.id;
    const u = getUser(uid);
    const plan = PREMIUM_PLANS.find(p => p.id === sp.invoice_payload);
    if (!plan) return;
    const until = new Date();
    if (isPremium(u) && u.premium_until) {
      const cur = new Date(u.premium_until);
      until.setTime(Math.max(cur.getTime(), Date.now()) + plan.days * 86400000);
    } else {
      until.setTime(Date.now() + plan.days * 86400000);
    }
    u.is_premium = true;
    u.premium_until = until.toISOString();
    await tgSend(uid,
      `🎉 *Ödeme Başarılı!*\n\n💎 Premium ${plan.label}\nBitiş: ${until.toLocaleDateString("tr-TR")}`,
      mainMenu(u, uid === ADMIN_ID));
    return;
  }
}

// ═══════════════════════════════════════════════════════════════
// VERCEL HANDLER
// ═══════════════════════════════════════════════════════════════
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      bot: "APK Token Botu",
      apk_count: APKS.length,
      user_count: USERS.size,
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false });
  }

  try {
    let body = req.body;
    if (typeof body === "string") body = JSON.parse(body);
    await handleUpdate(body);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("Handler error:", e);
    return res.status(200).json({ ok: true });
  }
}
