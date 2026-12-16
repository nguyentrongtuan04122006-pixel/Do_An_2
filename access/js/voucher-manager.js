import { cancelSellerVoucher, createSellerVoucher, getCurrentSeller, getVouchers, getVoucherState, updateSellerVoucher } from "./voucher.js";

const list = document.getElementById("seller-voucher-list"); //	Khu vực hiển thị danh sách voucher
const modal = document.getElementById("voucher-modal"); //Hộp thoại tạo/sửa voucher
const form = document.getElementById("seller-voucher-form");//Biểu mẫu nhập thông tin voucher
const search = document.getElementById("voucher-search");
const statusFilter = document.getElementById("voucher-status-filter"); //Bộ lọc trạng thái voucher
const errorBox = document.getElementById("voucher-form-error");
const searchForm = document.getElementById("voucher-search-form"); //	Form tìm kiếm
const clearSearch = document.getElementById("clear-voucher-search");//Nút xóa tìm kiếm
const notice = document.getElementById("voucher-manager-notice");
const saveButton = document.getElementById("save-voucher-form");
let editingVoucherId = null; //Lưu ID voucher đang được chỉnh sửa.
let returnFocus = null; //Lưu phần tử đang được chọn trước khi mở hộp thoại.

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
    return sellerId ? getVouchers().filter(voucher => voucher.scope === "shop" && String(voucher.sellerId || "") === sellerId) : [];
}
//chuyển trạng thái voucher sang tiếng việt
function statusLabel(voucher) {
    return ({ available: "Đang hoạt động", upcoming: "Sắp diễn ra", expired: "Đã hết hạn", "sold-out": "Đã phát hết", inactive: "Đã tạm dừng", cancelled: "Đã hủy" })[getVoucherState(voucher)] || "Không khả dụng";
}

function notify(message, isError = false) {
    notice.textContent = message;
    notice.classList.toggle("is-error", isError);
    notice.hidden = false;
}

function normalizeSearch(value) {
    return String(value ?? "").toLocaleLowerCase("vi-VN")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
        .trim().replace(/\s+/g, " ");
}

