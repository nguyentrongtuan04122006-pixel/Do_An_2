import { productList, getProductList, escapeProductHtml } from "../js/product.js";
import { getShopList } from "./seller.js";
import { addToCart, showAddToCartSuccessToast } from "./cart.js";
import { findProductVariant, layTonKhoSanPhamDangChon, getProductVariants } from "./inventory.js";

const params = new URLSearchParams(window.location.search);
const productId = Number(params.get("id"));
let product;
try {
    product = getProductList().find(item => item.id === productId && item.status === "DANG_BAN");
} catch (error) {
    console.warn(error.message);
}
const selection = { colorValue: "", typeValue: "" };

const mainImg = document.getElementById("main_image");
const mainVideo = document.getElementById("main_video");
const thumbs = document.getElementById("gallery_thumbs");
function showMedia(type, src) {
    if (type === "video") {
        mainImg.style.display = "none";
        mainVideo.style.display = "block";
        mainVideo.src = src;
    } else {
        mainVideo.pause();
        mainVideo.style.display = "none";
        mainImg.style.display = "block";
        mainImg.src = src;
    }
}

function renderGallery() {
    const images = product.gallery?.images?.length ? product.gallery.images : [product.image];
    const video = product.gallery?.video;

    thumbs.innerHTML =
        (video ? `
        <div class="product_gallery-item" data-type="video" data-src="${escapeProductHtml(video)}">
            <video src="${escapeProductHtml(video)}" muted preload="metadata"></video>
        </div>` : "") +
        images.map(src => `
        <div class="product_gallery-item" data-type="image" data-src="${escapeProductHtml(src)}">
            <img src="${escapeProductHtml(src)}" alt="">
        </div>`).join("");

    thumbs.addEventListener("click", e => {
        const item = e.target.closest(".product_gallery-item");
        if (!item) return;
        thumbs.querySelectorAll(".product_gallery-item").forEach(el => el.classList.remove("active"));
        item.classList.add("active");
        showMedia(item.dataset.type, item.dataset.src);
    });

    // Mặc định: ảnh đầu tiên
    const firstImage = thumbs.querySelector('[data-type="image"]');
    firstImage.classList.add("active");
    showMedia("image", images[0]);
}

/* ================= BÊN PHẢI: THÔNG TIN ================= */
function renderStars(rating) {
    return [1, 2, 3, 4, 5].map(star => {
        let cls = "empty";
        if (rating >= star) cls = "full";
        else if (rating > star - 1) cls = `partial rating-0-${Math.round((rating % 1) * 10)}`;
        return `<span class="material-symbols-outlined body__rating-review ${cls}">star</span>`;
    }).join("");
}

function renderInfo() {
    document.querySelector(".product_content-name").textContent = product.name;
    document.querySelector(".product_rating-point").textContent = product.rate;
    document.querySelector(".body__rating-stars").innerHTML = renderStars(product.rate);

    const sold = product.sold >= 1000 ? (product.sold / 1000).toFixed(1) + "k" : product.sold;
    document.querySelector(".product_rating-saled").textContent = `Đã bán ${sold}`;

    // Giữ lại icon + text trong khối giá
    document.querySelector(".product_content-price").innerHTML = `
        ${product.newPrice.toLocaleString("vi-VN")}đ
        <span class="material-symbols-outlined">local_activity</span>
        <span class="product_content-text">Giá sau Voucher</span>`;
}

