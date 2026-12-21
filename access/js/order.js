import { getUserList } from "./customer.js";
import { getProductList, saveProductList, PRODUCT_STORAGE_KEY } from "./product.js";
import { deductStockItems, findProductVariant, isValidStockSelection } from "./inventory.js";
import { getShopList } from "./seller.js";

// Dữ liệu đơn hàng dùng chung cho giỏ hàng, đơn mua và người bán.
export const orderStatuses = {
    cho_xac_nhan: "Chờ xác nhận", cho_lay: "Chờ lấy hàng",
    dang_giao: "Đang giao hàng",
    da_giao: "Đã giao hàng", da_huy: "Đã hủy",
    huy_cho_duyet: "Hủy chờ duyệt", tra_hang: "Trả hàng / Hoàn tiền",
    cho_nhan_tra: "Chờ nhận hàng trả", da_hoan: "Đã nhận hàng trả"
};

export const orderPaymentMethods = {
    cod: "Thanh toán khi nhận hàng (COD)",
    bank: "Chuyển khoản QR",
    card: "Ngân hàng (quét QR)"
};

// 1. CÁC HÀM HỖ TRỢ

// Lấy phần tử HTML theo id.
/**
 * @param id - Thuộc tính id của phần tử HTML cần tìm.
 */
function getElement(id) {
    return document.getElementById(id);
}

// Định dạng tiền Việt Nam, ví dụ 150000 thành 150.000đ.
/**
 * @param value - Số tiền dạng số hoặc chuỗi cần định dạng theo tiền Việt Nam.
 */
export function money(value) {
    return Number(value).toLocaleString("vi-VN") + "đ";
}

// Đổi ký tự đặc biệt thành chữ hiển thị, tránh để dữ liệu trở thành mã HTML.
/**
 * @param value - Giá trị cần chuyển thành chuỗi và mã hóa ký tự đặc biệt HTML.
 */
export function escapeHtml(value) {
    if (value === undefined || value === null) {
        return "";
    }
    const characters = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    /**
     * @param character - Ký tự đặc biệt cần thay bằng mã HTML tương ứng.
     */
    return String(value).replace(/[&<>"']/g, function (character) {
        return characters[character];
    });
}

// Tìm một phần tử theo id, chấp nhận id dạng số hoặc chuỗi.
/**
 * @param list - Danh sách đối tượng có thuộc tính id cần tìm kiếm.
 * @param id - Mã phần tử cần tìm, chấp nhận số hoặc chuỗi.
 */
function findById(list, id) {
    for (const item of list) {
        if (String(item.id) === String(id)) {
            return item;
        }
    }
    return null;
}

// 2. ĐỌC VÀ LƯU DỮ LIỆU

// Đọc tài khoản khách đang đăng nhập từ localStorage.
function getCurrentUser() {
    try {
        return JSON.parse(localStorage.getItem("currentUser"));
    } catch (error) {
        return null;
    }
}

// Lấy danh sách tài khoản, trả mảng rỗng nếu dữ liệu không đọc được.
function readUsers() {
    try {
        return getUserList();
    } catch (error) {
        return [];
    }
}

// Ưu tiên người nhận đã lưu trong đơn, sau đó mới lấy từ hồ sơ tài khoản.
/**
 * @param user - Tài khoản khách dùng tìm hồ sơ người mua.
 * @param savedBuyer - Thông tin người nhận đã lưu (name, phone, address), được ưu tiên hơn hồ sơ; có thể bỏ qua.
 */
function getBuyerInfo(user, savedBuyer) {
    user = user || {};
    savedBuyer = savedBuyer || {};
    const users = readUsers();
    let profile = {};

    for (const account of users) {
        if (user.id != null) {
            if (String(account.id) === String(user.id)) {
                profile = account;
                break;
            }
        } else if (user.account && account.account === user.account) {
            profile = account;
            break;
        }
    }

    const accountName = profile.account || user.account || "";
    let phone = savedBuyer.phone || profile.phone || user.phone || "";
    if (!phone && /^0[0-9]{9}$/.test(accountName)) {
        phone = accountName;
    }

    return {
        name: savedBuyer.name || profile.fullname || user.fullname || accountName,
        phone: phone,
        address: savedBuyer.address || profile.address || user.address || ""
    };
}

// Mỗi khách có một khóa lưu đơn riêng theo id hoặc tên tài khoản.
/**
 * @param user - Tài khoản khách có id hoặc account dùng tạo khóa lưu đơn.
 */
function getOrderStorageKey(user) {
    if (!user) {
        return null;
    }
    let userId = user.id;
    if (!userId) {
        userId = user.account;
    }
    return "orders_user_" + userId;
}

// Đọc danh sách đơn đã lưu; dữ liệu không phải mảng thì báo lỗi.
/**
 * @param storageKey - Khóa localStorage chứa danh sách đơn của khách.
 */
