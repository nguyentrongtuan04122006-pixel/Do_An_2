import { escapeProductHtml, getProductList, PRODUCT_STORAGE_KEY } from "./product.js";
import { findProductVariant, layTonKhoSanPhamDangChon, isValidStockSelection, validateStockItems } from "./inventory.js";
import { getCheckoutBuyer, saveOrder } from "./order.js";
import { applyVoucherCode, evaluateVoucher, findVoucherByCode, markVoucherUsed, takePendingVoucher } from "./voucher.js";

// ==========================================================================
// CART.JS - QUẢN LÝ GIỎ HÀNG PHÂN BIỆT THEO TỪNG TÀI KHOẢN NGƯỜI DÙNG
// ==========================================================================

/**
 * Lấy thông tin tài khoản người dùng đang đăng nhập
 */
export function getCurrentUser() {
    try {
        return JSON.parse(localStorage.getItem("currentUser"));
    } catch (e) {
        console.error("Lỗi đọc currentUser:", e);
        return null;
    }
}

/**
 * Lấy key lưu trữ giỏ hàng trong localStorage dựa theo tài khoản đang đăng nhập
 * - Người dùng đăng nhập: "cart_user_{id}" hoặc "cart_user_{account}"
 * - Chưa đăng nhập: null (bắt buộc phải đăng nhập)
 */
export function getCartStorageKey() {
    const currentUser = getCurrentUser();
    if (currentUser && (currentUser.id || currentUser.account)) {
        const userIdentifier = currentUser.id || currentUser.account;
        return `cart_user_${userIdentifier}`;
    }
    return null;
}

/**
 * Lấy danh sách sản phẩm trong giỏ hàng của tài khoản hiện tại
 */
export function getCart() {
    const key = getCartStorageKey();
    if (!key) return [];
    try {
        return JSON.parse(localStorage.getItem(key)) || [];
    } catch (e) {
        console.error("Lỗi đọc giỏ hàng:", e);
        return [];
    }
}

/**
 * Lưu danh sách sản phẩm vào giỏ hàng của tài khoản hiện tại
 */
export function saveCart(cart) {
    const key = getCartStorageKey();
    if (!key) return;
    localStorage.setItem(key, JSON.stringify(cart));
    updateHeaderCartCount();
}

/**
 * Cập nhật số lượng sản phẩm trên icon Giỏ hàng ở Header
 */
export function updateHeaderCartCount() {
    const currentUser = getCurrentUser();
    if (!currentUser) {
        document.querySelectorAll(".navbar__cart-count").forEach(badge => {
            badge.textContent = 0;
            badge.style.display = "none";
        });
        return;
    }

    const cart = getCart();
    const totalCount = cart.reduce((total, item) => total + (Number(item.quantity) || 1), 0);

    const countBadges = document.querySelectorAll(".navbar__cart-count");
    countBadges.forEach(badge => {
        badge.textContent = totalCount;
        badge.style.display = totalCount > 0 ? "inline-block" : "none";
    });
}

/**
 * Thêm sản phẩm vào giỏ hàng
 * @param {Object} newItem - Thông tin sản phẩm cần thêm
 * @returns {boolean} - true nếu thêm thành công, false nếu chưa đăng nhập hoặc lỗi
 */
export function addToCart(newItem) {
    const currentUser = getCurrentUser();
    if (!currentUser) {
        if (confirm("Bạn cần đăng nhập tài khoản để thêm sản phẩm vào giỏ hàng!\nBạn có muốn chuyển đến trang Đăng nhập ngay bây giờ?")) {
            window.location.href = "login.html";
        }
        return false;
    }
    try {
        const products = getProductList();
        validateStockItems(products, [newItem]);
        const cart = getCart();
        const product = products.find(item => String(item.id) === String(newItem.productId));
        const variant = findProductVariant(product, newItem);
        //kiểm tra 2 sp trong giỏ hàng giống nhau ko
        const sameVariant = item => String(item.productId) === String(newItem.productId) &&
            isValidStockSelection(product, item) &&
            (findProductVariant(product, item)?.id || null) === (variant?.id || null);
        const existingIndex = cart.findIndex(sameVariant);
        const canonicalItem = {
            ...newItem,
            variantId: variant?.id || null,
            colorValue: variant?.color || "",
            typeValue: variant?.type || "",
            quantity: Number(newItem.quantity)
        };
        if (existingIndex > -1) {
            cart[existingIndex] = {
                ...cart[existingIndex],
                ...canonicalItem,
                quantity: Number(cart[existingIndex].quantity) + canonicalItem.quantity
            };
        } else {
            cart.push({ ...canonicalItem, selected: true });
        }
        // Tính cả những dòng giỏ cũ trùng biến thể để không cộng quá tồn kho.
        validateStockItems(products, cart.filter(sameVariant));
        saveCart(cart);
        return true;
    } catch (error) {
        alert(error.message || "Không thể thêm sản phẩm vào giỏ hàng.");
        return false;
    }
}

