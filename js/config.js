/**
 * Smart Pack AI – Central Configuration (SRS NFR-17, NFR-23, Section 5.4 & 6)
 * Editable defaults for units, currency, padding, glue flap, wastage, and materials.
 * No API keys or secrets are ever stored in front-end code (SEC-01).
 */

export const APP_CONFIG = Object.freeze({
  appName: 'Smart Pack AI',
  version: '1.0.0',
  currencySymbol: '₹',
  defaultUnit: 'cm',          // 'cm' or 'in'
  defaultGlueFlapCm: 3,       // BR-04 default
  defaultWastagePct: 10,      // BR-07 default (10%)
  baselinePaddingCm: 3,       // BR-15 comparison baseline
  aiTimeoutMs: 20000,         // NFR-03: 20 second timeout
  maxLogoSizeBytes: 2 * 1024 * 1024, // FR-43: 2 MB max PNG/JPG
  storageKeys: {
    users: 'smartpack_v1_users',
    session: 'smartpack_v1_session',
    projects: 'smartpack_v1_projects',
    settings: 'smartpack_v1_settings',
  },
});

/**
 * Default padding per side (cm) based on product fragility (SRS Section 6.1).
 */
export const PADDING_BY_FRAGILITY = Object.freeze({
  low: 0.5,
  medium: 1.0,
  high: 2.0,
});

/**
 * Default editable production rates in ₹ (SRS Section 6.3 & 6.4).
 */
export const DEFAULT_RATES = Object.freeze({
  printingPerUnit: 4.0,
  labourPerUnit: 3.0,
  setupCost: 1500.0,
  wastagePct: 10,
  glueFlapCm: 3,
});

/**
 * Product categories (SRS Section 5.3).
 */
export const PRODUCT_CATEGORIES = Object.freeze([
  { id: 'food', label: 'Food & Beverages' },
  { id: 'cosmetics', label: 'Cosmetics & Personal Care' },
  { id: 'electronics', label: 'Electronics & Gadgets' },
  { id: 'clothing', label: 'Clothing & Apparel' },
  { id: 'home', label: 'Home & Living' },
  { id: 'other', label: 'Other' },
]);

/**
 * Illustrative starting material catalogue (SRS Section 5.4).
 * Rates (₹ per m²) are sample values and editable in Settings / Cost Estimator.
 */
export const DEFAULT_MATERIALS = Object.freeze([
  {
    id: 'corrugated',
    name: 'Corrugated cardboard',
    typicalUse: 'Shipping and fragile items',
    strength: 4,
    ecoScore: 85,
    ratePerSqm: 40,
    moistureResistant: false,
    foodNote: 'Verify food-grade inner liner if direct contact occurs.',
    disposalTip: 'Flatten and recycle in the dry paper/cardboard stream.',
  },
  {
    id: 'kraft',
    name: 'Kraft paper',
    typicalUse: 'Light wrapping and bags',
    strength: 2,
    ecoScore: 88,
    ratePerSqm: 18,
    moistureResistant: false,
    foodNote: 'Use certified unbleached food-grade kraft for direct contact.',
    disposalTip: 'Recyclable and home-compostable when free of plastic coating.',
  },
  {
    id: 'paperboard',
    name: 'Paperboard',
    typicalUse: 'Retail cartons for light goods',
    strength: 2,
    ecoScore: 80,
    ratePerSqm: 28,
    moistureResistant: false,
    foodNote: 'Confirm food-safe inks and coatings with supplier.',
    disposalTip: 'Recycle with dry paperboard cartons (remove plastic windows).',
  },
  {
    id: 'moulded_pulp',
    name: 'Moulded pulp',
    typicalUse: 'Protective inserts and trays',
    strength: 4,
    ecoScore: 92,
    ratePerSqm: 55,
    moistureResistant: false,
    foodNote: 'Ensure PFAS-free moulded fibre certification for food items.',
    disposalTip: 'Widely recyclable and biodegradable in standard fibre streams.',
  },
  {
    id: 'biodegradable',
    name: 'Biodegradable film or composite',
    typicalUse: 'Moisture-sensitive goods',
    strength: 3,
    ecoScore: 75,
    ratePerSqm: 60,
    moistureResistant: true,
    foodNote: 'Request food-contact compliance documentation from supplier.',
    disposalTip: 'Check local industrial composting rules; do not mix with paper.',
  },
]);