/* ================= TUỲ CHỌN ================= */
function renderOption() {
    const colorContainer = document.querySelector('[data-group="color"]');
    const typeContainer = document.querySelector('[data-group="type"]');
    const colors = (product.options?.color ?? []).map(option => ({
        ...option, value: String(option.value ?? option.name ?? "")
    }));
    const types = (product.options?.type ?? []).map(option => ({
        ...option, value: String(option.value ?? option.name ?? "")
    }));

    colorContainer.closest(".option_row").style.display = colors.length ? "" : "none";
    typeContainer.closest(".option_row").style.display = types.length ? "" : "none";

    const variants = getProductVariants(product);
    const isSelling = product.status === "DANG_BAN";
    colorContainer.innerHTML = colors.map(c => {
        const disabled = !isSelling || !variants.some(variant => variant.color === c.value && variant.stock > 0);
        const active = selection.colorValue === c.value;
        return `
        <button type="button" class="option_item ${active ? "active" : ""} ${disabled ? "disabled" : ""}"
                data-value="${escapeProductHtml(c.value)}" data-image="${escapeProductHtml(c.image || product.image)}"
                aria-pressed="${active}" title="${escapeProductHtml(c.name)}${disabled ? " — Hết hàng" : ""}" ${disabled ? "disabled" : ""}>
            <img src="${escapeProductHtml(c.image || product.image)}" alt=""><span>${escapeProductHtml(c.name)}</span>
        </button>`;
    }).join("");

    typeContainer.innerHTML = types.map(t => {
        const disabled = !isSelling || !variants.some(variant => variant.type === t.value &&
            (!colors.length || variant.color === selection.colorValue) && variant.stock > 0);
        const active = selection.typeValue === t.value;
        return `
        <button type="button" class="option_item ${active ? "active" : ""} ${disabled ? "disabled" : ""}"
                data-value="${escapeProductHtml(t.value)}" aria-pressed="${active}"
                title="${escapeProductHtml(t.name)}${disabled ? " — Hết hàng" : ""}" ${disabled ? "disabled" : ""}>
            <span>${escapeProductHtml(t.name)}</span>
        </button>`;
    }).join("");
    [colorContainer, typeContainer].forEach(list => {
        list.onclick = e => {
            const btn = e.target.closest(".option_item");
            if (!btn || btn.disabled) return;
            document.getElementById("product_selection_notice").hidden = true;
            if (list.dataset.group === "color") {
                selection.colorValue = btn.dataset.value;
                const choices = variants.filter(variant => variant.color === selection.colorValue && variant.stock > 0);
                const next = choices.find(variant => variant.type === selection.typeValue) || choices[0];
                selection.typeValue = next?.type || "";
                showMedia("image", btn.dataset.image || product.image);
            } else {
                if (!colors.length) selection.colorValue = "";
                selection.typeValue = btn.dataset.value;
            }
            renderOption();
            updateStockUi();
        };
    });
}

/* ================= SỐ LƯỢNG ================= */
function updateStockUi() {
    const stock = layTonKhoSanPhamDangChon(product, selection);
    const input = document.getElementById("qty_input");
    const quantity = stock > 0 ? Math.min(stock, Math.max(1, Math.floor(Number(input.value)) || 1)) : 0;
    input.value = quantity;
    input.max = stock;
    input.disabled = stock === 0;
    document.getElementById("qty_minus").disabled = stock === 0 || quantity <= 1;
    document.getElementById("qty_plus").disabled = stock === 0 || quantity >= stock;
    document.getElementById("btn_add-cart").disabled = stock === 0;
    document.getElementById("btn_buy-now").disabled = stock === 0;
    const stockLabel = document.getElementById("product_stock_status");
    stockLabel.classList.toggle("stock--empty", stock === 0);
    stockLabel.textContent = product.status !== "DANG_BAN" ? "Sản phẩm đã ngừng bán" : stock > 0
        ? `Còn ${stock.toLocaleString("vi-VN")} sản phẩm`
        : Number(product.stock) > 0 ? "Biến thể này đã hết hàng" : "Hết hàng";
}