function readOrderList(storageKey) {
    const orders = JSON.parse(localStorage.getItem(storageKey)) || [];
    if (!Array.isArray(orders)) {
        throw new Error("Dữ liệu đơn hàng không hợp lệ.");
    }
    return orders;
}

// Ghi sản phẩm và đơn cùng một thao tác; phục hồi sản phẩm nếu không lưu được đơn.
function saveOrderAndInventory(storageKey, orders, products) {
    const previousProducts = localStorage.getItem(PRODUCT_STORAGE_KEY);
    saveProductList(products);
    const writtenProducts = localStorage.getItem(PRODUCT_STORAGE_KEY);
    try {
        localStorage.setItem(storageKey, JSON.stringify(orders));
    } catch (error) {
        // Không ghi đè thay đổi sản phẩm mới hơn của một tab khác khi phục hồi.
        if (localStorage.getItem(PRODUCT_STORAGE_KEY) === writtenProducts) {
            if (previousProducts === null) localStorage.removeItem(PRODUCT_STORAGE_KEY);
            else localStorage.setItem(PRODUCT_STORAGE_KEY, previousProducts);
        }
        throw new Error("Không thể lưu đơn hàng. Vui lòng kiểm tra bộ nhớ trình duyệt và thử lại.", { cause: error });
    }
}

// cập nhật trạng thái đơn hàng, lưu lịch sử đơn hàng, cộng số lượng đã bán và hoàn lại tồn kho khi hủy hoặc trả hàng.
/**
 * @param order - Phần đơn chứa sourceKey, orderId, groupKey: khóa để xem của shop nào, revision, tracking và history.
 * @param statusCode - Mã trạng thái mới cần lưu cho shop.
 * @param message - Nội dung sự kiện thêm vào lịch sử xử lý.
 */
function saveOrderStatus(order, statusCode, message) {
    const savedOrders = readOrderList(order.sourceKey);
    let savedOrder = null;

    for (const record of savedOrders) {
        if (record.orderId === order.orderId) {
            savedOrder = record;
            break;
        }
    }
    if (!savedOrder) {
        throw new Error("Không tìm thấy đơn hàng.");
    }
    if (!savedOrder.shopStates) {
        savedOrder.shopStates = {};
    }
    // tạo một bản sao trạng thái đơn hàng của shop đang xử lý
    const groupOrderState = Object.assign({}, savedOrder.shopStates[order.groupKey]);
    if ((groupOrderState.revision || 0) !== order.revision) {
        throw new Error("Đơn hàng đã thay đổi. Vui lòng tải lại và thử lại.");
    }
    const history = [];
    for (const historyEntry of order.history || []) {
        history.push(historyEntry);
    }
    history.push({ event: message, at: new Date().toISOString() });

    groupOrderState.statusCode = statusCode;
    groupOrderState.revision = order.revision + 1;
    groupOrderState.tracking = order.tracking;
    groupOrderState.history = history;
    savedOrder.shopStates[order.groupKey] = groupOrderState;

    // Chỉ cộng đã bán một lần khi khách xác nhận nhận hàng của shop này.
    if (order.statusCode === "dang_giao" && statusCode === "da_giao" && !groupOrderState.soldCounted) {
        const products = getProductList();
        const updatedProducts = products.map(product => {
            let quantity = 0;
            for (const item of order.items) {
                if (String(item.productId ?? item.id) !== String(product.id)) continue;
                const deliveredQuantity = Number(item.quantity);
                if (!Number.isSafeInteger(deliveredQuantity) || deliveredQuantity < 1) {
                    throw new Error("Số lượng sản phẩm đã giao không hợp lệ.");
                }
                quantity += deliveredQuantity;
            }
            if (!quantity) return product;
            const sold = Number(product.sold ?? 0) + quantity;
            if (!Number.isSafeInteger(sold) || sold < 0) {
                throw new Error("Số lượng đã bán của sản phẩm không hợp lệ.");
            }
            const rate = Number(product.rate) > 0 ? Number(product.rate) : 5;
            return { ...product, sold, rate };
        });
        groupOrderState.soldCounted = true;
        saveOrderAndInventory(order.sourceKey, savedOrders, updatedProducts);
        //nếu chưa hoàn kho 
    } else if (savedOrder.inventoryDeducted && !groupOrderState.inventoryRestored &&
        (statusCode === "da_huy" || statusCode === "da_hoan")) {
        // Chỉ hoàn kho cho các đơn đã trừ kho; mỗi phần đơn của shop chỉ hoàn một lần.
        const products = getProductList();
        const restoredProducts = products.map(product => {
            const restored = {
                ...product,
                variants: product.variants.map(variant => ({ ...variant }))
            };
            for (const item of order.items) {
                if (String(item.id || item.productId) !== String(product.id)) continue;
                const quantity = Number(item.quantity);
                if (!Number.isSafeInteger(quantity) || quantity < 1) continue;
                if (restored.variants.length) {
                    const variant = findProductVariant(restored, item);
                    if (!variant) continue;
                    variant.stock += quantity;
                    restored.stock = restored.variants.reduce((sum, entry) => sum + entry.stock, 0);
                } else {
                    if (!isValidStockSelection(restored, item)) continue;
                    restored.stock += quantity;
                }
            }
            return restored;
        });
        groupOrderState.inventoryRestored = true;
        saveOrderAndInventory(order.sourceKey, savedOrders, restoredProducts);
    } else {
        localStorage.setItem(order.sourceKey, JSON.stringify(savedOrders));
    }
}

