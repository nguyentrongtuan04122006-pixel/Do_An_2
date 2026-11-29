import { getUserList } from "./customer.js";
import { getProductList, isValidProductImage } from "./product.js";
import { getShopList } from "./seller.js";

// Luồng chính: đọc localStorage -> hiển thị HTML -> xử lý nút -> lưu lại.
// Đơn mua và trang người bán dùng chung file này, không dùng dữ liệu mẫu.

// 1. TÊN TRẠNG THÁI VÀ CÁC THAO TÁC CỦA NGƯỜI BÁN
const orderStatuses = {
    cho_xac_nhan: "Chờ xác nhận", cho_lay: "Chờ lấy hàng",
    dang_giao: "Đang giao hàng",
    da_giao: "Đã giao hàng", da_huy: "Đã hủy",
    huy_cho_duyet: "Hủy chờ duyệt", tra_hang: "Trả hàng / Hoàn tiền",
    cho_nhan_tra: "Chờ nhận hàng trả", da_hoan: "Đã nhận hàng trả"
};

const orderPaymentMethods = {
    cod: "Thanh toán khi nhận hàng (COD)",
    bank: "Chuyển khoản QR",
    card: "Thẻ ngân hàng",
    novapay: "Ví NovaPay"
};

// from: trạng thái được phép xử lý; to: trạng thái sau khi bấm nút.
const orderActions = {
    confirm: { from: ["cho_xac_nhan"], to: "cho_lay", label: "Xác nhận đơn", event: "Shop xác nhận đơn" },
    ship: { from: ["cho_lay"], to: "dang_giao", label: "Bàn giao vận chuyển", event: "Bàn giao vận chuyển" },
    deliver: { from: ["dang_giao"], to: "da_giao", label: "Xác nhận đã giao", event: "Giao hàng thành công", ask: "Xác nhận khách đã nhận được hàng?" },
    cancel: { from: ["cho_xac_nhan", "cho_lay"], to: "da_huy", label: "Hủy đơn", event: "Shop hủy đơn", ask: "Bạn có chắc muốn hủy đơn này?" },
    "approve-cancel": { from: ["huy_cho_duyet"], to: "da_huy", label: "Đồng ý hủy đơn", event: "Shop đồng ý hủy đơn", ask: "Đồng ý yêu cầu hủy đơn của khách?" },
    "reject-cancel": { from: ["huy_cho_duyet"], to: "cho_lay", label: "Từ chối hủy", event: "Shop từ chối hủy đơn, tiếp tục chuẩn bị hàng", ask: "Từ chối yêu cầu hủy và tiếp tục xử lý đơn?" },
    "approve-return": { from: ["tra_hang"], to: "cho_nhan_tra", label: "Chấp nhận trả hàng", event: "Shop chấp nhận trả hàng, chờ nhận hàng trả", ask: "Chấp nhận trả hàng? Thao tác này chưa thực hiện hoàn tiền." },
    "reject-return": { from: ["tra_hang"], to: "da_giao", label: "Từ chối trả hàng", event: "Shop từ chối yêu cầu trả hàng", ask: "Bạn có chắc muốn từ chối yêu cầu trả hàng?" },
    "receive-return": { from: ["cho_nhan_tra"], to: "da_hoan", label: "Xác nhận đã nhận hàng trả", event: "Shop đã nhận hàng trả, chờ xử lý hoàn tiền", ask: "Xác nhận shop đã nhận hàng trả? Hoàn tiền cần được xử lý riêng." }
};

function getElement(id) { return document.getElementById(id); }
function money(value) { return Number(value).toLocaleString("vi-VN") + "đ"; }

function escapeHtml(value) {
    if (value === undefined || value === null) return "";
    const characters = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value).replace(/[&<>"']/g, function (character) {
        return characters[character];
    });
}

function findById(list, id) {
    for (let i = 0; i < list.length; i++) {
        if (String(list[i].id) === String(id)) return list[i];
    }
    return null;
}

function readOrderList(key) {
    const list = JSON.parse(localStorage.getItem(key)) || [];
    if (!Array.isArray(list)) throw new Error("Dữ liệu đơn hàng không hợp lệ.");
    return list;
}

function readUsers() {
    try { return getUserList(); } catch (error) { return []; }
}

function getCurrentUser() {
    try { return JSON.parse(localStorage.getItem("currentUser")); } catch (error) { return null; }
}

function getOrderStorageKey(user) {
    if (!user) return null;
    return "orders_user_" + (user.id || user.account);
}

function getStatusCode(label) {
    // Đơn cũ đã đóng gói được gộp vào trạng thái chờ lấy hàng.
    if (label === "Đã đóng gói") return "cho_lay";
    const codes = Object.keys(orderStatuses);
    for (let i = 0; i < codes.length; i++) {
        if (orderStatuses[codes[i]] === label) return codes[i];
    }
    return "cho_xac_nhan";
}

