const client = () => window.storeWiseSupabase;

let currentUser = null;
let allProducts = [];
let editingProductId = null;
let realtimeSubscription = null;
let currentFilter = "all";
let currentLanguage = localStorage.getItem("storewise_language") || "en";

// Feature 6: Translations dictionary (English & Kannada)
const TRANSLATIONS = {
  en: {
    dashboard_title: "Inventory Dashboard",
    loading_shop: "Loading your shop...",
    refresh: "Refresh",
    dark_mode: "Dark mode",
    light_mode: "Light mode",
    sign_out: "Sign out",
    stat_product_types: "Product types",
    stat_total_stock: "Total stock units",
    stat_low_stock: "Low stock",
    stat_out_stock: "Out of stock",
    stat_expiring_soon: "Expiring soon",
    stat_expired: "Expired",
    hint_view_all: "View all",
    hint_in_stock: "View in stock",
    hint_low_stock: "Filter low stock",
    hint_out_stock: "Filter out of stock",
    hint_expiring: "Filter expiring",
    hint_expired: "Filter expired",
    heading_add_product: "Add a product",
    heading_edit_product: "Edit product: ",
    label_product_name: "Product name *",
    label_category: "Category *",
    opt_select_category: "Select category",
    label_brand: "Brand",
    label_unit: "Unit *",
    opt_select_unit: "Select unit",
    label_quantity: "Quantity *",
    label_threshold: "Low-stock threshold *",
    label_purchase_price: "Purchase price (₹) *",
    label_selling_price: "Selling price (₹) *",
    label_sku: "Product code / SKU",
    label_expiry_date: "Expiry date",
    btn_save_product: "Save product",
    btn_update_product: "Update product",
    btn_cancel_edit: "Cancel edit",
    hint_batch_support: "For this initial version, each product has one expiry date. Batch-level expiry tracking will be added separately.",
    heading_products: "All Products",
    btn_whatsapp_order: "WhatsApp Order",
    btn_import_csv: "Import CSV",
    btn_export_csv: "Export CSV",
    btn_show_all: "Show all",
    label_search_products: "Search products",
    th_product: "Product",
    th_category: "Category",
    th_stock: "Stock",
    th_threshold: "Threshold",
    th_selling_price: "Sell price",
    th_expiry_date: "Expiry date",
    th_stock_status: "Stock status",
    th_expiry_alert: "Expiry alert",
    th_actions: "Actions",
    filter_expiring: "Filter Expiring",
    status_in_stock: "In stock",
    status_low_stock: "Low stock",
    status_out_stock: "Out of stock"
  },
  kn: {
    dashboard_title: "ದಾಸ್ತಾನು ನಿಯಂತ್ರಣ ಫಲಕ (Dashboard)",
    loading_shop: "ಅಂಗಡಿಯ ವಿವರಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...",
    refresh: "ರೀಫ್ರೆಶ್ (Refresh)",
    dark_mode: "ಕತ್ತಲೆ ಮೋಡ್",
    light_mode: "ಬೆಳಕು ಮೋಡ್",
    sign_out: "ಲಾಗ್ ಔಟ್ (Sign out)",
    stat_product_types: "ಉತ್ಪನ್ನಗಳ ವಿಧಗಳು",
    stat_total_stock: "ಒಟ್ಟು ದಾಸ್ತಾನು",
    stat_low_stock: "ಕಡಿಮೆ ದಾಸ್ತಾನು",
    stat_out_stock: "ದಾಸ್ತಾನು ಖಾಲಿ",
    stat_expiring_soon: "ಬೇಗ ಅವಧಿ ಮುಗಿಯುವವು",
    stat_expired: "ಅವಧಿ ಮುಗಿದ ಸರಕುಗಳು",
    hint_view_all: "ಎಲ್ಲವನ್ನೂ ವೀಕ್ಷಿಸಿ",
    hint_in_stock: "ದಾಸ್ತಾನಿನಲ್ಲಿರುವವು",
    hint_low_stock: "ಕಡಿಮೆ ದಾಸ್ತಾನು ಮಾತ್ರ",
    hint_out_stock: "ಖಾಲಿಯಾದವುಗಳು",
    hint_expiring: "ಅವಧಿ ಮುಗಿಯುತ್ತಿರುವವು",
    hint_expired: "ಅವಧಿ ಮುಗಿದವುಗಳು",
    heading_add_product: "ಹೊಸ ಉತ್ಪನ್ನ ಸೇರಿಸಿ",
    heading_edit_product: "ಉತ್ಪನ್ನ ತಿದ್ದುಪಡಿ ಮಾಡಿ: ",
    label_product_name: "ಉತ್ಪನ್ನದ ಹೆಸರು *",
    label_category: "ವರ್ಗ (Category) *",
    opt_select_category: "ವರ್ಗ ಆಯ್ಕೆಮಾಡಿ",
    label_brand: "ಬ್ರ್ಯಾಂಡ್ ಹೆಸರು",
    label_unit: "ಪ್ರಮಾಣ ಅಳತೆ (Unit) *",
    opt_select_unit: "ಅಳತೆ ಆಯ್ಕೆಮಾಡಿ",
    label_quantity: "ಪ್ರಮಾಣ (Quantity) *",
    label_threshold: "ಕನಿಷ್ಠ ಎಚ್ಚರಿಕೆ ಮಿತಿ *",
    label_purchase_price: "ಖರೀದಿ ಬೆಲೆ (₹) *",
    label_selling_price: "ಮಾರಾಟ ಬೆಲೆ (₹) *",
    label_sku: "ಉತ್ಪನ್ನ ಕೋಡ್ / SKU",
    label_expiry_date: "ಮುಕ್ತಾಯ ದಿನಾಂಕ (Expiry)",
    btn_save_product: "ಉತ್ಪನ್ನ ಉಳಿಸಿ",
    btn_update_product: "ಉತ್ಪನ್ನ ನವೀಕರಿಸಿ",
    btn_cancel_edit: "ರದ್ದುಮಾಡಿ",
    hint_batch_support: "ಪ್ರಸ್ತುತ ಆವೃತ್ತಿಯಲ್ಲಿ ಪ್ರತಿ ಉತ್ಪನ್ನಕ್ಕೆ ಒಂದು ಮುಕ್ತಾಯ ದಿನಾಂಕವಿರುತ್ತದೆ.",
    heading_products: "ಉತ್ಪನ್ನಗಳ ಪಟ್ಟಿ",
    btn_whatsapp_order: "ವಾಟ್ಸಾಪ್ ಆರ್ಡರ್",
    btn_import_csv: "CSV ಇಂಪೋರ್ಟ್",
    btn_export_csv: "CSV ಎಕ್ಸ್‌ಪೋರ್ಟ್",
    btn_show_all: "ಎಲ್ಲವನ್ನೂ ತೋರಿಸಿ",
    label_search_products: "ಉತ್ಪನ್ನಗಳನ್ನು ಹುಡುಕಿ",
    th_product: "ಉತ್ಪನ್ನ",
    th_category: "ವರ್ಗ",
    th_stock: "ದಾಸ್ತಾನು",
    th_threshold: "ಎಚ್ಚರಿಕೆ ಮಿತಿ",
    th_selling_price: "ಮಾರಾಟ ಬೆಲೆ",
    th_expiry_date: "ಮುಕ್ತಾಯ ದಿನಾಂಕ",
    th_stock_status: "ದಾಸ್ತಾನು ಸ್ಥಿತಿ",
    th_expiry_alert: "ಅವಧಿ ಎಚ್ಚರಿಕೆ",
    th_actions: "ಕ್ರಮಗಳು",
    filter_expiring: "ಅವಧಿ ಮುಗಿಯುವವುಗಳನ್ನು ತೋರಿಸಿ",
    status_in_stock: "ದಾಸ್ತಾನು ಲಭ್ಯ",
    status_low_stock: "ಕಡಿಮೆ ದಾಸ್ತಾನು",
    status_out_stock: "ಖಾಲಿಯಾಗಿದೆ"
  }
};

