/**
 * Smart Pack AI – Shared UI Helpers (SRS Section 3.3 & 4.2)
 * Handles sidebar rendering, input sanitising (SEC-02), toasts, and loaders.
 */

const SIDEBAR_ITEMS = [
  { page: 'dashboard', href: 'dashboard.html', label: 'Dashboard' },
  { page: 'wizard', href: 'wizard.html', label: 'New Project' },
  { page: 'saved', href: 'saved.html', label: 'Saved Designs' },
  { page: 'settings', href: 'settings.html', label: 'Settings' },
];

/**
 * Sanitise untrusted text before inserting into HTML contexts (SEC-02).
 * Prefer textContent whenever possible; use escapeHtml for templates.
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Render the consistent signed-in sidebar into desktop & mobile mount points.
 */
export function renderSidebar(activePage) {
  const mounts = document.querySelectorAll('[data-sidebar-mount]');
  mounts.forEach((mount) => {
    mount.textContent = '';

    SIDEBAR_ITEMS.forEach((item) => {
      const link = document.createElement('a');
      link.href = item.href;
      link.className = `sp-sidebar-link${item.page === activePage ? ' active' : ''}`;
      if (item.page === activePage) {
        link.setAttribute('aria-current', 'page');
      }
      link.textContent = item.label;
      mount.appendChild(link);
    });

    const footer = document.createElement('div');
    footer.className = 'sp-sidebar-footer';

    const homeLink = document.createElement('a');
    homeLink.href = 'index.html';
    homeLink.className = 'sp-sidebar-link';
    homeLink.textContent = '← Public Home';
    footer.appendChild(homeLink);

    const authLink = document.createElement('a');
    authLink.href = 'auth.html';
    authLink.className = 'sp-sidebar-link';
    authLink.textContent = 'Log in / Switch User';
    footer.appendChild(authLink);

    mount.appendChild(footer);
  });
}

/**
 * Show an accessible toast notification (SRS Section 4.2 Success/Error states).
 */
export function showToast(message, variant = 'success') {
  const container = document.getElementById('sp-toast-container');
  if (!container) return;

  const toastEl = document.createElement('div');
  const bgClass =
    variant === 'error'
      ? 'text-bg-danger'
      : variant === 'warning'
      ? 'text-bg-warning'
      : variant === 'info'
      ? 'text-bg-primary'
      : 'text-bg-success';

  toastEl.className = `toast align-items-center ${bgClass} border-0 mb-2`;
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.setAttribute('aria-atomic', 'true');

  const row = document.createElement('div');
  row.className = 'd-flex';

  const body = document.createElement('div');
  body.className = 'toast-body';
  body.textContent = String(message ?? '');

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = `btn-close ${variant === 'warning' ? '' : 'btn-close-white'} me-2 m-auto`;
  closeBtn.setAttribute('data-bs-dismiss', 'toast');
  closeBtn.setAttribute('aria-label', 'Close');

  row.appendChild(body);
  row.appendChild(closeBtn);
  toastEl.appendChild(row);
  container.appendChild(toastEl);

  if (window.bootstrap?.Toast) {
    const instance = new window.bootstrap.Toast(toastEl, { delay: 3500 });
    toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
    instance.show();
  } else {
    toastEl.classList.add('show');
    setTimeout(() => toastEl.remove(), 3500);
  }
}

/**
 * Toggle a full-screen loading overlay (SRS Section 4.2 Loading state).
 */
export function setLoading(isLoading, text = 'Loading...') {
  let overlay = document.getElementById('sp-loader-overlay');
  if (!isLoading) {
    overlay?.remove();
    return;
  }
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'sp-loader-overlay';
    overlay.className = 'sp-loader-overlay';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');

    const spinner = document.createElement('div');
    spinner.className = 'spinner-border text-success';
    spinner.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'fw-medium text-dark';
    label.id = 'sp-loader-text';

    overlay.appendChild(spinner);
    overlay.appendChild(label);
    document.body.appendChild(overlay);
  }
  const labelEl = overlay.querySelector('#sp-loader-text');
  if (labelEl) labelEl.textContent = text;
}
