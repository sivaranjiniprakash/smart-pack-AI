/**
 * Smart Pack AI – Box Size & RSC Flat-Sheet Dieline Calculator
 * Implements SRS Section 6.1–6.2 (BR-01 to BR-07) and FR-25 to FR-31.
 */

import { APP_CONFIG, PADDING_BY_FRAGILITY } from './config.js';
import { escapeHtml } from './ui.js';

const CM_PER_INCH = 2.54;

/**
 * Default padding per side (cm) based on fragility level.
 */
export function getDefaultPadding(fragility) {
  return PADDING_BY_FRAGILITY[String(fragility ?? '').toLowerCase()] ?? PADDING_BY_FRAGILITY.medium;
}

/**
 * Convert a centimetre measurement to the selected display unit.
 */
export function formatLength(cm, unit = 'cm', decimals = 1) {
  const value = Number(cm);
  if (!Number.isFinite(value)) return `0 ${unit}`;
  if (unit === 'in') {
    return `${(value / CM_PER_INCH).toFixed(2)} in`;
  }
  const rounded = Number(value.toFixed(decimals));
  return `${rounded} cm`;
}

/**
 * Calculate inner box dimensions, RSC flat sheet dimensions, and area with wastage.
 *
 * Formulas (SRS Section 6.2):
 *   BR-01..03: Box L/W/H = product L/W/H + 2 * padding
 *   BR-04:     Sheet length = 2 * (L + W) + glueFlap (default 3 cm)
 *   BR-05:     Sheet width  = W + H
 *   BR-06:     Area (m²)    = sheetLength * sheetWidth / 10000
 *   BR-07:     Material area = area * (1 + wastagePct / 100)
 */
export function calculateBoxSize({
  length,
  width,
  height,
  fragility = 'medium',
  padding = null,
  glueFlapCm = APP_CONFIG.defaultGlueFlapCm,
  wastagePct = APP_CONFIG.defaultWastagePct,
}) {
  const pL = Number(length) || 0;
  const pW = Number(width) || 0;
  const pH = Number(height) || 0;

  const defaultPad = getDefaultPadding(fragility);
  const pad = padding === null || padding === undefined || Number.isNaN(Number(padding))
    ? defaultPad
    : Math.max(0, Number(padding));

  const glue = Math.max(0, Number(glueFlapCm) || 0);
  const wastage = Math.max(0, Math.min(50, Number(wastagePct) || 0));

  const boxL = pL + 2 * pad;
  const boxW = pW + 2 * pad;
  const boxH = pH + 2 * pad;

  const sheetLength = 2 * (boxL + boxW) + glue;
  const sheetWidth = boxW + boxH;
  const rawAreaSqm = (sheetLength * sheetWidth) / 10000;
  const materialAreaSqm = rawAreaSqm * (1 + wastage / 100);
  const wastageAreaSqm = materialAreaSqm - rawAreaSqm;

  const productVolCm3 = pL * pW * pH;
  const boxVolCm3 = boxL * boxW * boxH;
  const emptySpacePct = boxVolCm3 > 0
    ? Math.max(0, ((boxVolCm3 - productVolCm3) / boxVolCm3) * 100)
    : 0;

  const isOversized = boxL > 250 || boxW > 250 || boxH > 250;

  return {
    product: { length: pL, width: pW, height: pH },
    paddingCm: pad,
    defaultPaddingCm: defaultPad,
    glueFlapCm: glue,
    wastagePct: wastage,
    box: { length: boxL, width: boxW, height: boxH },
    sheet: { length: sheetLength, width: sheetWidth },
    areaSqm: rawAreaSqm,
    wastageAreaSqm,
    materialAreaSqm,
    emptySpacePct,
    isOversized,
  };
}

/**
 * Generate a clean, labelled SVG string for the Regular Slotted Carton (RSC) flat dieline.
 * Uses pure geometric proportions and escaped text labels (SEC-02).
 */
