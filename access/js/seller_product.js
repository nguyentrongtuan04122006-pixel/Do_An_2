
import { getProductList, saveProductList, getProductSku, isValidProductImage, isValidProductVideo, escapeProductHtml } from "./product.js";
import { getShopList } from "./seller.js";
import { getVariantKey } from "./inventory.js";

// Lưu thông tin người bán và sản phẩm
let seller;
let shop;
let products = [];
let openedProduct = null;
let variantStockDraft = new Map();
let originalVariantStocks = new Map();
let hasVariantStocks = false;
let optionSequence = 0;
let displayedCombinations = [];
let specSequence = 0;

// Lấy phần tử HTML theo ID
const $ = id => document.getElementById(id);
const LOW_STOCK_THRESHOLD = 10;
const MAX_PRODUCT_SPECS = 30;
const MAX_PRODUCT_IMAGES = 9;
const automaticSpecLabels = new Set(["danh mục", "kho hàng", "gửi từ"]);
const lowStockOnly = new URLSearchParams(window.location.search).get("status") === "canh_bao_kho";


function createSpecRow(spec = {}) {
    const row = document.createElement("div");
    row.className = "product-spec-row";
    const rowId = ++specSequence;
    row.innerHTML = `
        <div class="product-spec-field">
            <label class="form-label small" for="productSpecLabel${rowId}">Tên thông số</label>
            <input type="text" class="form-control product-spec-label" id="productSpecLabel${rowId}"
                value="${escapeProductHtml(spec.label || "")}" maxlength="100" placeholder="Ví dụ: Chất liệu">
        </div>
        <div class="product-spec-field">
            <label class="form-label small" for="productSpecValue${rowId}">Giá trị</label>
            <input type="text" class="form-control product-spec-value" id="productSpecValue${rowId}"
                value="${escapeProductHtml(spec.value ?? "")}" maxlength="1000" placeholder="Ví dụ: Nhôm">
        </div>
        <button type="button" class="btn btn-sm btn-outline-danger" data-remove-product-spec
            aria-label="Xóa thông số">Xóa</button>
    `;
    return row;
}


function updateSpecControls() {
    $("btnAddProductSpec").disabled = $("productSpecInputs").children.length >= MAX_PRODUCT_SPECS;
}


function renderSpecInputs(specs) {
    const list = $("productSpecInputs");
    list.replaceChildren();
    const savedSpecs = Array.isArray(specs) ? specs.flatMap(spec => {
        if (!spec || typeof spec.label !== "string") return [];
        const value = typeof spec.value === "string" ? spec.value :
            typeof spec.value === "number" && Number.isFinite(spec.value) ? String(spec.value) : "";
        const normalizedLabel = spec.label.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi-VN");
        if (!normalizedLabel || !value.trim() || automaticSpecLabels.has(normalizedLabel)) return [];
        return [{ label: spec.label, value }];
    }) : [];
    (savedSpecs.length ? savedSpecs : [{}]).forEach(spec => list.append(createSpecRow(spec)));
    updateSpecControls();
}


function collectProductSpecs() {
    const rows = [...$("productSpecInputs").children];
    if (rows.length > MAX_PRODUCT_SPECS) throw new Error("Mỗi sản phẩm có tối đa 30 thông số. Vui lòng xóa bớt dòng.");
    const labels = new Set();
    const specs = [];
    rows.forEach(row => {
        const label = row.querySelector(".product-spec-label").value.trim();
        const value = row.querySelector(".product-spec-value").value.trim();
        if (!label && !value) return;
        if (!label || !value) throw new Error("Vui lòng nhập cả tên thông số và giá trị hoặc xóa dòng chưa hoàn tất.");
        if (label.length > 100 || value.length > 1000) throw new Error("Tên thông số tối đa 100 ký tự, giá trị tối đa 1000 ký tự.");
        const normalizedLabel = label.replace(/\s+/g, " ").toLocaleLowerCase("vi-VN");
        if (automaticSpecLabels.has(normalizedLabel)) throw new Error("Danh mục, Kho hàng và Gửi từ được cập nhật tự động, không cần nhập lại.");
        if (labels.has(normalizedLabel)) throw new Error("Tên thông số bị trùng. Vui lòng kiểm tra lại.");
        labels.add(normalizedLabel);
        specs.push({ label, value });
    });
    return specs;
}


