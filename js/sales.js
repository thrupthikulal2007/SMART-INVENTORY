// js/sales.js — StoreWise Sales Report + OCR Bill Import
"use strict";

const client = () => window.storeWiseSupabase;

let currentUser = null;
let allSales    = [];
let allItems    = [];
let allMovements = [];
let allProductsMap = new Map();
let selectedDate = null;
let selectedMonth = null;

// ── Helpers ──────────────────────────────────────────────────────
function money(n) {
  return "\u20B9" + Number(n || 0).toFixed(2);
}

function escapeHtml(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function showMessage(text, type) {
  const el = document.getElementById("message");
  if (!el) return;
  el.textContent = text || "";
  el.className = "message " + (type || "");
}

function istDateStr(iso) {
  try { return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); }
  catch (e) { return new Date(iso).toISOString().slice(0, 10); }
}

function istTimeStr(iso) {
  try { return new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }); }
  catch (e) { return ""; }
}

function itemsForSale(saleId) {
  return allItems.filter(it => it.sale_id === saleId);
}

function profitOfItem(it) {
  return Number(it.line_total || 0) - Number(it.unit_cost || 0) * Number(it.quantity || 0);
}

// ── Load sales from Supabase ─────────────────────────────────────
async function loadSales() {
  showMessage("Loading sales\u2026");
  const { data: sales, error: sErr } = await client()
    .from("sales")
    .select("*")
    .order("sale_date", { ascending: false });

  if (sErr) { showMessage("Could not load sales: " + sErr.message, "error"); return; }

  const { data: items, error: iErr } = await client()
    .from("sale_items")
    .select("*");

  if (iErr) { showMessage("Could not load sale items: " + iErr.message, "error"); return; }

  // Fetch products map & stock movements for monthly procurement spending calculations
  try {
    const { data: prods } = await client()
      .from("products")
      .select("id, name, category, purchase_price");
    allProductsMap = new Map((prods || []).map((p) => [p.id, p]));

    const { data: moves } = await client()
      .from("stock_movements")
      .select("product_id, quantity_change, movement_type, created_at")
      .order("created_at", { ascending: false });
    allMovements = moves || [];
  } catch (e) {
    console.warn("Could not load movements/products for monthly report:", e);
  }

  allSales = sales || [];
  allItems = items || [];

  setupMonthSelector();
  renderAll();
  renderMonthlyReport();
  showMessage("Sales loaded.", "success");
}

// ── Setup Month Selector Dropdown ────────────────────────────────
function setupMonthSelector() {
  const select = document.getElementById("monthlySelect");
  if (!select) return;

  const currentISTMonth = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
  if (!selectedMonth) selectedMonth = currentISTMonth;

  // Gather all unique YYYY-MM months from sales and stock movements
  const monthSet = new Set([currentISTMonth]);

  allSales.forEach((s) => {
    const m = istDateStr(s.sale_date || s.created_at).slice(0, 7);
    if (m && m.length === 7) monthSet.add(m);
  });

  allMovements.forEach((m) => {
    const d = istDateStr(m.created_at).slice(0, 7);
    if (d && d.length === 7) monthSet.add(d);
  });

  const sortedMonths = Array.from(monthSet).sort().reverse();

  select.innerHTML = sortedMonths
    .map((mStr) => {
      const [y, m] = mStr.split("-");
      const dateObj = new Date(Number(y), Number(m) - 1, 1);
      const label = dateObj.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
      const isCurrent = mStr === currentISTMonth;
      return `<option value="${mStr}" ${mStr === selectedMonth ? "selected" : ""}>${label}${isCurrent ? " (Current)" : ""}</option>`;
    })
    .join("");

  if (!select.dataset.bound) {
    select.dataset.bound = "1";
    select.addEventListener("change", (e) => {
      selectedMonth = e.target.value;
      renderMonthlyReport();
    });
  }
}