function resolveOrderBuyer(user, savedBuyer) {
    user = user || {};
    savedBuyer = savedBuyer || {};
    const users = readUsers();
    let profile = {};
    for (let i = 0; i < users.length; i++) {
        if (user.id != null && String(users[i].id) === String(user.id)) {
            profile = users[i];
            break;
        }
        if (user.id == null && user.account && users[i].account === user.account) {
            profile = users[i];
            break;
        }
    }
    const account = profile.account || user.account || "";
    let phone = savedBuyer.phone || profile.phone || user.phone || "";
    if (!phone && /^0[0-9]{9}$/.test(account)) phone = account;
    return {
        name: savedBuyer.name || profile.fullname || user.fullname || account,
        phone: phone,
        address: savedBuyer.address || profile.address || user.address || ""
    };
}

// Giữ cách tạo mã cũ để mã của đơn đã có không đổi sau khi sửa giao diện.
function createTrackingCode(sourceKey, orderId, groupKey) {
    const identity = JSON.stringify([sourceKey, orderId, groupKey]);
    let first = 0x811c9dc5;
    let second = 0x9e3779b9;
    for (let i = 0; i < identity.length; i++) {
        first = Math.imul(first ^ identity.charCodeAt(i), 16777619);
        second = Math.imul(second ^ identity.charCodeAt(i), 2246822519);
    }
    return ("NM-" + (first >>> 0).toString(16).padStart(8, "0") + "-" +
        (second >>> 0).toString(16).padStart(8, "0")).toUpperCase();
}

// 2. CHIA MỘT ĐƠN MUA THÀNH CÁC PHẦN HÀNG CỦA TỪNG SHOP
// Chỉ tạo dữ liệu để hiển thị; không ghi đè đơn gốc khi đọc.
function projectOrders(records, sourceKey) {
    const products = getProductList();
    const shops = getShopList();
    const users = readUsers();
    const identifier = String(sourceKey || "").replace(/^orders_user_/, "");
    let buyer = {};
    for (let i = 0; i < users.length; i++) {
        let userKey = users[i].id;
        if (userKey == null) userKey = users[i].account;
        if (String(userKey) === identifier) buyer = users[i];
    }
    const result = [];
    for (let i = 0; i < records.length; i++) {
        const order = records[i];
        if (!Array.isArray(order.items)) throw new Error("Dữ liệu đơn hàng không hợp lệ.");
        const groups = [];
        let subtotal = 0;
        for (let j = 0; j < order.items.length; j++) {
            const item = Object.assign({}, order.items[j]); // Sao chép, không sửa sản phẩm trong đơn gốc.
            const product = findById(products, item.id) || {};
            if (item.shopId == null) item.shopId = product.shopId;
            if (item.sellerId == null) item.sellerId = product.sellerId;
            const shop = findById(shops, item.shopId);
            if (shop && (item.sellerId == null || String(shop.sellerId) === String(item.sellerId))) {
                item.sellerId = shop.sellerId;
                item.shopId = shop.id;
            }
            item.image = item.image || product.image || "";
            let groupKey = "unassigned";
            if (item.sellerId != null && item.shopId != null) groupKey = item.sellerId + ":" + item.shopId;
            let group = null;
            for (let k = 0; k < groups.length; k++) {
                if (groups[k].groupKey === groupKey) group = groups[k];
            }
            if (!group) {
                group = { groupKey: groupKey, sellerId: item.sellerId, shopId: item.shopId, items: [], subtotal: 0 };
                groups.push(group);
            }
            group.items.push(item);
            group.subtotal += Number(item.price) * Number(item.quantity);
            subtotal += Number(item.price) * Number(item.quantity);
        }
        let allocated = 0;
        for (let j = 0; j < groups.length; j++) {
            const group = groups[j];
            let total = Number(order.totalAmount) - allocated;
            if (j < groups.length - 1) {
                let share = 1 / groups.length;
                if (subtotal) share = group.subtotal / subtotal;
                total = Math.round(Number(order.totalAmount) * share);
            }
            allocated += total;
            let saved = {};
            if (order.shopStates && order.shopStates[group.groupKey]) saved = order.shopStates[group.groupKey];
            const entry = Object.assign({}, order, saved);
            entry.items = group.items;
            entry.shopId = group.shopId;
            entry.sellerId = group.sellerId;
            entry.groupKey = group.groupKey;
            entry.sourceKey = sourceKey;
            entry.totalAmount = total;
            entry.statusCode = saved.statusCode || getStatusCode(order.status);
            if (entry.statusCode === "da_dong_goi") entry.statusCode = "cho_lay";
            if (!orderStatuses[entry.statusCode]) entry.statusCode = getStatusCode(order.status);
            entry.status = orderStatuses[entry.statusCode];
            entry.revision = saved.revision || 0;
            entry.buyer = resolveOrderBuyer(buyer, order.buyer);
            entry.tracking = String(saved.tracking || order.tracking || "").trim();
            if (!entry.tracking) entry.tracking = createTrackingCode(sourceKey, order.orderId, group.groupKey);
            result.push(entry);
        }
    }
    return result;
}

