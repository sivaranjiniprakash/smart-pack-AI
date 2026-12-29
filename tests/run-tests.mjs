/**
 * Smart Pack AI – Automated Test Suite & Static Security Audit
 * Run with: node tests/run-tests.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateProductInput } from '../js/validate.js';
import { calculateBoxSize, buildDielineSvg } from '../js/size.js';
import { scoreMaterials } from '../js/material.js';
import { estimateCost } from '../js/cost.js';
import { calculateEcoReport } from '../js/eco.js';
import { validateConceptsPayload, generateRuleBasedConcepts } from '../js/ai.js';
import { makeExportFilename } from '../js/export.js';
import { escapeHtml } from '../js/ui.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;
const results = [];

function test(id, name, fn) {
  try {
    fn();
    passed += 1;
    results.push({ id, name, status: 'PASS' });
    console.log(`PASS  ${id}  ${name}`);
  } catch (err) {
    failed += 1;
    results.push({ id, name, status: 'FAIL', error: err.message });
    console.error(`FAIL  ${id}  ${name} -> ${err.message}`);
  }
}

// ============================================================================
// 1. Functional & Business-Rule Unit Tests (SRS Sections 6 & 12)
// ============================================================================

test('TC-04', 'Empty required field (length) is rejected', () => {
  const res = validateProductInput({
    name: 'Honey Jar', category: 'food', length: '', width: 12, height: 8,
    weight: 450, fragility: 'high', quantity: 500,
  });
  assert.equal(res.valid, false);
  assert.ok(res.errors.length);
});

test('TC-05', 'Negative dimension returns E-01 message', () => {
  const res = validateProductInput({
    name: 'Honey Jar', category: 'food', length: -5, width: 12, height: 8,
    weight: 450, fragility: 'high', quantity: 500,
  });
  assert.equal(res.valid, false);
  assert.equal(res.errors.length, 'Enter a value greater than zero.');
});

test('VAL-01', 'Non-integer quantity and invalid hex colour rejected', () => {
  const res = validateProductInput({
    name: 'Soap Bar', category: 'cosmetics', length: 8, width: 5, height: 3,
    weight: 120, fragility: 'low', quantity: 12.5, brandColor: 'green',
  });
  assert.equal(res.valid, false);
  assert.ok(res.errors.quantity);
  assert.ok(res.errors.brandColor);
});

test('TC-06', 'Honey Jar box size (20x12x8, high fragility) = 24x16x12 cm', () => {
  const calc = calculateBoxSize({ length: 20, width: 12, height: 8, fragility: 'high' });
  assert.deepEqual(calc.box, { length: 24, width: 16, height: 12 });
  assert.equal(calc.paddingCm, 2);
});

test('TC-07', 'Honey Jar RSC flat sheet = 83x28 cm, areas match SRS 6.4', () => {
  const calc = calculateBoxSize({ length: 20, width: 12, height: 8, fragility: 'high', glueFlapCm: 3, wastagePct: 10 });
  assert.deepEqual(calc.sheet, { length: 83, width: 28 });
  assert.equal(calc.areaSqm.toFixed(4), '0.2324');
  assert.equal(calc.materialAreaSqm.toFixed(4), '0.2556');
});

test('TC-08', 'Honey Jar unit cost = ₹20.23', () => {
  const calc = calculateBoxSize({ length: 20, width: 12, height: 8, fragility: 'high' });
  const cost = estimateCost({
    materialAreaSqm: calc.materialAreaSqm, ratePerSqm: 40, quantity: 500,
    printingPerUnit: 4, labourPerUnit: 3, setupCost: 1500,
  });
  assert.equal(cost.unitCost, 20.23);
});

test('TC-09', 'Honey Jar total cost for 500 units = ₹10,115', () => {
  const calc = calculateBoxSize({ length: 20, width: 12, height: 8, fragility: 'high' });
  const cost = estimateCost({
    materialAreaSqm: calc.materialAreaSqm, ratePerSqm: 40, quantity: 500,
    printingPerUnit: 4, labourPerUnit: 3, setupCost: 1500,
  });
  assert.equal(cost.totalCost, 10115);
});

test('TC-15', 'Budget exceeded warning flag set when budget < total', () => {
  const cost = estimateCost({
    materialAreaSqm: 0.25564, ratePerSqm: 40, quantity: 500,
    printingPerUnit: 4, labourPerUnit: 3, setupCost: 1500, budget: 8000,
  });
  assert.equal(cost.overBudget, true);
  assert.equal(cost.budgetDiff, 2115);
});

test('TC-10', 'Kraft paper triggers weak-material warning for high fragility', () => {
  const scored = scoreMaterials({ category: 'food', fragility: 'high', weight: 450 });
  const kraft = scored.find((m) => m.id === 'kraft');
  assert.ok(kraft);
  assert.equal(kraft.meetsStrength, false);
  assert.ok(kraft.warning && kraft.warning.includes('too weak'));
});

test('MAT-01', 'Weight > 5000 g requires minimum strength 4 (BR-13)', () => {
  const scored = scoreMaterials({ category: 'home', fragility: 'low', weight: 6500 });
  assert.equal(scored[0].minStrengthRequired, 4);
});

test('ECO-01', 'Eco score bounded 0..100 and baseline savings computed (BR-14/15)', () => {
  const calc = calculateBoxSize({ length: 20, width: 12, height: 8, fragility: 'high' });
  const scored = scoreMaterials({ category: 'food', fragility: 'high', weight: 450 });
  const eco = calculateEcoReport({
    selectedMaterial: scored.find((m) => m.id === 'corrugated'),
    scoredMaterials: scored,
    sizeCalc: calc,
    quantity: 500,
    printingPerUnit: 4,
  });
  assert.ok(eco.finalScore >= 0 && eco.finalScore <= 100);
  assert.ok(eco.totalSavedSqm > 0);
});

test('AI-01', 'AI schema validator accepts valid 3-concept JSON and rejects bad hex', () => {
  const good = validateConceptsPayload({
    concepts: [
      { name: 'One', colours: ['#137A45'], tagline: 'Fresh box', layout: 'Centered layout' },
      { name: 'Two', colours: ['#1D6FD1'], tagline: 'Bold box', layout: 'Banded layout' },
      { name: 'Three', colours: ['#FFFFFF'], tagline: 'Clean box', layout: 'Minimal layout' },
    ],
  });
  assert.equal(good.valid, true);

  const bad = validateConceptsPayload({
    concepts: [
      { name: 'Bad', colours: ['not-a-hex'], tagline: 'X', layout: 'Bad layout' },
      { name: 'Two', colours: ['#1D6FD1'], tagline: 'Bold', layout: 'Banded layout' },
      { name: 'Three', colours: ['#FFFFFF'], tagline: 'Clean', layout: 'Minimal layout' },
    ],
  });
  assert.equal(bad.valid, false);
});

test('TC-12', 'Rule-based fallback returns 3 valid concepts', () => {
  const concepts = generateRuleBasedConcepts({
    productName: 'Honey Jar', category: 'food', material: 'corrugated', brandColour: '#137A45',
  });
  assert.equal(concepts.length, 3);
  assert.equal(validateConceptsPayload({ concepts }).valid, true);
});

test('EXP-01', 'Export filename strips unsafe path characters and appends date', () => {
  const fn = makeExportFilename('../../Honey <Jar>?!', 'pdf');
  assert.match(fn, /^honey-jar-\d{4}-\d{2}-\d{2}\.pdf$/);
});

// ============================================================================
// 2. Security / Penetration Checks (OWASP / SRS Section 11)
// ============================================================================

test('TC-20', 'XSS payload escaped in escapeHtml and SVG dieline', () => {
  const xss = '<script>alert("xss")</script>';
  const escaped = escapeHtml(xss);
  assert.equal(escaped.includes('<script>'), false);
  assert.ok(escaped.includes('&lt;script&gt;'));

  const calc = calculateBoxSize({ length: 20, width: 12, height: 8, fragility: 'high' });
  const svg = buildDielineSvg(calc, 'cm');
  assert.equal(svg.includes('<script>'), false);
});

test('SEC-01', 'No hardcoded API keys in front-end JS or HTML files', () => {
  const patterns = [
    /AIza[0-9A-Za-z\-_]{20,}/,
    /sk-[0-9A-Za-z]{20,}/,
    /ghp_[0-9A-Za-z]{20,}/,
  ];
  const dirs = [ROOT, path.join(ROOT, 'js')];
  for (const dir of dirs) {
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.js') && !file.endsWith('.html')) continue;
      const content = fs.readFileSync(path.join(dir, file), 'utf8');
      for (const re of patterns) {
        assert.equal(re.test(content), false, `Secret-like pattern found in ${file}`);
      }
    }
  }
});

test('SEC-02', 'No eval(), new Function(), or document.write() sinks', () => {
  const dangerous = [/\beval\s*\(/, /new\s+Function\s*\(/, /document\.write\s*\(/];
  const jsDir = path.join(ROOT, 'js');
  for (const file of fs.readdirSync(jsDir)) {
    if (!file.endsWith('.js')) continue;
    const content = fs.readFileSync(path.join(jsDir, file), 'utf8');
    for (const re of dangerous) {
      assert.equal(re.test(content), false, `Dangerous sink ${re} found in js/${file}`);
    }
  }
});

test('SEC-06', 'Serverless proxy uses env var, rate limit, and size cap', () => {
  const proxy = fs.readFileSync(path.join(ROOT, 'api', 'design.js'), 'utf8');
  assert.ok(proxy.includes('process.env.AI_API_KEY'));
  assert.ok(proxy.includes('MAX_BODY_BYTES'));
  assert.ok(proxy.includes('isRateLimited'));
});

test('SEC-10', 'vercel.json configures CSP, X-Frame-Options, and nosniff', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const headers = cfg.headers?.[0]?.headers || [];
  const keys = new Set(headers.map((h) => h.key));
  assert.ok(keys.has('Content-Security-Policy'));
  assert.ok(keys.has('X-Frame-Options'));
  assert.ok(keys.has('X-Content-Type-Options'));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})`);
if (failed > 0) process.exit(1);
