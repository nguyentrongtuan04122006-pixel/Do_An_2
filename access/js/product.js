export const PRODUCT_STORAGE_KEY = "productList";
export function getProductSku(product) {
    const sku = typeof product.sku === "string" ? product.sku.trim() : "";
    if (sku && !/^(undefined|null)$/i.test(sku)) return sku;
    return product.id != null && String(product.id).trim() !== "" ? "SKU" + product.id : "";
}
// Dùng chung dữ liệu giữa kênh người bán và các trang mua sắm.
//kiểm tra đường dẫn hợp lệ ko
function isValidProductAsset(value, folder) {
    if (typeof value !== "string" || !value.trim() || /[\u0000-\u001f\u007f]/.test(value)) return false;
    try {
        //tạo tên miền giả để ktra đg dẫn
        const url = new URL(value, "https://novamall.invalid/html/");
        if (/^https?:\/\//i.test(value)) {
            return (url.protocol === "http:" || url.protocol === "https:") && !!url.hostname;
        }
        return value.startsWith(`../access/${folder}/`) &&
            url.origin === "https://novamall.invalid" && url.pathname.startsWith(`/access/${folder}/`);
    } catch {
        return false;
    }
}
const products = JSON.parse(localStorage.getItem("productList"));

products.slice(0, 6).forEach(sp => {
    sp.isFlashSale = true;
});
localStorage.setItem("productList", JSON.stringify(products));

export function isValidProductImage(value) {
    return isValidProductAsset(value, "picture");
}

export function isValidProductVideo(value) {
    return isValidProductAsset(value, "video");
}

export function escapeProductHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
}
// Kiểm tra một lần trước khi ghi danh sách vào localStorage.
function validateProductList(products) {
    if (!Array.isArray(products)) {
        throw new Error("Danh sách sản phẩm không hợp lệ!");
    }
    const ids = new Set();
    products.forEach(product => {
        if (
            !product.id ||
            !product.name ||
            !product.category ||
            !product.image ||
            product.newPrice < 0 ||
            product.stock < 0
        ) {
            throw new Error("Thông tin sản phẩm không hợp lệ!");
        }

        if (ids.has(product.id)) {
            throw new Error("ID sản phẩm bị trùng!");
        }
        ids.add(product.id);
    });
    return products;
}
// lấy ds sp
export function getProductList() {
    let raw;
    try {
        raw = localStorage.getItem(PRODUCT_STORAGE_KEY);
    } catch {
        throw new Error("Không thể đọc bộ nhớ sản phẩm. Vui lòng cho phép trình duyệt lưu dữ liệu.");
    }
    if (raw === null) {
        return [];
    }
    let products;
    try {
        products = JSON.parse(raw);
    } catch {
        throw new Error("Dữ liệu sản phẩm đã lưu bị lỗi định dạng JSON. Chưa có dữ liệu nào bị ghi đè.");
    }
    if (!Array.isArray(products)) {
        throw new Error("Danh sách sản phẩm không hợp lệ!");
    }
    // Danh sách trong localStorage đã có cấu trúc chuẩn từ saveProductList.
    return products;
}

export function saveProductList(products) {
    // Mọi luồng cập nhật giữ sẵn variants và tổng stock; chỉ cần xác thực rồi ghi.
    validateProductList(products);
    try {
        localStorage.setItem(PRODUCT_STORAGE_KEY, JSON.stringify(products));
    } catch {
        throw new Error("Không thể lưu sản phẩm. Bộ nhớ trình duyệt có thể đã đầy hoặc bị chặn.");
    }
}

// Các trang người mua chỉ nhận sản phẩm đang bán và còn hàng.
export const productList = (() => {
    try {
        return getProductList();
    } catch (error) {
        console.warn(error.message);
        return [];
    }
})().filter(product => product.status === "DANG_BAN" && product.stock > 0);


