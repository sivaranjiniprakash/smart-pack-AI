/**
 * Smart Pack AI – Application Entry Point
 * Phase 1: Layout & Navigation
 * Phase 2: Product Form Validation, Draft Save & RSC Box Size Calculator
 * Phase 3: Material Scoring, Editable Cost Estimator (₹) & Eco Report
 */

import { APP_CONFIG, DEFAULT_RATES } from './config.js';
import { renderSidebar, showToast, escapeHtml } from './ui.js';
import { validateProductInput } from './validate.js';
import {
  calculateBoxSize,
  getDefaultPadding,
  formatLength,
  buildDielineSvg,
} from './size.js';
import { scoreMaterials } from './material.js';
import { estimateCost, compareMaterialCosts, formatInr } from './cost.js';
import { calculateEcoReport } from './eco.js';
import { createPreviewController, processLogoFile } from './preview3d.js';
import { fetchDesignConcepts } from './ai.js';
import {
  downloadPngPreview,
  downloadDielineSvg,
  downloadProjectReportPdf,
} from './export.js';
import { registerUser, loginUser, getCurrentUser } from './auth.js';
import {
  listProjects,
  getProjectById,
  saveProject,
  duplicateProject,
  deleteProject,
  getSettings,
  saveSettings,
  exportAllDataJson,
  importDataJson,
  clearAllData,
} from './storage.js';

const DRAFT_KEY = 'smartpack_v1_current_draft';

const FIELD_IDS = {
  name: 'prod-name',
  category: 'prod-category',
  length: 'prod-length',
  width: 'prod-width',
  height: 'prod-height',
  weight: 'prod-weight',
  fragility: 'prod-fragility',
  quantity: 'prod-quantity',
  budget: 'prod-budget',
  brandColor: 'prod-brand-color-hex',
};

function createEmptyDraft() {
  return {
    product: null,
    paddingCm: null,
    glueFlapCm: APP_CONFIG.defaultGlueFlapCm,
    wastagePct: APP_CONFIG.defaultWastagePct,
    displayUnit: APP_CONFIG.defaultUnit,
    selectedMaterialId: null,
    customMaterialRates: {},
    rates: {
      printingPerUnit: DEFAULT_RATES.printingPerUnit,
      labourPerUnit: DEFAULT_RATES.labourPerUnit,
      setupCost: DEFAULT_RATES.setupCost,
    },
    preview: {
      color: '#C8A57A',
      title: '',
      tagline: 'Protected & Eco-Friendly',
      logoDataUrl: null,
    },
    ai: {
      concepts: [],
      source: null,
      notice: null,
      selectedIndex: null,
    },
    lastStep: 1,
  };
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      ...createEmptyDraft(),
      ...parsed,
      customMaterialRates: { ...(parsed.customMaterialRates || {}) },
      rates: {
        ...createEmptyDraft().rates,
        ...(parsed.rates || {}),
      },
      preview: {
        ...createEmptyDraft().preview,
        ...(parsed.preview || {}),
      },
      ai: {
        ...createEmptyDraft().ai,
        ...(parsed.ai || {}),
      },
    };
  } catch {
    return null;
  }
}

function saveDraft(draft) {
  try {
    draft.updatedAt = new Date().toISOString();
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    const badge = document.getElementById('draft-status-badge');
    const savedTime = document.getElementById('draft-saved-time');
    const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    if (badge) badge.textContent = `Draft saved ${timeStr}`;
    if (savedTime) savedTime.textContent = `Draft auto-saved at ${timeStr}`;
  } catch {
    showToast('Storage is full. Export or delete old projects.', 'warning');
  }
}

function readProductForm() {
  const result = {};
  for (const [key, id] of Object.entries(FIELD_IDS)) {
    const el = document.getElementById(id);
    result[key] = el ? el.value : '';
  }
  return result;
}

function fillProductForm(product) {
  if (!product) return;
  for (const [key, id] of Object.entries(FIELD_IDS)) {
    const el = document.getElementById(id);
    if (el && product[key] !== undefined && product[key] !== null) {
      el.value = String(product[key]);
    }
  }
  const picker = document.getElementById('prod-brand-color-picker');
  const hex = document.getElementById('prod-brand-color-hex');
  if (picker && hex && /^#[0-9a-fA-F]{6}$/.test(hex.value)) {
    picker.value = hex.value;
  }
}

function clearFieldErrors() {
  for (const id of Object.values(FIELD_IDS)) {
    document.getElementById(id)?.classList.remove('is-invalid');
  }
  for (const key of Object.keys(FIELD_IDS)) {
    const errEl = document.getElementById(`err-${key}`);
    if (errEl) errEl.textContent = '';
  }
  document.getElementById('product-form-summary')?.classList.add('d-none');
}

function showFieldErrors(errors) {
  clearFieldErrors();
  const keys = Object.keys(errors);
  if (!keys.length) return;

  for (const key of keys) {
    const input = document.getElementById(FIELD_IDS[key]);
    const errEl = document.getElementById(`err-${key}`);
    if (input) input.classList.add('is-invalid');
    if (errEl) errEl.textContent = errors[key];
  }

  const summary = document.getElementById('product-form-summary');
  if (summary) {
    summary.textContent = `Please fix ${keys.length} field${keys.length > 1 ? 's' : ''} highlighted below before continuing.`;
    summary.classList.remove('d-none');
  }

  document.getElementById(FIELD_IDS[keys[0]])?.focus();
}