const FILTER_TITLES = {
  all: "All Products",
  in_stock: "In Stock Products",
  low_stock: "Low Stock Products (Need Reorder)",
  out_of_stock: "Out of Stock Products",
  expiring_soon: "Products Expiring Soon (Within 30 Days)",
  expired: "Expired Products (Action Required)"
};

function applyTranslations() {
  const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key]) {
      el.textContent = dict[key];
    }
  });

  const langBtn = document.getElementById("langButton");
  if (langBtn) {
    langBtn.textContent = currentLanguage === "en" ? "ಕನ್ನಡ" : "English";
  }

  const themeBtn = document.getElementById("themeButton");
  if (themeBtn) {
    const isDark = document.body.classList.contains("dark");
    themeBtn.textContent = isDark ? dict.light_mode : dict.dark_mode;
  }
}

function showMessage(text, type = "") {
  const element = document.getElementById("message");
  if (!element) return;

  element.textContent = text;
  element.className = "message " + type;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function money(value) {
  return "\u20B9" + Number(value || 0).toFixed(2);
}

function productStatus(product) {
  const quantity = Number(product.quantity);
  const threshold = Number(product.low_stock_threshold);
  const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;

  if (quantity <= 0) return [dict.status_out_stock, "out"];
  if (quantity <= threshold) return [dict.status_low_stock, "low"];

  return [dict.status_in_stock, "ok"];
}

// Calculate expiry status and remaining days
function getExpiryAlert(product) {
  if (!product.expiry_date) {
    return { label: currentLanguage === "kn" ? "ಅವಧಿ ಇಲ್ಲ" : "No expiry", statusClass: "expiry-safe", daysLeft: null, level: "none" };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [y, m, d] = product.expiry_date.split("-").map(Number);
  const expDate = new Date(y, m - 1, d);
  expDate.setHours(0, 0, 0, 0);

  const diffTime = expDate - today;
  const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    const daysAgo = Math.abs(daysLeft);
    const label = currentLanguage === "kn" ? `ಅವಧಿ ಮುಗಿದಿದೆ (${daysAgo} ದಿನಗಳ ಹಿಂದೆ)` : `Expired (${daysAgo}d ago)`;
    return { label, statusClass: "expired", daysLeft, level: "expired" };
  }

  if (daysLeft === 0) {
    const label = currentLanguage === "kn" ? "ಇಂದೇ ಮುಕ್ತಾಯವಾಗುತ್ತದೆ!" : "Expires TODAY!";
    return { label, statusClass: "expiring-critical", daysLeft, level: "critical" };
  }

  if (daysLeft <= 7) {
    const label = currentLanguage === "kn" ? `${daysLeft} ದಿನಗಳು ಉಳಿದಿವೆ` : `${daysLeft} days left`;
    return { label, statusClass: "expiring-critical", daysLeft, level: "critical" };
  }

  if (daysLeft <= 30) {
    const label = currentLanguage === "kn" ? `${daysLeft} ದಿನಗಳು ಉಳಿದಿವೆ` : `${daysLeft} days left`;
    return { label, statusClass: "expiring-soon", daysLeft, level: "warning" };
  }

  const label = currentLanguage === "kn" ? `${daysLeft} ದಿನಗಳು` : `${daysLeft} days`;
  return { label, statusClass: "expiry-safe", daysLeft, level: "safe" };
}

function updateSummary(products) {
  document.getElementById("productCount").textContent = products.length;

  const total = products.reduce(
    (sum, product) => sum + Number(product.quantity || 0),
    0
  );
  const low = products.filter((product) => {
    const quantity = Number(product.quantity);
    return quantity > 0 &&
      quantity <= Number(product.low_stock_threshold);
  }).length;
  const out = products.filter(
    (product) => Number(product.quantity) <= 0
  ).length;

  let expiringSoonCount = 0;
  let expiredCount = 0;

  products.forEach((p) => {
    const alert = getExpiryAlert(p);
    if (alert.level === "expired") {
      expiredCount++;
    } else if (alert.level === "critical" || alert.level === "warning") {
      expiringSoonCount++;
    }
  });

  document.getElementById("stockCount").textContent =
    Number(total.toFixed(3)).toLocaleString("en-IN");
  document.getElementById("lowStockCount").textContent = low;
  document.getElementById("outStockCount").textContent = out;
  document.getElementById("expiringSoonCount").textContent = expiringSoonCount;
  document.getElementById("expiredCount").textContent = expiredCount;

  // Alert Banner
  const alertBanner = document.getElementById("expiryAlertBanner");
  const alertText = document.getElementById("expiryAlertText");

  if (expiredCount > 0 || expiringSoonCount > 0) {
    alertBanner.style.display = "flex";
    let messageParts = [];
    if (expiredCount > 0) messageParts.push(`<strong>${expiredCount}</strong> product(s) have EXPIRED`);
    if (expiringSoonCount > 0) messageParts.push(`<strong>${expiringSoonCount}</strong> product(s) expire within 30 days`);
    alertText.innerHTML = `⚠️ <strong>Action Required:</strong> ${messageParts.join(" and ")}!`;
  } else {
    alertBanner.style.display = "none";
  }
}

function setFilter(filterName, scroll = true) {
  currentFilter = filterName;

  document.querySelectorAll(".stat-card.clickable").forEach((card) => {
    if (card.dataset.filter === filterName) {
      card.classList.add("active");
    } else {
      card.classList.remove("active");
    }
  });

  const heading = document.getElementById("tableHeading");
  const badge = document.getElementById("activeFilterBadge");
  const clearBtn = document.getElementById("clearFilterButton");

  heading.textContent = FILTER_TITLES[filterName] || "Products";

  if (filterName !== "all") {
    badge.style.display = "inline-block";
    badge.innerHTML = `Viewing: <strong>${FILTER_TITLES[filterName]}</strong>`;
    clearBtn.style.display = "inline-block";
  } else {
    badge.style.display = "none";
    clearBtn.style.display = "none";
  }

  renderProducts();

  if (scroll) {
    const section = document.getElementById("productsSection");
    if (section) {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}

function renderProducts() {
  const tbody = document.getElementById("productsTable");
  const search = document.getElementById("searchInput").value
    .trim()
    .toLowerCase();

  let products = allProducts.filter((product) => {
    const searchable = [
      product.name,
      product.category,
      product.brand,
      product.sku
    ].join(" ").toLowerCase();

    return searchable.includes(search);
  });

  if (currentFilter === "in_stock") {
    products = products.filter((p) => Number(p.quantity) > 0);
  } else if (currentFilter === "low_stock") {
    products = products.filter((p) => {
      const q = Number(p.quantity);
      return q > 0 && q <= Number(p.low_stock_threshold);
    });
  } else if (currentFilter === "out_of_stock") {
    products = products.filter((p) => Number(p.quantity) <= 0);
  } else if (currentFilter === "expiring_soon") {
    products = products.filter((p) => {
      const alert = getExpiryAlert(p);
      return alert.level === "critical" || alert.level === "warning";
    });
  } else if (currentFilter === "expired") {
    products = products.filter((p) => {
      const alert = getExpiryAlert(p);
      return alert.level === "expired";
    });
  }

  updateSummary(allProducts);

  if (!products.length) {
    const emptyMsg = currentFilter !== "all"
      ? `No products found matching "${FILTER_TITLES[currentFilter]}".`
      : "No products found. Add a product above.";
    tbody.innerHTML = `<tr><td colspan="9">${emptyMsg}</td></tr>`;
    return;
  }

  tbody.innerHTML = products.map((product) => {
    const [status, statusClass] = productStatus(product);
    const expiry = product.expiry_date || "\u2014";
    const expiryAlert = getExpiryAlert(product);

    return `
      <tr>
        <td>
          <strong>${escapeHtml(product.name)}</strong>
          <br><small>${escapeHtml(product.sku || "")}</small>
        </td>
        <td>${escapeHtml(product.category)}</td>
        <td>${Number(product.quantity)} ${escapeHtml(product.unit)}</td>
        <td>${Number(product.low_stock_threshold)}</td>
        <td>${money(product.selling_price)}</td>
        <td>${escapeHtml(expiry)}</td>
        <td><span class="status ${statusClass}">${status}</span></td>
        <td><span class="status ${expiryAlert.statusClass}">${escapeHtml(expiryAlert.label)}</span></td>
        <td>
          <button class="small-button" data-action="edit"
                  data-id="${escapeHtml(product.id)}" title="Edit product details">Edit</button>
          <button class="small-button" data-action="adjust"
                  data-id="${escapeHtml(product.id)}" title="Adjust stock count">Adjust</button>
          <button class="small-button" data-action="delete"
                  data-id="${escapeHtml(product.id)}" style="background:#dc2626;" title="Permanently delete">Delete</button>
        </td>
      </tr>
    `;
  }).join("");
}

async function loadProducts(silent = false) {
  if (!silent) showMessage("Loading products...");

  const { data, error } = await client()
    .from("products")
    .select("*")
    .is("archived_at", null)
    .order("name", { ascending: true });

  if (error) {
    showMessage("Could not load products: " + error.message, "error");
    return;
  }

  allProducts = data || [];
  renderProducts();
  if (!silent) showMessage("Inventory loaded.", "success");
}

function startEditProduct(productId) {
  const product = allProducts.find((item) => item.id === productId);
  if (!product) return;

  editingProductId = productId;
  const form = document.getElementById("productForm");

  form.elements["product_id"].value = product.id;
  form.elements["name"].value = product.name || "";
  form.elements["category"].value = product.category || "";
  form.elements["brand"].value = product.brand || "";
  form.elements["unit"].value = product.unit || "piece";
  form.elements["quantity"].value = Number(product.quantity);
  form.elements["threshold"].value = Number(product.low_stock_threshold);
  form.elements["purchase_price"].value = Number(product.purchase_price);
  form.elements["selling_price"].value = Number(product.selling_price);
  form.elements["sku"].value = product.sku || "";
  form.elements["expiry_date"].value = product.expiry_date || "";

  const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
  document.getElementById("formHeading").textContent = dict.heading_edit_product + product.name;
  document.getElementById("saveProductButton").textContent = dict.btn_update_product;
  document.getElementById("cancelEditButton").style.display = "inline-block";

  form.scrollIntoView({ behavior: "smooth" });
  form.elements["name"].focus();
}

function cancelEdit() {
  editingProductId = null;
  const form = document.getElementById("productForm");
  form.reset();
  form.elements["product_id"].value = "";
  const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
  document.getElementById("formHeading").textContent = dict.heading_add_product;
  document.getElementById("saveProductButton").textContent = dict.btn_save_product;
  document.getElementById("cancelEditButton").style.display = "none";
}

async function handleProductFormSubmit(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const button = document.getElementById("saveProductButton");
  const data = new FormData(form);

  const name = String(data.get("name") || "").trim();
  const category = String(data.get("category") || "").trim();
  const brand = String(data.get("brand") || "").trim();
  const unit = String(data.get("unit") || "").trim();
  const sku = String(data.get("sku") || "").trim();
  const quantity = Number(data.get("quantity"));
  const threshold = Number(data.get("threshold"));
  const purchasePrice = Number(data.get("purchase_price"));
  const sellingPrice = Number(data.get("selling_price"));
  const expiryDate = String(data.get("expiry_date") || "") || null;

  if (
    !name || !category || !unit ||
    !Number.isFinite(quantity) || quantity < 0 ||
    !Number.isFinite(threshold) || threshold < 0 ||
    !Number.isFinite(purchasePrice) || purchasePrice < 0 ||
    !Number.isFinite(sellingPrice) || sellingPrice < 0
  ) {
    showMessage("Check the required fields and numeric values.", "error");
    return;
  }

  button.disabled = true;

  try {
    if (editingProductId) {
      button.textContent = "Updating...";

      const oldProduct = allProducts.find((p) => p.id === editingProductId);
      const oldQuantity = oldProduct ? Number(oldProduct.quantity) : quantity;

      const { error: updateError } = await client()
        .from("products")
        .update({
          name,
          category,
          brand: brand || null,
          unit,
          quantity,
          low_stock_threshold: threshold,
          purchase_price: purchasePrice,
          selling_price: sellingPrice,
          sku: sku || null,
          expiry_date: expiryDate,
          updated_at: new Date().toISOString()
        })
        .eq("id", editingProductId);

      if (updateError) throw updateError;

      if (oldQuantity !== quantity) {
        await client().from("stock_movements").insert({
          user_id: currentUser.id,
          product_id: editingProductId,
          movement_type: "adjustment",
          quantity_change: quantity - oldQuantity,
          old_quantity: oldQuantity,
          new_quantity: quantity,
          reason: "Product details updated"
        });
      }

      showMessage(`Product "${name}" updated successfully.`, "success");
      cancelEdit();
    } else {
      button.textContent = "Saving...";

      const duplicate = allProducts.find((product) =>
        product.name.toLowerCase() === name.toLowerCase() &&
        (product.sku || "").toLowerCase() === sku.toLowerCase()
      );

      if (duplicate) {
        throw new Error(
          "A similar product already exists. Use Edit or stock adjustment instead."
        );
      }

      const { data: product, error } = await client()
        .from("products")
        .insert({
          user_id: currentUser.id,
          name,
          category,
          brand: brand || null,
          unit,
          quantity,
          low_stock_threshold: threshold,
          purchase_price: purchasePrice,
          selling_price: sellingPrice,
          sku: sku || null,
          expiry_date: expiryDate
        })
        .select()
        .single();

      if (error) throw error;

      await client()
        .from("stock_movements")
        .insert({
          user_id: currentUser.id,
          product_id: product.id,
          movement_type: "initial_stock",
          quantity_change: quantity,
          old_quantity: 0,
          new_quantity: quantity,
          reason: "Initial stock"
        });

      showMessage(`Product "${name}" saved successfully.`, "success");
      form.reset();
    }

    await loadProducts(true);
  } catch (error) {
    showMessage(error.message || "Operation failed.", "error");
  } finally {
    button.disabled = false;
    const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
    button.textContent = editingProductId ? dict.btn_update_product : dict.btn_save_product;
  }
}

async function adjustStock(productId) {
  const product = allProducts.find((item) => item.id === productId);
  if (!product) return;

  const quantityText = prompt(
    `Current stock: ${product.quantity} ${product.unit}\nEnter the new total quantity:`
  );
  if (quantityText === null) return;

  const newQuantity = Number(quantityText);
  if (!Number.isFinite(newQuantity) || newQuantity < 0) {
    showMessage("Enter a valid quantity of zero or more.", "error");
    return;
  }

  const reason = prompt("Why is the stock changing? (Required, e.g. 'Received stock', 'Damaged goods')");
  if (!reason || !reason.trim()) {
    showMessage("A reason is required for stock adjustments.", "error");
    return;
  }

  if (newQuantity === Number(product.quantity)) {
    showMessage("Quantity has not changed.");
    return;
  }

  const { error } = await client().rpc("adjust_stock", {
    p_product_id: productId,
    p_new_quantity: newQuantity,
    p_reason: reason.trim()
  });

  if (error) {
    showMessage("Stock adjustment failed: " + error.message, "error");
    return;
  }

  showMessage("Stock updated.", "success");
  await loadProducts(true);
}

async function deleteProduct(productId) {
  const product = allProducts.find((item) => item.id === productId);
  if (!product) return;

  const confirmed = confirm(
    `⚠️ Are you sure you want to PERMANENTLY DELETE "${product.name}"?\n\nThis will remove the product and its movement history from all devices. This action cannot be undone!`
  );

  if (!confirmed) {
    return;
  }

  showMessage(`Deleting "${product.name}"...`);

  try {
    await client()
      .from("stock_movements")
      .delete()
      .eq("product_id", productId);

    const { error } = await client()
      .from("products")
      .delete()
      .eq("id", productId);

    if (error) throw error;

    if (editingProductId === productId) {
      cancelEdit();
    }

    showMessage(`Product "${product.name}" deleted successfully.`, "success");
    await loadProducts(true);
  } catch (error) {
    showMessage("Could not delete product: " + error.message, "error");
  }
}

// Feature 4: WhatsApp Distributor Order Share
function shareWhatsAppOrder() {
  const shopName = currentUser?.user_metadata?.shop_name || "My Store";
  const dateStr = new Date().toLocaleDateString("en-IN");

  const lowStockItems = allProducts.filter((p) => {
    const q = Number(p.quantity);
    return q <= Number(p.low_stock_threshold);
  });

  if (!lowStockItems.length) {
    alert("Great news! All products currently have sufficient stock. There are no low-stock items to order.");
    return;
  }

  let text = `📦 *STOCK PURCHASE ORDER*\n`;
  text += `🏪 *Store:* ${shopName}\n`;
  text += `📅 *Date:* ${dateStr}\n\n`;
  text += `Please supply the following items:\n`;

  lowStockItems.forEach((p, idx) => {
    const need = Math.max(1, Math.ceil(Number(p.low_stock_threshold) * 2 - Number(p.quantity)));
    text += `${idx + 1}. *${p.name}* (${p.category}) - Current: ${Number(p.quantity)} ${p.unit} | *Order Qty: ${need} ${p.unit}*\n`;
  });

  text += `\nThank you!`;

  const encoded = encodeURIComponent(text);
  const whatsappUrl = `https://api.whatsapp.com/send?text=${encoded}`;
  window.open(whatsappUrl, "_blank");
}

// Feature 5: Bulk Import CSV Handler
async function handleCsvImport(event) {
  const file = event.target.files[0];
  if (!file) return;

  showMessage("Reading CSV file...");

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const text = e.target.result;
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

      if (lines.length < 2) {
        throw new Error("CSV file is empty or missing data rows.");
      }

      // Expected columns: name, category, unit, quantity, threshold, purchase_price, selling_price, brand, sku, expiry_date
      const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());
      const requiredCols = ["name", "category", "unit", "quantity", "selling_price"];

      for (const col of requiredCols) {
        if (!headers.some((h) => h.includes(col))) {
          throw new Error(`CSV missing required column: "${col}". Please check header row.`);
        }
      }

      const getColIdx = (keyword) => headers.findIndex((h) => h.includes(keyword));

      const nameIdx = getColIdx("name");
      const catIdx = getColIdx("category");
      const unitIdx = getColIdx("unit");
      const qtyIdx = getColIdx("quantity");
      const threshIdx = getColIdx("threshold");
      const buyIdx = getColIdx("purchase");
      const sellIdx = getColIdx("sell");
      const brandIdx = getColIdx("brand");
      const skuIdx = getColIdx("sku");
      const expIdx = getColIdx("expir");

      const newRows = [];

      for (let i = 1; i < lines.length; i++) {
        // Simple comma split handling quotes
        const cols = lines[i].split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map((v) => v.trim().replace(/^"|"$/g, ""));
        if (!cols[nameIdx]) continue;

        newRows.push({
          user_id: currentUser.id,
          name: cols[nameIdx],
          category: cols[catIdx] || "Groceries",
          unit: cols[unitIdx] || "piece",
          quantity: Number(cols[qtyIdx]) || 0,
          low_stock_threshold: threshIdx !== -1 && cols[threshIdx] ? Number(cols[threshIdx]) : 5,
          purchase_price: buyIdx !== -1 && cols[buyIdx] ? Number(cols[buyIdx]) : 0,
          selling_price: sellIdx !== -1 && cols[sellIdx] ? Number(cols[sellIdx]) : 0,
          brand: brandIdx !== -1 && cols[brandIdx] ? cols[brandIdx] : null,
          sku: skuIdx !== -1 && cols[skuIdx] ? cols[skuIdx] : null,
          expiry_date: expIdx !== -1 && cols[expIdx] ? cols[expIdx] : null
        });
      }

      if (!newRows.length) {
        throw new Error("No valid product rows found in CSV.");
      }

      showMessage(`Importing ${newRows.length} products to database...`);

      const { data, error } = await client()
        .from("products")
        .insert(newRows)
        .select();

      if (error) throw error;

      showMessage(`Successfully imported ${newRows.length} products!`, "success");
      await loadProducts(true);
    } catch (err) {
      showMessage("CSV Import Failed: " + err.message, "error");
    } finally {
      event.target.value = "";
    }
  };

  reader.readAsText(file);
}