function renderProduct(containerId, productList) {
    const container = document.getElementById(containerId);
    if (!container)
        return;
    container.innerHTML = productList.map(function (product) {
        return ` <div class="col-xl-2 col-md-4 col-6">
        <a href="../html/CT_product.html?id=${product.id}" class="product_link">
        <div class="body__flashsale-product"
             style="border: 1px solid #ddd;
                    background-color: #fff;
                    box-shadow: 0px 4px 12px rgba(0, 0, 0, 0.15);">

            <div class="flashsale__product-img">
                <img src="${escapeProductHtml(product.image)}" alt="${escapeProductHtml(product.name)}">
            </div>
            <!-- Đánh giá sản phẩm -->
            <div class="body__product-rating">
                <div class="body__rating-stars">
                   ${[1, 2, 3, 4, 5].map(function (star) {
            const rating = product.rate;
            let starClass = "";

            if (rating >= star) {
                // Sao đầy
                starClass = "full";
            } else if (rating > star - 1) {
                // Sao một phần
                const decimal = Math.round((rating % 1) * 10);

                starClass = `partial rating-0-${decimal}`;
            } else {
                // Sao rỗng
                starClass = "empty";
            }
            return `
                   <span class="material-symbols-outlined body__rating-review ${starClass}">
                   star
                  </span>
                  `;
        }).join("")}
                </div>
                <div class="body__rating-number">
                    (${product.rate})
                </div>

                <div class="body__rating-saled">
                    Đã bán ${product.sold >= 1000
                ? (product.sold / 1000).toFixed(1) + "k"
                : product.sold
            }
                </div>
            </div>
            <!-- Tên sản phẩm -->
            <p class="flashsale__product-name">
                ${escapeProductHtml(product.name)}
            </p>
            <!-- Giá sản phẩm -->
            <div class="flashsale__product-footer">
                <div class="flashsale__product-footer--price">
                    <p class="flashsale__product-price">
                        ${product.newPrice.toLocaleString("vi-VN")}đ
                    </p>

                    <p class="flashsale__product-oldprice">
                        ${product.oldPrice.toLocaleString("vi-VN")}đ
                    </p>
                </div>
                <!-- Nút thêm vào giỏ hàng -->
                <span class="flashsale__product-footer--addcart material-symbols-outlined">
                    add_shopping_cart
                </span>
            </div>
            <!-- Phần trăm giảm giá -->
            <div class="flashsale__product-sale">
                ${product.oldPrice > 0
                ? "-" + Math.round(
                    (1 - product.newPrice / product.oldPrice) * 100
                ) + "%"
                : "0%"
            }
            </div>
        </div>
        </a>
    </div>`
    }).join("");
}


function renderCatalog(containerId, productList) {
    const container = document.getElementById(containerId);
    if (!container)
        return;
    container.innerHTML = productList.map(function (product) {
        return ` <div class="col-xl-3 col-md-3 col-6">
        <div class="body__flashsale-product catalog-product-card" data-catalog-product-id="${escapeProductHtml(product.id)}"
             style="border: 1px solid #ddd;
                    background-color: #fff;
                    box-shadow: 0px 4px 12px rgba(0, 0, 0, 0.15);">

            <div class="flashsale__product-img">
                <img src="${escapeProductHtml(product.image)}" alt="${escapeProductHtml(product.name)}">
            </div>
            <!-- Đánh giá sản phẩm -->
            <div class="body__product-rating">
                <div class="body__rating-stars">
                   ${[1, 2, 3, 4, 5].map(function (star) {
            const rating = product.rate;
            let starClass = "";

            if (rating >= star) {
                // Sao đầy
                starClass = "full";
            } else if (rating > star - 1) {
                // Sao một phần
                const decimal = Math.round((rating % 1) * 10);

                starClass = `partial rating-0-${decimal}`;
            } else {
                // Sao rỗng
                starClass = "empty";
            }

            return `
                   <span class="material-symbols-outlined body__rating-review ${starClass}">
                   star
                  </span>
                  `;
        }).join("")}
                </div>
                <div class="body__rating-number">
                    (${product.rate})
                </div>

                <div class="body__rating-saled">
                    Đã bán ${product.sold >= 1000
                ? (product.sold / 1000).toFixed(1) + "k"
                : product.sold
            }
                </div>
            </div>
            <!-- Tên sản phẩm -->
            <p class="flashsale__product-name">
                ${escapeProductHtml(product.name)}
            </p>
            <!-- Giá sản phẩm -->
            <div class="flashsale__product-footer">
                <div class="flashsale__product-footer--price">
                    <p class="flashsale__product-price">
                        ${product.newPrice.toLocaleString("vi-VN")}đ
                    </p>

                    <p class="flashsale__product-oldprice">
                        ${product.oldPrice.toLocaleString("vi-VN")}đ
                    </p>
                </div>
                <!-- Nút thêm vào giỏ hàng -->
                <span class="flashsale__product-footer--addcart material-symbols-outlined">
                    add_shopping_cart
                </span>
            </div>
            <!-- Phần trăm giảm giá -->
            <div class="flashsale__product-sale">
                ${product.oldPrice > 0
                ? "-" + Math.round(
                    (1 - product.newPrice / product.oldPrice) * 100
                ) + "%"
                : "0%"
            }
            </div>
        </div>
    </div>`
    }).join("");
}
export { renderProduct, renderCatalog };
