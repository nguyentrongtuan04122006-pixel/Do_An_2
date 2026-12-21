import { productList, renderCatalog, escapeProductHtml } from "./product.js";
import { matchProduct, removeVietnameseTones } from "./search.js";
import { getShopList } from "./seller.js";

const PAGE_SIZE = 12;
const maxProductPrice = productList.reduce((max, product) => Math.max(max, Number(product.newPrice) || 0), 0);
//ceil: làm tròn lên chia 1 triệu r làm tròn lên và nhân lại vs 1 triệu
const CATALOG_MAX_PRICE = Math.max(30000000, Math.ceil(maxProductPrice / 1000000) * 1000000);
const container = document.getElementById("product");
const pagination = document.querySelector(".pagination");
const searchInfo = document.getElementById("search_result_info");
const resultCount = document.getElementById("catalog-result-count");
const mainFilter = document.querySelector(".body_left");
let activePanel = mainFilter;
let currentPage = 1;
//từ khóa tìm kiếm lấy từ url
let currentKeyword = new URLSearchParams(window.location.search).get("search")?.trim() || "";
let selectedRating = 0;
//chế độ sắp xếp sp
let sortMode = "popular";

const shops = (() => {
    try {
        const result = getShopList();
        return Array.isArray(result) ? result : [];
    } catch (error) {
        return [];
    }
})();
//ưu trạng thái các điều kiện lọc sản phẩm hiện tại.
const filterState = {
    categories: [], // ds danh mục đc chọn
    locations: [], // ds khu vực đc chọn
    minPrice: 0,
    maxPrice: CATALOG_MAX_PRICE,
    rating: 0 //đánh giá
};

function normalize(value) {
    return removeVietnameseTones(value).replace(/[^a-z0-9]/g, "");
}

function getShop(product) {
    return shops.find(shop => String(shop.id) === String(product.shopId)) || null;
}

function getProductLocation(product) {
    const shop = getShop(product);
    return product.location || product.city || product.warehouse?.city
        || shop?.warehouse?.city || shop?.city || shop?.location || shop?.warehouse?.address || "";
}
//Kiểm tra sản phẩm có thuộc Global Mall (hàng quốc tế) hay không.
function isGlobalMallProduct(product) {
    const shop = getShop(product);
    const marker = [product.marketplace, product.region, product.origin, product.shopName, shop?.marketplace, shop?.region, shop?.country, shop?.name]
        .map(normalize).join(" ");
    return product.isGlobalMall === true || shop?.isGlobalMall === true
        || marker.includes("global") || marker.includes("international") || marker.includes("quocte");
}

function matchesLocation(product, location) {
    if (location.includes("global")) return isGlobalMallProduct(product);
    const productLocation = normalize(getProductLocation(product));
    const requested = normalize(location);
    if (!productLocation) return false;
    if (requested.includes("hanoi")) return productLocation.includes("hanoi");
    if (requested.includes("danang")) return productLocation.includes("danang");
    if (requested.includes("tphochiminh") || requested.includes("hochiminh")) {
        return productLocation.includes("hochiminh") || productLocation.includes("tphcm");
    }
    return productLocation.includes(requested);
}
//Lấy các thanh trượt giá và xác định thanh nào dùng để chọn giá thấp nhất, thanh nào dùng để chọn giá cao nhất.
function rangeInputs(panel) {
    const inputs = [...panel.querySelectorAll(".body_price-range")];
    inputs.forEach((input, index) => {
        input.dataset.priceBound = index === 0 ? "min" : "max";
    });
    return inputs;
}

