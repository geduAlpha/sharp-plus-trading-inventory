const asyncHandler = require('express-async-handler');
const crypto = require('crypto');
const Company = require('../models/Company');
const User = require('../models/User');
const Setting = require('../models/Setting');
const { ApiKey } = require('../models/ErpIntegration');
const { hashApiKey } = require('../middleware/apiKeyAuthMiddleware');
const tg = require('../utils/telegramNotifier');
const { validateTinNumber, validatePhoneNumber } = require('../utils/validators');
const { emitCompanySettingsChanged } = require('../utils/settingsSyncBus');
const { computeLicenseState, applyCompanyLicenseFields } = require('../utils/licenseHelper');

const FULL_COMPANY_MODULES = {
  dashboard: true,
  items: true,
  products: true,
  cashSales: true,
  creditSales: true,
  customers: true,
  suppliers: true,
  purchases: true,
  stockMovements: true,
  stockRequests: true,
  adjustments: true,
  consumption: true,
  salesMarketing: true,
  accounting: true,
  reports: true,
  analytics: true,
  staff: true,
  digitalMenu: true,
};

/**
 * Provision (or rotate) a dedicated External ERP API Key bound to a Company & TIN Number
 */
const provisionCompanyApiKey = async (company, actor = null) => {
  const rawSecret = `sk_erp_${crypto.randomBytes(24).toString('hex')}`;
  const keyPrefix = `${rawSecret.slice(0, 14)}...${rawSecret.slice(-4)}`;
  const keyHash = hashApiKey(rawSecret);

  const apiKeyDoc = await ApiKey.create({
    name: `${company.name} (TIN: ${company.tinNumber || 'N/A'})`,
    keyPrefix,
    keyHash,
    company: company._id,
    companyName: company.name,
    tinNumber: company.tinNumber || '',
    scopes: ['*', 'read:stock_balance', 'read:transactions', 'read:sales_audit', 'read:reports'],
    rateLimitPerMinute: 240,
    isActive: true,
    notes: `Auto-provisioned full-access customer API key for ${company.name} (TIN: ${company.tinNumber || 'N/A'})`,
    createdBy: actor?._id || company.ownerUser || null,
    createdByName: actor?.name || company.ownerName || 'System',
  });

  company.apiKeyId = apiKeyDoc._id;
  company.apiKeyPrefix = keyPrefix;
  await company.save();

  return {
    id: apiKeyDoc._id,
    keyPrefix,
    plainTextKey: rawSecret,
    tinNumber: apiKeyDoc.tinNumber,
    scopes: apiKeyDoc.scopes,
  };
};

// Helper to ensure at least one default company exists (migrates Setting if necessary)
const ensureDefaultCompany = async () => {
  const count = await Company.countDocuments();
  if (count === 0) {
    const setting = (await Setting.findOne()) || {};
    const adminUser = await User.findOne({ role: 'admin' });
    const defaultCompany = await Company.create({
      name: setting.companyName || 'Sharp Plus Trading PLC',
      tradeName: setting.tradeName || setting.companyName || 'Sharp Plus',
      systemEmail: setting.systemEmail || 'info@sharpplus.com',
      phone: setting.phone || '+251 911 000 111',
      address: setting.address || 'Addis Ababa, Ethiopia',
      city: setting.city || 'Addis Ababa',
      country: setting.country || 'Ethiopia',
      tinNumber: setting.tinNumber || '',
      vatNumber: setting.vatNumber || '',
      currency: setting.currency || 'ETB',
      currencySymbol: setting.currencySymbol || 'ETB',
      taxRate: setting.taxRate || 15,
      logo: setting.companyLogo || '',
      ownerName: setting.ownerName || 'System Admin',
      ownerEmail: setting.ownerEmail || 'admin@company.com',
      ownerPhone: setting.ownerPhone || '',
      ownerUser: adminUser ? adminUser._id : null,
      accessGranted: true,
      status: 'active',
      isDefault: true,
    });

    // Associate unlinked existing users with default company
    await User.updateMany(
      { company: null, role: { $ne: 'developer' } },
      { $set: { company: defaultCompany._id, companyName: defaultCompany.name } }
    );

    return defaultCompany;
  }
};

// @desc    Get all companies (with staff counts)
// @route   GET /api/companies
// @access  Private (Developer, Admin)
const getCompanies = asyncHandler(async (req, res) => {
  await ensureDefaultCompany();

  // If requester is not developer, return their own company + companies they registered; support optional ?tinNumber=
  let query = {};
  if (req.user.role !== 'developer') {
    const orClauses = [{ registeredBy: req.user._id }, { ownerUser: req.user._id }, { ownerEmail: req.user.email }];
    if (req.user.company) orClauses.push({ _id: req.user.company });
    if (req.user.tinNumber) orClauses.push({ tinNumber: req.user.tinNumber });
    query.$or = orClauses;
  }
  if (req.query.tinNumber && String(req.query.tinNumber).trim()) {
    query.tinNumber = { $regex: String(req.query.tinNumber).trim(), $options: 'i' };
  }

  const companies = await Company.find(query).sort({ createdAt: -1 });

  // Attach live staff count to each company
  const enhancedCompanies = await Promise.all(
    companies.map(async (comp) => {
      const staffCount = await User.countDocuments({ company: comp._id });
      const activeStaffCount = await User.countDocuments({ company: comp._id, isActive: true });
      return {
        ...comp.toObject(),
        staffCount,
        activeStaffCount,
        licenseStatus: computeLicenseState(comp),
      };
    })
  );

  res.json(enhancedCompanies);
});