// 3. ĐẶT HÀNG VÀ XEM ĐƠN MUA — được giỏ hàng và order.html gọi.
export function getOrders() {
    const user = getCurrentUser();
    if (!user) return [];
    const key = getOrderStorageKey(user);
    try { return projectOrders(readOrderList(key), key); } catch (error) { return []; }
}

export function getCheckoutBuyer() {
    const user = getCurrentUser();
    return user ? resolveOrderBuyer(user) : null;
}

function canCancelBuyerOrder(order) {
    return order.statusCode === "cho_xac_nhan" || order.statusCode === "cho_lay";
}

export function cancelBuyerOrder(orderId, groupKey) {
    const user = getCurrentUser();
    if (!user) throw new Error("Vui lòng đăng nhập để hủy đơn hàng.");
    const key = getOrderStorageKey(user);
    const records = readOrderList(key);
    const orders = projectOrders(records, key);
    let order = null;
    for (let i = 0; i < orders.length; i++) {
        if (orders[i].orderId === orderId && orders[i].groupKey === groupKey) order = orders[i];
    }
    if (!order) throw new Error("Không tìm thấy đơn hàng.");
    if (!canCancelBuyerOrder(order)) {
        throw new Error("Chỉ có thể hủy đơn đang chờ xác nhận hoặc chờ lấy hàng.");
    }
    for (let i = 0; i < records.length; i++) {
        const record = records[i];
        if (record.orderId !== orderId) continue;
        if (!record.shopStates) record.shopStates = {};
        const saved = Object.assign({}, record.shopStates[groupKey]);
        saved.statusCode = "da_huy";
        saved.revision = order.revision + 1;
        saved.tracking = order.tracking;
        saved.history = (order.history || []).slice();
        saved.history.push({ event: "Khách hủy đơn", at: new Date().toISOString() });
        record.shopStates[groupKey] = saved;
        localStorage.setItem(key, JSON.stringify(records));
        return;
    }
}

export function saveOrder(cartItems, totalAmount, checkout) {
    const user = getCurrentUser();
    if (!user || !cartItems || cartItems.length === 0) return null;
    let buyer = resolveOrderBuyer(user);
    let paymentMethod = "cod";
    if (checkout !== undefined) {
        const details = checkout && checkout.buyer || {};
        buyer = {
            name: String(details.name || "").trim(),
            phone: String(details.phone || "").trim(),
            address: String(details.address || "").trim()
        };
        if (!buyer.name || buyer.name.length > 100) {
            throw new Error("Vui lòng nhập họ tên người nhận, tối đa 100 ký tự.");
        }
        if (!/^0[0-9]{9}$/.test(buyer.phone)) {
            throw new Error("Số điện thoại phải có 10 chữ số và bắt đầu bằng 0.");
        }
        if (buyer.address.length < 10 || buyer.address.length > 500) {
            throw new Error("Vui lòng nhập địa chỉ nhận hàng từ 10 đến 500 ký tự.");
        }
        paymentMethod = String(checkout && checkout.paymentMethod || "").trim();
        if (!Object.prototype.hasOwnProperty.call(orderPaymentMethods, paymentMethod)) {
            throw new Error("Vui lòng chọn phương thức thanh toán hợp lệ.");
        }
    }
    const key = getOrderStorageKey(user);
    const orders = readOrderList(key);
    const products = getProductList();
    const items = [];
    for (let i = 0; i < cartItems.length; i++) {
        const item = cartItems[i];
        const productId = item.id || item.productId;
        const product = findById(products, productId) || {};
        let shopId = product.shopId;
        let sellerId = product.sellerId;
        if (shopId == null) shopId = item.shopId;
        if (sellerId == null) sellerId = item.sellerId;
        let variant = item.variant || "";
        if (!variant) {
            variant = item.color || "";
            if (item.type) {
                if (variant) variant += " / ";
                variant += item.type;
            }
        }
        items.push({
            id: productId, name: item.name, image: item.image,
            shopId: shopId, sellerId: sellerId, shopName: item.shopName || "NovaMall",
            price: item.price, originalPrice: item.originalPrice || item.oldPrice || item.price,
            quantity: item.quantity, variant: variant
        });
    }
    const order = {
        orderId: "NM" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
        createdAt: Date.now(),
        date: new Date().toLocaleDateString("vi-VN", {
            day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
        }),
        buyer: buyer, paymentMethod: paymentMethod, items: items, totalAmount: totalAmount,
        status: "Chờ xác nhận", shopStates: {}
    };
    const shopOrders = projectOrders([order], key);
    for (let i = 0; i < shopOrders.length; i++) {
        const part = shopOrders[i];
        order.shopStates[part.groupKey] = {
            statusCode: part.statusCode, tracking: part.tracking, revision: 0, history: []
        };
    }
    orders.unshift(order);
    localStorage.setItem(key, JSON.stringify(orders));
    return order;
}

