import { getShopList } from "./seller.js";

const VOUCHER_STORAGE_KEY = "nova_vouchers";
const PENDING_VOUCHER_KEY = "nova_pending_voucher"; //tên key lưu voucher đang xử lý

function readJson(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key));
        return value == null ? fallback : value;
    } catch (error) {
        return fallback;
    }
}

function currentDateString() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function makeDemoVouchers() {
    //ds voucher mẫu
    const today = currentDateString();
    return [
        { id: "demo-nova-10", code: "NOVA10", title: "Ưu đãi thành viên", description: "Giảm 10% cho đơn hàng từ 200.000₫", discountType: "percent", discountValue: 10, maxDiscount: 70000, minOrder: 200000, quantity: 500, claimedCount: 0, startDate: today, endDate: "2026-12-31", scope: "platform", active: true, createdAt: Date.now() },
        { id: "demo-nova-30", code: "NOVA30K", title: "Voucher NovaMall", description: "Giảm 30.000₫ cho đơn hàng từ 300.000₫", discountType: "fixed", discountValue: 30000, maxDiscount: 0, minOrder: 300000, quantity: 300, claimedCount: 0, startDate: today, endDate: "2026-12-31", scope: "platform", active: true, createdAt: Date.now() },
        { id: "demo-nova-50", code: "NOVA50K", title: "Siêu ưu đãi cuối năm", description: "Giảm 50.000₫ cho đơn hàng từ 500.000₫", discountType: "fixed", discountValue: 50000, maxDiscount: 0, minOrder: 500000, quantity: 150, claimedCount: 0, startDate: today, endDate: "2026-12-31", scope: "platform", active: true, createdAt: Date.now() }
    ];
}

export function getVouchers() {
    const saved = readJson(VOUCHER_STORAGE_KEY, null);
    if (Array.isArray(saved)) return saved;
    const initial = makeDemoVouchers();
    saveVouchers(initial);
    return initial;
}

export function saveVouchers(vouchers) {
    localStorage.setItem(VOUCHER_STORAGE_KEY, JSON.stringify(vouchers));
}

export function getCurrentVoucherUser() {
    try {
        return JSON.parse(localStorage.getItem("currentUser"));
    } catch (error) {
        return null;
    }
}

export function getCurrentSeller() {
    try {
        return JSON.parse(sessionStorage.getItem("currentSeller") || localStorage.getItem("currentSeller"));
    } catch (error) {
        return null;
    }
}

function userId(user = getCurrentVoucherUser()) {
    return user && (user.id || user.account || user.email);
}

