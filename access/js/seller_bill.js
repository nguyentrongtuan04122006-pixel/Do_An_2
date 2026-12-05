import {
    getSellerOrders, updateSellerOrder, orderKey,
    orderStatuses, orderPaymentMethods, money, escapeHtml
} from "./order.js";
import { isValidProductImage } from "./product.js";

// Luồng chính: tải đơn -> hiển thị danh sách/chi tiết -> xử lý -> tải lại.
// Lấy phần tử HTML theo id để dùng lại khi xử lý giao diện.
function getElement(id) {
    return document.getElementById(id);
}

// from: trạng thái được phép xử lý; to: trạng thái sau khi bấm nút.
const orderActions = {
    confirm: {
        from: ["cho_xac_nhan"],
        to: "cho_lay",
        label: "Xác nhận đơn",
        event: "Shop xác nhận đơn"
    },
    ship: {
        from: ["cho_lay"],
        to: "dang_giao",
        label: "Bàn giao vận chuyển",
        event: "Bàn giao vận chuyển"
    },
    cancel: {
        from: ["cho_xac_nhan", "cho_lay"],
        to: "da_huy",
        label: "Hủy đơn",
        event: "Shop hủy đơn",
        ask: "Bạn có chắc muốn hủy đơn này?"
    },
    "approve-cancel": {
        from: ["huy_cho_duyet"],
        to: "da_huy",
        label: "Đồng ý hủy đơn",
        event: "Shop đồng ý hủy đơn",
        ask: "Đồng ý yêu cầu hủy đơn của khách?"
    },
    "reject-cancel": {
        from: ["huy_cho_duyet"],
        to: "cho_lay",
        label: "Từ chối hủy",
        event: "Shop từ chối hủy đơn, tiếp tục chuẩn bị hàng",
        ask: "Từ chối yêu cầu hủy và tiếp tục xử lý đơn?"
    },
    "approve-return": {
        from: ["tra_hang"],
        to: "cho_nhan_tra",
        label: "Chấp nhận trả hàng",
        event: "Shop chấp nhận trả hàng, chờ nhận hàng trả",
        ask: "Chấp nhận trả hàng? Thao tác này chưa thực hiện hoàn tiền."
    },
    "reject-return": {
        from: ["tra_hang"],
        to: "da_giao",
        label: "Từ chối trả hàng",
        event: "Shop từ chối yêu cầu trả hàng",
        ask: "Bạn có chắc muốn từ chối yêu cầu trả hàng?"
    },
    "receive-return": {
        from: ["cho_nhan_tra"],
        to: "da_hoan",
        label: "Xác nhận đã nhận hàng trả",
        event: "Shop đã nhận hàng trả, chờ xử lý hoàn tiền",
        ask: "Xác nhận shop đã nhận hàng trả? Hoàn tiền cần được xử lý riêng."
    }
};

// 1. DỮ LIỆU ĐANG HIỂN THỊ
let sellerOrders = [];
let activeFilter = "all";
let currentPage = 1;
let selectedOrderKey = "";
const pageSize = 10;

// 2. HIỂN THỊ DANH SÁCH VÀ CHI TIẾT
// Chọn các lớp Bootstrap để tô màu nhãn theo mã trạng thái đơn hàng.
function statusColor(statusCode) {
    if (statusCode === "da_giao") {
        return "bg-success-subtle text-success-emphasis";
    }
    if (statusCode === "da_huy" || statusCode === "da_hoan") {
        return "bg-secondary-subtle text-secondary-emphasis";
    }
    if (statusCode === "huy_cho_duyet" || statusCode === "tra_hang") {
        return "bg-danger-subtle text-danger-emphasis";
    }
    if (statusCode === "cho_xac_nhan" || statusCode === "cho_nhan_tra") {
        return "bg-warning-subtle text-warning-emphasis";
    }
    return "bg-primary-subtle text-primary-emphasis";
}

// Tạo nội dung trạng thái thanh toán dựa vào phương thức và trạng thái đơn hàng.
function paymentText(order) {
    if (order.statusCode === "da_hoan") {
        return "Chờ xử lý hoàn tiền";
    }
    if (!order.paymentMethod || order.paymentMethod === "cod") {
        if (order.statusCode === "da_huy") {
            return "Không thu hộ COD";
        }
        if (order.statusCode === "da_giao") {
            return "Đã thu hộ COD";
        }
        return "Chưa thu COD";
    }
    if (order.statusCode === "da_huy") {
        return "Chờ hoàn tiền";
    }
    return "Chưa xác minh thanh toán";
}