/**
 * Xóa một sản phẩm khỏi giỏ hàng
 */
export function removeFromCart(index) {
    const cart = getCart();
    if (index >= 0 && index < cart.length) {
        cart.splice(index, 1);
        saveCart(cart);
    }
}

/**
 * Cập nhật số lượng của một sản phẩm
 */
export function updateQuantity(index, newQty) {
    const cart = getCart();
    if (index >= 0 && index < cart.length) {
        try {
            const products = getProductList();
            const product = products.find(item => String(item.id) === String(cart[index].productId));
            const variant = product && findProductVariant(product, cart[index]);
            cart[index].quantity = Number(newQty);
            validateStockItems(products, [cart[index]]);
            //Kiểm tra tổng số lượng cùng phân loại
            validateStockItems(products, cart.filter(item =>
                String(item.productId) === String(cart[index].productId) &&
                isValidStockSelection(product, item) &&
                (findProductVariant(product, item)?.id || null) === (variant?.id || null)
            ));
            saveCart(cart);
            return true;
        } catch (error) {
            alert(error.message || "Số lượng sản phẩm không hợp lệ.");
        }
    }
    return false;
}

/**
 * Hiển thị thông báo Toast nhanh khi thêm vào giỏ hàng thành công
 */
export function showAddToCartSuccessToast(productName, quantity) {
    let toast = document.getElementById("add_cart_toast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "add_cart_toast";
        toast.style.cssText = `
            position: fixed;
            top: 80px;
            right: 24px;
            background: #ffffff;
            color: #1e293b;
            padding: 16px 20px;
            border-radius: 8px;
            box-shadow: 0 10px 25px rgba(0,0,0,0.15);
            border-left: 5px solid #22c55e;
            z-index: 99999;
            display: flex;
            align-items: center;
            gap: 12px;
            font-family: inherit;
            font-size: 14px;
            transition: all 0.3s ease;
            transform: translateX(120%);
        `;
        document.body.appendChild(toast);
    }

    toast.innerHTML = `
        <span class="material-symbols-outlined" style="color: #22c55e; font-size: 26px;">check_circle</span>
        <div>
            <div style="font-weight: 700; color: #0f172a; margin-bottom: 2px;">Thêm vào giỏ hàng thành công!</div>
            <div style="color: #64748b; font-size: 13px;">Đã thêm ${escapeProductHtml(quantity)}x <strong>${escapeProductHtml(productName)}</strong></div>
        </div>
    `;

    toast.style.transform = "translateX(0)";
    setTimeout(() => {
        toast.style.transform = "translateX(120%)";
    }, 2500);
}

// ==========================================================================
// RENDER TRANG GIỎ HÀNG (DÀNH CHO cart.html)
// ==========================================================================

function toggleCartStructure(hasItems) {
    const headerRow = document.getElementById("cart_header_row");
    const voucherSec = document.getElementById("cart_voucher_section");
    const checkoutBar = document.getElementById("cart_checkout_bar");

    const displayStyle = hasItems ? "" : "none";
    if (headerRow) headerRow.style.display = displayStyle;
    if (voucherSec) voucherSec.style.display = displayStyle;
    if (checkoutBar) checkoutBar.style.display = displayStyle;
}

