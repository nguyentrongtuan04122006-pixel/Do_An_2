import { loadSellerMetrics, getDashboardPeriod, getOrderTimestamp, describeTrend, revenueSeries } from "./seller_metrics.js";
import { escapeProductHtml, isValidProductImage } from "./product.js";
import { orderStatuses } from "./order.js";

const find = id => document.getElementById(id);
const countText = value => Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 0 });
const moneyText = value => countText(value) + "₫";
const numeric = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
const returnStatuses = new Set(["tra_hang", "cho_nhan_tra", "da_hoan"]);
const metricIds = ["kpiRevenue", "kpiNetRevenue", "kpiRefund", "kpiProfit", "kpiMargin", "kpiOrders", "kpiAOV", "kpiSuccessRate", "kpiCancelRate", "kpiReturnRate", "statementGross", "statementDiscount", "statementNet", "kpiTotalOrders", "kpiShippingOrders", "kpiDeliveredOrders", "kpiDeliveryRate", "kpiCancelledOrders", "kpiCancelRateOrders", "kpiReturnedOrders", "kpiReturnRateOrders", "reportCancelledReturnTotal", "reportPeakHour"];
const trendIds = ["kpiRevenueTrend", "kpiOrdersTrend", "kpiSuccessTrend", "kpiTotalOrdersTrend", "kpiDeliveredTrend", "kpiCancelledTrend"];
const reportViews = {
    doanh_thu: {
        view: "viewRevenue", button: "btnViewRevenue", label: "Doanh Thu Bán Hàng",
        title: "Báo Cáo Doanh Thu Bán Hàng",
        subtitle: "Doanh số đơn đã giao và kết quả bán hàng thực tế của gian hàng"
    },
    don_hang: {
        view: "viewOrders", button: "btnViewOrders", label: "Thống Kê Đơn Hàng",
        title: "Thống Kê Đơn Hàng & Vận Hành",
        subtitle: "Theo dõi số đơn, trạng thái và kết quả xử lý thực tế của gian hàng"
    },
    canh_bao_kho: {
        view: "viewInventory", button: "btnViewInventory", label: "Cảnh Báo Tồn Kho",
        title: "Cảnh Báo Tồn Kho",
        subtitle: "Theo dõi hàng sắp hết và hết hàng để chủ động bổ sung tồn kho cho gian hàng"
    }
};

// Chuyển giữa các báo cáo doanh thu, đơn hàng và cảnh báo tồn kho.
function switchReportView(mode) {
    if (!Object.prototype.hasOwnProperty.call(reportViews, mode)) mode = "doanh_thu";
    const currentView = reportViews[mode];
    const reportBreadcrumb = find("reportBreadcrumbCurrent");
    Object.entries(reportViews).forEach(([key, config]) => {
        const active = key === mode;
        find(config.view).classList.toggle("active", active);
        const button = find(config.button);
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
    });
    if (reportBreadcrumb) reportBreadcrumb.textContent = currentView.label;
    setText("reportMainTitle", currentView.title);
    setText("reportSubTitle", currentView.subtitle);
    document.title = currentView.title + " - NovaMall Seller Hub";

    // Tồn kho phản ánh dữ liệu hiện tại, không phụ thuộc kỳ báo cáo.
    find("reportTimeTabs").classList.toggle("d-none", mode === "canh_bao_kho");
    find("reportDatePicker").classList.toggle("d-none", mode === "canh_bao_kho");
    const newUrl = new URL(window.location);
    newUrl.searchParams.set("status", mode);
    window.history.replaceState({}, "", newUrl);
    syncSidebarActive(mode);
    window.dispatchEvent(new CustomEvent("seller-report-viewchange", { detail: { mode } }));
}

// Đồng bộ menu active trong sidebar khi chuyển tab.
function syncSidebarActive(statusVal) {
    document.querySelectorAll(".seller-sidebar__link").forEach(link => {
        const href = link.getAttribute("href");
        if (href && href.includes("seller_report.html")) {
            link.classList.toggle("active", href.includes("status=" + statusVal));
        }
    });
}

