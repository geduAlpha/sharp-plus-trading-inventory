const asyncHandler = require('express-async-handler');
const Category = require('../models/Category');
const RawMaterial = require('../models/RawMaterial');

const DEFAULT_CATEGORIES = [
  'Produce',
  'Meat & Poultry',
  'Fish & SeaArticle',
  'Dairy & Eggs',
  'Bakery & Pastry',
  'Grains',
  'Spices & Seasonings',
  'Pantry',
  'Frozen Articles',
  'Beverages',
  'Soft Drinks & Juices',
  'Beer & Wine',
  'Liquor & Spirits',
  'Coffee & Tea',
  'Mineral Water',
  'Housekeeping',
  'Cleaning Supplies',
  'Disposables & Packaging',
  'Maintenance & Hardware',
  'Stationery',
  'General',
];

const escapeRegex = (str) => String(str).replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');

// GET /api/categories
const getCategories = asyncHandler(async (req, res) => {
  const { search, usedOnly } = req.query;
  const filter = { isActive: true, deletedAt: null };
  if (search) {
    const escaped = escapeRegex(search.trim());
    filter.name = { $regex: new RegExp(escaped, 'i') };
  }

  const categories = await Category.find(filter).sort({ name: 1 }).lean();

  // Aggregate active article counts per category
  const itemCounts = await RawMaterial.aggregate([
    { $match: { isActive: true, deletedAt: null } },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);

  const countMap = {};
  const usedCatNames = new Map();
  itemCounts.forEach((c) => {
    if (!c._id) return;
    const rawName = String(c._id).trim();
    if (!rawName) return;
    const key = rawName.toLowerCase();
    countMap[key] = (countMap[key] || 0) + c.count;
    if (!usedCatNames.has(key)) usedCatNames.set(key, rawName);
  });

  if (usedOnly === 'true' || usedOnly === '1') {
    const seen = new Set();
    const usedList = [];

    for (const cat of categories) {
      const key = cat.name.trim().toLowerCase();
      const count = countMap[key] || 0;
      if (count > 0 && !seen.has(key)) {
        seen.add(key);
        usedList.push({ ...cat, itemCount: count });
      }
    }

    for (const [key, rawName] of usedCatNames.entries()) {
      if (!seen.has(key) && (!search || new RegExp(escapeRegex(search.trim()), 'i').test(rawName))) {
        seen.add(key);
        usedList.push({ _id: `used_${key}`, name: rawName, description: '', isActive: true, itemCount: countMap[key] || 0 });
      }
    }

    usedList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    return res.json(usedList);
  }

  const enriched = categories
    .filter((cat) => {
      // Omit unused legacy auto-seeded default categories that have 0 articles
      const count = countMap[cat.name.trim().toLowerCase()] || 0;
      if (cat.description === 'Default category' && count === 0) return false;
      return true;
    })
    .map((cat) => ({
      ...cat,
      itemCount: countMap[cat.name.trim().toLowerCase()] || 0,
    }));

  res.json(enriched);
});

// POST /api/categories
const createCategory = asyncHandler(async (req, res) => {
  const name = (req.body.name || '').trim();
  const description = (req.body.description || '').trim();

  if (!name) {
    res.status(400);
    throw new Error('Category name is required.');
  }

  const escaped = escapeRegex(name);
  const existing = await Category.findOne({
    name: { $regex: new RegExp(`^${escaped}$`, 'i') },
  });

  if (existing) {
    res.status(400);
    throw new Error(`Category "${existing.name}" already exists.`);
  }

  const category = await Category.create({ name, description, isActive: true });
  res.status(201).json(category);
});

// PUT /api/categories/:id
const updateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const category = await Category.findById(id);
  if (!category) {
    res.status(404);
    throw new Error('Category not found.');
  }

  const newName = (req.body.name || '').trim();
  const description = req.body.description !== undefined ? req.body.description.trim() : category.description;

  if (!newName) {
    res.status(400);
    throw new Error('Category name cannot be empty.');
  }

  const escaped = escapeRegex(newName);
  const existing = await Category.findOne({
    _id: { $ne: id },
    name: { $regex: new RegExp(`^${escaped}$`, 'i') },
  });

  if (existing) {
    res.status(400);
    throw new Error(`Category "${existing.name}" already exists.`);
  }

  const oldName = category.name;
  category.name = newName;
  category.description = description;
  await category.save();

  // If category name was renamed, cascade update to RawMaterials
  if (oldName.toLowerCase() !== newName.toLowerCase()) {
    await RawMaterial.updateMany(
      { category: { $regex: new RegExp(`^${escapeRegex(oldName)}$`, 'i') } },
      { category: newName }
    );
  }

  res.json(category);
});

// DELETE /api/categories/:id
const deleteCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const category = await Category.findById(id);
  if (!category) {
    res.status(404);
    throw new Error('Category not found.');
  }

  // Check if any items belong to this category
  const count = await RawMaterial.countDocuments({
    category: { $regex: new RegExp(`^${escapeRegex(category.name)}$`, 'i') },
    isActive: true,
    deletedAt: null,
  });

  if (count > 0) {
    res.status(400);
    throw new Error(
      `Cannot delete category "${category.name}": ${count} active item(s) are currently assigned to this category. Please reassign them first.`
    );
  }

  category.isActive = false;
  category.deletedAt = new Date();
  category.deletedBy = req.user?.name || 'System';
  category.deletedFrom = 'categories';
  await category.save();
  res.json({ message: `Category "${category.name}" moved to recycle bin.` });
});

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
};
