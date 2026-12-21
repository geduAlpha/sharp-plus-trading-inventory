const RawMaterial = require('../models/RawMaterial');
const Setting = require('../models/Setting');

/**
 * Standardize store location names
 */
const normalizeStore = (store, fallback = 'Main Store') => {
  const s = (store || '').trim();
  return s || fallback;
};

/**
 * Look up stock balance of a material for a specific store location
 */
const getStoreStock = (material, storeName) => {
  if (!material) return 0;
  const target = normalizeStore(storeName, material.storeLocation || 'Main Store').toLowerCase();
  const matStore = normalizeStore(material.storeLocation || 'Main Store').toLowerCase();

  if (Array.isArray(material.storeBalances) && material.storeBalances.length > 0) {
    const entry = material.storeBalances.find(
      (b) => (b.store || '').trim().toLowerCase() === target
    );
    if (entry !== undefined && entry.balance !== undefined && entry.balance !== null) {
      return Number(entry.balance);
    }
  }

  // If storeBalances is not yet initialized for this store:
  // If it's the material's primary storeLocation, return currentStock; otherwise 0
  if (target === matStore) {
    return Number(material.currentStock) || 0;
  }
  return 0;
};

/**
 * Check if negative stock is permitted in system settings
 */
const isNegativeStockAllowed = async () => {
  try {
    const setting = await Setting.findOne().select('allowNegativeStock').lean();
    return Boolean(setting?.allowNegativeStock);
  } catch {
    return false;
  }
};

/**
 * Validate that reductions (out movements) do not violate the allowNegativeStock rule
 * Aggregates multiple lines for the same material & store within the transaction.
 */
const validateStockForReduction = async (items, defaultStore, session = null, options = {}) => {
  const allowNegative = await isNegativeStockAllowed();
  if (allowNegative) {
    return { valid: true };
  }

  // Aggregate quantity per materialId + store
  const requirements = {};
  const uniqueIds = new Set();
  for (const item of items) {
    const matId = String(item.material?._id || item.material);
    const store = normalizeStore(item.storeLocation || defaultStore);
    const key = `${matId}:::${store}`;
    requirements[key] = (requirements[key] || 0) + Number(item.quantity || 0);
    if (matId) uniqueIds.add(matId);
  }

  const q = RawMaterial.find({ _id: { $in: Array.from(uniqueIds) } }).lean();
  if (session) q.session(session);
  const mats = await q;
  const matMap = new Map(mats.map((m) => [String(m._id), m]));

  for (const [key, reqQty] of Object.entries(requirements)) {
    const [matId, store] = key.split(':::');
    const mat = matMap.get(matId);

    if (!mat) {
      if (options.ignoreMissing || options.isReversal) {
        continue;
      }
      return {
        valid: false,
        error: `Material with ID ${matId} not found during stock validation.`,
      };
    }

    const available = getStoreStock(mat, store);
    if (available < reqQty) {
      return {
        valid: false,
        error: `Insufficient stock in "${store}" for item "${mat.name}". Available stock is ${available} ${mat.unit || ''}, but voucher requests reduction of ${reqQty} ${mat.unit || ''}. Negative stock is disabled in system settings.`,
      };
    }
  }

  return { valid: true };
};

/**
 * Apply atomic stock movement (in or out) to RawMaterial document and per-store balances
 */