function refreshInventory() {
    let selectionChanged = false;
    try {
        const latest = getProductList().find(item => item.id === productId);
        product = latest || { ...product, status: "DA_AN" };
        if (latest) {
            const selectionExists = ["color", "type"].every(group => {
                const options = latest.options?.[group] || [];
                const selectedValue = selection[`${group}Value`];
                return options.length
                    ? options.some(option => String(option.value ?? option.name ?? "") === selectedValue)
                    : selectedValue === "";
            });
            if (!selectionExists) {
                const variants = getProductVariants(latest);
                const next = variants.find(variant => variant.stock > 0) || variants[0];
                selection.colorValue = next?.color || "";
                selection.typeValue = next?.type || "";
                selectionChanged = true;
                const notice = document.getElementById("product_selection_notice");
                notice.textContent = "Phân loại đã thay đổi. Vui lòng kiểm tra lại trước khi mua.";
                notice.hidden = false;
                const color = latest.options?.color?.find(option =>
                    String(option.value ?? option.name ?? "") === selection.colorValue);
                showMedia("image", color?.image || latest.image);
            }
        }
    } catch (error) {
        console.warn(error.message);
        product = { ...product, status: "DA_AN" };
    }
    // Giữ nguyên biến thể đã chọn khi tồn kho đổi, tránh mua nhầm loại khác.
    renderOption();
    updateStockUi();
    renderInfo();
    renderDescription();
    return !selectionChanged;
}

function initQty() {
    const input = document.getElementById("qty_input");
    document.getElementById("qty_minus").addEventListener("click", () => {
        input.value = Math.max(1, (Number(input.value) || 1) - 1);
        updateStockUi();
    });
    document.getElementById("qty_plus").addEventListener("click", () => {
        input.value = (Number(input.value) || 1) + 1;
        updateStockUi();
    });
    input.addEventListener("change", updateStockUi);
    window.addEventListener("storage", event => {
        if (event.key === "productList" || event.key === null) refreshInventory();
        else if (event.key === "shopList") renderDescription();
    });
    window.addEventListener("focus", refreshInventory);
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") refreshInventory();
    });
    updateStockUi();
}

/* ================= 1. THÔNG TIN GIAN HÀNG (KÊNH NGƯỜI BÁN) ================= */
function getActiveShop() {
    // 1. Lấy danh sách gian hàng từ Kênh Người Bán (localStorage qua seller.js)
    const registeredShops = getShopList();

    // 2. Tìm gian hàng theo mã chủ sở hữu; tên gian hàng không xác định quyền sở hữu.
    let matched = registeredShops.find(s => 
        (product.shopId && String(s.id) === String(product.shopId)) ||
        (product.sellerId && String(s.sellerId) === String(product.sellerId))
    );

    // 4. Nếu tìm thấy Shop từ Kênh Người Bán: Sử dụng dữ liệu thực tế do Seller tạo
    if (matched) {
        let warehouseCity = "TP. Hồ Chí Minh";
        if (matched.warehouse) {
            warehouseCity = matched.warehouse.city || matched.warehouse.ward || matched.warehouse.address || "TP. Hồ Chí Minh";
        }

        return {
            id: matched.id,
            name: matched.name || "Gian Hàng Người Bán",
            avatar: matched.avatar || "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=120&q=80",
            badge: "Shop Người Bán",
            online: "Online vừa xong",
            rating: matched.rating || 4.9,
            reviewCount: matched.reviewCount || "1.5k",
            responseRate: "99%",
            responseTime: "trong vài phút",
            productCount: productList.filter(p => p.shopId === matched.id || p.shopName === matched.name).length || 1,
            joined: matched.createdAt ? "Mới tham gia" : "1 năm trước",
            followers: matched.followers || "5.2k",
            warehouseCity: warehouseCity,
            carriers: matched.carriers || ["NovaExpress", "Giao Hàng Nhanh", "Viettel Post"]
        };
    }

    // 5. Nếu chưa có Người Bán nào đăng ký: Dùng dữ liệu mặc định của sản phẩm
    const defaultShop = product.shopInfo || {};
    return {
        id: product.shopId || 1,
        name: defaultShop.name || product.shopName || "NovaMall Official Store",
        avatar: defaultShop.avatar || "https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?w=120&q=80",
        badge: defaultShop.badge || "Chính Hãng",
        online: defaultShop.online || "Online 2 phút trước",
        rating: defaultShop.rating || 4.9,
        reviewCount: defaultShop.reviewCount || "28.6k",
        responseRate: defaultShop.responseRate || "99%",
        responseTime: defaultShop.responseTime || "trong vài phút",
        productCount: defaultShop.productCount || 156,
        joined: defaultShop.joined || "2 năm trước",
        followers: defaultShop.followers || "128.5k",
        warehouseCity: "TP. Hồ Chí Minh",
        carriers: ["NovaExpress", "Giao Hàng Nhanh", "Viettel Post"]
    };
}