function collectProductImages(image) {
    const additionalImages = $("productImages").value.split(/\r?\n/)
        .map(value => value.trim()).filter(Boolean);
    const images = [...new Set([image, ...additionalImages])];
    if (images.length > MAX_PRODUCT_IMAGES) {
        throw new Error("Mỗi sản phẩm có tối đa 8 ảnh bổ sung ngoài ảnh đại diện. Vui lòng xóa bớt ảnh.");
    }
    images.forEach((url, index) => {
        if (url.length > 2000 || !isValidProductImage(url)) {
            throw new Error(index === 0
                ? "Đường dẫn ảnh đại diện không hợp lệ."
                : `Đường dẫn ảnh bổ sung thứ ${index} không hợp lệ. Nhập URL HTTP/HTTPS hoặc đường dẫn ../access/picture/.`);
        }
    });
    return images;
}


// TẠO MỘT DÒNG PHÂN LOẠI
function createVariantRow(group, option = {}) {
    const row = document.createElement("div");
    row.className = "variant-row row g-2 align-items-end";
    row.dataset.variantRow = "true";
    row.dataset.optionValue = String(option.value ?? `${group}-${Date.now()}-${++optionSequence}`);

    row.innerHTML = `
        <div class="${group === "color" ? "col" : "col-10"}">
            <label class="form-label small">
                ${group === "color" ? "Tên màu" : "Tên phiên bản"}
            </label>
            <input type="text" class="form-control variant-name"
                value="${escapeProductHtml(option.name || "")}" maxlength="100" required>
        </div>

        ${group === "color" ? `
            <div class="col-5">
                <label class="form-label small">Ảnh màu</label>
                <input type="text" class="form-control variant-image"
                    value="${escapeProductHtml(option.image || "")}" maxlength="2000">
            </div>
        ` : ""}

        <div class="col-auto">
            <button type="button" class="btn btn-danger btn-sm"
                data-remove-variant="true">Xóa</button>
        </div>
    `;

    return row;
}


// HIỂN THỊ CÁC PHÂN LOẠI
function renderVariantInputs(options = {}) {
    ["color", "type"].forEach(group => {
        const container = document.querySelector(
            `[data-variant-group="${group}"]`
        );

        container.innerHTML = "";

        (options[group] || []).forEach(option => {
            container.append(createVariantRow(group, option));
        });
    });
}


// LẤY DANH SÁCH PHÂN LOẠI
function collectVariantOptions(validate = false) {
    const options = {};

    ["color", "type"].forEach(group => {
        const rows = document.querySelectorAll(
            `[data-variant-group="${group}"] .variant-row`
        );

        const list = [];
        const names = new Set();
        const values = new Set();

        rows.forEach(row => {
            const name = row.querySelector(".variant-name").value.trim();

            if (!name) {
                if (validate) throw new Error("Vui lòng nhập tên cho từng màu sắc / phiên bản hoặc xóa dòng trống.");
                return;
            }

            const normalizedName = name.replace(/\s+/g, " ").toLocaleLowerCase("vi-VN");
            const value = row.dataset.optionValue;
            if (validate && (names.has(normalizedName) || values.has(value))) {
                throw new Error("Tên màu sắc hoặc phiên bản bị trùng. Vui lòng kiểm tra lại.");
            }
            names.add(normalizedName);
            values.add(value);

            const option = {
                name: name,
                value
            };

            if (group === "color") {
                const image = row.querySelector(".variant-image").value.trim();

                if (validate && image && !isValidProductImage(image)) {
                    throw new Error("Đường dẫn ảnh màu không hợp lệ.");
                }
                if (image) option.image = image;
            }

            list.push(option);
        });

        if (list.length > 0) {
            options[group] = list;
        }
    });

    return options;
}