function updatePriceDisplay(panel) {
    const inputs = rangeInputs(panel);
    if (inputs.length < 2) return;
    const minInput = inputs.find(input => input.dataset.priceBound === "min");
    const maxInput = inputs.find(input => input.dataset.priceBound === "max");
    inputs.forEach(input => { input.max = String(CATALOG_MAX_PRICE); });
    if (Number(maxInput.value) === 30000000) maxInput.value = String(CATALOG_MAX_PRICE);
    if (Number(minInput.value) > Number(maxInput.value)) {
        //document.activeElement là phần tử đang được focus.
        if (document.activeElement === minInput) maxInput.value = minInput.value;
        else minInput.value = maxInput.value;
    }
    //lấy ô hiện giá
    const labels = panel.querySelectorAll(".body_price-value");
    if (labels[0])
         labels[0].textContent = Number(minInput.value).toLocaleString("vi-VN");
    if (labels[1])
         labels[1].textContent = Number(maxInput.value).toLocaleString("vi-VN");

    const max = Number(maxInput.max) || CATALOG_MAX_PRICE;
    //thanh màu khoảng giá ở giữa
    const progress = panel.querySelector(".body_price-progress");
    if (progress && max > 0) {
        const minPercent = Number(minInput.value) / max * 100;
        const maxPercent = Number(maxInput.value) / max * 100;
        progress.style.left = `${minPercent}%`;
        progress.style.right = `${100 - maxPercent}%`;
    }
}
//Cập nhật trạng thái giao diện của các mức đánh giá sao.
function setRating(panel, value) {
    panel.querySelectorAll(".body-rating__item[data-rating-min]").forEach(item => {
        const selected = Number(item.dataset.ratingMin) === value;
        item.classList.toggle("is-selected", selected);
        //gắn trạng thái đc chọn
        item.setAttribute("aria-pressed", String(selected));
    });
}
//khởi tạo các chức năng trong bảng bộ lọc sản phẩm.
function prepareFilterPanel(panel) {
    if (!panel) return;
    panel.querySelectorAll(".body-rating__item[data-rating-min]").forEach(item => {
        //cho phép hoạt động như nút bấm
        item.setAttribute("role", "button");
        item.setAttribute("tabindex", "0");
        item.addEventListener("click", () => {
            const value = Number(item.dataset.ratingMin);
            selectedRating = selectedRating === value ? 0 : value;
            setRating(panel, selectedRating);
        });
        item.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                item.click();
            }
        });
    });
    rangeInputs(panel).forEach(input => input.addEventListener("input", () => updatePriceDisplay(panel)));
    updatePriceDisplay(panel);
    // xóa bộ lọc
    if (!panel.querySelector(".catalog-clear-filters")) {
        const applyButton = panel.querySelector(".apply");
        if (applyButton) {
            const clearButton = document.createElement("button");
            clearButton.type = "button";
            clearButton.className = "catalog-clear-filters";
            clearButton.textContent = "Xóa bộ lọc";
            applyButton.insertAdjacentElement("beforebegin", clearButton);
        }
    }
    //sk click trên bộ lọc
    panel.addEventListener("click", event => {
        if (event.target.closest(".apply")) {
            applyPanelFilters(panel);
        } else if (event.target.closest(".catalog-clear-filters")) {
            clearPanelFilters(panel);
        }
    });
}
//source:bảng nguồn,target bảng copy
function copyPanelValues(source, target) {
    if (!source || !target) return;
    for (const attribute of ["data-catalog-category", "data-catalog-location"]) {
        //lấy ra các check box của bảng nguồn và copy
        const sourceInputs = [...source.querySelectorAll(`input[${attribute}]`)];
        const targetInputs = [...target.querySelectorAll(`input[${attribute}]`)];
        for (const targetInput of targetInputs) {
            const sourceInput = sourceInputs.find(input => input.getAttribute(attribute) === targetInput.getAttribute(attribute));
            //tìm thấy thì sao chép trạng thái
            if (sourceInput) targetInput.checked = sourceInput.checked;
        }
    }
    for (const bound of ["min", "max"]) {
        const from = source.querySelector(`.body_price-range[data-price-bound="${bound}"]`);
        const to = target.querySelector(`.body_price-range[data-price-bound="${bound}"]`);
        if (from && to) to.value = from.value;
    }
    setRating(target, selectedRating);
    updatePriceDisplay(target);
}
//đọc các dk lọc ng dùng chọn
function readPanelFilters(panel) {
    const categories = [...panel.querySelectorAll("input[data-catalog-category]:checked")]
        .map(input => input.dataset.catalogCategory);
    const locations = [...panel.querySelectorAll("input[data-catalog-location]:checked")]
        .map(input => input.dataset.catalogLocation);
    const minInput = panel.querySelector('.body_price-range[data-price-bound="min"]');
    const maxInput = panel.querySelector('.body_price-range[data-price-bound="max"]');
    return {
        categories,
        locations,
        minPrice: Number(minInput?.value || 0),
        maxPrice: Number(maxInput?.value || CATALOG_MAX_PRICE)
    };
}
//áp dụng điều kiện lọc
function applyPanelFilters(panel) {
    filterState.categories = readPanelFilters(panel).categories;
    filterState.locations = readPanelFilters(panel).locations;
    filterState.minPrice = readPanelFilters(panel).minPrice;
    filterState.maxPrice = readPanelFilters(panel).maxPrice;
    filterState.rating = selectedRating;
    currentPage = 1;
    copyPanelValues(panel, panel === mainFilter ? filterClone : mainFilter);
    renderPage();
    overlay?.classList.remove("show");
    document.body.classList.remove("filter-open");
}