export function renderCartPage() {
    const container = document.getElementById("cart_items_wrapper");
    if (!container) return;

    const currentUser = getCurrentUser();

    // Nếu chưa đăng nhập: yêu cầu đăng nhập để xem giỏ hàng
    if (!currentUser) {
        toggleCartStructure(false);
        container.innerHTML = `
            <div class="cart-box cart-empty-card py-5 text-center">
                <div class="empty-cart-icon-wrapper mb-3">
                    <span class="material-symbols-outlined empty-cart-icon">account_circle</span>
                </div>
                <h4 class="fw-bold text-dark mb-2">Bạn chưa đăng nhập</h4>
                <p class="text-secondary small mb-4">Vui lòng đăng nhập để xem và quản lý giỏ hàng của bạn nhé!</p>
                <a href="login.html" class="btn btn-empty-shopping">
                    <span class="material-symbols-outlined">login</span>
                    ĐĂNG NHẬP NGAY
                </a>
            </div>
        `;
        updateCartTotalSummary(0, 0, 0);
        return;
    }

    const cart = getCart();

    // Kiểm tra nếu giỏ hàng trống
    if (!cart.length) {
        toggleCartStructure(false);
        container.innerHTML = `
            <div class="cart-box cart-empty-card py-5 text-center">
                <div class="empty-cart-icon-wrapper mb-3">
                    <span class="material-symbols-outlined empty-cart-icon">shopping_cart_off</span>
                </div>
                <h4 class="fw-bold text-dark mb-2">Giỏ hàng của bạn còn trống</h4>
                <p class="text-secondary small mb-4">Hãy lướt NovaMall để khám phá hàng ngàn sản phẩm ưu đãi hấp dẫn ngay nhé!</p>
                <a href="index.html" class="btn btn-empty-shopping">
                    <span class="material-symbols-outlined">storefront</span>
                    MUA SẮM NGAY
                </a>
            </div>
        `;
        updateCartTotalSummary(0, 0, 0);
        return;
    }

    // Có sản phẩm: Hiển thị lại cấu trúc thanh tiêu đề, voucher và thanh toán
    toggleCartStructure(true);

    // Nhóm sản phẩm theo gian hàng (shopId / shopName)
    const groupedShops = {};
    let products = [];
    try { products = getProductList(); } catch (error) { console.error(error); }
    cart.forEach((item, index) => {
        const product = products.find(product => String(product.id) === String(item.productId));
        const availableStock = product ? layTonKhoSanPhamDangChon(product, item) : 0;
        const stockMessage = availableStock === 0 ? "Hết hàng hoặc phân loại không còn bán" :
            Number(item.quantity) > availableStock ? `Chỉ còn ${availableStock} sản phẩm` : `Còn ${availableStock} sản phẩm`;
        const sId = item.shopId || "default";
        const sName = item.shopName || "NovaMall Store";
        if (!groupedShops[sId]) {
            groupedShops[sId] = { name: sName, items: [] };
        }
        groupedShops[sId].items.push({ ...item, originalIndex: index, availableStock, stockMessage });
    });

    // Render từng khối gian hàng
    container.innerHTML = Object.keys(groupedShops).map(sId => {
        const shop = groupedShops[sId];
        return `
            <section class="cart-box mb-3">
                <div class="d-flex align-items-center gap-2 px-3 pt-3 pb-1 border-bottom">
                    <span class="badge cart-badge-mall">Mall</span>
                    <strong class="cart-shop-name">${escapeProductHtml(shop.name)}</strong>
                    <span class="material-symbols-outlined cart-verified text-primary" style="font-size: 18px;">verified</span>
                    <a href="#" class="cart-link small ms-auto text-decoration-none text-secondary">Xem Shop ›</a>
                </div>

                ${shop.items.map(item => `
                    <div class="row align-items-center g-2 px-3 py-3 border-bottom cart-item-row" data-index="${item.originalIndex}">
                        <div class="col-12 col-md-5 d-flex align-items-center gap-3 cart-product-column">
                            <input class="form-check-input mt-0 flex-shrink-0 item-checkbox" type="checkbox" 
                                   ${item.selected !== false ? "checked" : ""} data-index="${item.originalIndex}">
                            <div class="cart-thumb cart-thumb-phone flex-shrink-0" style="width: 90px; height: 90px;">
                                <img src="${escapeProductHtml(item.image)}" alt="${escapeProductHtml(item.name)}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;">
                            </div>
                            <div class="d-flex flex-column align-items-start gap-1 min-w-0">
                                <a href="CT_product.html?id=${encodeURIComponent(item.productId)}" class="cart-name mb-0 text-dark text-decoration-none fw-medium" style="display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
                                     ${escapeProductHtml(item.name)}
                                </a>
                                <span class="text-secondary small">
                                    Phân loại: ${escapeProductHtml(item.color || "Tiêu chuẩn")}${item.type ? `, ${escapeProductHtml(item.type)}` : ""}
                                </span>
                                <span class="small ${Number(item.quantity) > item.availableStock ? "text-danger" : "text-secondary"}" role="status">${escapeProductHtml(item.stockMessage)}</span>
                            </div>
                        </div>

                        <div class="col-4 col-md-2 text-md-center cart-price">
                            ${item.oldPrice > item.price ? `<del class="d-block text-muted small">${item.oldPrice.toLocaleString("vi-VN")}₫</del>` : ""}
                            <span class="fw-bold text-danger">${item.price.toLocaleString("vi-VN")}₫</span>
                        </div>

                        <div class="col-4 col-md-2 d-flex justify-content-md-center cart-qty-column">
                            <div class="cart-qty">
                                <button class="btn btn-outline-secondary btn-qty-minus" data-index="${item.originalIndex}">−</button>
                                <input type="number" min="1" max="${item.availableStock}" step="1" class="form-control text-center input-qty" value="${item.quantity}" data-index="${item.originalIndex}" ${item.availableStock === 0 ? "disabled" : ""}>
                                <button class="btn btn-outline-secondary btn-qty-plus" data-index="${item.originalIndex}" ${Number(item.quantity) >= item.availableStock ? "disabled" : ""}>+</button>
                            </div>
                        </div>

                        <div class="col-4 col-md-2 text-md-center cart-total fw-bold text-dark">
                            ${(item.price * item.quantity).toLocaleString("vi-VN")}₫
                        </div>

                        <div class="col-12 col-md-1 text-md-center cart-actions">
                            <button type="button" class="btn-delete-item" data-index="${item.originalIndex}" title="Xóa sản phẩm khỏi giỏ">
                                <span class="material-symbols-outlined delete-icon">delete</span>
                                <span class="delete-label">Xóa</span>
                            </button>
                        </div>
                    </div>
                `).join("")}
            </section>
        `;
    }).join("");

    bindCartEvents();
    calculateCartTotal();
}

