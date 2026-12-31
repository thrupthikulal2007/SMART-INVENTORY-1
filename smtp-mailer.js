// ============================================================
//  StoreWise – Zero-Dependency Gmail SMTP Client (TLS Port 465)
//  Allows server.js to send Purchase Orders straight to a
//  supplier's email automatically without opening any external site.
// ============================================================

const fs = require("fs");
const path = require("path");
const tls = require("tls");
const crypto = require("crypto");

const ENV_FILE = path.join(__dirname, ".env");

function parseEnvFile() {
  const result = {};
  try {
    if (!fs.existsSync(ENV_FILE)) return result;
    const raw = fs.readFileSync(ENV_FILE, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      result[key] = val;
    }
  } catch {
    // Ignore read errors
  }
  return result;
}

function getSmtpConfig() {
  const fileEnv = parseEnvFile();
  const host = (process.env.SMTP_HOST || fileEnv.SMTP_HOST || "smtp.gmail.com").trim();
  const port = Number(process.env.SMTP_PORT || fileEnv.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || fileEnv.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || fileEnv.SMTP_PASS || "").replace(/\s+/g, "");
  const fromName = (process.env.SMTP_FROM_NAME || fileEnv.SMTP_FROM_NAME || "Smart Inventory Management System").trim();

  return {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 465,
    user,
    pass,
    fromName,
    configured: Boolean(user && pass && !pass.includes("your-16-char"))
  };
}

function saveSmtpConfig({ senderEmail, appPassword, senderName }) {
  const email = String(senderEmail || "").trim();
  const pass = String(appPassword || "").replace(/\s+/g, "");
  const fromName = String(senderName || "Smart Inventory Management System").trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid sender Gmail address (e.g. yourstore@gmail.com).");
  }
  if (!pass || pass.length < 8) {
    throw new Error("Please enter your 16-character Google App Password.");
  }

  const existing = parseEnvFile();
  const updated = {
    ...existing,
    SMTP_HOST: "smtp.gmail.com",
    SMTP_PORT: "465",
    SMTP_USER: email,
    SMTP_PASS: pass,
    SMTP_FROM_NAME: fromName
  };

  const lines = Object.entries(updated).map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(ENV_FILE, lines.join("\n") + "\n", "utf8");
  return getPublicEmailStatus();
}

function getPublicEmailStatus() {
  const cfg = getSmtpConfig();
  return {
    configured: cfg.configured,
    senderEmail: cfg.user,
    senderName: cfg.fromName,
    host: cfg.host
  };
}