function exportCsv() {
  const columns = [
    ["Product", "name"],
    ["Category", "category"],
    ["Brand", "brand"],
    ["Quantity", "quantity"],
    ["Unit", "unit"],
    ["Low stock threshold", "low_stock_threshold"],
    ["Purchase price", "purchase_price"],
    ["Selling price", "selling_price"],
    ["SKU", "sku"],
    ["Expiry date", "expiry_date"]
  ];
  const quote = (value) =>
    '"' + String(value ?? "").replace(/"/g, '""') + '"';
  const rows = [
    columns.map(([heading]) => quote(heading)).join(","),
    ...allProducts.map((product) =>
      columns.map(([, key]) => quote(product[key])).join(",")
    )
  ];
  const blob = new Blob(["\uFEFF" + rows.join("\r\n")], {
    type: "text/csv;charset=utf-8;"
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "storewise-inventory.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function setupRealtimeSync() {
  try {
    realtimeSubscription = client()
      .channel("storewise-products-changes")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "products"
        },
        () => {
          loadProducts(true);
        }
      )
      .subscribe();
  } catch (e) {
    console.warn("Realtime subscription error:", e);
  }
}

// Feature 7: Bill (image/PDF) import
let billImportRows = [];

function billImportMsg(text, type) {
  const el = document.getElementById("billImportStatus");
  if (!el) return;
  el.textContent = text || "";
  el.className = "message " + (type || "");
}

function parseBillText(text) {
  const rows = [];
  const lines = (text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const skipRe = /total|subtotal|tax|grand|bill|invoice|date|thank|cash|change|discount|qty|price|amount|s\.?no|sr\.?no/i;
  for (const line of lines) {
    if (skipRe.test(line) && !/\d/.test(line.replace(/[^0-9]/g, ""))) continue;
    // find numbers
    const numMatches = line.match(/\d+(?:\.\d+)?/g);
    if (!numMatches || numMatches.length === 0) continue;
    // skip obvious total lines
    if (/total|grand|subtotal|tax/i.test(line)) continue;
    // name = part before first number
    const firstNumIdx = line.search(/\d/);
    let name = firstNumIdx > 0 ? line.slice(0, firstNumIdx).trim() : line;
    // remove trailing non-alphanumeric
    name = name.replace(/[^A-Za-z0-9 &\-]/g, "").trim();
    if (!name || name.length < 2) {
      // fallback: use whole line as name
      name = line.replace(/\d+(?:\.\d+)?/g, "").trim() || "Item";
    }
    const nums = numMatches.map(Number);
    let qty = nums[0] || 1;
    let price = nums.length >= 2 ? nums[1] : 0;
    // if qty looks like price (large) and price 0, adjust
    if (qty > 1000 && price === 0) { price = qty; qty = 1; }
    rows.push({
      user_id: currentUser.id,
      name: name,
      category: "Groceries",
      unit: "piece",
      quantity: qty,
      low_stock_threshold: 5,
      purchase_price: 0,
      selling_price: price,
      brand: null,
      sku: null,
      expiry_date: null
    });
  }
  // de-dup by name
  const seen = new Set();
  const unique = [];
  for (const r of rows) {
    const key = r.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(r);
  }
  return unique;
}

async function extractTextFromImage(file) {
  billImportMsg("Running OCR on image… this may take a moment.", "");
  if (!window.Tesseract) throw new Error("OCR library not loaded.");
  const { data } = await Tesseract.recognize(file, "eng");
  return data?.text || "";
}

async function extractTextFromPdf(file) {
  billImportMsg("Extracting text from PDF…", "");
  if (!window.pdfjsLib) throw new Error("PDF library not loaded.");
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let text = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map((it) => it.str).join(" ") + "\n";
  }
  return text;
}
function renderBillImportTable() {
  const tbody = document.getElementById("billImportTableBody");
  if (!tbody) return;
  if (!billImportRows.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:20px;">No products extracted. Try a clearer image or edit manually.</td></tr>`;
    return;
  }
  tbody.innerHTML = billImportRows
    .map((r, idx) => `
      <tr>
        <td><input data-idx="${idx}" data-field="name" value="${escapeHtml(r.name)}" style="width:120px;"></td>
        <td>
          <select data-idx="${idx}" data-field="category" style="width:110px;">
            ${["Groceries","Beverages","Snacks","Household items"].map(c => `<option ${r.category===c?"selected":""}>${c}</option>`).join("")}
          </select>
        </td>
        <td><input data-idx="${idx}" data-field="unit" value="${escapeHtml(r.unit)}" style="width:70px;"></td>
        <td><input data-idx="${idx}" data-field="quantity" type="number" value="${r.quantity}" style="width:60px;"></td>
        <td><input data-idx="${idx}" data-field="low_stock_threshold" type="number" value="${r.low_stock_threshold}" style="width:60px;"></td>
        <td><input data-idx="${idx}" data-field="purchase_price" type="number" step="0.01" value="${r.purchase_price}" style="width:70px;"></td>
        <td><input data-idx="${idx}" data-field="selling_price" type="number" step="0.01" value="${r.selling_price}" style="width:70px;"></td>
        <td><input data-idx="${idx}" data-field="sku" value="${escapeHtml(r.sku || "")}" style="width:80px;"></td>
        <td><button type="button" class="small-button" data-bill-remove="${idx}" style="background:#dc2626;">✕</button></td>
      </tr>
    `).join("");
  // wire inputs
  tbody.querySelectorAll("input,select").forEach((el) => {
    el.addEventListener("change", (e) => {
      const idx = Number(e.target.dataset.idx);
      const field = e.target.dataset.field;
      if (!billImportRows[idx]) return;
      let val = e.target.value;
      if (["quantity","low_stock_threshold","purchase_price","selling_price"].includes(field)) val = Number(val);
      if (val === "") val = null;
      billImportRows[idx][field] = val;
    });
  });
  tbody.querySelectorAll("button[data-bill-remove]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.billRemove);
      billImportRows.splice(idx, 1);
      renderBillImportTable();
    });
  });
}