/**
 * Gán sự kiện click xóa, tăng giảm số lượng, checkbox
 */
function bindCartEvents() {
    // Nút xóa
    document.querySelectorAll(".btn-delete-item").forEach(btn => {
        btn.addEventListener("click", function () {
            const index = Number(this.dataset.index);
            if (confirm("Bạn có chắc chắn muốn bỏ sản phẩm này khỏi giỏ hàng?")) {
                removeFromCart(index);
                renderCartPage();
            }
        });
    });

    // Nút giảm số lượng
    document.querySelectorAll(".btn-qty-minus").forEach(btn => {
        btn.addEventListener("click", function () {
            const index = Number(this.dataset.index);
            const cart = getCart();
            if (cart[index]) {
                const currentQty = Number(cart[index].quantity) || 1;
                if (currentQty > 1) {
                    updateQuantity(index, currentQty - 1);
                    renderCartPage();
                } else if (confirm("Bạn có muốn xóa sản phẩm này khỏi giỏ?")) {
                    removeFromCart(index);
                    renderCartPage();
                }
            }
        });
    });

    // Nút tăng số lượng
    document.querySelectorAll(".btn-qty-plus").forEach(btn => {
        btn.addEventListener("click", function () {
            const index = Number(this.dataset.index);
            const cart = getCart();
            if (cart[index]) {
                updateQuantity(index, (Number(cart[index].quantity) || 1) + 1);
                renderCartPage();
            }
        });
    });

    // Nhập số lượng trực tiếp
    document.querySelectorAll(".input-qty").forEach(input => {
        input.addEventListener("change", function () {
            const index = Number(this.dataset.index);
            const val = Number(this.value);
            updateQuantity(index, val);
            renderCartPage();
        });
    });

    // Checkbox từng sản phẩm
    document.querySelectorAll(".item-checkbox").forEach(chk => {
        chk.addEventListener("change", function () {
            const index = Number(this.dataset.index);
            const cart = getCart();
            if (cart[index]) {
                cart[index].selected = this.checked;
                saveCart(cart);
                calculateCartTotal();
            }
        });
    });

    // Checkbox Chọn tất cả (dưới thanh thanh toán)
    const selectAllBottom = document.getElementById("all-bottom");
    if (selectAllBottom) {
        selectAllBottom.onchange = function () {
            const checked = this.checked;
            const cart = getCart();
            cart.forEach(item => item.selected = checked);
            saveCart(cart);
            renderCartPage();
        };
    }

    // Nút MUA HÀNG
    const buyBtn = document.querySelector(".cart-buy");
    if (buyBtn) {
        buyBtn.onclick = handleCheckout;
    }
}

