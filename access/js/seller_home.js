import { loadSellerMetrics, getDashboardPeriod, summarizeOrders, describeTrend, revenueSeries } from "./seller_metrics.js";

const numberFormat = new Intl.NumberFormat("vi-VN");
const moneyFormat = value => numberFormat.format(value) + "₫";

function renderRevenueChart(svg, emptyNotice, orders, period) {
  if (!svg) return;
  const current = revenueSeries(orders, period);
  const previous = revenueSeries(orders, period, true);
  const maximum = Math.max(0, ...current.values.filter(value => value != null), ...previous.values.filter(value => value != null));
  const unit = Math.pow(10, Math.floor(Math.log10(maximum || 1)));
  const topValue = Math.max(4, Math.ceil((maximum || 1) / unit) * unit);
  const left = 74, right = 925, top = 18, bottom = 175;
  const x = index => left + index / (current.values.length - 1) * (right - left);
  const y = value => bottom - value / topValue * (bottom - top);
  const axisNumber = value => {
    if (value >= 1e9) return (value / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tỷ";
    if (value >= 1e6) return (value / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tr";
    if (value >= 1e3) return (value / 1e3).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "k";
    return value.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
  };
  const path = values => {
    let drawing = false;
    return values.map((value, index) => {
      if (value == null) { drawing = false; return ""; }
      const command = drawing ? "L" : "M";
      drawing = true;
      return command + x(index).toFixed(2) + " " + y(value).toFixed(2);
    }).join(" ");
  };
  const grid = Array.from({ length: 5 }, (_, index) => {
    const value = topValue * index / 4;
    return '<line x1="' + left + '" y1="' + y(value) + '" x2="' + right + '" y2="' + y(value) + '" class="seller-chart__grid-line"/>'
      + '<text x="' + (left - 10) + '" y="' + (y(value) + 4) + '" text-anchor="end" class="seller-chart__axis-text">' + axisNumber(value) + "</text>";
  }).join("");
  const step = Math.max(1, Math.ceil((current.labels.length - 1) / 7));
  const labels = current.labels.map((label, index) => index % step === 0 || index === current.labels.length - 1
    ? '<text x="' + x(index) + '" y="207" text-anchor="middle" class="seller-chart__axis-text">' + label + "</text>" : "").join("");
  const dots = current.values.map((value, index) => value == null ? "" : '<circle cx="' + x(index) + '" cy="' + y(value)
    + '" r="3" fill="#1D4ED8"><title>' + current.labels[index] + ": " + moneyFormat(value) + "</title></circle>").join("");
  svg.innerHTML = '<title>Doanh số đơn đã giao theo ngày đặt đơn, so sánh hai kỳ. Đơn vị VNĐ.</title>' + grid
    + '<path d="' + path(previous.values) + '" fill="none" stroke="#38BDF8" stroke-width="2" stroke-dasharray="5 4"/>'
    + '<path d="' + path(current.values) + '" fill="none" stroke="#1D4ED8" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>'
    + dots + labels;
  if (emptyNotice) {
    emptyNotice.hidden = maximum > 0;
    emptyNotice.textContent = "Chưa có doanh số đơn đã giao trong hai kỳ so sánh.";
  }
}

function initSellerDashboard() {
  const find = id => document.getElementById(id);
  if (!find("dashboardTodayTab")) return;
  const tabs = [...document.querySelectorAll(".seller-filter-tab")];
  let selectedPeriod = tabs.find(tab => tab.classList.contains("active"))?.dataset.period || "today";
  const setText = (id, text) => { const element = find(id); if (element) element.textContent = text; };
  function setTrend(id, result) {
    setText(id, result.text);
    const wrapper = find(id + "Wrap");
    if (wrapper) {
      wrapper.classList.remove("text-success", "text-danger", "text-secondary");
      wrapper.classList.add(result.tone);
    }
  }
  function showUnavailableMetrics() {
    setText("kpiConversion", "—");
    setText("kpiTraffic", "—");
    setTrend("kpiConversionTrend", { text: "Chưa có dữ liệu lượt truy cập để tính", tone: "text-secondary" });
    setTrend("kpiTrafficTrend", { text: "Chưa có dữ liệu đo lượt truy cập", tone: "text-secondary" });
    setText("todoPromotions", "—");
  }
  function refreshDashboard() {
    const now = new Date();
    const period = getDashboardPeriod(selectedPeriod, now);
    const notice = find("sellerDashboardNotice");
    setText("dashboardTodayTab", "Hôm nay (đến " + now.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) + ")");
    showUnavailableMetrics();
    try {
      const { model } = loadSellerMetrics(now);
      const current = summarizeOrders(model.orders, period.start, period.end);
      const previous = summarizeOrders(model.orders, period.previousStart, period.previousEnd);
      setText("kpiRevenue", moneyFormat(current.revenue));
      setText("kpiOrders", numberFormat.format(current.orders) + " đơn");
      setTrend("kpiRevenueTrend", describeTrend(current.revenue, previous.revenue, period.comparison));
      setTrend("kpiOrdersTrend", describeTrend(current.orders, previous.orders, period.comparison));
      for (const [id, count] of Object.entries(model.todos)) setText(id, numberFormat.format(count));
      setText("dashboardPeriodNote", "Số liệu theo ngày đặt đơn, tính riêng phần hàng của shop sau giảm giá. Doanh số chỉ gồm đơn đã giao; so với kỳ trước"
        + (selectedPeriod === "yesterday" ? "." : " đến cùng thời điểm."));
      setText("revenueChartCurrentLabel", period.currentLabel);
      setText("revenueChartPreviousLabel", period.previousLabel);
      renderRevenueChart(find("sellerRevenueChart"), find("sellerChartEmpty"), model.orders, period);
      if (notice) {
        notice.hidden = model.undated === 0;
        notice.textContent = model.undated ? "Có " + numberFormat.format(model.undated)
          + " đơn có ngày đặt thiếu, không hợp lệ hoặc trong tương lai, chưa tính vào phân tích theo kỳ." : "";
      }
    } catch (error) {
      setText("kpiRevenue", "—");
      setText("kpiOrders", "—");
      setTrend("kpiRevenueTrend", { text: "Chưa tải được dữ liệu", tone: "text-secondary" });
      setTrend("kpiOrdersTrend", { text: "Chưa tải được dữ liệu", tone: "text-secondary" });
      for (const id of ["todoPending", "todoPickup", "todoCancel", "todoReturns", "todoOutOfStock", "todoLocked"]) setText(id, "—");
      setText("dashboardPeriodNote", "Chưa tải được dữ liệu của shop đang đăng nhập.");
      setText("revenueChartCurrentLabel", period.currentLabel);
      setText("revenueChartPreviousLabel", period.previousLabel);
      const svg = find("sellerRevenueChart");
      if (svg) svg.innerHTML = "";
      const empty = find("sellerChartEmpty");
      if (empty) { empty.hidden = false; empty.textContent = "Biểu đồ chưa có dữ liệu để hiển thị."; }
      if (notice) {
        notice.hidden = false;
        notice.textContent = error instanceof SyntaxError ? "Dữ liệu đăng nhập, gian hàng hoặc đơn hàng bị lỗi định dạng. Vui lòng kiểm tra rồi tải lại."
          : error instanceof Error ? error.message : "Không thể tải dữ liệu của shop. Vui lòng thử lại.";
      }
    }
  }
  tabs.forEach(tab => tab.addEventListener("click", () => {
    selectedPeriod = tab.dataset.period;
    tabs.forEach(item => {
      const active = item === tab;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    refreshDashboard();
  }));
  window.addEventListener("storage", event => {
    if (event.key === null || event.key?.startsWith("orders_user_")
      || ["currentSeller", "shopList", "productList", "userList"].includes(event.key)) refreshDashboard();
  });
  window.addEventListener("focus", refreshDashboard);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") refreshDashboard();
  });
  window.setInterval(() => {
    if (document.visibilityState !== "hidden") refreshDashboard();
  }, 60000);
  refreshDashboard();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initSellerDashboard);
else initSellerDashboard();
