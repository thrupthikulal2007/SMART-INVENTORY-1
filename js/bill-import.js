// ============================================================
//  StoreWise – Supplier Bill & Invoice Scanner + Bulk CSV Engine
//  Features:
//  1. 100-Product Starter CSV Template Generator
//  2. High-Capacity Bulk CSV Importer (supports 100+ items at once)
//  3. AI / OCR PDF & Image Purchase Invoice Scanner
//  4. Interactive Review & Profit Margin Adjuster before saving to DB
// ============================================================

(function () {
  "use strict";

  const client = () => window.storeWiseSupabase;

  let invoiceParsedItems = [];
  let invoiceActiveMarkup = 20; // Default 20% retail profit margin

  // ── Helper: Format Currency ─────────────────────────────────
  function fmt(n) {
    return "₹" + Number(n || 0).toFixed(2);
  }

  function escHtml(v) {
    return String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  // ── 1. 100-Item CSV Starter Template Generator ──────────────
  function download100ItemCsvTemplate() {
    const headers = [
      "name",
      "category",
      "brand",
      "unit",
      "quantity",
      "low_stock_threshold",
      "purchase_price",
      "selling_price",
      "sku",
      "barcode",
      "expiry_date"
    ];

    // 25 Popular Supermarket Staples pre-filled with accurate rates and categories
    const sampleItems = [
      ["Aashirvaad Shudh Chakki Atta 10kg", "Groceries", "Aashirvaad", "kg", 20, 5, 390.00, 440.00, "ATT-10K", "8901030012341", "2027-06-30"],
      ["India Gate Basmati Rice 5kg", "Groceries", "India Gate", "kg", 15, 4, 380.00, 430.00, "RIC-5K", "8901030012342", "2027-12-31"],
      ["Fortune Sunlite Refined Sunflower Oil 1L", "Groceries", "Fortune", "litre", 30, 8, 125.00, 145.00, "OIL-1L", "8901030012343", "2027-08-15"],
      ["Tata Salt Vacuum Evaporated 1kg", "Groceries", "Tata", "packet", 50, 15, 23.00, 28.00, "SLT-1K", "8901030012344", "2028-01-01"],
      ["Maggi 2-Minute Masala Noodles 70g", "Snacks", "Nestle", "packet", 96, 24, 11.50, 14.00, "MAG-70G", "8901030012345", "2027-05-20"],
      ["Parle-G Gold Glucose Biscuits 800g", "Snacks", "Parle", "packet", 40, 10, 72.00, 85.00, "PAR-800", "8901030012346", "2027-04-10"],
      ["Brooke Bond Red Label Tea 500g", "Beverages", "Brooke Bond", "packet", 25, 6, 240.00, 275.00, "TEA-500", "8901030012347", "2027-11-30"],
      ["Nescafe Classic Instant Coffee 50g", "Beverages", "Nescafe", "bottle", 20, 5, 140.00, 165.00, "COF-50G", "8901030012348", "2027-09-15"],
      ["Amul Taaza Homogenised Toned Milk 1L", "Beverages", "Amul", "packet", 40, 10, 52.00, 56.00, "MLK-1L", "8901030012349", "2027-02-28"],
      ["Surf Excel Easy Wash Detergent Powder 1kg", "Household items", "Surf Excel", "packet", 20, 5, 128.00, 145.00, "DET-1K", "8901030012350", "2028-03-31"],
      ["Dettol Original Bathing Soap 125g Pack of 3", "Household items", "Dettol", "box", 30, 8, 135.00, 160.00, "SOP-125", "8901030012351", "2028-06-30"],
      ["Vim Lemon Dishwash Bar 300g", "Household items", "Vim", "piece", 50, 15, 28.00, 35.00, "VIM-300", "8901030012352", "2028-02-15"],
      ["Haldirams Nagpur Bhujia Sev 400g", "Snacks", "Haldirams", "packet", 30, 8, 95.00, 115.00, "BHU-400", "8901030012353", "2027-07-20"],
      ["Britannia Good Day Butter Cookies 200g", "Snacks", "Britannia", "packet", 40, 10, 38.00, 45.00, "BRT-200", "8901030012354", "2027-05-15"],
      ["Everest Turmeric Powder Haldi 100g", "Groceries", "Everest", "packet", 40, 10, 28.00, 35.00, "EVR-100", "8901030012355", "2028-01-31"],
      ["Toor Dal Arhar Premium 1kg", "Groceries", "StoreWise", "kg", 35, 10, 145.00, 170.00, "TRD-1K", "8901030012356", "2027-10-15"],
      ["Moong Dal Dhuli 1kg", "Groceries", "StoreWise", "kg", 30, 8, 115.00, 135.00, "MNG-1K", "8901030012357", "2027-10-15"],
      ["Sugar Madhur Pure and Hygienic 1kg", "Groceries", "Madhur", "kg", 50, 15, 42.00, 50.00, "SGR-1K", "8901030012358", "2028-05-20"],
      ["Coca Cola Soft Drink 750ml", "Beverages", "Coca Cola", "bottle", 48, 12, 35.00, 45.00, "COK-750", "8901030012359", "2027-06-15"],
      ["Thums Up Charged 750ml", "Beverages", "Thums Up", "bottle", 48, 12, 35.00, 45.00, "THU-750", "8901030012360", "2027-06-15"],
      ["Lays Classic Salted Potato Chips 50g", "Snacks", "Lays", "packet", 60, 15, 16.50, 20.00, "LAY-50G", "8901030012361", "2027-04-30"],
      ["Kurkure Masala Munch Crisps 90g", "Snacks", "Kurkure", "packet", 60, 15, 16.50, 20.00, "KUR-90G", "8901030012362", "2027-04-30"],
      ["Harpic Power Plus 10X Toilet Cleaner 500ml", "Household items", "Harpic", "bottle", 25, 6, 85.00, 105.00, "HRP-500", "8901030012363", "2028-09-30"],
      ["Colgate Strong Teeth Dental Cream 200g", "Household items", "Colgate", "box", 30, 8, 105.00, 125.00, "COL-200", "8901030012364", "2028-07-31"],
      ["Whisper Choice Ultra Sanitary Pads Pack of 6", "Household items", "Whisper", "packet", 35, 10, 45.00, 55.00, "WHS-6PK", "8901030012365", "2028-11-30"]
    ];

    // Rows 26 to 100 with category blueprints for quick pasting
    const categoryCycle = ["Groceries", "Snacks", "Beverages", "Household items"];
    const unitCycle = ["packet", "piece", "kg", "bottle", "box", "litre"];

    const allRows = [...sampleItems];
    for (let i = 26; i <= 100; i++) {
      const cat = categoryCycle[(i - 1) % categoryCycle.length];
      const unt = unitCycle[(i - 1) % unitCycle.length];
      allRows.push([
        `Product Item ${i}`,
        cat,
        "",
        unt,
        10,
        3,
        50.00,
        60.00,
        `SKU-${1000 + i}`,
        "",
        ""
      ]);
    }

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [
        headers.join(","),
        ...allRows.map((row) =>
          row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(",")
        )
      ].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "StoreWise_100_Products_Template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // ── 2. Modal Markup Injection ───────────────────────────────
  function ensureBillModalExists() {
    if (document.getElementById("billImportModal")) return;

    const modalHtml = `
      <div id="billImportModal" class="modal-overlay" style="display:none;" role="dialog" aria-modal="true">
        <div class="modal-card" style="max-width:960px; width:95vw;">
          <div class="modal-header">
            <h2>🧾 Auto-Import Supplier Bill / Invoice</h2>
            <button id="closeBillImportModal" type="button" class="close-btn" aria-label="Close">&times;</button>
          </div>

          <div style="padding:16px;">
            <!-- Step 1: Upload Zone -->
            <div id="billUploadStep">
              <p style="margin:0 0 10px 0; font-size:13px; color:var(--muted);">
                Upload a <strong>PDF invoice</strong> or <strong>photo/image of a paper bill</strong> from your wholesaler (Udaan, Metro, Tally bill, distributor challan). StoreWise will automatically extract all items, quantities, and rates!
              </p>

              <div id="billDropzone" class="upload-dropzone">
                <span class="upload-dropzone-icon">📄 📷</span>
                <strong style="font-size:15px; display:block; margin-bottom:4px;">Drag &amp; drop Supplier Bill (PDF or Photo) here</strong>
                <span style="font-size:13px; color:var(--muted);">or click to browse from your computer / phone</span>
                <input type="file" id="billFileInput" accept=".pdf,image/png,image/jpeg,image/jpg,image/webp" style="display:none;">
              </div>

              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-top:10px;">
                <span style="font-size:12px; color:var(--muted);">Supported formats: PDF, JPG, PNG, WEBP</span>
                <button id="downloadCsvTemplateLink" type="button" class="secondary-button" style="margin:0; font-size:12px;">
                  📥 Need a bulk CSV instead? Download 100-Item Template
                </button>
              </div>

              <!-- OCR Progress indicator -->
              <div id="ocrProgress" class="ocr-progress-container">
                <div style="display:flex; justify-content:space-between; align-items:center; font-size:13px;">
                  <strong id="ocrStatusText">Reading bill text…</strong>
                  <span id="ocrPercentText">0%</span>
                </div>
                <div class="ocr-progress-bar-bg">
                  <div id="ocrProgressBar" class="ocr-progress-bar-fill"></div>
                </div>
              </div>
            </div>

            <!-- Step 2: Review & Confirm Table (hidden initially) -->
            <div id="billReviewStep" style="display:none;">
              <div class="subpanel-card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
                <div>
                  <span style="font-size:12px; color:var(--muted); font-weight:600;">Items Detected:</span>
                  <strong id="billDetectedCount" class="accent-blue" style="font-size:16px; margin-left:6px;">0 items</strong>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                  <span style="font-size:12px; font-weight:600; color:var(--muted);">Set Retail Markup:</span>
                  <button type="button" class="markup-pill" data-pct="15">+15%</button>
                  <button type="button" class="markup-pill active" data-pct="20">+20%</button>
                  <button type="button" class="markup-pill" data-pct="25">+25%</button>
                  <button type="button" class="markup-pill" data-pct="30">+30%</button>
                </div>
              </div>

              <p style="font-size:12px; color:var(--muted); margin:0 0 10px 0;">
                Review item details below. If a product already exists in your store, its stock quantity will be increased automatically!
              </p>

              <div style="max-height:360px; overflow-y:auto; border:1px solid var(--border); border-radius:8px;">
                <table class="modal-table" id="billParsedTable">
                  <thead>
                    <tr>
                      <th style="width:28%;">Product Name</th>
                      <th>Category</th>
                      <th>Unit</th>
                      <th style="width:12%;">Bill Qty</th>
                      <th style="width:14%;">Purchase Rate (₹)</th>
                      <th style="width:14%;">Selling Price (₹)</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody id="billParsedTableBody"></tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="modal-actions" style="padding:12px 16px; display:flex; justify-content:space-between; align-items:center;">
            <button id="billBackUploadBtn" type="button" class="secondary-button" style="display:none; margin:0;">← Upload Another Bill</button>
            <div style="display:flex; gap:8px; margin-left:auto;">
              <button id="saveBillItemsToDbBtn" type="button" class="btn-pos" style="display:none;">
                💾 Confirm &amp; Save All to Inventory
              </button>
              <button id="dismissBillImportBtn" type="button" class="secondary-button" style="margin:0;">Close</button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", modalHtml);
  }

  // ── 3. Open / Close Modal ───────────────────────────────────
  function openBillImportModal() {
    ensureBillModalExists();
    const modal = document.getElementById("billImportModal");
    if (!modal) return;

    // Reset state
    document.getElementById("billUploadStep").style.display = "block";
    document.getElementById("billReviewStep").style.display = "none";
    document.getElementById("billBackUploadBtn").style.display = "none";
    document.getElementById("saveBillItemsToDbBtn").style.display = "none";
    document.getElementById("ocrProgress").style.display = "none";
    invoiceParsedItems = [];

    modal.style.display = "flex";
  }

  function closeBillImportModal() {
    const modal = document.getElementById("billImportModal");
    if (modal) modal.style.display = "none";
  }

  // ── 4. Smart Category & Unit Classifier ─────────────────────
  function classifyCategory(name) {
    const s = String(name || "").toLowerCase();
    if (
      s.includes("tea") || s.includes("coffee") || s.includes("milk") ||
      s.includes("juice") || s.includes("coke") || s.includes("cola") ||
      s.includes("pepsi") || s.includes("sprite") || s.includes("water") ||
      s.includes("shake") || s.includes("drink") || s.includes("bournvita")
    ) {
      return "Beverages";
    }
    if (
      s.includes("biscuit") || s.includes("cookie") || s.includes("chips") ||
      s.includes("maggi") || s.includes("noodle") || s.includes("kurkure") ||
      s.includes("bhujia") || s.includes("namkeen") || s.includes("snack") ||
      s.includes("wafer") || s.includes("chocolate") || s.includes("candy")
    ) {
      return "Snacks";
    }
    if (
      s.includes("soap") || s.includes("surf") || s.includes("detergent") ||
      s.includes("harpic") || s.includes("vim") || s.includes("colgate") ||
      s.includes("paste") || s.includes("shampoo") || s.includes("cleaner") ||
      s.includes("dettol") || s.includes("scrub") || s.includes("brush") ||
      s.includes("pad") || s.includes("sanitary") || s.includes("liquid")
    ) {
      return "Household items";
    }
    return "Groceries";
  }

  function normalizeUnit(unitStr, nameStr) {
    const u = String(unitStr || "").toLowerCase();
    const n = String(nameStr || "").toLowerCase();
    if (u.includes("kg") || n.includes(" kg")) return "kg";
    if (u.includes("gm") || u.includes(" g") || n.includes(" gm") || n.includes(" g")) return "g";
    if (u.includes("ltr") || u.includes("l") || n.includes(" ltr") || n.includes(" 1l")) return "litre";
    if (u.includes("ml") || n.includes(" ml")) return "ml";
    if (u.includes("pkt") || u.includes("pack") || u.includes("pouch")) return "packet";
    if (u.includes("box") || u.includes("carton") || u.includes("ctn")) return "box";
    if (u.includes("btl") || u.includes("bot")) return "bottle";
    return "piece";
  }

  // ── 5. Invoice Text Line Item Parser ────────────────────────
  function parseInvoiceText(rawText) {
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const results = [];

    // Stop words that are headers, footers, taxes, bank details
    const stopWords = [
      "total", "subtotal", "tax", "gst", "cgst", "sgst", "igst",
      "invoice", "date", "bill no", "phone", "mobile", "address",
      "pan", "fssai", "bank", "ifsc", "round", "grand", "terms",
      "signature", "hsn", "sac", "amount in words", "e.&o.e",
      "sr no", "item description", "particulars", "rate", "qty"
    ];

    lines.forEach((line) => {
      const lower = line.toLowerCase();

      // Skip lines that have pure stop words or short labels
      if (stopWords.some((sw) => lower.startsWith(sw) || lower === sw)) return;
      if (line.length < 6) return;

      // Extract all numeric tokens (integers and floats)
      // Example line: "1  Aashirvaad Atta 10kg  10  PCS  390.00  3900.00"
      // or "India Gate Rice 5kg, Qty: 20, Rate: 380"
      const numberMatches = [...line.matchAll(/\b(\d+(?:\.\d{1,3})?)\b/g)].map((m) => Number(m[1]));

      if (numberMatches.length >= 2) {
        // Remove known HSN codes (usually 6 to 8 digit numbers)
        const cleanedNumbers = numberMatches.filter((num) => num < 100000);

        // Find candidate quantity: usually the first reasonable integer / small float (e.g. 1 to 500)
        // Find candidate price: usually the rate number (e.g. 10.00 to 5000.00)
        let qty = 1;
        let rate = 0;

        if (cleanedNumbers.length >= 2) {
          // If first number is serial number (e.g. 1, 2, 3), skip it
          let idx = 0;
          if (cleanedNumbers[0] >= 1 && cleanedNumbers[0] <= 50 && Number.isInteger(cleanedNumbers[0]) && lines.indexOf(line) < 50) {
            idx = 1;
          }

          if (idx < cleanedNumbers.length) {
            qty = cleanedNumbers[idx];
            rate = cleanedNumbers[idx + 1] || 0;
          }
        }

        // Clean name by removing prices, serial numbers and units
        let name = line
          .replace(/^\d+[\.\)\s\-]+/, "") // leading "1. " or "1) "
          .replace(/\b(hsn|sac)[\s:]*\d+/gi, "")
          .replace(/\b\d+(\.\d{1,2})?\s*(pcs|kg|g|pkt|box|bottle|ltr|ml|nos)?\b/gi, "")
          .replace(/[\|\t]/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim();

        // Sanity checks on parsed item
        if (name.length >= 3 && rate > 0 && qty > 0 && !stopWords.some((sw) => name.toLowerCase() === sw)) {
          const category = classifyCategory(name);
          const unit = normalizeUnit(line, name);
          const sellPrice = parseFloat((rate * (1 + invoiceActiveMarkup / 100)).toFixed(2));

          // Check if item already exists in local products cache
          const existing = (window.allProducts || []).find(
            (p) => p.name.toLowerCase().trim() === name.toLowerCase().trim()
          );

          results.push({
            id: "inv_" + Date.now() + "_" + Math.floor(Math.random() * 10000),
            name: name,
            category: existing ? existing.category : category,
            unit: existing ? existing.unit : unit,
            quantity: qty,
            purchase_price: rate,
            selling_price: sellPrice,
            isExisting: !!existing,
            existingProductId: existing ? existing.id : null,
            existingCurrentStock: existing ? Number(existing.quantity) : 0
          });
        }
      }
    });

    return results;
  }

  // ── 6. PDF and OCR Extractors ───────────────────────────────
  function withTimeout(promise, ms, label) {
    return Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms)
      )
    ]);
  }

  function reconstructPdfPageLines(contentItems) {
    const rows = [];
    for (const item of contentItems || []) {
      const str = String(item?.str || "").trim();
      if (!str) continue;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5] / 4) * 4 : 0;
      const x = Array.isArray(item.transform) ? item.transform[4] : 0;
      let row = rows.find((r) => Math.abs(r.y - y) <= 4);
      if (!row) {
        row = { y, parts: [] };
        rows.push(row);
      }
      row.parts.push({ x, str });
    }
    rows.sort((a, b) => b.y - a.y);
    return rows
      .map((r) =>
        r.parts
          .sort((a, b) => a.x - b.x)
          .map((p) => p.str)
          .join(" ")
      )
      .join("\n");
  }

  async function openPdfDocument(uint8Data, progressEl, percentEl, statusEl) {
    const baseOpts = {
      data: uint8Data,
      isEvalSupported: false
    };

    const loadWithOpts = async (opts, timeoutMs) => {
      const task = window.pdfjsLib.getDocument(opts);
      task.onProgress = (p) => {
        if (p && p.total > 0) {
          const pct = Math.min(45, 10 + Math.round((p.loaded / p.total) * 35));
          if (progressEl) progressEl.style.width = `${pct}%`;
          if (percentEl) percentEl.textContent = `${pct}%`;
        }
      };
      return withTimeout(task.promise, timeoutMs, "PDF loading");
    };

    try {
      return await loadWithOpts(baseOpts, 12000);
    } catch (firstErr) {
      console.warn("PDF worker load failed or timed out, retrying without worker:", firstErr.message);
      if (statusEl) statusEl.textContent = "Worker slow — retrying PDF in fast mode…";
      if (progressEl) progressEl.style.width = "25%";
      if (percentEl) percentEl.textContent = "25%";
      // Clone buffer because pdf.js may detach the first ArrayBuffer on worker transfer
      return await loadWithOpts({ ...baseOpts, data: uint8Data.slice(), disableWorker: true }, 20000);
    }
  }

  async function extractTextFromPdf(file) {
    if (!window.pdfjsLib) {
      throw new Error("PDF processing library did not load. Check your internet connection and reload the page.");
    }

    const progressEl = document.getElementById("ocrProgressBar");
    const percentEl = document.getElementById("ocrPercentText");
    const statusEl = document.getElementById("ocrStatusText");

    if (statusEl) statusEl.textContent = `Reading ${file.name}…`;
    if (progressEl) progressEl.style.width = "15%";
    if (percentEl) percentEl.textContent = "15%";

    const arrayBuffer = await file.arrayBuffer();
    const uint8Data = new Uint8Array(arrayBuffer);

    const pdf = await openPdfDocument(uint8Data, progressEl, percentEl, statusEl);
    let fullText = "";

    const totalPages = Math.min(pdf.numPages, 25);
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      if (statusEl) statusEl.textContent = `Extracting page ${pageNum} of ${totalPages}…`;
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const pageText = reconstructPdfPageLines(content.items);
      if (pageText.trim()) {
        fullText += pageText + "\n";
      }

      const pct = 45 + Math.round((pageNum / totalPages) * 45);
      if (progressEl) progressEl.style.width = `${pct}%`;
      if (percentEl) percentEl.textContent = `${pct}%`;
    }

    // Scanned image-only PDF fallback (no embedded text on page 1)
    if (!fullText.trim() && window.Tesseract && pdf.numPages >= 1) {
      if (statusEl) statusEl.textContent = "Scanned PDF detected — running fast OCR on page 1…";
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      fullText = await extractTextFromImage(canvas);
    }

    if (progressEl) progressEl.style.width = "95%";
    if (percentEl) percentEl.textContent = "95%";
    return fullText;
  }

  async function extractTextFromImage(fileOrCanvas) {
    if (!window.Tesseract) {
      throw new Error("OCR Scanner library is still loading. Please try again in a moment.");
    }

    const progressEl = document.getElementById("ocrProgressBar");
    const percentEl = document.getElementById("ocrPercentText");
    const statusEl = document.getElementById("ocrStatusText");

    const logger = (m) => {
      if (!m) return;
      if (m.status === "loading tesseract core" || m.status === "initializing tesseract" || m.status === "loading language traineddata") {
        const pct = Math.max(15, Math.min(40, Math.round((m.progress || 0.2) * 40)));
        if (progressEl) progressEl.style.width = `${pct}%`;
        if (percentEl) percentEl.textContent = `${pct}%`;
        if (statusEl) statusEl.textContent = `Preparing OCR engine (${pct}%)…`;
      } else if (m.status === "recognizing text") {
        const pct = 40 + Math.round((m.progress || 0) * 55);
        if (progressEl) progressEl.style.width = `${pct}%`;
        if (percentEl) percentEl.textContent = `${pct}%`;
        if (statusEl) statusEl.textContent = `Scanning bill with OCR (${pct}%)…`;
      }
    };

    const worker = await withTimeout(
      window.Tesseract.createWorker("eng", 1, { logger }),
      25000,
      "OCR engine startup"
    );
    try {
      const ret = await withTimeout(worker.recognize(fileOrCanvas), 60000, "Bill OCR scan");
      return ret.data.text || "";
    } finally {
      await worker.terminate().catch(() => {});
    }
  }

  // ── 7. Render Parsed Items Review Table ─────────────────────
  function renderParsedItemsTable() {
    const tbody = document.getElementById("billParsedTableBody");
    const countEl = document.getElementById("billDetectedCount");
    if (!tbody) return;

    if (countEl) {
      countEl.textContent = `${invoiceParsedItems.length} items detected`;
    }

    if (!invoiceParsedItems.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center; padding:28px; color:var(--muted);">
            No line items could be automatically detected from this bill.<br>
            <small>Try uploading a clearer PDF or a well-lit photo of the invoice table.</small>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = invoiceParsedItems
      .map((item, idx) => {
        return `
          <tr data-index="${idx}">
            <td>
              <input type="text" class="bill-edit-name" data-index="${idx}" value="${escHtml(item.name)}" style="width:100%; font-weight:600;">
            </td>
            <td>
              <select class="bill-edit-cat" data-index="${idx}" style="font-size:12px; padding:4px;">
                <option value="Groceries" ${item.category === "Groceries" ? "selected" : ""}>Groceries</option>
                <option value="Beverages" ${item.category === "Beverages" ? "selected" : ""}>Beverages</option>
                <option value="Snacks" ${item.category === "Snacks" ? "selected" : ""}>Snacks</option>
                <option value="Household items" ${item.category === "Household items" ? "selected" : ""}>Household items</option>
              </select>
            </td>
            <td>
              <select class="bill-edit-unit" data-index="${idx}" style="font-size:12px; padding:4px;">
                <option value="piece" ${item.unit === "piece" ? "selected" : ""}>piece</option>
                <option value="kg" ${item.unit === "kg" ? "selected" : ""}>kg</option>
                <option value="g" ${item.unit === "g" ? "selected" : ""}>g</option>
                <option value="litre" ${item.unit === "litre" ? "selected" : ""}>litre</option>
                <option value="ml" ${item.unit === "ml" ? "selected" : ""}>ml</option>
                <option value="packet" ${item.unit === "packet" ? "selected" : ""}>packet</option>
                <option value="box" ${item.unit === "box" ? "selected" : ""}>box</option>
                <option value="bottle" ${item.unit === "bottle" ? "selected" : ""}>bottle</option>
              </select>
            </td>
            <td>
              <input type="number" min="1" step="1" class="bill-edit-qty" data-index="${idx}" value="${Math.max(1, Math.round(Number(item.quantity || 1)))}" style="width:80px; text-align:right;">
            </td>
            <td>
              <input type="number" min="0" step="0.01" class="bill-edit-buy" data-index="${idx}" value="${item.purchase_price}" style="width:85px; text-align:right;">
            </td>
            <td>
              <input type="number" min="0" step="0.01" class="bill-edit-sell" data-index="${idx}" value="${item.selling_price}" style="width:85px; text-align:right; font-weight:700; color:#16a34a;">
            </td>
            <td>
              ${
                item.isExisting
                  ? `<span class="badge-existing-stock" title="Will add ${item.quantity} to current stock of ${item.existingCurrentStock}">+ Stock (${item.existingCurrentStock})</span>`
                  : `<span class="badge-new-product">✨ New Item</span>`
              }
            </td>
            <td>
              <button type="button" class="small-button bill-remove-row" data-index="${idx}" style="background:#dc2626; color:#fff;" title="Remove this line">✕</button>
            </td>
          </tr>`;
      })
      .join("");
  }

  // ── 8. Process Uploaded File ────────────────────────────────
  async function processBillFile(file) {
    if (!file) return;

    const progressBox = document.getElementById("ocrProgress");
    const statusText = document.getElementById("ocrStatusText");
    const progressFill = document.getElementById("ocrProgressBar");
    const percentText = document.getElementById("ocrPercentText");

    if (progressBox) progressBox.style.display = "block";
    if (progressFill) progressFill.style.width = "10%";
    if (percentText) percentText.textContent = "10%";
    if (statusText) statusText.textContent = `Analyzing ${file.name}…`;

    try {
      let extractedText = "";

      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        extractedText = await extractTextFromPdf(file);
      } else {
        extractedText = await extractTextFromImage(file);
      }

      if (progressFill) progressFill.style.width = "100%";
      if (percentText) percentText.textContent = "100%";
      if (statusText) statusText.textContent = "Parsing line items…";

      invoiceParsedItems = parseInvoiceText(extractedText);

      // Transition to Step 2 (Review Table)
      document.getElementById("billUploadStep").style.display = "none";
      document.getElementById("billReviewStep").style.display = "block";
      document.getElementById("billBackUploadBtn").style.display = "inline-block";
      document.getElementById("saveBillItemsToDbBtn").style.display = "inline-block";

      renderParsedItemsTable();
    } catch (err) {
      alert("Error processing bill: " + err.message);
      if (progressBox) progressBox.style.display = "none";
    }
  }

  // ── 9. Save Confirmed Items to Supabase ──────────────────────
  async function saveInvoiceItemsToDatabase() {
    if (!invoiceParsedItems.length) {
      alert("No items to save.");
      return;
    }

    const btn = document.getElementById("saveBillItemsToDbBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Saving to Database…";
    }

    try {
      const user = window.currentUser;
      if (!user) throw new Error("Please log in first.");

      let addedCount = 0;
      let updatedCount = 0;

      for (const item of invoiceParsedItems) {
        const cleanQty = Math.max(1, Math.round(Number(item.quantity || 1)));
        if (item.isExisting && item.existingProductId) {
          // Update existing product: add quantity, update cost/sell price
          const currentStockInt = Math.max(0, Math.round(Number(item.existingCurrentStock || 0)));
          const newTotalQty = currentStockInt + cleanQty;

          const { error: updErr } = await client()
            .from("products")
            .update({
              quantity: newTotalQty,
              purchase_price: item.purchase_price,
              selling_price: item.selling_price,
              updated_at: new Date().toISOString()
            })
            .eq("id", item.existingProductId);

          if (updErr) throw updErr;

          // Record stock movement
          await client().from("stock_movements").insert({
            user_id: user.id,
            product_id: item.existingProductId,
            movement_type: "purchase",
            quantity_change: cleanQty,
            old_quantity: currentStockInt,
            new_quantity: newTotalQty,
            reason: "Supplier Bill Invoice Import"
          });

          updatedCount++;
        } else {
          // Insert new product
          const { data: newProd, error: insErr } = await client()
            .from("products")
            .insert({
              user_id: user.id,
              name: item.name,
              category: item.category || "Groceries",
              unit: item.unit || "piece",
              quantity: cleanQty,
              low_stock_threshold: Math.max(5, Math.ceil(cleanQty * 0.2)),
              purchase_price: item.purchase_price,
              selling_price: item.selling_price
            })
            .select()
            .single();

          if (insErr) throw insErr;

          if (newProd) {
            await client().from("stock_movements").insert({
              user_id: user.id,
              product_id: newProd.id,
              movement_type: "initial_stock",
              quantity_change: item.quantity,
              old_quantity: 0,
              new_quantity: item.quantity,
              reason: "Supplier Bill Invoice Import"
            });
          }

          addedCount++;
        }
      }

      alert(`🎉 Successfully saved to Database!\n• ${addedCount} new products created\n• ${updatedCount} existing products stock updated`);
      closeBillImportModal();

      // Refresh products on active page
      if (typeof window.loadProducts === "function") {
        window.loadProducts(true);
      }
      if (typeof window.loadReorderData === "function") {
        window.loadReorderData();
      }
    } catch (err) {
      alert("Failed to save invoice items: " + err.message);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "💾 Confirm & Save All to Inventory";
      }
    }
  }

  // ── 10. Event Setup ─────────────────────────────────────────
  function setupBillEvents() {
    ensureBillModalExists();

    // Trigger button listeners
    document.querySelectorAll("#importPdfBillBtn, .btn-import-bill").forEach((btn) => {
      btn.addEventListener("click", openBillImportModal);
    });

    // Close buttons
    document.getElementById("closeBillImportModal")?.addEventListener("click", closeBillImportModal);
    document.getElementById("dismissBillImportBtn")?.addEventListener("click", closeBillImportModal);

    // Download template link
    document.getElementById("downloadCsvTemplateLink")?.addEventListener("click", download100ItemCsvTemplate);

    // Back to upload button
    document.getElementById("billBackUploadBtn")?.addEventListener("click", () => {
      document.getElementById("billUploadStep").style.display = "block";
      document.getElementById("billReviewStep").style.display = "none";
      document.getElementById("billBackUploadBtn").style.display = "none";
      document.getElementById("saveBillItemsToDbBtn").style.display = "none";
      document.getElementById("ocrProgress").style.display = "none";
    });

    // Save to DB button
    document.getElementById("saveBillItemsToDbBtn")?.addEventListener("click", saveInvoiceItemsToDatabase);

    // Dropzone drag & drop
    const dropzone = document.getElementById("billDropzone");
    const fileInp = document.getElementById("billFileInput");

    if (dropzone && fileInp) {
      dropzone.addEventListener("click", () => fileInp.click());

      dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("dragover");
      });

      dropzone.addEventListener("dragleave", () => {
        dropzone.classList.remove("dragover");
      });

      dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("dragover");
        if (e.dataTransfer.files.length) {
          processBillFile(e.dataTransfer.files[0]);
        }
      });

      fileInp.addEventListener("change", (e) => {
        if (e.target.files.length) {
          processBillFile(e.target.files[0]);
          e.target.value = "";
        }
      });
    }

    // Markup pill buttons (+15%, +20%, +25%, +30%)
    document.querySelectorAll(".markup-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        invoiceActiveMarkup = Number(btn.dataset.pct || 20);
        document.querySelectorAll(".markup-pill").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        // Recalculate selling prices
        invoiceParsedItems.forEach((item) => {
          item.selling_price = parseFloat((item.purchase_price * (1 + invoiceActiveMarkup / 100)).toFixed(2));
        });
        renderParsedItemsTable();
      });
    });

    // Table row editing delegation
    const tbody = document.getElementById("billParsedTableBody");
    if (tbody) {
      tbody.addEventListener("input", (e) => {
        const inp = e.target;
        const idx = Number(inp.dataset.index);
        if (isNaN(idx) || !invoiceParsedItems[idx]) return;

        if (inp.classList.contains("bill-edit-name")) {
          invoiceParsedItems[idx].name = inp.value;
        } else if (inp.classList.contains("bill-edit-qty")) {
          invoiceParsedItems[idx].quantity = Math.max(1, Math.round(Number(inp.value || 1)));
        } else if (inp.classList.contains("bill-edit-buy")) {
          invoiceParsedItems[idx].purchase_price = Math.max(0, Number(inp.value || 0));
          invoiceParsedItems[idx].selling_price = parseFloat((invoiceParsedItems[idx].purchase_price * (1 + invoiceActiveMarkup / 100)).toFixed(2));
          // Update the sell price input on this row
          const sellInp = tbody.querySelector(`.bill-edit-sell[data-index="${idx}"]`);
          if (sellInp) sellInp.value = invoiceParsedItems[idx].selling_price;
        } else if (inp.classList.contains("bill-edit-sell")) {
          invoiceParsedItems[idx].selling_price = Math.max(0, Number(inp.value || 0));
        }
      });

      tbody.addEventListener("change", (e) => {
        const sel = e.target;
        const idx = Number(sel.dataset.index);
        if (isNaN(idx) || !invoiceParsedItems[idx]) return;

        if (sel.classList.contains("bill-edit-cat")) {
          invoiceParsedItems[idx].category = sel.value;
        } else if (sel.classList.contains("bill-edit-unit")) {
          invoiceParsedItems[idx].unit = sel.value;
        }
      });

      tbody.addEventListener("click", (e) => {
        const remBtn = e.target.closest(".bill-remove-row");
        if (remBtn) {
          const idx = Number(remBtn.dataset.index);
          if (!isNaN(idx)) {
            invoiceParsedItems.splice(idx, 1);
            renderParsedItemsTable();
          }
        }
      });
    }
  }

  // ── 11. Expose Global Functions ─────────────────────────────
  window.download100ItemCsvTemplate = download100ItemCsvTemplate;
  window.openBillImportModal = openBillImportModal;
  window.closeBillImportModal = closeBillImportModal;

  document.addEventListener("DOMContentLoaded", () => {
    setupBillEvents();
  });
})();
