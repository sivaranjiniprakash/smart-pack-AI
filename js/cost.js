/**
 * Smart Pack AI – Cost Estimator Module
 * Implements SRS Section 5.8, 6.3–6.4 (BR-08 to BR-11), FR-46 to FR-51.
 * All outputs are estimates in Indian Rupees (₹).
 */

import { DEFAULT_RATES } from './config.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * Format a numeric value as Indian Rupees (₹).
 */
export function formatInr(amount, decimals = 2) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return '₹0';
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/**
 * Calculate per-unit and total estimated packaging cost (BR-08 to BR-11).
 * Note: unitCost is rounded to 2 decimals before multiplying by quantity so
 * the Honey Jar worked example matches SRS Section 6.4 (₹20.23 × 500 = ₹10,115).
 */
export function estimateCost({
  materialAreaSqm,
  ratePerSqm,
  quantity,
  printingPerUnit = DEFAULT_RATES.printingPerUnit,
  labourPerUnit = DEFAULT_RATES.labourPerUnit,
  setupCost = DEFAULT_RATES.setupCost,
  budget = null,
}) {
  const area = Math.max(0, Number(materialAreaSqm) || 0);
  const rate = Math.max(0, Number(ratePerSqm) || 0);
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const printing = Math.max(0, Number(printingPerUnit) || 0);
  const labour = Math.max(0, Number(labourPerUnit) || 0);
  const setup = Math.max(0, Number(setupCost) || 0);

  const materialPerUnit = area * rate;
  const setupPerUnit = setup / qty;
  const rawUnitCost = materialPerUnit + printing + labour + setupPerUnit;
  const unitCost = round2(rawUnitCost);
  const totalCost = round2(unitCost * qty);

  const hasBudget = budget !== null && budget !== undefined && budget !== '' && Number(budget) >= 0;
  const budgetVal = hasBudget ? Number(budget) : null;
  const overBudget = hasBudget && totalCost > budgetVal;
  const budgetDiff = hasBudget ? round2(totalCost - budgetVal) : 0;

  return {
    quantity: qty,
    ratePerSqm: rate,
    materialAreaSqm: area,
    materialPerUnit: round2(materialPerUnit),
    printingPerUnit: round2(printing),
    labourPerUnit: round2(labour),
    setupCost: round2(setup),
    setupPerUnit: round2(setupPerUnit),
    unitCost,
    totalCost,
    budget: budgetVal,
    overBudget,
    budgetDiff,
    isEstimate: true,
  };
}

/**
 * Compare estimated costs across multiple materials (FR-51).
 */
export function compareMaterialCosts(scoredMaterials, sizeCalc, quantity, rates, budget = null) {
  return scoredMaterials.map((mat) => {
    const cost = estimateCost({
      materialAreaSqm: sizeCalc.materialAreaSqm,
      ratePerSqm: mat.ratePerSqm,
      quantity,
      printingPerUnit: rates.printingPerUnit,
      labourPerUnit: rates.labourPerUnit,
      setupCost: rates.setupCost,
      budget,
    });
    return {
      materialId: mat.id,
      materialName: mat.name,
      ratePerSqm: mat.ratePerSqm,
      ecoScore: mat.ecoScore,
      meetsStrength: mat.meetsStrength,
      unitCost: cost.unitCost,
      totalCost: cost.totalCost,
      overBudget: cost.overBudget,
    };
  });
}