// Tạo HTML danh sách sản phẩm; showPrice quyết định có hiển thị đơn giá hay không.
function productItemsHtml(items, showPrice) {
    let html = "";
    for (const item of items) {
        let imageHtml = '<span class="material-symbols-outlined text-secondary" role="img" aria-label="Chưa có ảnh sản phẩm">image</span>';
        if (isValidProductImage(item.image)) {
            imageHtml = `<img src="${escapeHtml(item.image)}" alt="" width="48" height="48"
                class="rounded border flex-shrink-0" style="object-fit:cover">`;
        }
        let priceText = "";
        if (showPrice) {
            priceText = money(item.price) + " × ";
        }
        html += `
            <div class="d-flex align-items-center gap-2 mb-2">
                ${imageHtml}
                <div class="order-product-copy">
                    <div class="fw-semibold order-product-name">${escapeHtml(item.name)}</div>
                    <div class="small text-secondary">${escapeHtml(item.variant)} · ${priceText}${Number(item.quantity)}</div>
                </div>
            </div>`;
    }
    return html;
}

// Lấy tên các thao tác người bán được phép thực hiện ở trạng thái hiện tại.
function availableActions(statusCode) {
    const actionNames = [];
    for (const actionName of Object.keys(orderActions)) {
        const action = orderActions[actionName];
        if (action.from.includes(statusCode)) {
            actionNames.push(actionName);
        }
    }
    return actionNames;
}

// Tạo nút thao tác, gắn vị trí đơn trong sellerOrders và tên hành động để xử lý khi bấm.
function actionButton(orderIndex, actionName, label) {
    let buttonColor = "btn-primary";
    if (actionName === "detail" || actionName.startsWith("reject-")) {
        buttonColor = "btn-outline-secondary";
    }
    if (actionName === "cancel") {
        buttonColor = "btn-outline-danger";
    }
    if (!label) {
        label = orderActions[actionName].label;
    }
    return `
        <button type="button" class="seller-button btn btn-sm ${buttonColor}"
            data-order-action="${actionName}" data-order-index="${orderIndex}">${label}</button>`;
}

// Tạo một dòng bảng gồm thông tin đơn hàng và các nút xử lý tương ứng.
function sellerRowHtml(order, orderIndex) {
    let primaryButton = "";
    if (order.statusCode === "cho_xac_nhan") {
        primaryButton = actionButton(orderIndex, "confirm", "Xác nhận");
    }
    if (order.statusCode === "cho_lay") {
        primaryButton = actionButton(orderIndex, "ship", "Bàn giao");
    }
    const buyer = order.buyer || {};
    return `
        <tr data-order-index="${orderIndex}">
            <td class="ps-3">
                <a href="#detail" data-order-action="detail" data-order-index="${orderIndex}">${escapeHtml(order.orderId)}</a>
                <div class="mt-2">${productItemsHtml(order.items, false)}</div>
            </td>
            <td class="d-none d-md-table-cell">
                <div class="fw-semibold">${escapeHtml(buyer.name)}</div>
                <div class="small">${escapeHtml(buyer.phone || "Chưa có số điện thoại")}</div>
                <div class="small">${escapeHtml(buyer.address || "Chưa có địa chỉ")}</div>
            </td>
            <td>
                <div class="fw-bold">${money(order.totalAmount)}</div>
                <div class="small">${paymentText(order)}</div>
            </td>
            <td class="d-none d-xl-table-cell">
                <div class="fw-semibold">${escapeHtml(order.carrier || "Chưa chọn")}</div>
                <div class="small tnum">${escapeHtml(order.tracking)}</div>
            </td>
            <td>
                <span class="badge rounded-pill ${statusColor(order.statusCode)}">${orderStatuses[order.statusCode]}</span>
            </td>
            <td class="order-actions-cell">
                <div class="order-list-actions">${primaryButton}${actionButton(orderIndex, "detail", "Chi tiết")}</div>
            </td>
        </tr>`;
}

// Bọc tiêu đề và nội dung HTML thành một mục trong khung chi tiết đơn hàng.
function detailSection(title, content) {
    return `
        <section class="mb-4">
            <h3 class="sec-title">${title}</h3>
            ${content}
        </section>`;
}