// ── Render Monthly Financial Performance (P&L) ───────────────────
function renderMonthlyReport() {
  if (!selectedMonth) return;

  const completedSales = allSales.filter((s) => !s.status || s.status === "completed");

  // 1. Month sales
  const monthSales = completedSales.filter((s) =>
    istDateStr(s.sale_date || s.created_at).startsWith(selectedMonth)
  );

  let monthRevenue = 0;
  monthSales.forEach((s) => {
    monthRevenue += Number(s.total_amount || 0);
  });

  // 2. Month items & COGS (Cost of goods sold)
  const monthSaleIds = new Set(monthSales.map((s) => s.id));
  const monthItems = allItems.filter((it) => monthSaleIds.has(it.sale_id));

  let monthCogs = 0;
  let monthProfit = 0;
  const productProfitMap = {};
  const categoryProfitMap = {};

  monthItems.forEach((it) => {
    const cost = Number(it.unit_cost || 0) * Number(it.quantity || 0);
    const lineRev = Number(it.line_total || 0);
    const lineProf = profitOfItem(it);

    monthCogs += cost;
    monthProfit += lineProf;

    // Per-product profit aggregation
    const pName = it.product_name || "Unknown Product";
    if (!productProfitMap[pName]) {
      productProfitMap[pName] = { name: pName, qty: 0, revenue: 0, profit: 0, unit: it.unit || "pcs" };
    }
    productProfitMap[pName].qty += Number(it.quantity || 0);
    productProfitMap[pName].revenue += lineRev;
    productProfitMap[pName].profit += lineProf;

    // Per-category profit aggregation
    // Look up product category from allProductsMap if available
    const prodObj = allProductsMap.get(it.product_id);
    const cat = (prodObj && prodObj.category) || "Groceries";
    if (!categoryProfitMap[cat]) {
      categoryProfitMap[cat] = { category: cat, revenue: 0, profit: 0, itemsCount: 0 };
    }
    categoryProfitMap[cat].revenue += lineRev;
    categoryProfitMap[cat].profit += lineProf;
    categoryProfitMap[cat].itemsCount += Number(it.quantity || 0);
  });

  // 3. Money spent on stock procurement this month
  const monthMovements = allMovements.filter((m) => {
    const dateMatches = istDateStr(m.created_at).startsWith(selectedMonth);
    const isProcurement =
      Number(m.quantity_change) > 0 &&
      (m.movement_type === "purchase" || m.movement_type === "initial_stock" || m.movement_type === "adjustment");
    return dateMatches && isProcurement;
  });

  let monthSpent = 0;
  monthMovements.forEach((m) => {
    const prod = allProductsMap.get(m.product_id);
    const cost = prod ? Number(prod.purchase_price || 0) : 0;
    monthSpent += Number(m.quantity_change || 0) * cost;
  });

  // Net Cash Flow = Revenue collected minus spending on stock
  const monthCashFlow = monthRevenue - monthSpent;
  const profitMarginPct = monthRevenue > 0 ? ((monthProfit / monthRevenue) * 100).toFixed(1) : "0.0";

  // Update UI Elements
  const elSpent = document.getElementById("monthSpentAmount");
  const elPurchCount = document.getElementById("monthPurchasesCount");
  const elRev = document.getElementById("monthRevenueAmount");
  const elSalesCount = document.getElementById("monthSalesCount");
  const elCogs = document.getElementById("monthCogsAmount");
  const elProf = document.getElementById("monthProfitAmount");
  const elMargin = document.getElementById("monthProfitMargin");
  const elFlow = document.getElementById("monthCashFlowAmount");

  if (elSpent) elSpent.textContent = money(monthSpent);
  if (elPurchCount) elPurchCount.textContent = `${monthMovements.length} stock purchases`;
  if (elRev) elRev.textContent = money(monthRevenue);
  if (elSalesCount) elSalesCount.textContent = `${monthSales.length} customer bills`;
  if (elCogs) elCogs.textContent = money(monthCogs);
  if (elProf) {
    elProf.textContent = money(monthProfit);
    elProf.classList.remove("accent-green", "accent-danger");
    elProf.classList.add(monthProfit >= 0 ? "accent-green" : "accent-danger");
  }
  if (elMargin) {
    elMargin.textContent = monthProfit < 0
      ? `${profitMarginPct}% Margin (Sold below cost)`
      : `${profitMarginPct}% Profit Margin`;
    elMargin.classList.remove("accent-green-dark", "accent-danger");
    elMargin.classList.add(monthProfit >= 0 ? "accent-green-dark" : "accent-danger");
  }
  if (elFlow) {
    elFlow.textContent = (monthCashFlow >= 0 ? "+" : "") + money(monthCashFlow);
    elFlow.classList.remove("accent-green", "accent-danger");
    elFlow.classList.add(monthCashFlow >= 0 ? "accent-green" : "accent-danger");
  }

  // 4. Render Top Profitable Products this month
  const topProductsEl = document.getElementById("monthTopProductsList");
  if (topProductsEl) {
    const topProducts = Object.values(productProfitMap)
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 5);

    if (!topProducts.length) {
      topProductsEl.innerHTML = `<p style="color:var(--muted); text-align:center; padding:12px;">No sales recorded for this month.</p>`;
    } else {
      topProductsEl.innerHTML = topProducts
        .map((p, idx) => {
          const margin = p.revenue > 0 ? ((p.profit / p.revenue) * 100).toFixed(1) : 0;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid var(--border);">
              <div>
                <strong>${idx + 1}. ${escapeHtml(p.name)}</strong>
                <div style="font-size:12px; color:var(--muted);">Sold: ${Math.round(p.qty)} ${escapeHtml(p.unit)} • Revenue: ${money(p.revenue)}</div>
              </div>
              <div style="text-align:right;">
                <strong class="${p.profit >= 0 ? "accent-green" : "accent-danger"}" style="font-size:14px;">${money(p.profit)}</strong>
                <small style="display:block; color:var(--muted); font-size:11px;">${margin}% margin</small>
              </div>
            </div>`;
        })
        .join("");
    }
  }

  // 5. Render Profit by Category this month
  const catListEl = document.getElementById("monthCategoryProfitList");
  if (catListEl) {
    const catList = Object.values(categoryProfitMap).sort((a, b) => b.profit - a.profit);

    if (!catList.length) {
      catListEl.innerHTML = `<p style="color:var(--muted); text-align:center; padding:12px;">No sales recorded for this month.</p>`;
    } else {
      catListEl.innerHTML = catList
        .map((c) => {
          const margin = c.revenue > 0 ? ((c.profit / c.revenue) * 100).toFixed(1) : 0;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid var(--border);">
              <div>
                <strong>📁 ${escapeHtml(c.category)}</strong>
                <div style="font-size:12px; color:var(--muted);">${Math.round(c.itemsCount)} units sold • Rev: ${money(c.revenue)}</div>
              </div>
              <div style="text-align:right;">
                <strong class="accent-green" style="font-size:14px;">${money(c.profit)}</strong>
                <small style="display:block; color:var(--muted); font-size:11px;">${margin}% margin</small>
              </div>
            </div>`;
        })
        .join("");
    }
  }
}