// 3. TÁCH ĐƠN THEO SHOP

// Các sản phẩm cùng sellerId và shopId được đặt vào cùng một nhóm.
/**
 * @param items - Danh sách sản phẩm trong đơn cần gom theo người bán và shop.
 * @param products - Danh mục sản phẩm dùng bổ sung shopId, sellerId và ảnh.
 * @param shops - Danh sách shop dùng đối chiếu shop và người bán sở hữu.
 */
function groupItemsByShop(items, products, shops) {
    const groups = [];

    for (const savedItem of items) {
        // Sao chép trước khi bổ sung thông tin để không sửa sản phẩm trong đơn gốc.
        const item = Object.assign({}, savedItem);
        const product = findById(products, item.productId ?? item.id) || {};
        if (item.shopId == null) {
            item.shopId = product.shopId;
        }
        if (item.sellerId == null) {
            item.sellerId = product.sellerId;
        }

        const shop = findById(shops, item.shopId);
        if (shop && (item.sellerId == null || String(shop.sellerId) === String(item.sellerId))) {
            item.shopId = shop.id;
            item.sellerId = shop.sellerId;
        }
        item.image = item.image || product.image || "";

        let groupKey = "unassigned";
        if (item.sellerId != null && item.shopId != null) {
            groupKey = item.sellerId + ":" + item.shopId;
        }

        let selectedGroup = null;
        for (const group of groups) {
            if (group.groupKey === groupKey) {
                selectedGroup = group;
                break;
            }
        }
        if (!selectedGroup) {
            selectedGroup = {
                groupKey: groupKey,
                sellerId: item.sellerId,
                shopId: item.shopId,
                items: [],
                subtotal: 0
            };
            groups.push(selectedGroup);
        }

        selectedGroup.items.push(item);
        selectedGroup.subtotal += Number(item.price) * Number(item.quantity);
    }
    return groups;
}

// Đổi tên trạng thái trên đơn cũ thành mã trạng thái dùng trong chương trình.
/**
 * @param label - Tên trạng thái tiếng Việt của đơn cần chuyển thành mã.
 */
function getStatusCode(label) {
    for (const statusCode of Object.keys(orderStatuses)) {
        if (orderStatuses[statusCode] === label) {
            return statusCode;
        }
    }
    return "cho_xac_nhan";
}

// Tạo mã vận đơn mô phỏng cố định; giữ thuật toán cũ để mã đã có không đổi.
/**
 * @param sourceKey - Khóa localStorage xác định nguồn đơn của khách.
 * @param orderId - Mã đơn hàng gốc.
 * @param groupKey - Khóa nhóm shop dùng phân biệt các phần đơn.
 */
function createTrackingCode(sourceKey, orderId, groupKey) {
    const identity = JSON.stringify([sourceKey, orderId, groupKey]);
    let first = 0x811c9dc5;
    let second = 0x9e3779b9;
    for (let i = 0; i < identity.length; i++) {
        first = Math.imul(first ^ identity.charCodeAt(i), 16777619);
        second = Math.imul(second ^ identity.charCodeAt(i), 2246822519);
    }
    return ("NM-" + (first >>> 0).toString(16).padStart(8, "0") + "-" +
        (second >>> 0).toString(16).padStart(8, "0")).toUpperCase();
}

// Tách mỗi đơn mua thành các phần của từng shop để hiển thị và xử lý riêng.
/**
 * @param savedOrders - Danh sách đơn gốc đã lưu, mỗi đơn có mảng items.
 * @param storageKey - Khóa lưu đơn của khách, dùng xác định người mua và nguồn dữ liệu.
 */
