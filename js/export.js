/**
 * Smart Pack AI – Download & Export Module (Phase 7)
 * Implements SRS Section 5.11 (FR-61 to FR-64):
 *   - PNG preview snapshot download
 *   - SVG flat dieline download
 *   - PDF project report download (via jsPDF CDN loaded on demand)
 */

const JSPDF_CDN = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js';

/**
 * Build a safe download filename including project name and ISO date (FR-64).
 */
export function makeExportFilename(projectName, extension) {
  const safeBase = String(projectName || 'smart-pack-project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'smart-pack-project';
  const dateStr = new Date().toISOString().slice(0, 10);
  const ext = String(extension || 'txt').replace(/[^a-z0-9]/gi, '').toLowerCase();
  return `${safeBase}-${dateStr}.${ext}`;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Download the 3D preview canvas as a PNG image (FR-61).
 */
export function downloadPngPreview(dataUrl, projectName) {
  if (!dataUrl || !String(dataUrl).startsWith('data:image/png;base64,')) {
    return { ok: false, error: 'Open Step 5 (3D Preview) first so a snapshot can be captured.' };
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = makeExportFilename(projectName, 'png');
  document.body.appendChild(a);
  a.click();
  a.remove();
  return { ok: true, filename: a.download };
}

/**
 * Download the labelled RSC flat dieline as an SVG file (FR-62).
 */
export function downloadDielineSvg(svgMarkup, projectName) {
  if (!svgMarkup || !String(svgMarkup).includes('<svg')) {
    return { ok: false, error: 'Dieline SVG is not ready yet. Complete Step 1 first.' };
  }
  const fullSvg = `<?xml version="1.0" encoding="UTF-8"?>\n${svgMarkup}`;
  const blob = new Blob([fullSvg], { type: 'image/svg+xml;charset=utf-8' });
  const filename = makeExportFilename(projectName, 'svg');
  triggerBlobDownload(blob, filename);
  return { ok: true, filename };
}

function loadJsPdf() {
  return new Promise((resolve, reject) => {
    if (window.jspdf?.jsPDF) {
      resolve(window.jspdf.jsPDF);
      return;
    }
    const existing = document.querySelector('script[data-jspdf-loader]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.jspdf?.jsPDF));
      existing.addEventListener('error', () => reject(new Error('Could not load PDF library.')));
      return;
    }
    const script = document.createElement('script');
    script.src = JSPDF_CDN;
    script.async = true;
    script.dataset.jspdfLoader = '1';
    script.onload = () => {
      if (window.jspdf?.jsPDF) resolve(window.jspdf.jsPDF);
      else reject(new Error('jsPDF loaded without exposing constructor.'));
    };
    script.onerror = () => reject(new Error('Could not load PDF library. Check your internet connection.'));
    document.head.appendChild(script);
  });
}

/**
 * Format currency safely for built-in PDF Helvetica font (which lacks the ₹ glyph).
 */
function pdfInr(amount, decimals = 2) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return 'Rs. 0.00';
  return `Rs. ${value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/**
 * Generate and download a structured PDF project report (FR-63, TC-18).
 */
export async function downloadProjectReportPdf({
  product,
  sizeCalc,
  material,
  cost,
  eco,
  previewDataUrl = null,
}) {
  if (!product || !sizeCalc || !material || !cost || !eco) {
    return { ok: false, error: 'Complete product details before exporting the PDF report.' };
  }

  let jsPDF;
  try {
    jsPDF = await loadJsPdf();
  } catch (err) {
    return { ok: false, error: err.message || 'PDF export failed. Please retry.' };
  }

  try {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const left = 16;
    const width = 178;
    let y = 18;

    // Header band
    doc.setFillColor(19, 122, 69); // #137A45
    doc.rect(0, 0, 210, 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('Smart Pack AI - Packaging Report', left, 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')} | Version 1.0 | Values are estimates`, left, 20);

    doc.setTextColor(20, 37, 29);
    y = 36;

    const section = (title) => {
      doc.setFillColor(232, 245, 238);
      doc.rect(left, y - 4.5, width, 7.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(19, 122, 69);
      doc.text(title, left + 2.5, y + 0.5);
      doc.setTextColor(20, 37, 29);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      y += 9;
    };

    const row = (label, value) => {
      doc.setFont('helvetica', 'bold');
      doc.text(`${label}:`, left + 2, y);
      doc.setFont('helvetica', 'normal');
      const lines = doc.splitTextToSize(String(value), 122);
      doc.text(lines, left + 54, y);
      y += Math.max(6, lines.length * 5.2);
    };

    section('1. Product Details');
    row('Product Name', product.name);
    row('Category', product.category);
    row('Product Size (cm)', `${product.length} x ${product.width} x ${product.height} cm`);
    row('Weight', `${product.weight} g`);
    row('Fragility', product.fragility);
    row('Quantity', `${product.quantity.toLocaleString('en-IN')} units`);
    if (product.budget !== null && product.budget !== undefined) {
      row('Target Budget', pdfInr(product.budget, 0));
    }
    y += 3;

    section('2. Box Size & RSC Flat-Sheet Dimensions');
    row('Padding per Side', `${sizeCalc.paddingCm} cm (default ${sizeCalc.defaultPaddingCm} cm)`);
    row('Inner Box (L x W x H)', `${sizeCalc.box.length} x ${sizeCalc.box.width} x ${sizeCalc.box.height} cm`);
    row('Flat Sheet (L x W)', `${sizeCalc.sheet.length} x ${sizeCalc.sheet.width} cm (glue flap ${sizeCalc.glueFlapCm} cm)`);
    row('Net Sheet Area', `${sizeCalc.areaSqm.toFixed(4)} m2`);
    row('Area with Wastage', `${sizeCalc.materialAreaSqm.toFixed(4)} m2 (+${sizeCalc.wastagePct}%)`);
    row('Empty Space Inside', `${sizeCalc.emptySpacePct.toFixed(1)}%`);
    y += 3;

    section('3. Selected Material');
    row('Material', material.name);
    row('Strength', `${material.strength} / 5 (min required: ${material.minStrengthRequired}/5)`);
    row('Rate (Editable)', `${pdfInr(material.ratePerSqm, 0)} per m2`);
    row('Reason', material.explanation || 'Selected by user.');
    y += 3;

    section('4. Cost Estimate (INR - Estimate Only)');
    row('Material / unit', pdfInr(cost.materialPerUnit, 2));
    row('Printing / unit', pdfInr(cost.printingPerUnit, 2));
    row('Labour / unit', pdfInr(cost.labourPerUnit, 2));
    row('Setup / unit', `${pdfInr(cost.setupPerUnit, 2)} (total setup ${pdfInr(cost.setupCost, 0)})`);
    row('Estimated Unit Cost', pdfInr(cost.unitCost, 2));
    row('Estimated Total Cost', `${pdfInr(cost.totalCost, 0)} for ${cost.quantity.toLocaleString('en-IN')} units`);
    if (cost.overBudget) {
      row('Budget Notice', `EXCEEDS budget by ${pdfInr(cost.budgetDiff, 0)}`);
    }
    y += 3;

    section('5. Eco Score & Sustainability Guidance');
    row('Eco Score', `${eco.finalScore} / 100 (${eco.label})`);
    row('Calculation', eco.formulaExplanation);
    row('Material Saved', eco.totalSavedSqm >= 0
      ? `${eco.totalSavedSqm.toFixed(2)} m2 saved vs. 3 cm padded baseline`
      : `${Math.abs(eco.totalSavedSqm).toFixed(2)} m2 above 3 cm padded baseline`);
    if (eco.tips?.length) {
      row('Recycling Tip', eco.tips[0]);
    }
    y += 3;

    // Embed 3D snapshot if available
    if (previewDataUrl && String(previewDataUrl).startsWith('data:image/png;base64,')) {
      if (y > 205) {
        doc.addPage();
        y = 18;
      }
      section('6. 3D Box Preview Snapshot');
      doc.addImage(previewDataUrl, 'PNG', left + 26, y, 126, 74);
      y += 78;
    }

    // Footer disclaimer
    doc.setFontSize(8.5);
    doc.setTextColor(74, 96, 85);
    doc.text(
      'Disclaimer: Dimensions treat box sizes as internal measurements; confirm final dieline with a manufacturer. Costs are estimates and eco scores are guidance only.',
      left,
      286,
      { maxWidth: width }
    );

    const filename = makeExportFilename(product.name, 'pdf');
    doc.save(filename);
    return { ok: true, filename };
  } catch {
    return { ok: false, error: 'Failed to generate PDF report. Please retry.' };
  }
}