const applyStockMovement = async (items, direction, session = null, options = {}) => {
  const { defaultStore = 'Main Store', updateWac = false } = options;
  if (!Array.isArray(items) || items.length === 0) return;

  const uniqueIds = [
    ...new Set(
      items
        .map((item) => item.material?._id || item.material)
        .filter(Boolean)
        .map((id) => String(id))
    ),
  ];
  if (uniqueIds.length === 0) return;

  const q = RawMaterial.find({ _id: { $in: uniqueIds } });
  if (session) q.session(session);
  const mats = await q;
  const matMap = new Map(mats.map((m) => [String(m._id), m]));

  const dirtyMats = new Set();
  const productPriceByCode = new Map();

  for (const item of items) {
    const matId = String(item.material?._id || item.material || '');
    const mat = matMap.get(matId);

    if (!mat) {
      if (options.ignoreMissing || options.isReversal) {
        console.warn(`[applyStockMovement] Material ${matId} not found during stock movement/reversal. Skipping balance adjustment.`);
        continue;
      }
      throw new Error(`Material not found: ${matId}`);
    }

    const store = normalizeStore(item.storeLocation || defaultStore || mat.storeLocation);
    const targetStoreLower = store.toLowerCase();
    const qty = Number(item.quantity) || 0;
    const delta = direction === 'in' ? qty : -qty;

    // Ensure storeBalances array exists
    if (!Array.isArray(mat.storeBalances)) {
      mat.storeBalances = [];
    }

    // If storeBalances is completely empty, initialize it with the current stock at the primary store
    if (mat.storeBalances.length === 0) {
      const primary = normalizeStore(mat.storeLocation || 'Main Store');
      mat.storeBalances.push({
        store: primary,
        balance: Number(mat.currentStock) || 0,
      });
    }

    // Find the entry for this store
    let entry = mat.storeBalances.find(
      (b) => (b.store || '').trim().toLowerCase() === targetStoreLower
    );

    if (!entry) {
      // If entry doesn't exist, start with 0 (or currentStock if it was the primary store)
      const initial =
        targetStoreLower === normalizeStore(mat.storeLocation).toLowerCase()
          ? Number(mat.currentStock) || 0
          : 0;
      entry = { store, balance: initial };
      mat.storeBalances.push(entry);
    }

    // Capture stock & cost before applying delta so GRV / stock-in computes true WAC
    const prevStock = Math.max(0, Number(mat.currentStock) || 0);
    const prevCost = Math.max(0, Number(mat.unitCost) || 0);
    const inCost = Number(item.unitCost) || 0;

    // Update store balance and currentStock
    entry.balance = Math.round((entry.balance + delta) * 10000) / 10000;
    mat.currentStock = Math.round(((mat.currentStock || 0) + delta) * 10000) / 10000;

    // Compute Weighted Average Cost (WAC) on stock receipt/GRV without overwriting with latest cost blindly
    if (inCost > 0 && !options.isReversal && (updateWac || options.updateCost || direction === 'in')) {
      if (updateWac && direction === 'in' && prevStock > 0 && prevCost > 0 && qty > 0) {
        mat.unitCost = Math.round((((prevStock * prevCost) + (qty * inCost)) / (prevStock + qty)) * 10000) / 10000;
      } else {
        mat.unitCost = Math.round(inCost * 10000) / 10000;
      }
    }

    // Never overwrite item or linked Product sellingPrice with unitCost; only sync when explicitly requested with a valid sellingPrice
    if (options.syncSellingPrice === true && mat.code && Number(item.sellingPrice) > 0) {
      productPriceByCode.set(mat.code, Number(item.sellingPrice));
    }

    dirtyMats.add(mat);
  }

  if (dirtyMats.size > 0) {
    const bulkOps = Array.from(dirtyMats).map((mat) => ({
      updateOne: {
        filter: { _id: mat._id },
        update: {
          $set: {
            currentStock: mat.currentStock,
            storeBalances: mat.storeBalances.map((b) => ({
              ...(b._id ? { _id: b._id } : {}),
              store: b.store,
              balance: b.balance,
            })),
            unitCost: mat.unitCost,
          },
        },
      },
    }));
    await RawMaterial.bulkWrite(bulkOps, session ? { session } : {});
  }

  if (productPriceByCode.size > 0) {
    try {
      const Product = require('../models/Product');
      const productOps = Array.from(productPriceByCode.entries()).map(([code, sellingPrice]) => ({
        updateMany: {
          filter: { code, deletedAt: null },
          update: { $set: { sellingPrice } },
        },
      }));
      await Product.bulkWrite(productOps, session ? { session } : {});
    } catch { /* ignore non-blocking product sync */ }
  }
};

/**
 * Reverse an earlier applied stock movement (e.g. on voucher edit, void, or delete)
 */
const reverseStockMovement = async (items, originalDirection, session = null, options = {}) => {
  const reversedDirection = originalDirection === 'in' ? 'out' : 'in';
  await applyStockMovement(items, reversedDirection, session, {
    ...options,
    isReversal: true,
    ignoreMissing: true,
    updateWac: false, // Reversal should not skew WAC cost upwards
  });
};

module.exports = {
  normalizeStore,
  getStoreStock,
  isNegativeStockAllowed,
  validateStockForReduction,
  applyStockMovement,
  reverseStockMovement,
};
