// StoreWise - Built-in Local Development Server
// Provides http://localhost:3000 for full camera/barcode access and secure auth redirects.

const http = require("http");
const fs = require("fs");
const path = require("path");
const notifyWorker = require("./notify-worker");
const smtpMailer = require("./smtp-mailer");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = __dirname;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf"
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-cache, no-store, must-revalidate"
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 65536) {
        req.destroy(new Error("Payload too large"));
        return;
      }
      raw += chunk;
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  // Parse URL path, strip query strings and hashes
  let reqPath = decodeURI(req.url.split("?")[0].split("#")[0]);

  // Background notification API endpoints
  if (reqPath.startsWith("/api/notifications/")) {
    if (req.method === "OPTIONS") {
      return sendJson(res, 200, { ok: true });
    }
    try {
      if (req.method === "GET" && reqPath === "/api/notifications/status") {
        return sendJson(res, 200, { ok: true, ...notifyWorker.getPublicStatus() });
      }
      if (req.method === "POST" && reqPath === "/api/notifications/sync") {
        const body = await readJsonBody(req);
        const status = notifyWorker.syncFromClient(body);
        return sendJson(res, 200, { ok: true, ...status });
      }
      if (req.method === "POST" && reqPath === "/api/notifications/clear-session") {
        const status = notifyWorker.clearSession();
        return sendJson(res, 200, { ok: true, ...status });
      }
      if (req.method === "POST" && reqPath === "/api/notifications/check-now") {
        const body = await readJsonBody(req);
        const result = await notifyWorker.runCheck({
          forceNotify: body.forceNotify !== false,
          reason: "manual"
        });
        return sendJson(res, 200, result);
      }
      if (req.method === "POST" && reqPath === "/api/notifications/test") {
        const result = await notifyWorker.sendTestNotification();
        return sendJson(res, 200, { ok: true, ...result });
      }
      return sendJson(res, 404, { ok: false, error: "Unknown notification endpoint" });
    } catch (apiErr) {
      return sendJson(res, 400, { ok: false, error: apiErr.message });
    }
  }

  // Direct Purchase Order Email endpoints (zero external sites)
  if (reqPath.startsWith("/api/orders/")) {
    if (req.method === "OPTIONS") {
      return sendJson(res, 200, { ok: true });
    }
    try {
      if (req.method === "GET" && reqPath === "/api/orders/email-status") {
        return sendJson(res, 200, { ok: true, ...smtpMailer.getPublicEmailStatus() });
      }
      if (req.method === "POST" && reqPath === "/api/orders/email-config") {
        const body = await readJsonBody(req);
        const status = smtpMailer.saveSmtpConfig(body);
        return sendJson(res, 200, { ok: true, ...status });
      }
      if (req.method === "POST" && reqPath === "/api/orders/send-email") {
        const body = await readJsonBody(req);
        const result = await smtpMailer.sendMail({
          toEmail: body.toEmail,
          subject: body.subject,
          body: body.body
        });
        return sendJson(res, 200, { ok: true, ...result });
      }
      return sendJson(res, 404, { ok: false, error: "Unknown order endpoint" });
    } catch (apiErr) {
      return sendJson(res, 400, { ok: false, error: apiErr.message });
    }
  }

  if (reqPath === "/" || reqPath === "") reqPath = "/index.html";

  // Security check: prevent directory traversal
  const safePath = path.normalize(path.join(ROOT, reqPath));
  if (!safePath.startsWith(ROOT)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    return res.end("Forbidden");
  }

  fs.stat(safePath, (err, stats) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      return res.end(`404 Not Found: ${reqPath}`);
    }

    let filePath = safePath;
    if (stats.isDirectory()) {
      filePath = path.join(safePath, "index.html");
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";

    fs.readFile(filePath, (readErr, content) => {
      if (readErr) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        return res.end(`Server Error: ${readErr.code}`);
      }

      // Add CORS and caching headers
      res.writeHead(200, {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-cache, no-store, must-revalidate"
      });
      res.end(content);
    });
  });
});

server.listen(PORT, HOST, () => {
  notifyWorker.start();
  console.log(`\n======================================================`);
  console.log(`  🛒 StoreWise Server is running!`);
  console.log(`  URL: http://localhost:${PORT}`);
  console.log(`  - Camera & Barcode Scanner: ENABLED (Secure Origin)`);
  console.log(`  - Supabase Auth Redirects:  ENABLED`);
  console.log(`  - Direct Purchase Order Email: ENABLED`);
  console.log(`  - Background Desktop Alerts: ENABLED`);
  console.log(`======================================================\n`);
});