function encodeMimeHeader(str) {
  const clean = String(str || "").replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function sanitizeEmailAddr(addr) {
  return String(addr || "").replace(/[\r\n<>]/g, "").trim();
}

function encodeBase64Lines(text) {
  const b64 = Buffer.from(String(text || ""), "utf8").toString("base64");
  const lines = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join("\r\n");
}

function formatRfc5322Date(date = new Date()) {
  return date.toUTCString().replace("GMT", "+0000");
}

function sendMail({ toEmail, subject, body }) {
  const cfg = getSmtpConfig();
  if (!cfg.configured) {
    return Promise.reject(
      new Error("Sender Gmail is not configured yet. Click 'Sender Gmail Setup' to add your App Password.")
    );
  }

  const cleanTo = sanitizeEmailAddr(toEmail).toLowerCase();
  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return Promise.reject(new Error("Please enter a valid supplier email address."));
  }

  const cleanFrom = sanitizeEmailAddr(cfg.user).toLowerCase();
  const senderDomain = cleanFrom.split("@")[1] || "gmail.com";
  const uniqueId = typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}.${crypto.randomBytes(8).toString("hex")}`;
  const messageId = `<${uniqueId}@${senderDomain}>`;
  const normalizedBody = String(body || "").replace(/\r?\n/g, "\r\n");
  const encodedBody = encodeBase64Lines(normalizedBody);
  const cleanSubject = String(subject || "Purchase Order").replace(/[\r\n]+/g, " ").trim();

  const mimeMessage = [
    `From: ${encodeMimeHeader(cfg.fromName)} <${cleanFrom}>`,
    `Reply-To: ${encodeMimeHeader(cfg.fromName)} <${cleanFrom}>`,
    `To: <${cleanTo}>`,
    `Subject: ${encodeMimeHeader(cleanSubject)}`,
    `Date: ${formatRfc5322Date()}`,
    `Message-ID: ${messageId}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset=UTF-8`,
    `Content-Transfer-Encoding: base64`,
    ``,
    encodedBody,
    `.`
  ].join("\r\n");

  return new Promise((resolve, reject) => {
    let settled = false;
    let buffer = "";
    let step = 0;

    const socket = tls.connect(
      { host: cfg.host, port: cfg.port, servername: cfg.host, timeout: 20000 },
      () => {
        // Connected; wait for 220 greeting
      }
    );

    const fail = (err) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    socket.on("timeout", () => fail(new Error("SMTP connection timed out.")));
    socket.on("error", (err) => fail(new Error("SMTP network error: " + err.message)));
    socket.on("close", () => {
      if (!settled) {
        fail(new Error("SMTP connection closed unexpectedly before confirmation."));
      }
    });

    const sendCmd = (cmd) => {
      socket.write(cmd + "\r\n", "utf8");
    };

    const handleSmtpResponse = (code, fullResp) => {
      if (step === 0) {
        if (code !== 220) return fail(new Error("SMTP greeting failed: " + fullResp));
        step = 1;
        sendCmd("EHLO " + senderDomain);
      } else if (step === 1) {
        if (code !== 250) return fail(new Error("SMTP EHLO failed: " + fullResp));
        step = 2;
        sendCmd("AUTH LOGIN");
      } else if (step === 2) {
        if (code !== 334) return fail(new Error("SMTP AUTH failed: " + fullResp));
        step = 3;
        sendCmd(Buffer.from(cleanFrom, "utf8").toString("base64"));
      } else if (step === 3) {
        if (code !== 334) return fail(new Error("SMTP username rejected: " + fullResp));
        step = 4;
        sendCmd(Buffer.from(cfg.pass, "utf8").toString("base64"));
      } else if (step === 4) {
        if (code !== 235) {
          return fail(
            new Error("Gmail login failed. Make sure you entered your 16-letter Google App Password (not regular password).")
          );
        }
        step = 5;
        sendCmd(`MAIL FROM:<${cleanFrom}>`);
      } else if (step === 5) {
        if (code !== 250) return fail(new Error("MAIL FROM rejected: " + fullResp));
        step = 6;
        sendCmd(`RCPT TO:<${cleanTo}>`);
      } else if (step === 6) {
        if (code !== 250 && code !== 251) return fail(new Error("Recipient rejected: " + fullResp));
        step = 7;
        sendCmd("DATA");
      } else if (step === 7) {
        if (code !== 354) return fail(new Error("SMTP DATA rejected: " + fullResp));
        step = 8;
        socket.write(mimeMessage + "\r\n", "utf8");
      } else if (step === 8) {
        if (code !== 250) return fail(new Error("Message rejected: " + fullResp));
        step = 9;
        console.log(`[SMTP] Email accepted by ${cfg.host}: from=${cleanFrom} to=${cleanTo} id=${messageId} reply="${fullResp}"`);
        sendCmd("QUIT");
        if (!settled) {
          settled = true;
          socket.end();
          resolve({
            sent: true,
            toEmail: cleanTo,
            fromEmail: cleanFrom,
            messageId,
            selfSent: cleanTo === cleanFrom,
            smtpReply: fullResp
          });
        }
      }
    };

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      while (true) {
        const idx = buffer.indexOf("\r\n");
        if (idx === -1) break;
        const line = buffer.slice(0, idx);
        // Check if multi-line continuation (4th char is '-')
        if (/^\d{3}-/.test(line)) {
          buffer = buffer.slice(idx + 2);
          continue;
        }
        const match = line.match(/^(\d{3})\s(.*)$/);
        buffer = buffer.slice(idx + 2);
        if (match) {
          handleSmtpResponse(Number(match[1]), line);
        }
      }
    });
  });
}

module.exports = {
  getPublicEmailStatus,
  saveSmtpConfig,
  sendMail
};