function buyerStatusBadge(status) {
    let color = "order-status-pending";
    let icon = "schedule";
    if (status === "Đang giao hàng") { color = "order-status-shipping"; icon = "local_shipping"; }
    if (status === "Đã giao hàng") { color = "order-status-delivered"; icon = "check_circle"; }
    if (status === "Đã hủy") { color = "order-status-cancelled"; icon = "cancel"; }
    return `<span class="badge ${color} order-status-badge"><span class="material-symbols-outlined">${icon}</span>${escapeHtml(status)}</span>`;
}

export function renderOrderPage(status = "all") {
    const wrapper = getElement("order_items_wrapper");
    if (!wrapper) return;
    if (!getCurrentUser()) {
        wrapper.innerHTML = `<div class="order-empty-state text-center">
            <div class="order-empty-icon mb-3"><span class="material-symbols-outlined order-empty-symbol">receipt_long</span></div>
            <h5 class="text-muted mb-3">Vui lòng đăng nhập để xem đơn hàng</h5>
            <a href="/html/login.html" class="btn order-login-btn px-5">Đăng nhập</a></div>`;
        return;
    }
    let orders = getOrders();
    if (status !== "all") orders = orders.filter(function (order) { return order.status === status; });
    if (orders.length === 0) {
        let emptyTitle = "Chưa có đơn hàng nào";
        let emptyMessage = "Hãy khám phá hàng nghìn sản phẩm hấp dẫn!";
        if (status !== "all") {
            emptyTitle = "Không có đơn hàng nào";
            emptyMessage = "Chưa có đơn hàng ở trạng thái này.";
        }
        wrapper.innerHTML = `<div class="order-empty-state text-center">
            <div class="order-empty-icon mb-3"><span class="material-symbols-outlined order-empty-symbol">shopping_bag</span></div>
            <h5 class="text-muted mb-2">${emptyTitle}</h5>
            <p class="text-muted small mb-4">${emptyMessage}</p>
            <a href="/html/catalog_product.html" class="btn order-shop-btn px-5">Mua sắm ngay</a></div>`;
        return;
    }
    let html = "";
    for (let i = 0; i < orders.length; i++) {
        const order = orders[i];
        let itemsHtml = "";
        let quantity = 0;
        for (let j = 0; j < order.items.length; j++) {
            const item = order.items[j];
            quantity += Number(item.quantity);
            let variantHtml = "";
            if (item.variant) variantHtml = '<div class="order-item-variant text-muted small">Phân loại: ' + escapeHtml(item.variant) + "</div>";
            itemsHtml += `<div class="order-item d-flex align-items-center gap-3">
                <img src="${escapeHtml(item.image)}" alt="" class="order-item-img">
                <div class="order-item-details flex-grow-1"><div class="order-item-name">${escapeHtml(item.name)}</div>
                    ${variantHtml}<div class="order-item-shop text-muted small"><span class="material-symbols-outlined order-shop-icon">store</span>${escapeHtml(item.shopName)}</div></div>
                <div class="order-item-amount text-end"><div class="order-item-price">${money(item.price)}</div>
                    <div class="order-item-qty text-muted small">x${item.quantity}</div></div></div>`;
        }
        html += `<div class="order-card mb-4">
            <div class="order-card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div class="order-card-meta"><span class="material-symbols-outlined order-receipt-icon me-1">receipt_long</span><span class="order-id fw-semibold">Đơn hàng #${escapeHtml(order.orderId)}</span>
                    <span class="order-date text-muted small ms-3">${escapeHtml(order.date)}</span></div>${buyerStatusBadge(order.status)}</div>
            <div class="order-card-body">${itemsHtml}</div>
            <div class="order-card-footer d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span class="order-item-count text-muted small">${quantity} sản phẩm</span>
                <div class="order-card-actions">
                    <div class="order-total-row"><span class="text-muted me-2">Thành tiền:</span><span class="order-total">${money(order.totalAmount)}</span></div>
                    <button type="button" class="btn order-cancel-btn" data-cancel-order="${escapeHtml(order.orderId)}"
                        data-group-key="${escapeHtml(order.groupKey)}" ${canCancelBuyerOrder(order) ? "" : "disabled"}>Hủy đơn</button>
                </div></div></div>`;
    }
    wrapper.innerHTML = html;
}

