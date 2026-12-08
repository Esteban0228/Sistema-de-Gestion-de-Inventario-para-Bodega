export const fmtCOP = (n) => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-CO');

export const parseCOP = (str) => {
  if (typeof str === 'number') return str;
  const digits = String(str || '').replace(/[^\d]/g, '');
  return digits ? parseInt(digits, 10) : 0;
};

export const applyCOPMask = (input) => {
  const val = parseCOP(input.value);
  input.value = val > 0 ? fmtCOP(val) : '';
};

export const fmtDate = (iso) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-CO', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  });
};

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const ROLE_LABELS = {
  ADMINISTRADOR: 'Administrador',
  ENCARGADO_BODEGA: 'Encargado de Bodega',
  VENDEDOR: 'Vendedor'
};

export const MOV_LABELS = {
  INVENTARIO_INICIAL: 'Inventario Inicial',
  ENTRADA_COMPRA: 'Entrada (Compra)',
  SALIDA_VENTA: 'Salida por Venta',
  SALIDA_DANO_PERDIDA: 'Salida (Daño / Pérdida)',
  SALIDA_DEVOLUCION: 'Devolución a Proveedor',
  SALIDA_AJUSTE: 'Ajuste de Inventario'
};

export function setFieldValidity(inputEl, feedbackEl, isValid, message = '') {
  if (!inputEl) return isValid;
  inputEl.classList.remove('is-valid', 'is-invalid');
  inputEl.classList.add(isValid ? 'is-valid' : 'is-invalid');
  if (feedbackEl) {
    feedbackEl.className = `field-feedback ${isValid ? 'valid' : 'invalid'}`;
    feedbackEl.textContent = isValid ? (message ? `✓ ${message}` : '') : `✕ ${message}`;
  }
  return isValid;
}

export function downloadCSV(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}