// @desc    Get single company by ID with its staff members
// @route   GET /api/companies/:id
// @access  Private (Developer, Admin)
const getCompanyById = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  // Restrict access for non-developers to their own company
  if (req.user.role !== 'developer' && String(req.user.company) !== String(company._id)) {
    res.status(403);
    throw new Error('Not authorized to access another company profile');
  }

  const staff = await User.find({ company: company._id })
    .select('-password')
    .sort({ createdAt: -1 });

  res.json({
    company,
    staff,
  });
});

// @desc    Create / Provision a new company
// @route   POST /api/companies
// @access  Private (Developer)
const createCompany = asyncHandler(async (req, res) => {
  const {
    name,
    tradeName,
    systemEmail,
    phone,
    address,
    city,
    country,
    tinNumber,
    vatNumber,
    currency,
    currencySymbol,
    taxRate,
    logo,
    notes,
    ownerName,
    ownerEmail,
    ownerPassword,
    ownerPhone,
    maxUsers,
    allowedModules,
  } = req.body;

  if (!name || !name.trim()) {
    res.status(400);
    throw new Error('Company name is required');
  }
  if (!ownerName || !ownerName.trim()) {
    res.status(400);
    throw new Error('Owner name is required');
  }
  if (!ownerEmail || !ownerEmail.trim()) {
    res.status(400);
    throw new Error('Owner email is required');
  }

  const tinCheck = validateTinNumber(tinNumber, { required: Boolean(tinNumber && String(tinNumber).trim()), label: 'TIN Number' });
  if (!tinCheck.valid) {
    res.status(400);
    throw new Error(tinCheck.message);
  }
  const companyPhoneCheck = validatePhoneNumber(phone, { required: false, label: 'Company Phone' });
  if (!companyPhoneCheck.valid) {
    res.status(400);
    throw new Error(companyPhoneCheck.message);
  }
  const ownerPhoneCheck = validatePhoneNumber(ownerPhone, { required: false, label: 'Owner Phone' });
  if (!ownerPhoneCheck.valid) {
    res.status(400);
    throw new Error(ownerPhoneCheck.message);
  }

  const cleanOwnerEmail = ownerEmail.trim().toLowerCase();
  const cleanCompanyName = name.trim();

  // Create Company document
  const { licenseType, trialDays, simulateDaysElapsed, startDate, trialStartedAt } = req.body;
  const resolvedLicenseType = ['free_trial', 'paid', 'unlimited'].includes(licenseType) ? licenseType : 'paid';

  const company = new Company({
    name: cleanCompanyName,
    tradeName: tradeName ? tradeName.trim() : cleanCompanyName,
    systemEmail: systemEmail ? systemEmail.trim().toLowerCase() : cleanOwnerEmail,
    phone: companyPhoneCheck.value,
    address: address ? address.trim() : '',
    city: city ? city.trim() : 'Addis Ababa',
    country: country ? country.trim() : 'Ethiopia',
    tinNumber: tinCheck.value,
    vatNumber: vatNumber ? String(vatNumber).trim() : '',
    currency: currency ? currency.trim() : 'ETB',
    currencySymbol: currencySymbol ? currencySymbol.trim() : (currency || 'ETB'),
    taxRate: taxRate !== undefined && taxRate !== '' ? Number(taxRate) : 15,
    logo: logo || '',
    notes: notes || '',
    ownerName: ownerName.trim(),
    ownerEmail: cleanOwnerEmail,
    ownerPhone: ownerPhoneCheck.value,
    maxUsers: maxUsers ? Number(maxUsers) : 50,
    allowedModules: allowedModules || undefined,
    accessGranted: true,
    status: 'active',
  });
  applyCompanyLicenseFields(company, {
    licenseType: resolvedLicenseType,
    trialDays: trialDays || 5,
    simulateDaysElapsed,
    startDate: startDate || trialStartedAt || null,
  });
  await company.save();

  // Provision or link owner account
  let owner = await User.findOne({ email: cleanOwnerEmail });
  if (!owner) {
    owner = await User.create({
      name: ownerName.trim(),
      email: cleanOwnerEmail,
      password: ownerPassword || 'admin123',
      role: 'admin',
      phone: ownerPhoneCheck.value,
      tinNumber: tinCheck.value,
      company: company._id,
      companyName: company.name,
      isActive: true,
    });
  } else {
    owner.company = company._id;
    owner.companyName = company.name;
    await owner.save();
  }

  company.ownerUser = owner._id;
  await company.save();

  // Initialize isolated company settings with default Nordic Frost theme
  try {
    const { getOrCreateCompanySetting } = require('../utils/companySettings');
    await getOrCreateCompanySetting(company._id);
  } catch {}

  res.status(201).json(company);
});

const canManageCompany = (reqUser, company) => {
  if (!reqUser || !company) return false;
  if (reqUser.role === 'developer') return true;
  if (reqUser.company && String(reqUser.company) === String(company._id)) return true;
  if (company.registeredBy && String(company.registeredBy) === String(reqUser._id)) return true;
  if (company.ownerUser && String(company.ownerUser) === String(reqUser._id)) return true;
  return false;
};

