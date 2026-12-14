const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TRIAL_DAYS = 5;
const NOTICE_WINDOW_DAYS_BEFORE_EXPIRY = 3;

/**
 * Compute deterministic trial/paid license state for a Company document.
 */
function computeLicenseState(company, nowDate = new Date()) {
  if (!company) {
    return {
      licenseType: 'paid',
      isFreeTrial: false,
      isPaid: true,
      isExpired: false,
      shouldShowPaymentNotice: false,
      trialDays: DEFAULT_TRIAL_DAYS,
      daysLeft: null,
      hoursLeft: null,
      currentDay: null,
      trialStartedAt: null,
      trialExpiresAt: null,
      paidAt: null,
    };
  }

  const licenseType = company.licenseType || 'paid';
  if (licenseType !== 'free_trial') {
    return {
      licenseType,
      isFreeTrial: false,
      isPaid: true,
      isExpired: false,
      shouldShowPaymentNotice: false,
      trialDays: company.trialDays || DEFAULT_TRIAL_DAYS,
      daysLeft: null,
      hoursLeft: null,
      currentDay: null,
      trialStartedAt: company.trialStartedAt || null,
      trialExpiresAt: company.trialExpiresAt || null,
      paidAt: company.paidAt || null,
    };
  }

  const trialDays = Math.max(1, Number(company.trialDays) || DEFAULT_TRIAL_DAYS);
  const startedAt = company.trialStartedAt
    ? new Date(company.trialStartedAt)
    : (company.createdAt ? new Date(company.createdAt) : new Date(nowDate));
  const expiresAt = company.trialExpiresAt
    ? new Date(company.trialExpiresAt)
    : new Date(startedAt.getTime() + trialDays * DAY_MS);

  const nowMs = nowDate instanceof Date ? nowDate.getTime() : new Date(nowDate).getTime();
  const msLeft = expiresAt.getTime() - nowMs;
  const msElapsed = Math.max(0, nowMs - startedAt.getTime());

  const isExpired = msLeft <= 0;
  const daysLeft = isExpired ? 0 : Math.max(1, Math.ceil(msLeft / DAY_MS));
  const hoursLeft = isExpired ? 0 : Math.max(1, Math.ceil(msLeft / (60 * 60 * 1000)));
  const currentDay = Math.min(trialDays, Math.floor(msElapsed / DAY_MS) + 1);
  const shouldShowPaymentNotice = !isExpired && daysLeft <= NOTICE_WINDOW_DAYS_BEFORE_EXPIRY;

  return {
    licenseType: 'free_trial',
    isFreeTrial: true,
    isPaid: false,
    isExpired,
    shouldShowPaymentNotice,
    noticeWindowDays: NOTICE_WINDOW_DAYS_BEFORE_EXPIRY,
    trialDays,
    daysLeft,
    hoursLeft,
    currentDay,
    trialStartedAt: startedAt.toISOString(),
    trialExpiresAt: expiresAt.toISOString(),
    paidAt: null,
  };
}

/**
 * Initialize or update trial/paid fields on a Company document.
 */
function parseStartDateInput(rawStart) {
  if (!rawStart) return null;
  const s = String(rawStart).trim();
  if (!s) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function applyCompanyLicenseFields(
  company,
  {
    licenseType = 'paid',
    trialDays = DEFAULT_TRIAL_DAYS,
    simulateDaysElapsed = null,
    startDate = null,
    extendDays = null,
  } = {}
) {
  const cleanType = ['free_trial', 'paid', 'unlimited'].includes(licenseType) ? licenseType : 'paid';
  const days = Math.max(1, Number(trialDays) || DEFAULT_TRIAL_DAYS);
  const now = new Date();
  const explicitStart = parseStartDateInput(startDate);
  const addDays = extendDays !== null && extendDays !== undefined && !Number.isNaN(Number(extendDays))
    ? Math.max(0, Number(extendDays))
    : 0;

  company.licenseType = cleanType;

  if (addDays > 0 && cleanType === 'free_trial') {
    const existingExpiry = company.trialExpiresAt ? new Date(company.trialExpiresAt) : null;
    const baseAnchor = existingExpiry && !Number.isNaN(existingExpiry.getTime()) && existingExpiry > now
      ? existingExpiry
      : now;
    const newExpiry = new Date(baseAnchor.getTime() + addDays * DAY_MS);
    const started = explicitStart || (company.trialStartedAt ? new Date(company.trialStartedAt) : now);
    company.trialStartedAt = started;
    company.trialExpiresAt = newExpiry;
    company.trialDays = Math.max(1, Math.ceil((newExpiry.getTime() - started.getTime()) / DAY_MS));
    company.paidAt = null;
    return computeLicenseState(company, now);
  }

  company.trialDays = days;

  if (cleanType === 'free_trial') {
    const start = explicitStart
      ? explicitStart
      : (simulateDaysElapsed !== null && simulateDaysElapsed !== undefined && !Number.isNaN(Number(simulateDaysElapsed))
          ? new Date(now.getTime() - Math.max(0, Number(simulateDaysElapsed)) * DAY_MS)
          : now);
    const expiry = new Date(start.getTime() + days * DAY_MS);
    company.trialStartedAt = start;
    company.trialExpiresAt = expiry;
    company.paidAt = null;
  } else {
    company.trialStartedAt = explicitStart || company.trialStartedAt || now;
    company.paidAt = company.paidAt || explicitStart || now;
    if (addDays > 0) {
      const existingExpiry = company.trialExpiresAt ? new Date(company.trialExpiresAt) : null;
      const baseAnchor = existingExpiry && !Number.isNaN(existingExpiry.getTime()) && existingExpiry > now
        ? existingExpiry
        : now;
      company.trialExpiresAt = new Date(baseAnchor.getTime() + addDays * DAY_MS);
    }
  }

  return computeLicenseState(company, now);
}

module.exports = {
  DAY_MS,
  DEFAULT_TRIAL_DAYS,
  NOTICE_WINDOW_DAYS_BEFORE_EXPIRY,
  computeLicenseState,
  applyCompanyLicenseFields,
};