function rememberVariantStocks() {
    document.querySelectorAll(".variant-stock-input").forEach(input => {
        variantStockDraft.set(input.dataset.variantKey, input.value);
    });
}


function getVariantCombinations(options) {
    if (!options.color?.length && !options.type?.length) return [];
    const colors = options.color?.length ? options.color : [{ value: "", name: "" }];
    const types = options.type?.length ? options.type : [{ value: "", name: "" }];
    return colors.flatMap(color => types.map(type => ({
        id: getVariantKey(color.value, type.value),
        color: color.value,
        type: type.value,
        name: [color.name, type.name].filter(Boolean).join(" / ")
    })));
}


function updateStockTotal() {
    const inputs = [...document.querySelectorAll(".variant-stock-input")];
    if (!inputs.length) return;
    const total = inputs.reduce((sum, input) => sum + (Number(input.value) || 0), 0);
    $("productStock").value = total;
}


function renderStockInputs() {
    rememberVariantStocks();
    const options = collectVariantOptions();
    const combinations = getVariantCombinations(options);
    const list = $("productVariantStocks");
    $("variantStockSection").hidden = combinations.length === 0;
    $("productStock").readOnly = combinations.length > 0;
    $("productStockHelp").textContent = combinations.length
        ? "Tổng tồn kho được cộng từ các biến thể bên dưới."
        : "Nhập số lượng sản phẩm có sẵn.";

    if (!combinations.length) {
        list.replaceChildren();
        hasVariantStocks = false;
        displayedCombinations = [];
        return;
    }

    // Thêm hoặc bỏ cả một nhóm phân loại: chuyển số lượng sang tổ hợp mới,
    // giữ nguyên tổng của các tổ hợp còn tương ứng.
    const groupChanged = displayedCombinations.length > 0 && ["color", "type"].some(group =>
        Boolean(displayedCombinations[0][group]) !== Boolean(combinations[0][group])
    );
    if (groupChanged) {
        const redistributed = new Map(combinations.map(item => [item.id, 0]));
        displayedCombinations.forEach(previous => {
            const candidates = combinations.filter(item => ["color", "type"].every(group =>
                !previous[group] || !item[group] || previous[group] === item[group]
            ));
            const stock = Number(variantStockDraft.get(previous.id));
            if (!candidates.length || !Number.isSafeInteger(stock) || stock < 0) return;
            candidates.forEach((item, index) => {
                redistributed.set(item.id, redistributed.get(item.id) + Math.floor(stock / candidates.length) + (index < stock % candidates.length ? 1 : 0));
            });
        });
        redistributed.forEach((stock, key) => variantStockDraft.set(key, String(stock)));
    }

    // Khi tạo phân loại đầu tiên, phân bổ số lượng đang có để giữ nguyên tổng kho.
    if (!hasVariantStocks && !combinations.some(item => variantStockDraft.has(item.id))) {
        const stock = Math.max(0, Math.floor(Number($("productStock").value) || 0));
        combinations.forEach((item, index) => {
            variantStockDraft.set(item.id, String(Math.floor(stock / combinations.length) + (index < stock % combinations.length ? 1 : 0)));
        });
    }
    hasVariantStocks = true;
    displayedCombinations = combinations;

    list.innerHTML = combinations.map((item, index) => `
        <div class="variant-stock-row">
            <label class="variant-stock-label" for="variantStock${index}">${escapeProductHtml(item.name)}</label>
            <input type="number" class="form-control variant-stock-input" id="variantStock${index}"
                data-variant-key="${escapeProductHtml(item.id)}"
                value="${escapeProductHtml(variantStockDraft.get(item.id) ?? "0")}" min="0" step="1"
                max="9007199254740991" inputmode="numeric" required>
        </div>
    `).join("");
    updateStockTotal();
}