function splitOrdersByShop(savedOrders, storageKey) {
    const products = getProductList();
    const shops = getShopList();
    const users = readUsers();
    const userId = String(storageKey || "").replace(/^orders_user_/, "");
    let buyerAccount = {};

    for (const user of users) {
        let accountId = user.id;
        if (accountId == null) {
            accountId = user.account;
        }
        if (String(accountId) === userId) {
            buyerAccount = user;
            break;
        }
    }

    const shopOrders = [];
    for (const savedOrder of savedOrders) {
        if (!Array.isArray(savedOrder.items)) {
            throw new Error("Dữ liệu đơn hàng không hợp lệ.");
        }
        // Bước 1: gom sản phẩm theo shop và tính tổng tiền hàng trước khi chia.
        const shopGroups = groupItemsByShop(savedOrder.items, products, shops);
        let subtotal = 0;
        for (const item of savedOrder.items) {
            subtotal += Number(item.price) * Number(item.quantity);
        }
        // Bước 2: phân bổ tiền giảm cho đúng shop rồi tính thành tiền từng shop.
        let allocatedAmount = 0;
        let allocatedDiscount = 0;
        for (let index = 0; index < shopGroups.length; index++) {
            const group = shopGroups[index];
            const discountAmount = Math.max(0, Number(savedOrder.discountAmount) || 0);
            let groupDiscount = 0;//số tiền giảm dành cho shop hiện tại
            let groupTotal;

            if (discountAmount > 0 && savedOrder.voucherScope === "shop") {
                const matchesVoucherShop = savedOrder.voucherShopId && String(group.shopId) === String(savedOrder.voucherShopId);
                const matchesVoucherSeller = savedOrder.voucherSellerId && String(group.sellerId) === String(savedOrder.voucherSellerId);
                if (savedOrder.voucherShopId ? matchesVoucherShop : matchesVoucherSeller) {
                    groupDiscount = Math.min(group.subtotal, discountAmount);
                }
                groupTotal = group.subtotal - groupDiscount;
            } else if (discountAmount > 0) {
                //nếu là voucher sàn thì sẽ tính giảm giá dựa trên phần trăm giá tiền
                const share = subtotal ? group.subtotal / subtotal : 1 / shopGroups.length;
                groupDiscount = index === shopGroups.length - 1
                    ? Math.max(0, discountAmount - allocatedDiscount)
                    : Math.round(discountAmount * share);
                //Đảm bảo tiền giảm giá không vượt quá tổng tiền hàng của shop.
                groupDiscount = Math.min(group.subtotal, groupDiscount);
                allocatedDiscount += groupDiscount;
                groupTotal = group.subtotal - groupDiscount;
            } else {
                groupTotal = Number(savedOrder.totalAmount) - allocatedAmount;
                if (index < shopGroups.length - 1) {
                    const share = subtotal ? group.subtotal / subtotal : 1 / shopGroups.length;
                    groupTotal = Math.round(Number(savedOrder.totalAmount) * share);
                }
            }
            // Shop cuối nhận phần còn lại để không lệch tổng do làm tròn.
            allocatedAmount += groupTotal;

            // Bước 3: ghép trạng thái đã lưu của đơn hàng củaw shop vào thông tin đơn mua.
            let groupOrderState = {};
            if (savedOrder.shopStates && savedOrder.shopStates[group.groupKey]) {
                groupOrderState = savedOrder.shopStates[group.groupKey];
            }

            let statusCode = groupOrderState.statusCode || getStatusCode(savedOrder.status);
            if (!orderStatuses[statusCode]) {
                statusCode = getStatusCode(savedOrder.status);
            }

            const shopOrder = Object.assign({}, savedOrder, groupOrderState);
            shopOrder.items = group.items;
            shopOrder.shopId = group.shopId;
            shopOrder.sellerId = group.sellerId;
            shopOrder.groupKey = group.groupKey;
            shopOrder.sourceKey = storageKey;
            shopOrder.subtotalAmount = group.subtotal;
            shopOrder.discountAmount = groupDiscount;
            shopOrder.totalAmount = groupTotal;
            shopOrder.statusCode = statusCode;
            shopOrder.status = orderStatuses[statusCode];
            shopOrder.revision = groupOrderState.revision || 0;
            shopOrder.buyer = getBuyerInfo(buyerAccount, savedOrder.buyer);
            shopOrder.tracking = String(groupOrderState.tracking || savedOrder.tracking || "").trim();
            if (!shopOrder.tracking) {
                shopOrder.tracking = createTrackingCode(storageKey, savedOrder.orderId, group.groupKey);
            }
            shopOrders.push(shopOrder);
        }
    }
    return shopOrders;
}

// 4. CÁC HÀM KHÁCH HÀNG GỌI

// Lấy thông tin khách để điền sẵn vào form đặt hàng.
export function getCheckoutBuyer() {
    const user = getCurrentUser();
    if (!user) {
        return null;
    }
    return getBuyerInfo(user);
}

// Kiểm tra thông tin form thanh toán; nếu không có form thì dùng hồ sơ khách và COD.
/**
 * @param user - Tài khoản khách dùng lấy thông tin người nhận mặc định.
 * @param checkout - Dữ liệu form gồm buyer và paymentMethod; có thể bỏ qua để dùng hồ sơ và COD.
 */
