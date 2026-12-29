/**
 * Smart Pack AI – Serverless AI Design Proxy (Vercel / Netlify Compatible)
 * Endpoint: POST /api/design
 *
 * Security rules (SRS SEC-01, SEC-06, SEC-07):
 *   - Store provider API key ONLY in server environment variable `AI_API_KEY`.
 *   - Never expose secrets in front-end code.
 *   - Limit request size and rate per IP.
 *   - Forward only essential packaging attributes (no user email/account data).
 */

const MAX_BODY_BYTES = 4096;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 15;
const ipHits = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const entry = ipHits.get(ip) || { count: 0, start: now };
  if (now - entry.start > RATE_LIMIT_WINDOW_MS) {
    ipHits.set(ip, { count: 1, start: now });
    return false;
  }
  entry.count += 1;
  ipHits.set(ip, entry);
  return entry.count > RATE_LIMIT_MAX;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const clientIp = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  if (isRateLimited(clientIp)) {
    res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
    return;
  }

  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'AI service not configured on server (missing AI_API_KEY).' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    if (body.length > MAX_BODY_BYTES) {
      res.status(413).json({ error: 'Request payload too large.' });
      return;
    }
    try {
      body = JSON.parse(body);
    } catch {
      res.status(400).json({ error: 'Invalid JSON body.' });
      return;
    }
  }

  const serialized = JSON.stringify(body || {});
  if (serialized.length > MAX_BODY_BYTES) {
    res.status(413).json({ error: 'Request payload too large.' });
    return;
  }

  // Only pass essential non-personal fields (SEC-07)
  const productName = String(body?.productName || '').trim().slice(0, 60);
  const category = String(body?.category || 'other').trim().slice(0, 30);
  const material = String(body?.material || 'corrugated').trim().slice(0, 40);
  const brandColour = /^#[0-9a-fA-F]{6}$/.test(String(body?.brandColour || ''))
    ? body.brandColour
    : '#137A45';
  const box = {
    l: Number(body?.box?.l) || 20,
    w: Number(body?.box?.w) || 12,
    h: Number(body?.box?.h) || 8,
  };

  if (!productName) {
    res.status(400).json({ error: 'productName is required.' });
    return;
  }

  // Prompt outline from SRS Appendix B
  const prompt = [
    'You are a packaging designer.',
    'Using only the product facts below, return EXACTLY 3 packaging design concepts as valid JSON with no markdown fences.',
    'Avoid unverified health or environmental certification claims, and avoid existing brand names or trademarked logos.',
    'Schema: {"concepts":[{"name":"string","colours":["#RRGGBB","#RRGGBB"],"tagline":"string","layout":"string"}]}',
    `Product facts: name="${productName}", category="${category}", box_cm=${box.l}x${box.w}x${box.h}, material="${material}", brandColour="${brandColour}".`,
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.7,
        },
      }),
    });

    if (!upstream.ok) {
      res.status(502).json({ error: 'Upstream AI provider returned an error.' });
      return;
    }

    const data = await upstream.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawText);

    if (!parsed || !Array.isArray(parsed.concepts) || parsed.concepts.length !== 3) {
      res.status(502).json({ error: 'AI response did not match required 3-concept schema.' });
      return;
    }

    res.status(200).json({ concepts: parsed.concepts });
  } catch {
    res.status(502).json({ error: 'Failed to generate AI design concepts.' });
  }
}