function openBillImportModal() {
  document.getElementById("billImportModal").style.display = "flex";
}

function closeBillImportModal() {
  document.getElementById("billImportModal").style.display = "none";
  billImportRows = [];
  renderBillImportTable();
}

async function handleBillImport(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  billImportRows = [];
  openBillImportModal();
  try {
    let text = "";
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      text = await extractTextFromPdf(file);
    } else {
      text = await extractTextFromImage(file);
    }
    billImportRows = parseBillText(text);
    // attach user_id
    billImportRows.forEach((r) => (r.user_id = currentUser.id));
    billImportMsg(`Extracted ${billImportRows.length} product(s). Review/edit then import.`, "success");
    renderBillImportTable();
  } catch (err) {
    billImportMsg("Import failed: " + (err.message || err), "error");
  }
}

async function confirmBillImport() {
  if (!billImportRows.length) {
    billImportMsg("No rows to import.", "error");
    return;
  }
  billImportMsg("Importing…", "");
  try {
    const { error } = await client().from("products").insert(billImportRows);
    if (error) throw error;
    billImportMsg(`Imported ${billImportRows.length} products.`, "success");
    await loadProducts(true);
    // also download CSV
    exportBillCsv();
    setTimeout(closeBillImportModal, 1200);
  } catch (err) {
    billImportMsg("Import failed: " + (err.message || err), "error");
  }
}

