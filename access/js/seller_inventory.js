import { getProductList, escapeProductHtml, isValidProductImage } from "./product.js";
import { getShopList } from "./seller.js";

const LOW_STOCK_THRESHOLD = 10;
const formatCount = value => value.toLocaleString("vi-VN");

function normalizedId(value) {
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    return typeof value === "string" ? value.trim() : "";
}

function readInventorySeller() {
    let raw;
    try {
        raw = localStorage.getItem("currentSeller");
    } catch {
        throw new Error("Không thể đọc phiên đăng nhập. Vui lòng cho phép trình duyệt truy cập bộ nhớ rồi tải lại.");
    }
    if (!raw) throw new Error("Vui lòng đăng nhập tài khoản người bán để xem cảnh báo tồn kho.");

    let seller;
    try {
        seller = JSON.parse(raw);
    } catch {
        throw new Error("Phiên đăng nhập người bán không hợp lệ. Vui lòng đăng nhập lại.");
    }
    if (!seller || Array.isArray(seller) || !normalizedId(seller.id)) {
        throw new Error("Phiên đăng nhập người bán không hợp lệ. Vui lòng đăng nhập lại.");
    }

    let shops;
    try {
        shops = getShopList();
    } catch {
        throw new Error("Không thể đọc dữ liệu gian hàng. Vui lòng kiểm tra bộ nhớ trình duyệt rồi tải lại.");
    }
    if (!Array.isArray(shops)) throw new Error("Dữ liệu gian hàng không hợp lệ. Vui lòng kiểm tra lại.");
    if (!shops.some(shop => shop && normalizedId(shop.sellerId) === normalizedId(seller.id))) {
        throw new Error("Không tìm thấy gian hàng của tài khoản người bán đang đăng nhập.");
    }
    return seller;
}

function imagePlaceholder() {
    return '<span class="product-img d-inline-flex align-items-center justify-content-center text-secondary" role="img" aria-label="Chưa có ảnh sản phẩm"><span class="material-symbols-outlined" aria-hidden="true">image_not_supported</span></span>';
}

function renderInventoryRow(product) {
    const outOfStock = product.stock === 0;
    const image = typeof product.image === "string" ? product.image.trim() : "";
    const imageHtml = isValidProductImage(image)
        ? `<img class="product-img" src="${escapeProductHtml(image)}" alt="" loading="lazy" data-inventory-image>`
        : imagePlaceholder();
    const salesStatuses = {
        DANG_BAN: ["Đang hoạt động", "bg-success-subtle text-success"],
        DA_AN: ["Đã ẩn", "bg-secondary-subtle text-secondary"],
        CHO_DUYET: ["Chờ duyệt", "bg-warning-subtle text-warning-emphasis"],
        TAM_KHOA: ["Tạm khóa", "bg-danger-subtle text-danger"]
    };
    //Object.prototype.hasOwnProperty.call(salesStatuses, product.status) kiểm tra xem product.status có phải là key riêng của object salesStatuses hay không.
    const [salesLabel, salesClass] = Object.prototype.hasOwnProperty.call(salesStatuses, product.status)
        ? salesStatuses[product.status]
        : ["Chưa xác định", "bg-secondary-subtle text-secondary"];

    return `<tr>
        <td><div class="product-cell">
            ${imageHtml}
            <div>
                <div class="product-info-name">${escapeProductHtml(product.name || "Sản phẩm chưa có tên")}</div>
                <div class="product-info-sku">SKU: ${escapeProductHtml(product.sku || "Chưa có SKU")}</div>
            </div>
        </div></td>
        <td>${escapeProductHtml(product.category || "Chưa phân loại")}</td>
        <td><strong class="${outOfStock ? "text-danger" : "text-warning-emphasis"}">${escapeProductHtml(formatCount(product.stock))}</strong></td>
        <td>${escapeProductHtml(formatCount(LOW_STOCK_THRESHOLD - product.stock))} đơn vị</td>
        <td><span class="badge ${outOfStock ? "bg-danger-subtle text-danger" : "bg-warning-subtle text-warning-emphasis"}">${outOfStock ? "Hết hàng" : "Sắp hết hàng"}</span></td>
        <td><span class="badge ${salesClass}">${escapeProductHtml(salesLabel)}</span></td>
    </tr>`;
}