function collectVariantStocks(options, latestProduct) {
    rememberVariantStocks();
    const latestStocks = new Map((latestProduct?.variants || []).map(item => [item.id, item.stock]));
    const combinations = getVariantCombinations(options);
    const structureChanged = combinations.length !== originalVariantStocks.size || combinations.some(item => !originalVariantStocks.has(item.id));
    if (latestProduct && structureChanged && (latestProduct.stock !== openedProduct.stock ||
        [...originalVariantStocks].some(([id, stock]) => latestStocks.get(id) !== stock))) {
        throw new Error("Tồn kho vừa thay đổi. Vui lòng đóng và mở lại sản phẩm trước khi đổi các nhóm phân loại.");
    }
    return combinations.map(({ id, color, type }) => {
        const raw = variantStockDraft.get(id);
        let stock = Number(raw);
        if (raw === undefined || raw.trim() === "" || !Number.isSafeInteger(stock) || stock < 0) {
            throw new Error("Tồn kho từng biến thể phải là số nguyên từ 0 trở lên.");
        }
        const original = originalVariantStocks.get(id);
        const latest = latestStocks.get(id);
        if (original !== undefined && latest !== original) {
            if (stock !== original || latest === undefined) {
                throw new Error("Tồn kho vừa thay đổi do có đơn mua hoặc cập nhật khác. Vui lòng đóng và mở lại sản phẩm trước khi sửa kho.");
            }
            stock = latest;
        }
        return { id, color, type, stock };
    });
}


function showFormError(message) {
    $("productFormError").textContent = message;
    $("productFormError").hidden = false;
    $("productFormError").scrollIntoView({ block: "nearest" });
}


// HIỂN THỊ THÔNG BÁO
function notify(message, type = "success") {
    const notice = $("productNotice");

    notice.textContent = message;
    notice.className = `alert alert-${type} py-2 small`;
    notice.hidden = false;
}


// LẤY THÔNG TIN NGƯỜI BÁN
function getSellerContext() {
    const data = sessionStorage.getItem("currentSeller")
        || localStorage.getItem("currentSeller");

    if (!data) {
        throw new Error("Vui lòng đăng nhập.");
    }

    const currentSeller = JSON.parse(data);

    const currentShop = getShopList().find(
        item => item.sellerId == currentSeller.id
    );

    if (!currentShop) {
        throw new Error("Không tìm thấy gian hàng.");
    }

    return {
        seller: currentSeller,
        shop: currentShop
    };
}


// KIỂM TRA SẢN PHẨM CỦA NGƯỜI BÁN
function isMyProduct(product) {
    return product.sellerId == seller.id;
}


// LẤY SẢN PHẨM CỦA GIAN HÀNG
function getMyProducts() {
    return products.filter(isMyProduct);
}


function isLowStock(product) {
    return Number(product.stock) < LOW_STOCK_THRESHOLD;
}


function normalizeProductSearch(value) {
    return String(value ?? "").toLocaleLowerCase("vi-VN")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
        .trim().replace(/\s+/g, " ");
}