// @desc    Update company profile
// @route   PUT /api/companies/:id
// @access  Private (Developer, Company Admin)
const updateCompany = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  if (!canManageCompany(req.user, company)) {
    res.status(403);
    throw new Error('Not authorized to modify another company');
  }

  const fields = [
    'name', 'tradeName', 'systemEmail', 'phone', 'address', 'city',
    'country', 'tinNumber', 'vatNumber', 'currency', 'currencySymbol', 'logo', 'notes',
    'ownerName', 'ownerEmail', 'ownerPhone', 'accessNotes',
  ];

  if (req.body.tinNumber !== undefined && String(req.body.tinNumber).trim() !== String(company.tinNumber || '').trim()) {
    const tinCheck = validateTinNumber(req.body.tinNumber, { required: false, label: 'TIN Number' });
    if (!tinCheck.valid) {
      res.status(400);
      throw new Error(tinCheck.message);
    }
    req.body.tinNumber = tinCheck.value;
  }
  if (req.body.phone !== undefined && String(req.body.phone).trim() !== String(company.phone || '').trim()) {
    const pCheck = validatePhoneNumber(req.body.phone, { required: false, label: 'Company Phone' });
    if (!pCheck.valid) {
      res.status(400);
      throw new Error(pCheck.message);
    }
    req.body.phone = pCheck.value;
  }
  if (req.body.ownerPhone !== undefined && String(req.body.ownerPhone).trim() !== String(company.ownerPhone || '').trim()) {
    const opCheck = validatePhoneNumber(req.body.ownerPhone, { required: false, label: 'Owner Phone' });
    if (!opCheck.valid) {
      res.status(400);
      throw new Error(opCheck.message);
    }
    req.body.ownerPhone = opCheck.value;
  }

  fields.forEach((f) => {
    if (req.body[f] !== undefined) {
      company[f] = typeof req.body[f] === 'string' ? req.body[f].trim() : req.body[f];
    }
  });

  if (req.body.taxRate !== undefined && req.body.taxRate !== '') {
    const t = Number(req.body.taxRate);
    company.taxRate = isNaN(t) ? 15 : t;
  }

  if (req.body.maxUsers !== undefined && req.body.maxUsers !== '') {
    const m = Number(req.body.maxUsers);
    company.maxUsers = isNaN(m) ? 50 : m;
  }

  if (req.body.allowedModules !== undefined && typeof req.body.allowedModules === 'object') {
    company.allowedModules = req.body.allowedModules;
    company.markModified('allowedModules');
  }

  // Developer can also update access status & licensing directly here if requested
  if (req.user.role === 'developer') {
    if (req.body.accessGranted !== undefined) {
      company.accessGranted = Boolean(req.body.accessGranted);
      company.status = company.accessGranted ? 'active' : 'suspended';
    }
    if (req.body.status && ['active', 'suspended', 'pending'].includes(req.body.status)) {
      company.status = req.body.status;
      company.accessGranted = req.body.status === 'active';
    }
    if (
      req.body.licenseType !== undefined ||
      req.body.startDate !== undefined ||
      req.body.trialDays !== undefined
    ) {
      applyCompanyLicenseFields(company, {
        licenseType: req.body.licenseType || company.licenseType || 'paid',
        trialDays: req.body.trialDays !== undefined && req.body.trialDays !== '' ? Number(req.body.trialDays) : company.trialDays,
        startDate: req.body.startDate !== undefined ? req.body.startDate : company.trialStartedAt,
      });
    }
  }

  const updated = await company.save();

  // If company name or profile fields were updated, sync isolated Setting document & users for this company only
  const { getOrCreateCompanySetting, buildModulesEnabledFromCompany } = require('../utils/companySettings');
  const { clearSettingsCache } = require('../middleware/authMiddleware');
  const { clearModulesCache } = require('../middleware/moduleGateMiddleware');

  if (req.body.name) {
    await User.updateMany({ company: company._id }, { $set: { companyName: updated.name } });
  }
  if (req.body.name !== undefined || req.body.tinNumber !== undefined) {
    await ApiKey.updateMany(
      { company: company._id },
      { $set: { companyName: updated.name, tinNumber: updated.tinNumber || '' } }
    );
  }

  try {
    const companySetting = await getOrCreateCompanySetting(company._id);
    companySetting.companyName = updated.name;
    companySetting.tradeName = updated.tradeName || updated.name;
    companySetting.systemEmail = updated.systemEmail || companySetting.systemEmail;
    companySetting.phone = updated.phone || companySetting.phone;
    companySetting.address = updated.address || companySetting.address;
    companySetting.city = updated.city || companySetting.city;
    companySetting.country = updated.country || companySetting.country;
    companySetting.tinNumber = updated.tinNumber || companySetting.tinNumber;
    companySetting.vatNumber = updated.vatNumber !== undefined ? updated.vatNumber : companySetting.vatNumber;
    companySetting.currency = updated.currency || companySetting.currency;
    companySetting.currencySymbol = updated.currencySymbol || companySetting.currencySymbol;
    companySetting.taxRate = updated.taxRate !== undefined ? updated.taxRate : companySetting.taxRate;
    if (updated.logo) companySetting.companyLogo = updated.logo;
    if (req.body.allowedModules && typeof req.body.allowedModules === 'object') {
      companySetting.modulesEnabled = buildModulesEnabledFromCompany(updated.allowedModules);
      companySetting.markModified('modulesEnabled');
    }
    await companySetting.save();
  } catch (syncErr) {
    console.warn('[updateCompany] Could not sync company setting:', syncErr.message);
  }

  clearSettingsCache(company._id);
  clearModulesCache(company._id);
  emitCompanySettingsChanged(company._id, 'company_updated');

  res.json({
    ...updated.toObject(),
    licenseStatus: computeLicenseState(updated),
  });
});