function getCheckoutInfo(user, checkout) {
    let buyer = getBuyerInfo(user);
    let paymentMethod = "cod";

    if (checkout !== undefined) {
        const details = checkout && checkout.buyer || {};
        buyer = {
            name: String(details.name || "").trim(),
            phone: String(details.phone || "").trim(),
            address: String(details.address || "").trim()
        };

        if (!buyer.name || buyer.name.length > 100) {
            throw new Error("Vui lòng nhập họ tên người nhận, tối đa 100 ký tự.");
        }
        if (!/^0[0-9]{9}$/.test(buyer.phone)) {
            throw new Error("Số điện thoại phải có 10 chữ số và bắt đầu bằng 0.");
        }
        if (buyer.address.length < 10 || buyer.address.length > 500) {
            throw new Error("Vui lòng nhập địa chỉ nhận hàng từ 10 đến 500 ký tự.");
        }

        paymentMethod = String(checkout && checkout.paymentMethod || "").trim();
        const supportedMethods = Object.keys(orderPaymentMethods);
        if (!supportedMethods.includes(paymentMethod)) {
            throw new Error("Vui lòng chọn phương thức thanh toán hợp lệ.");
        }
    }

    return { buyer: buyer, paymentMethod: paymentMethod };
}

// Chụp lại thông tin sản phẩm để đơn đã mua không phụ thuộc giỏ hàng sau này.
/**
 * @param cartItems - Danh sách sản phẩm được chọn mua cần sao chép vào đơn.
 */
function copyCartItems(cartItems, products) {
    const orderItems = [];

    for (const cartItem of cartItems) {
        const productId = cartItem.productId ?? cartItem.id;
        const product = findById(products, productId) || {};
        const selectedVariant = findProductVariant(product, cartItem);
        let shopId = product.shopId;
        let sellerId = product.sellerId;
        if (shopId == null) {
            shopId = cartItem.shopId;
        }
        if (sellerId == null) {
            sellerId = cartItem.sellerId;
        }

        let variant = cartItem.variant || "";
        if (!variant) {
            variant = cartItem.color || "";
            if (cartItem.type) {
                if (variant) {
                    variant += " / ";
                }
                variant += cartItem.type;
            }
        }

        orderItems.push({
            id: productId,
            productId,
            name: cartItem.name,
            image: cartItem.image,
            shopId: shopId,
            sellerId: sellerId,
            shopName: cartItem.shopName || "NovaMall",
            price: cartItem.price,
            originalPrice: cartItem.originalPrice || cartItem.oldPrice || cartItem.price,
            quantity: cartItem.quantity,
            variantId: selectedVariant?.id || null,
            colorValue: selectedVariant?.color || "",
            typeValue: selectedVariant?.type || "",
            variant: variant
        });
    }
    return orderItems;
}

function createOrder(cartItems, totalAmount, checkout) {
    const user = getCurrentUser();
    if (!user || !cartItems || cartItems.length === 0) {
        return null;
    }
    cartItems = cartItems.map(item => ({ ...item, productId: item.productId ?? item.id }));

    // Bước 1: kiểm tra thông tin nhận hàng và chụp lại sản phẩm đã mua.
    const checkoutInfo = getCheckoutInfo(user, checkout);
    const storageKey = getOrderStorageKey(user);
    const savedOrders = readOrderList(storageKey);
    const products = getProductList();
    // Kiểm tra toàn bộ giỏ, kể cả các dòng trùng biến thể, trước khi ghi dữ liệu.
    const updatedProducts = deductStockItems(products, cartItems);
    const items = copyCartItems(cartItems, products);

    // Bước 2: tạo đơn và trạng thái riêng cho từng shop.
    const order = {
        orderId: "NM" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
        createdAt: Date.now(),
        date: new Date().toLocaleDateString("vi-VN", {
            day: "2-digit", month: "2-digit", year: "numeric",
            hour: "2-digit", minute: "2-digit"
        }),
        buyer: checkoutInfo.buyer,
        paymentMethod: checkoutInfo.paymentMethod,
        items: items,
        subtotalAmount: Number(checkout && checkout.subtotalAmount) || Number(totalAmount),
        discountAmount: Math.max(0, Number(checkout && checkout.discountAmount) || 0),
        voucherCode: String(checkout && checkout.voucherCode || ""),
        voucherScope: String(checkout && checkout.voucherScope || ""),
        voucherShopId: checkout && checkout.voucherShopId != null ? String(checkout.voucherShopId) : "",
        voucherSellerId: checkout && checkout.voucherSellerId != null ? String(checkout.voucherSellerId) : "",
        totalAmount: totalAmount,
        status: "Chờ xác nhận",
        inventoryDeducted: true,
        shopStates: {}
    };

    const shopOrders = splitOrdersByShop([order], storageKey);
    for (const shopOrder of shopOrders) {
        order.shopStates[shopOrder.groupKey] = {
            statusCode: shopOrder.statusCode,
            tracking: shopOrder.tracking,
            revision: 0,
            history: []
        };
    }

    // Bước 3: thêm đơn mới lên đầu danh sách và lưu lại.
    savedOrders.unshift(order);
    saveOrderAndInventory(storageKey, savedOrders, updatedProducts);
    return order;
}

