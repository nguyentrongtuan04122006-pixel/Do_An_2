import { getShopList } from "./seller.js";

const VOUCHER_STORAGE_KEY = "nova_vouchers";
const PENDING_VOUCHER_KEY = "nova_pending_voucher";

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

export function getVoucherClaims(user = getCurrentVoucherUser()) {
    const key = claimsStorageKey(user);
    return key ? readJson(key, []) : [];
}

function saveVoucherClaims(claims, user = getCurrentVoucherUser()) {
    const key = claimsStorageKey(user);
    if (!key) throw new Error("Vui lòng đăng nhập để lưu voucher.");
    localStorage.setItem(key, JSON.stringify(claims));
}

export function getVoucherClaim(voucherId, user = getCurrentVoucherUser()) {
    return getVoucherClaims(user).find(claim => claim.voucherId === voucherId) || null;
}

export function getVoucherState(voucher) {
    const today = currentDateString();
    if (!voucher.active) return "inactive";
    if (today < voucher.startDate) return "upcoming";
    if (today > voucher.endDate) return "expired";
    if (Number(voucher.claimedCount) >= Number(voucher.quantity)) return "sold-out";
    return "available";
}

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

export function findVoucherByCode(code) {
    const normalized = String(code || "").trim().toUpperCase();
    return getVouchers().find(voucher => voucher.code.toUpperCase() === normalized) || null;
}

export function evaluateVoucher(voucher, items, user = getCurrentVoucherUser()) {
    if (!userId(user)) return { error: "Vui lòng đăng nhập để áp dụng voucher." };
    if (!voucher) return { error: "Mã voucher không hợp lệ hoặc đã hết hạn." };
    const claim = getVoucherClaim(voucher.id, user);
    const voucherState = getVoucherState(voucher);
    if (["inactive", "upcoming", "expired"].includes(voucherState)
        || (voucherState === "sold-out" && !claim)) {
        return { error: "Mã voucher không hợp lệ hoặc đã hết hạn." };
    }
    if (claim && claim.usedAt) return { error: "Voucher này đã được sử dụng." };

    const selectedItems = (items || []).filter(item => item.selected !== false);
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
    return { voucher, claim, eligibleSubtotal, discount };
}

export function applyVoucherCode(code, items) {
    const voucher = findVoucherByCode(code);
    const result = evaluateVoucher(voucher, items);
    if (result.error) return result;
    if (!result.claim) {
        try {
            collectVoucher(voucher.id);
        } catch (error) {
            return { error: error.message };
        }
    }
    return evaluateVoucher(voucher, items);
}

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

export function setPendingVoucher(code) {
    localStorage.setItem(PENDING_VOUCHER_KEY, String(code || "").trim().toUpperCase());
}

export function takePendingVoucher() {
    const code = localStorage.getItem(PENDING_VOUCHER_KEY) || "";
    localStorage.removeItem(PENDING_VOUCHER_KEY);
    return code;
}

export function createSellerVoucher(data) {
    const seller = getCurrentSeller();
    const sellerId = seller && (seller.id || seller.account || seller.email);
    if (!sellerId) throw new Error("Vui lòng đăng nhập tài khoản người bán.");
    const sellerShop = getShopList().find(shop => String(shop.sellerId) === String(sellerId));
    const shopId = seller.shopId || (sellerShop && sellerShop.id);
    if (shopId == null || shopId === "") throw new Error("Không tìm thấy gian hàng để gắn voucher.");

    const code = String(data.code || "").trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,20}$/.test(code)) throw new Error("Mã voucher gồm 4–20 ký tự chữ, số, _ hoặc -.");
    if (findVoucherByCode(code)) throw new Error("Mã voucher đã tồn tại, hãy chọn mã khác.");
    const value = Number(data.discountValue);
    const minOrder = Number(data.minOrder || 0);
    const quantity = Number(data.quantity);
    const maxDiscount = Number(data.maxDiscount || 0);
    const startDate = String(data.startDate || "");
    const endDate = String(data.endDate || "");
    const title = String(data.title || "").trim();
    if (!title) throw new Error("Vui lòng nhập tên ưu đãi.");
    if (!Number.isFinite(value) || !(value > 0) || !Number.isInteger(quantity) || !(quantity > 0)) throw new Error("Mức giảm và số lượng phải lớn hơn 0.");
    if (!startDate || !endDate || endDate < startDate) throw new Error("Ngày kết thúc cần bằng hoặc sau ngày bắt đầu.");
    if (!Number.isFinite(minOrder) || minOrder < 0 || !Number.isFinite(maxDiscount) || maxDiscount < 0 || (data.discountType === "percent" && value > 100)) throw new Error("Giá trị giảm hoặc đơn tối thiểu không hợp lệ.");

    const voucher = {
        id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        code,
        title,
        description: String(data.description || "").trim(),
        discountType: data.discountType === "percent" ? "percent" : "fixed",
        discountValue: value,
        maxDiscount: data.discountType === "percent" ? maxDiscount : 0,
        minOrder,
        quantity,
        claimedCount: 0,
        startDate,
        endDate,
        scope: "shop",
        sellerId: String(sellerId),
        shopId,
        shopName: seller.shopName || (sellerShop && sellerShop.name) || seller.name || "Gian hàng",
        active: true,
        createdAt: Date.now()
    };
    saveVouchers([...getVouchers(), voucher]);
    return voucher;
}

export function updateSellerVoucher(voucherId, updates) {
    const seller = getCurrentSeller();
    const sellerId = seller && String(seller.id || seller.account || seller.email);
    const vouchers = getVouchers();
    const voucher = vouchers.find(item => item.id === voucherId && item.sellerId === sellerId);
    if (!voucher) throw new Error("Không tìm thấy voucher thuộc gian hàng của bạn.");
    Object.assign(voucher, updates);
    saveVouchers(vouchers);
    return voucher;
}