// @desc    Toggle Give Access / Deny Access to a Company
// @route   PUT /api/companies/:id/access
// @access  Private (Developer only)
const toggleCompanyAccess = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  const newAccess = req.body.accessGranted !== undefined ? Boolean(req.body.accessGranted) : !company.accessGranted;
  company.accessGranted = newAccess;
  company.status = newAccess ? 'active' : 'suspended';
  if (req.body.accessNotes) {
    company.accessNotes = req.body.accessNotes.trim();
  } else {
    company.accessNotes = newAccess
      ? `Access granted by System Developer (${req.user.name})`
      : `Access suspended by System Developer (${req.user.name})`;
  }

  const updated = await company.save();
  emitCompanySettingsChanged(company._id, 'company_access_toggled');

  // Log action
  console.log(`[DEVELOPER ACTION] Company ${company.name} access set to: ${newAccess ? 'ACTIVE/GRANTED' : 'SUSPENDED/DENIED'}`);

  res.json({
    message: newAccess
      ? `System access granted for ${company.name}.`
      : `System access suspended for ${company.name}.`,
    company: updated,
  });
});

// @desc    Get staff members under a company
// @route   GET /api/companies/:id/staff
// @access  Private (Developer, Company Admin)
const getCompanyStaff = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  if (req.user.role !== 'developer' && String(req.user.company) !== String(company._id)) {
    res.status(403);
    throw new Error('Not authorized to view another company staff list');
  }

  const staff = await User.find({ company: company._id })
    .select('-password')
    .sort({ createdAt: -1 });

  res.json(staff);
});

// @desc    Create a staff member under a company
// @route   POST /api/companies/:id/staff
// @access  Private (Developer, Company Admin)
const createCompanyStaff = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  if (req.user.role !== 'developer' && String(req.user.company) !== String(company._id)) {
    res.status(403);
    throw new Error('Not authorized to add staff to another company');
  }

  // Check maxUsers limit
  const currentCount = await User.countDocuments({ company: company._id });
  if (currentCount >= (company.maxUsers || 50)) {
    res.status(400);
    throw new Error(`Company user limit reached (${company.maxUsers || 50} users). Contact System Developer to expand limit.`);
  }

  const { name, email, password, role, phone, tinNumber, telegramChatId, customPermissions } = req.body;
  if (!name || !email || !password) {
    res.status(400);
    throw new Error('Name, email, and password are required');
  }

  const phoneCheck = validatePhoneNumber(phone, { required: false, label: 'Phone Number' });
  if (!phoneCheck.valid) {
    res.status(400);
    throw new Error(phoneCheck.message);
  }
  const tinCheck = validateTinNumber(tinNumber, { required: false, label: 'TIN Number' });
  if (!tinCheck.valid) {
    res.status(400);
    throw new Error(tinCheck.message);
  }

  const cleanEmail = email.trim().toLowerCase();
  const exists = await User.findOne({ email: cleanEmail });
  if (exists) {
    res.status(400);
    throw new Error('A user with this email address already exists');
  }

  const newStaff = await User.create({
    name: name.trim(),
    email: cleanEmail,
    password,
    role: role || 'storekeeper',
    phone: phoneCheck.value,
    tinNumber: tinCheck.value,
    telegramChatId: telegramChatId ? telegramChatId.trim() : '',
    company: company._id,
    companyName: company.name,
    customPermissions: customPermissions || null,
    isActive: true,
  });

  res.status(201).json({
    _id: newStaff._id,
    name: newStaff.name,
    email: newStaff.email,
    role: newStaff.role,
    phone: newStaff.phone,
    isActive: newStaff.isActive,
    company: newStaff.company,
    companyName: newStaff.companyName,
    customPermissions: newStaff.customPermissions,
  });
});

// @desc    Update / Give or Deny Access to a Staff Member under a company
// @route   PUT /api/companies/:id/staff/:userId
// @access  Private (Developer, Company Admin)
const updateCompanyStaff = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  if (req.user.role !== 'developer' && String(req.user.company) !== String(company._id)) {
    res.status(403);
    throw new Error('Not authorized to manage staff of another company');
  }

  const user = await User.findOne({ _id: req.params.userId, company: company._id });
  if (!user) {
    res.status(404);
    throw new Error('Staff member not found under this company');
  }

  if (req.body.name) user.name = req.body.name.trim();
  if (req.body.role && ['developer', 'admin', 'manager', 'cashier', 'storekeeper'].includes(req.body.role)) {
    // Only developer can promote to developer
    if (req.body.role === 'developer' && req.user.role !== 'developer') {
      res.status(403);
      throw new Error('Only the System Developer can assign Developer role');
    }
    user.role = req.body.role;
  }
  if (req.body.isActive !== undefined) {
    user.isActive = Boolean(req.body.isActive);
  }
  if (req.body.phone !== undefined) user.phone = req.body.phone.trim();
  if (req.body.password) user.password = req.body.password;
  if (req.body.customPermissions !== undefined) {
    user.customPermissions = req.body.customPermissions;
    user.markModified('customPermissions');
  }

  const updated = await user.save();
  emitCompanySettingsChanged(company._id, 'company_staff_updated');

  res.json({
    _id: updated._id,
    name: updated.name,
    email: updated.email,
    role: updated.role,
    phone: updated.phone,
    isActive: updated.isActive,
    customPermissions: updated.customPermissions,
  });
});