function initReportNavigation() {
    Object.entries(reportViews).forEach(([mode, config]) => {
        find(config.button).addEventListener("click", () => switchReportView(mode));
    });
    find("btnExportReport").addEventListener("click", () => window.print());
    const statusParam = new URLSearchParams(window.location.search).get("status");
    switchReportView(statusParam);
}

function setText(id, text) {
    const element = find(id);
    if (element) element.textContent = text;
}

function percent(part, total) {
    return total > 0 ? (part / total * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%" : "—";
}

function timestamp(order) {
    return Number.isFinite(order.dashboardTime) ? order.dashboardTime : getOrderTimestamp(order);
}

function getReportPeriod(mode, now = new Date()) {
    if (mode !== "month") return getDashboardPeriod(mode, now);
    const year = now.getFullYear(), month = now.getMonth();
    const start = new Date(year, month, 1).getTime();
    const previousStart = new Date(year, month - 1, 1).getTime();
    const previousEquivalent = new Date(year, month - 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds()).getTime() + 1;
    return {
        mode, start, end: now.getTime() + 1, previousStart,
        previousEnd: Math.min(start, previousEquivalent),
        days: new Date(year, month + 1, 0).getDate(),
        currentLabel: "Tháng này", previousLabel: "Tháng trước (cùng khoảng ngày)", comparison: "so với tháng trước"
    };
}

function ordersInPeriod(orders, start, end) {
    return orders.filter(order => timestamp(order) >= start && timestamp(order) < end);
}

function summarizeReportOrders(orders) {
    const delivered = orders.filter(order => order.statusCode === "da_giao");
    return {
        count: orders.length, delivered,
        deliveredCount: delivered.length,
        cancelled: orders.filter(order => order.statusCode === "da_huy").length,
        returned: orders.filter(order => returnStatuses.has(order.statusCode)).length,
        shipping: orders.filter(order => order.statusCode === "dang_giao").length,
        revenue: delivered.reduce((sum, order) => sum + numeric(order.totalAmount), 0),
        gross: delivered.reduce((sum, order) => sum + numeric(order.subtotalAmount), 0),
        discount: delivered.reduce((sum, order) => sum + numeric(order.discountAmount), 0)
    };
}

function setTrend(id, current, previous, comparison, lowerIsBetter = false) {
    const element = find(id);
    if (!element) return;
    const trend = describeTrend(current, previous, comparison);
    element.textContent = trend.text;
    element.classList.remove("up", "down", "text-success", "text-danger", "text-secondary");
    const tone = current === previous ? "text-secondary"
        : (lowerIsBetter ? current < previous : current > previous) ? "text-success" : "text-danger";
    element.classList.add(tone);
}

function dateLabel(time) {
    return new Date(time).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function periodRange(start, end) {
    return dateLabel(start) + " – " + dateLabel(Math.max(start, end - 1));
}

function reportProductNameKey(name) {
    return String(name ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi-VN");
}

// Phân bổ số tiền sau voucher theo tỷ trọng tiền hàng, giữ đúng tổng tiền làm tròn.
function allocateReportItems(order, productMap) {
    if (!Array.isArray(order.items) || !order.items.length) return { rows: [], missing: true };
    const rows = [];
    for (const item of order.items) {
        const price = Number(item?.price), quantity = Number(item?.quantity);
        if (!item || item.price == null || item.price === "" || !Number.isFinite(price) || price < 0
            || !Number.isSafeInteger(quantity) || quantity <= 0) return { rows: [], missing: true };
        // productId là mã sản phẩm gốc; id có thể là mã riêng của dòng/biến thể.
        const id = item.productId ?? item.id;
        const product = productMap.get(String(id)) || {};
        rows.push({
            key: id != null ? "id:" + String(id) : JSON.stringify([item.name, item.sku, item.category]),
            nameKey: reportProductNameKey(product.name || item.name),
            name: product.name || item.name || "Chưa có tên sản phẩm",
            sku: product.sku || item.sku || "Chưa có SKU",
            category: item.category || product.category || "Chưa phân loại",
            image: product.image || item.image || "", quantity, gross: price * quantity, net: 0
        });
    }
    const gross = rows.reduce((sum, row) => sum + row.gross, 0);
    const total = Math.round(numeric(order.totalAmount));
    if (!Number.isFinite(gross) || (gross === 0 && total > 0)) return { rows: [], missing: true };
    if (gross > 0) {
        const portions = rows.map((row, index) => {
            const exact = total * (row.gross / gross);
            row.net = Math.floor(exact);
            return { index, remainder: exact - row.net };
        }).sort((a, b) => b.remainder - a.remainder || a.index - b.index);
        const remaining = total - rows.reduce((sum, row) => sum + row.net, 0);
        for (let index = 0; index < remaining; index++) rows[portions[index % portions.length].index].net++;
    }
    return { rows, missing: false };
}

function addReportProduct(target, row) {
    target.quantity += row.quantity;
    target.gross += row.gross;
    target.net += row.net;
    for (const value of row.skus || [row.sku]) {
        const sku = String(value ?? "").trim();
        if (sku && sku !== "Chưa có SKU" && !target.skus.includes(sku)) target.skus.push(sku);
    }
}

export function aggregateReportProducts(orders, products) {
    const productMap = new Map(products.map(product => [String(product.id), product]));
    const ranked = new Map(), categories = new Map();
    let missing = 0;
    for (const order of orders) {
        const allocation = allocateReportItems(order, productMap);
        if (allocation.missing) missing++;
        for (const row of allocation.rows) {
            if (!ranked.has(row.key)) ranked.set(row.key, { ...row, skus: [], quantity: 0, gross: 0, net: 0 });
            addReportProduct(ranked.get(row.key), row);
            categories.set(row.category, (categories.get(row.category) || 0) + row.net);
        }
    }
    // Dữ liệu đã được lọc theo gian hàng. Gộp tiếp tên đầy đủ để các mã cũ,
    // mã biến thể hoặc dòng thiếu ID của cùng sản phẩm không lặp trong bảng.
    const byName = new Map();
    for (const row of ranked.values()) {
        const key = row.nameKey ? "name:" + row.nameKey : row.key;
        if (!byName.has(key)) byName.set(key, row);
        else addReportProduct(byName.get(key), row);
    }
    return {
        ranked: [...byName.values()].sort((a, b) => b.net - a.net || b.quantity - a.quantity || String(a.name).localeCompare(String(b.name), "vi")),
        categories: [...categories].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "vi")), missing
    };
}

function emptyRow(columns, message) {
    return `<tr><td colspan="${columns}" class="text-center text-secondary py-4">${escapeProductHtml(message)}</td></tr>`;
}

function renderReportProducts(summary, products) {
    const aggregate = aggregateReportProducts(summary.delivered, products);
    const allocationNote = aggregate.missing ? `<p class="small text-warning-emphasis mt-3 mb-0">${countText(aggregate.missing)} đơn đã giao chưa đủ thông tin sản phẩm để phân bổ doanh số chi tiết.</p>` : "";
    find("reportCategoryRevenue").innerHTML = aggregate.categories.length
        ? aggregate.categories.map(([category, value], index) => `<div class="category-progress-item"><div class="category-progress-info"><span class="category-progress-name">${escapeProductHtml(category)}</span><span class="category-progress-val">${moneyText(value)} (${percent(value, summary.revenue)})</span></div><div class="category-progress-bar"><div class="category-progress-fill c${index % 4 + 1}" style="width:${summary.revenue > 0 ? Math.max(0, Math.min(100, value / summary.revenue * 100)) : 0}%"></div></div></div>`).join("") + allocationNote
        : `<p class="report-data-unavailable mb-0">${summary.deliveredCount ? "Chưa đủ dữ liệu sản phẩm của đơn đã giao để phân loại." : "Chưa có doanh số từ đơn đã giao trong kỳ."}</p>`;
    find("reportTopProductsBody").innerHTML = aggregate.ranked.length
        ? aggregate.ranked.slice(0, 10).map((product, index) => {
            const image = typeof product.image === "string" && isValidProductImage(product.image)
                ? `<img class="product-img" src="${escapeProductHtml(product.image)}" alt="" loading="lazy">` : '<span class="product-img d-inline-flex align-items-center justify-content-center text-secondary material-symbols-outlined" aria-hidden="true">image</span>';
            return `<tr><td><span class="rank-badge ${["gold", "silver", "bronze"][index] || "normal"}">${index + 1}</span></td><td><div class="product-cell">${image}<div><div class="product-info-name">${escapeProductHtml(product.name)}</div></div></div></td><td>${countText(product.quantity)}</td><td>${moneyText(product.gross)}</td><td>${moneyText(Math.max(0, product.gross - product.net))}</td><td><strong class="text-primary">${moneyText(product.net)}</strong></td><td>${percent(product.net, summary.revenue)}</td></tr>`;
        }).join("") + (aggregate.missing ? emptyRow(7, `${aggregate.missing} đơn chưa đủ thông tin để phân bổ doanh số sản phẩm.`) : "")
        : emptyRow(7, summary.deliveredCount ? "Chưa đủ dữ liệu chi tiết sản phẩm của đơn đã giao." : "Chưa có sản phẩm đã giao trong kỳ.");
}

function renderCategoryOrders(orders, products) {
    const productMap = new Map(products.map(product => [String(product.id), product]));
    const categories = new Map();
    orders.forEach(order => {
        const inOrder = new Map();
        for (const item of Array.isArray(order.items) ? order.items : []) {
            const product = productMap.get(String(item?.productId ?? item?.id)) || {};
            const category = item?.category || product.category || "Chưa phân loại";
            if (!inOrder.has(category)) inOrder.set(category, { quantity: 0, unknown: false });
            const group = inOrder.get(category), quantity = Number(item?.quantity);
            if (Number.isSafeInteger(quantity) && quantity > 0) group.quantity += quantity;
            else group.unknown = true;
        }
        if (!inOrder.size) inOrder.set("Chưa phân loại", { quantity: 0, unknown: true });
        for (const [category, item] of inOrder) {
            if (!categories.has(category)) categories.set(category, { count: 0, quantity: 0, delivered: 0, deliveredQuantity: 0, cancelled: 0, unknown: false });
            const group = categories.get(category);
            group.count++;
            group.quantity += item.quantity;
            group.unknown ||= item.unknown;
            if (order.statusCode === "da_giao") { group.delivered++; group.deliveredQuantity += item.quantity; }
            if (order.statusCode === "da_huy") group.cancelled++;
        }
    });
    find("reportCategoryOrdersBody").innerHTML = categories.size
        ? [...categories].sort((a, b) => b[1].count - a[1].count || String(a[0]).localeCompare(String(b[0]), "vi")).map(([name, group]) => `<tr><td><strong>${escapeProductHtml(name)}</strong></td><td>${countText(group.count)}</td><td>${group.unknown ? "—" : countText(group.quantity)}</td><td>${countText(group.delivered)}</td><td>${group.unknown ? "—" : countText(group.deliveredQuantity)}</td><td>${percent(group.delivered, group.count)}</td><td>${percent(group.cancelled, group.count)}</td></tr>`).join("")
        : emptyRow(7, "Chưa có đơn hàng trong kỳ.");
}

function chartScale(values) {
    const max = Math.max(1, ...values.filter(value => Number.isFinite(value)));
    const step = 10 ** Math.floor(Math.log10(max));
    return Math.ceil(max / step) * step;
}

function svgText(x, y, text, anchor = "middle") {
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" class="report-chart-axis-text">${escapeProductHtml(text)}</text>`;
}

function compactNumber(value) {
    return Number(value).toLocaleString("vi-VN", { notation: "compact", maximumFractionDigits: 1 });
}

function renderRevenueReportChart(orders, period) {
    const current = revenueSeries(orders, period), previous = revenueSeries(orders, period, true);
    const ceiling = chartScale([...current.values, ...previous.values]);
    const left = 64, right = 824, top = 22, bottom = 202;
    const x = index => left + index * (right - left) / Math.max(1, current.values.length - 1);
    const y = value => bottom - value / ceiling * (bottom - top);
    let svg = '<title>Doanh số đơn đã giao, theo ngày đặt đơn của shop</title>';
    for (let index = 0; index <= 3; index++) {
        const value = ceiling * index / 3, axisY = y(value);
        svg += `<line x1="${left}" y1="${axisY}" x2="${right}" y2="${axisY}" class="report-chart-grid"/>` + svgText(left - 8, axisY + 4, compactNumber(value), "end");
    }
    for (const [series, color, dashed] of [[previous, "#94a3b8", true], [current, "#2563eb", false]]) {
        let path = "", connected = false;
        series.values.forEach((value, index) => {
            if (!Number.isFinite(value)) { connected = false; return; }
            path += `${connected ? " L" : " M"}${x(index).toFixed(2)} ${y(value).toFixed(2)}`;
            connected = true;
        });
        if (path) svg += `<path d="${path.trim()}" fill="none" stroke="${color}" stroke-width="${dashed ? 2 : 3}"${dashed ? ' stroke-dasharray="5 4"' : ""}/>`;
        series.values.forEach((value, index) => {
            if (Number.isFinite(value)) svg += `<circle cx="${x(index).toFixed(2)}" cy="${y(value).toFixed(2)}" r="3" fill="${color}"><title>${escapeProductHtml((dashed ? period.previousLabel : period.currentLabel) + ": " + series.labels[index] + " · " + moneyText(value))}</title></circle>`;
        });
    }
    const every = Math.max(1, Math.ceil(current.labels.length / 7));
    current.labels.forEach((label, index) => { if (index % every === 0 || index === current.labels.length - 1) svg += svgText(x(index), 228, label); });
    find("reportRevenueChart").innerHTML = svg;
    const empty = ![...current.values, ...previous.values].some(value => Number(value) > 0);
    find("reportRevenueChartEmpty").hidden = !empty;
    setText("reportRevenueChartEmpty", "Chưa có doanh số từ đơn đã giao trong hai kỳ đang so sánh.");
    setText("reportCurrentLegend", period.currentLabel + " (" + periodRange(period.start, period.end) + ")");
    setText("reportPreviousLegend", period.previousLabel + " (" + periodRange(period.previousStart, period.previousEnd) + ")");
}

function renderHourlyOrders(orders) {
    const hours = Array(24).fill(0);
    orders.forEach(order => { hours[new Date(timestamp(order)).getHours()]++; });
    const ceiling = Math.max(3, Math.ceil(chartScale(hours) / 3) * 3), left = 50, right = 830, top = 20, bottom = 203;
    const width = (right - left) / 24;
    let svg = '<title>Số đơn đặt theo giờ trong kỳ của shop</title>';
    for (let index = 0; index <= 3; index++) {
        const value = ceiling * index / 3, axisY = bottom - value / ceiling * (bottom - top);
        svg += `<line x1="${left}" y1="${axisY}" x2="${right}" y2="${axisY}" class="report-chart-grid"/>` + svgText(left - 8, axisY + 4, countText(value), "end");
    }
    hours.forEach((count, hour) => {
        const height = count / ceiling * (bottom - top), x = left + hour * width + 3;
        svg += `<rect x="${x.toFixed(2)}" y="${(bottom - height).toFixed(2)}" width="${(width - 6).toFixed(2)}" height="${height.toFixed(2)}" rx="3" fill="#2563eb"><title>${hour}h: ${countText(count)} đơn</title></rect>`;
        if (hour % 3 === 0 || hour === 23) svg += svgText(x + (width - 6) / 2, 228, hour + "h");
    });
    find("reportHourlyChart").innerHTML = svg;
    find("reportHourlyEmpty").hidden = orders.length > 0;
    setText("reportHourlyEmpty", "Chưa có đơn phát sinh trong kỳ để phân tích khung giờ.");
    const peak = Math.max(...hours);
    setText("reportPeakHour", peak ? `Cao nhất: ${hours.indexOf(peak)}h (${countText(peak)} đơn)` : "Chưa có đơn trong kỳ");
}

function renderStatusDistribution(orders) {
    const counts = new Map(Object.keys(orderStatuses).map(status => [status, 0]));
    orders.forEach(order => counts.set(order.statusCode, (counts.get(order.statusCode) || 0) + 1));
    find("reportStatusDistribution").innerHTML = orders.length ? [...counts].filter(([, count]) => count > 0).map(([status, count]) => `<div class="report-status-item"><div class="d-flex justify-content-between gap-2 small mb-1"><span>${escapeProductHtml(orderStatuses[status] || "Chưa xác định")}</span><strong>${countText(count)} (${percent(count, orders.length)})</strong></div><progress class="report-status-progress" value="${count}" max="${orders.length}" aria-label="${escapeProductHtml(orderStatuses[status] || "Chưa xác định")}">${percent(count, orders.length)}</progress></div>`).join("") : '<p class="report-data-unavailable mb-0">Chưa có đơn hàng trong kỳ.</p>';
}

function renderSellerReports(data, period) {
    const orders = ordersInPeriod(data.model.orders, period.start, period.end);
    const previousOrders = ordersInPeriod(data.model.orders, period.previousStart, period.previousEnd);
    const summary = summarizeReportOrders(orders), previous = summarizeReportOrders(previousOrders);
    const shopName = data.context.shop.name || data.context.seller.shopName || "Gian hàng hiện tại";
    const excluded = data.model.undated ? ` Không đưa ${countText(data.model.undated)} đơn thiếu ngày hợp lệ hoặc có ngày tương lai vào kỳ báo cáo.` : "";
    setText("reportRevenueScopeNote", `${shopName} · Theo ngày đặt đơn; chỉ tính doanh số phần đơn của shop đã giao, sau giảm giá. Tỷ lệ tính trên tổng đơn phát sinh trong kỳ.${excluded}`);
    setText("reportOrdersScopeNote", `${shopName} · Tổng đơn tạo trong kỳ, gồm cả đơn đã hủy và trả hàng; phân loại theo trạng thái hiện tại.${excluded}`);
    setText("dateRangeText", periodRange(period.start, period.end));
    setText("kpiRevenue", moneyText(summary.revenue));
    setText("kpiNetRevenue", moneyText(summary.revenue));
    setText("kpiOrders", countText(summary.deliveredCount) + " đơn");
    setText("kpiAOV", summary.deliveredCount ? moneyText(summary.revenue / summary.deliveredCount) : "—");
    setText("kpiSuccessRate", percent(summary.deliveredCount, summary.count));
    setText("kpiCancelRate", percent(summary.cancelled, summary.count));
    setText("kpiReturnRate", percent(summary.returned, summary.count));
    setText("statementGross", moneyText(summary.gross));
    setText("statementDiscount", (summary.discount > 0 ? "−" : "") + moneyText(summary.discount));
    setText("statementNet", moneyText(summary.revenue));
    setText("kpiTotalOrders", countText(summary.count) + " đơn");
    setText("kpiShippingOrders", countText(summary.shipping));
    setText("kpiDeliveredOrders", countText(summary.deliveredCount) + " đơn");
    setText("kpiDeliveryRate", percent(summary.deliveredCount, summary.count));
    setText("kpiCancelledOrders", countText(summary.cancelled) + " đơn");
    setText("kpiCancelRateOrders", percent(summary.cancelled, summary.count));
    setText("kpiReturnedOrders", countText(summary.returned) + " đơn");
    setText("kpiReturnRateOrders", percent(summary.returned, summary.count));
    setText("reportCancelledReturnTotal", countText(summary.cancelled + summary.returned) + " đơn");
    ["kpiProfit", "kpiMargin", "kpiRefund"].forEach(id => setText(id, "—"));
    setTrend("kpiRevenueTrend", summary.revenue, previous.revenue, period.comparison);
    setTrend("kpiOrdersTrend", summary.deliveredCount, previous.deliveredCount, period.comparison);
    setTrend("kpiTotalOrdersTrend", summary.count, previous.count, period.comparison);
    setTrend("kpiDeliveredTrend", summary.deliveredCount, previous.deliveredCount, period.comparison);
    setTrend("kpiCancelledTrend", summary.cancelled, previous.cancelled, period.comparison, true);
    const successTrend = find("kpiSuccessTrend");
    successTrend.classList.remove("text-success", "text-danger", "text-secondary");
    successTrend.classList.add("text-secondary");
    if (summary.count && previous.count) {
        const change = (summary.deliveredCount / summary.count - previous.deliveredCount / previous.count) * 100;
        successTrend.textContent = (change > 0 ? "+" : "") + change.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " điểm % " + period.comparison;
    } else successTrend.textContent = "Chưa đủ dữ liệu so sánh tỷ lệ";
    renderRevenueReportChart(data.model.orders, period);
    renderReportProducts(summary, data.model.products || []);
    renderCategoryOrders(orders, data.model.products || []);
    renderHourlyOrders(orders);
    renderStatusDistribution(orders);
}

function clearSellerReports(message) {
    metricIds.forEach(id => setText(id, "—"));
    trendIds.forEach(id => { setText(id, "Chưa tải được dữ liệu"); const element = find(id); if (element) { element.classList.remove("up", "down", "text-success", "text-danger"); element.classList.add("text-secondary"); } });
    ["reportRevenueScopeNote", "reportOrdersScopeNote"].forEach(id => setText(id, "Chưa tải được dữ liệu của gian hàng."));
    ["reportRevenueChart", "reportHourlyChart"].forEach(id => { find(id).innerHTML = ""; });
    ["reportCategoryRevenue", "reportStatusDistribution"].forEach(id => { find(id).innerHTML = '<p class="report-data-unavailable mb-0">Chưa tải được dữ liệu.</p>'; });
    ["reportTopProductsBody", "reportCategoryOrdersBody"].forEach(id => { find(id).innerHTML = emptyRow(7, "Chưa tải được dữ liệu. Vui lòng kiểm tra thông báo và thử lại."); });
    ["reportRevenueChartEmpty", "reportHourlyEmpty"].forEach(id => { find(id).hidden = false; setText(id, "Chưa tải được dữ liệu."); });
    ["sellerRevenueNotice", "sellerOrdersNotice"].forEach(id => { const notice = find(id); notice.textContent = message; notice.hidden = false; });
}

function initSellerReports() {
    let mode = "days30";
    function reload() {
        const now = new Date(), period = getReportPeriod(mode, now);
        setText("dateRangeText", periodRange(period.start, period.end));
        try {
            const data = loadSellerMetrics(now);
            renderSellerReports(data, period);
            ["sellerRevenueNotice", "sellerOrdersNotice"].forEach(id => { find(id).hidden = true; find(id).textContent = ""; });
        } catch (error) {
            clearSellerReports(error instanceof SyntaxError ? "Dữ liệu đăng nhập, gian hàng hoặc đơn hàng không hợp lệ. Vui lòng kiểm tra rồi tải lại." : error instanceof Error ? error.message : "Không thể tải dữ liệu báo cáo.");
        }
    }
    document.querySelectorAll(".report-time-tab").forEach(tab => {
        tab.addEventListener("click", () => {
            const requested = tab.dataset.period;
            if (!["today", "days7", "days30", "month"].includes(requested)) return;
            mode = requested;
            document.querySelectorAll(".report-time-tab").forEach(button => {
                const active = button === tab;
                button.classList.toggle("active", active);
                button.setAttribute("aria-pressed", String(active));
            });
            reload();
        });
    });
    window.addEventListener("storage", event => {
        if (event.key === null || event.key?.startsWith("orders_user_") || ["currentSeller", "shopList", "productList", "userList"].includes(event.key)) reload();
    });
    window.addEventListener("focus", reload);
    window.addEventListener("seller-report-viewchange", reload);
    reload();
}

if (find("btnViewRevenue")) {
    initReportNavigation();
    initSellerReports();
}
