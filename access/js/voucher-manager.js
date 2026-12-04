import { createSellerVoucher, getCurrentSeller, getVouchers, getVoucherState, updateSellerVoucher } from "./voucher.js";

const list = document.getElementById("seller-voucher-list");
const modal = document.getElementById("voucher-modal");
const form = document.getElementById("seller-voucher-form");
const search = document.getElementById("voucher-search");
const statusFilter = document.getElementById("voucher-status-filter");
const errorBox = document.getElementById("voucher-form-error");
const today = new Date();
const dateInput = value => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function money(value) {
    return `${Number(value || 0).toLocaleString("vi-VN")}₫`;
}

function sellerVouchers() {
    const seller = getCurrentSeller();
    const sellerId = seller && String(seller.id || seller.account || seller.email);
    return sellerId ? getVouchers().filter(voucher => String(voucher.sellerId || "") === sellerId) : [];
}

function statusLabel(voucher) {
    const state = getVoucherState(voucher);
    return ({ available: "Đang hoạt động", upcoming: "Sắp diễn ra", expired: "Đã hết hạn", "sold-out": "Đã phát hết", inactive: "Đã tạm dừng" })[state] || "Không khả dụng";
}

function render() {
    const vouchers = sellerVouchers();
    const activeCount = vouchers.filter(voucher => getVoucherState(voucher) === "available").length;
    const issuedCount = vouchers.reduce((sum, voucher) => sum + Number(voucher.quantity || 0), 0);
    const collectedCount = vouchers.reduce((sum, voucher) => sum + Number(voucher.claimedCount || 0), 0);
    document.getElementById("voucher-manager-stats").innerHTML = `
      <article><span>Voucher đang chạy</span><strong>${activeCount}</strong></article>
      <article><span>Tổng lượt phát hành</span><strong>${issuedCount.toLocaleString("vi-VN")}</strong></article>
      <article><span>Đã được thu thập</span><strong>${collectedCount.toLocaleString("vi-VN")}</strong></article>`;

    const query = search.value.trim().toLowerCase();
    const state = statusFilter.value;
    const filtered = vouchers.filter(voucher => {
        const matchesText = `${voucher.code} ${voucher.title}`.toLowerCase().includes(query);
        const matchesState = state === "all" || getVoucherState(voucher) === state;
        return matchesText && matchesState;
    }).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

    if (!getCurrentSeller()) {
        list.innerHTML = `<div class="voucher-manager-empty"><span class="material-symbols-outlined">storefront</span><h2>Đăng nhập người bán để quản lý voucher</h2><a href="seller_login.html">Đến trang đăng nhập</a></div>`;
        return;
    }
    if (!filtered.length) {
        list.innerHTML = `<div class="voucher-manager-empty"><span class="material-symbols-outlined">confirmation_number</span><h2>${vouchers.length ? "Không tìm thấy voucher phù hợp" : "Shop chưa có voucher nào"}</h2><p>Tạo mã ưu đãi để khách hàng có thể thu thập và dùng khi thanh toán.</p><button class="voucher-primary-btn" type="button" data-open-form>Tạo voucher đầu tiên</button></div>`;
        return;
    }

    list.innerHTML = `<div class="seller-voucher-table-wrap"><table class="seller-voucher-table"><thead><tr><th>Voucher</th><th>Mức ưu đãi</th><th>Đã thu thập</th><th>Thời hạn</th><th>Trạng thái</th><th></th></tr></thead><tbody>${filtered.map(voucher => {
        const discount = voucher.discountType === "percent"
            ? `Giảm ${voucher.discountValue}%${Number(voucher.maxDiscount) ? `, tối đa ${money(voucher.maxDiscount)}` : ""}`
            : `Giảm ${money(voucher.discountValue)}`;
        const claimed = Number(voucher.claimedCount || 0);
        const quota = Number(voucher.quantity || 0);
        const paused = !voucher.active;
        return `<tr>
          <td><strong>${escapeHtml(voucher.title)}</strong><span class="voucher-code-tag">${escapeHtml(voucher.code)}</span><small>Đơn tối thiểu ${money(voucher.minOrder)}</small></td>
          <td>${discount}<small>${escapeHtml(voucher.description || "")}</small></td>
          <td><strong>${claimed.toLocaleString("vi-VN")} / ${quota.toLocaleString("vi-VN")}</strong><div class="voucher-usage-track"><i style="width:${quota ? Math.min(100, claimed / quota * 100) : 0}%"></i></div></td>
          <td>${escapeHtml(voucher.startDate)}<small>đến ${escapeHtml(voucher.endDate)}</small></td>
          <td><span class="voucher-status-pill ${escapeHtml(getVoucherState(voucher))}">${statusLabel(voucher)}</span></td>
          <td><button class="voucher-action-btn" type="button" data-toggle-voucher="${escapeHtml(voucher.id)}">${paused ? "Bật lại" : "Tạm dừng"}</button></td>
        </tr>`;
    }).join("")}</tbody></table></div>`;
}

function openModal() {
    errorBox.hidden = true;
    modal.hidden = false;
    document.body.classList.add("voucher-modal-open");
    form.elements.startDate.value = dateInput(today);
    const end = new Date(today);
    end.setDate(end.getDate() + 30);
    form.elements.endDate.value = dateInput(end);
    form.elements.maxDiscount.disabled = form.elements.discountType.value !== "percent";
    form.elements.title.focus();
}

function closeModal() {
    modal.hidden = true;
    document.body.classList.remove("voucher-modal-open");
    errorBox.hidden = true;
}

document.getElementById("open-voucher-form").addEventListener("click", openModal);
list.addEventListener("click", event => {
    if (event.target.closest("[data-open-form]")) return openModal();
    const button = event.target.closest("[data-toggle-voucher]");
    if (!button) return;
    const voucher = sellerVouchers().find(item => item.id === button.dataset.toggleVoucher);
    if (!voucher) return;
    try {
        updateSellerVoucher(voucher.id, { active: !voucher.active });
        render();
    } catch (error) {
        window.alert(error.message);
    }
});
document.getElementById("close-voucher-form").addEventListener("click", closeModal);
document.getElementById("cancel-voucher-form").addEventListener("click", closeModal);
modal.addEventListener("click", event => { if (event.target === modal) closeModal(); });
search.addEventListener("input", render);
statusFilter.addEventListener("change", render);
form.elements.discountType.addEventListener("change", () => {
    form.elements.maxDiscount.disabled = form.elements.discountType.value !== "percent";
});
form.addEventListener("submit", event => {
    event.preventDefault();
    errorBox.hidden = true;
    try {
        createSellerVoucher(Object.fromEntries(new FormData(form).entries()));
        form.reset();
        closeModal();
        render();
    } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
    }
});

render();
