/**
 * APK Token Botu — Vercel Serverless
 * • Admin APK yükler (Telegram'da saklanır)
 * • Free (3 hak) / Premium (sınırsız) bölümler
 * • Premium satın al → doğrudan @suprapanel'e yönlendirir (Stars yok)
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
// DB (in-memory)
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

function premiumBuyMenu() {
  return {
    inline_keyboard: [
      [{ text: "💬 @suprapanel ile iletişime geç", url: "https://t.me/suprapanel" }],
      [{ text: "◀️ Geri", callback_data: "home" }],
    ],
  };
}

function cancelMenu() {
  return { inline_keyboard: [[{ text: "❌ İptal", callback_data: "home" }]] };
}

// ═══════════════════════════════════════════════════════════════
// APK ENJEKSİYON (Vercel — adm-zip)
// ═══════════════════════════════════════════════════════════════
async function injectApk(templateBuffer, token, appId, progressCb) {
  try {
    const AdmZip = (await import("adm-zip")).default;
    const zip = new AdmZip(templateBuffer);

    if (progressCb) progressCb(20, "📦 APK açıldı");
    await new Promise(r => setTimeout(r, 200));

    if (!zip.getEntry("assets/")) {
      zip.addFile("assets/", Buffer.alloc(0));
    }

    if (progressCb) progressCb(40, "🔑 token.txt yazılıyor");
    if (zip.getEntry("assets/token.txt")) {
      zip.updateFile("assets/token.txt", Buffer.from(token, "utf-8"));
    } else {
      zip.addFile("assets/token.txt", Buffer.from(token, "utf-8"));
    }
    await new Promise(r => setTimeout(r, 300));

    if (progressCb) progressCb(60, "🆔 id.txt yazılıyor");
    if (zip.getEntry("assets/id.txt")) {
      zip.updateFile("assets/id.txt", Buffer.from(appId, "utf-8"));
    } else {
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

    if (text === "/admin" && isAdmin) {
      await tgSend(chatId, "🛠 *Admin Panel*", adminMenu());
      return;
    }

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
        const sizeMb = Math.round((doc.file_size / 1024 / 1024) * 10) / 10;

        APKS.push({
          id: apkId,
          name: doc.file_name,
          file_id: doc.file_id,
          size_mb: sizeMb,
          premium: pending.premium || false,
          uploaded_at: new Date().toISOString(),
        });

        await tgSend(chatId,
          `✅ APK yüklendi!\n\n📱 ${doc.file_name}\n📦 ${sizeMb} MB\n${pending.premium ? "💎 Premium" : "🆓 Free"}`,
          adminMenu());
        return;
      }

      // Admin: Premium ver
      if (pending.type === "admin_give" && isAdmin) {
        let targetId = null;
        const t = text.replace("@", "");
        if (/^\d+$/.test(t)) targetId = parseInt(t);
        else {
          for (const [id, usr] of USERS.entries()) {
            if (usr.username && usr.username.toLowerCase() === t.toLowerCase()) {
              targetId = id;
              break;
            }
          }
        }
        if (!targetId) {
          await tgSend(chatId, "❌ Kullanıcı bulunamadı. Tekrar dene:", cancelMenu());
          PENDING.set(uid, { type: "admin_give" });
          return;
        }
        const target = getUser(targetId);
        const until = new Date(Date.now() + 30 * 86400000);
        target.is_premium = true;
        target.premium_until = until.toISOString();
        await tgSend(chatId, `✅ Premium verildi!\n\n👤 ${targetId}\n📅 30 gün\nBitiş: ${until.toLocaleDateString("tr-TR")}`, adminMenu());
        try {
          await tgSend(targetId, `🎉 Premium aktif!\n\nBitiş: ${until.toLocaleDateString("tr-TR")}`);
        } catch {}
        return;
      }

      // Admin: Premium sil
      if (pending.type === "admin_revoke" && isAdmin) {
        let targetId = null;
        const t = text.replace("@", "");
        if (/^\d+$/.test(t)) targetId = parseInt(t);
        else {
          for (const [id, usr] of USERS.entries()) {
            if (usr.username && usr.username.toLowerCase() === t.toLowerCase()) {
              targetId = id;
              break;
            }
          }
        }
        if (!targetId) {
          await tgSend(chatId, "❌ Kullanıcı bulunamadı. Tekrar:", cancelMenu());
          PENDING.set(uid, { type: "admin_revoke" });
          return;
        }
        const target = getUser(targetId);
        target.is_premium = false;
        target.premium_until = null;
        await tgSend(chatId, `✅ Premium silindi: ${targetId}`, adminMenu());
        return;
      }

      // APK: token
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

      // APK: ID → üret
      if (pending.type === "apk_id") {
        const apk = pending.apk;
        const token = pending.token;
        const appId = text;

        if (appId.length < 1 || appId.length > 200) {
          await tgSend(chatId, "❌ ID 1-200 karakter. Tekrar:");
          PENDING.set(uid, { type: "apk_id", apk, token });
          return;
        }

        if (apk.premium && !isPremium(u) && !isAdmin) {
          await tgSend(chatId, "💎 Premium gerekli! /start → Premium Al", premiumBuyMenu());
          return;
        }
        if (!apk.premium && !isPremium(u) && u.free_uses <= 0) {
          await tgSend(chatId, "❌ Free hakkın bitti! /start → Premium Al", premiumBuyMenu());
          return;
        }

        const statusMsg = await tgSend(chatId, "⏳ *APK oluşturuluyor...*\n\n[░░░░░░░░░░] 0%\n📦 Başlıyor");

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

        const outName = `${apk.name.replace(".apk", "")}_${uid}_${Date.now()}.apk`;
        await tgEdit(chatId, statusMsg.result.message_id, "📤 Gönderiliyor...");

        const fd = new FormData();
        fd.append("chat_id", chatId);
        fd.append("document", new Blob([outBuf]), outName);
        fd.append("caption", `✅ APK hazır!\n\n📱 ${apk.name}\n🆔 ID: ${appId}\n🔑 Token: ${token.slice(0, 10)}...`);

        const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendDocument`, {
          method: "POST", body: fd,
        });

        if (r.ok) {
          if (isPremium(u)) u.total_apk++;
          else u.free_uses = Math.max(0, u.free_uses - 1);
          await tgEdit(chatId, statusMsg.result.message_id, "✅ APK gönderildi!");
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

    if (data === "home") {
      await tgEdit(chatId, cb.message.message_id,
        `📱 *Ana Menü*\n\nDurum: ${isPremium(u) ? "💎 Premium" : `🆓 ${u.free_uses} hak`}`,
        mainMenu(u, isAdmin));
      return;
    }

    if (data === "status") {
      const prem = isPremium(u);
      const txt = prem
        ? `💎 *Premium*\nBitiş: ${u.premium_until?.slice(0, 10) || "∞"}\nToplam APK: ${u.total_apk}`
        : `🆓 *Free*\nKalan: ${u.free_uses}\nToplam: ${u.total_apk}\n\n⭐ Premium ile sınırsız!`;
      await tgEdit(chatId, cb.message.message_id, txt,
        { inline_keyboard: [[{ text: "◀️ Geri", callback_data: "home" }]] });
      return;
    }

    if (data === "free:list") {
      const freeApks = APKS.filter(a => !a.premium);
      if (freeApks.length === 0) {
        await tgEdit(chatId, cb.message.message_id,
          "📭 Henüz APK yüklenmemiş.",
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

    if (data === "buy_premium") {
      await tgEdit(chatId, cb.message.message_id,
        "⭐ *Premium Satın Al*\n\n" +
        "Premium satın almak için doğrudan admin ile iletişime geç:\n\n" +
        "👤 @suprapanel",
        premiumBuyMenu());
      return;
    }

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
        `${i + 1}. ${a.premium ? "💎" : "🆓"} ${a.name} (${a.size_mb} MB)`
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