// ── Render everything ────────────────────────────────────────────
function renderAll() {
  const completedSales = allSales.filter(s => !s.status || s.status === "completed");

  // ── All-time totals ──
  let allRevenue = 0, allProfit = 0;
  completedSales.forEach(s => { allRevenue += Number(s.total_amount || 0); });
  allItems.forEach(it => {
    const sale = allSales.find(s => s.id === it.sale_id);
    if (!sale || (sale.status && sale.status !== "completed")) return;
    allProfit += profitOfItem(it);
  });
  document.getElementById("allRevenue").textContent = money(allRevenue);
  const allProfEl = document.getElementById("allProfit");
  allProfEl.textContent = money(allProfit);
  allProfEl.classList.remove("accent-green", "accent-danger");
  allProfEl.classList.add(allProfit >= 0 ? "accent-green" : "accent-danger");

  // ── Day totals ──
  const daySales = completedSales.filter(
    s => istDateStr(s.sale_date || s.created_at) === selectedDate
  );

  let dayRevenue = 0, dayProfit = 0, dayItemsTotal = 0;
  let cashAmt = 0, upiAmt = 0, cardAmt = 0;

  daySales.forEach(s => {
    dayRevenue += Number(s.total_amount || 0);
    const pm = (s.payment_method || "").toLowerCase();
    if (pm === "cash") cashAmt += Number(s.total_amount || 0);
    else if (pm === "upi") upiAmt += Number(s.total_amount || 0);
    else if (pm === "card") cardAmt += Number(s.total_amount || 0);
  });

  daySales.forEach(s => {
    itemsForSale(s.id).forEach(it => {
      dayProfit += profitOfItem(it);
      dayItemsTotal += Number(it.quantity || 0);
    });
  });

  document.getElementById("daySalesCount").textContent = daySales.length;
  document.getElementById("dayItemsCount").textContent = Math.round(dayItemsTotal);
  document.getElementById("dayRevenue").textContent    = money(dayRevenue);
  const dayProfEl = document.getElementById("dayProfit");
  dayProfEl.textContent = money(dayProfit);
  dayProfEl.classList.remove("accent-green", "accent-danger");
  dayProfEl.classList.add(dayProfit >= 0 ? "accent-green" : "accent-danger");
  if (dayProfit < 0 || allProfit < 0) {
    showMessage("⚠️ Negative profit indicates some sold items have Purchase Cost higher than Selling Price (after discount). Check Inventory prices.", "error");
  }
  document.getElementById("selectedDateLabel").textContent  = selectedDate || "\u2014";
  document.getElementById("selectedDateLabel2").textContent = selectedDate || "\u2014";
  document.getElementById("payDateLabel").textContent  = selectedDate ? "on " + selectedDate : "";

  // Payment breakdown
  document.getElementById("cashAmt").textContent = money(cashAmt);
  document.getElementById("upiAmt").textContent  = money(upiAmt);
  document.getElementById("cardAmt").textContent = money(cardAmt);

  // ── Day items table ──
  const tbody = document.getElementById("salesTableBody");
  const rows = [];
  daySales.forEach(s => {
    itemsForSale(s.id).forEach(it => rows.push({ sale: s, item: it }));
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--muted);">No sales on ${escapeHtml(selectedDate || "this date")}.</td></tr>`;
  } else {
    tbody.innerHTML = rows.map(({ sale, item }) => {
      const p = profitOfItem(item);
      const cost = Number(item.unit_cost || 0) * Number(item.quantity || 0);
      return `<tr>
        <td><strong>${escapeHtml(sale.bill_number || "\u2014")}</strong></td>
        <td>${istTimeStr(sale.sale_date || sale.created_at)}</td>
        <td>${escapeHtml(item.product_name || "\u2014")}</td>
        <td>${Math.round(Number(item.quantity || 0))}</td>
        <td>${money(item.selling_price)}</td>
        <td><strong>${money(item.line_total)}</strong></td>
        <td>${money(cost)}</td>
        <td class="${p >= 0 ? "accent-green" : "accent-danger"}" style="font-weight:600;">${money(p)}</td>
        <td><span class="pay-badge pay-${(sale.payment_method||"").toLowerCase()}">${escapeHtml(sale.payment_method || "")}</span></td>
      </tr>`;
    }).join("");
  }

  // ── Top products ──
  const agg = {};
  allItems.forEach(it => {
    const sale = allSales.find(s => s.id === it.sale_id);
    if (!sale || (sale.status && sale.status !== "completed")) return;
    const key = it.product_name || it.product_id;
    if (!agg[key]) agg[key] = { name: it.product_name || "Unknown", qty: 0, rev: 0, profit: 0 };
    agg[key].qty    += Number(it.quantity || 0);
    agg[key].rev    += Number(it.line_total || 0);
    agg[key].profit += profitOfItem(it);
  });

  const top = Object.values(agg).sort((a, b) => b.qty - a.qty).slice(0, 10);
  const topBody = document.getElementById("topProductsBody");
  if (!top.length) {
    topBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--muted);">No sales yet.</td></tr>`;
  } else {
    topBody.innerHTML = top.map((t, i) =>
      `<tr>
        <td><strong>${i + 1}</strong></td>
        <td>${escapeHtml(t.name)}</td>
        <td>${Math.round(t.qty)}</td>
        <td>${money(t.rev)}</td>
        <td class="${t.profit >= 0 ? "accent-green" : "accent-danger"}" style="font-weight:600;">${money(t.profit)}</td>
      </tr>`
    ).join("");
  }
}