function renderShopInfo() {
    const shop = getActiveShop();
    const avatarEl = document.getElementById("shop_avatar");
    const nameEl = document.getElementById("shop_name");
    const badgeEl = document.getElementById("shop_badge");
    const onlineEl = document.getElementById("shop_online");
    const ratingEl = document.getElementById("shop_rating");
    const resRateEl = document.getElementById("shop_response_rate");
    const prodCountEl = document.getElementById("shop_product_count");
    const resTimeEl = document.getElementById("shop_response_time");
    const joinedEl = document.getElementById("shop_joined");
    const followersEl = document.getElementById("shop_followers");

    if (avatarEl) avatarEl.src = shop.avatar;
    if (nameEl) nameEl.textContent = shop.name;
    if (badgeEl) badgeEl.textContent = shop.badge;
    if (onlineEl) onlineEl.textContent = shop.online;
    if (ratingEl) ratingEl.innerHTML = `${shop.rating} <small class="text-secondary">(${shop.reviewCount} Đánh giá)</small>`;
    if (resRateEl) resRateEl.textContent = shop.responseRate;
    if (prodCountEl) prodCountEl.textContent = shop.productCount;
    if (resTimeEl) resTimeEl.textContent = shop.responseTime;
    if (joinedEl) joinedEl.textContent = shop.joined;
    if (followersEl) followersEl.textContent = shop.followers;

    // Nút Xem Shop
    const btnViewShop = document.querySelector(".btn_view_shop");
    if (btnViewShop) {
        btnViewShop.onclick = () => {
            alert(`Bạn đang xem thông tin gian hàng: ${shop.name} (Kênh Người Bán NovaMall)`);
        };
    }
}

/* ================= 2. CHI TIẾT & MÔ TẢ SẢN PHẨM ================= */
function renderDescription() {
    const shops = getShopList();
    const shop = shops.find(item => product.shopId && String(item.id) === String(product.shopId)) ||
        shops.find(item => product.sellerId && String(item.sellerId) === String(product.sellerId));
    const sentFrom = shop?.warehouse?.city || shop?.warehouse?.ward || shop?.warehouse?.address ||
        shop?.warehouseCity || product.shopInfo?.warehouseCity;
    const specs = [
        { label: "Danh mục", value: product.category || "Chưa cập nhật" },
        { label: "Kho hàng", value: `${Number(product.stock) || 0} sản phẩm có sẵn` },
        { label: "Gửi từ", value: sentFrom || "Chưa cập nhật" }
    ];

    // Các thông số bổ sung do người bán nhập cho riêng sản phẩm này.
    const normalizeLabel = label => label.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi-VN");
    const labels = new Set(specs.map(spec => normalizeLabel(spec.label)));
    for (const spec of Array.isArray(product.specs) ? product.specs : []) {
        if (!spec || typeof spec.label !== "string" ||
            !["string", "number"].includes(typeof spec.value)) continue;
        const label = spec.label.trim();
        const value = String(spec.value).trim();
        const key = normalizeLabel(label);
        if (!label || !value || labels.has(key)) continue;
        labels.add(key);
        specs.push({ label, value });
    }

    const specsContainer = document.getElementById("product_specs_table");
    if (specsContainer) {
        specsContainer.innerHTML = specs.map(s => `
            <div class="spec_row">
                <span class="spec_label">${escapeProductHtml(s.label)}</span>
                <span class="spec_value">${escapeProductHtml(s.value)}</span>
            </div>
        `).join("");
    }

    const descContainer = document.getElementById("product_desc_content");
    if (descContainer) {
        const description = typeof product.description === "string" ? product.description.trim() : "";
        descContainer.textContent = description || "Người bán chưa cập nhật mô tả sản phẩm.";
        descContainer.classList.toggle("product_desc_content--empty", !description);
    }
}