// 4. ĐỌC VÀ CẬP NHẬT ĐƠN CỦA NGƯỜI BÁN
function orderKey(order) {
    // Một lần mua có thể gồm nhiều shop nên không chỉ so sánh orderId.
    return JSON.stringify([order.sourceKey, order.orderId, order.groupKey]);
}

function getSellerOrders() {
    const seller = JSON.parse(sessionStorage.getItem("currentSeller") || localStorage.getItem("currentSeller") || "null");
    if (!seller) throw new Error("Vui lòng đăng nhập người bán để xem đơn hàng.");
    const shops = getShopList();
    const result = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith("orders_user_")) continue;
        const parts = projectOrders(readOrderList(key), key);
        for (let j = 0; j < parts.length; j++) {
            const order = parts[j];
            const shop = findById(shops, order.shopId);
            if (shop && String(shop.sellerId) === String(seller.id) && String(order.sellerId) === String(seller.id)) result.push(order);
        }
    }
    result.sort(function (a, b) {
        let first = a.createdAt || parseInt(String(a.orderId).replace(/^NM/, ""), 10) || 0;
        let second = b.createdAt || parseInt(String(b.orderId).replace(/^NM/, ""), 10) || 0;
        return second - first;
    });
    return result;
}

function updateSellerOrder(order, statusCode, message) {
    const latestOrders = getSellerOrders();
    let current = null;
    for (let i = 0; i < latestOrders.length; i++) {
        if (orderKey(latestOrders[i]) === orderKey(order)) current = latestOrders[i];
    }
    if (!current || current.revision !== order.revision || current.statusCode !== order.statusCode) {
        throw new Error("Đơn đã thay đổi. Vui lòng tải lại trước khi xử lý.");
    }
    const records = readOrderList(order.sourceKey);
    for (let i = 0; i < records.length; i++) {
        const record = records[i];
        if (record.orderId !== order.orderId) continue;
        if (!record.shopStates) record.shopStates = {};
        const saved = Object.assign({}, record.shopStates[order.groupKey]);
        saved.statusCode = statusCode;
        saved.revision = current.revision + 1;
        saved.tracking = current.tracking;
        saved.history = (current.history || []).slice();
        saved.history.push({ event: message, at: new Date().toISOString() });
        record.shopStates[order.groupKey] = saved;
        localStorage.setItem(order.sourceKey, JSON.stringify(records));
        return;
    }
    throw new Error("Không tìm thấy đơn hàng.");
}

// 5. TẠO HTML TRỰC TIẾP TỪ DỮ LIỆU — không đọc ngược HTML để lấy trạng thái.
let sellerOrders = [];
let activeFilter = "all";
let currentPage = 1;
const pageSize = 10;
let selectedOrderKey = "";

function statusColor(code) {
    if (code === "da_giao") return "bg-success-subtle text-success-emphasis";
    if (code === "da_huy" || code === "da_hoan") return "bg-secondary-subtle text-secondary-emphasis";
    if (code === "huy_cho_duyet" || code === "tra_hang") return "bg-danger-subtle text-danger-emphasis";
    if (code === "cho_xac_nhan" || code === "cho_nhan_tra") return "bg-warning-subtle text-warning-emphasis";
    return "bg-primary-subtle text-primary-emphasis";
}

function paymentText(order) {
    if (order.statusCode === "da_hoan") return "Chờ xử lý hoàn tiền";
    if (!order.paymentMethod || order.paymentMethod === "cod") {
        if (order.statusCode === "da_huy") return "Không thu hộ COD";
        if (order.statusCode === "da_giao") return "Đã thu hộ COD";
        return "Chưa thu COD";
    }
    if (order.statusCode === "da_huy") return "Chờ hoàn tiền";
    return "Chưa xác minh thanh toán";
}

function productItemsHtml(items, showPrice) {
    let html = "";
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let image = '<span class="material-symbols-outlined text-secondary" role="img" aria-label="Chưa có ảnh sản phẩm">image</span>';
        if (isValidProductImage(item.image)) {
            image = `<img src="${escapeHtml(item.image)}" alt="" width="48" height="48" class="rounded border flex-shrink-0" style="object-fit:cover">`;
        }
        let price = "";
        if (showPrice) price = money(item.price) + " × ";
        html += `<div class="d-flex align-items-center gap-2 mb-2">${image}
            <div><div class="fw-semibold">${escapeHtml(item.name)}</div>
                <div class="small text-secondary">${escapeHtml(item.variant)} · ${price}${Number(item.quantity)}</div></div></div>`;
    }
    return html;
}

