/**
 * Smart Pack AI – LocalStorage Repository Module
 * Implements SRS Section 5.10, 5.12, 8.3–8.5, and NFR-18 (swappable interface).
 */

import { APP_CONFIG, DEFAULT_RATES } from './config.js';

const STORAGE_FULL_MSG = 'Storage is full. Export or delete old projects.';

function safeReadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch {
    // Exact SRS Appendix A error E-06
    return { ok: false, error: STORAGE_FULL_MSG };
  }
}

function makeProjectId() {
  return `prj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * List saved projects sorted by most recently updated first.
 */
export function listProjects() {
  const items = safeReadJson(APP_CONFIG.storageKeys.projects, []);
  if (!Array.isArray(items)) return [];
  return items.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
}

export function getProjectById(projectId) {
  if (!projectId) return null;
  return listProjects().find((p) => p.projectId === projectId) || null;
}

/**
 * Create or update a project in localStorage (FR-57).
 */
export function saveProject(project) {
  const items = listProjects();
  const now = new Date().toISOString();
  const isUpdate = Boolean(project.projectId && items.some((p) => p.projectId === project.projectId));

  const record = {
    ...project,
    projectId: isUpdate ? project.projectId : makeProjectId(),
    status: project.status || 'saved',
    createdAt: isUpdate ? project.createdAt || now : now,
    updatedAt: now,
  };

  const next = isUpdate
    ? items.map((p) => (p.projectId === record.projectId ? record : p))
    : [record, ...items];

  const writeRes = safeWriteJson(APP_CONFIG.storageKeys.projects, next);
  if (!writeRes.ok) return writeRes;
  return { ok: true, project: record };
}

/**
 * Duplicate a project as an independent copy (FR-58, TC-16).
 */
export function duplicateProject(projectId) {
  const orig = getProjectById(projectId);
  if (!orig) return { ok: false, error: 'Project not found.' };

  const copy = JSON.parse(JSON.stringify(orig));
  copy.projectId = makeProjectId();
  copy.name = `${orig.name || orig.product?.name || 'Project'} (Copy)`;
  if (copy.product?.name) {
    copy.product.name = `${copy.product.name} (Copy)`.slice(0, 60);
  }
  copy.createdAt = new Date().toISOString();
  copy.updatedAt = copy.createdAt;

  const items = listProjects();
  items.unshift(copy);
  const writeRes = safeWriteJson(APP_CONFIG.storageKeys.projects, items);
  if (!writeRes.ok) return writeRes;
  return { ok: true, project: copy };
}

/**
 * Delete a project by ID (FR-59).
 */
export function deleteProject(projectId) {
  const items = listProjects();
  const next = items.filter((p) => p.projectId !== projectId);
  return safeWriteJson(APP_CONFIG.storageKeys.projects, next);
}

/**
 * Settings CRUD (FR-65, FR-66).
 */
export function getSettings() {
  const defaults = {
    displayName: 'Demo User',
    businessName: '',
    defaultUnit: APP_CONFIG.defaultUnit,
    wastagePct: DEFAULT_RATES.wastagePct,
    printingPerUnit: DEFAULT_RATES.printingPerUnit,
    labourPerUnit: DEFAULT_RATES.labourPerUnit,
  };
  const saved = safeReadJson(APP_CONFIG.storageKeys.settings, {});
  return { ...defaults, ...saved };
}

export function saveSettings(partial) {
  const merged = { ...getSettings(), ...partial };
  const writeRes = safeWriteJson(APP_CONFIG.storageKeys.settings, merged);
  if (!writeRes.ok) return writeRes;
  return { ok: true, settings: merged };
}

/**
 * Export all projects and settings as formatted JSON (FR-67).
 */
export function exportAllDataJson() {
  return JSON.stringify(
    {
      app: 'Smart Pack AI',
      version: APP_CONFIG.version,
      exportedAt: new Date().toISOString(),
      settings: getSettings(),
      projects: listProjects(),
    },
    null,
    2
  );
}

/**
 * Safely import projects and settings from a JSON string (FR-67).
 */
export function importDataJson(rawText) {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || !Array.isArray(parsed.projects)) {
      return { ok: false, error: 'Invalid backup file format. Expected a projects array.' };
    }
    // Sanitise imported entries to guard against malformed/prototype-polluting payloads
    const cleanProjects = parsed.projects
      .filter((p) => p && typeof p === 'object' && !Array.isArray(p))
      .slice(0, 200)
      .map((p) => ({
        ...p,
        projectId: typeof p.projectId === 'string' && p.projectId.trim() ? p.projectId.trim().slice(0, 64) : makeProjectId(),
        name: String(p.name || p.product?.name || 'Imported Project').slice(0, 60),
        status: p.status === 'draft' ? 'draft' : 'saved',
      }));

    const projRes = safeWriteJson(APP_CONFIG.storageKeys.projects, cleanProjects);
    if (!projRes.ok) return projRes;
    if (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) {
      safeWriteJson(APP_CONFIG.storageKeys.settings, {
        displayName: String(parsed.settings.displayName || 'Demo User').slice(0, 60),
        businessName: String(parsed.settings.businessName || '').slice(0, 80),
        defaultUnit: parsed.settings.defaultUnit === 'in' ? 'in' : 'cm',
        wastagePct: Math.max(0, Math.min(50, Number(parsed.settings.wastagePct) || DEFAULT_RATES.wastagePct)),
        printingPerUnit: Math.max(0, Number(parsed.settings.printingPerUnit) || DEFAULT_RATES.printingPerUnit),
        labourPerUnit: Math.max(0, Number(parsed.settings.labourPerUnit) || DEFAULT_RATES.labourPerUnit),
      });
    }
    return { ok: true, count: cleanProjects.length };
  } catch {
    return { ok: false, error: 'Could not parse JSON backup file.' };
  }
}

/**
 * Clear all Smart Pack AI localStorage keys (FR-68, SEC-09).
 */
export function clearAllData() {
  localStorage.removeItem(APP_CONFIG.storageKeys.projects);
  localStorage.removeItem(APP_CONFIG.storageKeys.settings);
  localStorage.removeItem('smartpack_v1_current_draft');
  return { ok: true };
}