function initInventoryReport() {
    const find = id => document.getElementById(id);
    const total = find("inventoryWarningTotal");
    const lowTotal = find("inventoryLowTotal");
    const outTotal = find("inventoryOutTotal");
    const search = find("inventorySearch");
    const filter = find("inventoryStatusFilter");
    const refresh = find("refreshInventory");
    const summary = find("inventoryResultCount");
    const tableBody = find("inventoryReportBody");
    const errorNotice = find("inventoryReportError");
    if (![total, lowTotal, outTotal, search, filter, refresh, summary, tableBody, errorNotice].every(Boolean)) return;

    let warningProducts = [];
    let failed = false;

    function showEmpty(message) {
        tableBody.innerHTML = `<tr><td colspan="6" class="text-center text-secondary py-4">${escapeProductHtml(message)}</td></tr>`;
    }

    function renderInventory() {
        if (failed) return;
        const term = search.value.trim().toLocaleLowerCase("vi-VN");
        const visibleProducts = warningProducts.filter(product => {
            let matchesStatus = true;
            if (filter.value === "out") {
                matchesStatus = product.stock === 0;
            } else if (filter.value === "low") {
                matchesStatus = product.stock > 0;
            }
            const matchesSearch = [product.name, product.sku, product.category]
                .some(value => String(value ?? "").toLocaleLowerCase("vi-VN").includes(term));
            return matchesStatus && matchesSearch;
        });
        summary.textContent = `Hiển thị ${formatCount(visibleProducts.length)} / ${formatCount(warningProducts.length)} sản phẩm cần bổ sung tồn kho.`;
        if (!visibleProducts.length) {
            showEmpty(warningProducts.length
                ? "Không có sản phẩm phù hợp với từ khóa hoặc bộ lọc đã chọn."
                : "Không có sản phẩm nào cần cảnh báo tồn kho (dưới 10 đơn vị).");
            return;
        }
        tableBody.innerHTML = visibleProducts.map(renderInventoryRow).join("");
        tableBody.querySelectorAll("img[data-inventory-image]").forEach(image => {
            function replaceBrokenImage() {
                //Chèn ảnh thay thế ngay sau ảnh bị lỗi
                image.insertAdjacentHTML("afterend", imagePlaceholder());
                image.remove();
            }
            image.addEventListener("error", replaceBrokenImage, { once: true });
            //ảnh tải xong nhưng width = 0 thì lỗi
            if (image.complete && image.naturalWidth === 0) replaceBrokenImage();
        });
    }

    function loadInventory() {
        try {
            const seller = readInventorySeller();
            const products = getProductList();
            if (!Array.isArray(products)) throw new Error("Dữ liệu sản phẩm không hợp lệ. Vui lòng kiểm tra lại.");
            warningProducts = [];

            for (const product of products) {
                // Kiểm tra sản phẩm có tồn tại không
                if (!product) continue;

                // Kiểm tra sản phẩm thuộc người bán hiện tại
                if (normalizedId(product.sellerId) !== normalizedId(seller.id)) continue;

                // Kiểm tra tồn kho có phải số hoặc chuỗi có nội dung không
                if (typeof product.stock !== "number" &&
                    (typeof product.stock !== "string" || product.stock.trim() === "")) {
                    continue;
                }

                // Chuyển tồn kho thành kiểu số
                const stock = Number(product.stock);
                // Kiểm tra số lượng tồn kho hợp lệ
                if (!Number.isFinite(stock) || !Number.isInteger(stock) ||
                    stock < 0 || stock >= LOW_STOCK_THRESHOLD) {
                    continue;
                }
                // Thêm sản phẩm vào danh sách cảnh báo
                warningProducts.push({
                    ...product,
                    stock: stock
                });
            }
            // Sắp xếp tồn kho từ thấp đến cao
            warningProducts.sort((a, b) => {
                if (a.stock !== b.stock) {
                    return a.stock - b.stock;
                }
                return String(a.name ?? "").localeCompare(String(b.name ?? ""), "vi");
            });
            total.textContent = formatCount(warningProducts.length);//tổng số sp cảnh báo
            //số sp sắp hết
            lowTotal.textContent = formatCount(warningProducts.filter(product => product.stock > 0).length);
            //số sp hết
            outTotal.textContent = formatCount(warningProducts.filter(product => product.stock === 0).length);
            errorNotice.textContent = "";
            errorNotice.hidden = true;
            failed = false;
            renderInventory();
        } catch (error) {
            warningProducts = [];
            failed = true;
            total.textContent = "0";
            lowTotal.textContent = "0";
            outTotal.textContent = "0";
            summary.textContent = "Chưa tải được dữ liệu tồn kho.";
            errorNotice.textContent = error instanceof Error ? error.message : "Không thể tải cảnh báo tồn kho. Vui lòng thử lại.";
            errorNotice.hidden = false;
            showEmpty("Không thể hiển thị dữ liệu tồn kho. Vui lòng kiểm tra thông báo và tải lại.");
        }
    }

    search.addEventListener("input", renderInventory);
    filter.addEventListener("change", renderInventory);
    refresh.addEventListener("click", loadInventory);
    window.addEventListener("storage", event => {
        if (event.key === null || ["productList", "currentSeller", "shopList"].includes(event.key)) loadInventory();
    });
    loadInventory();
}

if (document.getElementById("viewInventory")) initInventoryReport();