function initWizard() {
  const stepBtns = Array.from(document.querySelectorAll('.sp-step-btn'));
  const panels = Array.from(document.querySelectorAll('[data-step-panel]'));
  const prevBtn = document.getElementById('wizard-prev-btn');
  const nextBtn = document.getElementById('wizard-next-btn');
  const label = document.getElementById('wizard-step-label');
  const productForm = document.getElementById('product-form');

  if (!stepBtns.length || !panels.length) return;

  let draft = loadDraft() || createEmptyDraft();
  const editProjectId = new URLSearchParams(window.location.search).get('project');
  if (editProjectId) {
    const existing = getProjectById(editProjectId);
    if (existing) {
      draft = {
        ...createEmptyDraft(),
        ...existing,
        product: existing.product || null,
        customMaterialRates: { ...(existing.customMaterialRates || {}) },
        rates: { ...createEmptyDraft().rates, ...(existing.rates || {}) },
        preview: { ...createEmptyDraft().preview, ...(existing.preview || {}) },
      };
      showToast(`Loaded project "${existing.name || existing.product?.name}" for editing.`, 'info');
    }
  }
  let currentStep = 1;
  const totalSteps = stepBtns.length;

  if (draft.product) {
    fillProductForm(draft.product);
  }

  // Colour picker <-> hex input sync
  const picker = document.getElementById('prod-brand-color-picker');
  const hexInput = document.getElementById('prod-brand-color-hex');
  picker?.addEventListener('input', () => {
    if (hexInput) {
      hexInput.value = picker.value.toUpperCase();
      hexInput.classList.remove('is-invalid');
    }
  });
  hexInput?.addEventListener('input', () => {
    const val = hexInput.value.trim();
    if (picker && /^#[0-9a-fA-F]{6}$/.test(val)) {
      picker.value = val;
    }
  });

  // Size calculator DOM refs
  const padRange = document.getElementById('calc-padding-range');
  const padInput = document.getElementById('calc-padding-input');
  const glueInput = document.getElementById('calc-glue-flap');
  const wastageInput = document.getElementById('calc-wastage');
  const resetPadBtn = document.getElementById('reset-padding-btn');
  const unitCmRadio = document.getElementById('unit-cm');
  const unitInRadio = document.getElementById('unit-in');

  // Cost estimator DOM refs
  const rateMaterialInput = document.getElementById('rate-material');
  const ratePrintingInput = document.getElementById('rate-printing');
  const rateLabourInput = document.getElementById('rate-labour');
  const rateSetupInput = document.getElementById('rate-setup');

  // 3D Preview DOM refs & controller
  const previewContainer = document.getElementById('preview3d-container');
  const previewColorInput = document.getElementById('preview-color-input');
  const previewColorHex = document.getElementById('preview-color-hex');
  const previewTitleInput = document.getElementById('preview-title-input');
  const previewTaglineInput = document.getElementById('preview-tagline-input');
  const previewLogoInput = document.getElementById('preview-logo-input');
  const previewLogoError = document.getElementById('preview-logo-error');
  const previewLogoRemove = document.getElementById('preview-logo-remove');
  const previewController = previewContainer ? createPreviewController(previewContainer) : null;

  // Restore calculator & rate inputs
  if (glueInput) glueInput.value = draft.glueFlapCm ?? APP_CONFIG.defaultGlueFlapCm;
  if (wastageInput) wastageInput.value = draft.wastagePct ?? APP_CONFIG.defaultWastagePct;
  if (draft.displayUnit === 'in' && unitInRadio) unitInRadio.checked = true;
  else if (unitCmRadio) unitCmRadio.checked = true;
  if (ratePrintingInput) ratePrintingInput.value = draft.rates.printingPerUnit;
  if (rateLabourInput) rateLabourInput.value = draft.rates.labourPerUnit;
  if (rateSetupInput) rateSetupInput.value = draft.rates.setupCost;

  function getCurrentSizeCalc() {
    if (!draft.product) return null;
    const p = draft.product;
    const effectivePad =
      draft.paddingCm !== null && draft.paddingCm !== undefined
        ? Number(draft.paddingCm)
        : getDefaultPadding(p.fragility);

    return calculateBoxSize({
      length: p.length,
      width: p.width,
      height: p.height,
      fragility: p.fragility,
      padding: effectivePad,
      glueFlapCm: draft.glueFlapCm,
      wastagePct: draft.wastagePct,
    });
  }

  function getScoredAndSelected() {
    if (!draft.product) return { scored: [], selected: null };
    const scored = scoreMaterials(draft.product, draft.customMaterialRates);
    let selected = scored.find((m) => m.id === draft.selectedMaterialId);
    if (!selected && scored.length > 0) {
      selected = scored[0];
      draft.selectedMaterialId = selected.id;
    }
    return { scored, selected };
  }

  // Render Step 2: Material Selection
  function renderMaterials() {
    if (!draft.product) return;
    const { scored, selected } = getScoredAndSelected();
    const minStr = scored[0]?.minStrengthRequired ?? 1;

    const nameEl = document.getElementById('step2-product-name');
    if (nameEl) nameEl.textContent = draft.product.name;

    const minBadge = document.getElementById('step2-min-strength-badge');
    if (minBadge) minBadge.textContent = `Min strength: ${minStr}/5`;

    const foodBanner = document.getElementById('food-caution-banner');
    if (foodBanner) {
      foodBanner.classList.toggle('d-none', draft.product.category !== 'food');
    }

    const weakBanner = document.getElementById('weak-material-warning');
    if (weakBanner) {
      if (selected && !selected.meetsStrength) {
        weakBanner.textContent = `Selected material warning: ${selected.name} has strength ${selected.strength}/5, which is below the recommended minimum (${minStr}/5) for this product.`;
        weakBanner.classList.remove('d-none');
      } else {
        weakBanner.classList.add('d-none');
      }
    }

    const grid = document.getElementById('material-cards-grid');
    if (!grid) return;

    grid.innerHTML = scored
      .map((mat) => {
        const isSelected = mat.id === selected?.id;
        const borderClass = isSelected
          ? 'border-success border-2 shadow-sm'
          : mat.meetsStrength
          ? 'border'
          : 'border border-warning';

        const badges = [];
        if (mat.isRecommended) badges.push('<span class="badge-sp-green">Recommended</span>');
        if (isSelected) badges.push('<span class="badge-sp-blue">Selected</span>');
        if (!mat.meetsStrength) badges.push('<span class="badge-sp-warning">Weak for item</span>');

        return `
          <div class="col-md-6">
            <div class="p-3 rounded-3 bg-white h-100 d-flex flex-column ${borderClass}">
              <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                <div>
                  <h3 class="h6 mb-1">${escapeHtml(mat.name)}</h3>
                  <div class="d-flex flex-wrap gap-1">${badges.join('')}</div>
                </div>
                <div class="text-end">
                  <div class="fw-bold font-heading fs-5 text-success">${mat.scores.total}/100</div>
                  <div class="small text-muted">₹${mat.ratePerSqm}/m²</div>
                </div>
              </div>

              <div class="row g-2 text-center small mb-2">
                <div class="col-3"><div class="p-1 rounded" style="background: var(--sp-bg);"><div class="text-muted">Suit.</div><div class="fw-semibold">${mat.scores.suitability}</div></div></div>
                <div class="col-3"><div class="p-1 rounded" style="background: var(--sp-bg);"><div class="text-muted">Strength</div><div class="fw-semibold">${mat.strength}/5</div></div></div>
                <div class="col-3"><div class="p-1 rounded" style="background: var(--sp-bg);"><div class="text-muted">Eco</div><div class="fw-semibold">${mat.scores.eco}</div></div></div>
                <div class="col-3"><div class="p-1 rounded" style="background: var(--sp-bg);"><div class="text-muted">Cost</div><div class="fw-semibold">${mat.scores.cost}</div></div></div>
              </div>

              <p class="small text-muted mb-2 flex-grow-1">${escapeHtml(mat.explanation)}</p>
              ${mat.warning ? `<p class="small text-warning-emphasis fw-medium mb-2">⚠ ${escapeHtml(mat.warning)}</p>` : ''}

              <button type="button" class="btn btn-sm ${isSelected ? 'btn-sp-primary' : 'btn-sp-outline'} w-100" data-select-material="${escapeHtml(mat.id)}">
                ${isSelected ? 'Selected material' : 'Choose this material'}
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-select-material]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const matId = btn.dataset.selectMaterial;
        draft.selectedMaterialId = matId;
        saveDraft(draft);
        renderMaterials();
        renderCostAndEco();
        const chosen = scored.find((m) => m.id === matId);
        if (chosen && !chosen.meetsStrength) {
          showToast(`${chosen.name} selected — caution: strength may be too weak.`, 'warning');
        } else if (chosen) {
          showToast(`Selected ${chosen.name}.`, 'success');
        }
      });
    });
  }

  // Render Step 3: Size Calculator & SVG Dieline
  function renderSizeCalculator() {
    const calc = getCurrentSizeCalc();
    if (!calc || !draft.product) return;

    const p = draft.product;
    const unit = draft.displayUnit === 'in' ? 'in' : 'cm';

    if (padRange) padRange.value = String(Math.min(10, Math.max(0, calc.paddingCm)));
    if (padInput) padInput.value = String(calc.paddingCm);

    const summaryEl = document.getElementById('calc-product-summary');
    if (summaryEl) {
      summaryEl.textContent = `${p.name} (${formatLength(p.length, unit)} × ${formatLength(p.width, unit)} × ${formatLength(p.height, unit)}, ${p.fragility} fragility)`;
    }

    const boxSizeEl = document.getElementById('res-box-size');
    if (boxSizeEl) {
      boxSizeEl.textContent = `${formatLength(calc.box.length, unit)} × ${formatLength(calc.box.width, unit)} × ${formatLength(calc.box.height, unit)}`;
    }

    const padNoteEl = document.getElementById('res-padding-note');
    if (padNoteEl) {
      padNoteEl.textContent = `Padding: ${formatLength(calc.paddingCm, unit)} per side (default ${formatLength(calc.defaultPaddingCm, unit)})`;
    }

    const sheetEl = document.getElementById('res-sheet-size');
    if (sheetEl) {
      sheetEl.textContent = `${formatLength(calc.sheet.length, unit)} × ${formatLength(calc.sheet.width, unit)}`;
    }

    const rawAreaEl = document.getElementById('res-raw-area');
    if (rawAreaEl) rawAreaEl.textContent = `${calc.areaSqm.toFixed(4)} m²`;

    const emptySpaceEl = document.getElementById('res-empty-space');
    if (emptySpaceEl) emptySpaceEl.textContent = `Empty space inside: ${calc.emptySpacePct.toFixed(1)}%`;

    const totalAreaEl = document.getElementById('res-total-area');
    if (totalAreaEl) totalAreaEl.textContent = `${calc.materialAreaSqm.toFixed(4)} m²`;

    const wastageNoteEl = document.getElementById('res-wastage-note');
    if (wastageNoteEl) wastageNoteEl.textContent = `Includes +${calc.wastagePct}% wastage (+${calc.wastageAreaSqm.toFixed(4)} m²)`;

    const oversizeBanner = document.getElementById('calc-oversize-warning');
    if (oversizeBanner) oversizeBanner.classList.toggle('d-none', !calc.isOversized);

    const dielineContainer = document.getElementById('dieline-container');
    if (dielineContainer) dielineContainer.innerHTML = buildDielineSvg(calc, unit);
  }

  // Render Step 6: Cost Estimator & Eco Report
  function renderCostAndEco() {
    const calc = getCurrentSizeCalc();
    if (!calc || !draft.product) return;

    const { scored, selected } = getScoredAndSelected();
    if (!selected) return;

    if (rateMaterialInput && document.activeElement !== rateMaterialInput) {
      rateMaterialInput.value = String(selected.ratePerSqm);
    }

    const cost = estimateCost({
      materialAreaSqm: calc.materialAreaSqm,
      ratePerSqm: selected.ratePerSqm,
      quantity: draft.product.quantity,
      printingPerUnit: draft.rates.printingPerUnit,
      labourPerUnit: draft.rates.labourPerUnit,
      setupCost: draft.rates.setupCost,
      budget: draft.product.budget,
    });

    const summaryLabel = document.getElementById('cost-summary-label');
    if (summaryLabel) {
      summaryLabel.textContent = `${draft.product.name} · ${selected.name} (${cost.quantity.toLocaleString('en-IN')} units)`;
    }

    const matUnitEl = document.getElementById('cost-material-unit');
    if (matUnitEl) matUnitEl.textContent = formatInr(cost.materialPerUnit, 2);

    const areaNoteEl = document.getElementById('cost-area-note');
    if (areaNoteEl) areaNoteEl.textContent = `${cost.materialAreaSqm.toFixed(4)} m² × ₹${cost.ratePerSqm}/m²`;

    const otherUnitEl = document.getElementById('cost-other-unit');
    if (otherUnitEl) {
      otherUnitEl.textContent = formatInr(cost.printingPerUnit + cost.labourPerUnit + cost.setupPerUnit, 2);
    }

    const setupNoteEl = document.getElementById('cost-setup-note');
    if (setupNoteEl) {
      setupNoteEl.textContent = `Print ₹${cost.printingPerUnit} + Lab ₹${cost.labourPerUnit} + Setup ₹${cost.setupPerUnit.toFixed(2)}`;
    }

    const unitTotalEl = document.getElementById('cost-unit-total');
    if (unitTotalEl) unitTotalEl.textContent = formatInr(cost.unitCost, 2);

    const grandTotalEl = document.getElementById('cost-grand-total');
    if (grandTotalEl) grandTotalEl.textContent = formatInr(cost.totalCost, 0);

    const qtyNoteEl = document.getElementById('cost-qty-note');
    if (qtyNoteEl) qtyNoteEl.textContent = `${cost.quantity.toLocaleString('en-IN')} units (estimate)`;

    // Budget warning (FR-49, TC-15)
    const budgetBanner = document.getElementById('budget-warning-banner');
    if (budgetBanner) {
      if (cost.overBudget) {
        budgetBanner.textContent = `Budget warning: Estimated total (${formatInr(cost.totalCost, 0)}) exceeds your budget (${formatInr(cost.budget, 0)}) by ${formatInr(cost.budgetDiff, 0)}. Consider a lower-cost material or reducing padding/wastage.`;
        budgetBanner.classList.remove('d-none');
      } else {
        budgetBanner.classList.add('d-none');
      }
    }

    // Material comparison table (FR-51)
    const compareRows = compareMaterialCosts(scored, calc, cost.quantity, draft.rates, draft.product.budget);
    const tbody = document.getElementById('cost-compare-tbody');
    if (tbody) {
      tbody.innerHTML = compareRows
        .map((row) => {
          const isCurrent = row.materialId === selected.id;
          return `
            <tr class="${isCurrent ? 'table-success' : ''}">
              <td>
                <strong>${escapeHtml(row.materialName)}</strong>
                ${!row.meetsStrength ? '<span class="badge-sp-warning ms-1">Weak</span>' : ''}
              </td>
              <td class="text-end">₹${row.ratePerSqm}</td>
              <td class="text-end">${row.ecoScore}</td>
              <td class="text-end">${formatInr(row.unitCost, 2)}</td>
              <td class="text-end fw-semibold">${formatInr(row.totalCost, 0)}</td>
              <td class="text-end">
                ${isCurrent
                  ? '<span class="badge-sp-green">Active</span>'
                  : `<button type="button" class="btn btn-outline-success btn-sm py-0" data-switch-material="${escapeHtml(row.materialId)}">Use</button>`
                }
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-switch-material]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.selectedMaterialId = btn.dataset.switchMaterial;
          saveDraft(draft);
          renderMaterials();
          renderCostAndEco();
          showToast('Switched material and recalculated estimate.', 'info');
        });
      });
    }

    // Eco Report (FR-52 to FR-56)
    const eco = calculateEcoReport({
      selectedMaterial: selected,
      scoredMaterials: scored,
      sizeCalc: calc,
      quantity: cost.quantity,
      printingPerUnit: draft.rates.printingPerUnit,
    });

    const ecoScoreEl = document.getElementById('eco-score-value');
    if (ecoScoreEl) ecoScoreEl.textContent = `${eco.finalScore}/100`;

    const ecoLabelEl = document.getElementById('eco-score-label');
    if (ecoLabelEl) ecoLabelEl.textContent = eco.label;

    const ecoFormulaEl = document.getElementById('eco-formula-text');
    if (ecoFormulaEl) ecoFormulaEl.textContent = eco.formulaExplanation;

    const ecoSavedEl = document.getElementById('eco-material-saved');
    if (ecoSavedEl) {
      if (eco.totalSavedSqm >= 0) {
        ecoSavedEl.textContent = `${eco.totalSavedSqm.toFixed(2)} m² saved (${eco.savedPerUnitSqm.toFixed(4)} m²/unit)`;
      } else {
        ecoSavedEl.textContent = `${Math.abs(eco.totalSavedSqm).toFixed(2)} m² above 3 cm baseline`;
      }
    }

    const ecoAltEl = document.getElementById('eco-greener-alt');
    if (ecoAltEl) {
      if (eco.greenerAlternatives.length > 0) {
        const alt = eco.greenerAlternatives[0];
        ecoAltEl.textContent = `${alt.name} (Eco ${alt.ecoScore}/100)`;
      } else {
        ecoAltEl.textContent = 'You already picked the greenest suitable option!';
      }
    }

    const tipsList = document.getElementById('eco-tips-list');
    if (tipsList) {
      tipsList.textContent = '';
      eco.tips.forEach((tip) => {
        const li = document.createElement('li');
        li.textContent = tip;
        tipsList.appendChild(li);
      });
    }

    const disclaimerEl = document.getElementById('eco-disclaimer');
    if (disclaimerEl) disclaimerEl.textContent = eco.disclaimer;
  }

  function renderAllDerivedViews() {
    renderMaterials();
    renderSizeCalculator();
    renderCostAndEco();
  }

  function renderAiConcepts() {
    const emptyEl = document.getElementById('ai-empty-state');
    const gridEl = document.getElementById('ai-concepts-grid');
    const badgeEl = document.getElementById('ai-source-badge');
    const noticeEl = document.getElementById('ai-notice-banner');
    const btnEl = document.getElementById('btn-generate-ai');

    if (!emptyEl || !gridEl) return;

    const concepts = Array.isArray(draft.ai?.concepts) ? draft.ai.concepts : [];
    if (concepts.length === 0) {
      emptyEl.classList.remove('d-none');
      gridEl.classList.add('d-none');
      badgeEl?.classList.add('d-none');
      noticeEl?.classList.add('d-none');
      if (btnEl) btnEl.textContent = 'Generate 3 Concepts';
      return;
    }

    emptyEl.classList.add('d-none');
    gridEl.classList.remove('d-none');
    if (btnEl) btnEl.textContent = 'Regenerate Concepts';

    if (badgeEl) {
      badgeEl.classList.remove('d-none');
      badgeEl.textContent = draft.ai.source === 'ai' ? 'AI-generated' : 'Rule-based fallback';
    }

    if (noticeEl) {
      if (draft.ai.notice) {
        noticeEl.textContent = draft.ai.notice;
        noticeEl.classList.remove('d-none');
      } else {
        noticeEl.classList.add('d-none');
      }
    }

    gridEl.innerHTML = concepts
      .map((c, idx) => {
        const isSelected = draft.ai.selectedIndex === idx;
        const swatches = (c.colours || [])
          .map(
            (hex) => `
              <span class="d-inline-flex align-items-center gap-1 small border rounded-pill px-2 py-1 bg-white">
                <span style="width:14px;height:14px;border-radius:50%;background:${escapeHtml(hex)};border:1px solid rgba(0,0,0,0.15);display:inline-block;"></span>
                <code>${escapeHtml(hex)}</code>
              </span>`
          )
          .join('');

        return `
          <div class="col-md-4">
            <div class="p-3 rounded-3 bg-white h-100 d-flex flex-column ${isSelected ? 'border-success border-2 shadow-sm' : 'border'}">
              <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                <h3 class="h6 mb-0">${escapeHtml(c.name)}</h3>
                ${isSelected ? '<span class="badge-sp-green">Applied</span>' : ''}
              </div>
              <p class="small fw-medium text-primary mb-2">“${escapeHtml(c.tagline)}”</p>
              <div class="d-flex flex-wrap gap-1 mb-2">${swatches}</div>
              <p class="small text-muted flex-grow-1 mb-3">${escapeHtml(c.layout)}</p>
              <button type="button" class="btn btn-sm ${isSelected ? 'btn-sp-primary' : 'btn-sp-outline'} w-100" data-apply-concept="${idx}">
                ${isSelected ? 'Applied to 3D Preview' : 'Apply to 3D Preview'}
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    gridEl.querySelectorAll('[data-apply-concept]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.applyConcept);
        const chosen = draft.ai.concepts[idx];
        if (!chosen) return;
        draft.ai.selectedIndex = idx;
        draft.preview.color = chosen.colours?.[0] || draft.preview.color;
        draft.preview.title = draft.product?.name || draft.preview.title;
        draft.preview.tagline = chosen.tagline || draft.preview.tagline;
        saveDraft(draft);
        renderAiConcepts();
        showToast(`Applied "${chosen.name}" to your 3D preview.`, 'success');
      });
    });
  }

  async function render3DPreview() {
    if (!previewController || !draft.product) return;
    const calc = getCurrentSizeCalc();
    if (!calc) return;

    const unit = draft.displayUnit === 'in' ? 'in' : 'cm';
    const dimsLabel = document.getElementById('preview3d-dims-label');
    if (dimsLabel) {
      dimsLabel.textContent = `${draft.product.name} (${formatLength(calc.box.length, unit)} × ${formatLength(calc.box.width, unit)} × ${formatLength(calc.box.height, unit)})`;
    }

    const title = draft.preview.title || draft.product.name;
    const color = draft.preview.color || draft.product.brandColor || '#C8A57A';
    const tagline = draft.preview.tagline ?? 'Protected & Eco-Friendly';

    if (previewColorInput) previewColorInput.value = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#C8A57A';
    if (previewColorHex) previewColorHex.value = color.toUpperCase();
    if (previewTitleInput && document.activeElement !== previewTitleInput) previewTitleInput.value = title;
    if (previewTaglineInput && document.activeElement !== previewTaglineInput) previewTaglineInput.value = tagline;
    if (previewLogoRemove) previewLogoRemove.classList.toggle('d-none', !draft.preview.logoDataUrl);

    await previewController.init();
    await previewController.update({
      box: calc.box,
      color,
      title,
      tagline,
      logoDataUrl: draft.preview.logoDataUrl,
    });
  }

  function validateStep1AndPersist(showErrors = true) {
    const res = validateProductInput(readProductForm());
    if (!res.valid) {
      if (showErrors) showFieldErrors(res.errors);
      return false;
    }
    clearFieldErrors();

    const prevFragility = draft.product?.fragility;
    draft.product = res.data;
    if (prevFragility !== res.data.fragility || draft.paddingCm === null) {
      draft.paddingCm = getDefaultPadding(res.data.fragility);
    }
    saveDraft(draft);
    renderAllDerivedViews();
    return true;
  }

  function goToStep(targetStep) {
    const step = Math.max(1, Math.min(totalSteps, targetStep));

    if (step > 1 && (currentStep === 1 || !draft.product)) {
      if (!validateStep1AndPersist(true)) {
        showToast('Please complete the required product details first.', 'warning');
        return;
      }
    }

    currentStep = step;
    draft.lastStep = currentStep;
    if (draft.product) saveDraft(draft);

    stepBtns.forEach((btn) => {
      const btnStep = Number(btn.dataset.step);
      btn.classList.toggle('active', btnStep === currentStep);
      btn.classList.toggle('completed', btnStep < currentStep);
      if (btnStep === currentStep) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });

    panels.forEach((panel) => {
      panel.classList.toggle('d-none', Number(panel.dataset.stepPanel) !== currentStep);
    });

    if (currentStep === 2) renderMaterials();
    if (currentStep === 3) renderSizeCalculator();
    if (currentStep === 4) renderAiConcepts();
    if (currentStep === 5) render3DPreview();
    if (currentStep === 6) renderCostAndEco();

    if (prevBtn) prevBtn.disabled = currentStep === 1;
    if (nextBtn) {
      nextBtn.textContent = currentStep === totalSteps ? 'Save Project' : 'Next step →';
    }
    if (label) label.textContent = `Step ${currentStep} of ${totalSteps}`;
  }

  // Step 1 submit -> advance to Step 2 (Material Selection)
  productForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (validateStep1AndPersist(true)) {
      showToast('Product details validated and draft saved.', 'success');
      goToStep(2);
    }
  });

  // Clear inline errors while typing
  for (const [key, id] of Object.entries(FIELD_IDS)) {
    const el = document.getElementById(id);
    el?.addEventListener('input', () => {
      el.classList.remove('is-invalid');
      const errEl = document.getElementById(`err-${key}`);
      if (errEl) errEl.textContent = '';
    });
  }

  // Honey Jar sample loader (SRS Section 6.4 worked example)
  document.getElementById('load-sample-btn')?.addEventListener('click', () => {
    const sample = {
      name: 'Honey Jar',
      category: 'food',
      length: 20,
      width: 12,
      height: 8,
      weight: 450,
      fragility: 'high',
      quantity: 500,
      budget: 12000,
      brandColor: '#137A45',
    };
    fillProductForm(sample);
    draft.paddingCm = getDefaultPadding('high');
    draft.glueFlapCm = 3;
    draft.wastagePct = 10;
    draft.selectedMaterialId = 'corrugated';
    draft.customMaterialRates = {};
    draft.rates = { printingPerUnit: 4, labourPerUnit: 3, setupCost: 1500 };
    if (glueInput) glueInput.value = '3';
    if (wastageInput) wastageInput.value = '10';
    if (ratePrintingInput) ratePrintingInput.value = '4';
    if (rateLabourInput) rateLabourInput.value = '3';
    if (rateSetupInput) rateSetupInput.value = '1500';
    validateStep1AndPersist(true);
    showToast('Loaded Honey Jar example (20×12×8 cm, high fragility, 500 units).', 'info');
  });

  // Clear draft
  document.getElementById('clear-draft-btn')?.addEventListener('click', () => {
    productForm?.reset();
    clearFieldErrors();
    localStorage.removeItem(DRAFT_KEY);
    draft = createEmptyDraft();
    const badge = document.getElementById('draft-status-badge');
    const savedTime = document.getElementById('draft-saved-time');
    if (badge) badge.textContent = 'Draft cleared';
    if (savedTime) savedTime.textContent = '';
    showToast('Form and local draft cleared.', 'info');
  });

  // Size calculator live controls
  const updatePadding = (val) => {
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return;
    draft.paddingCm = Math.min(20, num);
    saveDraft(draft);
    renderSizeCalculator();
    renderCostAndEco();
  };
  padRange?.addEventListener('input', (e) => updatePadding(e.target.value));
  padInput?.addEventListener('input', (e) => updatePadding(e.target.value));

  resetPadBtn?.addEventListener('click', () => {
    if (!draft.product) return;
    draft.paddingCm = getDefaultPadding(draft.product.fragility);
    saveDraft(draft);
    renderSizeCalculator();
    renderCostAndEco();
    showToast('Padding reset to fragility default.', 'info');
  });

  glueInput?.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    if (!Number.isFinite(num) || num < 0) return;
    draft.glueFlapCm = Math.min(15, num);
    saveDraft(draft);
    renderSizeCalculator();
    renderCostAndEco();
  });

  wastageInput?.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    if (!Number.isFinite(num) || num < 0) return;
    draft.wastagePct = Math.min(50, num);
    saveDraft(draft);
    renderSizeCalculator();
    renderCostAndEco();
  });

  unitCmRadio?.addEventListener('change', () => {
    draft.displayUnit = 'cm';
    saveDraft(draft);
    renderSizeCalculator();
  });
  unitInRadio?.addEventListener('change', () => {
    draft.displayUnit = 'in';
    saveDraft(draft);
    renderSizeCalculator();
  });

  // Editable cost rates live listeners (FR-48)
  rateMaterialInput?.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    if (!Number.isFinite(num) || num < 0 || !draft.selectedMaterialId) return;
    draft.customMaterialRates[draft.selectedMaterialId] = num;
    saveDraft(draft);
    renderMaterials();
    renderCostAndEco();
  });

  ratePrintingInput?.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    if (!Number.isFinite(num) || num < 0) return;
    draft.rates.printingPerUnit = num;
    saveDraft(draft);
    renderCostAndEco();
  });

  rateLabourInput?.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    if (!Number.isFinite(num) || num < 0) return;
    draft.rates.labourPerUnit = num;
    saveDraft(draft);
    renderCostAndEco();
  });

  rateSetupInput?.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    if (!Number.isFinite(num) || num < 0) return;
    draft.rates.setupCost = num;
    saveDraft(draft);
    renderCostAndEco();
  });

  // AI Design Concepts generation (FR-32 to FR-36)
  document.getElementById('btn-generate-ai')?.addEventListener('click', async () => {
    if (!draft.product) {
      showToast('Please complete Step 1 product details first.', 'warning');
      goToStep(1);
      return;
    }
    const calc = getCurrentSizeCalc();
    const loadingEl = document.getElementById('ai-loading-state');
    const emptyEl = document.getElementById('ai-empty-state');
    const gridEl = document.getElementById('ai-concepts-grid');
    const genBtn = document.getElementById('btn-generate-ai');

    loadingEl?.classList.remove('d-none');
    emptyEl?.classList.add('d-none');
    gridEl?.classList.add('d-none');
    if (genBtn) genBtn.disabled = true;

    const result = await fetchDesignConcepts(draft.product, calc?.box, draft.selectedMaterialId);
    draft.ai = {
      concepts: result.concepts,
      source: result.source,
      notice: result.notice,
      selectedIndex: null,
    };
    saveDraft(draft);

    loadingEl?.classList.add('d-none');
    if (genBtn) genBtn.disabled = false;
    renderAiConcepts();

    if (result.source === 'ai') {
      showToast('Generated 3 AI design concepts!', 'success');
    } else {
      showToast('AI unavailable — showing rule-based suggestions.', 'warning');
    }
  });

  // Export actions (FR-61 to FR-64)
  document.getElementById('btn-export-png')?.addEventListener('click', () => {
    if (!draft.product) {
      showToast('Complete Step 1 before downloading.', 'warning');
      return;
    }
    const dataUrl = previewController?.capturePngDataUrl() || null;
    const res = downloadPngPreview(dataUrl, draft.product.name);
    if (res.ok) showToast(`Downloaded ${res.filename}`, 'success');
    else showToast(res.error, 'warning');
  });

  document.getElementById('btn-export-svg')?.addEventListener('click', () => {
    const calc = getCurrentSizeCalc();
    if (!draft.product || !calc) {
      showToast('Complete Step 1 before downloading.', 'warning');
      return;
    }
    const svg = buildDielineSvg(calc, draft.displayUnit === 'in' ? 'in' : 'cm');
    const res = downloadDielineSvg(svg, draft.product.name);
    if (res.ok) showToast(`Downloaded ${res.filename}`, 'success');
    else showToast(res.error, 'error');
  });

  document.getElementById('btn-export-pdf')?.addEventListener('click', async () => {
    const calc = getCurrentSizeCalc();
    const { scored, selected } = getScoredAndSelected();
    if (!draft.product || !calc || !selected) {
      showToast('Complete Step 1 before exporting the PDF report.', 'warning');
      return;
    }
    const btn = document.getElementById('btn-export-pdf');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Generating PDF...';
    }
    const cost = estimateCost({
      materialAreaSqm: calc.materialAreaSqm,
      ratePerSqm: selected.ratePerSqm,
      quantity: draft.product.quantity,
      printingPerUnit: draft.rates.printingPerUnit,
      labourPerUnit: draft.rates.labourPerUnit,
      setupCost: draft.rates.setupCost,
      budget: draft.product.budget,
    });
    const eco = calculateEcoReport({
      selectedMaterial: selected,
      scoredMaterials: scored,
      sizeCalc: calc,
      quantity: draft.product.quantity,
      printingPerUnit: draft.rates.printingPerUnit,
    });
    const previewDataUrl = previewController?.capturePngDataUrl() || null;
    const res = await downloadProjectReportPdf({
      product: draft.product,
      sizeCalc: calc,
      material: selected,
      cost,
      eco,
      previewDataUrl,
    });
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Download PDF Report';
    }
    if (res.ok) showToast(`Downloaded ${res.filename}`, 'success');
    else showToast(res.error, 'error');
  });

  // 3D Preview controls (FR-40 to FR-44)
  document.getElementById('btn-3d-rot-left')?.addEventListener('click', () => previewController?.rotateBy(-0.45));
  document.getElementById('btn-3d-rot-right')?.addEventListener('click', () => previewController?.rotateBy(0.45));
  document.getElementById('btn-3d-zoom-in')?.addEventListener('click', () => previewController?.zoomBy(0.84));
  document.getElementById('btn-3d-zoom-out')?.addEventListener('click', () => previewController?.zoomBy(1.18));
  document.getElementById('btn-3d-reset')?.addEventListener('click', () => previewController?.resetView());

  const applyPreviewColor = (val) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(val)) return;
    draft.preview.color = val.toUpperCase();
    if (previewColorInput) previewColorInput.value = draft.preview.color;
    if (previewColorHex) previewColorHex.value = draft.preview.color;
    saveDraft(draft);
    previewController?.update({ color: draft.preview.color });
  };
  previewColorInput?.addEventListener('input', (e) => applyPreviewColor(e.target.value));
  previewColorHex?.addEventListener('input', (e) => applyPreviewColor(e.target.value.trim()));
  document.querySelectorAll('[data-color-swatch]').forEach((btn) => {
    btn.addEventListener('click', () => applyPreviewColor(btn.dataset.colorSwatch));
  });

  previewTitleInput?.addEventListener('input', (e) => {
    draft.preview.title = e.target.value;
    saveDraft(draft);
    previewController?.update({ title: draft.preview.title });
  });

  previewTaglineInput?.addEventListener('input', (e) => {
    draft.preview.tagline = e.target.value;
    saveDraft(draft);
    previewController?.update({ tagline: draft.preview.tagline });
  });

  previewLogoInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await processLogoFile(file);
    if (!res.ok) {
      previewLogoInput.classList.add('is-invalid');
      if (previewLogoError) previewLogoError.textContent = res.error;
      previewLogoInput.value = '';
      showToast(res.error, 'error');
      return;
    }
    previewLogoInput.classList.remove('is-invalid');
    if (previewLogoError) previewLogoError.textContent = '';
    draft.preview.logoDataUrl = res.dataUrl;
    saveDraft(draft);
    previewLogoRemove?.classList.remove('d-none');
    await previewController?.update({ logoDataUrl: res.dataUrl });
    showToast('Logo uploaded and applied to the 3D box.', 'success');
  });

  previewLogoRemove?.addEventListener('click', async () => {
    draft.preview.logoDataUrl = null;
    if (previewLogoInput) previewLogoInput.value = '';
    previewLogoRemove.classList.add('d-none');
    saveDraft(draft);
    await previewController?.update({ logoDataUrl: null });
    showToast('Logo removed.', 'info');
  });

  stepBtns.forEach((btn) => btn.addEventListener('click', () => goToStep(Number(btn.dataset.step))));
  prevBtn?.addEventListener('click', () => goToStep(currentStep - 1));
  nextBtn?.addEventListener('click', () => {
    if (currentStep < totalSteps) {
      goToStep(currentStep + 1);
      return;
    }
    if (!draft.product) {
      showToast('Complete Step 1 before saving your project.', 'warning');
      goToStep(1);
      return;
    }
    const calc = getCurrentSizeCalc();
    const { scored, selected } = getScoredAndSelected();
    const cost = selected && calc
      ? estimateCost({
          materialAreaSqm: calc.materialAreaSqm,
          ratePerSqm: selected.ratePerSqm,
          quantity: draft.product.quantity,
          printingPerUnit: draft.rates.printingPerUnit,
          labourPerUnit: draft.rates.labourPerUnit,
          setupCost: draft.rates.setupCost,
          budget: draft.product.budget,
        })
      : null;
    const eco = selected && calc
      ? calculateEcoReport({
          selectedMaterial: selected,
          scoredMaterials: scored,
          sizeCalc: calc,
          quantity: draft.product.quantity,
          printingPerUnit: draft.rates.printingPerUnit,
        })
      : null;

    const user = getCurrentUser();
    const res = saveProject({
      ...draft,
      userId: user?.userId || 'demo',
      name: draft.product.name,
      materialName: selected?.name || 'Corrugated cardboard',
      estimate: {
        boxSize: calc?.box || null,
        sheetSize: calc?.sheet || null,
        materialAreaSqm: calc?.materialAreaSqm || 0,
        unitCost: cost?.unitCost || 0,
        totalCost: cost?.totalCost || 0,
        ecoScore: eco?.finalScore || 0,
        materialSavedSqm: eco ? Math.max(0, eco.totalSavedSqm) : 0,
      },
      status: 'saved',
      lastStep: 6,
    });

    if (!res.ok) {
      showToast(res.error, 'error');
      return;
    }
    draft.projectId = res.project.projectId;
    saveDraft(draft);
    showToast(`Saved "${res.project.name}" to your designs!`, 'success');
    setTimeout(() => {
      window.location.href = 'saved.html';
    }, 650);
  });

  if (draft.product) {
    renderAllDerivedViews();
  }
}

function initAuthPage() {
  const loginForm = document.getElementById('login-form');
  const signupForm = document.getElementById('signup-form');

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('login-form-alert');
    alertEl?.classList.add('d-none');

    const email = document.getElementById('login-email')?.value || '';
    const password = document.getElementById('login-password')?.value || '';
    const res = await loginUser({ email, password });
    if (!res.ok) {
      if (alertEl) {
        alertEl.textContent = res.error;
        alertEl.classList.remove('d-none');
      }
      return;
    }
    showToast(`Welcome back, ${res.user.name}!`, 'success');
    setTimeout(() => {
      window.location.href = 'dashboard.html';
    }, 500);
  });

  signupForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('signup-form-alert');
    alertEl?.classList.add('d-none');

    const name = document.getElementById('signup-name')?.value || '';
    const email = document.getElementById('signup-email')?.value || '';
    const password = document.getElementById('signup-password')?.value || '';
    const res = await registerUser({ name, email, password });
    if (!res.ok) {
      if (alertEl) {
        alertEl.textContent = res.error;
        alertEl.classList.remove('d-none');
      }
      return;
    }
    showToast(`Account created for ${res.user.name}!`, 'success');
    setTimeout(() => {
      window.location.href = 'dashboard.html';
    }, 500);
  });
}

function initDashboardPage() {
  const projects = listProjects();
  const totalCount = projects.length;
  const savedCount = projects.filter((p) => p.status === 'saved').length;
  const totalSavedSqm = projects.reduce((sum, p) => sum + (Number(p.estimate?.materialSavedSqm) || 0), 0);
  const totalCost = projects.reduce((sum, p) => sum + (Number(p.estimate?.totalCost) || 0), 0);

  const elTotal = document.getElementById('stat-total-projects');
  const elSaved = document.getElementById('stat-saved-designs');
  const elMat = document.getElementById('stat-material-saved');
  const elCost = document.getElementById('stat-total-cost');

  if (elTotal) elTotal.textContent = String(totalCount);
  if (elSaved) elSaved.textContent = String(savedCount);
  if (elMat) elMat.textContent = `${totalSavedSqm.toFixed(2)} m²`;
  if (elCost) elCost.textContent = formatInr(totalCost, 0);

  const emptyEl = document.getElementById('dashboard-empty-state');
  const listEl = document.getElementById('dashboard-recent-list');
  if (!listEl || !emptyEl) return;

  if (projects.length === 0) {
    emptyEl.classList.remove('d-none');
    listEl.classList.add('d-none');
    return;
  }

  emptyEl.classList.add('d-none');
  listEl.classList.remove('d-none');
  const recent = projects.slice(0, 5);
  listEl.innerHTML = `
    <div class="table-responsive">
      <table class="table table-hover align-middle mb-0">
        <thead class="table-light">
          <tr>
            <th>Project</th>
            <th>Material</th>
            <th class="text-end">Eco</th>
            <th class="text-end">Est. Total</th>
            <th class="text-end">Updated</th>
            <th class="text-end">Action</th>
          </tr>
        </thead>
        <tbody>
          ${recent.map((p) => {
            const dateStr = p.updatedAt ? new Date(p.updatedAt).toLocaleDateString('en-IN') : '—';
            return `
              <tr>
                <td><strong>${escapeHtml(p.name || p.product?.name || 'Untitled')}</strong></td>
                <td>${escapeHtml(p.materialName || '—')}</td>
                <td class="text-end">${p.estimate?.ecoScore ?? '—'}</td>
                <td class="text-end">${formatInr(p.estimate?.totalCost || 0, 0)}</td>
                <td class="text-end small text-muted">${escapeHtml(dateStr)}</td>
                <td class="text-end"><a class="btn btn-sp-outline btn-sm py-0" href="wizard.html?project=${encodeURIComponent(p.projectId)}">Open</a></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function initSavedDesignsPage() {
  const searchInput = document.getElementById('saved-search');
  const catFilter = document.getElementById('saved-filter-category');
  const matFilter = document.getElementById('saved-filter-material');
  const emptyEl = document.getElementById('saved-empty-state');
  const gridEl = document.getElementById('saved-grid');

  function render() {
    if (!gridEl || !emptyEl) return;
    const q = (searchInput?.value || '').trim().toLowerCase();
    const cat = catFilter?.value || 'all';
    const mat = matFilter?.value || 'all';

    const filtered = listProjects().filter((p) => {
      const nameMatch = !q || String(p.name || p.product?.name || '').toLowerCase().includes(q);
      const catMatch = cat === 'all' || p.product?.category === cat;
      const matMatch = mat === 'all' || p.selectedMaterialId === mat;
      return nameMatch && catMatch && matMatch;
    });

    if (filtered.length === 0) {
      emptyEl.classList.remove('d-none');
      gridEl.classList.add('d-none');
      return;
    }

    emptyEl.classList.add('d-none');
    gridEl.classList.remove('d-none');

    gridEl.innerHTML = filtered.map((p) => {
      const b = p.estimate?.boxSize;
      const dimText = b ? `${b.length} × ${b.width} × ${b.height} cm` : '—';
      return `
        <div class="col-md-6 col-xl-4">
          <div class="sp-card h-100 d-flex flex-column">
            <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
              <h2 class="h6 mb-0">${escapeHtml(p.name || p.product?.name || 'Untitled')}</h2>
              <span class="badge-sp-green">Eco ${p.estimate?.ecoScore ?? '—'}</span>
            </div>
            <div class="small text-muted mb-2">${escapeHtml(p.materialName || '—')} · ${escapeHtml(dimText)}</div>
            <div class="fw-semibold font-heading text-primary mb-3">
              ${formatInr(p.estimate?.totalCost || 0, 0)} <span class="small fw-normal text-muted">(est. total)</span>
            </div>
            <div class="mt-auto d-flex flex-wrap gap-2">
              <a class="btn btn-sp-primary btn-sm" href="wizard.html?project=${encodeURIComponent(p.projectId)}">Edit</a>
              <button type="button" class="btn btn-sp-outline btn-sm" data-dup-id="${escapeHtml(p.projectId)}">Duplicate</button>
              <button type="button" class="btn btn-outline-danger btn-sm ms-auto" data-del-id="${escapeHtml(p.projectId)}" data-del-name="${escapeHtml(p.name || 'this project')}">Delete</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    gridEl.querySelectorAll('[data-dup-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = duplicateProject(btn.dataset.dupId);
        if (res.ok) {
          showToast('Created an independent copy.', 'success');
          render();
        } else {
          showToast(res.error, 'error');
        }
      });
    });

    gridEl.querySelectorAll('[data-del-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ok = window.confirm(`Delete "${btn.dataset.delName}"? This cannot be undone.`);
        if (!ok) return;
        const res = deleteProject(btn.dataset.delId);
        if (res.ok) {
          showToast('Project deleted.', 'info');
          render();
        } else {
          showToast(res.error, 'error');
        }
      });
    });
  }

  searchInput?.addEventListener('input', render);
  catFilter?.addEventListener('change', render);
  matFilter?.addEventListener('change', render);
  render();
}