// Đặt hàng theo 3 bước: lấy thông tin -> tạo đơn -> lưu vào localStorage.
/**
 * @param cartItems - Danh sách sản phẩm được chọn mua trong giỏ.
 * @param totalAmount - Tổng tiền thanh toán của đơn.
 * @param checkout - Thông tin buyer (name, phone, address) và paymentMethod; có thể bỏ qua để dùng hồ sơ khách và COD.
 */
export async function saveOrder(cartItems, totalAmount, checkout) {
    const buyerKey = getOrderStorageKey(getCurrentUser());
    const commit = () => {
        if (getOrderStorageKey(getCurrentUser()) !== buyerKey) {
            throw new Error("Tài khoản đã thay đổi. Vui lòng kiểm tra lại giỏ hàng.");
        }
        return createOrder(cartItems, totalAmount, checkout);
    };
    return commit();
}

// Lấy đơn của khách đang đăng nhập và tách thành phần hàng của từng shop.
export function getOrders() {
    const user = getCurrentUser();
    if (!user) {
        return [];
    }
    const storageKey = getOrderStorageKey(user);
    try {
        const savedOrders = readOrderList(storageKey);
        return splitOrdersByShop(savedOrders, storageKey);
    } catch (error) {
        return [];
    }
}

// Khách chỉ được hủy khi đơn chưa bàn giao cho đơn vị vận chuyển.
/**
 * @param order - Phần đơn của shop cần kiểm tra quyền hủy.
 */
function canCancelBuyerOrder(order) {
    return order.statusCode === "cho_xac_nhan" || order.statusCode === "cho_lay";
}

function cancelCurrentBuyerOrder(orderId, groupKey) {
    const user = getCurrentUser();
    if (!user) {
        throw new Error("Vui lòng đăng nhập để hủy đơn hàng.");
    }

    const storageKey = getOrderStorageKey(user);
    const savedOrders = readOrderList(storageKey);
    const shopOrders = splitOrdersByShop(savedOrders, storageKey);
    let selectedOrder = null;

    for (const order of shopOrders) {
        if (order.orderId === orderId && order.groupKey === groupKey) {
            selectedOrder = order;
            break;
        }
    }

    if (!selectedOrder) {
        throw new Error("Không tìm thấy đơn hàng.");
    }
    if (!canCancelBuyerOrder(selectedOrder)) {
        throw new Error("Chỉ có thể hủy đơn đang chờ xác nhận hoặc chờ lấy hàng.");
    }

    saveOrderStatus(selectedOrder, "da_huy", "Khách hủy đơn");
}

// Tìm đúng phần đơn của khách, kiểm tra điều kiện rồi lưu trạng thái đã hủy.
/**
 * @param orderId - Mã đơn hàng cần hủy.
 * @param groupKey - Khóa nhóm shop trong đơn (sellerId:shopId).
 */
export async function cancelBuyerOrder(orderId, groupKey) {
    const buyerKey = getOrderStorageKey(getCurrentUser());
    if (getOrderStorageKey(getCurrentUser()) !== buyerKey) throw new Error("Tài khoản đã thay đổi. Vui lòng tải lại đơn mua.");
    return cancelCurrentBuyerOrder(orderId, groupKey);
}

function confirmCurrentBuyerOrder(orderId, groupKey) {
    const user = getCurrentUser();
    if (!user) {
        throw new Error("Vui lòng đăng nhập để xác nhận nhận hàng.");
    }
    const storageKey = getOrderStorageKey(user);
    const savedOrders = readOrderList(storageKey);
    const shopOrders = splitOrdersByShop(savedOrders, storageKey);
    let selectedOrder = null;

    for (const order of shopOrders) {
        if (order.orderId === orderId && order.groupKey === groupKey) {
            selectedOrder = order;
            break;
        }
    }

    if (!selectedOrder) {
        throw new Error("Không tìm thấy đơn hàng.");
    }
    if (selectedOrder.statusCode !== "dang_giao") {
        throw new Error("Chỉ có thể xác nhận nhận hàng khi đơn đang giao.");
    }

    saveOrderStatus(selectedOrder, "da_giao", "Khách xác nhận đã nhận được hàng");
}

// Chỉ khách sở hữu đơn đang giao mới được xác nhận đã nhận được hàng.
/**
 * @param orderId - Mã đơn cần xác nhận đã nhận hàng.
 * @param groupKey - Khóa nhóm shop trong đơn (sellerId:shopId).
 */
export async function confirmBuyerOrder(orderId, groupKey) {
    const buyerKey = getOrderStorageKey(getCurrentUser());
    if (getOrderStorageKey(getCurrentUser()) !== buyerKey) throw new Error("Tài khoản đã thay đổi. Vui lòng tải lại đơn mua.");
    return confirmCurrentBuyerOrder(orderId, groupKey);
}