/* ================= 3. ĐÁNH GIÁ SẢN PHẨM ================= */
function renderReviews() {
    const reviews = product.reviews && product.reviews.length ? product.reviews : [
        {
            id: 1,
            author: "khach_hang_hai_long",
            avatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=80&q=80",
            rating: 5,
            date: "2024-11-20 14:30",
            variant: "Phân loại tiêu chuẩn",
            comment: "Sản phẩm đóng gói rất cẩn thận, đúng như mô tả. Giao hàng nhanh, dùng thử thấy rất ưng ý. Cho shop 5 sao chất lượng!",
            images: [product.image],
            likes: 12
        },
        {
            id: 2,
            author: "minh_anh_review",
            avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=80&q=80",
            rating: 5,
            date: "2024-11-15 09:20",
            variant: "Phân loại tiêu chuẩn",
            comment: "Hàng chuẩn chính hãng, dùng rất mượt mà. Đóng gói hộp chắc chắn có tem niêm phong. Sẽ tiếp tục ủng hộ shop lần sau.",
            images: [],
            likes: 6
        }
    ];

    // Điểm số và sao tổng quan
    const bigScoreEl = document.getElementById("review_big_score");
    const starsBoxEl = document.getElementById("review_score_stars");
    if (bigScoreEl) bigScoreEl.textContent = (product.rate || 5.0).toFixed(1);
    if (starsBoxEl) starsBoxEl.innerHTML = renderStars(product.rate || 5.0);

    // Cập nhật số lượng đếm trên các nút lọc
    const countAllEl = document.getElementById("count_all");
    const count5El = document.getElementById("count_5");
    const count4El = document.getElementById("count_4");
    const countMediaEl = document.getElementById("count_media");

    const count5 = reviews.filter(r => r.rating === 5).length;
    const count4 = reviews.filter(r => r.rating === 4).length;
    const countMedia = reviews.filter(r => r.images && r.images.length > 0).length;

    if (countAllEl) countAllEl.textContent = reviews.length;
    if (count5El) count5El.textContent = count5;
    if (count4El) count4El.textContent = count4;
    if (countMediaEl) countMediaEl.textContent = countMedia;

    // Hàm render danh sách nhận xét theo bộ lọc
    const listEl = document.getElementById("reviews_list");

    function displayReviews(filteredList) {
        if (!listEl) return;
        if (!filteredList.length) {
            listEl.innerHTML = `<p class="py-4 text-center text-secondary" style="font-size: 1.35rem;">Chưa có đánh giá nào phù hợp với bộ lọc này.</p>`;
            return;
        }

        listEl.innerHTML = filteredList.map(r => `
            <div class="review_item">
                <img src="${escapeProductHtml(r.avatar)}" alt="${escapeProductHtml(r.author)}" class="review_avatar">
                <div class="review_body">
                    <div class="review_author">${escapeProductHtml(r.author)}</div>
                    <div class="review_item_stars">
                        ${renderStars(r.rating)}
                    </div>
                    <div class="review_meta">${escapeProductHtml(r.date)} | ${escapeProductHtml(r.variant)}</div>
                    <div class="review_comment">${escapeProductHtml(r.comment)}</div>
                    ${r.images && r.images.length ? `
                        <div class="review_media_list">
                            ${r.images.map(img => `<img src="${escapeProductHtml(img)}" alt="feedback" class="review_media_thumb">`).join("")}
                        </div>
                    ` : ""}
                    <div class="review_actions">
                        <button type="button" class="btn_like_review" onclick="this.classList.toggle('liked')">
                            <span class="material-symbols-outlined fs-6">thumb_up</span>
                            <span>Hữu ích (${r.likes || 0})</span>
                        </button>
                    </div>
                </div>
            </div>
        `).join("");
    }

    // Hiển thị ban đầu: Tất cả
    displayReviews(reviews);

    // Bắt sự kiện lọc
    const filterTags = document.querySelectorAll(".review_filter_tags .filter_tag");
    filterTags.forEach(tag => {
        tag.addEventListener("click", function () {
            filterTags.forEach(t => t.classList.remove("active"));
            this.classList.add("active");

            const filterType = this.getAttribute("data-filter");
            let filtered = reviews;

            if (filterType === "5") {
                filtered = reviews.filter(r => r.rating === 5);
            } else if (filterType === "4") {
                filtered = reviews.filter(r => r.rating === 4);
            } else if (filterType === "3") {
                filtered = reviews.filter(r => r.rating === 3);
            } else if (filterType === "media") {
                filtered = reviews.filter(r => r.images && r.images.length > 0);
            }

            displayReviews(filtered);
        });
    });
}

