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
function applyCompanyLicenseFields(company, { licenseType = 'paid', trialDays = DEFAULT_TRIAL_DAYS, simulateDaysElapsed = null } = {}) {
  const cleanType = ['free_trial', 'paid', 'unlimited'].includes(licenseType) ? licenseType : 'paid';
  const days = Math.max(1, Number(trialDays) || DEFAULT_TRIAL_DAYS);
  const now = new Date();

  company.licenseType = cleanType;
  company.trialDays = days;

  if (cleanType === 'free_trial') {
    const elapsedDays = simulateDaysElapsed !== null && simulateDaysElapsed !== undefined && !Number.isNaN(Number(simulateDaysElapsed))
      ? Math.max(0, Number(simulateDaysElapsed))
      : 0;
    const start = new Date(now.getTime() - elapsedDays * DAY_MS);
    const expiry = new Date(start.getTime() + days * DAY_MS);
    company.trialStartedAt = start;
    company.trialExpiresAt = expiry;
    company.paidAt = null;
  } else {
    company.paidAt = company.paidAt || now;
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