function exportBillCsv() {
  if (!billImportRows.length) return;
  const columns = [["Product","name"],["Category","category"],["Brand","brand"],["Quantity","quantity"],["Unit","unit"],["Low stock threshold","low_stock_threshold"],["Purchase price","purchase_price"],["Selling price","selling_price"],["SKU","sku"],["Expiry date","expiry_date"]];
  const quote = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const rows = [columns.map(([h]) => quote(h)).join(",")];
  billImportRows.forEach((r) => rows.push(columns.map(([,k]) => quote(r[k])).join(",")));
  const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "storewise-bill-import.csv";
  link.click();
  URL.revokeObjectURL(url);
}
// simpler: fetch with id
async function refreshTodayWidget() {
  try {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const { data: sales } = await client().from("sales").select("id,total_amount,grand_total,status,sale_date,created_at");
    const { data: items } = await client().from("sale_items").select("line_total,unit_cost,quantity,sale_id");
    const todaySales = (sales || []).filter((s) => (s.status || "completed") === "completed" && new Date(s.sale_date || s.created_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === today);
    let rev = 0, profit = 0;
    todaySales.forEach((s) => { rev += Number(s.total_amount || s.grand_total || 0); });
    const ids = new Set(todaySales.map((s) => s.id));
    (items || []).forEach((it) => {
      if (!ids.has(it.sale_id)) return;
      profit += Number(it.line_total || 0) - Number(it.unit_cost || 0) * Number(it.quantity || 0);
    });
    const elC = document.getElementById("todaySalesCount");
    const elR = document.getElementById("todayRevenue");
    const elP = document.getElementById("todayProfit");
    if (elC) elC.textContent = todaySales.length;
    if (elR) elR.textContent = "₹" + rev.toFixed(2);
    if (elP) elP.textContent = "₹" + profit.toFixed(2);
  } catch (e) { console.warn(e); }
}
document.addEventListener("DOMContentLoaded", async () => {
  if (!client()) {
    showMessage(
      window.storeWiseSupabaseError ||
        "Configure Supabase before using StoreWise.",
      "error"
    );
    return;
  }

  const { data, error } = await client().auth.getUser();
  if (error || !data.user) {
    window.location.replace("login.html");
    return;
  }

  currentUser = data.user;
  const profileName = currentUser.user_metadata?.shop_name ||
    currentUser.user_metadata?.full_name ||
    currentUser.email;

  document.getElementById("welcomeText").textContent =
    "Welcome, " + profileName;
  document.getElementById("productForm")
    .addEventListener("submit", handleProductFormSubmit);
  document.getElementById("cancelEditButton")
    .addEventListener("click", cancelEdit);
  document.getElementById("searchInput")
    .addEventListener("input", renderProducts);
  document.getElementById("refreshButton")
    .addEventListener("click", () => loadProducts(false));
  document.getElementById("exportButton")
    .addEventListener("click", exportCsv);

  // Feature 4: WhatsApp Button Listener
  document.getElementById("whatsappOrderButton")
    .addEventListener("click", shareWhatsAppOrder);

  // Feature 5: CSV Import Listeners
  const csvInput = document.getElementById("csvFileInput");
  document.getElementById("importCsvButton").addEventListener("click", () => {
    csvInput.click();
  });
  csvInput.addEventListener("change", handleCsvImport);

  // Feature 7: Bill Import Listeners
  const billInput = document.getElementById("billFileInput");
  document.getElementById("importBillButton").addEventListener("click", () => {
    billInput.click();
  });
  billInput.addEventListener("change", handleBillImport);
  document.getElementById("closeBillImportModal").addEventListener("click", closeBillImportModal);
  document.getElementById("cancelBillImportBtn").addEventListener("click", closeBillImportModal);
  document.getElementById("confirmBillImportBtn").addEventListener("click", confirmBillImport);
  document.getElementById("exportBillCsvBtn").addEventListener("click", exportBillCsv);

  // Feature 6: Language Toggle Listener
  document.getElementById("langButton").addEventListener("click", () => {
    currentLanguage = currentLanguage === "en" ? "kn" : "en";
    localStorage.setItem("storewise_language", currentLanguage);
    applyTranslations();
    renderProducts();
  });

  // Expiry alert banner action
  const viewExpiringBtn = document.getElementById("viewExpiringButton");
  const clearFilterBtn = document.getElementById("clearFilterButton");

  viewExpiringBtn.addEventListener("click", () => {
    setFilter("expiring_soon");
  });

  clearFilterBtn.addEventListener("click", () => {
    setFilter("all");
  });

  document.querySelectorAll(".stat-card.clickable").forEach((card) => {
    card.addEventListener("click", () => {
      const filter = card.dataset.filter;
      setFilter(filter);
    });
  });

  document.getElementById("productsTable")
    .addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;

      const action = button.dataset.action;
      const id = button.dataset.id;

      if (action === "edit") {
        startEditProduct(id);
      } else if (action === "adjust") {
        await adjustStock(id);
      } else if (action === "delete") {
        await deleteProduct(id);
      }
    });

  document.getElementById("logoutButton")
    .addEventListener("click", async () => {
      if (realtimeSubscription) {
        client().removeChannel(realtimeSubscription);
      }
      const { error: signOutError } = await client().auth.signOut();
      if (signOutError) {
        showMessage("Could not sign out: " + signOutError.message, "error");
        return;
      }

      window.location.replace("login.html");
    });

  if (localStorage.getItem("storewise_theme") === "dark") {
    document.body.classList.add("dark");
    document.getElementById("themeButton").textContent = "Light mode";
  }

  document.getElementById("themeButton")
    .addEventListener("click", () => {
      document.body.classList.toggle("dark");
      const isDark = document.body.classList.contains("dark");
      localStorage.setItem("storewise_theme", isDark ? "dark" : "light");
      const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
      document.getElementById("themeButton").textContent =
        isDark ? dict.light_mode : dict.dark_mode;
    });

  applyTranslations();
  await loadProducts();
  refreshTodayWidget();
  // keyboard shortcut: "/" focuses search
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
      e.preventDefault();
      document.getElementById("searchInput")?.focus();
    }
  });
  setupRealtimeSync();
});
