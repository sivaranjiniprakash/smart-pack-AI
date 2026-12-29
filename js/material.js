/**
 * Smart Pack AI – Smart Material Selection & Scoring Module
 * Implements SRS Section 5.4, 6.5 (BR-12, BR-13), FR-19 to FR-24, NFR-21.
 */

import { DEFAULT_MATERIALS } from './config.js';

/**
 * Determine minimum required strength (1–5) based on fragility and weight (BR-13).
 */
export function getMinRequiredStrength(fragility, weightGrams = 0) {
  const frag = String(fragility ?? '').toLowerCase();
  const weight = Number(weightGrams) || 0;
  if (frag === 'high' || weight > 5000) return 4;
  if (frag === 'medium') return 3;
  return 1;
}

/**
 * Category-specific suitability base score (0–100) for each material.
 */
function getSuitabilityScore(material, product) {
  const category = String(product.category ?? '').toLowerCase();
  const frag = String(product.fragility ?? '').toLowerCase();
  const weight = Number(product.weight) || 0;
  const minStrength = getMinRequiredStrength(frag, weight);

  let score = 68;

  // Category alignment
  const categoryBonus = {
    food: { corrugated: 18, moulded_pulp: 18, biodegradable: 14, kraft: 10, paperboard: 8 },
    cosmetics: { paperboard: 20, moulded_pulp: 16, corrugated: 12, kraft: 10, biodegradable: 14 },
    electronics: { corrugated: 22, moulded_pulp: 22, biodegradable: 6, paperboard: -8, kraft: -18 },
    clothing: { kraft: 22, biodegradable: 16, paperboard: 14, corrugated: 10, moulded_pulp: -4 },
    home: { corrugated: 20, moulded_pulp: 18, kraft: 8, paperboard: 6, biodegradable: 8 },
    other: { corrugated: 16, kraft: 12, paperboard: 12, moulded_pulp: 12, biodegradable: 10 },
  };
  score += categoryBonus[category]?.[material.id] ?? 8;

  // Fragility / weight strength penalty if under-strength
  if (material.strength < minStrength) {
    score -= (minStrength - material.strength) * 18;
  } else {
    score += 8;
  }

  // Slight boost for moisture-sensitive food/cosmetics when biodegradable composite is used
  if ((category === 'food' || category === 'cosmetics') && material.moistureResistant) {
    score += 6;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Build a plain-language reason explaining why the material received its ranking (FR-21).
 */
function buildExplanation(material, product, minStrength, isSuitable) {
  const parts = [];

  if (!isSuitable) {
    parts.push(
      `Strength ${material.strength}/5 is below the recommended minimum (${minStrength}/5) for ${product.fragility} fragility${product.weight > 5000 ? ' and weight above 5 kg' : ''}.`
    );
  } else {
    parts.push(
      `Meets protection needs (${material.strength}/5 strength vs ${minStrength}/5 minimum) for ${product.typicalLabel || product.category || 'your product'}.`
    );
  }

  if (material.ecoScore >= 88) {
    parts.push('Strong eco rating with recyclable or fibre-based disposal.');
  } else if (material.ecoScore >= 80) {
    parts.push('Good sustainability profile and widely recyclable.');
  } else {
    parts.push('Higher cost or specialist disposal compared to plain paper options.');
  }

  if (material.ratePerSqm <= 28) {
    parts.push('Low material cost per m² helps keep unit prices down.');
  } else if (material.ratePerSqm >= 55) {
    parts.push('Higher material rate per m², best used when its specific benefit is needed.');
  }

  return parts.join(' ');
}

/**
 * Score and rank all available materials for a given product (BR-12, BR-13).
 * Weights: suitability 35%, strength 25%, eco 25%, cost 15%.
 * Tie-break favors higher eco score (NFR-21).
 */
export function scoreMaterials(product, customRates = {}, materialsList = DEFAULT_MATERIALS) {
  const minStrength = getMinRequiredStrength(product.fragility, product.weight);

  const enriched = materialsList.map((mat) => ({
    ...mat,
    ratePerSqm:
      customRates[mat.id] !== undefined && Number.isFinite(Number(customRates[mat.id]))
        ? Math.max(0, Number(customRates[mat.id]))
        : mat.ratePerSqm,
  }));

  const rates = enriched.map((m) => m.ratePerSqm);
  const minRate = Math.min(...rates);
  const maxRate = Math.max(...rates);
  const rateSpread = maxRate - minRate;

  const scored = enriched.map((mat) => {
    const suitabilityScore = getSuitabilityScore(mat, product);
    const strengthScore = Math.round((mat.strength / 5) * 100);
    const ecoRating = Math.max(0, Math.min(100, mat.ecoScore));
    const costScore = rateSpread > 0
      ? Math.round(((maxRate - mat.ratePerSqm) / rateSpread) * 100)
      : 100;

    const totalScore = Math.round(
      suitabilityScore * 0.35 +
      strengthScore * 0.25 +
      ecoRating * 0.25 +
      costScore * 0.15
    );

    const meetsStrength = mat.strength >= minStrength;

    return {
      ...mat,
      scores: {
        suitability: suitabilityScore,
        strength: strengthScore,
        eco: ecoRating,
        cost: costScore,
        total: totalScore,
      },
      minStrengthRequired: minStrength,
      meetsStrength,
      isRecommended: false,
      warning: meetsStrength
        ? null
        : `Caution: Strength ${mat.strength}/5 may be too weak for this item (minimum recommended: ${minStrength}/5).`,
      explanation: buildExplanation(mat, product, minStrength, meetsStrength),
    };
  });

  // Sort: suitable first, then highest total score, then highest eco score (NFR-21)
  scored.sort((a, b) => {
    if (a.meetsStrength !== b.meetsStrength) return a.meetsStrength ? -1 : 1;
    if (b.scores.total !== a.scores.total) return b.scores.total - a.scores.total;
    return b.scores.eco - a.scores.eco;
  });

  if (scored.length > 0 && scored[0].meetsStrength) {
    scored[0].isRecommended = true;
  } else if (scored.length > 0) {
    scored[0].isRecommended = true;
  }

  return scored;
}