// Tạo các mục sản phẩm, thanh toán và thông tin giao nhận của một đơn hàng.
function orderSectionsHtml(order) {
    const buyer = order.buyer || {};
    const paymentMethod = orderPaymentMethods[order.paymentMethod || "cod"] || "Phương thức không còn hỗ trợ";
    let html = detailSection("Sản phẩm", productItemsHtml(order.items, true));
    html += detailSection("Thanh toán", `
        <div class="order-detail-row sum-total">
            <span>Khách thanh toán</span>
            <strong>${money(order.totalAmount)}</strong>
        </div>
        <div class="order-detail-row">
            <span>Phương thức</span>
            <span>${escapeHtml(paymentMethod)}</span>
        </div>
        <div class="order-detail-row">
            <span>Trạng thái</span>
            <span>${paymentText(order)}</span>
        </div>`);
    html += detailSection("Giao nhận", `
        <dl class="order-shipping-details">
            <dt>Người nhận</dt>
            <dd>${escapeHtml(buyer.name || "Chưa cung cấp")}</dd>
            <dt>Điện thoại</dt>
            <dd>${escapeHtml(buyer.phone || "Chưa cung cấp")}</dd>
            <dt>Địa chỉ</dt>
            <dd>${escapeHtml(buyer.address || "Chưa cung cấp")}</dd>
            <dt>Mã vận đơn</dt>
            <dd class="tnum">${escapeHtml(order.tracking)}</dd>
        </dl>`);
    return html;
}

// Điền thông tin, lịch sử và các thao tác của sellerOrders[orderIndex] vào khung chi tiết dùng chung.
function fillDetail(orderIndex) {
    const order = sellerOrders[orderIndex];
    const detail = getElement("detail");
    let timelineHtml = `
        <ol class="tl">
            <li class="done">
                <span class="dot"></span>
                <div class="tt">Khách đặt hàng</div>
            </li>`;
    const orderHistory = order.history || [];
    for (const historyEntry of orderHistory) {
        timelineHtml += `
            <li class="done">
                <span class="dot"></span>
                <div class="tt">${escapeHtml(historyEntry.event)}</div>
                <div class="tm">${escapeHtml(new Date(historyEntry.at).toLocaleString("vi-VN"))}</div>
            </li>`;
    }
    timelineHtml += "</ol>";

    let buttonsHtml = "";
    for (const actionName of availableActions(order.statusCode)) {
        buttonsHtml += actionButton(orderIndex, actionName);
    }
    if (order.statusCode === "dang_giao") {
        buttonsHtml = '<span class="small text-body-secondary">Chờ khách xác nhận đã nhận hàng.</span>';
    }

    detail.querySelector(".offcanvas-header").innerHTML = `
        <h2 class="h5 mb-0 text-break">${escapeHtml(order.orderId)}</h2>
        <span class="badge rounded-pill ${statusColor(order.statusCode)}">${order.status}</span>
        <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Đóng"></button>`;
    const progressHtml = `
        <div class="order-current-status mb-3">
            <span>Trạng thái đơn hàng</span>
            <strong>${escapeHtml(order.status)}</strong>
        </div>` + timelineHtml;
    detail.querySelector(".offcanvas-body").innerHTML =
        detailSection("Tiến trình đơn hàng", progressHtml) + orderSectionsHtml(order);
    detail.querySelector(".offcanvas-footer").innerHTML = buttonsHtml;
}

// Kiểm tra đơn có thuộc bộ lọc trạng thái hay được hiển thị trong tab Tất cả hay không.
function matchesTab(order, filter) {
    if (filter === "all") {
        return true;
    }
    const statusesInTab = filter.split(" ");
    return statusesInTab.includes(order.statusCode);
}

// Tạo nút phân trang; page là trang cần đến, disabled dùng để khóa nút khi cần.
function pageButton(label, page, disabled) {
    let pageClass = "page-item";
    let disabledAttribute = "";
    if (disabled) {
        pageClass += " disabled";
        disabledAttribute = "disabled";
    }
    if (page === currentPage && label === String(page)) {
        pageClass += " active";
    }
    return `
        <li class="${pageClass}">
            <button type="button" class="page-link" data-page="${page}" ${disabledAttribute}>${label}</button>
        </li>`;
}

// Cập nhật tab đang chọn và đếm số đơn thuộc từng tab trạng thái.
function updateStatusTabs() {
    const tabs = getElement("tabs").querySelectorAll("[data-filter]");
    for (const tab of tabs) {
        const isActive = tab.dataset.filter === activeFilter;
        tab.classList.toggle("active", isActive);
        tab.setAttribute("aria-selected", String(isActive));

        let orderCount = 0;
        for (const order of sellerOrders) {
            if (matchesTab(order, tab.dataset.filter)) {
                orderCount++;
            }
        }
        tab.querySelector(".badge").textContent = orderCount;
    }
}