/**
 * Tính toán tổng tiền thanh toán dựa trên các sản phẩm được tích chọn
 */
function calculateCartTotal() {
    const cart = getCart();
    let totalSum = 0;
    let selectedCount = 0; //tổng số sp đc chọn
    let totalSave = 0; // số tiền đc giảm

    cart.forEach(item => {
        if (item.selected !== false) {
            const qty = Number(item.quantity) || 1;
            totalSum += (item.price * qty);
            selectedCount += qty;
            if (item.oldPrice > item.price) {
                totalSave += ((item.oldPrice - item.price) * qty);
            }
        }
    });
    // tìm voucher nếu có 
    const voucherResult = appliedVoucherCode
        ? evaluateVoucher(findAppliedVoucher(), cart.filter(item => item.selected !== false))
        : null;
    //lấy số tiền giảm đc từ voucher
    const discount = voucherResult && !voucherResult.error ? voucherResult.discount : 0;

    if (appliedVoucherCode && voucherResult && voucherResult.error) {
        setVoucherMessage(voucherResult.error, "error");
    } else if (appliedVoucherCode && voucherResult) {
        setVoucherMessage(`Đã áp dụng ${voucherResult.voucher.code}, giảm ${voucherResult.discount.toLocaleString("vi-VN")}₫.`, "success");
    }
    updateCartTotalSummary(totalSum, selectedCount, totalSave, discount);
    const buyButton = document.querySelector(".cart-buy");
    if (buyButton) {
        let stockError = "";
        //ktra tồn kho trc khi đặt
        try {
            const selectedItems = cart.filter(item => item.selected !== false);
            if (selectedItems.length) validateStockItems(getProductList(), selectedItems);
        } catch (error) { stockError = error.message; }
        buyButton.disabled = selectedCount === 0 || !!stockError;
        buyButton.title = stockError;
    }
}

function updateCartTotalSummary(totalSum, selectedCount, totalSave, voucherDiscount = 0) {
    const sumEl = document.querySelector(".cart-sum");
    const countTextEl = document.querySelector(".cart-checkout .small");
    const saveEl = document.querySelector(".cart-save");
    const voucherSaveEl = document.querySelector(".cart-voucher-save");
    const selectAllLabel = document.querySelector('label[for="all-bottom"]');

    if (sumEl) sumEl.textContent = `${Math.max(0, totalSum - voucherDiscount).toLocaleString("vi-VN")}₫`;
    if (countTextEl) countTextEl.textContent = `Tổng thanh toán (${selectedCount} sản phẩm):`;
    if (saveEl) {
        saveEl.textContent = totalSave > 0 ? `Tiết kiệm ${totalSave.toLocaleString("vi-VN")}₫` : "";
    }
    if (voucherSaveEl) {
        voucherSaveEl.textContent = voucherDiscount > 0 ? `Voucher giảm ${voucherDiscount.toLocaleString("vi-VN")}₫` : "";
    }
    if (selectAllLabel) {
        const cart = getCart();
        selectAllLabel.textContent = `Chọn tất cả (${cart.length})`;
    }
}

