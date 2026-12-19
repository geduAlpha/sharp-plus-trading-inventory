/**
 * Standard Ethiopian TIN & Phone validation helpers (digits-only & standard length).
 * - TIN: strictly 10 digits (e.g. 0012345678)
 * - Phone: 10-digit local (09XXXXXXXX / 07XXXXXXXX) or +251 / 251 / 00251 followed by 9 digits starting with 7 or 9
 */

const TIN_REGEX = /^(\d{10}|\d{9}-\d{2}|\d{11})$/;
const PHONE_STANDARD_REGEX = /^(0[79]\d{8}|(\+?251|00251)[79]\d{8})$/;

function validateTinNumber(rawTin, { required = false, label = 'TIN Number' } = {}) {
  const clean = String(rawTin ?? '').trim();
  if (!clean) {
    if (required) {
      return { valid: false, message: `${label} is required (10 digits e.g. 0000009876, or 000000000-01).`, value: '' };
    }
    return { valid: true, value: '' };
  }
  if (!TIN_REGEX.test(clean)) {
    return {
      valid: false,
      message: `${label} must be 10 digits (e.g. 0000009876) or formatted as XXXXXXXXX-XX (e.g. 000000000-01).`,
      value: clean,
    };
  }
  return { valid: true, value: clean };
}

function validatePhoneNumber(rawPhone, { required = false, label = 'Phone Number' } = {}) {
  const trimmed = String(rawPhone ?? '').trim();
  if (!trimmed) {
    if (required) {
      return {
        valid: false,
        message: `${label} is required (10-digit 09XXXXXXXX / 07XXXXXXXX or +251XXXXXXXXX).`,
        value: '',
      };
    }
    return { valid: true, value: '' };
  }

  // Strip spaces, hyphens, parentheses only for formatting tolerance, but reject letters/other characters
  const compact = trimmed.replace(/[\s\-()]+/g, '');
  if (!/^\+?\d+$/.test(compact) || !PHONE_STANDARD_REGEX.test(compact)) {
    return {
      valid: false,
      message: `${label} must contain only standard digits: 10 digits (09XXXXXXXX / 07XXXXXXXX) or +251 followed by 9 digits.`,
      value: trimmed,
    };
  }
  return { valid: true, value: compact };
}

module.exports = {
  TIN_REGEX,
  PHONE_STANDARD_REGEX,
  validateTinNumber,
  validatePhoneNumber,
};