function render() {
    const vouchers = sellerVouchers();
    const activeCount = vouchers.filter(voucher => getVoucherState(voucher) === "available").length;
    //tổng lượt phát hàng tất cả voucher 
    const issuedCount = vouchers.reduce((sum, voucher) => sum + Number(voucher.quantity || 0), 0);
    //tổng lượt đã thu thập
    const collectedCount = vouchers.reduce((sum, voucher) => sum + Number(voucher.claimedCount || 0), 0);
    document.getElementById("voucher-manager-stats").innerHTML = `
      <article><span>Voucher đang chạy</span><strong>${activeCount}</strong></article>
      <article><span>Tổng lượt phát hành</span><strong>${issuedCount.toLocaleString("vi-VN")}</strong></article>
      <article><span>Đã được thu thập</span><strong>${collectedCount.toLocaleString("vi-VN")}</strong></article>`;

    const terms = normalizeSearch(search.value).split(" ").filter(Boolean);
    // lấy trạng thái lọc
    const state = statusFilter.value;
    const filtered = vouchers.filter(voucher => {
        //những thông tin đc phép tìm kiếm
        const fields = [voucher.code, voucher.title, voucher.description].map(normalizeSearch);
        // tất cả từ khóa phải đc tìm thấy từ 1 trong các thông tin đc phép tìm kiếm
        const matchesText = terms.every(term => fields.some(field => field.includes(term)));
        const matchesState = state === "all" || getVoucherState(voucher) === state;
        return matchesText && matchesState;
    }).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    //nếu ô tìm kiếm rỗng và trạng thái là all thì vô hiệu hóa
    clearSearch.disabled = !search.value && state === "all";
    document.getElementById("voucher-result-count").textContent = `Hiển thị ${filtered.length.toLocaleString("vi-VN")} / ${vouchers.length.toLocaleString("vi-VN")} voucher`;
    document.getElementById("open-voucher-form").disabled = !getCurrentSeller();

    if (!getCurrentSeller()) {
        list.innerHTML = `<div class="voucher-manager-empty"><span class="material-symbols-outlined" aria-hidden="true">storefront</span><h2>Đăng nhập người bán để quản lý voucher</h2><a href="seller_login.html">Đến trang đăng nhập</a></div>`;
        return;
    }
    if (!filtered.length) {
        list.innerHTML = vouchers.length
            ? `<div class="voucher-manager-empty"><span class="material-symbols-outlined" aria-hidden="true">search_off</span><h2>Không tìm thấy voucher phù hợp</h2><p>Thử từ khóa khác hoặc xóa bộ lọc để xem tất cả voucher.</p><button class="voucher-secondary-btn mt-3" type="button" data-clear-search>Xóa bộ lọc</button></div>`
            : `<div class="voucher-manager-empty"><span class="material-symbols-outlined" aria-hidden="true">confirmation_number</span><h2>Shop chưa có voucher nào</h2><p>Tạo mã ưu đãi để khách hàng có thể thu thập và dùng khi thanh toán.</p><button class="voucher-primary-btn mt-3" type="button" data-open-form>Tạo voucher đầu tiên</button></div>`;
        return;
    }

    list.innerHTML = `<div class="seller-voucher-table-wrap"><table class="seller-voucher-table seller-table"><thead><tr><th>Voucher</th><th>Mức ưu đãi</th><th>Đã thu thập</th><th>Thời hạn</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${filtered.map(voucher => {
        const discount = voucher.discountType === "percent"
            ? `Giảm ${Number(voucher.discountValue)}%${Number(voucher.maxDiscount) ? `, tối đa ${money(voucher.maxDiscount)}` : ""}`
            : `Giảm ${money(voucher.discountValue)}`;
        const claimed = Number(voucher.claimedCount || 0);
        const quota = Number(voucher.quantity || 0);
        const paused = !voucher.active;
        const cancelled = getVoucherState(voucher) === "cancelled";
        return `<tr>
          <td><strong>${escapeHtml(voucher.title)}</strong><span class="voucher-code-tag">${escapeHtml(voucher.code)}</span><small>Đơn tối thiểu ${money(voucher.minOrder)}</small></td>
          <td>${discount}<small>${escapeHtml(voucher.description || "")}</small></td>
          <td><strong>${claimed.toLocaleString("vi-VN")} / ${quota.toLocaleString("vi-VN")}</strong><div class="voucher-usage-track"><i style="width:${quota ? Math.min(100, claimed / quota * 100) : 0}%"></i></div></td>
          <td>${escapeHtml(voucher.startDate)}<small>đến ${escapeHtml(voucher.endDate)}</small></td>
          <td><span class="voucher-status-pill ${escapeHtml(getVoucherState(voucher))}">${statusLabel(voucher)}</span></td>
          <td>${cancelled ? '<span class="text-secondary">Đã hủy</span>' : `<div class="voucher-row-actions">
            <button class="seller-button voucher-action-btn" type="button" data-edit-voucher="${escapeHtml(voucher.id)}" aria-label="Sửa voucher ${escapeHtml(voucher.code)}">Sửa</button>
            <button class="seller-button voucher-action-btn" type="button" data-toggle-voucher="${escapeHtml(voucher.id)}" aria-label="${paused ? "Bật lại" : "Tạm dừng"} voucher ${escapeHtml(voucher.code)}">${paused ? "Bật lại" : "Tạm dừng"}</button>
            <button class="seller-button voucher-action-btn voucher-action-danger" type="button" data-cancel-voucher="${escapeHtml(voucher.id)}" aria-label="Hủy voucher ${escapeHtml(voucher.code)}">Hủy</button>
          </div>`}</td>
        </tr>`;
    }).join("")}</tbody></table></div>`;
}
//điều chỉnh các ô nhập liệu dựa trên loại giảm giá mà người bán chọn.
function updateDiscountControls() {
    const percent = form.elements.discountType.value === "percent";
    form.elements.maxDiscount.disabled = !percent;
    form.elements.discountValue.max = percent ? "100" : String(Number.MAX_SAFE_INTEGER);
}
//hàm mở biểu mẫu tạo mới hoặc chỉnh sửa voucher.
function openModal(voucherId = null) {
    const voucher = voucherId === null ? null : sellerVouchers().find(item => item.id === voucherId);
    if (voucherId !== null && (!voucher || getVoucherState(voucher) === "cancelled")) {
        return notify("Voucher không còn khả dụng để chỉnh sửa. Vui lòng tra cứu lại.", true);
    }
    editingVoucherId = voucher ? voucher.id : null;
    //Lưu phần tử HTML đang được chọn trước khi mở modal.
    returnFocus = document.activeElement;
    form.reset();
    saveButton.disabled = false;
    errorBox.hidden = true;
    document.getElementById("voucher-form-title").textContent = voucher ? "Sửa voucher" : "Tạo voucher mới";
    document.getElementById("voucher-form-description").textContent = voucher
        ? "Cập nhật thông tin và điều kiện áp dụng của voucher."
        : "Voucher sẽ xuất hiện trong kho để khách hàng thu thập.";
    saveButton.textContent = voucher ? "Lưu thay đổi" : "Lưu voucher";
    const claimed = Number(voucher?.claimedCount || 0);
      // thiết lập gtri nhỏ nhất đc phép nhập vào ô số lượng phát hành
    form.elements.quantity.min = Math.max(1, claimed);
  
    const quantityHelp = document.getElementById("voucher-quantity-help");
    quantityHelp.hidden = !voucher;
    quantityHelp.textContent = voucher ? `Đã thu thập ${claimed.toLocaleString("vi-VN")} lượt. Số lượt phát hành không được thấp hơn số này.` : "";
    if (voucher) {
        //Nó duyệt qua danh sách tên các trường trong form và lấy dữ liệu tương ứng từ voucher để đưa vào ô nhập.
        ["title", "code", "discountType", "discountValue", "minOrder", "maxDiscount", "quantity", "startDate", "endDate", "description"].forEach(name => {
            form.elements[name].value = voucher[name] ?? "";
        });
    } else {
        //tạo mới
        const today = new Date();
        form.elements.startDate.value = dateInput(today);
        const end = new Date(today);
        end.setDate(end.getDate() + 30);
        form.elements.endDate.value = dateInput(end);
    }
    updateDiscountControls();
    //hiển thị hộp thoại
    modal.hidden = false;
    document.body.classList.add("voucher-modal-open");
    document.querySelector(".seller-layout").inert = true;
    document.getElementById("sellerHeader").inert = true;
    form.elements.title.focus();
}

