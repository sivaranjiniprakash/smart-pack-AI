/**
 * Smart Pack AI – AI Design Proxy Client & Rule-Based Fallback
 * Implements SRS Section 4.4–4.5, 5.6 (FR-32 to FR-38), NFR-03, and SEC-03.
 */

import { APP_CONFIG } from './config.js';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Validate untrusted AI JSON output strictly (FR-34, SEC-03).
 * Ensures exactly 3 concepts with valid name, hex colours, tagline, and layout.
 */
export function validateConceptsPayload(payload) {
  if (!payload || !Array.isArray(payload.concepts) || payload.concepts.length < 3) {
    return { valid: false, concepts: [] };
  }

  const cleaned = payload.concepts.slice(0, 3).map((item) => {
    const name = String(item?.name ?? '').trim().slice(0, 60);
    const tagline = String(item?.tagline ?? '').trim().slice(0, 90);
    const layout = String(item?.layout ?? '').trim().slice(0, 180);
    const rawColours = Array.isArray(item?.colours) ? item.colours : [];
    const colours = rawColours
      .map((c) => String(c ?? '').trim().toUpperCase())
      .filter((c) => HEX_RE.test(c))
      .slice(0, 4);

    return { name, colours, tagline, layout };
  });

  const allValid = cleaned.every(
    (c) => c.name.length >= 2 && c.colours.length >= 1 && c.tagline.length >= 2 && c.layout.length >= 4
  );

  return { valid: allValid, concepts: allValid ? cleaned : [] };
}

/**
 * Deterministic rule-based fallback concepts when the AI proxy is offline
 * or times out (FR-35, TC-12).
 */
export function generateRuleBasedConcepts({ productName, category, material, brandColour }) {
  const safeName = String(productName || 'Your Product').trim();
  const brand = HEX_RE.test(String(brandColour || '')) ? brandColour.toUpperCase() : '#137A45';

  const categoryTaglines = {
    food: `Fresh & thoughtfully packed ${safeName}`,
    cosmetics: `Gentle care, cleanly presented`,
    electronics: `Precision fit. Safe arrival.`,
    clothing: `Ready to wear, wrapped with care`,
    home: `Crafted for everyday living`,
    other: `Designed to protect ${safeName}`,
  };
  const catTag = categoryTaglines[String(category || '').toLowerCase()] || categoryTaglines.other;

  const isNatural = material === 'kraft' || material === 'moulded_pulp' || material === 'corrugated';

  return [
    {
      name: isNatural ? 'Natural Minimal Kraft' : 'Clean Essential',
      colours: [isNatural ? '#C8A57A' : '#FFFFFF', '#14251D', brand],
      tagline: catTag,
      layout: 'Centred front label with bold product title, thin horizontal accent rule, and minimal handling icons on the side panel.',
    },
    {
      name: 'Brand Colour Block',
      colours: [brand, '#FFFFFF', '#14251D'],
      tagline: `${safeName} — packed right, right-sized`,
      layout: 'Full-width brand colour band along the lower third, crisp white typography on top, and uncluttered back-panel care instructions.',
    },
    {
      name: 'Modern Utility Grid',
      colours: ['#1D6FD1', '#F5F9F7', '#137A45'],
      tagline: 'Protected inside. Smart outside.',
      layout: 'Asymmetric two-column front layout with specifications chip on the left, clean logo zone upper-right, and easy-recycle guide on the bottom flap.',
    },
  ];
}

/**
 * Request 3 design concepts via POST /api/design with 20s timeout (NFR-03).
 * Never throws: always returns { concepts, source: 'ai' | 'rule', notice }.
 */
export async function fetchDesignConcepts(product, box, materialId) {
  const payload = {
    productName: String(product?.name || '').trim().slice(0, 60),
    category: String(product?.category || 'other'),
    box: {
      l: Number(box?.length) || 20,
      w: Number(box?.width) || 12,
      h: Number(box?.height) || 8,
    },
    material: String(materialId || 'corrugated'),
    brandColour: String(product?.brandColor || '#137A45'),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), APP_CONFIG.aiTimeoutMs);

  try {
    const res = await fetch('/api/design', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Proxy returned HTTP ${res.status}`);
    }

    const data = await res.json();
    const check = validateConceptsPayload(data);
    if (!check.valid) {
      throw new Error('Invalid AI concept structure');
    }

    return {
      concepts: check.concepts,
      source: 'ai',
      notice: null,
    };
  } catch {
    clearTimeout(timer);
    return {
      concepts: generateRuleBasedConcepts(payload),
      source: 'rule',
      // Exact SRS Appendix A message E-05
      notice: 'AI designs are unavailable. Showing standard suggestions.',
    };
  }
}