// @desc    Register a Company from Settings, grant whole system functionality & issue TIN-bound API Key
// @route   POST /api/companies/register-from-settings
// @access  Private (Developer, Admin)
const registerCompanyFromSettings = asyncHandler(async (req, res) => {
  const {
    name,
    companyName,
    tradeName,
    systemEmail,
    phone,
    address,
    city,
    country,
    tinNumber,
    vatNumber,
    currency,
    currencySymbol,
    taxRate,
    logo,
    notes,
    ownerName,
    ownerEmail,
    ownerPassword,
    ownerPhone,
    maxUsers,
    applyAsActiveProfile = true,
  } = req.body;

  const resolvedName = String(name || companyName || '').trim();
  const tinCheck = validateTinNumber(tinNumber, { required: true, label: 'TIN Number' });
  if (!tinCheck.valid) {
    res.status(400);
    throw new Error(tinCheck.message);
  }
  const companyPhoneCheck = validatePhoneNumber(phone, { required: false, label: 'Company Phone Number' });
  if (!companyPhoneCheck.valid) {
    res.status(400);
    throw new Error(companyPhoneCheck.message);
  }
  const ownerPhoneCheck = validatePhoneNumber(ownerPhone, { required: false, label: 'Owner Phone Number' });
  if (!ownerPhoneCheck.valid) {
    res.status(400);
    throw new Error(ownerPhoneCheck.message);
  }

  const cleanTin = tinCheck.value;
  const resolvedOwnerName = String(ownerName || '').trim();
  const cleanOwnerEmail = String(ownerEmail || '').trim().toLowerCase();

  if (!resolvedName) {
    res.status(400);
    throw new Error('Company name is required.');
  }
  if (!resolvedOwnerName) {
    res.status(400);
    throw new Error('Customer / Owner full name is required.');
  }
  if (!cleanOwnerEmail) {
    res.status(400);
    throw new Error('Customer / Owner email is required.');
  }

  // Prevent TIN collision with a different existing company
  const existingByTin = await Company.findOne({ tinNumber: cleanTin });
  if (existingByTin) {
    res.status(400);
    throw new Error(`A company ("${existingByTin.name}") is already registered under TIN ${cleanTin}.`);
  }

  // 1. Create Company with WHOLE system functionality enabled
  const reqLicenseType = ['free_trial', 'paid', 'unlimited'].includes(req.body.licenseType)
    ? req.body.licenseType
    : 'paid';

  const company = new Company({
    name: resolvedName,
    tradeName: tradeName ? String(tradeName).trim() : resolvedName,
    systemEmail: systemEmail ? String(systemEmail).trim().toLowerCase() : cleanOwnerEmail,
    phone: phone ? String(phone).trim() : (ownerPhone ? String(ownerPhone).trim() : ''),
    address: address ? String(address).trim() : '',
    city: city ? String(city).trim() : 'Addis Ababa',
    country: country ? String(country).trim() : 'Ethiopia',
    tinNumber: cleanTin,
    vatNumber: vatNumber ? String(vatNumber).trim() : '',
    currency: currency ? String(currency).trim() : 'ETB',
    currencySymbol: currencySymbol ? String(currencySymbol).trim() : (currency || 'ETB'),
    taxRate: taxRate !== undefined && taxRate !== '' ? Number(taxRate) : 15,
    logo: logo || '',
    notes: notes || '',
    ownerName: resolvedOwnerName,
    ownerEmail: cleanOwnerEmail,
    ownerPhone: ownerPhone ? String(ownerPhone).trim() : (phone ? String(phone).trim() : ''),
    maxUsers: maxUsers ? Number(maxUsers) : 100,
    allowedModules: { ...FULL_COMPANY_MODULES },
    accessGranted: true,
    status: 'active',
    accessNotes: reqLicenseType === 'free_trial'
      ? `5-day Free Trial started by ${req.user?.name || 'Admin'}`
      : `Full system functionality & TIN-bound API granted upon registration by ${req.user?.name || 'Admin'}`,
    registeredBy: req.user?._id || null,
  });
  applyCompanyLicenseFields(company, {
    licenseType: reqLicenseType,
    trialDays: req.body.trialDays || 5,
    simulateDaysElapsed: req.body.simulateDaysElapsed,
    startDate: req.body.startDate || req.body.trialStartedAt || null,
  });
  await company.save();

  // 2. Provision or link Customer Owner Account with TIN & full admin access
  let owner = await User.findOne({ email: cleanOwnerEmail });
  if (!owner) {
    owner = await User.create({
      name: resolvedOwnerName,
      email: cleanOwnerEmail,
      password: ownerPassword && String(ownerPassword).length >= 6 ? String(ownerPassword) : 'admin123',
      role: 'admin',
      phone: company.ownerPhone,
      company: company._id,
      companyName: company.name,
      tinNumber: cleanTin,
      isActive: true,
    });
  } else {
    owner.name = resolvedOwnerName;
    if (ownerPassword && String(ownerPassword).length >= 6) {
      owner.password = String(ownerPassword);
    }
    if (owner.role !== 'developer') {
      owner.role = 'admin';
    }
    owner.phone = company.ownerPhone || owner.phone;
    owner.company = company._id;
    owner.companyName = company.name;
    owner.tinNumber = cleanTin;
    owner.isActive = true;
    await owner.save();
  }

  company.ownerUser = owner._id;
  await company.save();

  // 3. Provision isolated Setting document for this newly registered company ONLY
  const { clearSettingsCache } = require('../middleware/authMiddleware');
  const { clearModulesCache } = require('../middleware/moduleGateMiddleware');
  const { getOrCreateCompanySetting, buildModulesEnabledFromCompany } = require('../utils/companySettings');
  let setting = await getOrCreateCompanySetting(company._id);

  setting.modulesEnabled = buildModulesEnabledFromCompany(company.allowedModules || {});
  setting.companyName = company.name;
  setting.tradeName = company.tradeName;
  setting.tinNumber = cleanTin;
  setting.vatNumber = company.vatNumber || '';
  setting.systemEmail = company.systemEmail;
  setting.phone = company.phone;
  setting.address = company.address || setting.address;
  setting.city = company.city;
  setting.country = company.country;
  setting.currency = company.currency;
  setting.currencySymbol = company.currencySymbol;
  setting.taxRate = company.taxRate;
  setting.ownerName = company.ownerName;
  setting.ownerEmail = company.ownerEmail;
  setting.ownerPhone = company.ownerPhone;
  if (company.logo) setting.companyLogo = company.logo;
  setting.isConfigured = true;
  setting.registeredAt = new Date();
  setting.markModified('modulesEnabled');

  if (applyAsActiveProfile && req.user && req.user.role === 'developer') {
    await User.findByIdAndUpdate(req.user._id, {
      $set: { company: company._id, companyName: company.name, tinNumber: cleanTin },
    }).catch(() => {});
  }

  if (!Array.isArray(setting.auditLogs)) setting.auditLogs = [];
  setting.auditLogs.unshift({
    action: 'COMPANY_REGISTERED',
    details: `Company "${company.name}" (TIN: ${cleanTin}) registered with full system access and TIN-bound API key by ${req.user?.name || 'Admin'}`,
    actorId: req.user?._id,
    actorName: req.user?.name || 'Admin',
    actorRole: req.user?.role || 'admin',
    timestamp: new Date(),
  });
  await setting.save();
  clearSettingsCache(company._id);
  clearModulesCache(company._id);

  // 4. Provision TIN-bound API Key for this customer
  const issuedApiKey = await provisionCompanyApiKey(company, req.user);

  res.status(201).json({
    message: `Company "${company.name}" registered (TIN: ${cleanTin}) with full system functionality and dedicated API key.`,
    company,
    owner: {
      _id: owner._id,
      name: owner.name,
      email: owner.email,
      role: owner.role,
      tinNumber: owner.tinNumber,
    },
    apiKey: issuedApiKey,
    fullAccessGranted: true,
  });
});