// HIỂN THỊ DANH SÁCH SẢN PHẨM
function renderProducts() {
    const myProducts = getMyProducts();
    const lowStockProducts = myProducts.filter(isLowStock);
    const listedProducts = lowStockOnly ? lowStockProducts : myProducts;
    const searchTerms = normalizeProductSearch($("productSearch").value).split(" ").filter(Boolean);
    const visibleProducts = listedProducts.filter(product => {
        const name = normalizeProductSearch(product.name);
        return searchTerms.every(term => name.includes(term));
    });

    $("inventoryWarningCount").textContent = lowStockProducts.length;
    $("clearInventoryFilter").hidden = !lowStockOnly;
    $("btnClearProductSearch").disabled = $("productSearch").value.length === 0;
    $("productResultCount").textContent = `Hiển thị ${visibleProducts.length.toLocaleString("vi-VN")} / ${listedProducts.length.toLocaleString("vi-VN")} sản phẩm`;

    $("productTableBody").innerHTML = visibleProducts.map(product => `
        <tr${isLowStock(product) ? ' class="table-warning-soft"' : ""}>
            <td>
                <div class="nova-product-summary">
                    <img src="${product.image}" width="50" height="50" alt="">
                    <div class="nova-product-text">
                        <div class="nova-name">${product.name}</div>
                    </div>
                </div>
            </td>

            <td>${product.category}</td>

            <td>${Number(product.newPrice).toLocaleString("vi-VN")}đ</td>

            <td>
                <span class="badge fs-6 ${Number(product.stock) === 0 ? "text-bg-danger" : isLowStock(product) ? "text-bg-warning" : "bg-light text-dark"}">${Number(product.stock).toLocaleString("vi-VN")}</span>
                ${isLowStock(product) ? `<small class="d-block mt-1 ${Number(product.stock) === 0 ? "text-danger" : "text-warning-emphasis"}">${Number(product.stock) === 0 ? "Hết hàng" : "Sắp hết hàng"}</small>` : ""}
            </td>

            <td>${product.status === "DA_AN" ? "Ngừng hoạt động" : "Đang hoạt động"}</td>

            <td>
    <button class="seller-button btn btn-sm btn-primary"
        data-action="edit" data-id="${product.id}">
        Sửa
    </button>

    ${product.status === "DA_AN"
            ? `<button class="seller-button btn btn-sm btn-success"
            data-action="activate" data-id="${product.id}">
            Bán lại
           </button>`
            : `<button class="seller-button btn btn-sm btn-danger"
            data-action="deactivate" data-id="${product.id}">
            Ngừng bán
           </button>`
        }
</td>
        </tr>
    `).join("");

    if (visibleProducts.length === 0) {
        $("productTableBody").innerHTML = `
            <tr>
                <td colspan="6" class="text-center">
                    ${listedProducts.length ? "Không tìm thấy sản phẩm phù hợp. Hãy thử từ khóa khác hoặc xóa tìm kiếm." : lowStockOnly ? "Không có sản phẩm nào cần cảnh báo tồn kho." : "Chưa có sản phẩm."}
                </td>
            </tr>
        `;
    }
}


// LƯU SẢN PHẨM
function saveProducts(list, message) {
    saveProductList(list);

    products = list;

    renderProducts();
    notify(message);
}


// MỞ FORM THÊM HOẶC SỬA
function openProductForm(id = null) {
    try {
        products = getProductList();
    } catch (error) {
        return notify(error.message, "danger");
    }
    const product = products.find(item => item.id === id && isMyProduct(item));
    if (id !== null && !product) return notify("Không tìm thấy sản phẩm của gian hàng.", "danger");
    openedProduct = product || null;
    const variants = product?.variants || [];
    variantStockDraft = new Map(variants.map(item => [item.id, String(item.stock)]));
    originalVariantStocks = new Map(variants.map(item => [item.id, item.stock]));
    hasVariantStocks = variants.length > 0;
    displayedCombinations = [];
    $("productVariantStocks").replaceChildren();

    $("productForm").reset();
    $("productFormError").hidden = true;

    $("productId").value = product ? product.id : "";
    $("productName").value = product ? product.name : "";
    $("productCategory").value = product ? product.category : "";
    $("productOldPrice").value = product ? product.oldPrice : "";
    $("productNewPrice").value = product ? product.newPrice : "";
    $("productStock").value = product ? product.stock : "";
    $("productImage").value = product ? product.image : "";
    $("productImages").value = (product?.gallery?.images || [])
        .filter(image => image !== product.image).join("\n");
    $("productVideo").value = product ? product.gallery?.video || "" : "";
    $("productDescription").value = typeof product?.description === "string" ? product.description : "";
    renderSpecInputs(product?.specs);

    $("productModalTitle").textContent = product
        ? "Sửa sản phẩm"
        : "Thêm sản phẩm";

    renderVariantInputs(product ? product.options || {} : {});
    renderStockInputs();

    bootstrap.Modal.getOrCreateInstance($("productModal")).show();
}