/* ================= 4. THAO TÁC GIỎ HÀNG (THÊM / MUA NGAY) ================= */
function initCartActions() {
    const btnAddCart = document.getElementById("btn_add-cart");
    const btnBuyNow = document.getElementById("btn_buy-now");

    function getSelectedProductItem() {
        const qtyInput = document.getElementById("qty_input");
        const qty = Number(qtyInput?.value || 0);
        if (!refreshInventory()) return null;
        const stock = layTonKhoSanPhamDangChon(product, selection);
        if (!stock) {
            alert(product.status === "DANG_BAN" ? "Biến thể này đã hết hàng. Vui lòng chọn loại khác." : "Sản phẩm đã ngừng bán.");
            return null;
        }
        if (!Number.isSafeInteger(qty) || qty < 1 || qty > stock) {
            alert(`Số lượng mua phải từ 1 đến ${stock} sản phẩm còn trong kho.`);
            return null;
        }

        const color = product.options?.color?.find(option => String(option.value ?? option.name ?? "") === selection.colorValue);
        const type = product.options?.type?.find(option => String(option.value ?? option.name ?? "") === selection.typeValue);
        const variant = findProductVariant(product, selection);

        const shop = getActiveShop();

        return {
            productId: product.id,
            name: product.name,
            image: color?.image || product.image,
            price: product.newPrice,
            oldPrice: product.oldPrice || product.newPrice,
            quantity: qty,
            color: color?.name || "Tiêu chuẩn",
            type: type?.name || "",
            colorValue: selection.colorValue,
            typeValue: selection.typeValue,
            variantId: variant?.id || null,
            shopId: shop.id,
            shopName: shop.name
        };
    }

    if (btnAddCart) {
        btnAddCart.addEventListener("click", () => {
            const item = getSelectedProductItem();
            if (!item) return;
            const added = addToCart(item);
            if (added) {
                showAddToCartSuccessToast(item.name, item.quantity);
            }
        });
    }

    if (btnBuyNow) {
        btnBuyNow.addEventListener("click", () => {
            const item = getSelectedProductItem();
            if (!item) return;
            const added = addToCart(item);
            if (added) {
                window.location.href = "cart.html";
            }
        });
    }
}

/* ================= CHẠY ================= */
if (product) {
    const variants = getProductVariants(product);
    const initialVariant = variants.find(variant => variant.stock > 0) || variants[0];
    selection.colorValue = initialVariant?.color || "";
    selection.typeValue = initialVariant?.type || "";
    renderGallery();
    renderInfo();
    renderOption();
    initQty();
    renderShopInfo();
    renderDescription();
    renderReviews();
    initCartActions();
} else {
    const details = document.querySelector(".product_detail");
    if (details) details.innerHTML = '<p class="py-4 text-center" role="status">Sản phẩm không tồn tại, đã ngừng bán hoặc đã hết hàng. <a href="index.html">Tiếp tục mua sắm</a></p>';
    document.querySelectorAll(".shop_profile_section, .product_desc_section, .product_reviews_section")
        .forEach(section => { section.hidden = true; });
}
