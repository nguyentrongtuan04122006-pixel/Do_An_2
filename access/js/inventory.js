// Tồn kho dùng chung cho trang sản phẩm, giỏ hàng và quản lý của người bán.
const optionGroups = ["color", "type"];

export async function withInventoryLock(action) {
    if (globalThis.navigator?.locks?.request) {
        return globalThis.navigator.locks.request("novamall-inventory", action);
    }
    return action();
}

export function getVariantKey(color = "", type = "") {
    return JSON.stringify([String(color), String(type)]);
}

function stockNumber(value) {
    const stock = Number(value);
    if (!Number.isSafeInteger(stock) || stock < 0) {
        throw new Error("Tồn kho phải là số nguyên không âm.");
    }
    return stock;
}

function getOptions(product, group) {
    return (product.options?.[group] || []).map(option => ({
        ...option,
        value: String(option.value ?? option.name ?? "")
    }));
}

function variantCombinations(product) {
    const colors = getOptions(product, "color");
    const types = getOptions(product, "type");
    if (!colors.length && !types.length) return [];
    return (colors.length ? colors : [{ value: "" }]).flatMap(color =>
        (types.length ? types : [{ value: "" }]).map(type => ({
            id: getVariantKey(color.value, type.value),
            color: color.value,
            type: type.value,
            disabled: color.disabled === true || type.disabled === true
        }))
    );
}

export function normalizeProductInventory(product) {
    const combinations = variantCombinations(product);
    if (!combinations.length) {
        return { ...product, stock: stockNumber(product.stock ?? 0), variants: [] };
    }

    const hasInventory = Array.isArray(product.variants);
    const inventory = new Map((product.variants || []).map(variant => [
        getVariantKey(variant.color ?? "", variant.type ?? ""), variant
    ]));
    // Dữ liệu cũ chỉ có tổng kho: chia tổng sẵn có, không nhân số lượng theo biến thể.
    const enabledCount = combinations.filter(variant => !variant.disabled).length;
    const oldStock = hasInventory ? 0 : stockNumber(product.stock ?? 0);
    const eachStock = enabledCount ? Math.floor(oldStock / enabledCount) : 0;
    let remainder = enabledCount ? oldStock % enabledCount : 0;
    const variants = combinations.map(({ disabled, ...variant }) => {
        let stock = 0;
        if (hasInventory) {
            stock = stockNumber(inventory.get(variant.id)?.stock ?? 0);
        } else if (!disabled) {
            stock = eachStock + (remainder > 0 ? 1 : 0);
            remainder = Math.max(0, remainder - 1);
        }
        return { ...variant, stock };
    });
    const stock = stockNumber(variants.reduce((total, variant) => total + variant.stock, 0));
    return { ...product, variants, stock };
}

export function getProductVariants(product) {
    return normalizeProductInventory(product).variants;
}

export function findProductVariant(product, selection = {}) {
    const variants = getProductVariants(product);
    if (!variants.length) return null;
    const selectedValues = {};
    for (const group of optionGroups) {
        const options = getOptions(product, group);
        if (!options.length) {
            const value = selection[`${group}Value`];
            const label = selection[group];
            if ((value !== undefined && value !== null && value !== "") ||
                (label && !(group === "color" && label === "Tiêu chuẩn"))) return null;
            selectedValues[group] = "";
            continue;
        }
        const canonicalValue = selection[`${group}Value`];
        const selected = canonicalValue ?? selection[group];
        if (selected === undefined || selected === null || selected === "") {
            // ID biến thể đủ để tra cứu các dòng giỏ hàng đã được chuẩn hóa.
            if (selection.variantId) continue;
            return null;
        }
        const option = canonicalValue !== undefined && canonicalValue !== null
            ? options.find(option => option.value === String(selected))
            : options.find(option => option.name === selected) || options.find(option => option.value === String(selected));
        if (!option) return null;
        selectedValues[group] = option.value;
    }
    return variants.find(variant =>
        (!selection.variantId || variant.id === selection.variantId) &&
        optionGroups.every(group => selectedValues[group] === undefined || variant[group] === selectedValues[group])
    ) || null;
}

export function isValidStockSelection(product, selection = {}) {
    if (!product) return false;
    if (getProductVariants(product).length) return !!findProductVariant(product, selection);
    // Giỏ cũ không được tự chuyển một phân loại đã xóa thành sản phẩm tiêu chuẩn.
    return !selection.variantId && !selection.colorValue && !selection.typeValue &&
        (!selection.color || selection.color === "Tiêu chuẩn") && !selection.type;
}

export function getAvailableStock(product, selection = {}) {
    if (!product || product.status !== "DANG_BAN") return 0;
    const normalized = normalizeProductInventory(product);
    if (!isValidStockSelection(normalized, selection)) return 0;
    return normalized.variants.length
        ? findProductVariant(normalized, selection)?.stock ?? 0
        : normalized.stock;
}

export function validateStockItems(products, items) {
    if (!Array.isArray(items) || !items.length) {
        throw new Error("Vui lòng chọn sản phẩm để mua.");
    }
    const reservations = new Map();
    for (const item of items) {
        const product = products.find(product => String(product.id) === String(item.productId));
        if (!product || product.status !== "DANG_BAN") {
            throw new Error(`Sản phẩm ${item.name || "đã chọn"} không còn được bán.`);
        }
        const quantity = Number(item.quantity);
        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            throw new Error("Số lượng mua phải là số nguyên lớn hơn 0.");
        }
        const normalized = normalizeProductInventory(product);
        const variant = findProductVariant(normalized, item);
        if (!isValidStockSelection(normalized, item)) {
            throw new Error(`Vui lòng chọn lại phân loại của ${product.name}.`);
        }
        const variantId = variant?.id ?? null;
        const key = JSON.stringify([String(product.id), variantId]);
        const reservation = reservations.get(key) || { productId: product.id, variantId, quantity: 0 };
        reservation.quantity += quantity;
        const stock = variant ? variant.stock : normalized.stock;
        if (!Number.isSafeInteger(reservation.quantity) || reservation.quantity > stock) {
            const label = [item.color, item.type].filter(Boolean).join(" / ");
            throw new Error(stock === 0
                ? `${product.name}${label ? ` (${label})` : ""} đã hết hàng.`
                : `${product.name}${label ? ` (${label})` : ""} chỉ còn ${stock} sản phẩm trong kho.`);
        }
        reservations.set(key, reservation);
    }
    return [...reservations.values()];
}

export function deductStockItems(products, items) {
    const reservations = validateStockItems(products, items);
    return products.map(product => {
        const normalized = normalizeProductInventory(product);
        const deductions = reservations.filter(item => String(item.productId) === String(product.id));
        if (!deductions.length) return normalized;
        if (!normalized.variants.length) {
            return { ...normalized, stock: normalized.stock - deductions[0].quantity };
        }
        const variants = normalized.variants.map(variant => ({
            ...variant,
            stock: variant.stock - (deductions.find(item => item.variantId === variant.id)?.quantity || 0)
        }));
        return normalizeProductInventory({ ...normalized, variants });
    });
}