// 5. CÁC HÀM NGƯỜI BÁN GỌI
// Chỉ lấy phần đơn thuộc người bán hiện tại, sau đó xếp đơn mới lên trước.
export function getSellerOrders() {
    const sellerData = sessionStorage.getItem("currentSeller")
        || localStorage.getItem("currentSeller") || "null";
    const seller = JSON.parse(sellerData);
    if (!seller) {
        throw new Error("Vui lòng đăng nhập người bán để xem đơn hàng.");
    }

    const shops = getShopList();
    const sellerOrders = [];
    // duyệt qua local storage
    for (let index = 0; index < localStorage.length; index++) {
        const storageKey = localStorage.key(index);
        if (!storageKey || !storageKey.startsWith("orders_user_")) {
            continue;
        }

        const savedOrders = readOrderList(storageKey);
        const shopOrders = splitOrdersByShop(savedOrders, storageKey);

        for (const order of shopOrders) {
            const shop = findById(shops, order.shopId);
            if (!shop) {
                continue;
            }

            const ownsShop = String(shop.sellerId) === String(seller.id);
            const ownsOrder = String(order.sellerId) === String(seller.id);
            if (ownsShop && ownsOrder) {
                sellerOrders.push(order);
            }
        }
    }
    /**
     * @param firstOrder - Đơn thứ nhất cần so sánh thời gian tạo.
     * @param secondOrder - Đơn thứ hai cần so sánh thời gian tạo.
     */
    sellerOrders.sort(function (firstOrder, secondOrder) {
        const firstTime = firstOrder.createdAt
            || parseInt(String(firstOrder.orderId).replace(/^NM/, ""), 10) || 0;
        const secondTime = secondOrder.createdAt
            || parseInt(String(secondOrder.orderId).replace(/^NM/, ""), 10) || 0;
        return secondTime - firstTime;
    });
    return sellerOrders;
}

// Mã đơn có thể giống nhau ở nhiều khách/shop nên phải ghép đủ ba thông tin.
/**
 * @param order - Phần đơn chứa sourceKey, orderId và groupKey để tạo khóa duy nhất.
 */
export function orderKey(order) {
    // Một lần mua có thể gồm nhiều shop nên không chỉ so sánh orderId.
    return JSON.stringify([order.sourceKey, order.orderId, order.groupKey]);
}

function updateCurrentSellerOrder(order, statusCode, message) {
    const sellerOrders = getSellerOrders();
    let currentOrder = null;
    for (const sellerOrder of sellerOrders) {
        if (orderKey(sellerOrder) === orderKey(order)) {
            currentOrder = sellerOrder;
            break;
        }
    }

    if (!currentOrder || currentOrder.revision !== order.revision
        || currentOrder.statusCode !== order.statusCode) {
        throw new Error("Đơn đã thay đổi. Vui lòng tải lại trước khi xử lý.");
    }

    let allowedStatuses = [];
    if (currentOrder.statusCode === "cho_xac_nhan") {
        allowedStatuses = ["cho_lay", "da_huy"];
    } else if (currentOrder.statusCode === "cho_lay") {
        allowedStatuses = ["dang_giao", "da_huy"];
    } else if (currentOrder.statusCode === "huy_cho_duyet") {
        allowedStatuses = ["da_huy", "cho_lay"];
    } else if (currentOrder.statusCode === "tra_hang") {
        allowedStatuses = ["cho_nhan_tra", "da_giao"];
    } else if (currentOrder.statusCode === "cho_nhan_tra") {
        allowedStatuses = ["da_hoan"];
    }
    // Không có thao tác của người bán khi đang giao: phải chờ khách nhận hàng.
    if (!allowedStatuses.includes(statusCode)) {
        throw new Error("Người bán không thể chuyển đơn sang trạng thái này. Đơn đang giao cần khách xác nhận đã nhận hàng.");
    }

    saveOrderStatus(currentOrder, statusCode, message);
}

// Kiểm tra đơn chưa thay đổi và người bán được phép thực hiện bước tiếp theo.
/**
 * @param order - Phần đơn của shop, gồm định danh, trạng thái và revision để kiểm tra thay đổi.
 * @param statusCode - Mã trạng thái mới thuộc orderStatuses.
 * @param message - Nội dung thao tác ghi vào lịch sử đơn.
 */
export async function updateSellerOrder(order, statusCode, message) {
    return updateCurrentSellerOrder(order, statusCode, message);
}

// 6. HIỂN THỊ TRANG ĐƠN MUA

// Chọn màu và biểu tượng để hiển thị trạng thái ở đầu thẻ đơn.
function buyerStatusBadge(status) {
    let color = "order-status-pending";
    let icon = "schedule";

    if (status === "Đang giao hàng") {
        color = "order-status-shipping";
        icon = "local_shipping";
    } else if (status === "Đã giao hàng") {
        color = "order-status-delivered";
        icon = "check_circle";
    } else if (status === "Đã hủy") {
        color = "order-status-cancelled";
        icon = "cancel";
    }

    return `<span class="badge ${color} order-status-badge"><span class="material-symbols-outlined">${icon}</span>${escapeHtml(status)}</span>`;
}

