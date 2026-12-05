import { getSellerOrders, orderKey } from "./order.js";
import { getProductList } from "./product.js";
import { getShopList } from "./seller.js";

const sameId = (a, b) => a != null && b != null && String(a).trim() !== "" && String(a) === String(b);

export function readDashboardContext() {
  const raw = sessionStorage.getItem("currentSeller") || localStorage.getItem("currentSeller");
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

export function getOrderTimestamp(order) {
  const value = order.createdAt;
  if (value != null && value !== "") {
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
          && hour <= 23 && minute <= 59 && second <= 59) time = Date.parse(value);
      }
    }
    if (Number.isFinite(time) && time > 0 && Number.isFinite(new Date(time).getTime())) return time;
  }
  const idTime = String(order.orderId || "").match(/^NM(\d{13})(?:-|$)/);
  if (idTime && Number.isFinite(new Date(Number(idTime[1])).getTime())) return Number(idTime[1]);
  const text = String(order.date || "");
  const date = text.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|[,\s])/);
  if (!date) return NaN;
  const clock = text.match(/(?:^|[,\s])(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  const [day, month, year] = date.slice(1).map(Number);
  const hour = Number(clock?.[1] || 0), minute = Number(clock?.[2] || 0), second = Number(clock?.[3] || 0);
  const parsed = new Date(year, month - 1, day, hour, minute, second);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
    && parsed.getHours() === hour && parsed.getMinutes() === minute && parsed.getSeconds() === second
    ? parsed.getTime() : NaN;
}

export function shiftDays(date, count) {
  const result = new Date(date);
  result.setDate(result.getDate() + count);
  return result;
}

export function getDashboardPeriod(mode, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!["today", "yesterday", "days7", "days30"].includes(mode)) mode = "today";
  const days = mode === "days7" ? 7 : mode === "days30" ? 30 : 1;
  const start = shiftDays(today, mode === "yesterday" ? -1 : 1 - days);
  const end = mode === "yesterday" ? today : new Date(now.getTime() + 1);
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

export function describeTrend(current, previous, comparison) {
  if (current === previous) return { text: "Không đổi " + comparison, tone: "text-secondary" };
  if (previous === 0) return { text: "↑ Tăng từ 0 " + comparison, tone: "text-success" };
  const change = (current - previous) / previous * 100;
  return {
    text: (change > 0 ? "↑ +" : "↓ ") + change.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "% " + comparison,
    tone: change > 0 ? "text-success" : "text-danger"
  };
}

export function revenueSeries(orders, period, previous = false) {
  const start = previous ? period.previousStart : period.start;
  const end = previous ? period.previousEnd : period.end;
  const hourly = period.days === 1;
  const count = hourly ? 8 : period.days;
  const boundaries = Array.from({ length: count }, (_, index) => {
    if (!hourly) return shiftDays(new Date(start), index).getTime();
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

export function loadSellerMetrics(now = new Date()) {
  const context = readDashboardContext();
  const model = shopDashboardData(context, getSellerOrders(), getProductList(), now);
  return { context, model };
}
