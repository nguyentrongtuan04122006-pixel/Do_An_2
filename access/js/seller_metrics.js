import { getSellerOrders, orderKey } from "./order.js";
import { getProductList } from "./product.js";
import { getShopList } from "./seller.js";

const sameId = (a, b) => a != null && b != null && String(a).trim() !== "" && String(a) === String(b);

export function readDashboardContext() {
  const raw = localStorage.getItem("currentSeller");
  if (!raw) throw new Error("Vui lòng đăng nhập người bán để xem số liệu của shop.");
  const seller = JSON.parse(raw);
  if (!seller || Array.isArray(seller) || seller.id == null || String(seller.id).trim() === "") {
    throw new Error("Phiên đăng nhập người bán không hợp lệ. Vui lòng đăng nhập lại.");
  }
  const shops = getShopList();
  if (!Array.isArray(shops)) throw new Error("Dữ liệu gian hàng không hợp lệ.");
  const ownedShops = shops.filter(shop => shop && sameId(shop.sellerId, seller.id));
  const shop = seller.shopId != null
    ? ownedShops.find(item => sameId(item.id, seller.shopId))
    : ownedShops[0];
  if (!shop) throw new Error("Không tìm thấy gian hàng của tài khoản người bán.");
  return { seller, shop, ownedShops };
}
// Xác định timestamp tạo đơn hàng từ createdAt
export function getOrderTimestamp(order) {
  const value = order?.createdAt;
  if (value == null || value === "") return NaN;

  let time = NaN;
  if (typeof value === "number" || /^\d+$/.test(String(value))) {
    time = Number(value);
  } else {
    const iso = String(value).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/);
    if (iso) {
      const [year, month, day, hour, minute, second] = iso.slice(1).map(part => Number(part || 0));
      const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
      const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      if (month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth[month - 1]
        && hour <= 23 && minute <= 59 && second <= 59) {
        time = Date.parse(value);
      }
    }
  }
  return Number.isFinite(time) && time > 0 && Number.isFinite(new Date(time).getTime())
    ? time
    : NaN;
}
//số ngày cộng or trừ
export function shiftDays(date, count) {
  const result = new Date(date);
  result.setDate(result.getDate() + count);
  return result;
}
//Xác định khoảng thời gian thống kê trên dashboard người bán.
export function getDashboardPeriod(mode, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!["today", "yesterday", "days7", "days30"].includes(mode)) mode = "today";
  const days = mode === "days7" ? 7 : mode === "days30" ? 30 : 1;
  const start = shiftDays(today, mode === "yesterday" ? -1 : 1 - days);
  const end = mode === "yesterday" ? today : new Date(now.getTime() + 1);
  // xđ ngày bắt đầu và kthuc kì trc
  const previousStart = shiftDays(start, -days);
  const previousEnd = shiftDays(end, -days);
  return {
    mode, days, start: start.getTime(), end: end.getTime(),
    previousStart: previousStart.getTime(), previousEnd: previousEnd.getTime(),
    currentLabel: ({ today: "Hôm nay", yesterday: "Hôm qua", days7: "7 ngày qua", days30: "30 ngày qua" })[mode],
    previousLabel: ({ today: "Hôm qua (cùng thời điểm)", yesterday: "Ngày trước hôm qua", days7: "7 ngày trước (cùng thời điểm)", days30: "30 ngày trước (cùng thời điểm)" })[mode],
    comparison: ({ today: "so với hôm qua", yesterday: "so với ngày trước hôm qua", days7: "so với 7 ngày trước", days30: "so với 30 ngày trước" })[mode]
  };
}
//tổng hợp dữ liệu
export function shopDashboardData(context, sourceOrders, sourceProducts, now = new Date()) {
  if (!Array.isArray(sourceOrders) || !Array.isArray(sourceProducts)) throw new Error("Dữ liệu đơn hàng hoặc sản phẩm không hợp lệ.");
  const seen = new Set();
  const orders = sourceOrders.filter(order => {
    if (!order || !sameId(order.sellerId, context.seller.id) || !sameId(order.shopId, context.shop.id)) return false;
    const key = orderKey(order);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(order => ({ ...order, dashboardTime: getOrderTimestamp(order) }));
  if (orders.some(order => order.totalAmount == null || order.totalAmount === ""
    || !Number.isFinite(Number(order.totalAmount)) || Number(order.totalAmount) < 0)) {
    throw new Error("Giá trị tiền của đơn hàng không hợp lệ. Vui lòng kiểm tra dữ liệu đơn trước khi xem thống kê.");
  }
  const products = sourceProducts.filter(product => product && sameId(product.sellerId, context.seller.id)
    && (sameId(product.shopId, context.shop.id) || (product.shopId == null && context.ownedShops.length === 1)));
  const timedOrders = orders.filter(order => Number.isFinite(order.dashboardTime) && order.dashboardTime <= now.getTime());
  const countStatus = statuses => orders.filter(order => statuses.includes(order.statusCode)).length;
  return {
    orders: timedOrders,
    products,
    undated: orders.length - timedOrders.length,
    todos: {
      todoPending: countStatus(["cho_xac_nhan"]),
      todoPickup: countStatus(["cho_lay"]),
      todoCancel: countStatus(["huy_cho_duyet"]),
      todoReturns: countStatus(["tra_hang", "cho_nhan_tra"]),
      todoOutOfStock: products.filter(product => (typeof product.stock === "number"
        || (typeof product.stock === "string" && product.stock.trim() !== "")) && Number(product.stock) === 0).length,
      todoLocked: products.filter(product => product.status === "TAM_KHOA").length
    }
  };
}

export function summarizeOrders(orders, start, end) {
  const inPeriod = orders.filter(order => order.dashboardTime >= start && order.dashboardTime < end);
  let revenue = 0;
  for (const order of inPeriod) {
    const amount = Number(order.totalAmount);
    if (order.statusCode === "da_giao" && Number.isFinite(amount) && amount >= 0) revenue += amount;
  }
  return { orders: inPeriod.length, revenue };
}
//Xác định mức tăng, giảm hoặc không thay đổi giữa hai số liệu thống kê.
export function describeTrend(current, previous, comparison) {
  if (current === previous) return { text: "Không đổi " + comparison, tone: "text-secondary" };
  if (previous === 0) return { text: "↑ Tăng từ 0 " + comparison, tone: "text-success" };
  const change = (current - previous) / previous * 100;
  return {
    text: (change > 0 ? "↑ +" : "↓ ") + change.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "% " + comparison,
    tone: change > 0 ? "text-success" : "text-danger"
  };
}
//Tổng hợp doanh thu theo từng mốc thời gian để hiển thị trên biểu đồ.
export function revenueSeries(orders, period, previous = false) {
  const start = previous ? period.previousStart : period.start;
  const end = previous ? period.previousEnd : period.end;
  const hourly = period.days === 1;
  const count = hourly ? 8 : period.days;
  //Tạo một mảng có count phần tử, trong đó index là vị trí của từng phần tử, bắt đầu từ 0.
  const boundaries = Array.from({ length: count }, (_, index) => {
    //thống kê nhiều ngày
    if (!hourly) return shiftDays(new Date(start), index).getTime();
    //1 ngày
    const point = new Date(start);
    point.setHours(index * 3, 0, 0, 0);
    return point.getTime();
  });
  const values = boundaries.map(time => time < end ? 0 : null);
  for (const order of orders) {
    if (order.statusCode !== "da_giao" || order.dashboardTime < start || order.dashboardTime >= end) continue;
    const amount = Number(order.totalAmount);
    if (!Number.isFinite(amount) || amount < 0) continue;
    for (let index = count - 1; index >= 0; index--) {
      if (order.dashboardTime >= boundaries[index]) {
        values[index] += amount;
        break;
      }
    }
  }
  return {
    values,
    labels: boundaries.map((time, index) => hourly ? String(index * 3).padStart(2, "0") + ":00"
      : new Date(time).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }))
  };
}
//lấy thông tin người bán và tổng hợp dữ liệu thống kê để hiển thị trên Dashboard.
export function loadSellerMetrics(now = new Date()) {
  const context = readDashboardContext();
  const model = shopDashboardData(context, getSellerOrders(), getProductList(), now);
  return { context, model };
}