// Tạo các nút Trước, số trang và Sau theo tổng số trang của danh sách đã lọc.
function updatePagination(totalPages) {
    let paginationHtml = pageButton("Trước", currentPage - 1, currentPage === 1);
    for (let page = 1; page <= totalPages; page++) {
        paginationHtml += pageButton(String(page), page, false);
    }
    paginationHtml += pageButton("Sau", currentPage + 1, currentPage === totalPages);
    document.querySelector(".pagination").innerHTML = paginationHtml;
}

// Lọc đơn theo tab, chia trang rồi cập nhật bảng, số lượng đơn và các nút phân trang.
function renderSellerOrders() {
    // Bước 1: Lấy các đơn thuộc tab trạng thái đang chọn.
    const filteredOrders = [];
    for (const order of sellerOrders) {
        if (matchesTab(order, activeFilter)) {
            filteredOrders.push(order);
        }
    }

    // Bước 2: Chọn trang hợp lệ và hiển thị các đơn trên trang đó.
    let totalPages = Math.ceil(filteredOrders.length / pageSize);
    if (totalPages < 1) {
        totalPages = 1;
    }
    if (currentPage < 1) {
        currentPage = 1;
    }
    if (currentPage > totalPages) {
        currentPage = totalPages;
    }
    const startIndex = (currentPage - 1) * pageSize;
    const pageOrders = filteredOrders.slice(startIndex, startIndex + pageSize);
    let rowsHtml = "";
    for (const order of pageOrders) {
        const orderIndex = sellerOrders.indexOf(order);
        rowsHtml += sellerRowHtml(order, orderIndex);
    }
    if (rowsHtml === "") {
        rowsHtml = '<tr><td colspan="6" class="text-center py-5 text-body-secondary">Không có đơn hàng để hiển thị.</td></tr>';
    }
    getElement("list").innerHTML = rowsHtml;
    getElement("countText").textContent = `Hiển thị ${pageOrders.length} trên ${filteredOrders.length} đơn`;

    // Bước 3: Cập nhật số đơn trên từng tab và các nút chuyển trang.
    updateStatusTabs();
    updatePagination(totalPages);
}

// 3. TẢI ĐƠN VÀ XỬ LÝ THAO TÁC
// Hiện thông báo ngắn bằng toast; message là nội dung cần báo cho người bán.
function notify(message) {
    getElement("toastBody").textContent = message;
    bootstrap.Toast.getOrCreateInstance(getElement("toast"), { delay: 3500 }).show();
}

// Đóng khung chi tiết, bỏ đơn đang chọn và xóa nội dung chi tiết cũ.
function closeDetail() {
    selectedOrderKey = "";
    const detail = getElement("detail");
    const detailPanel = bootstrap.Offcanvas.getInstance(detail);
    if (detailPanel) {
        detailPanel.hide();
    }
    detail.querySelector(".offcanvas-body").innerHTML = "";
    detail.querySelector(".offcanvas-footer").innerHTML = "";
}

// Tải đơn của người bán, vẽ lại danh sách và cập nhật khung chi tiết nếu có đơn đang chọn.
// Nếu tải thất bại, xóa dữ liệu hiển thị cũ và thông báo lỗi.
function loadSellerOrders() {
    try {
        sellerOrders = getSellerOrders();
        renderSellerOrders();
        if (selectedOrderKey) {
            let selectedOrderIndex = -1;
            for (let orderIndex = 0; orderIndex < sellerOrders.length; orderIndex++) {
                if (orderKey(sellerOrders[orderIndex]) === selectedOrderKey) {
                    selectedOrderIndex = orderIndex;
                    break;
                }
            }
            if (selectedOrderIndex >= 0) {
                fillDetail(selectedOrderIndex);
            } else {
                closeDetail();
            }
        }
    } catch (error) {
        sellerOrders = [];
        renderSellerOrders();
        closeDetail();
        notify(error.message);
    }
}

// Kiểm tra thao tác được phép, hỏi xác nhận nếu cần rồi cập nhật trạng thái đơn.
// Sau khi lưu, tải lại danh sách và thông báo kết quả cho người bán.
let updatingOrder = false;
async function performAction(orderIndex, actionName) {
    if (updatingOrder) return;
    const order = sellerOrders[orderIndex];
    if (!order) {
        return;
    }
    if (!availableActions(order.statusCode).includes(actionName)) {
        return;
    }
    const action = orderActions[actionName];
    if (action.ask) {
        const confirmed = window.confirm(action.ask + "\nĐơn: " + order.orderId);
        if (!confirmed) {
            return;
        }
    }
    updatingOrder = true;
    const actionButtons = document.querySelectorAll("[data-order-action]");
    actionButtons.forEach(button => { button.disabled = true; });
    try {
        await updateSellerOrder(order, action.to, action.event);
        loadSellerOrders();
        notify(action.event + " · " + order.orderId);
    } catch (error) {
        notify(error.message);
    } finally {
        updatingOrder = false;
        actionButtons.forEach(button => { button.disabled = false; });
    }
}

