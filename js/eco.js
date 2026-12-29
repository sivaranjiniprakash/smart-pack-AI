/**
 * Smart Pack AI – Eco Score & Sustainability Guidance Module
 * Implements SRS Section 5.9, 6.6 (BR-14, BR-15), FR-52 to FR-56, NFR-22.
 */

import { APP_CONFIG } from './config.js';
import { calculateBoxSize } from './size.js';

/**
 * Calculate eco score (0–100), material saved vs 3 cm padded baseline box,
 * greener alternatives, and recycling tips.
 */
export function calculateEcoReport({
  selectedMaterial,
  scoredMaterials = [],
  sizeCalc,
  quantity = 1,
  printingPerUnit = 4,
}) {
  const baseEco = Number(selectedMaterial?.ecoScore ?? 80);

  // BR-14: up to 10-point penalty for excess empty space inside the box
  const emptyPct = Math.max(0, Number(sizeCalc?.emptySpacePct ?? 0));
  const emptySpacePenalty = emptyPct > 35
    ? Math.min(10, Math.round(((emptyPct - 35) / 50) * 10))
    : 0;

  // BR-14: up to 5-point penalty for heavy full-surface printing (proxy via rate)
  const printCost = Number(printingPerUnit) || 0;
  const heavyPrintPenalty = printCost >= 8 ? 5 : printCost >= 6 ? 3 : printCost >= 5 ? 1 : 0;

  const finalScore = Math.max(0, Math.min(100, baseEco - emptySpacePenalty - heavyPrintPenalty));

  // BR-15: baseline box uses 3 cm padding for the same product
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const baselineCalc = calculateBoxSize({
    length: sizeCalc.product.length,
    width: sizeCalc.product.width,
    height: sizeCalc.product.height,
    padding: APP_CONFIG.baselinePaddingCm,
    glueFlapCm: sizeCalc.glueFlapCm,
    wastagePct: sizeCalc.wastagePct,
  });

  const savedPerUnitSqm = baselineCalc.materialAreaSqm - sizeCalc.materialAreaSqm;
  const totalSavedSqm = savedPerUnitSqm * qty;

  // FR-53: suggest greener suitable alternatives
  const greenerAlternatives = scoredMaterials
    .filter(
      (m) =>
        m.id !== selectedMaterial?.id &&
        m.meetsStrength &&
        m.ecoScore > baseEco
    )
    .sort((a, b) => b.ecoScore - a.ecoScore);

  const tips = [];
  if (selectedMaterial?.disposalTip) {
    tips.push(selectedMaterial.disposalTip);
  }
  if (emptyPct > 55) {
    tips.push('Consider reducing padding slightly (if safe for the product) to cut empty air and board area.');
  }
  if (heavyPrintPenalty > 0) {
    tips.push('Switching to minimal 1-colour or water-based ink reduces printing impact and cost.');
  }
  if (tips.length === 1) {
    tips.push('Avoid plastic lamination and use paper-based tape so the box stays curbside recyclable.');
  }

  return {
    baseEcoScore: baseEco,
    emptySpacePenalty,
    heavyPrintPenalty,
    finalScore,
    label: finalScore >= 85 ? 'Excellent' : finalScore >= 70 ? 'Good' : 'Needs Improvement',
    baselineAreaSqm: baselineCalc.materialAreaSqm,
    optimisedAreaSqm: sizeCalc.materialAreaSqm,
    savedPerUnitSqm,
    totalSavedSqm,
    greenerAlternatives,
    tips,
    formulaExplanation: `Base material score (${baseEco}) − empty space penalty (${emptySpacePenalty}) − heavy printing penalty (${heavyPrintPenalty}) = ${finalScore}/100.`,
    disclaimer: 'Eco scores and sustainability tips are guidance only and do not constitute formal certification.',
  };
}
