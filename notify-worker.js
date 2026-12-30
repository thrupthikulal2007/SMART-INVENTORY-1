// ============================================================
//  StoreWise – Background Desktop Notification Worker (Node.js)
//  Runs inside server.js so shopkeepers receive Windows desktop
//  alerts for Expired, Expiring Soon, Low Stock, Out of Stock,
//  and Khata dues even when the browser tab is closed.
// ============================================================

const fs = require("fs");
const path = require("path");
const https = require("https");
const { execFile } = require("child_process");

const ROOT = __dirname;
const STATE_FILE = path.join(ROOT, ".storewise-notify-state.json");
const CONFIG_FILE = path.join(ROOT, "js", "config.js");

const DEFAULT_PREFS = {
  enabled: true,
  intervalMinutes: 15,
  cooldownHours: 4,
  expiringDays: 7,
  expired: true,
  expiringSoon: true,
  lowStock: true,
  outOfStock: true,
  khataDue: true,
  dailySummary: false
};

let timerHandle = null;
let checkInFlight = false;

function readSupabaseConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_FILE, "utf8");
    const urlMatch = raw.match(/SUPABASE_URL\s*=\s*["']([^"']+)["']/);
    const keyMatch = raw.match(/SUPABASE_ANON_KEY\s*=\s*["']([^"']+)["']/);
    return {
      url: urlMatch ? urlMatch[1].trim() : "",
      anonKey: keyMatch ? keyMatch[1].trim() : ""
    };
  } catch {
    return { url: "", anonKey: "" };
  }
}

function loadState() {
  try {
    if (!fs.existsSync(STATE_FILE)) return defaultState();
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    return {
      session: parsed.session || null,
      shopName: parsed.shopName || "StoreWise",
      prefs: { ...DEFAULT_PREFS, ...(parsed.prefs || {}) },
      khataSummary: parsed.khataSummary || { count: 0, totalDue: 0 },
      lastCheckAt: parsed.lastCheckAt || null,
      lastNotified: parsed.lastNotified || {},
      lastAlerts: Array.isArray(parsed.lastAlerts) ? parsed.lastAlerts : [],
      lastError: parsed.lastError || null
    };
  } catch {
    return defaultState();
  }
}

function defaultState() {
  return {
    session: null,
    shopName: "StoreWise",
    prefs: { ...DEFAULT_PREFS },
    khataSummary: { count: 0, totalDue: 0 },
    lastCheckAt: null,
    lastNotified: {},
    lastAlerts: [],
    lastError: null
  };
}

function saveState(state) {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch (err) {
    console.error("[NotifyWorker] Could not save state:", err.message);
  }
}

function httpsJson(urlStr, options = {}, bodyStr = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = https.request(
      {
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        method: options.method || "GET",
        headers: options.headers || {},
        timeout: 15000
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          let json = null;
          try {
            json = data ? JSON.parse(data) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode || 0, data: json, raw: data });
        });
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("Request timeout"));
    });
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function ensureValidAccessToken(state, cfg) {
  if (!state.session || !state.session.access_token) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = Number(state.session.expires_at || 0);

  if (expiresAt > nowSec + 120) {
    return state.session.access_token;
  }

  if (!state.session.refresh_token) {
    return state.session.access_token;
  }

  const refreshUrl = `${cfg.url}/auth/v1/token?grant_type=refresh_token`;
  const payload = JSON.stringify({ refresh_token: state.session.refresh_token });
  const res = await httpsJson(
    refreshUrl,
    {
      method: "POST",
      headers: {
        apikey: cfg.anonKey,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(payload)
      }
    },
    payload
  );

  if (res.status >= 200 && res.status < 300 && res.data && res.data.access_token) {
    state.session = {
      access_token: res.data.access_token,
      refresh_token: res.data.refresh_token || state.session.refresh_token,
      expires_at: res.data.expires_at || (nowSec + Number(res.data.expires_in || 3600)),
      user_id: res.data.user?.id || state.session.user_id
    };
    state.lastError = null;
    saveState(state);
    return state.session.access_token;
  }

  throw new Error(res.data?.error_description || res.data?.msg || "Session expired; please open StoreWise to sign in.");
}

function getLocalTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysBetweenDates(dateStr, todayStr) {
  const t1 = new Date(`${todayStr}T00:00:00`);
  const t2 = new Date(`${dateStr}T00:00:00`);
  return Math.round((t2 - t1) / 86400000);
}

function formatItemLabel(item, extra = "") {
  const brand = item.brand ? ` (${item.brand})` : "";
  return `${item.name}${brand}${extra ? ` - ${extra}` : ""}`;
}

function formatPreviewNames(items, max = 3, extraFn = null) {
  const names = items.slice(0, max).map((i) => formatItemLabel(i, extraFn ? extraFn(i) : ""));
  if (items.length > max) {
    return `${names.join(", ")} +${items.length - max} more`;
  }
  return names.join(", ");
}

function evaluateAlerts(products, salesToday, state) {
  const prefs = state.prefs || DEFAULT_PREFS;
  const todayStr = getLocalTodayStr();
  const expWindow = Math.max(1, Number(prefs.expiringDays || 7));

  const expired = [];
  const expiringSoon = [];
  const outOfStock = [];
  const lowStock = [];

  for (const p of products) {
    const qty = Number(p.quantity || 0);
    const thr = Number(p.low_stock_threshold || 0);

    if (qty <= 0) {
      outOfStock.push(p);
    } else if (qty <= thr) {
      lowStock.push(p);
    }

    if (p.expiry_date && qty > 0) {
      const diff = daysBetweenDates(String(p.expiry_date).slice(0, 10), todayStr);
      if (diff < 0) {
        expired.push({ ...p, daysLeft: diff });
      } else if (diff <= expWindow) {
        expiringSoon.push({ ...p, daysLeft: diff });
      }
    }
  }

  expired.sort((a, b) => a.daysLeft - b.daysLeft);
  expiringSoon.sort((a, b) => a.daysLeft - b.daysLeft);
  lowStock.sort((a, b) => Number(a.quantity || 0) - Number(b.quantity || 0));

  const alerts = [];

  if (prefs.expired && expired.length > 0) {
    alerts.push({
      type: "expired",
      severity: "critical",
      shortLabel: "Expired",
      title: `Expired (${expired.length})`,
      body: formatPreviewNames(expired, 3, (p) => `${Math.abs(p.daysLeft)}d ago`),
      count: expired.length,
      signature: `expired:${expired.map((p) => p.id).sort().join(",")}`,
      url: "/inventory.html?filter=expired"
    });
  }

  if (prefs.expiringSoon && expiringSoon.length > 0) {
    alerts.push({
      type: "expiring_soon",
      severity: "urgent",
      shortLabel: "Expiring soon",
      title: `Expiring Soon (${expiringSoon.length})`,
      body: formatPreviewNames(expiringSoon, 3, (p) => (p.daysLeft === 0 ? "today" : `${p.daysLeft}d left`)),
      count: expiringSoon.length,
      signature: `expSoon:${expiringSoon.map((p) => p.id).sort().join(",")}`,
      url: "/inventory.html?filter=expiring_soon"
    });
  }

  if (prefs.lowStock && lowStock.length > 0) {
    alerts.push({
      type: "low_stock",
      severity: "warning",
      shortLabel: "Low stock",
      title: `Low Stock (${lowStock.length})`,
      body: formatPreviewNames(lowStock, 3, (p) => `${Math.round(Number(p.quantity || 0))} ${p.unit || ""}`.trim()),
      count: lowStock.length,
      signature: `low:${lowStock.map((p) => p.id).sort().join(",")}`,
      url: "/reorder.html?filter=low_stock"
    });
  }

  if (prefs.outOfStock && outOfStock.length > 0) {
    alerts.push({
      type: "out_of_stock",
      severity: "critical",
      shortLabel: "Out of stock",
      title: `Out of Stock (${outOfStock.length})`,
      body: formatPreviewNames(outOfStock, 3, () => "0 left"),
      count: outOfStock.length,
      signature: `oos:${outOfStock.map((p) => p.id).sort().join(",")}`,
      url: "/reorder.html?filter=out_of_stock"
    });
  }

  const khata = state.khataSummary || { count: 0, totalDue: 0, overdueItems: [] };
  const overdueItems = Array.isArray(khata.overdueItems) ? khata.overdueItems : [];
  if (prefs.khataDue && overdueItems.length > 0) {
    const preview = overdueItems
      .slice(0, 3)
      .map((c) => `${c.name}${c.phone ? ` (${c.phone})` : ""} - ₹${Number(c.due || 0).toFixed(0)} (${c.days}d)`)
      .join(", ");
    alerts.push({
      type: "khata_overdue_3d",
      severity: "urgent",
      shortLabel: "Khata 3d reminder",
      title: `Khata 3-Day Reminder (${overdueItems.length})`,
      body: preview + (overdueItems.length > 3 ? ` +${overdueItems.length - 3} more` : ""),
      count: overdueItems.length,
      signature: `khata3d:${overdueItems.map((c) => `${c.name}:${Math.round(Number(c.due || 0))}:${Math.floor(Number(c.days || 3) / 3)}`).sort().join(",")}`,
      url: "/index.html#khata"
    });
  } else if (prefs.khataDue && Number(khata.totalDue || 0) > 0) {
    const dueStr = `₹${Number(khata.totalDue).toFixed(2)}`;
    alerts.push({
      type: "khata_due",
      severity: "info",
      shortLabel: "Khata due",
      title: `Pending Khata Dues (${dueStr})`,
      body: `${khata.count || 1} customer(s) have unpaid credit balance.`,
      count: Number(khata.count || 1),
      signature: `khata:${khata.count}:${Math.round(Number(khata.totalDue))}`,
      url: "/index.html#khata"
    });
  }

  if (prefs.dailySummary && Array.isArray(salesToday)) {
    const hour = new Date().getHours();
    if (hour >= 20) {
      const revenue = salesToday.reduce((sum, s) => sum + Number(s.total_amount || 0), 0);
      alerts.push({
        type: "daily_summary",
        severity: "info",
        title: `Today's Sales Summary (${todayStr})`,
        body: `${salesToday.length} bill(s) completed • Revenue: ₹${revenue.toFixed(2)}`,
        count: salesToday.length,
        signature: `summary:${todayStr}`,
        url: "/sales.html"
      });
    }
  }

  return alerts;
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sendWindowsDesktopNotification(title, message) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      return resolve({ sent: false, reason: "non-win32" });
    }

    const safeXmlTitle = escapeXml(title);
    const safeXmlMsg = escapeXml(message);
    const safeBalloonTitle = String(title || "StoreWise").replace(/'/g, "''").slice(0, 63);
    const safeBalloonMsg = String(message || "").replace(/'/g, "''").slice(0, 255);

    const psScript = `
$ErrorActionPreference = 'Stop'
$sent = $false
try {
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
  $template = @"
<toast duration="long">
  <visual>
    <binding template="ToastGeneric">
      <text>${safeXmlTitle}</text>
      <text>${safeXmlMsg}</text>
    </binding>
  </visual>
</toast>
"@
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml($template)
  $toast = New-Object Windows.UI.Notifications.ToastNotification $xml
  $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
  $sent = $true
} catch {
  $sent = $false
}
if (-not $sent) {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $notify = New-Object System.Windows.Forms.NotifyIcon
  $notify.Icon = [System.Drawing.SystemIcons]::Information
  $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Warning
  $notify.BalloonTipTitle = '${safeBalloonTitle}'
  $notify.BalloonTipText = '${safeBalloonMsg}'
  $notify.Visible = $true
  $notify.ShowBalloonTip(8000)
  Start-Sleep -Seconds 6
  $notify.Dispose()
}
Write-Output 'NOTIFIED'
`;

    const encoded = Buffer.from(psScript, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
      { timeout: 15000 },
      (err, stdout) => {
        if (err) {
          console.error("[NotifyWorker] PowerShell notification failed:", err.message);
          return resolve({ sent: false, error: err.message });
        }
        resolve({ sent: true, output: String(stdout || "").trim() });
      }
    );
  });
}