// ── Export CSV ───────────────────────────────────────────────────
function exportSalesCsv() {
  const daySales = allSales.filter(
    s => istDateStr(s.sale_date || s.created_at) === selectedDate &&
         (!s.status || s.status === "completed")
  );
  const rows = [["Bill #", "Time", "Product", "Qty", "Rate", "Line Total", "Cost", "Profit", "Payment"]];
  daySales.forEach(s => {
    itemsForSale(s.id).forEach(it => {
      const p    = profitOfItem(it);
      const cost = Number(it.unit_cost || 0) * Number(it.quantity || 0);
      rows.push([
        s.bill_number || "",
        istTimeStr(s.sale_date || s.created_at),
        it.product_name || "",
        Number(it.quantity),
        Number(it.selling_price || 0).toFixed(2),
        Number(it.line_total || 0).toFixed(2),
        cost.toFixed(2),
        p.toFixed(2),
        s.payment_method || ""
      ]);
    });
  });
  const csv  = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url  = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href  = url;
  link.download = `storewise-sales-${selectedDate}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

// ── OCR Bill Import (Feature 3) ──────────────────────────────────
let extractedItems = [];

function setupOcrImport() {
  const fileInput      = document.getElementById("billImageInput");
  const extractBtn     = document.getElementById("extractBillBtn");
  const statusEl       = document.getElementById("extractStatus");
  const previewWrap    = document.getElementById("billImagePreview");
  const previewImg     = document.getElementById("billPreviewImg");
  const resultsDiv     = document.getElementById("extractedResults");
  const extractedBody  = document.getElementById("extractedItemsBody");
  const downloadBtn    = document.getElementById("downloadExtractedCsv");
  const addInvBtn      = document.getElementById("addExtractedToInventory");
  const clearBtn       = document.getElementById("clearExtracted");

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (!file) return;
    extractBtn.style.display = "inline-flex";
    statusEl.textContent = "File selected: " + file.name;
    resultsDiv.style.display = "none";
    previewWrap.style.display = "block";

    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = e => { previewImg.src = e.target.result; };
      reader.readAsDataURL(file);
    } else {
      previewImg.src = "";
      previewImg.alt = "PDF selected (preview not available)";
    }
  });

  extractBtn.addEventListener("click", async () => {
    const file = fileInput.files[0];
    if (!file) return;

    statusEl.textContent = "Running OCR, please wait\u2026";
    extractBtn.disabled  = true;

    try {
      let text = "";

      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        if (!window.pdfjsLib) {
          throw new Error("PDF engine is still loading. Please try again in a moment.");
        }
        statusEl.textContent = "Reading PDF pages\u2026";
        const buf = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
        for (let pNum = 1; pNum <= pdf.numPages; pNum++) {
          const page = await pdf.getPage(pNum);
          const content = await page.getTextContent();
          const pageText = content.items.map(it => it.str).join(" ").trim();
          if (pageText) {
            text += pageText + "\n";
          } else if (pNum === 1 && window.Tesseract) {
            // Scanned image-only PDF fallback on page 1
            statusEl.textContent = "Scanned PDF detected — running OCR on page 1\u2026";
            const viewport = page.getViewport({ scale: 1.5 });
            const canvas = document.createElement("canvas");
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
            const ocrRes = await Tesseract.recognize(canvas, "eng");
            text += ocrRes.data.text + "\n";
          }
        }
      } else {
        // Image OCR via Tesseract.js
        statusEl.textContent = "Reading bill image\u2026 (may take 10\u201330 seconds)";
        const result = await Tesseract.recognize(file, "eng", {
          logger: m => {
            if (m.status === "recognizing text") {
              statusEl.textContent = "OCR progress: " + Math.round(m.progress * 100) + "%";
            }
          }
        });
        text = result.data.text;
      }

      extractedItems = parseBillText(text);
      renderExtractedItems(extractedBody);
      resultsDiv.style.display = extractedItems.length ? "block" : "none";
      statusEl.textContent = extractedItems.length
        ? `Found ${extractedItems.length} item(s). Review and edit below.`
        : "Could not extract items. Try a clearer image.";
    } catch (err) {
      statusEl.textContent = "OCR failed: " + (err.message || err);
    } finally {
      extractBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener("click", () => {
    if (!extractedItems.length) return;
    const header = ["name", "category", "unit", "quantity", "selling_price", "purchase_price", "threshold"];
    const rows   = [header, ...extractedItems.map(it =>
      [it.name, it.category, it.unit, it.quantity, it.price, it.cost, it.threshold]
    )];
    const csv  = rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url  = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href  = url;
    link.download = "bill-import.csv";
    link.click();
    URL.revokeObjectURL(url);
  });

  addInvBtn.addEventListener("click", async () => {
    if (!extractedItems.length || !currentUser) return;
    addInvBtn.disabled   = true;
    addInvBtn.textContent = "Adding\u2026";
    try {
      const rows = extractedItems.map(it => ({
        user_id:            currentUser.id,
        name:               it.name,
        category:           it.category || "Groceries",
        unit:               it.unit || "piece",
        quantity:           Math.max(1, Math.round(Number(it.quantity) || 1)),
        selling_price:      Number(it.price)    || 0,
        purchase_price:     Number(it.cost)     || 0,
        low_stock_threshold: Math.max(1, Math.round(Number(it.threshold) || 5))
      }));
      const { error } = await client().from("products").insert(rows);
      if (error) throw error;
      showMessage(`${rows.length} product(s) added to inventory!`, "success");
      clearExtractedData(resultsDiv, previewWrap, statusEl, fileInput);
    } catch (err) {
      showMessage("Could not add to inventory: " + err.message, "error");
    } finally {
      addInvBtn.disabled   = false;
      addInvBtn.textContent = "\uD83D\uDCE6 Add to Inventory";
    }
  });

  clearBtn.addEventListener("click", () => {
    clearExtractedData(resultsDiv, previewWrap, statusEl, fileInput);
  });
}

function clearExtractedData(resultsDiv, previewWrap, statusEl, fileInput) {
  extractedItems = [];
  resultsDiv.style.display  = "none";
  previewWrap.style.display = "none";
  statusEl.textContent      = "";
  fileInput.value           = "";
  const extractBillBtn = document.getElementById("extractBillBtn");
  if (extractBillBtn) extractBillBtn.style.display = "none";
}

// Parse OCR text into structured items
function parseBillText(text) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const items = [];

  // Try to detect lines that look like: "ProductName  qty  price"
  // Pattern: word(s), then optional qty number, then price number
  const lineRe = /^([A-Za-z][A-Za-z\s\.\-\/]{2,40}?)\s+(\d+(?:\.\d+)?)\s*(?:x|@|X|\*)?\s*(?:Rs\.?|INR|₹)?\s*(\d+(?:\.\d+)?)$/i;
  const priceRe = /(?:Rs\.?|INR|₹)?\s*(\d{1,6}(?:\.\d{1,2})?)/;

  for (const line of lines) {
    // Skip lines that are clearly headers or totals
    if (/total|subtotal|tax|gst|discount|amount|bill|invoice|date|time|thank|receipt|cash|upi|card|payment|balance|grand/i.test(line)) continue;
    if (line.length < 4) continue;

    const m = line.match(lineRe);
    if (m) {
      items.push({
        name:      m[1].trim(),
        quantity:  m[2],
        price:     m[3],
        cost:      "",
        unit:      "piece",
        category:  "Groceries",
        threshold: "5"
      });
      continue;
    }

    // Fallback: line has a name + at least one number
    const nums = line.match(/\d+(?:\.\d+)?/g) || [];
    const name = line.replace(/\d+(?:\.\d+)?/g, "").replace(/[₹Rs\.\-\/\|]/g, "").trim();
    if (name.length >= 3 && nums.length >= 1) {
      items.push({
        name:      name,
        quantity:  nums.length >= 2 ? nums[0] : "1",
        price:     nums[nums.length - 1],
        cost:      "",
        unit:      "piece",
        category:  "Groceries",
        threshold: "5"
      });
    }
  }

  // Deduplicate by name
  const seen = new Set();
  return items.filter(it => {
    const k = it.name.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 50); // max 50 items
}

function renderExtractedItems(tbody) {
  if (!extractedItems.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:16px;color:var(--muted);">No items extracted.</td></tr>`;
    return;
  }

  tbody.innerHTML = extractedItems.map((it, idx) => `
    <tr data-idx="${idx}">
      <td><input class="ext-name pos-qty-input" data-field="name" data-idx="${idx}" value="${escapeHtml(it.name)}" style="width:160px;"></td>
      <td><input class="ext-qty pos-qty-input" data-field="quantity" data-idx="${idx}" value="${escapeHtml(it.quantity)}" type="number" min="0" style="width:70px;"></td>
      <td>
        <select class="ext-unit pos-qty-input" data-field="unit" data-idx="${idx}" style="width:80px;">
          ${["piece","kg","g","litre","ml","packet","box","bottle"].map(u =>
            `<option value="${u}" ${it.unit === u ? "selected" : ""}>${u}</option>`
          ).join("")}
        </select>
      </td>
      <td><input class="ext-price pos-qty-input" data-field="price" data-idx="${idx}" value="${escapeHtml(it.price)}" type="number" min="0" step="0.01" style="width:90px;"></td>
      <td><button class="pos-remove-btn" data-remove="${idx}" title="Remove">&times;</button></td>
    </tr>
  `).join("");

  // Live edit
  tbody.querySelectorAll("input,select").forEach(el => {
    el.addEventListener("change", () => {
      const idx   = parseInt(el.dataset.idx, 10);
      const field = el.dataset.field;
      if (extractedItems[idx] !== undefined) {
        extractedItems[idx][field] = el.value;
      }
    });
  });

  tbody.querySelectorAll("[data-remove]").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.remove, 10);
      extractedItems.splice(idx, 1);
      renderExtractedItems(tbody);
    });
  });
}

