/**
 * Client-side TIN & Phone input sanitizers and standard-length validators.
 * - TIN: strictly 10 digits (numbers only)
 * - Phone: 10-digit local (09XXXXXXXX / 07XXXXXXXX) or +251 / 251 / 00251 followed by 9 digits
 */

export const TIN_REGEX = /^\d{10}$/;
export const PHONE_STANDARD_REGEX = /^(0[79]\d{8}|(\+?251|00251)[79]\d{8})$/;

export const sanitizeTinInput = (val = '') => String(val).replace(/\D/g, '').slice(0, 10);

export const sanitizePhoneInput = (val = '') => {
  const raw = String(val).replace(/[\s\-()]+/g, '');
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (hasPlus) {
    return '+' + digits.slice(0, 12); // +2519XXXXXXXX = 13 chars
  }
  if (digits.startsWith('00251')) {
    return digits.slice(0, 14); // 002519XXXXXXXX = 14 digits
  }
  if (digits.startsWith('251')) {
    return digits.slice(0, 12); // 2519XXXXXXXX = 12 digits
  }
  return digits.slice(0, 10); // 09XXXXXXXX / 07XXXXXXXX = 10 digits
};

export const validateTinNumber = (rawTin, { required = false, label = 'TIN Number' } = {}) => {
  const clean = String(rawTin ?? '').trim();
  if (!clean) {
    if (required) {
      return { valid: false, message: `${label} is required and must be exactly 10 digits (numbers only).` };
    }
    return { valid: true, value: '' };
  }
  if (!TIN_REGEX.test(clean)) {
    return {
      valid: false,
      message: `${label} must contain only numbers and be exactly 10 digits long (e.g. 0012345678).`,
    };
  }
  return { valid: true, value: clean };
};

export const validatePhoneNumber = (rawPhone, { required = false, label = 'Phone Number' } = {}) => {
  const compact = String(rawPhone ?? '').trim().replace(/[\s\-()]+/g, '');
  if (!compact) {
    if (required) {
      return {
        valid: false,
        message: `${label} is required (10-digit 09XXXXXXXX / 07XXXXXXXX or +251 followed by 9 digits).`,
      };
    }
    return { valid: true, value: '' };
  }
  if (!/^\+?\d+$/.test(compact) || !PHONE_STANDARD_REGEX.test(compact)) {
    return {
      valid: false,
      message: `${label} must contain only standard digits: 10 digits (09XXXXXXXX / 07XXXXXXXX) or +251 followed by 9 digits.`,
    };
  }
  return { valid: true, value: compact };
};