async function runCheck({ forceNotify = false, reason = "scheduled" } = {}) {
  if (checkInFlight) {
    return { skipped: true, reason: "check-in-flight" };
  }
  checkInFlight = true;

  try {
    const state = loadState();
    const cfg = readSupabaseConfig();

    if (!cfg.url || !cfg.anonKey) {
      return { ok: false, error: "Supabase config missing." };
    }
    if (!state.session || !state.session.access_token) {
      return { ok: false, error: "No active StoreWise session synced yet. Sign in on StoreWise once to enable background alerts." };
    }
    if (!state.prefs.enabled && !forceNotify) {
      return { ok: true, disabled: true, alerts: state.lastAlerts || [] };
    }

    const token = await ensureValidAccessToken(state, cfg);
    const headers = {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${token}`
    };

    // Paginate in 1000-row chunks so no product is skipped
    const pageSize = 1000;
    let allProducts = [];
    let offset = 0;
    while (true) {
      const prodUrl = `${cfg.url}/rest/v1/products?select=id,name,brand,category,quantity,unit,low_stock_threshold,expiry_date,selling_price,purchase_price&archived_at=is.null&limit=${pageSize}&offset=${offset}`;
      const prodRes = await httpsJson(prodUrl, { headers });
      if (prodRes.status < 200 || prodRes.status >= 300 || !Array.isArray(prodRes.data)) {
        throw new Error(prodRes.data?.message || `Products fetch failed (${prodRes.status})`);
      }
      allProducts = allProducts.concat(prodRes.data);
      if (prodRes.data.length < pageSize) break;
      offset += pageSize;
    }

    const prodRes = { data: allProducts };

    let salesToday = null;
    if (state.prefs.dailySummary) {
      const todayStr = getLocalTodayStr();
      const startIso = new Date(`${todayStr}T00:00:00`).toISOString();
      const salesUrl = `${cfg.url}/rest/v1/sales?select=id,total_amount,created_at&status=eq.completed&created_at=gte.${encodeURIComponent(startIso)}&limit=500`;
      const salesRes = await httpsJson(salesUrl, { headers });
      if (salesRes.status >= 200 && salesRes.status < 300 && Array.isArray(salesRes.data)) {
        salesToday = salesRes.data;
      }
    }

    const alerts = evaluateAlerts(prodRes.data, salesToday, state);
    state.lastCheckAt = new Date().toISOString();
    state.lastAlerts = alerts;
    state.lastError = null;

    const cooldownMs = Math.max(1, Number(state.prefs.cooldownHours || 4)) * 3600 * 1000;
    const now = Date.now();
    const toSend = [];

    for (const alert of alerts) {
      if (alert.type === "daily_summary") {
        const prev = state.lastNotified[alert.type];
        if (forceNotify || !prev || prev.signature !== alert.signature) {
          toSend.push(alert);
        }
        continue;
      }

      const prev = state.lastNotified[alert.type];
      const changed = !prev || prev.signature !== alert.signature;
      const cooledDown = !prev || (now - Number(prev.sentAt || 0)) >= cooldownMs;
      if (forceNotify || changed || cooledDown) {
        toSend.push(alert);
      }
    }

    const sentResults = [];
    if (toSend.length > 0) {
      // Build a simple, readable Windows notification with Expired, Expiring soon, and Low stock
      const priorityOrder = ["expired", "expiring_soon", "low_stock", "out_of_stock", "khata_overdue_3d", "khata_due", "daily_summary"];
      toSend.sort((a, b) => priorityOrder.indexOf(a.type) - priorityOrder.indexOf(b.type));

      const primary = toSend[0];
      let title = `${state.shopName || "StoreWise"}: ${primary.title}`;
      let body = primary.body;
      if (toSend.length > 1) {
        title = `${state.shopName || "StoreWise"} Stock Alert`;
        body = toSend
          .slice(0, 4)
          .map((a) => `${a.shortLabel || a.title}: ${a.body}`)
          .join("\n");
      }

      const notifyRes = await sendWindowsDesktopNotification(title, body);
      sentResults.push({ title, body, ...notifyRes });

      if (notifyRes.sent) {
        for (const a of toSend) {
          state.lastNotified[a.type] = { signature: a.signature, sentAt: now };
        }
      }
    }

    saveState(state);
    return {
      ok: true,
      reason,
      checkedAt: state.lastCheckAt,
      alerts,
      sent: sentResults
    };
  } catch (err) {
    const state = loadState();
    state.lastError = err.message;
    saveState(state);
    console.error("[NotifyWorker] Check error:", err.message);
    return { ok: false, error: err.message };
  } finally {
    checkInFlight = false;
  }
}

function rescheduleTimer() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  const state = loadState();
  const mins = Math.max(1, Math.min(240, Number(state.prefs?.intervalMinutes || 15)));
  timerHandle = setInterval(() => {
    runCheck({ forceNotify: false, reason: "interval" });
  }, mins * 60 * 1000);
}

function syncFromClient(payload = {}) {
  const state = loadState();
  if (payload.session && payload.session.access_token) {
    state.session = {
      access_token: payload.session.access_token,
      refresh_token: payload.session.refresh_token || state.session?.refresh_token || null,
      expires_at: Number(payload.session.expires_at || 0),
      user_id: payload.session.user_id || state.session?.user_id || null
    };
  }
  if (payload.shopName) {
    state.shopName = String(payload.shopName).slice(0, 80);
  }
  if (payload.prefs && typeof payload.prefs === "object") {
    state.prefs = { ...DEFAULT_PREFS, ...state.prefs, ...payload.prefs };
  }
  if (payload.khataSummary && typeof payload.khataSummary === "object") {
    state.khataSummary = {
      count: Number(payload.khataSummary.count || 0),
      totalDue: Number(payload.khataSummary.totalDue || 0),
      overdueItems: Array.isArray(payload.khataSummary.overdueItems) ? payload.khataSummary.overdueItems : []
    };
  }
  state.lastError = null;
  saveState(state);
  rescheduleTimer();
  return getPublicStatus();
}

function clearSession() {
  const state = loadState();
  state.session = null;
  state.lastAlerts = [];
  state.lastNotified = {};
  state.lastError = null;
  saveState(state);
  return getPublicStatus();
}

function getPublicStatus() {
  const state = loadState();
  return {
    hasSession: Boolean(state.session && state.session.access_token),
    shopName: state.shopName,
    prefs: state.prefs,
    khataSummary: state.khataSummary,
    lastCheckAt: state.lastCheckAt,
    lastAlerts: state.lastAlerts || [],
    lastError: state.lastError || null
  };
}

async function sendTestNotification() {
  const state = loadState();
  const shop = state.shopName || "StoreWise";
  return sendWindowsDesktopNotification(
    `${shop} — Background Alerts Active!`,
    "You will now receive Windows notifications for Expired items, Low Stock, and Pending Khata even when the website is closed."
  );
}

function start() {
  rescheduleTimer();
  // Run an initial check 8 seconds after server boot if a session was previously synced
  setTimeout(() => {
    const st = loadState();
    if (st.session && st.session.access_token && st.prefs?.enabled) {
      runCheck({ forceNotify: false, reason: "startup" });
    }
  }, 8000);
}

module.exports = {
  start,
  syncFromClient,
  clearSession,
  runCheck,
  sendTestNotification,
  getPublicStatus
};