// Tự động cập nhật số lượng trên header khi file cart.js được nạp
document.addEventListener("DOMContentLoaded", () => {
    updateHeaderCartCount();
    if (document.getElementById("cart_items_wrapper")) {
        initCheckout();
        initVoucherControls();
        renderCartPage();
        const pendingCode = takePendingVoucher();
        if (pendingCode) {
            const input = document.getElementById("cart_voucher_code");
            if (input) input.value = pendingCode;
            applyVoucherFromInput();
        }
    }
});

let checkoutDraft = null; //Lưu dữ liệu tạm của đơn hàng trong quá trình chuẩn bị thanh toán
let checkoutSubmitting = false; //Đánh dấu trạng thái đang gửi đơn thanh toán
let appliedVoucherCode = ""; //	Lưu mã voucher hiện đang được áp dụng

function findAppliedVoucher() {
    return appliedVoucherCode ? findVoucherByCode(appliedVoucherCode) : null;
}
//hiển thị thông báo khi thao tác vs voucher
function setVoucherMessage(message, state = "") {
    const element = document.getElementById("cart_voucher_message");
    if (!element) return;
    element.textContent = message;
    element.classList.remove("success", "error");
    if (state) element.classList.add(state);
}
// tạo các sk voucher
function initVoucherControls() {
    const applyButton = document.getElementById("cart_voucher_apply");
    const codeInput = document.getElementById("cart_voucher_code");
    if (!applyButton || !codeInput) return;
    applyButton.addEventListener("click", applyVoucherFromInput);
    codeInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            applyVoucherFromInput();
        }
    });
    document.getElementById("cart_voucher_applied")?.addEventListener("click", event => {
        if (!event.target.closest("[data-remove-voucher]")) return;
        appliedVoucherCode = "";
        codeInput.value = "";
        renderAppliedVoucher();
        setVoucherMessage("Đã gỡ voucher khỏi đơn hàng.");
        calculateCartTotal();
    });
}

function renderAppliedVoucher() {
    const chip = document.getElementById("cart_voucher_applied");
    if (!chip) return;
    chip.hidden = !appliedVoucherCode;
    chip.innerHTML = appliedVoucherCode
        ? `${escapeProductHtml(appliedVoucherCode)} <button type="button" data-remove-voucher aria-label="Gỡ voucher">×</button>`
        : "";
}

function applyVoucherFromInput() {
    const codeInput = document.getElementById("cart_voucher_code");
    const code = codeInput?.value.trim().toUpperCase() || "";
    if (!code) {
        setVoucherMessage("Vui lòng nhập mã voucher.", "error");
        return;
    }
    const result = applyVoucherCode(code, getCart().filter(item => item.selected !== false));
    if (result.error) {
        setVoucherMessage(result.error, "error");
        return;
    }
    appliedVoucherCode = result.voucher.code;
    renderAppliedVoucher();
    setVoucherMessage(`Đã áp dụng ${result.voucher.code}, giảm ${result.discount.toLocaleString("vi-VN")}₫.`, "success");
    calculateCartTotal();
}

function checkoutMoney(value) {
    return Number(value).toLocaleString("vi-VN") + "₫";
}
// THANH TOÁN 
function showCheckoutError(message) {
    const error = document.getElementById("checkout_error");
    error.textContent = message;
    error.classList.toggle("d-none", !message);
}

function updateCheckoutPayment() {
    //lấy phương thức thanh toán
    const method = document.getElementById("checkout_payment").value;
    const showQR = checkoutDraft && (method === "bank" || method === "card");
    document.getElementById("checkout_qr").hidden = !showQR;
    document.getElementById("checkout_qr_amount").textContent = showQR
        ? checkoutMoney(checkoutDraft.total) : "";
}

function initCheckout() {
    const form = document.getElementById("checkout_form");
    if (!form) return;
    // sk gửi form
    form.addEventListener("submit", submitCheckout);
    document.getElementById("checkout_payment").addEventListener("change", updateCheckoutPayment);
    // đóng cửa sổ thanh toán
    document.getElementById("checkout_modal").addEventListener("hidden.bs.modal", () => {
        checkoutDraft = null;
        updateCheckoutPayment();
        showCheckoutError("");
    });
}

