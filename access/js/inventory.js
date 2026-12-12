// Tồn kho dùng chung cho trang sản phẩm, giỏ hàng và quản lý của người bán.
//đổng bộ tồn kho giữa các trang


//chuyển mảng màu và loại sang json
export function getVariantKey(color = "", type = "") {
    return JSON.stringify([String(color), String(type)]);
}
export function getProductVariants(product) {
    return Array.isArray(product?.variants) ? product.variants : [];
}

function findVariantInList(variants, selection = {}) {
    if (selection.variantId) {
        return variants.find(variant => variant.id === selection.variantId) || null;
    }
    const color = selection.colorValue ?? "";
    const type = selection.typeValue ?? "";
    return variants.find(variant =>
        variant.color === String(color) &&
        variant.type === String(type)
    ) || null;
}

//tìm một phiên bản sản phẩm dựa vào màu sắc và phân loại mà người mua đã chọn.
export function findProductVariant(product, selection = {}) {
    return findVariantInList(getProductVariants(product), selection);
}
//kiểm tra phân loại sp đc chọn có hợp lệ ko
export function isValidStockSelection(product, selection = {}) {
    if (!product) return false;
    const variants = getProductVariants(product);
    if (variants.length) 
        return !!findVariantInList(variants, selection);
    return !selection.variantId && !selection.colorValue && !selection.typeValue &&
        (!selection.color || selection.color === "Tiêu chuẩn") && !selection.type;
}
//lấy số lượng sp còn lại trong kho ng mua chọn
export function layTonKhoSanPhamDangChon(product, selection = {}) {
    if (!product || product.status !== "DANG_BAN") {
        return 0;
    }
    const variants = getProductVariants(product);
    if (variants.length) {
        return findVariantInList(variants, selection)?.stock ?? 0;
    }
    return isValidStockSelection(product, selection) ? (product.stock ?? 0) : 0;
}

// Kiểm tra tồn kho của các dòng mua; sản phẩm đầu vào đã được chuẩn hóa khi ghi.
export function validateStockItems(products, items) {
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Vui lòng chọn sản phẩm để mua.");
    }
    const productsById = new Map();
    for (const product of products) {
        const productId = String(product.id);
        if (!productsById.has(productId)) productsById.set(productId, product);
    }

    const reservations = new Map();
    for (const item of items) {
        const product = productsById.get(String(item.productId));
        if (!product || product.status !== "DANG_BAN") {
            throw new Error(`Sản phẩm ${item.name || "đã chọn"} không còn được bán.`);
        }z
        const quantity = Number(item.quantity);
        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            throw new Error("Số lượng mua phải là số nguyên lớn hơn 0.");
        }
        const variants = getProductVariants(product);
        const variant = findVariantInList(variants, item);
        if ((variants.length && !variant) || (!variants.length && !isValidStockSelection(product, item))) {
            throw new Error(`Vui lòng chọn lại phân loại của ${product.name}.`);
        }
        const variantId = variant?.id ?? null;
        const key = JSON.stringify([String(product.id), variantId]);
        let reservation = reservations.get(key);
        if (!reservation) {
            reservation = { productId: product.id, variantId, quantity: 0 };
        }
        reservation.quantity += quantity;
        const stock = variant ? variant.stock : product.stock;
        if (!Number.isSafeInteger(reservation.quantity) || reservation.quantity > stock) {
            const label = [item.color, item.type].filter(Boolean).join(" / ");
            const detail = label ? ` (${label})` : "";
            if (stock === 0) {
                throw new Error(`${product.name}${detail} đã hết hàng.`);
            }
            throw new Error(`${product.name}${detail} chỉ còn ${stock} sản phẩm trong kho.`);
        }
        reservations.set(key, reservation);
    }
    return Array.from(reservations.values());
}

// Trừ tồn kho theo các dòng hàng đã được kiểm tra.
export function deductStockItems(products, items) {
    // Kiểm tra sản phẩm và số lượng mua có hợp lệ không
    const reservations = validateStockItems(products, items);
    // Tạo mảng sản phẩm mới
    const updatedProducts = [];
    for (const product of products) {
        // Tìm các sản phẩm được đặt mua
        const deductions = reservations.filter(
            item => String(item.productId) === String(product.id)
        );

        // Nếu sản phẩm không được mua thì giữ nguyên
        if (deductions.length === 0) {
            updatedProducts.push(product);
            continue;
        }

        const variants = getProductVariants(product);
        // Trường hợp sản phẩm không có phân loại
        if (variants.length === 0) {
            const quantity = deductions[0].quantity;
            updatedProducts.push({
                ...product,
                stock: product.stock - quantity
            });

            continue;
        }

        // Trường hợp sản phẩm có phân loại
        const updatedVariants = [];
        for (const variant of variants) {
            let quantity = 0;
            // Tìm số lượng mua của phân loại hiện tại
            for (const item of deductions) {
                if (item.variantId === variant.id) {
                    quantity = item.quantity;
                    break;
                }
            }

            // Tạo phân loại mới với số lượng tồn kho đã trừ
            updatedVariants.push({
                ...variant,
                stock: variant.stock - quantity
            });
        }

        // Tính tổng tồn kho của các phân loại
        let totalStock = 0;

        for (const variant of updatedVariants) {
            totalStock += variant.stock;
        }

        // Thêm sản phẩm đã cập nhật vào mảng mới
        updatedProducts.push({
            ...product,
            variants: updatedVariants,
            stock: totalStock
        });
    }

    return updatedProducts;
}