function closeModal() {
    modal.hidden = true;
    document.body.classList.remove("voucher-modal-open");
    document.querySelector(".seller-layout").inert = false;
    document.getElementById("sellerHeader").inert = false;
    errorBox.hidden = true;
    editingVoucherId = null;
    if (returnFocus?.isConnected) returnFocus.focus();
    else document.getElementById("open-voucher-form").focus();
}

function resetSearch() {
    search.value = "";
    statusFilter.value = "all";
    render();
    search.focus();
}

document.getElementById("open-voucher-form").addEventListener("click", () => openModal());
list.addEventListener("click", event => {
    if (event.target.closest("[data-open-form]")) return openModal();
    if (event.target.closest("[data-clear-search]")) return resetSearch();
    //xác định nút thao tác vs voucher
    const button = event.target.closest("[data-edit-voucher], [data-toggle-voucher], [data-cancel-voucher]");
    if (!button) return;
    try {
        const id = button.dataset.editVoucher ?? button.dataset.toggleVoucher ?? button.dataset.cancelVoucher;
        const voucher = sellerVouchers().find(item => item.id === id);
        if (!voucher) throw new Error("Không tìm thấy voucher thuộc gian hàng của bạn.");
        //ktra nút có chứa thuộc tính đc chỉ định ko
        if (button.hasAttribute("data-edit-voucher")) return openModal(voucher.id);
        if (button.hasAttribute("data-cancel-voucher")) {
            if (!window.confirm(`Hủy voucher ${voucher.code}? Khách hàng sẽ không thể thu thập hoặc sử dụng mã này. Voucher đã hủy không thể bật lại.`)) return;
            cancelSellerVoucher(voucher.id);
            notify(`Đã hủy voucher ${voucher.code}.`);
        } else {
            updateSellerVoucher(voucher.id, { active: !voucher.active });
            notify(voucher.active ? `Đã tạm dừng voucher ${voucher.code}.` : `Đã bật lại voucher ${voucher.code}.`);
        }
        render();
    } catch (error) {
        notify(error.message, true);
    }
});
document.getElementById("close-voucher-form").addEventListener("click", closeModal);
document.getElementById("cancel-voucher-form").addEventListener("click", closeModal);
modal.addEventListener("click", event => { if (event.target === modal) closeModal(); });
search.addEventListener("input", render);
statusFilter.addEventListener("change", render);
searchForm.addEventListener("submit", event => {
    event.preventDefault();
    render();
});
searchForm.addEventListener("reset", event => {
    event.preventDefault();
    resetSearch();
});
document.addEventListener("keydown", event => {
    if (modal.hidden) return;
    if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
    }
    if (event.key === "Tab") {
        const controls = [...modal.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)")];
        const first = controls[0];
        const last = controls[controls.length - 1];
        //hấn Shift + Tab khi đang ở phần tử đầu tiên thì chuyển con trỏ về phần tử cuối cùng.
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
            //Tab khi đang ở phần tử cuối cùng thì chuyển con trỏ về phần tử đầu tiên.
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }
});
form.elements.discountType.addEventListener("change", updateDiscountControls);
form.addEventListener("submit", event => {
    event.preventDefault();
    if (saveButton.disabled) return;
    saveButton.disabled = true;
    errorBox.hidden = true;
    try {
        //lấy dữ liệu theo từng cặp và giá trị r chuyển về ob
        const data = Object.fromEntries(new FormData(form).entries());
        //xác định tạo mới hay sửa
        const editing = editingVoucherId !== null;
        const voucher = editing ? updateSellerVoucher(editingVoucherId, data) : createSellerVoucher(data);
        render();
        closeModal();
        notify(editing ? `Đã cập nhật voucher ${voucher.code}.` : `Đã tạo voucher ${voucher.code}.`);
    } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
        errorBox.scrollIntoView({ block: "nearest" });
    } finally {
        saveButton.disabled = false;
    }
});
window.addEventListener("storage", event => {
    if (event.key === null || ["nova_vouchers", "currentSeller"].includes(event.key)) render();
});

render();