// @desc    Issue or rotate a TIN-bound API key for an existing Company
// @route   POST /api/companies/:id/issue-api-key
// @access  Private (Developer, Admin)
const issueCompanyApiKey = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }
  if (
    req.user.role !== 'developer' &&
    String(req.user.company) !== String(company._id) &&
    String(company.registeredBy) !== String(req.user._id)
  ) {
    res.status(403);
    throw new Error('Not authorized to issue API key for another company');
  }

  const issuedApiKey = await provisionCompanyApiKey(company, req.user);
  res.status(201).json({
    message: `API key issued for ${company.name} (TIN: ${company.tinNumber || 'N/A'})`,
    companyId: company._id,
    companyName: company.name,
    tinNumber: company.tinNumber,
    apiKey: issuedApiKey,
  });
});

// @desc    Identify a registered company & customer API status by TIN Number
// @route   GET /api/companies/by-tin/:tin
// @access  Private (Developer, Admin)
const lookupCompanyByTin = asyncHandler(async (req, res) => {
  const cleanTin = String(req.params.tin || '').trim();
  if (!cleanTin) {
    res.status(400);
    throw new Error('TIN Number is required.');
  }
  const company = await Company.findOne({ tinNumber: cleanTin }).lean();
  if (!company) {
    res.status(404);
    throw new Error(`No registered company found with TIN ${cleanTin}.`);
  }
  if (
    req.user.role !== 'developer' &&
    String(req.user.company) !== String(company._id) &&
    String(company.registeredBy) !== String(req.user._id)
  ) {
    res.status(403);
    throw new Error('Not authorized to view this company.');
  }
  const owner = company.ownerUser
    ? await User.findById(company.ownerUser).select('name email role tinNumber phone isActive').lean()
    : null;
  const apiKeys = await ApiKey.find({ $or: [{ company: company._id }, { tinNumber: cleanTin }] })
    .select('-keyHash')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ company, owner, apiKeys });
});