// THÊM HOẶC CẬP NHẬT SẢN PHẨM
async function submitProduct(event) {
    event.preventDefault();
    if ($("btnSaveProduct").disabled) return;
    $("btnSaveProduct").disabled = true;
    $("productFormError").hidden = true;
    try {
        const id = $("productId").value
                ? Number($("productId").value)
                : null;

            const oldPrice = Number($("productOldPrice").value);
            const newPrice = $("productNewPrice").value
                ? Number($("productNewPrice").value)
                : oldPrice;

            let stock = Number($("productStock").value);
            const image = $("productImage").value.trim();
            const video = $("productVideo").value.trim();

            const name = $("productName").value.trim();
            const category = $("productCategory").value;
            const description = $("productDescription").value.trim();
            const specs = collectProductSpecs();

            if (description.length > 5000) throw new Error("Mô tả sản phẩm tối đa 5000 ký tự.");

            if (!name || !category) {
                throw new Error("Vui lòng nhập đầy đủ thông tin.");
            }

            if (!Number.isFinite(oldPrice) || !Number.isFinite(newPrice) || oldPrice <= 0 || newPrice <= 0 || newPrice > oldPrice ||
                $("productStock").value.trim() === "" || !Number.isSafeInteger(stock) || stock < 0) {
                throw new Error("Giá hoặc số lượng không hợp lệ. Tồn kho phải là số nguyên từ 0 trở lên.");
            }

            const images = collectProductImages(image);

            if (video && (video.length > 2000 || !isValidProductVideo(video))) {
                throw new Error("Link video không hợp lệ. Nhập URL HTTP/HTTPS hoặc đường dẫn ../access/video/.");
            }
            $("productFormError").hidden = true;

            // Đọc lại dữ liệu mới nhất trước khi lưu sản phẩm.
            products = getProductList();
            const oldProduct = products.find(item => item.id === id && isMyProduct(item));
            if (id && !oldProduct) throw new Error("Không tìm thấy sản phẩm của gian hàng.");
            if (oldProduct && JSON.stringify(oldProduct.options || {}) !== JSON.stringify(openedProduct?.options || {})) {
                throw new Error("Phân loại sản phẩm vừa thay đổi ở nơi khác. Vui lòng đóng và mở lại biểu mẫu.");
            }
            const options = collectVariantOptions(true);
            const variants = collectVariantStocks(options, oldProduct);
            if (variants.length) {
                stock = variants.reduce((sum, item) => sum + item.stock, 0);
                if (!Number.isSafeInteger(stock)) throw new Error("Tổng tồn kho vượt quá số lượng hợp lệ.");
            } else if (oldProduct && oldProduct.stock !== openedProduct.stock) {
                if (stock !== openedProduct.stock) {
                    throw new Error("Tồn kho vừa thay đổi do có đơn mua hoặc cập nhật khác. Vui lòng đóng và mở lại sản phẩm trước khi sửa kho.");
                }
                stock = oldProduct.stock;
            }

            const newId = id || (
                products.length > 0
                    ? Math.max(...products.map(item => item.id)) + 1
                    : 1
            );

            const product = {
                ...oldProduct,
                id: newId,
                sellerId: seller.id,
                shopId: shop.id,
                shopName: shop.name,
                sku: getProductSku(oldProduct || { id: newId }),
                name,
                category,
                oldPrice,
                newPrice,
                stock,
                image,
                gallery: { ...oldProduct?.gallery, images, video },
                description,
                specs,
                options,
                variants,
                status: oldProduct ? oldProduct.status : "DANG_BAN",
                sold: oldProduct ? oldProduct.sold : 0,
                rate: oldProduct ? oldProduct.rate : 0,
                isFlashSale: oldProduct ? oldProduct.isFlashSale : false
            };

            let newList;

            if (id) {
                newList = products.map(item =>
                    item.id === id ? product : item
                );
            } else {
                newList = [...products, product];
            }

            saveProducts(
                newList,
                id ? "Đã cập nhật sản phẩm." : "Đã thêm sản phẩm."
            );

        bootstrap.Modal.getOrCreateInstance($("productModal")).hide();
    } catch (error) {
        showFormError(error.message);
    } finally {
        $("btnSaveProduct").disabled = false;
    }
}