function clearPanelFilters(panel) {
    panel.querySelectorAll("input[data-catalog-category], input[data-catalog-location]").forEach(input => { input.checked = false; });
    const minInput = panel.querySelector('.body_price-range[data-price-bound="min"]');
    const maxInput = panel.querySelector('.body_price-range[data-price-bound="max"]');
    if (minInput) minInput.value = minInput.min || "0";
    if (maxInput) maxInput.value = maxInput.max || String(CATALOG_MAX_PRICE);
    selectedRating = 0;
    setRating(panel, selectedRating);
    updatePriceDisplay(panel);
    applyPanelFilters(panel);
}
//ktra sp đáp ứng dk hay ko
function matchesFilters(product) {
    if (filterState.categories.length) {
        const category = normalize(product.category || "");
        if (!filterState.categories.some(value => category === normalize(value))) return false;
    }
    if (filterState.locations.length && !filterState.locations.some(location => matchesLocation(product, location))) return false;
    const price = Number(product.newPrice || 0);
    if (price < filterState.minPrice || price > filterState.maxPrice) return false;
    if (filterState.rating && Number(product.rate || 0) < filterState.rating) return false;
    return true;
}

function compareProducts(first, second) {
    //thấp đứng trước
    if (sortMode === "price-asc") return Number(first.newPrice) - Number(second.newPrice);
    if (sortMode === "price-desc") return Number(second.newPrice) - Number(first.newPrice);
    if (sortMode === "newest") {
        const firstTime = Date.parse(first.createdAt) || Number(first.createdAt) || Number(first.id) || 0;
        const secondTime = Date.parse(second.createdAt) || Number(second.createdAt) || Number(second.id) || 0;
        return secondTime - firstTime;
    }
    if (sortMode === "bestselling") return Number(second.sold || 0) - Number(first.sold || 0);
    return Number(second.sold || 0) - Number(first.sold || 0)
        || Number(second.rate || 0) - Number(first.rate || 0);
}

function renderPagination(pageCount) {
    if (!pagination) return;
    if (pageCount <= 1) {
        pagination.style.display = "none";
        pagination.innerHTML = "";
        return;
    }
    pagination.style.display = "flex";
    const start = Math.max(1, Math.min(currentPage - 2, pageCount - 4));
    const end = Math.min(pageCount, start + 4);
    const pageButton = page => `<button type="button" class="page_btn ${page === currentPage ? "page_btn--active" : ""}" data-page="${page}" aria-current="${page === currentPage ? "page" : "false"}">${page}</button>`;
    let html = `<button type="button" class="page_next" data-page="${currentPage - 1}" aria-label="Trang trước" ${currentPage === 1 ? "disabled" : ""}><span class="material-symbols-outlined">arrow_back_ios</span></button>`;
    if (start > 1) html += `${pageButton(1)}<span class="page_dots">…</span>`;
    for (let page = start; page <= end; page++) html += pageButton(page);
    if (end < pageCount) html += `<span class="page_dots">…</span>${pageButton(pageCount)}`;
    html += `<button type="button" class="page_next" data-page="${currentPage + 1}" aria-label="Trang sau" ${currentPage === pageCount ? "disabled" : ""}><span class="material-symbols-outlined">arrow_forward_ios</span></button>`;
    pagination.innerHTML = html;
}