export function buildDielineSvg(calc, unit = 'cm') {
  const { box, sheet, glueFlapCm } = calc;
  const L = Math.max(1, box.length);
  const W = Math.max(1, box.width);
  const H = Math.max(1, box.height);
  const G = Math.max(0.5, glueFlapCm);
  const flapH = W / 2;

  const totalLen = sheet.length || (2 * (L + W) + G);
  const totalWid = sheet.width || (W + H);

  // Canvas & padding for dimension lines
  const vbW = 760;
  const vbH = 400;
  const marginX = 60;
  const marginTop = 64;
  const marginBottom = 72;
  const drawW = vbW - marginX * 2;
  const drawH = vbH - marginTop - marginBottom;

  const scale = Math.min(drawW / totalLen, drawH / totalWid);
  const scaledW = totalLen * scale;
  const scaledH = totalWid * scale;
  const startX = marginX + (drawW - scaledW) / 2;
  const startY = marginTop + (drawH - scaledH) / 2;

  const xG = startX;
  const wG = G * scale;
  const wL = L * scale;
  const wW = W * scale;
  const hFlap = flapH * scale;
  const hBody = H * scale;

  const panels = [
    { x: xG + wG, w: wL, name: 'L', dim: formatLength(L, unit) },
    { x: xG + wG + wL, w: wW, name: 'W', dim: formatLength(W, unit) },
    { x: xG + wG + wL + wW, w: wL, name: 'L', dim: formatLength(L, unit) },
    { x: xG + wG + wL + wW + wL, w: wW, name: 'W', dim: formatLength(W, unit) },
  ];

  const bodyTop = startY + hFlap;
  const bodyBottom = bodyTop + hBody;
  const sheetBottom = startY + scaledH;
  const rightEdge = startX + scaledW;

  const panelRects = panels
    .map((p) => {
      const cx = p.x + p.w / 2;
      return `
        <!-- Top Flap -->
        <rect x="${p.x.toFixed(1)}" y="${startY.toFixed(1)}" width="${p.w.toFixed(1)}" height="${hFlap.toFixed(1)}" fill="#E8F5EE" stroke="#137A45" stroke-width="1.5" />
        <!-- Body Panel -->
        <rect x="${p.x.toFixed(1)}" y="${bodyTop.toFixed(1)}" width="${p.w.toFixed(1)}" height="${hBody.toFixed(1)}" fill="#FFFFFF" stroke="#137A45" stroke-width="1.5" />
        <!-- Bottom Flap -->
        <rect x="${p.x.toFixed(1)}" y="${bodyBottom.toFixed(1)}" width="${p.w.toFixed(1)}" height="${hFlap.toFixed(1)}" fill="#E8F5EE" stroke="#137A45" stroke-width="1.5" />
        <!-- Panel Label -->
        <text x="${cx.toFixed(1)}" y="${(bodyTop + hBody / 2 - 4).toFixed(1)}" text-anchor="middle" font-family="Poppins, sans-serif" font-size="13" font-weight="600" fill="#14251D">${escapeHtml(p.name)}</text>
        <text x="${cx.toFixed(1)}" y="${(bodyTop + hBody / 2 + 13).toFixed(1)}" text-anchor="middle" font-family="Inter, sans-serif" font-size="11" fill="#4A6055">${escapeHtml(p.dim)}</text>
      `;
    })
    .join('');

  const creaseLines = panels
    .map((p) => {
      const x = p.x.toFixed(1);
      return `
        <line x1="${x}" y1="${bodyTop.toFixed(1)}" x2="${x}" y2="${bodyBottom.toFixed(1)}" stroke="#1D6FD1" stroke-width="1.5" stroke-dasharray="5 4" />
        <line x1="${p.x.toFixed(1)}" y1="${bodyTop.toFixed(1)}" x2="${(p.x + p.w).toFixed(1)}" y2="${bodyTop.toFixed(1)}" stroke="#1D6FD1" stroke-width="1.5" stroke-dasharray="5 4" />
        <line x1="${p.x.toFixed(1)}" y1="${bodyBottom.toFixed(1)}" x2="${(p.x + p.w).toFixed(1)}" y2="${bodyBottom.toFixed(1)}" stroke="#1D6FD1" stroke-width="1.5" stroke-dasharray="5 4" />
      `;
    })
    .join('');

  const totalLenLabel = `Sheet Length: ${formatLength(totalLen, unit)}`;
  const totalWidLabel = `Width: ${formatLength(totalWid, unit)}`;
  const glueLabel = `Glue (${formatLength(G, unit)})`;
  const heightLabel = `H: ${formatLength(H, unit)}`;

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" width="100%" role="img" aria-label="Regular Slotted Carton flat dieline diagram showing ${escapeHtml(totalLenLabel)} and ${escapeHtml(totalWidLabel)}">
  <rect width="${vbW}" height="${vbH}" rx="12" fill="#F5F9F7" />

  <!-- Glue Flap -->
  <polygon points="${xG.toFixed(1)},${(bodyTop + 6).toFixed(1)} ${(xG + wG).toFixed(1)},${bodyTop.toFixed(1)} ${(xG + wG).toFixed(1)},${bodyBottom.toFixed(1)} ${xG.toFixed(1)},${(bodyBottom - 6).toFixed(1)}" fill="#E8F1FC" stroke="#1D6FD1" stroke-width="1.5" />

  ${panelRects}
  ${creaseLines}

  <!-- Top Dimension: Total Sheet Length -->
  <line x1="${startX.toFixed(1)}" y1="${(startY - 22).toFixed(1)}" x2="${rightEdge.toFixed(1)}" y2="${(startY - 22).toFixed(1)}" stroke="#14251D" stroke-width="1.5" />
  <line x1="${startX.toFixed(1)}" y1="${(startY - 28).toFixed(1)}" x2="${startX.toFixed(1)}" y2="${(startY - 16).toFixed(1)}" stroke="#14251D" stroke-width="1.5" />
  <line x1="${rightEdge.toFixed(1)}" y1="${(startY - 28).toFixed(1)}" x2="${rightEdge.toFixed(1)}" y2="${(startY - 16).toFixed(1)}" stroke="#14251D" stroke-width="1.5" />
  <text x="${(startX + scaledW / 2).toFixed(1)}" y="${(startY - 30).toFixed(1)}" text-anchor="middle" font-family="Poppins, sans-serif" font-size="13" font-weight="600" fill="#14251D">${escapeHtml(totalLenLabel)}</text>

  <!-- Right Dimension: Total Sheet Width -->
  <line x1="${(rightEdge + 16).toFixed(1)}" y1="${startY.toFixed(1)}" x2="${(rightEdge + 16).toFixed(1)}" y2="${sheetBottom.toFixed(1)}" stroke="#14251D" stroke-width="1.5" />
  <line x1="${(rightEdge + 10).toFixed(1)}" y1="${startY.toFixed(1)}" x2="${(rightEdge + 22).toFixed(1)}" y2="${startY.toFixed(1)}" stroke="#14251D" stroke-width="1.5" />
  <line x1="${(rightEdge + 10).toFixed(1)}" y1="${sheetBottom.toFixed(1)}" x2="${(rightEdge + 22).toFixed(1)}" y2="${sheetBottom.toFixed(1)}" stroke="#14251D" stroke-width="1.5" />
  <text x="${(rightEdge + 24).toFixed(1)}" y="${(startY + scaledH / 2 + 4).toFixed(1)}" text-anchor="start" font-family="Inter, sans-serif" font-size="11" font-weight="600" fill="#14251D" transform="rotate(90 ${(rightEdge + 24).toFixed(1)} ${(startY + scaledH / 2 + 4).toFixed(1)})">${escapeHtml(totalWidLabel)}</text>

  <!-- Left Label: Body Height -->
  <text x="${(xG - 10).toFixed(1)}" y="${(bodyTop + hBody / 2 + 4).toFixed(1)}" text-anchor="end" font-family="Inter, sans-serif" font-size="11" font-weight="600" fill="#4A6055">${escapeHtml(heightLabel)}</text>

  <!-- Glue Flap Legend & Cut/Crease Key -->
  <g transform="translate(${marginX}, ${vbH - 30})">
    <line x1="0" y1="0" x2="22" y2="0" stroke="#137A45" stroke-width="2" />
    <text x="28" y="4" font-family="Inter, sans-serif" font-size="11" fill="#4A6055">Cut line</text>

    <line x1="96" y1="0" x2="118" y2="0" stroke="#1D6FD1" stroke-width="2" stroke-dasharray="5 4" />
    <text x="124" y="4" font-family="Inter, sans-serif" font-size="11" fill="#4A6055">Fold / crease line</text>

    <rect x="242" y="-6" width="14" height="12" fill="#E8F1FC" stroke="#1D6FD1" stroke-width="1" />
    <text x="262" y="4" font-family="Inter, sans-serif" font-size="11" fill="#4A6055">${escapeHtml(glueLabel)}</text>
  </g>
</svg>`.trim();
}