function claimsStorageKey(user = getCurrentVoucherUser()) {
    const id = userId(user);
    return id ? `nova_voucher_claims_${id}` : null;
}
// lấy ds voucher ng dùng đã thu thập
export function getVoucherClaims(user = getCurrentVoucherUser()) {
    const key = claimsStorageKey(user);
    return key ? readJson(key, []) : [];
}
// lưu ds voucher đã thu thập
function saveVoucherClaims(claims, user = getCurrentVoucherUser()) {
    const key = claimsStorageKey(user);
    if (!key) throw new Error("Vui lòng đăng nhập để lưu voucher.");
    localStorage.setItem(key, JSON.stringify(claims));
}
//ktra ng dùng đã thu thập voucher cụ thể nào chưa
export function getVoucherClaim(voucherId, user = getCurrentVoucherUser()) {
    return getVoucherClaims(user).find(claim => claim.voucherId === voucherId) || null;
}
//ktra trạng thái voucher
export function getVoucherState(voucher) {
    const today = currentDateString();
    // nếu trạng thái bị hủy khác null thì đã bị hủy
    if (voucher.cancelledAt != null) return "cancelled";
    // chưa đc kích hoạt
    if (!voucher.active) return "inactive";
    // sắp ra mắt
    if (today < voucher.startDate) return "upcoming";
    //hết hạn
    if (today > voucher.endDate) return "expired";
    // hết hàng
    if (Number(voucher.claimedCount) >= Number(voucher.quantity)) return "sold-out";
    return "available";
}
//thu thập voucher
export function collectVoucher(voucherId) {
    const user = getCurrentVoucherUser();
    if (!userId(user)) throw new Error("Vui lòng đăng nhập để thu thập voucher.");
    const voucher = getVouchers().find(item => item.id === voucherId);
    const claims = getVoucherClaims(user);
    const existing = claims.find(claim => claim.voucherId === voucherId);
    if (existing) return { alreadyCollected: true, voucher };
    if (!voucher || getVoucherState(voucher) !== "available") {
        throw new Error("Voucher đã hết lượt hoặc không còn trong thời gian sử dụng.");
    }

    const updatedVouchers = getVouchers().map(item => item.id === voucherId
        ? { ...item, claimedCount: Number(item.claimedCount || 0) + 1 }
        : item);
    saveVouchers(updatedVouchers);
    claims.push({ voucherId, claimedAt: Date.now(), usedAt: null });
    saveVoucherClaims(claims, user);
    return { alreadyCollected: false, voucher };
}
//tìm voucher 
export function findVoucherByCode(code) {
    const normalized = String(code || "").trim().toUpperCase();
    return getVouchers().find(voucher => voucher.code.toUpperCase() === normalized) || null;
}
//ktra xem áp dụng đc voucher ko
export function evaluateVoucher(voucher, items, user = getCurrentVoucherUser()) {
    if (!userId(user)) return { error: "Vui lòng đăng nhập để áp dụng voucher." };
    if (!voucher) return { error: "Mã voucher không hợp lệ hoặc đã hết hạn." };
    //ktra ng mua đã thu thập voucher chưa
    const claim = getVoucherClaim(voucher.id, user);
    const voucherState = getVoucherState(voucher);
    if (["cancelled", "inactive", "upcoming", "expired"].includes(voucherState)
        || (voucherState === "sold-out" && !claim)) {
        return { error: "Mã voucher không hợp lệ hoặc đã hết hạn." };
    }
    if (claim && claim.usedAt) return { error: "Voucher này đã được sử dụng." };

    const selectedItems = (items || []).filter(item => item.selected !== false);
    //nếu là voucher của shop thì chỉ có sp của shop dùng đc, nếu là của sàn thì sp nào cx dùng đc
    const eligibleItems = voucher.scope === "shop"
        ? selectedItems.filter(item => (voucher.shopId && String(item.shopId) === String(voucher.shopId))
            || (voucher.sellerId && String(item.sellerId) === String(voucher.sellerId)))
        : selectedItems;
    const eligibleSubtotal = eligibleItems.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0);
    if (!eligibleItems.length || eligibleSubtotal <= 0) return { error: "Voucher không áp dụng cho sản phẩm đang chọn." };
    if (eligibleSubtotal < Number(voucher.minOrder || 0)) {
        return { error: `Đơn hàng áp dụng cần tối thiểu ${Number(voucher.minOrder).toLocaleString("vi-VN")}₫.` };
    }

    let discount = voucher.discountType === "percent"
        ? Math.floor(eligibleSubtotal * Number(voucher.discountValue) / 100)
        : Number(voucher.discountValue);
    if (voucher.discountType === "percent" && Number(voucher.maxDiscount) > 0) {
        discount = Math.min(discount, Number(voucher.maxDiscount));
    }
    discount = Math.max(0, Math.min(discount, eligibleSubtotal));
    //thông tin voucher,thông tin ng mua, tổng tiền, số tiền giảm
    return { voucher, claim, eligibleSubtotal, discount };
}
//áp dụng voucher = mã
export function applyVoucherCode(code, items) {
    const voucher = findVoucherByCode(code);
    const result = evaluateVoucher(voucher, items);
    if (result.error) return result;
    //nếu chưa thu thập thì tự động thu thập
    if (!result.claim) {
        try {
            collectVoucher(voucher.id);
        } catch (error) {
            return { error: error.message };
        }
    }
    return evaluateVoucher(voucher, items);
}
//đánh đấu voucher đã đc sd
export function markVoucherUsed(code) {
    const voucher = findVoucherByCode(code);
    const user = getCurrentVoucherUser();
    if (!voucher || !userId(user)) return;
    const claims = getVoucherClaims(user);
    const claim = claims.find(item => item.voucherId === voucher.id);
    if (!claim || claim.usedAt) return;
    claim.usedAt = Date.now();
    saveVoucherClaims(claims, user);
}
//lưu mã vào local để xử lý
export function setPendingVoucher(code) {
    localStorage.setItem(PENDING_VOUCHER_KEY, String(code || "").trim().toUpperCase());
}

export function takePendingVoucher() {
    const code = localStorage.getItem(PENDING_VOUCHER_KEY) || "";
    localStorage.removeItem(PENDING_VOUCHER_KEY);
    return code;
}
//ds thuộc tính voucher của ng bán
const sellerVoucherFields = ["code", "title", "description", "discountType", "discountValue", "maxDiscount", "minOrder", "quantity", "startDate", "endDate"];

function isValidVoucherDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
// ktra dữ liệu voucher trc khi tạo sửa xóa
/*- data: Thông tin voucher lấy từ form giao diện.
- vouchers: Danh sách voucher hiện có trong LocalStorage.
- voucherId = null: ID voucher đang chỉnh sửa. Nếu tạo mới thì mặc định là null.
- claimedCount = 0: Số lượt voucher đã được người mua thu thập.*/
function validateSellerVoucher(data, vouchers, voucherId = null, claimedCount = 0) {
    const code = String(data.code || "").trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,20}$/.test(code)) throw new Error("Mã voucher gồm 4–20 ký tự chữ, số, _ hoặc -.");
    if (vouchers.some(voucher => String(voucher.id) !== String(voucherId)
        && String(voucher.code || "").trim().toUpperCase() === code)) {
        throw new Error("Mã voucher đã tồn tại, hãy chọn mã khác.");
    }
    const title = String(data.title || "").trim();
    const description = String(data.description || "").trim();
    if (!title || title.length > 60) throw new Error("Tên ưu đãi cần từ 1 đến 60 ký tự.");
    if (description.length > 160) throw new Error("Mô tả voucher tối đa 160 ký tự.");
    const discountType = data.discountType ?? "fixed";
    if (!["fixed", "percent"].includes(discountType)) throw new Error("Hình thức giảm giá không hợp lệ.");
    const discountValue = Number(data.discountValue);
    const quantity = Number(data.quantity);
    const minOrder = Number(data.minOrder || 0);
    const maxDiscount = Number(data.maxDiscount || 0);
    if (!Number.isSafeInteger(discountValue) || discountValue <= 0
        || !Number.isSafeInteger(quantity) || quantity <= 0) {
        throw new Error("Mức giảm và số lượt phát hành phải là số nguyên lớn hơn 0, trong giới hạn cho phép.");
    }
    if (!Number.isSafeInteger(minOrder) || minOrder < 0 || !Number.isSafeInteger(maxDiscount) || maxDiscount < 0
        || (discountType === "percent" && discountValue > 100)) {
        throw new Error("Giá trị giảm, đơn tối thiểu hoặc giảm tối đa không hợp lệ. Phần trăm giảm tối đa là 100%.");
    }
    if (!Number.isSafeInteger(claimedCount) || claimedCount < 0) throw new Error("Dữ liệu lượt thu thập voucher không hợp lệ.");
    if (quantity < claimedCount) throw new Error(`Số lượt phát hành không được nhỏ hơn ${claimedCount.toLocaleString("vi-VN")} lượt đã thu thập.`);
    const startDate = String(data.startDate || "").trim();
    const endDate = String(data.endDate || "").trim();
    if (!isValidVoucherDate(startDate) || !isValidVoucherDate(endDate)) throw new Error("Vui lòng nhập ngày bắt đầu và ngày kết thúc hợp lệ.");
    if (endDate < startDate) throw new Error("Ngày kết thúc cần bằng hoặc sau ngày bắt đầu.");
    return { code, title, description, discountType, discountValue, maxDiscount: discountType === "percent" ? maxDiscount : 0, minOrder, quantity, startDate, endDate };
}

function sellerVoucherContext() {
    const seller = getCurrentSeller();
    const sellerId = seller && (seller.id || seller.account || seller.email);
    if (!sellerId) throw new Error("Vui lòng đăng nhập tài khoản người bán.");
    return { seller, sellerId: String(sellerId) };
}
//Tìm voucher và đảm bảo voucher đó thuộc đúng người bán đang đăng nhập.
function findSellerVoucher(vouchers, voucherId) {
    const { sellerId } = sellerVoucherContext();
    const voucher = vouchers.find(item => String(item.id) === String(voucherId)
        && item.scope === "shop" && String(item.sellerId) === sellerId);
    if (!voucher) throw new Error("Không tìm thấy voucher thuộc gian hàng của bạn.");
    return voucher;
}

export function createSellerVoucher(data) {
    const { seller, sellerId } = sellerVoucherContext();
    const sellerShop = getShopList().find(shop => String(shop.sellerId) === String(sellerId));
    const shopId = seller.shopId || (sellerShop && sellerShop.id);
    if (shopId == null || shopId === "") throw new Error("Không tìm thấy gian hàng để gắn voucher.");

    const vouchers = getVouchers();
    const details = validateSellerVoucher(data, vouchers);

    const voucher = {
        id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ...details,
        claimedCount: 0,
        scope: "shop",
        sellerId: String(sellerId),
        shopId,
        shopName: seller.shopName || (sellerShop && sellerShop.name) || seller.name || "Gian hàng",
        active: true,
        createdAt: Date.now()
    };
    saveVouchers([...vouchers, voucher]);
    return voucher;
}

export function updateSellerVoucher(voucherId, updates) {
    const vouchers = getVouchers();
    const voucher = findSellerVoucher(vouchers, voucherId);
    if (getVoucherState(voucher) === "cancelled") throw new Error("Voucher đã hủy không thể chỉnh sửa hoặc bật lại.");
    //lọc những trường đc phép sửa fromEntries chuyển từ cặp khóa về ob 
    const editable = Object.fromEntries(sellerVoucherFields.filter(field => Object.hasOwn(updates, field))
        .map(field => [field, updates[field]]));
    const details = validateSellerVoucher({ ...voucher, ...editable }, vouchers, voucher.id, Number(voucher.claimedCount || 0));
    if (Object.hasOwn(updates, "active") && typeof updates.active !== "boolean") throw new Error("Trạng thái hoạt động của voucher không hợp lệ.");
    //tạo ob để lưu thông tin voucher
    const updated = { ...voucher, ...details, ...(Object.hasOwn(updates, "active") ? { active: updates.active } : {}) };
    saveVouchers(vouchers.map(item => item === voucher ? updated : item));
    return updated;
}

export function cancelSellerVoucher(voucherId) {
    const vouchers = getVouchers();
    const voucher = findSellerVoucher(vouchers, voucherId);
    if (getVoucherState(voucher) === "cancelled") return voucher;
    const cancelled = { ...voucher, active: false, cancelledAt: Date.now() };
    saveVouchers(vouchers.map(item => item === voucher ? cancelled : item));
    return cancelled;
}
