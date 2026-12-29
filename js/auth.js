/**
 * Smart Pack AI – Demo Authentication Module (Version 1, localStorage)
 * Implements SRS Section 5.1 (FR-01 to FR-07) & SEC-04 (salted password hash).
 * NOTE: Client-side demo auth only; never use in production for real secrets.
 */

import { APP_CONFIG } from './config.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readUsers() {
  try {
    const raw = localStorage.getItem(APP_CONFIG.storageKeys.users);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUsers(users) {
  localStorage.setItem(APP_CONFIG.storageKeys.users, JSON.stringify(users));
}

function bytesToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomSalt() {
  const arr = new Uint8Array(16);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i += 1) arr[i] = Math.floor(Math.random() * 256);
  }
  return bytesToHex(arr);
}

/**
 * Compute a salted SHA-256 hash using Web Crypto API.
 */
async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  if (window.crypto?.subtle?.digest) {
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return bytesToHex(digest);
  }
  // Minimal non-crypto fallback only for environments without subtle crypto
  let hash = 0;
  const text = `${salt}:${password}`;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

/**
 * Register a new demo user account (FR-01 to FR-03).
 */
export async function registerUser({ name, email, password }) {
  const cleanName = String(name ?? '').trim();
  const cleanEmail = String(email ?? '').trim().toLowerCase();
  const rawPass = String(password ?? '');

  if (cleanName.length < 2) {
    return { ok: false, field: 'name', error: 'Enter your full name (at least 2 characters).' };
  }
  if (!EMAIL_RE.test(cleanEmail)) {
    return { ok: false, field: 'email', error: 'Enter a valid email address.' };
  }
  if (rawPass.length < 8) {
    return { ok: false, field: 'password', error: 'Password must be at least 8 characters.' };
  }

  const users = readUsers();
  if (users.some((u) => u.email === cleanEmail)) {
    // Exact SRS Appendix A error E-02
    return { ok: false, field: 'email', error: 'This email is already registered.' };
  }

  const salt = randomSalt();
  const passwordHash = await hashPassword(rawPass, salt);
  const newUser = {
    userId: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    email: cleanEmail,
    salt,
    passwordHash,
    businessName: '',
    createdAt: new Date().toISOString(),
  };

  users.push(newUser);
  try {
    writeUsers(users);
  } catch {
    return { ok: false, error: 'Storage is full. Export or delete old projects.' };
  }

  const session = { userId: newUser.userId, name: newUser.name, email: newUser.email };
  localStorage.setItem(APP_CONFIG.storageKeys.session, JSON.stringify(session));
  return { ok: true, user: session };
}

/**
 * Log in an existing demo user (FR-04, FR-05).
 */
export async function loginUser({ email, password }) {
  const cleanEmail = String(email ?? '').trim().toLowerCase();
  const rawPass = String(password ?? '');

  if (!EMAIL_RE.test(cleanEmail) || !rawPass) {
    return { ok: false, error: 'Email or password is incorrect.' };
  }

  const users = readUsers();
  const found = users.find((u) => u.email === cleanEmail);
  if (!found) {
    // Exact SRS Appendix A error E-03
    return { ok: false, error: 'Email or password is incorrect.' };
  }

  const candidateHash = await hashPassword(rawPass, found.salt);
  if (candidateHash !== found.passwordHash) {
    return { ok: false, error: 'Email or password is incorrect.' };
  }

  const session = { userId: found.userId, name: found.name, email: found.email };
  localStorage.setItem(APP_CONFIG.storageKeys.session, JSON.stringify(session));
  return { ok: true, user: session };
}

export function getCurrentUser() {
  try {
    const raw = localStorage.getItem(APP_CONFIG.storageKeys.session);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function logoutUser() {
  localStorage.removeItem(APP_CONFIG.storageKeys.session);
}