// Mua hàng mở phần kiểm tra thông tin; chỉ tạo đơn khi người mua bấm Đặt hàng.
export function handleCheckout() {
    const user = getCurrentUser();
    if (!user) {
        if (confirm("Bạn cần đăng nhập để mua hàng. Chuyển tới trang đăng nhập?")) {
            window.location.href = "/html/login.html";
        }
        return;
    }

    const cart = getCart();
    const selectedItems = cart.filter(item => item.selected !== false);

    if (selectedItems.length === 0) {
        alert("Vui lòng chọn ít nhất một sản phẩm để mua!");
        return;
    }

    try {
        validateStockItems(getProductList(), selectedItems);
        //ktra giá và số lượng
        if (selectedItems.some(item => !Number.isFinite(Number(item.price)) || Number(item.price) < 0 ||
            !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1)) {
            throw new Error("Thông tin giá hoặc số lượng sản phẩm không hợp lệ. Vui lòng kiểm tra lại giỏ hàng.");
        }
        const buyer = getCheckoutBuyer();
        // tính tổng tiền
        const subtotal = selectedItems.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
        if (!Number.isFinite(subtotal) || subtotal <= 0) {
            throw new Error("Thông tin giá hoặc số lượng sản phẩm không hợp lệ. Vui lòng kiểm tra lại giỏ hàng.");
        }
        //nhập mã thì gọi evaluateVoucher chưa thì null
        const voucherResult = appliedVoucherCode
            ? evaluateVoucher(findAppliedVoucher(), selectedItems)
            : null;
        const discount = voucherResult && !voucherResult.error ? voucherResult.discount : 0;
        if (voucherResult && voucherResult.error) setVoucherMessage(voucherResult.error, "error");
        // tính tổng tiền sau khi giảm giá
        const total = Math.max(0, subtotal - discount);
        const voucher = discount ? voucherResult.voucher : null;
        // lưu tt thanh toán tạm thời
        checkoutDraft = { 
            cartKey: getCartStorageKey(),
            cartSnapshot: JSON.stringify(cart), 
            selectedItems, 
            subtotal, 
            discount, 
            total, 
            voucher 
        };
        const form = document.getElementById("checkout_form");
        form.reset();
        showCheckoutError("");
        document.getElementById("checkout_name").value = buyer.name || "";
        document.getElementById("checkout_phone").value = buyer.phone || "";
        document.getElementById("checkout_address").value = buyer.address || "";
        document.getElementById("checkout_account").textContent = user.account || buyer.name || "";
        document.getElementById("checkout_payment").value = "cod";
        updateCheckoutPayment();
        document.getElementById("checkout_count").textContent = selectedItems.reduce((sum, item) => sum + Number(item.quantity), 0) + " sản phẩm";
        document.getElementById("checkout_items").innerHTML = selectedItems.map(item => {
            const variant = item.variant || [item.color, item.type].filter(Boolean).join(" / ");
            return `<article class="checkout-item">
                <img class="checkout-item-image" src="${escapeProductHtml(item.image)}" alt="${escapeProductHtml(item.name)}">
                <div class="checkout-item-info">
                    <div class="checkout-item-name">${escapeProductHtml(item.name)}</div>
                    <div class="checkout-item-meta">${escapeProductHtml(item.shopName || "NovaMall")}</div>
                    ${variant ? `<div class="checkout-item-meta">${escapeProductHtml(variant)}</div>` : ""}
                    <div class="checkout-item-meta">${checkoutMoney(item.price)} × ${Number(item.quantity)}</div>
                </div>
                <div class="checkout-item-price">${checkoutMoney(Number(item.price) * Number(item.quantity))}</div>
            </article>`;
        }).join("");
        document.getElementById("checkout_subtotal").textContent = checkoutMoney(subtotal);
        document.getElementById("checkout_discount_row").hidden = discount <= 0;
        document.getElementById("checkout_discount").textContent = `-${checkoutMoney(discount)}`;
        document.getElementById("checkout_voucher_code").textContent = voucher ? `(${voucher.code})` : "";
        document.getElementById("checkout_total").textContent = checkoutMoney(total);
        bootstrap.Modal.getOrCreateInstance(document.getElementById("checkout_modal")).show();
    } catch (err) {
        checkoutDraft = null;
        alert(err.message || "Không thể hiển thị thông tin đơn hàng. Vui lòng thử lại!");
    }
}