function renderEmptyState() {
    if (!container) return;
    container.innerHTML = `
      <div class="col-12">
        <div class="catalog-empty-state">
          <span class="material-symbols-outlined">search_off</span>
          <h2>Không tìm thấy sản phẩm phù hợp</h2>
          <p>Thử đổi từ khóa hoặc nới bộ lọc giá, danh mục và đánh giá.</p>
          <button type="button" class="catalog-empty-reset">Xóa bộ lọc</button>
        </div>
      </div>`;
    container.querySelector(".catalog-empty-reset")?.addEventListener("click", () => clearPanelFilters(activePanel || mainFilter));
}
//hiện thị thông báo kết quả tìm kiếm trên danh mục
function updateSearchBanner(count) {
    if (!searchInfo) return;
    if (!currentKeyword) {
        searchInfo.style.display = "none";
        searchInfo.textContent = "";
        return;
    }
    searchInfo.style.display = "block";
    searchInfo.innerHTML = `
      <div class="catalog-search-banner">
        <div><span class="material-symbols-outlined">search</span> Kết quả cho <strong>“${escapeProductHtml(currentKeyword)}”</strong><span class="catalog-search-total">${count.toLocaleString("vi-VN")} sản phẩm</span></div>
        <button type="button" class="catalog-clear-search">Xóa tìm kiếm</button>
      </div>`;
    searchInfo.querySelector(".catalog-clear-search")?.addEventListener("click", () => {
        //lấy url hiện tại
        const url = new URL(window.location.href);
        //xóa tham số search
        url.searchParams.delete("search");
        //cập nhật lại url
        window.history.pushState({}, "", url);
        currentKeyword = "";
        currentPage = 1;
        renderPage();
    });
}

function renderPage() {
    if (!container) return;
    let results = productList.filter(product => {
        const matchesKeyword = !currentKeyword || matchProduct(product, currentKeyword);
        return matchesKeyword && matchesFilters(product);
    });
    //tạo ra bản sao so sánh và sắp xếp
    results = results.slice().sort(compareProducts);
    const pageCount = Math.ceil(results.length / PAGE_SIZE);
    currentPage = Math.max(1, Math.min(currentPage, Math.max(pageCount, 1)));
    updateSearchBanner(results.length);
    if (resultCount) resultCount.textContent = `${results.length.toLocaleString("vi-VN")} sản phẩm`;
    if (!results.length) {
        renderEmptyState();
        renderPagination(0);
        return;
    }
    const start = (currentPage - 1) * PAGE_SIZE;
    renderCatalog("product", results.slice(start, start + PAGE_SIZE));
    renderPagination(pageCount);
}

function setupSorting() {
    document.querySelectorAll(".sort_btn[data-sort]").forEach(button => button.addEventListener("click", () => {
        sortMode = button.dataset.sort;
        document.querySelectorAll(".sort_btn[data-sort]").forEach(item => item.classList.toggle("sort_btn--active", item === button));
        const select = document.querySelector(".sort_select");
        if (select) select.value = "";
        currentPage = 1;
        renderPage();
    }));
    document.querySelector(".sort_select")?.addEventListener("change", event => {
        sortMode = event.target.value || "popular";
        document.querySelectorAll(".sort_btn[data-sort]").forEach(button => button.classList.toggle("sort_btn--active", !event.target.value && button.dataset.sort === "popular"));
        currentPage = 1;
        renderPage();
    });
}