// @desc    Update company license plan (Free 5-day trial, Paid, or test-time simulation / extension)
// @route   PUT /api/companies/:id/license
// @access  Private (Developer only)
const updateCompanyLicense = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  const { licenseType, trialDays, simulateDaysElapsed, accessNotes, startDate, trialStartedAt, extendDays } = req.body;
  const licenseStatus = applyCompanyLicenseFields(company, {
    licenseType: licenseType || company.licenseType || 'paid',
    trialDays: trialDays || company.trialDays || 5,
    simulateDaysElapsed,
    startDate: startDate || trialStartedAt || null,
    extendDays,
  });

  if (company.licenseType === 'paid' || company.licenseType === 'unlimited' || (extendDays && Number(extendDays) > 0)) {
    company.accessGranted = true;
    company.status = 'active';
  }
  if (accessNotes !== undefined) {
    company.accessNotes = String(accessNotes);
  } else if (extendDays && Number(extendDays) > 0) {
    company.accessNotes = `License extended by +${Number(extendDays)} day(s) by Developer (${req.user.name})`;
  } else if (company.licenseType === 'paid') {
    company.accessNotes = `Paid license activated by Developer (${req.user.name})`;
  } else {
    company.accessNotes = `Free Licensing (${company.trialDays}-Day Trial) active`;
  }

  await company.save();

  const { clearSettingsCache } = require('../middleware/authMiddleware');
  clearSettingsCache(company._id);
  emitCompanySettingsChanged(company._id, 'license_updated');

  res.json({
    ...company.toObject(),
    licenseStatus,
  });
});

// @desc    Create a License Renewal / Extension Bill (and Verification Code for Developer)
// @route   POST /api/companies/:id/license-bill
// @access  Private (Developer or Company Admin)
const createLicenseBill = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  if (req.user.role !== 'developer' && !canManageCompany(req.user, company)) {
    res.status(403);
    throw new Error('Not authorized to create a license bill for another company');
  }

  const {
    extensionDays = 30,
    licenseType = 'free_trial',
    planLabel = '',
    amount = 0,
    paymentMethod = 'Bank Transfer / Telebirr',
    paymentReference = '',
  } = req.body;

  const daysNum = Math.max(0, Number(extensionDays) || 0);
  const cleanPlanType = ['free_trial', 'paid', 'unlimited'].includes(licenseType) ? licenseType : 'free_trial';
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randCode = crypto.randomBytes(2).toString('hex').toUpperCase();
  const billNo = `LIC-${datePart}-${randCode}`;
  const verificationCode = `KEY-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const now = new Date();
  const prevExpiry = company.trialExpiresAt ? new Date(company.trialExpiresAt) : null;
  const baseAnchor = prevExpiry && !Number.isNaN(prevExpiry.getTime()) && prevExpiry > now ? prevExpiry : now;
  const projectedExpiry = daysNum > 0 ? new Date(baseAnchor.getTime() + daysNum * 24 * 60 * 60 * 1000) : null;

  const label =
    planLabel ||
    (cleanPlanType === 'paid' || cleanPlanType === 'unlimited'
      ? (daysNum > 0 ? `Paid License (+${daysNum} Days)` : 'Paid Full License')
      : `Trial Extension (+${daysNum || 5} Days)`);

  const entry = {
    billNo,
    planLabel: label,
    licenseType: cleanPlanType,
    extensionDays: daysNum,
    amount: Number(amount) || 0,
    paymentMethod: String(paymentMethod || '').trim(),
    paymentReference: String(paymentReference || '').trim(),
    verificationCode: req.user.role === 'developer' ? verificationCode : '',
    status: 'pending',
    requestedBy: `${req.user.name} (${req.user.role})`,
    previousExpiresAt: prevExpiry,
    newExpiresAt: projectedExpiry,
    createdAt: now,
  };

  if (!Array.isArray(company.licensePaymentHistory)) company.licensePaymentHistory = [];
  company.licensePaymentHistory.unshift(entry);
  company.licenseBillNo = billNo;
  if (req.user.role === 'developer') {
    company.licenseVerificationCode = verificationCode;
    company.licensePendingExtensionDays = daysNum;
    company.licensePendingPlan = cleanPlanType;
  }
  await company.save();

  res.status(201).json({
    message: req.user.role === 'developer'
      ? `License bill ${billNo} and verification code ${verificationCode} generated.`
      : `License bill ${billNo} submitted for System Developer verification.`,
    bill: entry,
    verificationCode: req.user.role === 'developer' ? verificationCode : undefined,
    company: {
      ...company.toObject(),
      licenseStatus: computeLicenseState(company),
    },
  });
});

// @desc    Verify payment / license verification code & lengthen customer license
// @route   POST /api/companies/:id/verify-license
// @access  Private (Developer or Admin with Developer-issued verificationCode)
const verifyAndExtendLicense = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  const isDev = req.user.role === 'developer';
  if (!isDev && !canManageCompany(req.user, company)) {
    res.status(403);
    throw new Error('Not authorized to verify license for another company');
  }

  const {
    billNo = '',
    verificationCode = '',
    extensionDays,
    licenseType,
    amount,
    paymentMethod = '',
    paymentReference = '',
  } = req.body;

  if (!isDev) {
    const cleanInput = String(verificationCode || '').trim().toUpperCase();
    const expected = String(company.licenseVerificationCode || '').trim().toUpperCase();
    if (!expected || !cleanInput || cleanInput !== expected) {
      res.status(400);
      throw new Error('Invalid or missing License Verification Code. Contact System Developer (0912627366) for your activation code.');
    }
  }

  const targetDays = extensionDays !== undefined && extensionDays !== ''
    ? Math.max(0, Number(extensionDays) || 0)
    : (company.licensePendingExtensionDays || 5);
  const targetType = ['free_trial', 'paid', 'unlimited'].includes(licenseType)
    ? licenseType
    : (company.licensePendingPlan && ['free_trial', 'paid', 'unlimited'].includes(company.licensePendingPlan)
        ? company.licensePendingPlan
        : (targetDays > 0 && company.licenseType === 'free_trial' ? 'free_trial' : 'paid'));

  const prevExpiry = company.trialExpiresAt ? new Date(company.trialExpiresAt) : null;
  const licenseStatus = applyCompanyLicenseFields(company, {
    licenseType: targetType,
    trialDays: targetDays || company.trialDays || 5,
    extendDays: targetDays > 0 ? targetDays : null,
  });

  company.accessGranted = true;
  company.status = 'active';
  company.accessNotes = targetDays > 0
    ? `License verified & extended (+${targetDays} days) by ${req.user.name}`
    : `Paid license verified & activated by ${req.user.name}`;

  if (!Array.isArray(company.licensePaymentHistory)) company.licensePaymentHistory = [];
  let matchedBill = billNo
    ? company.licensePaymentHistory.find((b) => b.billNo === billNo)
    : company.licensePaymentHistory.find((b) => b.status === 'pending');

  if (matchedBill) {
    matchedBill.status = 'verified';
    matchedBill.verifiedBy = `${req.user.name} (${req.user.role})`;
    matchedBill.verifiedAt = new Date();
    matchedBill.newExpiresAt = company.trialExpiresAt || null;
    if (paymentReference) matchedBill.paymentReference = paymentReference;
    if (paymentMethod) matchedBill.paymentMethod = paymentMethod;
    if (amount !== undefined && amount !== '') matchedBill.amount = Number(amount) || 0;
  } else {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const newBillNo = `LIC-${datePart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    company.licensePaymentHistory.unshift({
      billNo: newBillNo,
      planLabel: targetType === 'free_trial' ? `Extended (+${targetDays} Days)` : (targetDays > 0 ? `Paid (+${targetDays} Days)` : 'Paid Full License'),
      licenseType: targetType,
      extensionDays: targetDays,
      amount: Number(amount) || 0,
      paymentMethod: paymentMethod || (isDev ? 'Developer Verification' : 'Verification Code'),
      paymentReference: paymentReference || verificationCode || '',
      verificationCode: verificationCode || company.licenseVerificationCode || '',
      status: 'verified',
      requestedBy: `${req.user.name} (${req.user.role})`,
      verifiedBy: `${req.user.name} (${req.user.role})`,
      previousExpiresAt: prevExpiry,
      newExpiresAt: company.trialExpiresAt || null,
      createdAt: new Date(),
      verifiedAt: new Date(),
    });
    company.licenseBillNo = newBillNo;
  }

  // Clear one-time code once verified
  company.licenseVerificationCode = '';
  company.licensePendingExtensionDays = 0;
  company.licensePendingPlan = '';
  await company.save();

  const { clearSettingsCache } = require('../middleware/authMiddleware');
  clearSettingsCache(company._id);
  emitCompanySettingsChanged(company._id, 'license_updated');

  res.json({
    message: targetDays > 0
      ? `License verified and extended by +${targetDays} day(s) for "${company.name}".`
      : `Paid license verified and activated for "${company.name}".`,
    company: {
      ...company.toObject(),
      licenseStatus,
    },
    licenseStatus,
  });
});