// NGỪNG BÁN SẢN PHẨM
async function deactivateProduct(id) {
    try {
        products = getProductList();
        const newList = products.map(item =>
                item.id === id && isMyProduct(item)
                    ? { ...item, status: "DA_AN" }
                    : item
            );
        saveProducts(newList, "Đã ngừng bán sản phẩm.");
    } catch (error) {
        notify(error.message, "danger");
    }
}


// KÍCH HOẠT LẠI SẢN PHẨM
async function activateProduct(id) {
    try {
        products = getProductList();
        const newList = products.map(item =>
                item.id === id && isMyProduct(item)
                    ? { ...item, status: "DANG_BAN" }
                    : item
            );

        saveProducts(newList, "Đã mở bán lại sản phẩm.");
    } catch (error) {
        notify(error.message, "danger");
    }
}


// KHỞI ĐỘNG TRANG
function init() {
    try {
        const data = getSellerContext();

        seller = data.seller;
        shop = data.shop;

        products = getProductList();

        $("btnAddProduct").disabled = false;

    } catch (error) {
        notify(error.message, "danger");
        $("btnAddProduct").disabled = true;
    }

    $("btnAddProduct").addEventListener("click", () => {
        openProductForm();
    });

    $("productSearch").addEventListener("input", renderProducts);
    $("productSearchForm").addEventListener("submit", event => {
        event.preventDefault();
        renderProducts();
    });
    $("productSearchForm").addEventListener("reset", event => {
        event.preventDefault();
        $("productSearch").value = "";
        renderProducts();
        $("productSearch").focus();
    });

    $("productForm").addEventListener("submit", submitProduct);
    $("productForm").addEventListener("input", event => {
        if (event.target.matches(".variant-name")) renderStockInputs();
        if (event.target.matches(".variant-stock-input")) updateStockTotal();
    });

    // Thêm và xóa phân loại
    $("productForm").addEventListener("click", event => {
        if (event.target.closest("[data-add-product-spec]")) {
            if ($("productSpecInputs").children.length < MAX_PRODUCT_SPECS) {
                const row = createSpecRow();
                $("productSpecInputs").append(row);
                updateSpecControls();
                row.querySelector(".product-spec-label").focus();
            }
        }
        const removeSpecButton = event.target.closest("[data-remove-product-spec]");
        if (removeSpecButton) {
            removeSpecButton.closest(".product-spec-row").remove();
            updateSpecControls();
        }

        const addButton = event.target.closest("[data-add-variant]");

        if (addButton) {
            const group = addButton.dataset.addVariant;

            document.querySelector(
                `[data-variant-group="${group}"]`
            ).append(createVariantRow(group));
            renderStockInputs();
        }

        const removeButton = event.target.closest("[data-remove-variant]");

        if (removeButton) {
            rememberVariantStocks();
            removeButton.closest(".variant-row").remove();
            renderStockInputs();
        }
    });

    // Các nút sửa, ngừng bán, kích hoạt
    $("productTableBody").addEventListener("click", event => {
        const button = event.target.closest("[data-action]");

        if (!button) return;

        const id = Number(button.dataset.id);

        if (button.dataset.action === "edit") {
            openProductForm(id);
        }

        if (button.dataset.action === "deactivate") {
            deactivateProduct(id);
        }

        if (button.dataset.action === "activate") {
            activateProduct(id);
        }
    });

    renderProducts();
}

if (lowStockOnly) {
    window.location.replace("seller_report.html?status=canh_bao_kho");
} else {
    init();
}