// ── DOMContentLoaded ─────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  if (!client()) {
    showMessage(window.storeWiseSupabaseError || "Configure Supabase.", "error");
    return;
  }

  const { data } = await client().auth.getUser();
  if (!data?.user) {
    window.location.replace("login.html");
    return;
  }
  currentUser = data.user;
  const name = currentUser.user_metadata?.shop_name ||
               currentUser.user_metadata?.full_name ||
               currentUser.email;
  document.getElementById("welcomeText").textContent = "Welcome, " + name;

  // Set today as default
  selectedDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  document.getElementById("reportDate").value = selectedDate;

  document.getElementById("reportDate").addEventListener("change", e => {
    selectedDate = e.target.value;
    renderAll();
  });
  document.getElementById("todayBtn").addEventListener("click", () => {
    selectedDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    document.getElementById("reportDate").value = selectedDate;
    renderAll();
  });
  document.getElementById("refreshButton").addEventListener("click", loadSales);
  document.getElementById("exportSalesBtn").addEventListener("click", exportSalesCsv);
  document.getElementById("logoutButton").addEventListener("click", async () => {
    await client().auth.signOut();
    window.location.replace("login.html");
  });

  if (localStorage.getItem("storewise_theme") === "dark") {
    document.body.classList.add("dark");
    document.getElementById("themeButton").textContent = "Light mode";
  }
  document.getElementById("themeButton").addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const isDark = document.body.classList.contains("dark");
    localStorage.setItem("storewise_theme", isDark ? "dark" : "light");
    document.getElementById("themeButton").textContent = isDark ? "Light mode" : "Dark mode";
  });

  setupOcrImport();
  window.loadSales = loadSales;
  await loadSales();
});
