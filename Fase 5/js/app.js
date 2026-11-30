/* ==========================================================================
   SGIB - Sistema de Gestión de Inventario para Bodega (Prototipo Fase 5)
   Cubre H1-H13:
     - H2: Tema claro/oscuro restringido a usuarios autenticados (por perfil)
     - H3: Acceso rápido demo claramente marcado como temporal (retirar Fase 6)
     - H4: Flujo interactivo de recuperación de contraseña con token
     - H5: Flujo dual de onboarding (Pre-registro -> Aprobar / HARD DELETE)
     - H6: Campana in-app + Panel paramétrico + Digest multiproducto Email
     - H7: Valuación real PEPS/FIFO con desglose de lotes
     - H8: Alta de producto con stock inicial genera INVENTARIO_INICIAL + lote
     - H9: Validación reactiva inline (.is-valid / .is-invalid) y submit gating
     - H10: Cero window.alert()/confirm(), modales con blur 2px y toasts
     - H11: Inputs activos limpios (gris solo en disabled/readonly)
     - H12: Salidas y Ventas multiproducto maestro-detalle con liquidación PEPS
     - H13: Módulo Administrador (Usuarios, Sucursales, Reportes) + RBAC 403
   ========================================================================== */

(() => {
  'use strict';

  // ------------------------------------------------------------------------
  // 1. UTILIDADES DE FORMATO Y VALIDACIÓN
  // ------------------------------------------------------------------------
  const fmtCOP = (n) => {
    const num = Number(n) || 0;
    return '$ ' + Math.round(num).toLocaleString('es-CO');
  };

  const parseCOP = (str) => {
    if (typeof str === 'number') return str;
    const digits = String(str || '').replace(/[^\d]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  };

  const applyCOPMask = (input) => {
    const val = parseCOP(input.value);
    input.value = val > 0 ? fmtCOP(val) : '';
  };

  const fmtDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleString('es-CO', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit'
    });
  };

  const fmtDateShort = (iso) => {
    if (!iso) return '—';
    return new Date(iso).toISOString().slice(0, 10);
  };

  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const ROLE_LABELS = {
    ADMINISTRADOR: 'Administrador',
    ENCARGADO_BODEGA: 'Encargado de Bodega',
    VENDEDOR: 'Vendedor'
  };

  const MOV_LABELS = {
    INVENTARIO_INICIAL: 'Inventario Inicial',
    ENTRADA_COMPRA: 'Entrada (Compra)',
    SALIDA_VENTA: 'Salida por Venta',
    SALIDA_DANO_PERDIDA: 'Salida (Daño / Pérdida)',
    SALIDA_DEVOLUCION: 'Devolución a Proveedor',
    SALIDA_AJUSTE: 'Ajuste de Inventario'
  };

  // ------------------------------------------------------------------------
  // 2. ESTADO EN MEMORIA (SIMULACIÓN COMPLETA MULTI-SUCURSAL + PEPS/FIFO)
  // ------------------------------------------------------------------------
  const state = {
    currentUser: null,
    currentRoute: 'dashboard',
    selectedBranchId: 1, // 0 = Todas (solo Admin)
    loginAttempts: {},   // email -> { count, lockedUntil }
    resetFlow: null,     // { email, token }
    dispatchCart: [],    // Carrito maestro-detalle para Salidas/Ventas (H12)
    entryCart: [],       // Carrito maestro-detalle para Entradas (RF-007 A1)

    sucursales: [
      { id: 1, nombre: 'Bodega Central Norte', direccion: 'Av. Industrial # 45-20', ciudad: 'Bogotá', telefono: '+57 601 555 0101', estado: 'ACTIVA' },
      { id: 2, nombre: 'Sucursal Occidente', direccion: 'Calle 13 # 82-15', ciudad: 'Medellín', telefono: '+57 604 555 0202', estado: 'ACTIVA' },
      { id: 3, nombre: 'Sucursal Sur', direccion: 'Cra. 5 # 28-40', ciudad: 'Cali', telefono: '+57 602 555 0303', estado: 'ACTIVA' }
    ],

    usuarios: [
      { id: 1, documento: '1020304050', nombre: 'Cristian Camilo Bastidas', email: 'admin@sgib.com', username: 'admin', password: 'Sgib2026*', role: 'ADMINISTRADOR', sucursalId: null, estado: 'ACTIVO', origen: 'ADMIN_DIRECTO' },
      { id: 2, documento: '1030405060', nombre: 'Julián Camilo Losada', email: 'bodega@sgib.com', username: 'bodega', password: 'Sgib2026*', role: 'ENCARGADO_BODEGA', sucursalId: 1, estado: 'ACTIVO', origen: 'ADMIN_DIRECTO' },
      { id: 3, documento: '1040506070', nombre: 'Laura Gómez', email: 'ventas@sgib.com', username: 'ventas', password: 'Sgib2026*', role: 'VENDEDOR', sucursalId: 1, estado: 'ACTIVO', origen: 'ADMIN_DIRECTO' },
      { id: 4, documento: '1050607080', nombre: 'Daniel Esteban Espinosa', email: 'esteban.nuevo@sgib.com', username: 'despinosa', password: 'Sgib2026*', role: 'ENCARGADO_BODEGA', sucursalId: 2, estado: 'PENDIENTE', origen: 'PRE_REGISTRO_PUBLICO' },
      { id: 5, documento: '1060708090', nombre: 'Sofía Martínez', email: 'sofia.occ@sgib.com', username: 'smartinez', password: 'Sgib2026*', role: 'VENDEDOR', sucursalId: 2, estado: 'PENDIENTE', origen: 'PRE_REGISTRO_PUBLICO' }
    ],

    categorias: [
      { id: 1, sucursalId: 1, nombre: 'Herramientas Manuales', descripcion: 'Martillos, llaves, destornilladores y alicates', estado: 'ACTIVA' },
      { id: 2, sucursalId: 1, nombre: 'Fijación y Tornillería', descripcion: 'Tornillos industriales, chazos y pernos', estado: 'ACTIVA' },
      { id: 3, sucursalId: 1, nombre: 'Seguridad Industrial (EPP)', descripcion: 'Guantes, gafas, cascos y arneses', estado: 'ACTIVA' },
      { id: 4, sucursalId: 2, nombre: 'Herramientas Manuales', descripcion: 'Herramientas de uso pesado en Occidente', estado: 'ACTIVA' },
      { id: 5, sucursalId: 2, nombre: 'Seguridad Industrial (EPP)', descripcion: 'EPP certificado para planta', estado: 'ACTIVA' }
    ],

    proveedores: [
      { id: 1, nit: '900123456-1', razonSocial: 'Suministros Industriales S.A.S.', telefono: '+57 310 123 4567', email: 'ventas@suministrosind.com', direccion: 'Parque Industrial Km 4' },
      { id: 2, nit: '890987654-2', razonSocial: 'Distribuidora Andina Ltda.', telefono: '+57 315 789 1234', email: 'contacto@andinadist.com', direccion: 'Av. 5ta # 12-40' }
    ],

    productos: [
      { id: 1, sku: 'HT-MAR-01', nombre: 'Martillo de Uña 16oz Fibra', descripcion: 'Mango ergonómico en fibra de vidrio', categoriaId: 1, proveedorId: 1, precioCompraRef: 19200, precioVenta: 28000, stockMinimo: 10, pasillo: 'P-01', estante: 'E-02', nivel: 'N-01' },
      { id: 2, sku: 'FS-TOR-02', nombre: 'Tornillo Drywall 6x1 Caja x1000', descripcion: 'Cabeza trompeta fosfatado negro', categoriaId: 2, proveedorId: 2, precioCompraRef: 22000, precioVenta: 34000, stockMinimo: 8, pasillo: 'P-02', estante: 'E-01', nivel: 'N-03' },
      { id: 3, sku: 'SE-GUA-03', nombre: 'Guantes de Nitrilo Talla L', descripcion: 'Resistentes a abrasión y aceites', categoriaId: 3, proveedorId: 1, precioCompraRef: 7500, precioVenta: 13500, stockMinimo: 15, pasillo: 'P-03', estante: 'E-04', nivel: 'N-02' },
      { id: 4, sku: 'SE-CAS-04', nombre: 'Casco Dieléctrico Tipo I', descripcion: 'Suspensión ratchet 6 puntos', categoriaId: 3, proveedorId: 2, precioCompraRef: 32000, precioVenta: 49000, stockMinimo: 6, pasillo: 'P-03', estante: 'E-01', nivel: 'N-01' }
    ],

    // Lotes PEPS / FIFO (H7, H8): cada lote tiene fecha, saldo y costo propio
    lotes: [
      { id: 1, codigo: 'LOT-2026-001', productoId: 1, sucursalId: 1, fecha: '2026-10-01T08:30:00', cantidadInicial: 20, cantidadDisponible: 12, costoUnitario: 17500, origen: 'INVENTARIO_INICIAL' },
      { id: 2, codigo: 'LOT-2026-002', productoId: 1, sucursalId: 1, fecha: '2026-10-20T10:15:00', cantidadInicial: 25, cantidadDisponible: 25, costoUnitario: 19200, origen: 'ENTRADA_COMPRA' },
      { id: 3, codigo: 'LOT-2026-003', productoId: 2, sucursalId: 1, fecha: '2026-10-05T09:00:00', cantidadInicial: 14, cantidadDisponible: 14, costoUnitario: 22000, origen: 'INVENTARIO_INICIAL' },
      { id: 4, codigo: 'LOT-2026-004', productoId: 3, sucursalId: 1, fecha: '2026-10-10T14:00:00', cantidadInicial: 10, cantidadDisponible: 4, costoUnitario: 7500, origen: 'INVENTARIO_INICIAL' },
      { id: 5, codigo: 'LOT-2026-005', productoId: 4, sucursalId: 1, fecha: '2026-10-12T11:00:00', cantidadInicial: 6, cantidadDisponible: 0, costoUnitario: 32000, origen: 'INVENTARIO_INICIAL' },
      { id: 6, codigo: 'LOT-2026-006', productoId: 1, sucursalId: 2, fecha: '2026-10-15T09:30:00', cantidadInicial: 18, cantidadDisponible: 15, costoUnitario: 18000, origen: 'INVENTARIO_INICIAL' },
      { id: 7, codigo: 'LOT-2026-007', productoId: 3, sucursalId: 2, fecha: '2026-10-18T16:00:00', cantidadInicial: 20, cantidadDisponible: 18, costoUnitario: 7800, origen: 'ENTRADA_COMPRA' }
    ],

    movimientos: [
      {
        id: 1, tipo: 'INVENTARIO_INICIAL', fecha: '2026-10-01T08:30:00', sucursalId: 1, usuarioId: 2, proveedorId: 1,
        referencia: 'INI-2026-001', medioPago: null, totalVenta: 0, costoTotalPeps: 350000,
        observaciones: 'Apertura de inventario inicial con lote LOT-2026-001',
        detalles: [{ productoId: 1, cantidad: 20, precioUnitario: 17500, costoPeps: 350000, lotesUsados: [{ codigo: 'LOT-2026-001', cantidad: 20, costoUnitario: 17500 }] }]
      },
      {
        id: 2, tipo: 'ENTRADA_COMPRA', fecha: '2026-10-20T10:15:00', sucursalId: 1, usuarioId: 2, proveedorId: 1,
        referencia: 'OC-2026-014', medioPago: null, totalVenta: 0, costoTotalPeps: 480000,
        observaciones: 'Reposición con nuevo costo unitario (lote LOT-2026-002)',
        detalles: [{ productoId: 1, cantidad: 25, precioUnitario: 19200, costoPeps: 480000, lotesUsados: [{ codigo: 'LOT-2026-002', cantidad: 25, costoUnitario: 19200 }] }]
      },
      {
        id: 3, tipo: 'SALIDA_VENTA', fecha: '2026-11-05T15:20:00', sucursalId: 1, usuarioId: 3, proveedorId: null,
        referencia: 'FAC-2026-089', medioPago: 'TARJETA', totalVenta: 224000, costoTotalPeps: 140000,
        observaciones: 'Venta mostrador descontada por PEPS del lote más antiguo',
        detalles: [{ productoId: 1, cantidad: 8, precioUnitario: 28000, costoPeps: 140000, lotesUsados: [{ codigo: 'LOT-2026-001', cantidad: 8, costoUnitario: 17500 }] }]
      },
      {
        id: 4, tipo: 'SALIDA_VENTA', fecha: '2026-11-08T11:10:00', sucursalId: 2, usuarioId: 3, proveedorId: null,
        referencia: 'FAC-2026-092', medioPago: 'EFECTIVO', totalVenta: 84000, costoTotalPeps: 54000,
        observaciones: 'Venta sucursal Occidente',
        detalles: [{ productoId: 1, cantidad: 3, precioUnitario: 28000, costoPeps: 54000, lotesUsados: [{ codigo: 'LOT-2026-006', cantidad: 3, costoUnitario: 18000 }] }]
      }
    ],

    // Alertas gestionadas (key: `${productoId}-${sucursalId}`)
    managedAlerts: {},

    // Configuración paramétrica de notificaciones y digest consolidado (H6)
    notifConfig: {
      inApp: true,
      emailDigest: true,
      frecuencia: 'CADA_6_HORAS',
      destinatarios: 'bodega@sgib.com, admin@sgib.com',
      incluirBajo: true,
      incluirAgotado: true,
      ultimoDigestEnviado: '2026-11-11T08:00:00'
    },

    nextIds: { sucursal: 4, usuario: 6, categoria: 6, proveedor: 3, producto: 5, lote: 8, mov: 5 }
  };

  // ------------------------------------------------------------------------
  // 3. MOTOR PEPS / FIFO Y ALERTAS DE STOCK (H6, H7, H8, H12)
  // ------------------------------------------------------------------------
  function getActiveLots(productoId, sucursalId = 0) {
    return state.lotes
      .filter(l => l.productoId === productoId && l.cantidadDisponible > 0 && (sucursalId === 0 || l.sucursalId === sucursalId))
      .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
  }

  function getStockForProduct(productoId, sucursalId = 0) {
    return getActiveLots(productoId, sucursalId).reduce((acc, l) => acc + l.cantidadDisponible, 0);
  }

  // H7: Valuación real PEPS (suma de cada lote activo * su costo propio)
  function getPepsValueForProduct(productoId, sucursalId = 0) {
    return getActiveLots(productoId, sucursalId).reduce((acc, l) => acc + (l.cantidadDisponible * l.costoUnitario), 0);
  }

  function getTotalInventoryMetrics(sucursalId = 0) {
    let totalUnits = 0;
    let totalPepsValue = 0;
    state.lotes.forEach(l => {
      if (l.cantidadDisponible > 0 && (sucursalId === 0 || l.sucursalId === sucursalId)) {
        totalUnits += l.cantidadDisponible;
        totalPepsValue += l.cantidadDisponible * l.costoUnitario;
      }
    });
    return { totalUnits, totalPepsValue };
  }

  // Simula el consumo PEPS sin mutar los lotes (para vista previa en tiempo real H12)
  function simulatePepsConsumption(productoId, sucursalId, cantidadSolicitada) {
    const lots = getActiveLots(productoId, sucursalId);
    let remaining = cantidadSolicitada;
    let costoTotal = 0;
    const breakdown = [];

    for (const lot of lots) {
      if (remaining <= 0) break;
      const take = Math.min(lot.cantidadDisponible, remaining);
      breakdown.push({
        loteId: lot.id,
        codigo: lot.codigo,
        fecha: lot.fecha,
        cantidad: take,
        costoUnitario: lot.costoUnitario,
        subtotalCosto: take * lot.costoUnitario
      });
      costoTotal += take * lot.costoUnitario;
      remaining -= take;
    }

    return {
      ok: remaining === 0,
      faltante: remaining,
      costoTotal,
      breakdown
    };
  }

  // Aplica el descuento real en los lotes PEPS
  function applyPepsConsumption(productoId, sucursalId, cantidadSolicitada) {
    const sim = simulatePepsConsumption(productoId, sucursalId, cantidadSolicitada);
    if (!sim.ok) return sim;
    sim.breakdown.forEach(item => {
      const lot = state.lotes.find(l => l.id === item.loteId);
      if (lot) lot.cantidadDisponible -= item.cantidad;
    });
    return sim;
  }

  // Alertas reactivas de stock bajo y agotado (RF-011, H6)
  function computeActiveAlerts(sucursalFilter = null) {
    const branchScope = sucursalFilter !== null
      ? sucursalFilter
      : (state.currentUser?.role === 'ADMINISTRADOR' ? 0 : (state.currentUser?.sucursalId || 1));

    const branches = branchScope === 0
      ? state.sucursales.filter(s => s.estado === 'ACTIVA')
      : state.sucursales.filter(s => s.id === branchScope);

    const alerts = [];
    branches.forEach(suc => {
      state.productos.forEach(prod => {
        const hasHistoryInBranch = state.lotes.some(l => l.productoId === prod.id && l.sucursalId === suc.id);
        if (!hasHistoryInBranch) return;
        const stock = getStockForProduct(prod.id, suc.id);
        if (stock === 0 && state.notifConfig.incluirAgotado) {
          const key = `${prod.id}-${suc.id}`;
          alerts.push({
            key, producto: prod, sucursal: suc, stock, tipo: 'STOCK_AGOTADO',
            gestionada: Boolean(state.managedAlerts[key])
          });
        } else if (stock > 0 && stock <= prod.stockMinimo && state.notifConfig.incluirBajo) {
          const key = `${prod.id}-${suc.id}`;
          alerts.push({
            key, producto: prod, sucursal: suc, stock, tipo: 'STOCK_BAJO',
            gestionada: Boolean(state.managedAlerts[key])
          });
        }
      });
    });
    return alerts;
  }

  // ------------------------------------------------------------------------
  // 4. TOASTS Y MODALES (H10: CERO window.alert() / confirm(), BLUR 2px)
  // ------------------------------------------------------------------------
  function showToast(message, type = 'info', title = '') {
    const container = document.getElementById('toast-container');
    const icons = { success: '✓', warning: '▲', danger: '✕', info: 'ℹ️' };
    const defaultTitles = { success: 'Operación exitosa', warning: 'Advertencia', danger: 'Error', info: 'Información' };
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `
      <div>
        <strong>${icons[type] || 'ℹ️'} ${esc(title || defaultTitles[type])}</strong>
        <div style="margin-top:2px; font-size:0.86rem;">${esc(message)}</div>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" aria-label="Cerrar notificación" style="min-height:28px; padding:0 6px;">✕</button>
    `;
    el.querySelector('button').addEventListener('click', () => el.remove());
    container.appendChild(el);
    setTimeout(() => el.remove(), 5000);
  }

  function openModal({ title, bodyHtml, footerHtml = '', size = '' }) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `
      <div class="modal-dialog ${size}" role="document">
        <div class="modal-header">
          <h3>${title}</h3>
          <button type="button" class="btn btn-ghost btn-icon" id="modal-close-x" aria-label="Cerrar ventana">✕</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    `;
    root.classList.remove('hidden');
    root.querySelector('#modal-close-x').addEventListener('click', closeModal);
    root.onclick = (e) => { if (e.target === root) closeModal(); };
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    root.classList.add('hidden');
    root.innerHTML = '';
  }

  function confirmAction({ title, message, confirmLabel = 'Confirmar', confirmClass = 'btn-danger', onConfirm }) {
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

  // Helper de validación inline (H9)
  function setFieldValidity(inputEl, feedbackEl, isValid, message = '') {
    if (!inputEl) return isValid;
    inputEl.classList.remove('is-valid', 'is-invalid');
    inputEl.classList.add(isValid ? 'is-valid' : 'is-invalid');
    if (feedbackEl) {
      feedbackEl.className = `field-feedback ${isValid ? 'valid' : 'invalid'}`;
      feedbackEl.textContent = isValid ? (message ? `✓ ${message}` : '') : `✕ ${message}`;
    }
    return isValid;
  }

  // ------------------------------------------------------------------------
  // 5. TEMA VISUAL VINCULADO A SESIÓN (H2)
  // ------------------------------------------------------------------------
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    const icon = document.getElementById('theme-icon');
    if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
  }

  function loadUserTheme(user) {
    if (!user) {
      applyTheme('light');
      return;
    }
    const saved = localStorage.getItem(`sgib_theme_user_${user.id}`) || 'light';
    applyTheme(saved);
  }

  function toggleUserTheme() {
    if (!state.currentUser) {
      showToast('Debes iniciar sesión para cambiar tus preferencias visuales.', 'warning');
      return;
    }
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(`sgib_theme_user_${state.currentUser.id}`, next);
    applyTheme(next);
    showToast(`Tema ${next === 'dark' ? 'oscuro' : 'claro'} guardado en el perfil de ${state.currentUser.nombre}.`, 'info', 'Preferencia guardada');
  }

  // ------------------------------------------------------------------------
  // 6. RBAC Y NAVEGACIÓN (H13)
  // ------------------------------------------------------------------------
  const NAV_ITEMS = [
    { section: 'Operación', id: 'dashboard', label: 'Dashboard', icon: '📊', roles: ['ADMINISTRADOR', 'ENCARGADO_BODEGA', 'VENDEDOR'] },
    { section: 'Operación', id: 'inventario', label: 'Inventario y Lotes PEPS', icon: '📦', roles: ['ADMINISTRADOR', 'ENCARGADO_BODEGA', 'VENDEDOR'] },
    { section: 'Operación', id: 'entradas', label: 'Entradas de Inventario', icon: '📥', roles: ['ADMINISTRADOR', 'ENCARGADO_BODEGA'] },
    { section: 'Operación', id: 'salidas', label: 'Salidas / Ventas PEPS', icon: '📤', roles: ['ADMINISTRADOR', 'ENCARGADO_BODEGA', 'VENDEDOR'] },
    { section: 'Operación', id: 'kardex', label: 'Kárdex y Consultas', icon: '📋', roles: ['ADMINISTRADOR', 'ENCARGADO_BODEGA'] },
    { section: 'Catálogos', id: 'catalogos', label: 'Categorías y Proveedores', icon: '🏷️', roles: ['ADMINISTRADOR', 'ENCARGADO_BODEGA'] },
    { section: 'Catálogos', id: 'alertas', label: 'Alertas y Digest Email', icon: '🔔', roles: ['ADMINISTRADOR', 'ENCARGADO_BODEGA'] },
    { section: 'Administración', id: 'usuarios', label: 'Usuarios y Pre-registros', icon: '👥', roles: ['ADMINISTRADOR'] },
    { section: 'Administración', id: 'sucursales', label: 'Gestión de Sucursales', icon: '🏢', roles: ['ADMINISTRADOR'] },
    { section: 'Administración', id: 'reportes', label: 'Reportes Multi-Sucursal', icon: '📈', roles: ['ADMINISTRADOR'] }
  ];

  function canAccess(routeId) {
    if (!state.currentUser) return false;
    const item = NAV_ITEMS.find(n => n.id === routeId);
    return item ? item.roles.includes(state.currentUser.role) : false;
  }

  function renderSidebar() {
    const nav = document.getElementById('sidebar-nav');
    const pendingUsers = state.usuarios.filter(u => u.estado === 'PENDIENTE').length;
    const activeAlerts = computeActiveAlerts().filter(a => !a.gestionada).length;

    const sections = ['Operación', 'Catálogos', 'Administración'];
    let html = '';

    sections.forEach(sec => {
      const items = NAV_ITEMS.filter(i => i.section === sec && i.roles.includes(state.currentUser.role));
      if (!items.length) return;
      html += `<div class="nav-section-title">${sec}</div>`;
      items.forEach(item => {
        let pill = '';
        if (item.id === 'usuarios' && pendingUsers > 0) pill = `<span class="nav-pill">${pendingUsers}</span>`;
        if (item.id === 'alertas' && activeAlerts > 0) pill = `<span class="nav-pill">${activeAlerts}</span>`;
        html += `
          <button type="button" class="nav-item ${state.currentRoute === item.id ? 'active' : ''}" data-route="${item.id}">
            <span class="nav-item-left"><span aria-hidden="true">${item.icon}</span><span>${item.label}</span></span>
            ${pill}
          </button>
        `;
      });
    });

    // Opción de prueba de protección 403 para roles no administradores (evidencia H13)
    if (state.currentUser.role !== 'ADMINISTRADOR') {
      html += `
        <div class="nav-section-title">Control de Acceso</div>
        <button type="button" class="nav-item ${state.currentRoute === 'usuarios' ? 'active' : ''}" data-route="usuarios" title="Prueba de protección RBAC 403">
          <span class="nav-item-left"><span aria-hidden="true">🔒</span><span>Panel Admin (403)</span></span>
        </button>
      `;
    }

    nav.innerHTML = html;
    nav.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => {
        navigate(btn.dataset.route);
        closeMobileSidebar();
      });
    });

    // Actualizar perfil en sidebar
    const initials = state.currentUser.nombre.split(' ').slice(0, 2).map(p => p[0]).join('').toUpperCase();
    document.getElementById('sb-avatar').textContent = initials;
    document.getElementById('sb-user-name').textContent = state.currentUser.nombre;
    document.getElementById('sb-user-role').textContent = ROLE_LABELS[state.currentUser.role];
  }

  function renderTopbarBranchSelector() {
    const sel = document.getElementById('topbar-branch-select');
    const activeBranches = state.sucursales.filter(s => s.estado === 'ACTIVA');
    if (state.currentUser.role === 'ADMINISTRADOR') {
      sel.disabled = false;
      sel.innerHTML = `<option value="0">Todas las sucursales</option>` +
        activeBranches.map(s => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('');
      sel.value = String(state.selectedBranchId);
    } else {
      const assigned = state.sucursales.find(s => s.id === state.currentUser.sucursalId) || activeBranches[0];
      state.selectedBranchId = assigned ? assigned.id : 1;
      sel.innerHTML = `<option value="${state.selectedBranchId}">${esc(assigned ? assigned.nombre : 'Sucursal')}</option>`;
      sel.disabled = true;
    }
  }

  function updateBellBadge() {
    const alerts = computeActiveAlerts().filter(a => !a.gestionada);
    const badge = document.getElementById('notif-badge');
    if (alerts.length > 0 && state.notifConfig.inApp) {
      badge.textContent = alerts.length;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function renderNotifDrawer() {
    const list = document.getElementById('notif-drawer-list');
    const alerts = computeActiveAlerts();
    if (!state.notifConfig.inApp) {
      list.innerHTML = `<div class="empty-state">Las alertas In-App están desactivadas en la configuración paramétrica.</div>`;
      return;
    }
    if (!alerts.length) {
      list.innerHTML = `<div class="empty-state">✓ Sin alertas de stock bajo o agotado.</div>`;
      return;
    }
    list.innerHTML = alerts.map(a => `
      <div class="notif-item">
        <div class="flex items-center justify-between gap-1">
          <span class="badge ${a.tipo === 'STOCK_AGOTADO' ? 'badge-danger' : 'badge-warning'}">
            ${a.tipo === 'STOCK_AGOTADO' ? '✕ Agotado' : '▲ Stock Bajo'}
          </span>
          <span class="field-hint">${esc(a.sucursal.nombre)}</span>
        </div>
        <div><strong>${esc(a.producto.sku)}</strong> — ${esc(a.producto.nombre)}</div>
        <div class="field-hint">Disponible: <strong>${a.stock}</strong> | Mínimo: ${a.producto.stockMinimo}</div>
        <div class="flex justify-between items-center mt-1">
          ${a.gestionada
            ? `<span class="badge badge-success">✓ Gestionada</span>`
            : `<button type="button" class="btn btn-secondary btn-sm btn-manage-alert" data-key="${a.key}">Marcar gestionada</button>`
          }
        </div>
      </div>
    `).join('');

    list.querySelectorAll('.btn-manage-alert').forEach(btn => {
      btn.addEventListener('click', () => {
        state.managedAlerts[btn.dataset.key] = true;
        showToast('Alerta marcada como gestionada.', 'success');
        updateBellBadge();
        renderNotifDrawer();
        renderSidebar();
        if (state.currentRoute === 'alertas') renderView();
      });
    });
  }

  function navigate(routeId) {
    state.currentRoute = routeId;
    const item = NAV_ITEMS.find(n => n.id === routeId);
    document.getElementById('crumb-current').textContent = item ? item.label : 'Acceso Restringido';
    renderSidebar();
    updateBellBadge();
    renderView();
  }

  function renderView() {
    const main = document.getElementById('main-content');
    if (!canAccess(state.currentRoute)) {
      main.innerHTML = `
        <div class="card forbidden-box">
          <div style="font-size:3rem;">🔒</div>
          <h1 class="mt-1">403 — Acceso Restringido</h1>
          <p class="mt-1">
            Tu rol actual (<strong>${ROLE_LABELS[state.currentUser.role]}</strong>) no tiene permisos para acceder a este módulo según las reglas de negocio <strong>RN-004</strong> y <strong>RN-008</strong>.
          </p>
          <button type="button" class="btn btn-primary mt-2" id="btn-403-back">Volver al Dashboard</button>
        </div>
      `;
      document.getElementById('btn-403-back').addEventListener('click', () => navigate('dashboard'));
      return;
    }

    switch (state.currentRoute) {
      case 'dashboard': renderDashboard(main); break;
      case 'inventario': renderInventario(main); break;
      case 'entradas': renderEntradas(main); break;
      case 'salidas': renderSalidas(main); break;
      case 'kardex': renderKardex(main); break;
      case 'catalogos': renderCatalogos(main); break;
      case 'alertas': renderAlertas(main); break;
      case 'usuarios': renderUsuarios(main); break;
      case 'sucursales': renderSucursales(main); break;
      case 'reportes': renderReportes(main); break;
    }
  }

  // ------------------------------------------------------------------------
  // 7. VISTAS OPERATIVAS
  // ------------------------------------------------------------------------

  // 7.1 DASHBOARD
  function renderDashboard(main) {
    const branchId = state.selectedBranchId;
    const { totalUnits, totalPepsValue } = getTotalInventoryMetrics(branchId);
    const alerts = computeActiveAlerts(branchId);
    const activeAlertsCount = alerts.filter(a => !a.gestionada).length;
    const branchMovs = state.movimientos
      .filter(m => branchId === 0 || m.sucursalId === branchId)
      .slice().reverse();
    const totalSales = branchMovs
      .filter(m => m.tipo === 'SALIDA_VENTA')
      .reduce((acc, m) => acc + m.totalVenta, 0);

    main.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1>Panel Operativo</h1>
          <p>Resumen en vivo con valorización real por lotes <strong>PEPS / FIFO</strong>.</p>
        </div>
        <div class="flex flex-wrap gap-1">
          ${canAccess('entradas') ? `<button type="button" class="btn btn-secondary" id="dash-go-entry">📥 Nueva Entrada</button>` : ''}
          <button type="button" class="btn btn-primary" id="dash-go-dispatch">📤 Salida / Venta Multiproducto</button>
        </div>
      </div>

      <section class="kpi-grid" aria-label="Indicadores clave">
        <div class="kpi-card">
          <span class="kpi-label">Unidades en Stock</span>
          <span class="kpi-value">${totalUnits.toLocaleString('es-CO')}</span>
          <span class="kpi-sub">Suma de lotes activos disponibles</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Valorización Real (PEPS)</span>
          <span class="kpi-value">${fmtCOP(totalPepsValue)}</span>
          <span class="kpi-sub">Calculado lote × costo unitario propio</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Alertas de Stock Activas</span>
          <span class="kpi-value" style="color:${activeAlertsCount > 0 ? 'var(--danger)' : 'var(--success)'};">${activeAlertsCount}</span>
          <span class="kpi-sub">${alerts.filter(a => a.tipo === 'STOCK_AGOTADO').length} agotados · ${alerts.filter(a => a.tipo === 'STOCK_BAJO').length} bajo mínimo</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Ventas Registradas</span>
          <span class="kpi-value">${fmtCOP(totalSales)}</span>
          <span class="kpi-sub">${branchMovs.filter(m => m.tipo === 'SALIDA_VENTA').length} comprobantes emitidos</span>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h3>Actividad Reciente del Kárdex</h3>
            <p class="field-hint">Últimos movimientos con trazabilidad de costo PEPS</p>
          </div>
          ${canAccess('kardex') ? `<button type="button" class="btn btn-secondary btn-sm" id="dash-go-kardex">Ver Kárdex Completo</button>` : ''}
        </div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Referencia</th>
                <th>Tipo</th>
                <th>Sucursal</th>
                <th class="text-right">Costo PEPS</th>
                <th class="text-right">Total Venta</th>
              </tr>
            </thead>
            <tbody>
              ${branchMovs.slice(0, 6).map(m => {
                const suc = state.sucursales.find(s => s.id === m.sucursalId);
                return `
                  <tr>
                    <td>${fmtDate(m.fecha)}</td>
                    <td class="mono">${esc(m.referencia)}</td>
                    <td><span class="badge ${m.tipo.startsWith('SALIDA') ? 'badge-warning' : 'badge-info'}">${MOV_LABELS[m.tipo] || m.tipo}</span></td>
                    <td>${esc(suc?.nombre || '—')}</td>
                    <td class="text-right mono">${fmtCOP(m.costoTotalPeps)}</td>
                    <td class="text-right mono font-bold">${m.totalVenta > 0 ? fmtCOP(m.totalVenta) : '—'}</td>
                  </tr>
                `;
              }).join('') || `<tr><td colspan="6" class="empty-state">No hay movimientos registrados.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.getElementById('dash-go-dispatch')?.addEventListener('click', () => navigate('salidas'));
    document.getElementById('dash-go-entry')?.addEventListener('click', () => navigate('entradas'));
    document.getElementById('dash-go-kardex')?.addEventListener('click', () => navigate('kardex'));
  }

  // 7.2 INVENTARIO Y LOTES PEPS (H7, H8, H9)
  function renderInventario(main) {
    const branchId = state.selectedBranchId;
    const canCreate = state.currentUser.role !== 'VENDEDOR';

    main.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1>Catálogo de Inventario y Lotes PEPS</h1>
          <p>Cada producto se valúa sumando sus lotes activos (FIFO). Nunca por último precio.</p>
        </div>
        ${canCreate ? `<button type="button" class="btn btn-primary" id="btn-new-product">+ Registrar Producto</button>` : ''}
      </div>

      <section class="card">
        <div class="filter-bar mb-2">
          <div class="form-group">
            <label class="form-label" for="inv-search">Buscar SKU o producto</label>
            <input type="text" id="inv-search" class="form-control" placeholder="Ej. HT-MAR-01 o Martillo..." />
          </div>
          <div class="form-group">
            <label class="form-label" for="inv-status-filter">Estado de existencias</label>
            <select id="inv-status-filter" class="form-control">
              <option value="ALL">Todos</option>
              <option value="OPTIMO">Óptimo</option>
              <option value="BAJO">Stock Bajo</option>
              <option value="AGOTADO">Agotado</option>
            </select>
          </div>
        </div>

        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Producto / Ubicación</th>
                <th>Categoría</th>
                <th class="text-right">Stock Total</th>
                <th class="text-right">Precio Venta</th>
                <th class="text-right">Valorización PEPS</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="inv-table-body"></tbody>
          </table>
        </div>
      </section>

      <!-- H7: Tabla de desglose de lotes PEPS activos -->
      <section class="card">
        <div class="card-header">
          <div>
            <h3>Desglose de Inventario por Lotes (Método PEPS / FIFO)</h3>
            <p class="field-hint">Ordenados cronológicamente: los lotes más antiguos se consumen primero en cada salida o venta.</p>
          </div>
        </div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Código Lote</th>
                <th>Fecha Ingreso</th>
                <th>SKU / Producto</th>
                <th>Sucursal</th>
                <th>Origen</th>
                <th class="text-right">Saldo Lote</th>
                <th class="text-right">Costo Unit. Lote</th>
                <th class="text-right">Valor Lote PEPS</th>
              </tr>
            </thead>
            <tbody id="peps-lots-body"></tbody>
          </table>
        </div>
      </section>
    `;

    const renderRows = () => {
      const q = document.getElementById('inv-search').value.trim().toLowerCase();
      const statusF = document.getElementById('inv-status-filter').value;
      const tbody = document.getElementById('inv-table-body');

      const filtered = state.productos.filter(p => {
        const matchQ = !q || p.sku.toLowerCase().includes(q) || p.nombre.toLowerCase().includes(q);
        const stock = getStockForProduct(p.id, branchId);
        const st = stock === 0 ? 'AGOTADO' : (stock <= p.stockMinimo ? 'BAJO' : 'OPTIMO');
        return matchQ && (statusF === 'ALL' || statusF === st);
      });

      tbody.innerHTML = filtered.map(p => {
        const cat = state.categorias.find(c => c.id === p.categoriaId);
        const stock = getStockForProduct(p.id, branchId);
        const pepsVal = getPepsValueForProduct(p.id, branchId);
        const lotsCount = getActiveLots(p.id, branchId).length;
        const badge = stock === 0
          ? `<span class="badge badge-danger">✕ Agotado</span>`
          : stock <= p.stockMinimo
            ? `<span class="badge badge-warning">▲ Stock Bajo</span>`
            : `<span class="badge badge-success">✓ Óptimo</span>`;

        return `
          <tr>
            <td class="mono font-bold">${esc(p.sku)}</td>
            <td>
              <strong>${esc(p.nombre)}</strong>
              <div class="field-hint">Ubicación: ${esc(p.pasillo)} · ${esc(p.estante)} · ${esc(p.nivel)} (${lotsCount} lotes)</div>
            </td>
            <td>${esc(cat?.nombre || '—')}</td>
            <td class="text-right font-bold">${stock} <span class="field-hint">/ mín ${p.stockMinimo}</span></td>
            <td class="text-right mono">${fmtCOP(p.precioVenta)}</td>
            <td class="text-right mono font-bold">${fmtCOP(pepsVal)}</td>
            <td>${badge}</td>
            <td>
              <button type="button" class="btn btn-secondary btn-sm btn-prod-detail" data-id="${p.id}">Ver Ficha y Lotes</button>
            </td>
          </tr>
        `;
      }).join('') || `<tr><td colspan="8" class="empty-state">No se encontraron productos con los criterios seleccionados.</td></tr>`;

      tbody.querySelectorAll('.btn-prod-detail').forEach(b => {
        b.addEventListener('click', () => openProductDetailModal(Number(b.dataset.id)));
      });

      // Render tabla global de lotes PEPS
      const lotsBody = document.getElementById('peps-lots-body');
      const activeLots = state.lotes
        .filter(l => l.cantidadDisponible > 0 && (branchId === 0 || l.sucursalId === branchId))
        .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

      lotsBody.innerHTML = activeLots.map(l => {
        const prod = state.productos.find(p => p.id === l.productoId);
        const suc = state.sucursales.find(s => s.id === l.sucursalId);
        return `
          <tr>
            <td class="mono font-bold">${esc(l.codigo)}</td>
            <td>${fmtDate(l.fecha)}</td>
            <td><span class="mono">${esc(prod?.sku)}</span> — ${esc(prod?.nombre)}</td>
            <td>${esc(suc?.nombre)}</td>
            <td><span class="badge badge-info">${MOV_LABELS[l.origen] || l.origen}</span></td>
            <td class="text-right font-bold">${l.cantidadDisponible} / ${l.cantidadInicial}</td>
            <td class="text-right mono">${fmtCOP(l.costoUnitario)}</td>
            <td class="text-right mono font-bold">${fmtCOP(l.cantidadDisponible * l.costoUnitario)}</td>
          </tr>
        `;
      }).join('') || `<tr><td colspan="8" class="empty-state">No hay lotes activos en la sucursal seleccionada.</td></tr>`;
    };

    document.getElementById('inv-search').addEventListener('input', renderRows);
    document.getElementById('inv-status-filter').addEventListener('change', renderRows);
    document.getElementById('btn-new-product')?.addEventListener('click', openNewProductModal);
    renderRows();
  }

  function openProductDetailModal(prodId) {
    const p = state.productos.find(x => x.id === prodId);
    if (!p) return;
    const branchId = state.selectedBranchId;
    const cat = state.categorias.find(c => c.id === p.categoriaId);
    const prov = state.proveedores.find(pr => pr.id === p.proveedorId);
    const lots = getActiveLots(p.id, branchId);
    const stock = getStockForProduct(p.id, branchId);
    const pepsVal = getPepsValueForProduct(p.id, branchId);
    const hist = state.movimientos.filter(m =>
      (branchId === 0 || m.sucursalId === branchId) &&
      m.detalles.some(d => d.productoId === p.id)
    ).slice().reverse();

    openModal({
      title: `Ficha Técnica: ${esc(p.sku)} — ${esc(p.nombre)}`,
      size: 'modal-lg',
      bodyHtml: `
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">Stock Disponible</span>
            <span class="kpi-value">${stock} uds</span>
            <span class="kpi-sub">Stock mínimo: ${p.stockMinimo} uds</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Valorización PEPS</span>
            <span class="kpi-value">${fmtCOP(pepsVal)}</span>
            <span class="kpi-sub">Precio venta: ${fmtCOP(p.precioVenta)}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Ubicación Física</span>
            <span class="kpi-value" style="font-size:1.15rem;">${esc(p.pasillo)} · ${esc(p.estante)} · ${esc(p.nivel)}</span>
            <span class="kpi-sub">${esc(cat?.nombre)} · ${esc(prov?.razonSocial)}</span>
          </div>
        </div>

        <h4>Lotes Activos PEPS / FIFO</h4>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>Lote</th><th>Fecha Ingreso</th><th>Origen</th><th class="text-right">Disponible</th><th class="text-right">Costo Unit.</th><th class="text-right">Valor Lote</th></tr>
            </thead>
            <tbody>
              ${lots.map(l => `
                <tr>
                  <td class="mono">${esc(l.codigo)}</td>
                  <td>${fmtDate(l.fecha)}</td>
                  <td>${MOV_LABELS[l.origen] || l.origen}</td>
                  <td class="text-right font-bold">${l.cantidadDisponible}</td>
                  <td class="text-right mono">${fmtCOP(l.costoUnitario)}</td>
                  <td class="text-right mono font-bold">${fmtCOP(l.cantidadDisponible * l.costoUnitario)}</td>
                </tr>
              `).join('') || `<tr><td colspan="6" class="empty-state">Sin existencias activas en lotes.</td></tr>`}
            </tbody>
          </table>
        </div>

        <h4>Historial de Movimientos del SKU</h4>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>Fecha</th><th>Referencia</th><th>Tipo</th><th class="text-right">Cantidad</th><th class="text-right">Costo PEPS</th></tr>
            </thead>
            <tbody>
              ${hist.map(m => {
                const det = m.detalles.find(d => d.productoId === p.id);
                return `
                  <tr>
                    <td>${fmtDate(m.fecha)}</td>
                    <td class="mono">${esc(m.referencia)}</td>
                    <td>${MOV_LABELS[m.tipo] || m.tipo}</td>
                    <td class="text-right font-bold">${det.cantidad}</td>
                    <td class="text-right mono">${fmtCOP(det.costoPeps)}</td>
                  </tr>
                `;
              }).join('') || `<tr><td colspan="5" class="empty-state">Sin movimientos registrados.</td></tr>`}
            </tbody>
          </table>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-primary" id="btn-close-detail">Cerrar</button>`
    });
    document.getElementById('btn-close-detail').addEventListener('click', closeModal);
  }

  // H8 y H9: Registro de producto con validación reactiva + INVENTARIO_INICIAL automático
  function openNewProductModal() {
    const activeSucs = state.sucursales.filter(s => s.estado === 'ACTIVA');
    const defaultSuc = state.selectedBranchId || state.currentUser.sucursalId || activeSucs[0]?.id || 1;

    openModal({
      title: 'Registrar Nuevo Producto (RF-006 / H8)',
      size: 'modal-lg',
      bodyHtml: `
        <div class="alert-banner">
          <span>ℹ️</span>
          <div>Si ingresas un <strong>Stock Inicial &gt; 0</strong>, el sistema creará automáticamente el movimiento <code class="mono">INVENTARIO_INICIAL</code> en el Kárdex y el lote de apertura PEPS (H8).</div>
        </div>
        <form id="form-new-prod" class="form-grid" novalidate>
          <div class="form-group">
            <label class="form-label" for="np-sku">SKU (auto-mayúsculas) <span class="req">*</span></label>
            <input type="text" id="np-sku" class="form-control mono" placeholder="EJ. EL-TAL-05" required />
            <div class="field-feedback" id="err-np-sku"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-name">Nombre del producto <span class="req">*</span></label>
            <input type="text" id="np-name" class="form-control" placeholder="Ej. Taladro Percutor 1/2" required />
            <div class="field-feedback" id="err-np-name"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-cat">Categoría <span class="req">*</span></label>
            <select id="np-cat" class="form-control" required>
              ${state.categorias.filter(c => c.estado === 'ACTIVA').map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-prov">Proveedor <span class="req">*</span></label>
            <select id="np-prov" class="form-control" required>
              ${state.proveedores.map(pr => `<option value="${pr.id}">${esc(pr.razonSocial)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-buy">Costo de compra (COP) <span class="req">*</span></label>
            <input type="text" id="np-buy" class="form-control mono" placeholder="$ 25.000" required />
            <div class="field-feedback" id="err-np-buy"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-sell">Precio de venta (COP) <span class="req">*</span></label>
            <input type="text" id="np-sell" class="form-control mono" placeholder="$ 38.000" required />
            <div class="field-feedback" id="err-np-sell"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-min">Stock mínimo (RN-011) <span class="req">*</span></label>
            <input type="number" id="np-min" class="form-control" min="1" value="5" required />
            <div class="field-feedback" id="err-np-min"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-init">Stock inicial (opcional)</label>
            <input type="number" id="np-init" class="form-control" min="0" value="0" />
            <div class="field-feedback" id="err-np-init"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-suc">Sucursal para stock inicial</label>
            <select id="np-suc" class="form-control" ${state.currentUser.role !== 'ADMINISTRADOR' ? 'disabled' : ''}>
              ${activeSucs.map(s => `<option value="${s.id}" ${s.id === defaultSuc ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="np-loc">Ubicación (Pasillo / Estante / Nivel)</label>
            <input type="text" id="np-loc" class="form-control" value="P-01 / E-01 / N-01" />
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="np-cancel">Cancelar</button>
        <button type="button" class="btn btn-primary" id="np-save" disabled>Guardar Producto</button>
      `
    });

    const skuEl = document.getElementById('np-sku');
    const nameEl = document.getElementById('np-name');
    const buyEl = document.getElementById('np-buy');
    const sellEl = document.getElementById('np-sell');
    const minEl = document.getElementById('np-min');
    const initEl = document.getElementById('np-init');
    const saveBtn = document.getElementById('np-save');

    const validateForm = () => {
      skuEl.value = skuEl.value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
      const sku = skuEl.value.trim();
      const dupSku = state.productos.some(p => p.sku === sku);
      const vSku = setFieldValidity(skuEl, document.getElementById('err-np-sku'), sku.length >= 3 && !dupSku,
        dupSku ? 'Este SKU ya existe en el catálogo.' : (sku.length < 3 ? 'Mínimo 3 caracteres (ej. HT-001).' : 'SKU disponible'));

      const name = nameEl.value.trim();
      const vName = setFieldValidity(nameEl, document.getElementById('err-np-name'), name.length >= 3,
        name.length < 3 ? 'Ingresa un nombre descriptivo (mín. 3 letras).' : '');

      const buy = parseCOP(buyEl.value);
      const vBuy = setFieldValidity(buyEl, document.getElementById('err-np-buy'), buy > 0,
        buy <= 0 ? 'El costo de compra debe ser mayor a $ 0.' : '');

      const sell = parseCOP(sellEl.value);
      const vSell = setFieldValidity(sellEl, document.getElementById('err-np-sell'), sell > buy && sell > 0,
        sell <= buy ? 'RN-007: El precio de venta debe ser mayor al costo de compra.' : `Margen: ${fmtCOP(sell - buy)}`);

      const minVal = parseInt(minEl.value, 10);
      const vMin = setFieldValidity(minEl, document.getElementById('err-np-min'), !isNaN(minVal) && minVal > 0,
        'RN-011: El stock mínimo debe ser mayor a cero.');

      const initVal = parseInt(initEl.value, 10);
      const vInit = setFieldValidity(initEl, document.getElementById('err-np-init'), !isNaN(initVal) && initVal >= 0,
        'La cantidad inicial no puede ser negativa.');

      saveBtn.disabled = !(vSku && vName && vBuy && vSell && vMin && vInit);
    };

    [skuEl, nameEl, minEl, initEl].forEach(el => el.addEventListener('input', validateForm));
    [buyEl, sellEl].forEach(el => {
      el.addEventListener('input', () => { applyCOPMask(el); validateForm(); });
    });

    document.getElementById('np-cancel').addEventListener('click', closeModal);
    saveBtn.addEventListener('click', () => {
      const id = state.nextIds.producto++;
      const buy = parseCOP(buyEl.value);
      const sell = parseCOP(sellEl.value);
      const initQty = parseInt(initEl.value, 10) || 0;
      const sucId = Number(document.getElementById('np-suc').value);
      const locParts = document.getElementById('np-loc').value.split('/').map(s => s.trim());

      state.productos.push({
        id,
        sku: skuEl.value.trim(),
        nombre: nameEl.value.trim(),
        descripcion: '',
        categoriaId: Number(document.getElementById('np-cat').value),
        proveedorId: Number(document.getElementById('np-prov').value),
        precioCompraRef: buy,
        precioVenta: sell,
        stockMinimo: parseInt(minEl.value, 10),
        pasillo: locParts[0] || 'P-01',
        estante: locParts[1] || 'E-01',
        nivel: locParts[2] || 'N-01'
      });

      // H8: Si trae stock inicial > 0, crear lote PEPS y movimiento INVENTARIO_INICIAL
      if (initQty > 0) {
        const lotCode = `LOT-INI-${String(state.nextIds.lote).padStart(3, '0')}`;
        const now = new Date().toISOString();
        state.lotes.push({
          id: state.nextIds.lote++,
          codigo: lotCode,
          productoId: id,
          sucursalId: sucId,
          fecha: now,
          cantidadInicial: initQty,
          cantidadDisponible: initQty,
          costoUnitario: buy,
          origen: 'INVENTARIO_INICIAL'
        });
        state.movimientos.push({
          id: state.nextIds.mov++,
          tipo: 'INVENTARIO_INICIAL',
          fecha: now,
          sucursalId: sucId,
          usuarioId: state.currentUser.id,
          proveedorId: Number(document.getElementById('np-prov').value),
          referencia: `INI-2026-${String(state.nextIds.mov).padStart(3, '0')}`,
          medioPago: null,
          totalVenta: 0,
          costoTotalPeps: initQty * buy,
          observaciones: `Apertura automática por alta de producto (${lotCode})`,
          detalles: [{
            productoId: id, cantidad: initQty, precioUnitario: buy, costoPeps: initQty * buy,
            lotesUsados: [{ codigo: lotCode, cantidad: initQty, costoUnitario: buy }]
          }]
        });
        showToast(`Producto creado con lote ${lotCode} y movimiento INVENTARIO_INICIAL en Kárdex.`, 'success');
      } else {
        showToast('Producto registrado en el catálogo con existencia inicial en 0.', 'success');
      }

      closeModal();
      updateBellBadge();
      renderSidebar();
      renderView();
    });
  }

  // 7.3 ENTRADAS DE INVENTARIO (MULTIPRODUCTO + CREACIÓN DE LOTES PEPS)
  function renderEntradas(main) {
    const activeSucs = state.sucursales.filter(s => s.estado === 'ACTIVA');
    const defaultSuc = state.selectedBranchId || state.currentUser.sucursalId || activeSucs[0]?.id || 1;

    main.innerHTML = `
      <div>
        <h1>Registro de Entradas de Inventario (RF-007)</h1>
        <p>Cada línea ingresada crea un nuevo <strong>lote PEPS</strong> con su fecha y costo unitario real de compra.</p>
      </div>

      <section class="card">
        <div class="form-grid mb-2">
          <div class="form-group">
            <label class="form-label" for="ent-suc">Sucursal destino <span class="req">*</span></label>
            <select id="ent-suc" class="form-control" ${state.currentUser.role !== 'ADMINISTRADOR' ? 'disabled' : ''}>
              ${activeSucs.map(s => `<option value="${s.id}" ${s.id === defaultSuc ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="ent-prov">Proveedor <span class="req">*</span></label>
            <select id="ent-prov" class="form-control">
              ${state.proveedores.map(p => `<option value="${p.id}">${esc(p.razonSocial)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="ent-ref">N.º Orden / Remisión <span class="req">*</span></label>
            <input type="text" id="ent-ref" class="form-control mono" value="OC-2026-${String(state.nextIds.mov + 10).padStart(3, '0')}" />
          </div>
        </div>

        <hr style="border:none; border-top:1px solid var(--border-subtle); margin:16px 0;" />

        <div class="form-grid items-center">
          <div class="form-group">
            <label class="form-label" for="ent-prod">Producto</label>
            <select id="ent-prod" class="form-control">
              ${state.productos.map(p => `<option value="${p.id}">${esc(p.sku)} — ${esc(p.nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="ent-qty">Cantidad a ingresar</label>
            <input type="number" id="ent-qty" class="form-control" min="1" value="10" />
            <div class="field-feedback" id="err-ent-qty"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="ent-cost">Costo unitario del lote (COP)</label>
            <input type="text" id="ent-cost" class="form-control mono" value="${fmtCOP(state.productos[0]?.precioCompraRef || 10000)}" />
            <div class="field-feedback" id="err-ent-cost"></div>
          </div>
          <div class="form-group" style="justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" id="btn-add-entry-line">+ Agregar Línea</button>
          </div>
        </div>

        <div class="table-wrapper mt-2">
          <table>
            <thead>
              <tr><th>SKU</th><th>Producto</th><th class="text-right">Cantidad</th><th class="text-right">Costo Unit. Lote</th><th class="text-right">Subtotal</th><th>Acción</th></tr>
            </thead>
            <tbody id="ent-cart-body"></tbody>
          </table>
        </div>

        <div class="flex flex-wrap items-center justify-between mt-2 gap-2">
          <div><strong>Total Entrada:</strong> <span class="mono font-bold" id="ent-total-label">$ 0</span></div>
          <button type="button" class="btn btn-success" id="btn-confirm-entry" disabled>Confirmar Entrada y Crear Lotes PEPS</button>
        </div>
      </section>
    `;

    const prodSel = document.getElementById('ent-prod');
    const costEl = document.getElementById('ent-cost');
    const qtyEl = document.getElementById('ent-qty');

    prodSel.addEventListener('change', () => {
      const p = state.productos.find(x => x.id === Number(prodSel.value));
      if (p) costEl.value = fmtCOP(p.precioCompraRef);
    });
    costEl.addEventListener('input', () => applyCOPMask(costEl));

    const renderCart = () => {
      const tbody = document.getElementById('ent-cart-body');
      const total = state.entryCart.reduce((acc, i) => acc + i.cantidad * i.costoUnitario, 0);
      document.getElementById('ent-total-label').textContent = fmtCOP(total);
      document.getElementById('btn-confirm-entry').disabled = state.entryCart.length === 0;

      tbody.innerHTML = state.entryCart.map((item, idx) => {
        const p = state.productos.find(x => x.id === item.productoId);
        return `
          <tr>
            <td class="mono">${esc(p.sku)}</td>
            <td>${esc(p.nombre)}</td>
            <td class="text-right font-bold">${item.cantidad}</td>
            <td class="text-right mono">${fmtCOP(item.costoUnitario)}</td>
            <td class="text-right mono font-bold">${fmtCOP(item.cantidad * item.costoUnitario)}</td>
            <td><button type="button" class="btn btn-outline-danger btn-sm btn-rem-ent" data-idx="${idx}">Quitar</button></td>
          </tr>
        `;
      }).join('') || `<tr><td colspan="6" class="empty-state">Agrega uno o más productos para registrar la entrada.</td></tr>`;

      tbody.querySelectorAll('.btn-rem-ent').forEach(b => {
        b.addEventListener('click', () => { state.entryCart.splice(Number(b.dataset.idx), 1); renderCart(); });
      });
    };

    document.getElementById('btn-add-entry-line').addEventListener('click', () => {
      const qty = parseInt(qtyEl.value, 10);
      const cost = parseCOP(costEl.value);
      const vQty = setFieldValidity(qtyEl, document.getElementById('err-ent-qty'), !isNaN(qty) && qty > 0, 'La cantidad debe ser mayor a 0.');
      const vCost = setFieldValidity(costEl, document.getElementById('err-ent-cost'), cost > 0, 'El costo unitario debe ser mayor a $ 0.');
      if (!vQty || !vCost) return;

      state.entryCart.push({ productoId: Number(prodSel.value), cantidad: qty, costoUnitario: cost });
      renderCart();
      showToast('Línea agregada a la orden de entrada.', 'info');
    });

    document.getElementById('btn-confirm-entry').addEventListener('click', () => {
      const sucId = Number(document.getElementById('ent-suc').value);
      const provId = Number(document.getElementById('ent-prov').value);
      const ref = document.getElementById('ent-ref').value.trim() || `OC-2026-${state.nextIds.mov}`;
      const now = new Date().toISOString();
      const detalles = [];
      let totalCosto = 0;

      state.entryCart.forEach(item => {
        const lotCode = `LOT-2026-${String(state.nextIds.lote).padStart(3, '0')}`;
        state.lotes.push({
          id: state.nextIds.lote++,
          codigo: lotCode,
          productoId: item.productoId,
          sucursalId: sucId,
          fecha: now,
          cantidadInicial: item.cantidad,
          cantidadDisponible: item.cantidad,
          costoUnitario: item.costoUnitario,
          origen: 'ENTRADA_COMPRA'
        });
        // Limpiar alerta gestionada si vuelve a tener stock
        delete state.managedAlerts[`${item.productoId}-${sucId}`];
        const sub = item.cantidad * item.costoUnitario;
        totalCosto += sub;
        detalles.push({
          productoId: item.productoId, cantidad: item.cantidad, precioUnitario: item.costoUnitario,
          costoPeps: sub, lotesUsados: [{ codigo: lotCode, cantidad: item.cantidad, costoUnitario: item.costoUnitario }]
        });
      });

      state.movimientos.push({
        id: state.nextIds.mov++,
        tipo: 'ENTRADA_COMPRA',
        fecha: now,
        sucursalId: sucId,
        usuarioId: state.currentUser.id,
        proveedorId: provId,
        referencia: ref,
        medioPago: null,
        totalVenta: 0,
        costoTotalPeps: totalCosto,
        observaciones: `Entrada multiproducto (${detalles.length} lotes creados)`,
        detalles
      });

      state.entryCart = [];
      showToast(`Entrada ${ref} confirmada. Se crearon ${detalles.length} lote(s) PEPS.`, 'success');
      updateBellBadge();
      renderSidebar();
      renderView();
    });

    renderCart();
  }

  // 7.4 SALIDAS Y VENTAS MULTIPRODUCTO MAESTRO-DETALLE CON LIQUIDACIÓN PEPS (H12, RF-008, RF-009)
  function renderSalidas(main) {
    const activeSucs = state.sucursales.filter(s => s.estado === 'ACTIVA');
    const defaultSuc = state.selectedBranchId || state.currentUser.sucursalId || activeSucs[0]?.id || 1;
    const isSeller = state.currentUser.role === 'VENDEDOR';

    main.innerHTML = `
      <div>
        <h1>Salidas y Ventas Multiproducto (Maestro-Detalle PEPS)</h1>
        <p>Agrega múltiples productos en una sola operación. El costo se liquida automáticamente por consumo real de lotes <strong>PEPS/FIFO</strong> (H12).</p>
      </div>

      <section class="card">
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="sal-suc">Sucursal de despacho <span class="req">*</span></label>
            <select id="sal-suc" class="form-control" ${state.currentUser.role !== 'ADMINISTRADOR' ? 'disabled' : ''}>
              ${activeSucs.map(s => `<option value="${s.id}" ${s.id === defaultSuc ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="sal-type">Tipo de salida (RN-005) <span class="req">*</span></label>
            <select id="sal-type" class="form-control">
              <option value="SALIDA_VENTA">Venta (Facturación mostrador)</option>
              ${!isSeller ? `
                <option value="SALIDA_DANO_PERDIDA">Daño / Pérdida</option>
                <option value="SALIDA_DEVOLUCION">Devolución a Proveedor</option>
                <option value="SALIDA_AJUSTE">Ajuste de Inventario</option>
              ` : ''}
            </select>
          </div>
          <div class="form-group" id="sal-pay-group">
            <label class="form-label" for="sal-pay">Medio de pago</label>
            <select id="sal-pay" class="form-control">
              <option value="EFECTIVO">Efectivo</option>
              <option value="TARJETA">Tarjeta Débito/Crédito</option>
              <option value="TRANSFERENCIA">Transferencia</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="sal-ref">Referencia / Comprobante</label>
            <input type="text" id="sal-ref" class="form-control mono" value="FAC-2026-${String(state.nextIds.mov + 90).padStart(3, '0')}" />
          </div>
        </div>

        <hr style="border:none; border-top:1px solid var(--border-subtle); margin:16px 0;" />

        <h3>Agregar Productos al Despacho</h3>
        <div class="form-grid mt-1">
          <div class="form-group">
            <label class="form-label" for="sal-prod">Producto con existencia en sucursal</label>
            <select id="sal-prod" class="form-control"></select>
            <div class="field-hint" id="sal-prod-avail"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="sal-qty">Cantidad</label>
            <input type="number" id="sal-qty" class="form-control" min="1" value="1" />
            <div class="field-feedback" id="err-sal-qty"></div>
          </div>
          <div class="form-group" style="justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" id="btn-add-sal-line">+ Agregar al Despacho</button>
          </div>
        </div>

        <div class="table-wrapper mt-2">
          <table>
            <thead>
              <tr>
                <th>SKU / Producto</th>
                <th class="text-right">Cant.</th>
                <th>Lotes PEPS a Consumir</th>
                <th class="text-right">Costo PEPS Real</th>
                <th class="text-right">Subtotal Venta</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody id="sal-cart-body"></tbody>
          </table>
        </div>

        <div class="flex flex-wrap items-center justify-between mt-2 gap-2">
          <div class="flex flex-wrap gap-2">
            <div><span class="text-muted">Costo PEPS Total:</span> <strong class="mono" id="sal-cost-total">$ 0</strong></div>
            <div><span class="text-muted">Total Factura Venta:</span> <strong class="mono" style="font-size:1.15rem; color:var(--primary);" id="sal-sell-total">$ 0</strong></div>
            <div><span class="text-muted">Margen Bruto PEPS:</span> <strong class="mono" style="color:var(--success);" id="sal-margin-total">$ 0</strong></div>
          </div>
          <button type="button" class="btn btn-primary" id="btn-confirm-sal" disabled>
            Confirmar Despacho y Liquidar PEPS
          </button>
        </div>
      </section>
    `;

    const sucSel = document.getElementById('sal-suc');
    const typeSel = document.getElementById('sal-type');
    const prodSel = document.getElementById('sal-prod');
    const qtyEl = document.getElementById('sal-qty');

    const refreshProductsSelect = () => {
      const sucId = Number(sucSel.value);
      prodSel.innerHTML = state.productos.map(p => {
        const stock = getStockForProduct(p.id, sucId);
        return `<option value="${p.id}">${esc(p.sku)} — ${esc(p.nombre)} (Disp: ${stock})</option>`;
      }).join('');
      updateAvailHint();
    };

    const getAlreadyInCart = (prodId) =>
      state.dispatchCart.filter(i => i.productoId === prodId).reduce((a, b) => a + b.cantidad, 0);

    const updateAvailHint = () => {
      const sucId = Number(sucSel.value);
      const prodId = Number(prodSel.value);
      const stock = getStockForProduct(prodId, sucId);
      const inCart = getAlreadyInCart(prodId);
      const rem = Math.max(0, stock - inCart);
      document.getElementById('sal-prod-avail').textContent = `Disponible restante en sucursal: ${rem} uds (En despacho: ${inCart})`;
    };

    const renderCart = () => {
      const sucId = Number(sucSel.value);
      const isSale = typeSel.value === 'SALIDA_VENTA';
      document.getElementById('sal-pay-group').classList.toggle('hidden', !isSale);

      const tbody = document.getElementById('sal-cart-body');
      let sumCost = 0;
      let sumSell = 0;

      tbody.innerHTML = state.dispatchCart.map((item, idx) => {
        const p = state.productos.find(x => x.id === item.productoId);
        const sim = simulatePepsConsumption(item.productoId, sucId, item.cantidad);
        const sellSub = isSale ? item.cantidad * p.precioVenta : 0;
        sumCost += sim.costoTotal;
        sumSell += sellSub;

        const lotsHtml = sim.breakdown.map(b =>
          `<div class="field-hint mono">${esc(b.codigo)}: ${b.cantidad} × ${fmtCOP(b.costoUnitario)}</div>`
        ).join('');

        return `
          <tr>
            <td><strong>${esc(p.sku)}</strong> — ${esc(p.nombre)}</td>
            <td class="text-right font-bold">${item.cantidad}</td>
            <td>${lotsHtml}</td>
            <td class="text-right mono">${fmtCOP(sim.costoTotal)}</td>
            <td class="text-right mono font-bold">${isSale ? fmtCOP(sellSub) : '—'}</td>
            <td><button type="button" class="btn btn-outline-danger btn-sm btn-rem-sal" data-idx="${idx}">Quitar</button></td>
          </tr>
        `;
      }).join('') || `<tr><td colspan="6" class="empty-state">Agrega los productos del despacho en conjunto.</td></tr>`;

      document.getElementById('sal-cost-total').textContent = fmtCOP(sumCost);
      document.getElementById('sal-sell-total').textContent = isSale ? fmtCOP(sumSell) : '—';
      document.getElementById('sal-margin-total').textContent = isSale ? fmtCOP(sumSell - sumCost) : '—';
      document.getElementById('btn-confirm-sal').disabled = state.dispatchCart.length === 0;

      tbody.querySelectorAll('.btn-rem-sal').forEach(b => {
        b.addEventListener('click', () => {
          state.dispatchCart.splice(Number(b.dataset.idx), 1);
          renderCart();
          updateAvailHint();
        });
      });
    };

    sucSel.addEventListener('change', () => {
      state.dispatchCart = [];
      refreshProductsSelect();
      renderCart();
    });
    typeSel.addEventListener('change', renderCart);
    prodSel.addEventListener('change', updateAvailHint);

    document.getElementById('btn-add-sal-line').addEventListener('click', () => {
      const sucId = Number(sucSel.value);
      const prodId = Number(prodSel.value);
      const qty = parseInt(qtyEl.value, 10);
      const stock = getStockForProduct(prodId, sucId);
      const inCart = getAlreadyInCart(prodId);

      if (isNaN(qty) || qty <= 0) {
        setFieldValidity(qtyEl, document.getElementById('err-sal-qty'), false, 'La cantidad debe ser mayor a 0.');
        return;
      }
      if (qty + inCart > stock) {
        setFieldValidity(qtyEl, document.getElementById('err-sal-qty'), false, `Existencia insuficiente (máx. disponible: ${stock - inCart} uds).`);
        return;
      }
      setFieldValidity(qtyEl, document.getElementById('err-sal-qty'), true, 'Cantidad validada contra lotes PEPS.');

      const existing = state.dispatchCart.find(i => i.productoId === prodId);
      if (existing) existing.cantidad += qty;
      else state.dispatchCart.push({ productoId: prodId, cantidad: qty });

      renderCart();
      updateAvailHint();
    });

    document.getElementById('btn-confirm-sal').addEventListener('click', () => {
      const sucId = Number(sucSel.value);
      const tipo = typeSel.value;
      const isSale = tipo === 'SALIDA_VENTA';
      const ref = document.getElementById('sal-ref').value.trim() || `MOV-2026-${state.nextIds.mov}`;
      const medioPago = isSale ? document.getElementById('sal-pay').value : null;
      const now = new Date().toISOString();

      const detalles = [];
      let totalVenta = 0;
      let costoTotalPeps = 0;

      for (const item of state.dispatchCart) {
        const p = state.productos.find(x => x.id === item.productoId);
        const res = applyPepsConsumption(item.productoId, sucId, item.cantidad);
        if (!res.ok) {
          showToast(`Stock insuficiente para ${p.sku}. Operación revertida.`, 'danger');
          return;
        }
        const subVenta = isSale ? item.cantidad * p.precioVenta : 0;
        totalVenta += subVenta;
        costoTotalPeps += res.costoTotal;
        detalles.push({
          productoId: item.productoId,
          cantidad: item.cantidad,
          precioUnitario: isSale ? p.precioVenta : 0,
          costoPeps: res.costoTotal,
          lotesUsados: res.breakdown
        });
      }

      const mov = {
        id: state.nextIds.mov++,
        tipo, fecha: now, sucursalId: sucId, usuarioId: state.currentUser.id,
        proveedorId: null, referencia: ref, medioPago, totalVenta, costoTotalPeps,
        observaciones: `Despacho multiproducto (${detalles.length} referencias) liquidado por PEPS`,
        detalles
      };
      state.movimientos.push(mov);
      state.dispatchCart = [];

      updateBellBadge();
      renderSidebar();
      showToast(`Operación ${ref} registrada con liquidación exacta PEPS.`, 'success');
      openReceiptModal(mov);
      renderView();
    });

    refreshProductsSelect();
    renderCart();
  }

  function openReceiptModal(mov) {
    const suc = state.sucursales.find(s => s.id === mov.sucursalId);
    const usr = state.usuarios.find(u => u.id === mov.usuarioId);
    openModal({
      title: `Comprobante ${esc(mov.referencia)} — ${MOV_LABELS[mov.tipo]}`,
      size: 'modal-lg',
      bodyHtml: `
        <div class="flex flex-wrap justify-between gap-2">
          <div>
            <div><strong>Sucursal:</strong> ${esc(suc?.nombre)}</div>
            <div><strong>Responsable:</strong> ${esc(usr?.nombre)}</div>
          </div>
          <div class="text-right">
            <div><strong>Fecha:</strong> ${fmtDate(mov.fecha)}</div>
            ${mov.medioPago ? `<div><strong>Medio de pago:</strong> ${esc(mov.medioPago)}</div>` : ''}
          </div>
        </div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>Producto</th><th class="text-right">Cant.</th><th>Trazabilidad Lotes PEPS</th><th class="text-right">Costo PEPS</th><th class="text-right">Total Venta</th></tr>
            </thead>
            <tbody>
              ${mov.detalles.map(d => {
                const p = state.productos.find(x => x.id === d.productoId);
                return `
                  <tr>
                    <td><span class="mono">${esc(p?.sku)}</span> — ${esc(p?.nombre)}</td>
                    <td class="text-right font-bold">${d.cantidad}</td>
                    <td>${d.lotesUsados.map(l => `<div class="field-hint mono">${esc(l.codigo)}: ${l.cantidad} × ${fmtCOP(l.costoUnitario)}</div>`).join('')}</td>
                    <td class="text-right mono">${fmtCOP(d.costoPeps)}</td>
                    <td class="text-right mono font-bold">${mov.totalVenta > 0 ? fmtCOP(d.cantidad * d.precioUnitario) : '—'}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="flex justify-between items-center">
          <div><strong>Costo Total PEPS:</strong> <span class="mono">${fmtCOP(mov.costoTotalPeps)}</span></div>
          ${mov.totalVenta > 0 ? `<div style="font-size:1.15rem;"><strong>Total Cobrado:</strong> <span class="mono" style="color:var(--primary);">${fmtCOP(mov.totalVenta)}</span></div>` : ''}
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-primary" id="rcp-close">Aceptar</button>`
    });
    document.getElementById('rcp-close').addEventListener('click', closeModal);
  }

  // 7.5 KÁRDEX Y CONSULTAS AVANZADAS (RF-010, RF-012)
  function renderKardex(main) {
    main.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1>Kárdex Transaccional y Reporte de Inventario</h1>
          <p>Consulta multicriterio por texto, tipo de movimiento y rango de fechas.</p>
        </div>
        <button type="button" class="btn btn-secondary" id="btn-export-kardex">⬇ Exportar CSV</button>
      </div>

      <section class="card">
        <div class="filter-bar mb-2">
          <div class="form-group">
            <label class="form-label" for="kx-q">Buscar referencia / SKU</label>
            <input type="text" id="kx-q" class="form-control" placeholder="Ej. FAC-2026 o INI..." />
          </div>
          <div class="form-group">
            <label class="form-label" for="kx-type">Tipo de movimiento</label>
            <select id="kx-type" class="form-control">
              <option value="ALL">Todos</option>
              ${Object.entries(MOV_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="kx-range">Rango de fecha</label>
            <select id="kx-range" class="form-control">
              <option value="ALL">Todo el historial</option>
              <option value="TODAY">Hoy</option>
              <option value="7D">Últimos 7 días</option>
              <option value="30D">Últimos 30 días</option>
            </select>
          </div>
        </div>

        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>Fecha</th><th>Referencia</th><th>Tipo</th><th>Sucursal</th><th>Ítems</th><th class="text-right">Costo PEPS</th><th class="text-right">Venta</th><th>Detalle</th></tr>
            </thead>
            <tbody id="kx-body"></tbody>
          </table>
        </div>
      </section>
    `;

    const filterMovs = () => {
      const q = document.getElementById('kx-q').value.trim().toLowerCase();
      const t = document.getElementById('kx-type').value;
      const range = document.getElementById('kx-range').value;
      const now = Date.now();
      return state.movimientos.filter(m => {
        if (state.selectedBranchId !== 0 && m.sucursalId !== state.selectedBranchId) return false;
        if (t !== 'ALL' && m.tipo !== t) return false;
        if (range === 'TODAY' && fmtDateShort(m.fecha) !== fmtDateShort(new Date().toISOString())) return false;
        if (range === '7D' && (now - new Date(m.fecha).getTime()) > 7 * 86400000) return false;
        if (range === '30D' && (now - new Date(m.fecha).getTime()) > 30 * 86400000) return false;
        if (q) {
          const hitRef = m.referencia.toLowerCase().includes(q) || (m.observaciones || '').toLowerCase().includes(q);
          const hitProd = m.detalles.some(d => {
            const p = state.productos.find(x => x.id === d.productoId);
            return p && (p.sku.toLowerCase().includes(q) || p.nombre.toLowerCase().includes(q));
          });
          if (!hitRef && !hitProd) return false;
        }
        return true;
      }).slice().reverse();
    };

    const draw = () => {
      const list = filterMovs();
      const tbody = document.getElementById('kx-body');
      tbody.innerHTML = list.map(m => {
        const suc = state.sucursales.find(s => s.id === m.sucursalId);
        return `
          <tr>
            <td>${fmtDate(m.fecha)}</td>
            <td class="mono font-bold">${esc(m.referencia)}</td>
            <td><span class="badge ${m.tipo.startsWith('SALIDA') ? 'badge-warning' : 'badge-info'}">${MOV_LABELS[m.tipo]}</span></td>
            <td>${esc(suc?.nombre)}</td>
            <td>${m.detalles.length} ref(s)</td>
            <td class="text-right mono">${fmtCOP(m.costoTotalPeps)}</td>
            <td class="text-right mono font-bold">${m.totalVenta > 0 ? fmtCOP(m.totalVenta) : '—'}</td>
            <td><button type="button" class="btn btn-secondary btn-sm btn-kx-det" data-id="${m.id}">Comprobante</button></td>
          </tr>
        `;
      }).join('') || `<tr><td colspan="8" class="empty-state">No hay información disponible para los criterios seleccionados.</td></tr>`;

      tbody.querySelectorAll('.btn-kx-det').forEach(b => {
        b.addEventListener('click', () => {
          const mov = state.movimientos.find(x => x.id === Number(b.dataset.id));
          if (mov) openReceiptModal(mov);
        });
      });
    };

    ['kx-q', 'kx-type', 'kx-range'].forEach(id => document.getElementById(id).addEventListener('input', draw));
    document.getElementById('btn-export-kardex').addEventListener('click', () => {
      const rows = filterMovs().map(m => [fmtDate(m.fecha), m.referencia, MOV_LABELS[m.tipo], m.costoTotalPeps, m.totalVenta].join(','));
      downloadCSV('kardex_sgib.csv', 'Fecha,Referencia,Tipo,CostoPEPS,TotalVenta\n' + rows.join('\n'));
    });
    draw();
  }

  // 7.6 CATEGORÍAS POR SUCURSAL Y PROVEEDORES (RF-004, RF-005, RN-006, RN-010)
  function renderCatalogos(main) {
    const branchId = state.selectedBranchId;
    const cats = state.categorias.filter(c => branchId === 0 || c.sucursalId === branchId);

    main.innerHTML = `
      <div>
        <h1>Categorías y Proveedores</h1>
        <p>Categorías independientes por sucursal (RN-010) con protección contra eliminación si tienen productos asociados (RN-006).</p>
      </div>

      <section class="card">
        <div class="card-header">
          <h3>Categorías</h3>
          <button type="button" class="btn btn-primary btn-sm" id="btn-new-cat">+ Nueva Categoría</button>
        </div>
        <div class="table-wrapper">
          <table>
            <thead><tr><th>Nombre</th><th>Sucursal</th><th>Descripción</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>
              ${cats.map(c => {
                const suc = state.sucursales.find(s => s.id === c.sucursalId);
                return `
                  <tr>
                    <td><strong>${esc(c.nombre)}</strong></td>
                    <td>${esc(suc?.nombre)}</td>
                    <td>${esc(c.descripcion)}</td>
                    <td><span class="badge ${c.estado === 'ACTIVA' ? 'badge-success' : 'badge-neutral'}">${c.estado === 'ACTIVA' ? '✓ Activa' : '○ Inactiva'}</span></td>
                    <td>
                      <button type="button" class="btn btn-outline-danger btn-sm btn-del-cat" data-id="${c.id}">Eliminar</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h3>Proveedores (RF-005)</h3>
          <button type="button" class="btn btn-primary btn-sm" id="btn-new-prov">+ Nuevo Proveedor</button>
        </div>
        <div class="table-wrapper">
          <table>
            <thead><tr><th>NIT</th><th>Razón Social</th><th>Teléfono</th><th>Correo</th><th>Dirección</th></tr></thead>
            <tbody>
              ${state.proveedores.map(p => `
                <tr>
                  <td class="mono">${esc(p.nit)}</td>
                  <td><strong>${esc(p.razonSocial)}</strong></td>
                  <td>${esc(p.telefono)}</td>
                  <td>${esc(p.email)}</td>
                  <td>${esc(p.direccion)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.querySelectorAll('.btn-del-cat').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.id);
        const cat = state.categorias.find(c => c.id === id);
        const hasProds = state.productos.some(p => p.categoriaId === id);
        if (hasProds) {
          // RN-006: Impide eliminar y ofrece inactivar
          confirmAction({
            title: 'No se puede eliminar (RN-006)',
            message: `La categoría <strong>${esc(cat.nombre)}</strong> tiene productos asociados. No se puede eliminar físicamente, pero puedes <strong>inactivarla</strong> para conservar el historial.`,
            confirmLabel: 'Inactivar Categoría',
            confirmClass: 'btn-primary',
            onConfirm: () => {
              cat.estado = 'INACTIVA';
              showToast(`Categoría "${cat.nombre}" inactivada.`, 'info');
              renderView();
            }
          });
        } else {
          state.categorias = state.categorias.filter(c => c.id !== id);
          showToast('Categoría eliminada.', 'success');
          renderView();
        }
      });
    });

    document.getElementById('btn-new-cat').addEventListener('click', () => {
      const defaultSuc = state.selectedBranchId || state.currentUser.sucursalId || 1;
      openModal({
        title: 'Nueva Categoría (RF-004)',
        size: 'modal-sm',
        bodyHtml: `
          <div class="form-group">
            <label class="form-label" for="nc-suc">Sucursal</label>
            <select id="nc-suc" class="form-control" ${state.currentUser.role !== 'ADMINISTRADOR' ? 'disabled' : ''}>
              ${state.sucursales.filter(s => s.estado === 'ACTIVA').map(s => `<option value="${s.id}" ${s.id === defaultSuc ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="nc-name">Nombre <span class="req">*</span></label>
            <input type="text" id="nc-name" class="form-control" placeholder="Ej. Eléctricos" />
            <div class="field-feedback" id="err-nc-name"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="nc-desc">Descripción</label>
            <input type="text" id="nc-desc" class="form-control" placeholder="Descripción breve" />
          </div>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" id="nc-cancel">Cancelar</button><button type="button" class="btn btn-primary" id="nc-save">Guardar</button>`
      });
      document.getElementById('nc-cancel').addEventListener('click', closeModal);
      document.getElementById('nc-save').addEventListener('click', () => {
        const sucId = Number(document.getElementById('nc-suc').value);
        const nameEl = document.getElementById('nc-name');
        const name = nameEl.value.trim();
        const dup = state.categorias.some(c => c.sucursalId === sucId && c.nombre.toLowerCase() === name.toLowerCase());
        if (!setFieldValidity(nameEl, document.getElementById('err-nc-name'), name.length >= 3 && !dup,
          dup ? 'RN-010: Esta categoría ya existe en esta sucursal.' : 'Ingresa al menos 3 caracteres.')) return;
        state.categorias.push({ id: state.nextIds.categoria++, sucursalId: sucId, nombre: name, descripcion: document.getElementById('nc-desc').value.trim(), estado: 'ACTIVA' });
        closeModal();
        showToast('Categoría creada correctamente.', 'success');
        renderView();
      });
    });

    document.getElementById('btn-new-prov').addEventListener('click', () => {
      openModal({
        title: 'Nuevo Proveedor (RF-005)',
        size: 'modal-sm',
        bodyHtml: `
          <div class="form-group"><label class="form-label" for="nv-nit">NIT <span class="req">*</span></label><input id="nv-nit" class="form-control mono" placeholder="900555666-1" /><div class="field-feedback" id="err-nv-nit"></div></div>
          <div class="form-group"><label class="form-label" for="nv-rs">Razón Social <span class="req">*</span></label><input id="nv-rs" class="form-control" /><div class="field-feedback" id="err-nv-rs"></div></div>
          <div class="form-group"><label class="form-label" for="nv-tel">Teléfono <span class="req">*</span></label><input id="nv-tel" class="form-control" /><div class="field-feedback" id="err-nv-tel"></div></div>
          <div class="form-group"><label class="form-label" for="nv-mail">Correo <span class="req">*</span></label><input id="nv-mail" type="email" class="form-control" /><div class="field-feedback" id="err-nv-mail"></div></div>
          <div class="form-group"><label class="form-label" for="nv-dir">Dirección</label><input id="nv-dir" class="form-control" /></div>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" id="nv-cancel">Cancelar</button><button type="button" class="btn btn-primary" id="nv-save">Guardar</button>`
      });
      document.getElementById('nv-cancel').addEventListener('click', closeModal);
      document.getElementById('nv-save').addEventListener('click', () => {
        const nitEl = document.getElementById('nv-nit');
        const rsEl = document.getElementById('nv-rs');
        const telEl = document.getElementById('nv-tel');
        const mailEl = document.getElementById('nv-mail');
        const dup = state.proveedores.some(p => p.nit === nitEl.value.trim());
        const ok1 = setFieldValidity(nitEl, document.getElementById('err-nv-nit'), nitEl.value.trim().length >= 5 && !dup, dup ? 'Este NIT ya está registrado.' : 'NIT inválido.');
        const ok2 = setFieldValidity(rsEl, document.getElementById('err-nv-rs'), rsEl.value.trim().length >= 3, 'Campo obligatorio.');
        const ok3 = setFieldValidity(telEl, document.getElementById('err-nv-tel'), telEl.value.trim().length >= 7, 'Teléfono de contacto obligatorio.');
        const ok4 = setFieldValidity(mailEl, document.getElementById('err-nv-mail'), /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mailEl.value.trim()), 'Correo inválido.');
        if (!(ok1 && ok2 && ok3 && ok4)) return;
        state.proveedores.push({ id: state.nextIds.proveedor++, nit: nitEl.value.trim(), razonSocial: rsEl.value.trim(), telefono: telEl.value.trim(), email: mailEl.value.trim(), direccion: document.getElementById('nv-dir').value.trim() || '—' });
        closeModal();
        showToast('Proveedor registrado.', 'success');
        renderView();
      });
    });
  }

  // 7.7 CENTRO DE ALERTAS, CONFIGURACIÓN PARAMÉTRICA Y DIGEST EMAIL (H6, RF-011)
  function renderAlertas(main) {
    const alerts = computeActiveAlerts();
    const cfg = state.notifConfig;

    main.innerHTML = `
      <div>
        <h1>Centro de Alertas y Notificaciones Consolidadas (H6 / RF-011)</h1>
        <p>Configura canales In-App y correos resumen (<strong>digest multiproducto</strong>) para evitar fatiga por correos individuales.</p>
      </div>

      <section class="card">
        <div class="card-header">
          <h3>Panel de Configuración Paramétrica</h3>
          <span class="badge badge-info">Último digest: ${fmtDate(cfg.ultimoDigestEnviado)}</span>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label class="switch">
              <input type="checkbox" id="cfg-inapp" ${cfg.inApp ? 'checked' : ''} />
              <span><strong>Canal In-App (Campana y Toasts)</strong></span>
            </label>
          </div>
          <div class="form-group">
            <label class="switch">
              <input type="checkbox" id="cfg-email" ${cfg.emailDigest ? 'checked' : ''} />
              <span><strong>Canal Email Consolidado (Digest)</strong></span>
            </label>
          </div>
          <div class="form-group">
            <label class="form-label" for="cfg-freq">Frecuencia de consolidación</label>
            <select id="cfg-freq" class="form-control">
              <option value="INMEDIATO_CONSOLIDADO" ${cfg.frecuencia === 'INMEDIATO_CONSOLIDADO' ? 'selected' : ''}>Inmediato consolidado (cada 15 min)</option>
              <option value="CADA_6_HORAS" ${cfg.frecuencia === 'CADA_6_HORAS' ? 'selected' : ''}>Resumen cada 6 horas</option>
              <option value="DIARIO_8AM" ${cfg.frecuencia === 'DIARIO_8AM' ? 'selected' : ''}>Digest diario 8:00 a.m.</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="cfg-dest">Destinatarios Email</label>
            <input type="text" id="cfg-dest" class="form-control" value="${esc(cfg.destinatarios)}" />
          </div>
        </div>
        <div class="flex flex-wrap gap-1 mt-2">
          <button type="button" class="btn btn-primary" id="btn-save-cfg">Guardar Parámetros</button>
          <button type="button" class="btn btn-secondary" id="btn-send-digest">✉️ Simular Envío de Correo Consolidado</button>
        </div>
      </section>

      <!-- Vista previa del correo consolidado multiproducto (H6) -->
      <section class="card">
        <div class="card-header">
          <h3>Vista Previa: Plantilla de Correo Consolidado (Digest Multiproducto)</h3>
          <span class="badge badge-success">✓ 1 solo correo para ${alerts.length} ítem(s)</span>
        </div>
        <div class="email-preview">
          <div class="email-preview-header">
            <div style="font-size:0.8rem; color:#94A3B8;">Para: ${esc(cfg.destinatarios)}</div>
            <div style="font-weight:700; margin-top:4px;">[SGIB Resumen de Bodega] ${alerts.length} producto(s) requieren reabastecimiento</div>
          </div>
          <div class="email-preview-body">
            <p class="mb-2">Hola equipo, este resumen agrupa en un único mensaje los productos en estado <strong>Agotado</strong> o <strong>Stock Bajo</strong> para evitar correos individuales:</p>
            <div class="table-wrapper">
              <table>
                <thead><tr><th>Estado</th><th>Sucursal</th><th>SKU</th><th>Producto</th><th class="text-right">Actual</th><th class="text-right">Mínimo</th><th>Gestión</th></tr></thead>
                <tbody>
                  ${alerts.map(a => `
                    <tr>
                      <td><span class="badge ${a.tipo === 'STOCK_AGOTADO' ? 'badge-danger' : 'badge-warning'}">${a.tipo === 'STOCK_AGOTADO' ? '✕ Agotado' : '▲ Stock Bajo'}</span></td>
                      <td>${esc(a.sucursal.nombre)}</td>
                      <td class="mono">${esc(a.producto.sku)}</td>
                      <td>${esc(a.producto.nombre)}</td>
                      <td class="text-right font-bold">${a.stock}</td>
                      <td class="text-right">${a.producto.stockMinimo}</td>
                      <td>
                        ${a.gestionada
                          ? `<span class="badge badge-success">✓ Gestionada</span>`
                          : `<button type="button" class="btn btn-secondary btn-sm btn-al-man" data-key="${a.key}">Gestionar</button>`
                        }
                      </td>
                    </tr>
                  `).join('') || `<tr><td colspan="7" class="empty-state">No hay alertas pendientes para consolidar.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    `;

    document.getElementById('btn-save-cfg').addEventListener('click', () => {
      cfg.inApp = document.getElementById('cfg-inapp').checked;
      cfg.emailDigest = document.getElementById('cfg-email').checked;
      cfg.frecuencia = document.getElementById('cfg-freq').value;
      cfg.destinatarios = document.getElementById('cfg-dest').value.trim();
      updateBellBadge();
      showToast('Configuración de notificaciones actualizada.', 'success');
      renderView();
    });

    document.getElementById('btn-send-digest').addEventListener('click', () => {
      if (!cfg.emailDigest) {
        showToast('Activa primero el canal Email Consolidado.', 'warning');
        return;
      }
      cfg.ultimoDigestEnviado = new Date().toISOString();
      showToast(`Correo consolidado con ${alerts.length} ítem(s) enviado a ${cfg.destinatarios}.`, 'success', 'Digest Enviado');
      renderView();
    });

    document.querySelectorAll('.btn-al-man').forEach(b => {
      b.addEventListener('click', () => {
        state.managedAlerts[b.dataset.key] = true;
        updateBellBadge();
        renderSidebar();
        showToast('Alerta marcada como gestionada.', 'success');
        renderView();
      });
    });
  }

  // ------------------------------------------------------------------------
  // 8. VISTAS EXCLUSIVAS DE ADMINISTRADOR (H5, H13, RF-001, RF-003, RF-013)
  // ------------------------------------------------------------------------

  // 8.1 GESTIÓN DE USUARIOS Y BANDEJA DE PRE-REGISTROS (H5, H13, RF-001)
  function renderUsuarios(main) {
    const activeUsers = state.usuarios.filter(u => u.estado !== 'PENDIENTE');
    const pendingUsers = state.usuarios.filter(u => u.estado === 'PENDIENTE');

    main.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1>Gestión de Usuarios y Onboarding Dual (RF-001 / H5 / H13)</h1>
          <p>Alta directa administrativa, máquina de estados (<code class="mono">PENDIENTE → ACTIVO ↔ INACTIVO</code>) y depuración por <code class="mono">HARD DELETE</code>.</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-admin-new-user">+ Alta Administrativa Directa</button>
      </div>

      <!-- Bandeja de pre-registros pendientes (H5) -->
      <section class="card">
        <div class="card-header">
          <div>
            <h3>Bandeja de Pre-registros Pendientes de Autorización</h3>
            <p class="field-hint">Aprobar activa la cuenta inmediatamente. Rechazar ejecuta <strong>HARD DELETE</strong> para mantener limpia la base de datos.</p>
          </div>
          <span class="badge ${pendingUsers.length ? 'badge-warning' : 'badge-success'}">${pendingUsers.length} pendiente(s)</span>
        </div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>Documento</th><th>Nombre</th><th>Correo / Usuario</th><th>Rol Solicitado</th><th>Sucursal</th><th>Estado</th><th>Decisión</th></tr>
            </thead>
            <tbody>
              ${pendingUsers.map(u => {
                const suc = state.sucursales.find(s => s.id === u.sucursalId);
                return `
                  <tr>
                    <td class="mono">${esc(u.documento)}</td>
                    <td><strong>${esc(u.nombre)}</strong></td>
                    <td>${esc(u.email)} <div class="field-hint mono">@${esc(u.username)}</div></td>
                    <td>${ROLE_LABELS[u.role]}</td>
                    <td>${esc(suc?.nombre || '—')}</td>
                    <td><span class="badge badge-warning">● Pendiente</span></td>
                    <td>
                      <div class="flex gap-1">
                        <button type="button" class="btn btn-success btn-sm btn-approve-u" data-id="${u.id}">✓ Aprobar</button>
                        <button type="button" class="btn btn-outline-danger btn-sm btn-reject-u" data-id="${u.id}">✕ Rechazar (Hard Delete)</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') || `<tr><td colspan="7" class="empty-state">✓ No hay solicitudes de pre-registro pendientes.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>

      <!-- Listado de usuarios registrados con switch Activo/Inactivo -->
      <section class="card">
        <div class="card-header">
          <h3>Usuarios Registrados</h3>
        </div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>Documento</th><th>Nombre</th><th>Correo</th><th>Rol</th><th>Sucursal</th><th>Estado (Switch)</th></tr>
            </thead>
            <tbody>
              ${activeUsers.map(u => {
                const suc = state.sucursales.find(s => s.id === u.sucursalId);
                const isSelf = u.id === state.currentUser.id;
                return `
                  <tr>
                    <td class="mono">${esc(u.documento)}</td>
                    <td><strong>${esc(u.nombre)}</strong> ${isSelf ? '<span class="badge badge-info">Tú</span>' : ''}</td>
                    <td>${esc(u.email)}</td>
                    <td>
                      <select class="form-control sel-user-role" data-id="${u.id}" ${isSelf ? 'disabled' : ''} style="min-height:36px; padding:4px 8px;">
                        <option value="ADMINISTRADOR" ${u.role === 'ADMINISTRADOR' ? 'selected' : ''}>Administrador</option>
                        <option value="ENCARGADO_BODEGA" ${u.role === 'ENCARGADO_BODEGA' ? 'selected' : ''}>Encargado de Bodega</option>
                        <option value="VENDEDOR" ${u.role === 'VENDEDOR' ? 'selected' : ''}>Vendedor</option>
                      </select>
                    </td>
                    <td>${u.role === 'ADMINISTRADOR' ? 'Global' : esc(suc?.nombre || '—')}</td>
                    <td>
                      <label class="switch">
                        <input type="checkbox" class="sw-user-status" data-id="${u.id}" ${u.estado === 'ACTIVO' ? 'checked' : ''} ${isSelf ? 'disabled' : ''} />
                        <span class="badge ${u.estado === 'ACTIVO' ? 'badge-success' : 'badge-neutral'}">${u.estado === 'ACTIVO' ? '✓ Activo' : '○ Inactivo'}</span>
                      </label>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    // Aprobar pre-registro
    document.querySelectorAll('.btn-approve-u').forEach(b => {
      b.addEventListener('click', () => {
        const u = state.usuarios.find(x => x.id === Number(b.dataset.id));
        if (!u) return;
        u.estado = 'ACTIVO';
        showToast(`Usuario ${u.nombre} autorizado y activado.`, 'success');
        renderSidebar();
        renderView();
      });
    });

    // Rechazar pre-registro -> HARD DELETE (H5)
    document.querySelectorAll('.btn-reject-u').forEach(b => {
      b.addEventListener('click', () => {
        const u = state.usuarios.find(x => x.id === Number(b.dataset.id));
        if (!u) return;
        confirmAction({
          title: 'Rechazar y Eliminar Físicamente (HARD DELETE)',
          message: `¿Confirmas rechazar la solicitud de <strong>${esc(u.nombre)}</strong> (${esc(u.email)})? Según la política H5, el registro será eliminado permanentemente (<code class="mono">DELETE FROM usuarios</code>) para mantener limpia la base de datos.`,
          confirmLabel: 'Confirmar Hard Delete',
          confirmClass: 'btn-danger',
          onConfirm: () => {
            state.usuarios = state.usuarios.filter(x => x.id !== u.id);
            showToast(`Pre-registro de ${u.nombre} eliminado físicamente (HARD DELETE).`, 'warning');
            renderSidebar();
            renderView();
          }
        });
      });
    });

    // Switch Activo/Inactivo
    document.querySelectorAll('.sw-user-status').forEach(sw => {
      sw.addEventListener('change', () => {
        const u = state.usuarios.find(x => x.id === Number(sw.dataset.id));
        if (!u) return;
        u.estado = sw.checked ? 'ACTIVO' : 'INACTIVO';
        showToast(`Estado de ${u.nombre} actualizado a ${u.estado}.`, 'info');
        renderView();
      });
    });

    // Cambio de rol
    document.querySelectorAll('.sel-user-role').forEach(sel => {
      sel.addEventListener('change', () => {
        const u = state.usuarios.find(x => x.id === Number(sel.dataset.id));
        if (!u) return;
        u.role = sel.value;
        if (u.role !== 'ADMINISTRADOR' && !u.sucursalId) u.sucursalId = 1;
        showToast(`Rol de ${u.nombre} cambiado a ${ROLE_LABELS[u.role]}.`, 'success');
        renderView();
      });
    });

    // Alta administrativa directa
    document.getElementById('btn-admin-new-user').addEventListener('click', openAdminNewUserModal);
  }

  function openAdminNewUserModal() {
    openModal({
      title: 'Alta Administrativa Directa de Usuario (RF-001)',
      size: 'modal-md',
      bodyHtml: `
        <div class="form-grid">
          <div class="form-group"><label class="form-label" for="au-doc">Documento <span class="req">*</span></label><input id="au-doc" class="form-control" /><div class="field-feedback" id="err-au-doc"></div></div>
          <div class="form-group"><label class="form-label" for="au-name">Nombre completo <span class="req">*</span></label><input id="au-name" class="form-control" /><div class="field-feedback" id="err-au-name"></div></div>
          <div class="form-group"><label class="form-label" for="au-mail">Correo <span class="req">*</span></label><input id="au-mail" type="email" class="form-control" /><div class="field-feedback" id="err-au-mail"></div></div>
          <div class="form-group"><label class="form-label" for="au-user">Usuario <span class="req">*</span></label><input id="au-user" class="form-control" /><div class="field-feedback" id="err-au-user"></div></div>
          <div class="form-group">
            <label class="form-label" for="au-role">Rol</label>
            <select id="au-role" class="form-control">
              <option value="ENCARGADO_BODEGA">Encargado de Bodega</option>
              <option value="VENDEDOR">Vendedor</option>
              <option value="ADMINISTRADOR">Administrador</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="au-suc">Sucursal</label>
            <select id="au-suc" class="form-control">
              ${state.sucursales.filter(s => s.estado === 'ACTIVA').map(s => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('')}
            </select>
          </div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" id="au-cancel">Cancelar</button><button type="button" class="btn btn-primary" id="au-save">Crear Usuario Activo</button>`
    });
    document.getElementById('au-cancel').addEventListener('click', closeModal);
    document.getElementById('au-save').addEventListener('click', () => {
      const doc = document.getElementById('au-doc');
      const name = document.getElementById('au-name');
      const mail = document.getElementById('au-mail');
      const usr = document.getElementById('au-user');
      const dupMail = state.usuarios.some(u => u.email.toLowerCase() === mail.value.trim().toLowerCase() || u.username.toLowerCase() === usr.value.trim().toLowerCase());
      const ok1 = setFieldValidity(doc, document.getElementById('err-au-doc'), /^\d{6,12}$/.test(doc.value.trim()), '6 a 12 dígitos.');
      const ok2 = setFieldValidity(name, document.getElementById('err-au-name'), name.value.trim().length >= 3, 'Nombre obligatorio.');
      const ok3 = setFieldValidity(mail, document.getElementById('err-au-mail'), /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.value.trim()) && !dupMail, dupMail ? 'Correo o usuario ya registrado.' : 'Correo inválido.');
      const ok4 = setFieldValidity(usr, document.getElementById('err-au-user'), usr.value.trim().length >= 3 && !dupMail, 'Usuario inválido o duplicado.');
      if (!(ok1 && ok2 && ok3 && ok4)) return;

      const role = document.getElementById('au-role').value;
      state.usuarios.push({
        id: state.nextIds.usuario++,
        documento: doc.value.trim(),
        nombre: name.value.trim(),
        email: mail.value.trim().toLowerCase(),
        username: usr.value.trim().toLowerCase(),
        password: 'Sgib2026*',
        role,
        sucursalId: role === 'ADMINISTRADOR' ? null : Number(document.getElementById('au-suc').value),
        estado: 'ACTIVO',
        origen: 'ADMIN_DIRECTO'
      });
      closeModal();
      showToast('Usuario creado en estado ACTIVO (clave inicial: Sgib2026*).', 'success');
      renderView();
    });
  }

  // 8.2 GESTIÓN DE SUCURSALES (RF-003, RN-006, H13)
  function renderSucursales(main) {
    main.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1>Gestión de Sucursales (RF-003 / H13)</h1>
          <p>Administra sedes físicas con inventario independiente. Las sucursales con datos asociados no se eliminan, solo se inactivan (RN-006).</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-new-branch">+ Nueva Sucursal</button>
      </div>

      <section class="card">
        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>Sucursal</th><th>Ciudad / Dirección</th><th>Teléfono</th><th class="text-right">Unidades</th><th class="text-right">Valorización PEPS</th><th>Estado</th><th>Acciones</th></tr>
            </thead>
            <tbody>
              ${state.sucursales.map(s => {
                const metrics = getTotalInventoryMetrics(s.id);
                return `
                  <tr>
                    <td><strong>${esc(s.nombre)}</strong></td>
                    <td>${esc(s.ciudad)} <div class="field-hint">${esc(s.direccion)}</div></td>
                    <td>${esc(s.telefono)}</td>
                    <td class="text-right font-bold">${metrics.totalUnits}</td>
                    <td class="text-right mono">${fmtCOP(metrics.totalPepsValue)}</td>
                    <td><span class="badge ${s.estado === 'ACTIVA' ? 'badge-success' : 'badge-neutral'}">${s.estado === 'ACTIVA' ? '✓ Activa' : '○ Inactiva'}</span></td>
                    <td>
                      <div class="flex gap-1">
                        <button type="button" class="btn btn-secondary btn-sm btn-toggle-suc" data-id="${s.id}">${s.estado === 'ACTIVA' ? 'Inactivar' : 'Activar'}</button>
                        <button type="button" class="btn btn-outline-danger btn-sm btn-del-suc" data-id="${s.id}">Eliminar</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.querySelectorAll('.btn-toggle-suc').forEach(b => {
      b.addEventListener('click', () => {
        const s = state.sucursales.find(x => x.id === Number(b.dataset.id));
        s.estado = s.estado === 'ACTIVA' ? 'INACTIVA' : 'ACTIVA';
        renderTopbarBranchSelector();
        showToast(`Sucursal "${s.nombre}" marcada como ${s.estado}.`, 'info');
        renderView();
      });
    });

    document.querySelectorAll('.btn-del-suc').forEach(b => {
      b.addEventListener('click', () => {
        const s = state.sucursales.find(x => x.id === Number(b.dataset.id));
        const hasData = state.lotes.some(l => l.sucursalId === s.id) || state.usuarios.some(u => u.sucursalId === s.id);
        if (hasData) {
          confirmAction({
            title: 'Eliminación bloqueada (RN-006)',
            message: `La sucursal <strong>${esc(s.nombre)}</strong> tiene inventario o usuarios asociados. No se puede eliminar; ¿deseas <strong>inactivarla</strong> para conservar el historial?`,
            confirmLabel: 'Inactivar Sucursal',
            confirmClass: 'btn-primary',
            onConfirm: () => {
              s.estado = 'INACTIVA';
              renderTopbarBranchSelector();
              showToast(`Sucursal "${s.nombre}" inactivada.`, 'info');
              renderView();
            }
          });
        } else {
          state.sucursales = state.sucursales.filter(x => x.id !== s.id);
          renderTopbarBranchSelector();
          showToast('Sucursal eliminada.', 'success');
          renderView();
        }
      });
    });

    document.getElementById('btn-new-branch').addEventListener('click', () => {
      openModal({
        title: 'Nueva Sucursal (RF-003)',
        size: 'modal-sm',
        bodyHtml: `
          <div class="form-group"><label class="form-label" for="nb-name">Nombre <span class="req">*</span></label><input id="nb-name" class="form-control" placeholder="Ej. Sucursal Oriente" /><div class="field-feedback" id="err-nb-name"></div></div>
          <div class="form-group"><label class="form-label" for="nb-city">Ciudad <span class="req">*</span></label><input id="nb-city" class="form-control" placeholder="Ej. Barranquilla" /><div class="field-feedback" id="err-nb-city"></div></div>
          <div class="form-group"><label class="form-label" for="nb-dir">Dirección <span class="req">*</span></label><input id="nb-dir" class="form-control" /></div>
          <div class="form-group"><label class="form-label" for="nb-tel">Teléfono <span class="req">*</span></label><input id="nb-tel" class="form-control" /></div>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" id="nb-cancel">Cancelar</button><button type="button" class="btn btn-primary" id="nb-save">Crear Sucursal</button>`
      });
      document.getElementById('nb-cancel').addEventListener('click', closeModal);
      document.getElementById('nb-save').addEventListener('click', () => {
        const nameEl = document.getElementById('nb-name');
        const cityEl = document.getElementById('nb-city');
        const dup = state.sucursales.some(s => s.nombre.toLowerCase() === nameEl.value.trim().toLowerCase());
        const ok1 = setFieldValidity(nameEl, document.getElementById('err-nb-name'), nameEl.value.trim().length >= 3 && !dup, dup ? 'Ya existe una sucursal con ese nombre.' : 'Nombre obligatorio.');
        const ok2 = setFieldValidity(cityEl, document.getElementById('err-nb-city'), cityEl.value.trim().length >= 3, 'Ciudad obligatoria.');
        if (!(ok1 && ok2)) return;
        state.sucursales.push({
          id: state.nextIds.sucursal++,
          nombre: nameEl.value.trim(),
          ciudad: cityEl.value.trim(),
          direccion: document.getElementById('nb-dir').value.trim() || 'Por definir',
          telefono: document.getElementById('nb-tel').value.trim() || '—',
          estado: 'ACTIVA'
        });
        closeModal();
        renderTopbarBranchSelector();
        showToast('Sucursal registrada con inventario independiente.', 'success');
        renderView();
      });
    });
  }

  // 8.3 REPORTES COMPARATIVOS MULTI-SUCURSAL (RF-013, H13)
  function renderReportes(main) {
    const rows = state.sucursales.map(s => {
      const metrics = getTotalInventoryMetrics(s.id);
      const salesMovs = state.movimientos.filter(m => m.sucursalId === s.id && m.tipo === 'SALIDA_VENTA');
      const ventasTotales = salesMovs.reduce((a, m) => a + m.totalVenta, 0);
      const costoVentas = salesMovs.reduce((a, m) => a + m.costoTotalPeps, 0);
      const hasMovs = state.movimientos.some(m => m.sucursalId === s.id);
      return { sucursal: s, ...metrics, ventasTotales, costoVentas, margen: ventasTotales - costoVentas, hasMovs };
    });

    const maxVal = Math.max(1, ...rows.map(r => r.totalPepsValue));

    main.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1>Reportes Comparativos Multi-Sucursal (RF-013 / H13)</h1>
          <p>Desempeño consolidado de ventas, margen real PEPS y valorización de existencias por sede.</p>
        </div>
        <button type="button" class="btn btn-secondary" id="btn-export-rep">⬇ Exportar Comparativo CSV</button>
      </div>

      <section class="card">
        <div class="card-header"><h3>Comparativo de Valorización PEPS por Sucursal</h3></div>
        ${rows.map(r => `
          <div class="bar-row">
            <div class="flex justify-between">
              <strong>${esc(r.sucursal.nombre)} (${esc(r.sucursal.ciudad)})</strong>
              <span class="mono font-bold">${fmtCOP(r.totalPepsValue)} (${r.totalUnits} uds)</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((r.totalPepsValue / maxVal) * 100)}%;"></div></div>
          </div>
        `).join('')}
      </section>

      <section class="card">
        <div class="card-header"><h3>Tabla Consolidada de Desempeño</h3></div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>Sucursal</th><th>Estado</th><th class="text-right">Existencias</th><th class="text-right">Valorización PEPS</th><th class="text-right">Ventas Totales</th><th class="text-right">Margen Real PEPS</th><th>Observación</th></tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td><strong>${esc(r.sucursal.nombre)}</strong></td>
                  <td><span class="badge ${r.sucursal.estado === 'ACTIVA' ? 'badge-success' : 'badge-neutral'}">${r.sucursal.estado}</span></td>
                  <td class="text-right font-bold">${r.totalUnits}</td>
                  <td class="text-right mono">${fmtCOP(r.totalPepsValue)}</td>
                  <td class="text-right mono font-bold">${fmtCOP(r.ventasTotales)}</td>
                  <td class="text-right mono" style="color:var(--success);">${fmtCOP(r.margen)}</td>
                  <td>${r.hasMovs ? '<span class="badge badge-info">Con actividad</span>' : '<span class="field-hint">Sin movimientos registrados</span>'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.getElementById('btn-export-rep').addEventListener('click', () => {
      const csv = 'Sucursal,Ciudad,Unidades,ValorizacionPEPS,Ventas,MargenPEPS\n' +
        rows.map(r => `${r.sucursal.nombre},${r.sucursal.ciudad},${r.totalUnits},${r.totalPepsValue},${r.ventasTotales},${r.margen}`).join('\n');
      downloadCSV('reporte_sucursales_sgib.csv', csv);
    });
  }

  function downloadCSV(filename, content) {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    showToast(`Archivo ${filename} descargado.`, 'success');
  }

  // ------------------------------------------------------------------------
  // 9. AUTENTICACIÓN, PRE-REGISTRO Y RECUPERACIÓN DE CONTRASEÑA (H2,H3,H4,H5)
  // ------------------------------------------------------------------------
  function showScreen(screenId) {
    ['view-landing', 'view-auth', 'app-shell'].forEach(id => {
      document.getElementById(id).classList.toggle('hidden', id !== screenId);
    });
    if (screenId !== 'app-shell') {
      // H2: Fuera de sesión, forzar tema claro (sin configuración visual anónima)
      applyTheme('light');
      document.getElementById('notif-drawer').classList.add('hidden');
    }
  }

  function switchAuthTab(tab) {
    const isLogin = tab === 'login';
    document.getElementById('tab-login').classList.toggle('active', isLogin);
    document.getElementById('tab-prereg').classList.toggle('active', !isLogin);
    document.getElementById('form-login').classList.toggle('hidden', !isLogin);
    document.getElementById('form-prereg').classList.toggle('hidden', isLogin);

    if (!isLogin) {
      const sel = document.getElementById('pr-branch');
      sel.innerHTML = state.sucursales.filter(s => s.estado === 'ACTIVA')
        .map(s => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('');
    }
  }

  function loginSuccess(user) {
    state.currentUser = user;
    state.selectedBranchId = user.role === 'ADMINISTRADOR' ? 0 : (user.sucursalId || 1);
    state.dispatchCart = [];
    state.entryCart = [];
    loadUserTheme(user); // H2: Carga preferencia de tema del perfil autenticado
    showScreen('app-shell');
    renderTopbarBranchSelector();
    navigate('dashboard');
    showToast(`Bienvenido(a), ${user.nombre} (${ROLE_LABELS[user.role]}).`, 'success', 'Sesión iniciada');
  }

  // H4: Modal interactivo de recuperación de contraseña
  function openForgotPasswordModal() {
    openModal({
      title: 'Recuperar Contraseña (RF-002 A1 / H4)',
      size: 'modal-sm',
      bodyHtml: `
        <div id="fp-step-1">
          <p class="mb-2">Ingresa el correo corporativo registrado en el sistema para recibir un código de verificación temporal.</p>
          <div class="form-group">
            <label class="form-label" for="fp-email">Correo registrado <span class="req">*</span></label>
            <input type="email" id="fp-email" class="form-control" placeholder="ej. bodega@sgib.com" />
            <div class="field-feedback" id="err-fp-email"></div>
          </div>
        </div>
        <div id="fp-step-2" class="hidden">
          <div class="alert-banner mb-2">
            <span>🔑</span>
            <div>Token de verificación simulado enviado al correo: <strong class="mono" id="fp-token-preview"></strong></div>
          </div>
          <div class="form-group mb-2">
            <label class="form-label" for="fp-token">Código de verificación (6 dígitos) <span class="req">*</span></label>
            <input type="text" id="fp-token" class="form-control mono" placeholder="000000" />
            <div class="field-feedback" id="err-fp-token"></div>
          </div>
          <div class="form-group">
            <label class="form-label" for="fp-newpass">Nueva contraseña <span class="req">*</span></label>
            <input type="password" id="fp-newpass" class="form-control" placeholder="Mínimo 8 caracteres" />
            <div class="field-feedback" id="err-fp-newpass"></div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="fp-cancel">Cancelar</button>
        <button type="button" class="btn btn-primary" id="fp-action">Enviar Código</button>
      `
    });

    let step = 1;
    let generatedToken = '';
    let targetUser = null;

    document.getElementById('fp-cancel').addEventListener('click', closeModal);
    document.getElementById('fp-action').addEventListener('click', () => {
      if (step === 1) {
        const emailEl = document.getElementById('fp-email');
        const email = emailEl.value.trim().toLowerCase();
        targetUser = state.usuarios.find(u => u.email.toLowerCase() === email);
        if (!setFieldValidity(emailEl, document.getElementById('err-fp-email'), Boolean(targetUser), 'No encontramos una cuenta asociada a ese correo.')) return;

        generatedToken = String(Math.floor(100000 + Math.random() * 900000));
        document.getElementById('fp-token-preview').textContent = generatedToken;
        document.getElementById('fp-step-1').classList.add('hidden');
        document.getElementById('fp-step-2').classList.remove('hidden');
        document.getElementById('fp-action').textContent = 'Restablecer Contraseña';
        step = 2;
      } else {
        const tokEl = document.getElementById('fp-token');
        const passEl = document.getElementById('fp-newpass');
        const okTok = setFieldValidity(tokEl, document.getElementById('err-fp-token'), tokEl.value.trim() === generatedToken, 'El código no coincide.');
        const okPass = setFieldValidity(passEl, document.getElementById('err-fp-newpass'), passEl.value.length >= 8, 'La contraseña debe tener al menos 8 caracteres.');
        if (!(okTok && okPass)) return;

        targetUser.password = passEl.value;
        delete state.loginAttempts[targetUser.email];
        closeModal();
        showToast('Contraseña restablecida con éxito. Ya puedes iniciar sesión.', 'success');
      }
    });
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
  }

  // ------------------------------------------------------------------------
  // 10. INICIALIZACIÓN DE EVENTOS GLOBALES
  // ------------------------------------------------------------------------
  function init() {
    // Landing -> Auth
    document.getElementById('btn-go-login').addEventListener('click', () => { showScreen('view-auth'); switchAuthTab('login'); });
    document.getElementById('btn-hero-login').addEventListener('click', () => { showScreen('view-auth'); switchAuthTab('login'); });
    document.getElementById('btn-hero-prereg').addEventListener('click', () => { showScreen('view-auth'); switchAuthTab('prereg'); });
    document.getElementById('btn-back-landing').addEventListener('click', () => showScreen('view-landing'));

    // Tabs Login / Pre-registro
    document.getElementById('tab-login').addEventListener('click', () => switchAuthTab('login'));
    document.getElementById('tab-prereg').addEventListener('click', () => switchAuthTab('prereg'));
    document.getElementById('btn-open-forgot').addEventListener('click', openForgotPasswordModal);

    // H3: Botones de acceso rápido demo (temporales Fase 5)
    document.querySelectorAll('.demo-role-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const u = state.usuarios.find(x => x.email === btn.dataset.email);
        if (u) loginSuccess(u);
      });
    });

    // Submit Login con validación y RN-009 (5 intentos)
    document.getElementById('form-login').addEventListener('submit', (e) => {
      e.preventDefault();
      const emailEl = document.getElementById('login-email');
      const passEl = document.getElementById('login-password');
      const alertSlot = document.getElementById('login-alert-slot');
      alertSlot.innerHTML = '';

      const key = emailEl.value.trim().toLowerCase();
      const pwd = passEl.value;
      const ok1 = setFieldValidity(emailEl, document.getElementById('err-login-email'), key.length > 0, 'Ingresa tu correo o usuario.');
      const ok2 = setFieldValidity(passEl, document.getElementById('err-login-password'), pwd.length > 0, 'Ingresa tu contraseña.');
      if (!(ok1 && ok2)) return;

      const att = state.loginAttempts[key] || { count: 0, lockedUntil: 0 };
      if (att.lockedUntil > Date.now()) {
        alertSlot.innerHTML = `<div class="alert-banner danger mb-2"><span>🔒</span><div>Cuenta bloqueada temporalmente por 15 minutos tras 5 intentos fallidos (RN-009).</div></div>`;
        return;
      }

      const user = state.usuarios.find(u => u.email.toLowerCase() === key || u.username.toLowerCase() === key);
      if (!user || user.password !== pwd) {
        att.count += 1;
        if (att.count >= 5) att.lockedUntil = Date.now() + 15 * 60000;
        state.loginAttempts[key] = att;
        alertSlot.innerHTML = `<div class="alert-banner danger mb-2"><span>✕</span><div>Usuario o contraseña incorrectos. (Intento ${att.count}/5)</div></div>`;
        return;
      }

      if (user.estado === 'PENDIENTE') {
        alertSlot.innerHTML = `<div class="alert-banner warning mb-2"><span>⏳</span><div>Tu pre-registro está <strong>pendiente de autorización</strong> por un Administrador (H5).</div></div>`;
        return;
      }
      if (user.estado === 'INACTIVO') {
        alertSlot.innerHTML = `<div class="alert-banner danger mb-2"><span>✕</span><div>Su cuenta se encuentra inactiva, contacte al administrador.</div></div>`;
        return;
      }

      delete state.loginAttempts[key];
      loginSuccess(user);
    });

    // Submit Pre-registro Público (H5)
    document.getElementById('form-prereg').addEventListener('submit', (e) => {
      e.preventDefault();
      const doc = document.getElementById('pr-doc');
      const name = document.getElementById('pr-name');
      const mail = document.getElementById('pr-email');
      const usr = document.getElementById('pr-user');
      const pass = document.getElementById('pr-pass');

      const dup = state.usuarios.some(u =>
        u.email.toLowerCase() === mail.value.trim().toLowerCase() ||
        u.username.toLowerCase() === usr.value.trim().toLowerCase() ||
        u.documento === doc.value.trim()
      );

      const ok1 = setFieldValidity(doc, document.getElementById('err-pr-doc'), /^\d{6,12}$/.test(doc.value.trim()) && !dup, dup ? 'Documento, correo o usuario ya existe.' : 'Solo dígitos (6 a 12).');
      const ok2 = setFieldValidity(name, document.getElementById('err-pr-name'), name.value.trim().length >= 3, 'Ingresa tu nombre completo.');
      const ok3 = setFieldValidity(mail, document.getElementById('err-pr-email'), /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.value.trim()) && !dup, 'Correo inválido o ya registrado.');
      const ok4 = setFieldValidity(usr, document.getElementById('err-pr-user'), usr.value.trim().length >= 3 && !dup, 'Usuario inválido (mín. 3 letras).');
      const ok5 = setFieldValidity(pass, document.getElementById('err-pr-pass'), /^(?=.*[A-Z])(?=.*\d).{8,}$/.test(pass.value), 'Mínimo 8 caracteres, 1 mayúscula y 1 número.');
      if (!(ok1 && ok2 && ok3 && ok4 && ok5)) return;

      state.usuarios.push({
        id: state.nextIds.usuario++,
        documento: doc.value.trim(),
        nombre: name.value.trim(),
        email: mail.value.trim().toLowerCase(),
        username: usr.value.trim().toLowerCase(),
        password: pass.value,
        role: document.getElementById('pr-role').value,
        sucursalId: Number(document.getElementById('pr-branch').value),
        estado: 'PENDIENTE',
        origen: 'PRE_REGISTRO_PUBLICO'
      });

      e.target.reset();
      showToast('Solicitud de pre-registro enviada. Queda pendiente de aprobación del Administrador.', 'success', 'Pre-registro enviado');
      switchAuthTab('login');
    });

    // Topbar & Sidebar events
    document.getElementById('btn-logout').addEventListener('click', () => {
      state.currentUser = null;
      showScreen('view-auth');
      switchAuthTab('login');
      showToast('Sesión cerrada de forma segura.', 'info');
    });

    document.getElementById('btn-toggle-theme').addEventListener('click', toggleUserTheme);

    document.getElementById('topbar-branch-select').addEventListener('change', (e) => {
      state.selectedBranchId = Number(e.target.value);
      updateBellBadge();
      renderView();
    });

    document.getElementById('btn-toggle-notif').addEventListener('click', () => {
      const drawer = document.getElementById('notif-drawer');
      drawer.classList.toggle('hidden');
      if (!drawer.classList.contains('hidden')) renderNotifDrawer();
    });
    document.getElementById('btn-close-notif').addEventListener('click', () => {
      document.getElementById('notif-drawer').classList.add('hidden');
    });
    document.getElementById('btn-open-alerts-view').addEventListener('click', () => {
      document.getElementById('notif-drawer').classList.add('hidden');
      navigate('alertas');
    });

    // Menú móvil
    document.getElementById('btn-open-sidebar').addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebar-overlay').classList.add('open');
    });
    document.getElementById('btn-close-sidebar').addEventListener('click', closeMobileSidebar);
    document.getElementById('sidebar-overlay').addEventListener('click', closeMobileSidebar);

    // Cerrar modales con Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