function initSettingsPage() {
  const settings = getSettings();
  const nameIn = document.getElementById('profile-name');
  const bizIn = document.getElementById('profile-business');
  const unitIn = document.getElementById('default-unit');
  const wasteIn = document.getElementById('default-wastage');
  const printIn = document.getElementById('default-printing');
  const labourIn = document.getElementById('default-labour');

  if (nameIn) nameIn.value = settings.displayName;
  if (bizIn) bizIn.value = settings.businessName;
  if (unitIn) unitIn.value = settings.defaultUnit;
  if (wasteIn) wasteIn.value = settings.wastagePct;
  if (printIn) printIn.value = settings.printingPerUnit;
  if (labourIn) labourIn.value = settings.labourPerUnit;

  document.getElementById('settings-profile-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const res = saveSettings({
      displayName: (nameIn?.value || 'Demo User').trim(),
      businessName: (bizIn?.value || '').trim(),
    });
    showToast(res.ok ? 'Profile saved.' : res.error, res.ok ? 'success' : 'error');
  });

  document.getElementById('settings-rates-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const res = saveSettings({
      defaultUnit: unitIn?.value || 'cm',
      wastagePct: Math.max(0, Number(wasteIn?.value) || 0),
      printingPerUnit: Math.max(0, Number(printIn?.value) || 0),
      labourPerUnit: Math.max(0, Number(labourIn?.value) || 0),
    });
    showToast(res.ok ? 'Default units and rates saved.' : res.error, res.ok ? 'success' : 'error');
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const json = exportAllDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-pack-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON downloaded.', 'success');
  });

  document.getElementById('input-import-json')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importDataJson(String(reader.result || ''));
      if (res.ok) {
        showToast(`Imported ${res.count} project(s).`, 'success');
      } else {
        showToast(res.error, 'error');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-clear-all-data')?.addEventListener('click', () => {
    const ok = window.confirm('Clear all saved Smart Pack AI projects and settings from this browser?');
    if (!ok) return;
    clearAllData();
    showToast('All local project data cleared.', 'info');
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page || '';
  if (['dashboard', 'wizard', 'saved', 'settings'].includes(page)) {
    renderSidebar(page);
  }
  if (page === 'wizard') initWizard();
  if (page === 'auth') initAuthPage();
  if (page === 'dashboard') initDashboardPage();
  if (page === 'saved') initSavedDesignsPage();
  if (page === 'settings') initSettingsPage();
});