// Tạo HTML cho một thẻ đơn: sản phẩm, tổng tiền và nút xử lý của khách.
function buyerOrderCardHtml(order) {
    let itemsHtml = "";
    let quantity = 0;
    for (const item of order.items) {
        quantity += Number(item.quantity);
        let variantHtml = "";
        if (item.variant) {
            variantHtml = '<div class="order-item-variant text-muted small">Phân loại: ' + escapeHtml(item.variant) + "</div>";
        }
        itemsHtml += `<div class="order-item d-flex align-items-center gap-3">
            <img src="${escapeHtml(item.image)}" alt="" class="order-item-img">
            <div class="order-item-details flex-grow-1"><div class="order-item-name">${escapeHtml(item.name)}</div>
                ${variantHtml}<div class="order-item-shop text-muted small"><span class="material-symbols-outlined order-shop-icon">store</span>${escapeHtml(item.shopName)}</div></div>
            <div class="order-item-amount text-end"><div class="order-item-price">${money(item.price)}</div>
                <div class="order-item-qty text-muted small">x${item.quantity}</div></div></div>`;
    }
    let disabledAttribute = "disabled";
    if (canCancelBuyerOrder(order)) {
        disabledAttribute = "";
    }
    let actionHtml = `<button type="button" class="btn order-cancel-btn" data-cancel-order="${escapeHtml(order.orderId)}"
        data-group-key="${escapeHtml(order.groupKey)}" ${disabledAttribute}>Hủy đơn</button>`;
    if (order.statusCode === "dang_giao") {
        actionHtml = `<button type="button" class="btn order-receive-btn" data-receive-order="${escapeHtml(order.orderId)}"
            data-group-key="${escapeHtml(order.groupKey)}">Đã nhận được hàng</button>`;
    }
    return `<div class="order-card mb-4">
        <div class="order-card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div class="order-card-meta"><span class="material-symbols-outlined order-receipt-icon me-1">receipt_long</span><span class="order-id fw-semibold">Đơn hàng #${escapeHtml(order.orderId)}</span>
                <span class="order-date text-muted small ms-3">${escapeHtml(order.date)}</span></div>${buyerStatusBadge(order.status)}</div>
        <div class="order-card-body">${itemsHtml}</div>
        <div class="order-card-footer d-flex justify-content-between align-items-center flex-wrap gap-2">
            <span class="order-item-count text-muted small">${quantity} sản phẩm</span>
            <div class="order-card-actions">
                <div class="order-total-row"><span class="text-muted me-2">Thành tiền:</span><span class="order-total">${money(order.totalAmount)}</span></div>
                ${actionHtml}
            </div></div></div>`;
}

// Hiển thị trang Đơn mua: chọn đơn theo tab rồi vẽ từng thẻ đơn hàng.
/**
 * @param status - Tên trạng thái tiếng Việt cần lọc; mặc định "all" để lấy mọi đơn.
 */
export function renderOrderPage(status = "all") {
    const wrapper = getElement("order_items_wrapper");
    if (!wrapper) {
        return;
    }
    if (!getCurrentUser()) {
        wrapper.innerHTML = `<div class="order-empty-state text-center">
            <div class="order-empty-icon mb-3"><span class="material-symbols-outlined order-empty-symbol">receipt_long</span></div>
            <h5 class="text-muted mb-3">Vui lòng đăng nhập để xem đơn hàng</h5>
            <a href="/html/login.html" class="btn order-login-btn px-5">Đăng nhập</a></div>`;
        return;
    }
    const allOrders = getOrders();
    const orders = [];
    for (const order of allOrders) {
        if (status === "all" || order.status === status) {
            orders.push(order);
        }
    }
    if (orders.length === 0) {
        let emptyTitle = "Chưa có đơn hàng nào";
        let emptyMessage = "Hãy khám phá hàng nghìn sản phẩm hấp dẫn!";
        if (status !== "all") {
            emptyTitle = "Không có đơn hàng nào";
            emptyMessage = "Chưa có đơn hàng ở trạng thái này.";
        }
        wrapper.innerHTML = `<div class="order-empty-state text-center">
            <div class="order-empty-icon mb-3"><span class="material-symbols-outlined order-empty-symbol">shopping_bag</span></div>
            <h5 class="text-muted mb-2">${emptyTitle}</h5>
            <p class="text-muted small mb-4">${emptyMessage}</p>
            <a href="/html/catalog_product.html" class="btn order-shop-btn px-5">Mua sắm ngay</a></div>`;
        return;
    }
    let html = "";
    for (const order of orders) {
        html += buyerOrderCardHtml(order);
    }
    wrapper.innerHTML = html;
}