// @desc    Delete a company
// @route   DELETE /api/companies/:id
// @access  Private (Developer or Admin on non-default companies)
const deleteCompany = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id);
  if (!company) {
    res.status(404);
    throw new Error('Company not found');
  }

  if (company.isDefault) {
    res.status(400);
    throw new Error('Default root company cannot be deleted');
  }

  if (req.user.role !== 'developer') {
    if (!canManageCompany(req.user, company)) {
      res.status(403);
      throw new Error('Not authorized to delete another company');
    }
    if (String(req.user.company) === String(company._id)) {
      res.status(400);
      throw new Error('Cannot delete your own currently active company');
    }
  }

  // Reassign any developer accounts pointing to this company back to the default root company
  const defaultComp = await Company.findOne({ isDefault: true });
  await User.updateMany(
    { company: company._id, role: 'developer' },
    {
      $set: {
        isActive: true,
        company: defaultComp?._id || null,
        companyName: defaultComp?.name || '',
        tinNumber: defaultComp?.tinNumber || '',
      },
    }
  );

  // Deactivate non-developer company accounts (never lock out the acting user), remove isolated settings & API keys
  await User.updateMany(
    { company: company._id, role: { $ne: 'developer' }, _id: { $ne: req.user._id } },
    { $set: { isActive: false } }
  );
  await Setting.deleteMany({ company: company._id });
  await ApiKey.deleteMany({ company: company._id });
  await company.deleteOne();

  const { clearSettingsCache } = require('../middleware/authMiddleware');
  const { clearModulesCache } = require('../middleware/moduleGateMiddleware');
  clearSettingsCache(company._id);
  clearModulesCache(company._id);
  emitCompanySettingsChanged(company._id, 'company_deleted');

  res.json({ message: `Company "${company.name}" and associated API keys & accounts were removed.` });
});

module.exports = {
  ensureDefaultCompany,
  provisionCompanyApiKey,
  FULL_COMPANY_MODULES,
  getCompanies,
  getCompanyById,
  createCompany,
  registerCompanyFromSettings,
  issueCompanyApiKey,
  lookupCompanyByTin,
  updateCompany,
  toggleCompanyAccess,
  updateCompanyLicense,
  createLicenseBill,
  verifyAndExtendLicense,
  getCompanyStaff,
  createCompanyStaff,
  updateCompanyStaff,
  deleteCompany,
};
