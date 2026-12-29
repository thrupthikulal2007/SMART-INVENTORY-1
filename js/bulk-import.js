// ============================================================
//  StoreWise – Bulk Multi-Item Import & Quick-Add Engine
//  Allows shopkeepers to add 10, 50, 100+ items at once via:
//  1. Upload ANY CSV file (with auto-header detection)
//  2. Copy-paste rows directly from Excel / Google Sheets
//  3. Live interactive spreadsheet grid (add/edit multiple rows simultaneously)
//  4. Clean Blank CSV Template (headers only, no dummy products)
// ============================================================

(function () {
  "use strict";

  const client = () => window.storeWiseSupabase;

  let bulkItems = [];
  const validCategories = ["Groceries", "Beverages", "Snacks", "Household items"];
  const validUnits = ["piece", "kg", "g", "litre", "ml", "packet", "box", "bottle"];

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

  // ── 1. Create a Blank Row Object ────────────────────────────
  function createBlankItem() {
    return {
      id: "bulk_" + Date.now() + "_" + Math.floor(Math.random() * 10000),
      name: "",
      category: "Groceries",
      unit: "piece",
      quantity: 10,
      purchase_price: 0,
      selling_price: 0,
      low_stock_threshold: 5,
      sku: "",
      expiry_date: ""
    };
  }

  // ── 2. Smart Category & Unit Guessing ────────────────────────
  function guessCategory(name) {
    const s = String(name || "").toLowerCase();
    if (s.includes("tea") || s.includes("coffee") || s.includes("milk") || s.includes("juice") || s.includes("drink") || s.includes("water") || s.includes("coke") || s.includes("cola")) {
      return "Beverages";
    }
    if (s.includes("biscuit") || s.includes("chips") || s.includes("maggi") || s.includes("noodle") || s.includes("snack") || s.includes("kurkure") || s.includes("namkeen") || s.includes("chocolate")) {
      return "Snacks";
    }
    if (s.includes("soap") || s.includes("surf") || s.includes("detergent") || s.includes("paste") || s.includes("shampoo") || s.includes("cleaner") || s.includes("harpic") || s.includes("vim") || s.includes("dettol")) {
      return "Household items";
    }
    return "Groceries";
  }

  function guessUnit(unitStr, nameStr) {
    const u = String(unitStr || "").toLowerCase();
    const n = String(nameStr || "").toLowerCase();
    if (u.includes("kg") || n.includes(" kg")) return "kg";
    if (u.includes("gm") || u.includes("g") || n.includes(" gm") || n.includes(" g")) return "g";
    if (u.includes("ltr") || u.includes("litre") || n.includes(" ltr") || n.includes(" 1l")) return "litre";
    if (u.includes("ml") || n.includes(" ml")) return "ml";
    if (u.includes("pkt") || u.includes("pack") || u.includes("pouch")) return "packet";
    if (u.includes("box") || u.includes("carton")) return "box";
    if (u.includes("bottle") || u.includes("btl")) return "bottle";
    return "piece";
  }

  // ── 3. Modal HTML Injection ─────────────────────────────────
  function ensureBulkModalHtml() {
    if (document.getElementById("bulkImportModal")) return;

    const html = `
      <div id="bulkImportModal" class="modal-overlay" style="display:none;" role="dialog" aria-modal="true">
        <div class="modal-card" style="max-width:1100px; width:96vw; max-height:92vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <div>
              <h2 style="margin:0;">📥 Bulk Add Multiple Items at Once</h2>
              <small style="color:var(--muted);">Upload any CSV, paste rows from Excel, or type multiple items directly into the grid</small>
            </div>
            <button id="closeBulkImportModal" type="button" class="close-btn" aria-label="Close">&times;</button>
          </div>

          <div style="padding:16px 20px 0 20px; flex:1; overflow-y:auto;">
            <!-- Tab Navigation -->
            <div class="bulk-tab-nav">
              <button type="button" class="bulk-tab-btn active" data-tab="grid">📋 Interactive Spreadsheet Grid</button>
              <button type="button" class="bulk-tab-btn" data-tab="upload">📁 Upload Any CSV File</button>
              <button type="button" class="bulk-tab-btn" data-tab="paste">📋 Paste Directly from Excel</button>
            </div>

            <!-- Tab 1: Upload CSV Area (Collapsible) -->
            <div id="bulkUploadTabContent" class="subpanel-card" style="display:none; margin-bottom:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                  <strong style="display:block; font-size:14px;">Select any CSV spreadsheet from your computer</strong>
                  <span style="font-size:12px; color:var(--muted);">StoreWise automatically recognizes your column names (Product, Rate, MRP, Cost, Qty, Unit, etc.)</span>
                </div>
                <div style="display:flex; gap:8px;">
                  <button id="bulkBrowseCsvBtn" type="button" class="btn-pos" style="margin:0;">Browse CSV File</button>
                  <button id="bulkDownloadBlankTemplateBtn" type="button" class="secondary-button" style="margin:0;">📥 Download Blank Template</button>
                  <input type="file" id="bulkCsvFileInput" accept=".csv" style="display:none;">
                </div>
              </div>
            </div>

            <!-- Tab 2: Paste from Excel Area (Collapsible) -->
            <div id="bulkPasteTabContent" class="subpanel-card" style="display:none; margin-bottom:14px;">
              <strong style="display:block; font-size:14px; margin-bottom:4px;">Paste rows copied from Excel or Google Sheets</strong>
              <span style="font-size:12px; color:var(--muted); display:block; margin-bottom:8px;">
                Copy columns from Excel (e.g. Name, Category, Unit, Qty, Purchase Price, Selling Price) and paste directly here:
              </span>
              <textarea id="bulkPasteTextarea" rows="4" placeholder="Example paste:&#10;Fortune Oil 1L&#9;Groceries&#9;litre&#9;25&#9;120&#9;140&#10;Maggi 70g&#9;Snacks&#9;packet&#9;96&#9;11.50&#9;14" style="width:100%; font-family:monospace; font-size:12px; padding:10px; border:1px solid var(--border); border-radius:6px; box-sizing:border-box;"></textarea>
              <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:8px;">
                <button id="applyPastedRowsBtn" type="button" class="btn-pos" style="margin:0;">Add Pasted Rows to Table</button>
              </div>
            </div>

            <!-- Toolbar: Quick Actions above Spreadsheet Grid -->
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
              <div style="display:flex; gap:8px; align-items:center;">
                <button id="bulkAdd1RowBtn" type="button" class="secondary-button" style="margin:0; font-size:12px;">➕ Add 1 Row</button>
                <button id="bulkAdd5RowsBtn" type="button" class="secondary-button" style="margin:0; font-size:12px;">➕ Add 5 Blank Rows</button>
                <button id="bulkAdd10RowsBtn" type="button" class="secondary-button" style="margin:0; font-size:12px;">➕ Add 10 Blank Rows</button>
                <button id="bulkClearAllBtn" type="button" class="secondary-button" style="margin:0; font-size:12px; color:#dc2626;">🗑️ Clear Empty Rows</button>
              </div>
              <div style="font-size:13px; color:var(--muted);">
                Items in table: <strong id="bulkItemCountBadge" style="color:var(--text); font-size:15px;">0</strong>
              </div>
            </div>

            <!-- Spreadsheet Grid Table -->
            <div style="max-height:48vh; overflow-y:auto; overflow-x:auto; border:1px solid var(--border); border-radius:8px;">
              <table class="modal-table" id="bulkGridTable" style="width:100%; min-width:850px; border-collapse:collapse;">
                <thead>
                  <tr style="position:sticky; top:0; z-index:2; background:var(--panel,#fff);">
                    <th style="width:28px; text-align:center;">#</th>
                    <th style="width:26%;">Product Name *</th>
                    <th style="width:16%;">Category</th>
                    <th style="width:12%;">Unit</th>
                    <th style="width:10%;">Quantity</th>
                    <th style="width:12%;">Buy Rate (₹)</th>
                    <th style="width:12%;">Sell Price (₹)</th>
                    <th style="width:10%;">Threshold</th>
                    <th style="width:36px; text-align:center;"></th>
                  </tr>
                </thead>
                <tbody id="bulkGridTbody"></tbody>
              </table>
            </div>

            <!-- Live Calculation Summary Banner -->
            <div class="dash-month-box" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-top:12px;">
              <div>
                <span class="accent-green-dark" style="font-size:12px; font-weight:600;">Valid items ready to save:</span>
                <strong id="bulkValidCount" class="accent-green" style="font-size:15px; margin-left:6px;">0</strong>
              </div>
              <div style="font-size:13px;">
                <span style="color:var(--muted);">Est. Purchase Cost:</span>
                <strong id="bulkTotalCost" class="accent-red" style="margin-right:12px;">₹0.00</strong>
                <span style="color:var(--muted);">Est. Retail Value:</span>
                <strong id="bulkTotalRetail" class="accent-blue">₹0.00</strong>
              </div>
            </div>
          </div>

          <div class="modal-actions" style="padding:14px 20px; display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--border); margin-top:12px;">
            <button id="dismissBulkModalBtn" type="button" class="secondary-button" style="margin:0;">Cancel</button>
            <div style="display:flex; gap:10px;">
              <button id="saveAllBulkItemsBtn" type="button" class="btn-pos" style="font-size:15px; padding:10px 24px;">
                💾 Save All Items to Database
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", html);
  }

  // ── 4. Open & Close Modal ───────────────────────────────────
  function openBulkImportModal(initialCount = 5) {
    ensureBulkModalHtml();
    const modal = document.getElementById("bulkImportModal");
    if (!modal) return;

    // If table is currently empty, pre-fill with blank rows ready for typing
    if (!bulkItems.length) {
      for (let i = 0; i < initialCount; i++) {
        bulkItems.push(createBlankItem());
      }
    }

    renderBulkGrid();
    modal.style.display = "flex";
  }

  function closeBulkImportModal() {
    const modal = document.getElementById("bulkImportModal");
    if (modal) modal.style.display = "none";
  }

  // ── 5. Render Interactive Spreadsheet Grid ──────────────────
  function renderBulkGrid() {
    const tbody = document.getElementById("bulkGridTbody");
    const countBadge = document.getElementById("bulkItemCountBadge");
    const validCountEl = document.getElementById("bulkValidCount");
    const costEl = document.getElementById("bulkTotalCost");
    const retailEl = document.getElementById("bulkTotalRetail");
    if (!tbody) return;

    if (countBadge) countBadge.textContent = String(bulkItems.length);

    let validCount = 0;
    let totalCost = 0;
    let totalRetail = 0;

    bulkItems.forEach((item) => {
      const name = String(item.name || "").trim();
      const qty = Number(item.quantity || 0);
      const buy = Number(item.purchase_price || 0);
      const sell = Number(item.selling_price || 0);
      if (name) {
        validCount++;
        totalCost += qty * buy;
        totalRetail += qty * sell;
      }
    });

    if (validCountEl) validCountEl.textContent = `${validCount} items`;
    if (costEl) costEl.textContent = fmt(totalCost);
    if (retailEl) retailEl.textContent = fmt(totalRetail);

    if (!bulkItems.length) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:24px; color:var(--muted);">No rows in table. Click "+ Add 5 Blank Rows" above to start typing.</td></tr>`;
      return;
    }

    tbody.innerHTML = bulkItems
      .map((item, idx) => {
        return `
          <tr data-index="${idx}">
            <td style="text-align:center; color:var(--muted); font-size:11px;">${idx + 1}</td>
            <td>
              <input type="text" class="bulk-table-input bulk-field-name" data-idx="${idx}" placeholder="e.g. Aashirvaad Atta 10kg" value="${escHtml(item.name)}" style="font-weight:600;">
            </td>
            <td>
              <select class="bulk-table-input bulk-field-cat" data-idx="${idx}">
                <option value="Groceries" ${item.category === "Groceries" ? "selected" : ""}>Groceries</option>
                <option value="Beverages" ${item.category === "Beverages" ? "selected" : ""}>Beverages</option>
                <option value="Snacks" ${item.category === "Snacks" ? "selected" : ""}>Snacks</option>
                <option value="Household items" ${item.category === "Household items" ? "selected" : ""}>Household items</option>
              </select>
            </td>
            <td>
              <select class="bulk-table-input bulk-field-unit" data-idx="${idx}">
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
              <input type="number" min="0" step="1" class="bulk-table-input bulk-field-qty" data-idx="${idx}" value="${Math.round(Number(item.quantity || 0))}" style="text-align:right;">
            </td>
            <td>
              <input type="number" min="0" step="0.01" class="bulk-table-input bulk-field-buy" data-idx="${idx}" value="${item.purchase_price}" style="text-align:right;">
            </td>
            <td>
              <input type="number" min="0" step="0.01" class="bulk-table-input bulk-field-sell" data-idx="${idx}" value="${item.selling_price}" style="text-align:right; font-weight:700; color:#16a34a;">
            </td>
            <td>
              <input type="number" min="0" step="1" class="bulk-table-input bulk-field-thresh" data-idx="${idx}" value="${item.low_stock_threshold}" style="text-align:right;">
            </td>
            <td style="text-align:center;">
              <button type="button" class="bulk-remove-row" data-idx="${idx}" style="background:none; border:none; color:#dc2626; cursor:pointer; font-size:14px;" title="Remove row">✕</button>
            </td>
          </tr>`;
      })
      .join("");
  }

  // ── 6. Parse CSV File Upload ────────────────────────────────
  function parseUploadedCsv(file) {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target.result;
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

        if (lines.length < 2) {
          alert("CSV file is empty or missing data rows.");
          return;
        }

        const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());

        const getColIdx = (...keywords) =>
          headers.findIndex((h) => keywords.some((kw) => h.includes(kw)));

        const nameIdx = getColIdx("name", "product", "item", "title", "description");
        const catIdx = getColIdx("category", "cat", "group");
        const unitIdx = getColIdx("unit", "uom");
        const qtyIdx = getColIdx("quantity", "qty", "stock");
        const threshIdx = getColIdx("threshold", "min");
        const buyIdx = getColIdx("purchase", "cost", "buy");
        const sellIdx = getColIdx("selling", "sell", "price", "mrp", "rate");
        const skuIdx = getColIdx("sku", "code");
        const expIdx = getColIdx("expir", "best_before");

        if (nameIdx === -1) {
          alert("Could not find a 'Name' or 'Product' column in this CSV.");
          return;
        }

        const parsedRows = [];

        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map((v) => v.trim().replace(/^"|"$/g, ""));
          const name = cols[nameIdx];
          if (!name) continue;

          let cat = catIdx !== -1 && cols[catIdx] ? cols[catIdx] : guessCategory(name);
          if (!validCategories.includes(cat)) cat = guessCategory(name);

          const unt = unitIdx !== -1 && cols[unitIdx] ? guessUnit(cols[unitIdx], name) : guessUnit("", name);
          const qty = qtyIdx !== -1 && Number(cols[qtyIdx]) >= 0 ? Math.round(Number(cols[qtyIdx])) : 10;
          const buy = buyIdx !== -1 && Number(cols[buyIdx]) >= 0 ? Number(cols[buyIdx]) : 0;
          let sell = sellIdx !== -1 && Number(cols[sellIdx]) >= 0 ? Number(cols[sellIdx]) : 0;
          if (sell === 0 && buy > 0) sell = parseFloat((buy * 1.2).toFixed(2));

          const thresh = threshIdx !== -1 && Number(cols[threshIdx]) >= 0 ? Math.round(Number(cols[threshIdx])) : 5;

          parsedRows.push({
            id: "csv_" + Date.now() + "_" + i,
            name: name,
            category: cat,
            unit: unt,
            quantity: qty,
            purchase_price: buy,
            selling_price: sell,
            low_stock_threshold: thresh,
            sku: skuIdx !== -1 && cols[skuIdx] ? cols[skuIdx] : "",
            expiry_date: expIdx !== -1 && cols[expIdx] ? cols[expIdx] : ""
          });
        }

        if (!parsedRows.length) {
          alert("No valid product lines found in CSV.");
          return;
        }

        // Replace or prepend rows into grid
        bulkItems = parsedRows;
        renderBulkGrid();

        // Switch to grid tab
        switchTab("grid");
        alert(`✅ Loaded ${parsedRows.length} items from CSV into the grid! Review and click 'Save All Items'.`);
      } catch (err) {
        alert("Failed to parse CSV: " + err.message);
      }
    };
    reader.readAsText(file);
  }

  // ── 7. Parse Excel Copy-Paste ───────────────────────────────
  function parseExcelPastedText(rawText) {
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) {
      alert("Please paste some text from Excel first.");
      return;
    }

    const newRows = [];

    lines.forEach((line, idx) => {
      // Split on tabs (Excel clipboard default) or commas
      const cols = line.includes("\t")
        ? line.split("\t").map((c) => c.trim())
        : line.split(",").map((c) => c.trim());

      const name = cols[0];
      if (!name) return;

      const cat = cols[1] && validCategories.includes(cols[1]) ? cols[1] : guessCategory(name);
      const unt = cols[2] ? guessUnit(cols[2], name) : guessUnit("", name);
      const qty = cols[3] && Number(cols[3]) >= 0 ? Math.round(Number(cols[3])) : 10;
      const buy = cols[4] && Number(cols[4]) >= 0 ? Number(cols[4]) : 0;
      let sell = cols[5] && Number(cols[5]) >= 0 ? Number(cols[5]) : 0;
      if (sell === 0 && buy > 0) sell = parseFloat((buy * 1.2).toFixed(2));

      newRows.push({
        id: "paste_" + Date.now() + "_" + idx,
        name: name,
        category: cat,
        unit: unt,
        quantity: qty,
        purchase_price: buy,
        selling_price: sell,
        low_stock_threshold: 5,
        sku: "",
        expiry_date: ""
      });
    });

    if (!newRows.length) {
      alert("No valid items detected in pasted text.");
      return;
    }

    // Filter out completely blank initial rows and append new ones
    bulkItems = bulkItems.filter((i) => i.name.trim()).concat(newRows);
    renderBulkGrid();
    switchTab("grid");
    document.getElementById("bulkPasteTextarea").value = "";
    alert(`✅ Added ${newRows.length} items from Excel into the grid!`);
  }

  // ── 8. Download Clean Blank CSV Template ────────────────────
  function downloadBlankTemplate() {
    const headers = [
      "name",
      "category",
      "unit",
      "quantity",
      "purchase_price",
      "selling_price",
      "low_stock_threshold",
      "sku",
      "barcode",
      "expiry_date"
    ];

    // Clean blank CSV with headers only (no unwanted pre-filled products)
    const csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n";
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "StoreWise_Blank_Inventory_Template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // ── 9. Save All Rows to Supabase Database ────────────────────
  async function saveAllItemsToDatabase() {
    // Only save rows with a non-empty name
    const validRows = bulkItems.filter((i) => String(i.name || "").trim().length > 0);

    if (!validRows.length) {
      alert("No valid items to save. Please enter at least one product name.");
      return;
    }

    const lossRows = validRows.filter(
      (it) => Number(it.purchase_price || 0) > Number(it.selling_price || 0)
    );
    if (lossRows.length > 0) {
      const names = lossRows.slice(0, 3).map((r) => r.name).join(", ");
      const okLoss = confirm(
        `⚠️ ${lossRows.length} item(s) (${names}${lossRows.length > 3 ? "…" : ""}) have Purchase Price higher than Selling Price, which will cause negative profit.\n\nClick OK to save anyway, or Cancel to review.`
      );
      if (!okLoss) return;
    }

    const btn = document.getElementById("saveAllBulkItemsBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = `Saving ${validRows.length} items…`;
    }

    try {
      const user = window.currentUser;
      if (!user) throw new Error("Please log in first.");

      const insertRows = validRows.map((item) => {
        const cleanName = String(item.name).trim();
        const allowed = typeof window.getAllowedUnits === "function" ? window.getAllowedUnits(cleanName) : null;
        const chosen = validUnits.includes(item.unit) ? item.unit : "piece";
        const finalUnit = allowed && allowed.length
          ? (allowed.includes(chosen) ? chosen : allowed[0])
          : chosen;
        return {
          user_id: user.id,
          name: cleanName,
          category: validCategories.includes(item.category) ? item.category : guessCategory(cleanName),
          unit: finalUnit,
          quantity: Math.max(0, Math.round(Number(item.quantity || 0))),
          purchase_price: Math.max(0, Number(item.purchase_price || 0)),
          selling_price: Math.max(0, Number(item.selling_price || 0)),
          low_stock_threshold: Math.max(0, Math.round(Number(item.low_stock_threshold || 5))),
          sku: item.sku ? String(item.sku).trim() : null,
          expiry_date: item.expiry_date ? String(item.expiry_date).trim() : null
        };
      });

      // Batch insert in chunks of 50 to avoid payload limits
      const chunkSize = 50;
      let savedCount = 0;

      for (let i = 0; i < insertRows.length; i += chunkSize) {
        const chunk = insertRows.slice(i, i + chunkSize);
        const { data: savedProducts, error } = await client()
          .from("products")
          .insert(chunk)
          .select("id, quantity");

        if (error) throw error;

        // Record stock movements
        if (savedProducts && savedProducts.length) {
          const moveRecords = savedProducts.map((p) => ({
            user_id: user.id,
            product_id: p.id,
            movement_type: "initial_stock",
            quantity_change: p.quantity,
            old_quantity: 0,
            new_quantity: p.quantity,
            reason: "Bulk Quick-Add / CSV Import"
          }));

          await client().from("stock_movements").insert(moveRecords);
        }

        savedCount += chunk.length;
        if (btn) btn.textContent = `Saved ${savedCount} of ${insertRows.length}…`;
      }

      alert(`🎉 Success! Added ${validRows.length} products to your store database at once!`);
      bulkItems = [];
      closeBulkImportModal();

      // Refresh inventory page or reorder page
      if (typeof window.loadProducts === "function") {
        window.loadProducts(true);
      }
      if (typeof window.loadReorderData === "function") {
        window.loadReorderData();
      }
    } catch (err) {
      alert("Bulk save error: " + err.message);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "💾 Save All Items to Database";
      }
    }
  }

  // ── 10. Tab Switching ───────────────────────────────────────
  function switchTab(tabName) {
    document.querySelectorAll(".bulk-tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });

    const uploadArea = document.getElementById("bulkUploadTabContent");
    const pasteArea = document.getElementById("bulkPasteTabContent");

    if (uploadArea) uploadArea.style.display = tabName === "upload" ? "block" : "none";
    if (pasteArea) pasteArea.style.display = tabName === "paste" ? "block" : "none";
  }

  // ── 11. Event Delegation & Listeners ────────────────────────
  function setupBulkImportEvents() {
    ensureBulkModalHtml();

    // Trigger buttons
    document.querySelectorAll("#importCsvButton, .btn-bulk-import").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        openBulkImportModal(5);
      });
    });

    // Close buttons
    document.getElementById("closeBulkImportModal")?.addEventListener("click", closeBulkImportModal);
    document.getElementById("dismissBulkModalBtn")?.addEventListener("click", closeBulkImportModal);

    // Tab buttons
    document.querySelectorAll(".bulk-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // CSV File Browse
    const fileInp = document.getElementById("bulkCsvFileInput");
    document.getElementById("bulkBrowseCsvBtn")?.addEventListener("click", () => fileInp?.click());
    fileInp?.addEventListener("change", (e) => {
      if (e.target.files.length) parseUploadedCsv(e.target.files[0]);
    });

    // Download Blank Template
    document.getElementById("bulkDownloadBlankTemplateBtn")?.addEventListener("click", downloadBlankTemplate);

    // Apply Pasted Rows
    document.getElementById("applyPastedRowsBtn")?.addEventListener("click", () => {
      const txt = document.getElementById("bulkPasteTextarea")?.value || "";
      parseExcelPastedText(txt);
    });

    // Quick Row Adders
    document.getElementById("bulkAdd1RowBtn")?.addEventListener("click", () => {
      bulkItems.push(createBlankItem());
      renderBulkGrid();
      // Scroll to bottom
      const tbody = document.getElementById("bulkGridTbody");
      if (tbody && tbody.lastElementChild) {
        tbody.lastElementChild.scrollIntoView({ behavior: "smooth" });
        const nameInp = tbody.lastElementChild.querySelector(".bulk-field-name");
        if (nameInp) nameInp.focus();
      }
    });

    document.getElementById("bulkAdd5RowsBtn")?.addEventListener("click", () => {
      for (let i = 0; i < 5; i++) bulkItems.push(createBlankItem());
      renderBulkGrid();
    });

    document.getElementById("bulkAdd10RowsBtn")?.addEventListener("click", () => {
      for (let i = 0; i < 10; i++) bulkItems.push(createBlankItem());
      renderBulkGrid();
    });

    document.getElementById("bulkClearAllBtn")?.addEventListener("click", () => {
      bulkItems = bulkItems.filter((i) => i.name.trim().length > 0);
      if (!bulkItems.length) bulkItems = [createBlankItem(), createBlankItem(), createBlankItem()];
      renderBulkGrid();
    });

    // Save All to DB
    document.getElementById("saveAllBulkItemsBtn")?.addEventListener("click", saveAllItemsToDatabase);

    // Live Grid Input Delegation
    const tbody = document.getElementById("bulkGridTbody");
    if (tbody) {
      tbody.addEventListener("input", (e) => {
        const inp = e.target;
        const idx = Number(inp.dataset.idx);
        if (isNaN(idx) || !bulkItems[idx]) return;

        if (inp.classList.contains("bulk-field-name")) {
          bulkItems[idx].name = inp.value;
          // Auto-select default unit only if the current unit isn't allowed for this product
          if (typeof window.getAllowedUnits === "function") {
            const allowed = window.getAllowedUnits(inp.value);
            if (allowed && allowed.length && !allowed.includes(bulkItems[idx].unit)) {
              bulkItems[idx].unit = allowed[0];
              const unitSel = tbody.querySelector(`.bulk-field-unit[data-idx="${idx}"]`);
              if (unitSel) unitSel.value = allowed[0];
            }
          }
          // Auto-guess category if still Groceries
          if (bulkItems[idx].category === "Groceries") {
            const guess = guessCategory(inp.value);
            if (guess !== "Groceries") {
              bulkItems[idx].category = guess;
              const catSel = tbody.querySelector(`.bulk-field-cat[data-idx="${idx}"]`);
              if (catSel) catSel.value = guess;
            }
          }
        } else if (inp.classList.contains("bulk-field-qty")) {
          bulkItems[idx].quantity = Math.max(0, Math.round(Number(inp.value || 0)));
        } else if (inp.classList.contains("bulk-field-buy")) {
          bulkItems[idx].purchase_price = Math.max(0, Number(inp.value || 0));
          // If selling price is 0, auto-suggest +20%
          if (bulkItems[idx].selling_price === 0 && bulkItems[idx].purchase_price > 0) {
            bulkItems[idx].selling_price = parseFloat((bulkItems[idx].purchase_price * 1.2).toFixed(2));
            const sellInp = tbody.querySelector(`.bulk-field-sell[data-idx="${idx}"]`);
            if (sellInp) sellInp.value = bulkItems[idx].selling_price;
          }
        } else if (inp.classList.contains("bulk-field-sell")) {
          bulkItems[idx].selling_price = Math.max(0, Number(inp.value || 0));
        } else if (inp.classList.contains("bulk-field-thresh")) {
          bulkItems[idx].low_stock_threshold = Math.max(0, Math.round(Number(inp.value || 0)));
        }

        // Update totals
        let valid = 0, cost = 0, ret = 0;
        bulkItems.forEach((it) => {
          if (it.name.trim()) {
            valid++;
            cost += Number(it.quantity || 0) * Number(it.purchase_price || 0);
            ret += Number(it.quantity || 0) * Number(it.selling_price || 0);
          }
        });
        const vEl = document.getElementById("bulkValidCount");
        const cEl = document.getElementById("bulkTotalCost");
        const rEl = document.getElementById("bulkTotalRetail");
        if (vEl) vEl.textContent = `${valid} items`;
        if (cEl) cEl.textContent = fmt(cost);
        if (rEl) rEl.textContent = fmt(ret);
      });

      tbody.addEventListener("change", (e) => {
        const sel = e.target;
        const idx = Number(sel.dataset.idx);
        if (isNaN(idx) || !bulkItems[idx]) return;

        if (sel.classList.contains("bulk-field-cat")) {
          bulkItems[idx].category = sel.value;
        } else if (sel.classList.contains("bulk-field-unit")) {
          const itemName = bulkItems[idx].name || "";
          const check = typeof window.validateProductUnit === "function"
            ? window.validateProductUnit(itemName, sel.value)
            : { valid: true };
          if (!check.valid) {
            sel.value = check.standardUnit;
            bulkItems[idx].unit = check.standardUnit;
            alert(check.message);
          } else {
            bulkItems[idx].unit = sel.value;
          }
        }
      });

      tbody.addEventListener("click", (e) => {
        const btn = e.target.closest(".bulk-remove-row");
        if (btn) {
          const idx = Number(btn.dataset.idx);
          if (!isNaN(idx)) {
            bulkItems.splice(idx, 1);
            if (!bulkItems.length) bulkItems.push(createBlankItem());
            renderBulkGrid();
          }
        }
      });
    }
  }

  // Expose globals
  window.openBulkImportModal = openBulkImportModal;
  window.closeBulkImportModal = closeBulkImportModal;
  window.downloadBlankCsvTemplate = downloadBlankTemplate;

  document.addEventListener("DOMContentLoaded", () => {
    setupBulkImportEvents();
  });
})();