async function submitCheckout(event) {
    event.preventDefault();
    if (checkoutSubmitting || !checkoutDraft) return;
    const form = document.getElementById("checkout_form");
    //kiểm tra các trường có đáp ứng những điều kiện HTML đã khai báo hay không
    if (!form.reportValidity()) return;
    showCheckoutError("");
    const button = document.getElementById("checkout_submit");
    // đánh dấu đang xử lý đơn hàng
    checkoutSubmitting = true;
    button.disabled = true;
    try {
        if (getCartStorageKey() !== checkoutDraft.cartKey) {
            throw new Error("Tài khoản đã thay đổi. Vui lòng quay lại giỏ hàng để kiểm tra.");
        }
        const cart = getCart();
        if (JSON.stringify(cart) !== checkoutDraft.cartSnapshot) {
            throw new Error("Giỏ hàng đã thay đổi. Vui lòng quay lại giỏ hàng và bấm Mua hàng để kiểm tra lại.");
        }
        if (checkoutDraft.voucher) {
            const currentVoucher = findVoucherByCode(checkoutDraft.voucher.code);
            const voucherResult = evaluateVoucher(currentVoucher, checkoutDraft.selectedItems);
            if (voucherResult.error || voucherResult.discount !== checkoutDraft.discount) {
                throw new Error(voucherResult.error || "Voucher đã thay đổi. Vui lòng áp dụng lại mã trong giỏ hàng.");
            }
        }
        // tạo thông tin ng đặt
        const checkout = {
            buyer: {
                name: document.getElementById("checkout_name").value.trim(),
                phone: document.getElementById("checkout_phone").value.trim(),
                address: document.getElementById("checkout_address").value.trim()
            },
            paymentMethod: document.getElementById("checkout_payment").value,
            subtotalAmount: checkoutDraft.subtotal,
            discountAmount: checkoutDraft.discount,
            voucherCode: checkoutDraft.voucher?.code || "",
            voucherScope: checkoutDraft.voucher?.scope || "",
            voucherShopId: checkoutDraft.voucher?.shopId || "",
            voucherSellerId: checkoutDraft.voucher?.sellerId || ""
        };
        // lưu đơn hàng
        const order = await saveOrder(checkoutDraft.selectedItems, checkoutDraft.total, checkout);
        if (!order) throw new Error("Không thể đặt hàng. Vui lòng đăng nhập và thử lại.");
        if (checkout.voucherCode) {
            try {
                markVoucherUsed(checkout.voucherCode);
            } catch (error) {
                console.error("Không thể cập nhật trạng thái voucher:", error);
            }
        }
        // Sau khi lưu đơn, chỉ giữ lại sản phẩm chưa chọn trong giỏ.
        checkoutDraft = null;
        try {
            saveCart(cart.filter(item => item.selected === false));
        } catch (error) {
            alert("Đơn hàng đã được tạo nhưng giỏ hàng chưa cập nhật được. Vui lòng kiểm tra Đơn mua trước khi mua lại.");
        }
        bootstrap.Modal.getInstance(document.getElementById("checkout_modal")).hide();
        renderCartPage();
        window.location.href = "/html/order.html";
    } catch (err) {
        showCheckoutError(err.message || "Không thể đặt hàng. Vui lòng thử lại!");
    } finally {
        checkoutSubmitting = false;
        button.disabled = false;
    }
}

// Kho có thể thay đổi do một tab khác mua hàng hoặc người bán nhập lại hàng.
window.addEventListener("storage", event => {
    if (event.key === PRODUCT_STORAGE_KEY && document.getElementById("cart_items_wrapper")) renderCartPage();
});
window.addEventListener("focus", () => {
    if (document.getElementById("cart_items_wrapper")) renderCartPage();
});
