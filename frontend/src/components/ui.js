import { esc } from '../utils/format.js';

export function showToast(message, type = 'info', title = '') {
  const container = document.getElementById('toast-container');
  const icons = { success: '✓', warning: '▲', danger: '✕', info: 'ℹ️' };
  const defaults = { success: 'Operación exitosa', warning: 'Advertencia', danger: 'Error', info: 'Información' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <div>
      <strong>${icons[type] || 'ℹ️'} ${esc(title || defaults[type])}</strong>
      <div style="margin-top:2px; font-size:0.86rem;">${esc(message)}</div>
    </div>
    <button type="button" class="btn btn-ghost btn-sm" style="min-height:28px; padding:0 6px;">✕</button>
  `;
  el.querySelector('button').addEventListener('click', () => el.remove());
  container.appendChild(el);
  setTimeout(() => el.remove(), 5000);
}

export function openModal({ title, bodyHtml, footerHtml = '', size = '' }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-dialog ${size}" role="document">
      <div class="modal-header">
        <h3>${title}</h3>
        <button type="button" class="btn btn-ghost btn-icon" id="modal-close-x" aria-label="Cerrar">✕</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;
  root.classList.remove('hidden');
  root.querySelector('#modal-close-x').addEventListener('click', closeModal);
  root.onclick = (e) => { if (e.target === root) closeModal(); };
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  root.classList.add('hidden');
  root.innerHTML = '';
}

export function confirmAction({ title, message, confirmLabel = 'Confirmar', confirmClass = 'btn-danger', onConfirm }) {
  openModal({
    title,
    size: 'modal-sm',
    bodyHtml: `<p>${message}</p>`,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="cfm-cancel">Cancelar</button>
      <button type="button" class="btn ${confirmClass}" id="cfm-ok">${confirmLabel}</button>
    `
  });
  document.getElementById('cfm-cancel').addEventListener('click', closeModal);
  document.getElementById('cfm-ok').addEventListener('click', () => {
    closeModal();
    onConfirm();
  });
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  const icon = document.getElementById('theme-icon');
  if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
}
