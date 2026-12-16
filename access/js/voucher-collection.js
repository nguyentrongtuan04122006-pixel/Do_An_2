import { collectVoucher, getCurrentVoucherUser, getVoucherClaim, getVoucherClaims, getVoucherState, getVouchers, setPendingVoucher } from "./voucher.js";

const grid = document.getElementById("voucher-collection-grid");
const search = document.getElementById("voucher-search");
let activeTab = "available";

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function money(value) {
    return `${Number(value || 0).toLocaleString("vi-VN")}₫`;
}

function render() {
    const user = getCurrentVoucherUser();
    const claims = getVoucherClaims(user);
    // tạo tập hợp id đã thu thập
    const claimIds = new Set(claims.map(claim => claim.voucherId));
    document.getElementById("my-voucher-count").textContent = claims.length;
    const query = search.value.trim().toLowerCase();
    const vouchers = getVouchers().filter(voucher => {
        const state = getVoucherState(voucher);
        const isClaimed = claimIds.has(voucher.id);
        let inTab = false;
        if (activeTab === "collected") {
            // Nếu đang ở tab đã lưu thì kiểm tra voucher đã thu thập chưa
            inTab = isClaimed;
        } else {
            // Nếu đang ở tab có thể thu thập thì kiểm tra trạng thái voucher
            inTab = state === "available" || state === "upcoming";
        }
        // ktra mã tìm kiếm
        const matchesText = `${voucher.code} ${voucher.title} ${voucher.shopName || "NovaMall"}`.toLowerCase().includes(query);
        return inTab && matchesText;
        // sắp xếp theo thời gian tạo
    }).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

    if (!vouchers.length) {
        grid.innerHTML = `<div class="voucher-collection-empty"><span class="material-symbols-outlined">confirmation_number</span><h2>${activeTab === "collected" ? "Bạn chưa lưu voucher nào" : "Chưa có voucher phù hợp"}</h2><p>${activeTab === "collected" ? "Thu thập mã ưu đãi để dùng trong giỏ hàng." : "Hãy thử tìm bằng một từ khóa khác."}</p></div>`;
        return;
    }
    grid.innerHTML = vouchers.map(voucher => {
        const claim = getVoucherClaim(voucher.id, user);
        const state = getVoucherState(voucher);
        const claimed = Boolean(claim);
        const discount = voucher.discountType === "percent"
            ? `-${Number(voucher.discountValue)}%`
            : `-${money(voucher.discountValue)}`;
        const conditions = [
            Number(voucher.minOrder) ? `Đơn tối thiểu ${money(voucher.minOrder)}` : "Không yêu cầu đơn tối thiểu",
            voucher.discountType === "percent" && Number(voucher.maxDiscount) ? `Giảm tối đa ${money(voucher.maxDiscount)}` : "",
            voucher.scope === "shop" ? `Áp dụng tại ${voucher.shopName || "shop phát hành"}` : "Áp dụng toàn NovaMall"
        ].filter(Boolean).join(" · ");
        const buttonLabel = state === "cancelled" ? "Đã hủy" : claimed ? (claim.usedAt ? "Đã sử dụng" : "Dùng ngay") : "Thu thập";
        const buttonDisabled = state === "cancelled" || (claimed && claim.usedAt) || (!claimed && state !== "available");
        return `<article class="voucher-collection-card ${state === "upcoming" ? "is-upcoming" : ""}">
          <div class="voucher-ticket-side"><span class="material-symbols-outlined">confirmation_number</span><strong>${discount}</strong></div>
          <div class="voucher-ticket-main">
            <div class="voucher-ticket-top"><span class="voucher-owner-label">${escapeHtml(voucher.shopName || "NovaMall")}</span><span class="voucher-ticket-status ${state}">${state === "cancelled" ? "Đã hủy" : state === "upcoming" ? "Sắp diễn ra" : state === "available" ? "Đang mở" : "Không khả dụng"}</span></div>
            <h2>${escapeHtml(voucher.title)}</h2>
            <p class="voucher-ticket-code">Mã: <strong>${escapeHtml(voucher.code)}</strong></p>
            <p class="voucher-ticket-condition">${escapeHtml(conditions)}</p>
            ${voucher.description ? `<p class="voucher-ticket-description">${escapeHtml(voucher.description)}</p>` : ""}
            <div class="voucher-ticket-bottom"><span>HSD ${escapeHtml(voucher.endDate)}</span><span>Còn ${Math.max(0, Number(voucher.quantity) - Number(voucher.claimedCount || 0)).toLocaleString("vi-VN")} lượt</span></div>
          </div>
          <div class="voucher-ticket-action"><button type="button" data-voucher-action="${claimed ? "use" : "collect"}" data-voucher-id="${escapeHtml(voucher.id)}" ${buttonDisabled ? "disabled" : ""}>${buttonLabel}</button></div>
        </article>`;
    }).join("");
}
//lấy nút chuyển tab và gắn sk
document.querySelectorAll("[data-voucher-tab]").forEach(button => button.addEventListener("click", () => {
    //lấy tab đang chọn
    activeTab = button.dataset.voucherTab;
    document.querySelectorAll("[data-voucher-tab]").forEach(tab => tab.classList.toggle("active", tab === button));
    render();
}));
search.addEventListener("input", render);
grid.addEventListener("click", event => {
    const button = event.target.closest("[data-voucher-action]");
    if (!button) return;
    const voucher = getVouchers().find(item => item.id === button.dataset.voucherId);
    if (!voucher) return;
    if (getVoucherState(voucher) === "cancelled") {
        render();
        return;
    }
    if (!getCurrentVoucherUser()) {
        if (window.confirm("Đăng nhập để lưu voucher vào tài khoản của bạn?")) window.location.href = "login.html";
        return;
    }
    // nếu bấm dùng ngay
    if (button.dataset.voucherAction === "use") {
        setPendingVoucher(voucher.code);
        window.location.href = "cart.html";
        return;
    }
    try {
        const result = collectVoucher(voucher.id);
        window.alert(result.alreadyCollected ? "Bạn đã lưu voucher này rồi." : `Đã lưu mã ${voucher.code} vào voucher của tôi.`);
        render();
    } catch (error) {
        window.alert(error.message);
    }
});

render();