// Đọc đơn và hành động từ nút vừa bấm để mở chi tiết hoặc thực hiện thao tác xử lý đơn.
function handleOrderClick(event) {
    const button = event.target.closest("[data-order-action]");
    if (!button) {
        return;
    }
    event.preventDefault();
    const orderIndex = Number(button.dataset.orderIndex);
    const order = sellerOrders[orderIndex];
    if (!order) {
        return;
    }
    const actionName = button.dataset.orderAction;
    if (actionName === "detail") {
        selectedOrderKey = orderKey(order);
        fillDetail(orderIndex);
        bootstrap.Offcanvas.getOrCreateInstance(getElement("detail")).show();
    } else {
        performAction(orderIndex, actionName);
    }
}

// Cập nhật tham số status trên URL theo tab đang chọn mà không tải lại trang.
function updateStatusUrl() {
    const url = new URL(window.location.href);
    if (activeFilter === "all") {
        url.searchParams.delete("status");
    } else {
        url.searchParams.set("status", activeFilter.split(" ")[0]);
    }
    window.history.replaceState(window.history.state, "", url);
}

// Đọc status từ URL để chọn tab ban đầu.
function restoreStatusFilter() {
    const status = new URLSearchParams(window.location.search).get("status");
    activeFilter = "all";
    const tabs = getElement("tabs").querySelectorAll("[data-filter]");
    for (const tab of tabs) {
        const filter = tab.dataset.filter;
        if (filter === status || filter.split(" ").includes(status)) {
            activeFilter = filter;
        }
    }
}

// Đổi bộ lọc theo tab được bấm, trở về trang đầu và cập nhật danh sách cùng URL.
function handleTabClick(event) {
    const tab = event.target.closest("[data-filter]");
    if (!tab) {
        return;
    }
    activeFilter = tab.dataset.filter;
    currentPage = 1;
    renderSellerOrders();
    updateStatusUrl();
}

// Chuyển tới trang được bấm nếu nút phân trang không bị khóa, rồi vẽ lại danh sách.
function handlePageClick(event) {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) {
        return;
    }
    currentPage = Number(button.dataset.page);
    renderSellerOrders();
}

// Tải lại đơn khi tab trình duyệt khác thay đổi đơn hàng hoặc dữ liệu người bán, shop, sản phẩm, người mua.
function handleStorageChange(event) {
    if (event.key === null) {
        loadSellerOrders();
        return;
    }
    const relatedKeys = ["currentSeller", "shopList", "productList", "userList"];
    if (event.key.startsWith("orders_user_") || relatedKeys.includes(event.key)) {
        loadSellerOrders();
    }
}

// Áp dụng giao diện sáng hoặc tối của Bootstrap theo cài đặt hệ điều hành.
function updateTheme() {
    let theme = "light";
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
        theme = "dark";
    }
    document.documentElement.setAttribute("data-bs-theme", theme);
}

// 4. KHỞI TẠO TRANG NGƯỜI BÁN
// Gắn các sự kiện cho danh sách, chi tiết, phân trang và thay đổi dữ liệu giữa các tab.
// Sau đó khôi phục bộ lọc, áp dụng giao diện sáng/tối và tải danh sách đơn ban đầu.
function initSellerOrders() {
    getElement("detail").addEventListener("hidden.bs.offcanvas", function () {
        selectedOrderKey = "";
    });
    getElement("tabs").addEventListener("click", handleTabClick);
    getElement("list").addEventListener("click", handleOrderClick);
    getElement("detail").addEventListener("click", handleOrderClick);
    document.querySelector(".pagination").addEventListener("click", handlePageClick);
    window.addEventListener("storage", handleStorageChange);

    restoreStatusFilter();
    if (window.matchMedia) {
        updateTheme();
        const media = window.matchMedia("(prefers-color-scheme: dark)");
        if (media.addEventListener) {
            media.addEventListener("change", updateTheme);
        }
    }
    loadSellerOrders();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSellerOrders);
} else {
    initSellerOrders();
}