function availableActions(status) {
    const names = Object.keys(orderActions);
    const result = [];
    for (let i = 0; i < names.length; i++) {
        if (orderActions[names[i]].from.indexOf(status) !== -1) result.push(names[i]);
    }
    return result;
}

function actionButton(index, name, label) {
    let color = "btn-primary";
    if (name === "detail" || name.startsWith("reject-")) color = "btn-outline-secondary";
    if (name === "cancel") color = "btn-outline-danger";
    if (!label) label = orderActions[name].label;
    return `<button type="button" class="btn btn-sm ${color}" data-order-action="${name}" data-order-index="${index}">${label}</button>`;
}

function sellerRowHtml(order, index) {
    let primary = "";
    if (order.statusCode === "cho_xac_nhan") primary = actionButton(index, "confirm", "Xác nhận");
    if (order.statusCode === "cho_lay") primary = actionButton(index, "ship", "Bàn giao");
    const buyer = order.buyer || {};
    return `<tr data-order-index="${index}" data-order-key="${escapeHtml(orderKey(order))}" data-status="${order.statusCode}">
        <td class="ps-3"><input class="form-check-input row-chk" type="checkbox" aria-label="Chọn đơn ${escapeHtml(order.orderId)}"></td>
        <td><a href="#detail" data-order-action="detail" data-order-index="${index}">${escapeHtml(order.orderId)}</a>
            <div class="mt-2">${productItemsHtml(order.items, false)}</div></td>
        <td class="d-none d-md-table-cell"><div class="fw-semibold">${escapeHtml(buyer.name)}</div>
            <div class="small">${escapeHtml(buyer.phone || "Chưa có số điện thoại")}</div>
            <div class="small">${escapeHtml(buyer.address || "Chưa có địa chỉ")}</div></td>
        <td><div class="fw-bold">${money(order.totalAmount)}</div><div class="small">${paymentText(order)}</div></td>
        <td class="d-none d-xl-table-cell"><div class="fw-semibold">${escapeHtml(order.carrier || "Chưa chọn")}</div>
            <div class="small tnum">${escapeHtml(order.tracking)}</div></td>
        <td><span class="badge rounded-pill ${statusColor(order.statusCode)}">${orderStatuses[order.statusCode]}</span></td>
        <td class="order-actions-cell"><div class="order-list-actions">${primary}${actionButton(index, "detail", "Chi tiết")}</div></td></tr>`;
}

function detailSection(title, content) {
    return `<section class="mb-4"><h3 class="sec-title">${title}</h3>${content}</section>`;
}

function orderSectionsHtml(order) {
    const buyer = order.buyer || {};
    const paymentMethod = orderPaymentMethods[order.paymentMethod || "cod"] || "Chưa chọn";
    let html = detailSection("Sản phẩm", productItemsHtml(order.items, true));
    html += detailSection("Thanh toán", `<div class="order-detail-row sum-total"><span>Khách thanh toán</span><strong>${money(order.totalAmount)}</strong></div>
        <div class="order-detail-row"><span>Phương thức</span><span>${escapeHtml(paymentMethod)}</span></div>
        <div class="order-detail-row"><span>Trạng thái</span><span>${paymentText(order)}</span></div>`);
    html += detailSection("Giao nhận", `<dl class="order-shipping-details">
        <dt>Người nhận</dt><dd>${escapeHtml(buyer.name || "Chưa cung cấp")}</dd>
        <dt>Điện thoại</dt><dd>${escapeHtml(buyer.phone || "Chưa cung cấp")}</dd>
        <dt>Địa chỉ</dt><dd>${escapeHtml(buyer.address || "Chưa cung cấp")}</dd>
        <dt>Mã vận đơn</dt><dd class="tnum">${escapeHtml(order.tracking)}</dd></dl>`);
    return html;
}

function fillDetail(index) {
    const order = sellerOrders[index];
    const detail = getElement("detail");
    let timeline = '<ol class="tl"><li class="done"><span class="dot"></span><div class="tt">Khách đặt hàng</div></li>';
    const history = order.history || [];
    for (let i = 0; i < history.length; i++) {
        timeline += `<li class="done"><span class="dot"></span><div class="tt">${escapeHtml(history[i].event)}</div>
            <div class="tm">${escapeHtml(new Date(history[i].at).toLocaleString("vi-VN"))}</div></li>`;
    }
    timeline += "</ol>";
    let buttons = "";
    const actions = availableActions(order.statusCode);
    for (let i = 0; i < actions.length; i++) buttons += actionButton(index, actions[i]);
    let printLabel = "In chi tiết đơn";
    if (order.statusCode === "da_giao") printLabel = "In hóa đơn";
    // Nút in chỉ hiển thị giao diện, không gắn xử lý JavaScript.
    buttons += `<button type="button" class="btn btn-sm btn-outline-secondary">${printLabel}</button>`;
    detail.querySelector(".offcanvas-header").innerHTML = `<h2 class="h5 mb-0 text-break">${escapeHtml(order.orderId)}</h2>
        <span class="badge rounded-pill ${statusColor(order.statusCode)}">${order.status}</span>
        <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Đóng"></button>`;
    const progress = '<div class="order-current-status mb-3"><span>Trạng thái đơn hàng</span><strong>' + escapeHtml(order.status) + "</strong></div>" + timeline;
    detail.querySelector(".offcanvas-body").innerHTML = detailSection("Tiến trình đơn hàng", progress) + orderSectionsHtml(order);
    detail.querySelector(".offcanvas-footer").innerHTML = buttons;
}