function setupPagination() {
    pagination?.addEventListener("click", event => {
        const button = event.target.closest("[data-page]");
        if (!button || button.disabled) return;
        currentPage = Number(button.dataset.page);
        renderPage();
        document.querySelector(".sort_bar")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
}

let overlay = null;
let filterClone = null;
//hiển thị bộ lọc trên mb
function setupFilterPopup() {
    if (!mainFilter) return;
    prepareFilterPanel(mainFilter);
    const filterButton = document.querySelector(".sort_btn-check");
    if (!filterButton) return;
    overlay = document.createElement("div");
    overlay.className = "filter_overlay";
    overlay.innerHTML = `
      <div class="filter_popup" role="dialog" aria-modal="true" aria-label="Bộ lọc tìm kiếm">
        <div class="filter_popup-header"><span>BỘ LỌC TÌM KIẾM</span><button type="button" class="filter_close" aria-label="Đóng"><span class="material-symbols-outlined">close</span></button></div>
        <div class="filter_popup-content"></div>
      </div>`;
      //copy bộ lọc chính
    filterClone = mainFilter.cloneNode(true);
    filterClone.classList.remove("body_left");
    filterClone.classList.add("filter_clone");
    filterClone.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
    overlay.querySelector(".filter_popup-content").appendChild(filterClone);
    document.body.appendChild(overlay);
    prepareFilterPanel(filterClone);

    const close = () => {
        overlay.classList.remove("show");
        document.body.classList.remove("filter-open");
        selectedRating = filterState.rating;
        setRating(mainFilter, selectedRating);
        setRating(filterClone, selectedRating);
        activePanel = mainFilter;
    };
    filterButton.addEventListener("click", () => {
        copyPanelValues(mainFilter, filterClone);
        //đặt bản sao thành bộ lọc hoạt động
        activePanel = filterClone;
        overlay.classList.add("show");
        document.body.classList.add("filter-open");
    });
    overlay.querySelector(".filter_close").addEventListener("click", close);
    overlay.addEventListener("click", event => { if (event.target === overlay) close(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
    //nếu màn hình 1025px trở lên thì tự đóng
    window.matchMedia("(min-width: 1025px)").addEventListener("change", event => { if (event.matches) close(); });
    mainFilter.addEventListener("click", event => {
        if (event.target.closest(".apply")) activePanel = mainFilter;
        if (event.target.closest(".catalog-clear-filters")) activePanel = mainFilter;
    }, true);
    document.getElementById("product")?.addEventListener("click", event => {
        const card = event.target.closest("[data-catalog-product-id]");
        if (!card) return;
        window.location.href = `CT_product.html?id=${encodeURIComponent(card.dataset.catalogProductId)}`;
    });
}

function applyCatalogSearch(keyword) {
    currentKeyword = String(keyword ?? new URLSearchParams(window.location.search).get("search") ?? "").trim();
    currentPage = 1;
    renderPage();
}

function initializeCatalog() {
    setupFilterPopup();
    setupSorting();
    setupPagination();
    const categoryFromUrl = new URLSearchParams(window.location.search).get("category");
    if (categoryFromUrl) {
        const input = [...(mainFilter?.querySelectorAll("input[data-catalog-category]") || [])]
            .find(item => item.dataset.catalogCategory === categoryFromUrl);
        if (input) input.checked = true;
    }
    if (mainFilter) {
        filterState.categories = readPanelFilters(mainFilter).categories;
        filterState.locations = readPanelFilters(mainFilter).locations;
        filterState.minPrice = readPanelFilters(mainFilter).minPrice;
        filterState.maxPrice = readPanelFilters(mainFilter).maxPrice;
    }
    //cho phép phần khác gọi hàm tìm kiếm
    window.applyCatalogSearch = applyCatalogSearch;
    window.addEventListener("popstate", () => applyCatalogSearch());
    renderPage();
}

initializeCatalog();
