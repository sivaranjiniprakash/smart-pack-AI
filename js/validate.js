/**
 * Smart Pack AI – Input Validation Module (SRS Section 5.3, FR-14 to FR-16, SEC-02)
 * Pure validation functions returning field-level errors and sanitised values.
 */

const VALID_CATEGORIES = new Set(['food', 'cosmetics', 'electronics', 'clothing', 'home', 'other']);
const VALID_FRAGILITY = new Set(['low', 'medium', 'high']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Normalise a hex colour string (returns default if empty).
 */
export function normalizeHexColor(raw, fallback = '#137A45') {
  const value = String(raw ?? '').trim();
  if (!value) return fallback;
  return HEX_COLOR_RE.test(value) ? value.toUpperCase() : value;
}

/**
 * Validate a single positive numeric measurement within (minExclusive, maxInclusive].
 */
function validatePositiveRange(raw, label, maxInclusive, unitLabel) {
  const str = String(raw ?? '').trim();
  if (str === '') {
    return { valid: false, error: `${label} is required.` };
  }
  const num = Number(str);
  if (!Number.isFinite(num)) {
    return { valid: false, error: `Enter a valid number for ${label.toLowerCase()}.` };
  }
  if (num <= 0) {
    // Matches SRS Appendix A error E-01
    return { valid: false, error: 'Enter a value greater than zero.' };
  }
  if (num > maxInclusive) {
    return { valid: false, error: `${label} must be ${maxInclusive.toLocaleString('en-IN')} ${unitLabel} or less.` };
  }
  return { valid: true, value: num };
}

/**
 * Validate all Step 1 product input fields.
 * Returns { valid: boolean, errors: Record<string, string>, data: object }.
 */
export function validateProductInput(rawInput = {}) {
  const errors = {};
  const data = {};

  // Product name: 2 to 60 characters
  const name = String(rawInput.name ?? '').trim();
  if (!name) {
    errors.name = 'Product name is required.';
  } else if (name.length < 2) {
    errors.name = 'Product name must be at least 2 characters.';
  } else if (name.length > 60) {
    errors.name = 'Product name must be 60 characters or fewer.';
  } else {
    data.name = name;
  }

  // Category
  const category = String(rawInput.category ?? '').trim();
  if (!VALID_CATEGORIES.has(category)) {
    errors.category = 'Choose a valid product category.';
  } else {
    data.category = category;
  }

  // Dimensions (cm): > 0 and <= 200
  const dimFields = [
    ['length', 'Length'],
    ['width', 'Width'],
    ['height', 'Height'],
  ];
  for (const [key, label] of dimFields) {
    const res = validatePositiveRange(rawInput[key], label, 200, 'cm');
    if (!res.valid) {
      errors[key] = res.error;
    } else {
      data[key] = res.value;
    }
  }

  // Weight (g): > 0 and <= 50,000
  const weightRes = validatePositiveRange(rawInput.weight, 'Weight', 50000, 'g');
  if (!weightRes.valid) {
    errors.weight = weightRes.error;
  } else {
    data.weight = weightRes.value;
  }

  // Fragility
  const fragility = String(rawInput.fragility ?? '').trim().toLowerCase();
  if (!VALID_FRAGILITY.has(fragility)) {
    errors.fragility = 'Select a fragility level.';
  } else {
    data.fragility = fragility;
  }

  // Quantity: whole number 1 to 100,000
  const qtyStr = String(rawInput.quantity ?? '').trim();
  if (qtyStr === '') {
    errors.quantity = 'Quantity is required.';
  } else {
    const qty = Number(qtyStr);
    if (!Number.isFinite(qty) || !Number.isInteger(qty)) {
      errors.quantity = 'Enter a whole number for quantity.';
    } else if (qty < 1) {
      errors.quantity = 'Quantity must be at least 1.';
    } else if (qty > 100000) {
      errors.quantity = 'Quantity must be 1,00,000 or less.';
    } else {
      data.quantity = qty;
    }
  }

  // Budget (₹): optional, >= 0
  const budgetStr = String(rawInput.budget ?? '').trim();
  if (budgetStr === '') {
    data.budget = null;
  } else {
    const budget = Number(budgetStr);
    if (!Number.isFinite(budget)) {
      errors.budget = 'Enter a valid budget amount.';
    } else if (budget < 0) {
      errors.budget = 'Budget cannot be negative.';
    } else {
      data.budget = budget;
    }
  }

  // Brand colour: optional valid hex
  const colorRaw = String(rawInput.brandColor ?? '').trim();
  if (!colorRaw) {
    data.brandColor = '#137A45';
  } else if (!HEX_COLOR_RE.test(colorRaw)) {
    errors.brandColor = 'Enter a valid 6-digit hex colour (e.g. #137A45).';
  } else {
    data.brandColor = colorRaw.toUpperCase();
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data,
  };
}