function matchesTab(order, filter) {
    return filter === "all" || filter.split(" ").indexOf(order.statusCode) !== -1;
}

function pageButton(label, page, disabled) {
    let css = "page-item";
    let disabledText = "";
    if (disabled) { css += " disabled"; disabledText = "disabled"; }
    if (page === currentPage && label === String(page)) css += " active";
    return `<li class="${css}"><button type="button" class="page-link" data-page="${page}" ${disabledText}>${label}</button></li>`;
}

function renderSellerOrders() {
    const checkedKeys = [];
    const oldRows = getElement("list").querySelectorAll("tr[data-order-index]");
    for (let i = 0; i < oldRows.length; i++) {
        if (oldRows[i].querySelector(".row-chk").checked) checkedKeys.push(oldRows[i].dataset.orderKey);
        oldRows[i].remove();
    }
    const indices = [];
    for (let i = 0; i < sellerOrders.length; i++) {
        if (matchesTab(sellerOrders[i], activeFilter)) indices.push(i);
    }
    const pages = Math.max(1, Math.ceil(indices.length / pageSize));
    currentPage = Math.max(1, Math.min(currentPage, pages));
    const start = (currentPage - 1) * pageSize;
    const end = Math.min(start + pageSize, indices.length);
    for (let i = start; i < end; i++) {
        const index = indices[i];
        getElement("list").insertAdjacentHTML("beforeend", sellerRowHtml(sellerOrders[index], index));
        if (checkedKeys.indexOf(orderKey(sellerOrders[index])) !== -1) {
            getElement("list").lastElementChild.querySelector(".row-chk").checked = true;
        }
    }
    getElement("emptyRow").classList.toggle("d-none", indices.length > 0);
    getElement("countText").textContent = "Hiển thị " + (end - start) + " trên " + indices.length + " đơn";
    const tabs = getElement("tabs").querySelectorAll("[data-filter]");
    for (let i = 0; i < tabs.length; i++) {
        let count = 0;
        for (let j = 0; j < sellerOrders.length; j++) {
            if (matchesTab(sellerOrders[j], tabs[i].dataset.filter)) count++;
        }
        const active = tabs[i].dataset.filter === activeFilter;
        tabs[i].classList.toggle("active", active);
        tabs[i].setAttribute("aria-selected", String(active));
        tabs[i].querySelector(".badge").textContent = count;
    }
    let pagination = pageButton("Trước", currentPage - 1, currentPage === 1);
    for (let i = 1; i <= pages; i++) pagination += pageButton(String(i), i, false);
    pagination += pageButton("Sau", currentPage + 1, currentPage === pages);
    document.querySelector(".pagination").innerHTML = pagination;
    updateSelection();
}

// 6. XỬ LÝ CÁC NÚT TRÊN GIAO DIỆN
function notify(message) {
    getElement("toastBody").textContent = message;
    bootstrap.Toast.getOrCreateInstance(getElement("toast"), { delay: 3500 }).show();
}

function closeDetail() {
    selectedOrderKey = "";
    const detail = getElement("detail");
    const instance = bootstrap.Offcanvas.getInstance(detail);
    if (instance) instance.hide();
    detail.querySelector(".offcanvas-body").innerHTML = "";
    detail.querySelector(".offcanvas-footer").innerHTML = "";
}

function loadSellerOrders() {
    try {
        sellerOrders = getSellerOrders();
        renderSellerOrders();
        if (selectedOrderKey) {
            let index = -1;
            for (let i = 0; i < sellerOrders.length; i++) {
                if (orderKey(sellerOrders[i]) === selectedOrderKey) index = i;
            }
            if (index >= 0) fillDetail(index);
            else closeDetail();
        }
    } catch (error) {
        sellerOrders = [];
        renderSellerOrders();
        closeDetail();
        notify(error.message);
    }
}

function performAction(index, name) {
    const order = sellerOrders[index];
    if (!order || availableActions(order.statusCode).indexOf(name) === -1) return;
    const action = orderActions[name];
    if (action.ask && !window.confirm(action.ask + "\nĐơn: " + order.orderId)) return;
    try {
        updateSellerOrder(order, action.to, action.event);
        loadSellerOrders();
        notify(action.event + " · " + order.orderId);
    } catch (error) { notify(error.message); }
}

function handleOrderClick(event) {
    const button = event.target.closest("[data-order-action]");
    if (!button) return;
    event.preventDefault();
    const index = Number(button.dataset.orderIndex);
    const order = sellerOrders[index];
    if (!order) return;
    const action = button.dataset.orderAction;
    if (action === "detail") {
        selectedOrderKey = orderKey(order);
        fillDetail(index);
        bootstrap.Offcanvas.getOrCreateInstance(getElement("detail")).show();
    } else {
        performAction(index, action);
    }
}

function updateStatusUrl() {
    const url = new URL(window.location.href);
    if (activeFilter === "all") url.searchParams.delete("status");
    else url.searchParams.set("status", activeFilter.split(" ")[0]);
    window.history.replaceState(window.history.state, "", url);
}

function restoreStatusFilter() {
    let status = new URLSearchParams(window.location.search).get("status");
    if (status === "da_dong_goi") status = "cho_lay";
    activeFilter = "all";
    const tabs = getElement("tabs").querySelectorAll("[data-filter]");
    for (let i = 0; i < tabs.length; i++) {
        const filter = tabs[i].dataset.filter;
        if (filter === status || filter.split(" ").indexOf(status) !== -1) activeFilter = filter;
    }
}

function handleTabClick(event) {
    const tab = event.target.closest("[data-filter]");
    if (!tab) return;
    activeFilter = tab.dataset.filter;
    currentPage = 1;
    renderSellerOrders();
    updateStatusUrl();
}

function handlePageClick(event) {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    currentPage = Number(button.dataset.page);
    renderSellerOrders();
}

function selectAllRows() {
    const checkboxes = getElement("list").querySelectorAll(".row-chk");
    for (let i = 0; i < checkboxes.length; i++) checkboxes[i].checked = getElement("chkAll").checked;
    updateSelection();
}

function updateSelection() {
    const checkboxes = getElement("list").querySelectorAll(".row-chk");
    let selected = 0;
    for (let i = 0; i < checkboxes.length; i++) {
        if (checkboxes[i].checked) selected++;
    }
    getElement("chkAll").disabled = checkboxes.length === 0;
    getElement("chkAll").checked = checkboxes.length > 0 && selected === checkboxes.length;
    getElement("chkAll").indeterminate = selected > 0 && selected < checkboxes.length;
}

function handleStorageChange(event) {
    if (event.key === null || event.key.startsWith("orders_user_") ||
        ["currentSeller", "shopList", "productList", "userList"].indexOf(event.key) !== -1) loadSellerOrders();
}

function updateTheme() {
    let theme = "light";
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) theme = "dark";
    document.documentElement.setAttribute("data-bs-theme", theme);
}

function initSellerOrders() {
    if (!document.body.classList.contains("seller-body") || !getElement("list") || !getElement("tabs")) return;
    // Chỉ có một khung chi tiết, tái sử dụng khi bấm các đơn khác nhau.
    const detail = document.createElement("div");
    detail.id = "detail";
    detail.className = "offcanvas offcanvas-end";
    detail.dataset.liveOrder = "true";
    detail.tabIndex = -1;
    detail.setAttribute("aria-label", "Chi tiết đơn hàng");
    detail.innerHTML = '<div class="offcanvas-header align-items-start gap-3"></div><div class="offcanvas-body"></div><div class="offcanvas-footer border-top p-3 d-flex flex-wrap gap-2"></div>';
    detail.addEventListener("hidden.bs.offcanvas", function () { selectedOrderKey = ""; });
    document.body.appendChild(detail);

    getElement("tabs").addEventListener("click", handleTabClick);
    getElement("chkAll").addEventListener("change", selectAllRows);
    getElement("list").addEventListener("change", updateSelection);
    document.querySelector(".pagination").addEventListener("click", handlePageClick);
    document.addEventListener("click", handleOrderClick);
    window.addEventListener("storage", handleStorageChange);

    restoreStatusFilter();
    if (window.matchMedia) {
        updateTheme();
        const media = window.matchMedia("(prefers-color-scheme: dark)");
        if (media.addEventListener) media.addEventListener("change", updateTheme);
    }
    loadSellerOrders();
}

// Khi giỏ hàng import file này, chỉ dùng hàm đặt hàng, không khởi tạo trang người bán.
if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initSellerOrders);
    else initSellerOrders();
}
