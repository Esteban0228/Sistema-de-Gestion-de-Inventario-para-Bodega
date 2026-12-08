import './styles/styles.css';
import { api, setAuthToken, getAuthToken } from './api/client.js';
import { esc, ROLE_LABELS, setFieldValidity } from './utils/format.js';
import { showToast, openModal, closeModal, applyTheme } from './components/ui.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderInventario } from './pages/inventario.js';
import { renderEntradas, renderSalidas, renderKardex, renderCatalogos } from './pages/operaciones.js';
import { renderAlertas } from './pages/alertas.js';
import { renderUsuarios, renderSucursales, renderReportes } from './pages/admin.js';

const appState = {
  user: null,
  route: 'dashboard',
  branchId: 0,
  branches: []
};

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

const canAccess = (routeId) => {
  const item = NAV_ITEMS.find(n => n.id === routeId);
  return Boolean(appState.user && item && item.roles.includes(appState.user.role));
};

function showScreen(id) {
  ['view-landing', 'view-auth', 'app-shell'].forEach(s => {
    document.getElementById(s).classList.toggle('hidden', s !== id);
  });
  if (id !== 'app-shell') {
    applyTheme('light');
    document.getElementById('notif-drawer').classList.add('hidden');
  }
}

async function switchAuthTab(tab) {
  const isLogin = tab === 'login';
  document.getElementById('tab-login').classList.toggle('active', isLogin);
  document.getElementById('tab-prereg').classList.toggle('active', !isLogin);
  document.getElementById('form-login').classList.toggle('hidden', !isLogin);
  document.getElementById('form-prereg').classList.toggle('hidden', isLogin);
  if (!isLogin) {
    try {
      const branches = await api.get('/auth/public-branches');
      document.getElementById('pr-branch').innerHTML = branches.map(b => `<option value="${b.id}">${esc(b.nombre)} (${esc(b.ciudad)})</option>`).join('');
    } catch {
      document.getElementById('pr-branch').innerHTML = `<option value="1">Bodega Central Norte</option>`;
    }
  }
}

function renderSidebar() {
  const nav = document.getElementById('sidebar-nav');
  let html = '';
  ['Operación', 'Catálogos', 'Administración'].forEach(sec => {
    const items = NAV_ITEMS.filter(i => i.section === sec && i.roles.includes(appState.user.role));
    if (!items.length) return;
    html += `<div class="nav-section-title">${sec}</div>`;
    items.forEach(item => {
      html += `<button type="button" class="nav-item ${appState.route === item.id ? 'active' : ''}" data-route="${item.id}"><span class="nav-item-left"><span>${item.icon}</span><span>${item.label}</span></span></button>`;
    });
  });
  nav.innerHTML = html;
  nav.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => {
    navigate(btn.dataset.route);
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
  }));

  const initials = appState.user.nombre.split(' ').slice(0, 2).map(p => p[0]).join('').toUpperCase();
  document.getElementById('sb-avatar').textContent = initials;
  document.getElementById('sb-user-name').textContent = appState.user.nombre;
  document.getElementById('sb-user-role').textContent = ROLE_LABELS[appState.user.role];
}

async function refreshBranchesAndBell() {
  appState.branches = await api.get('/branches');
  const sel = document.getElementById('topbar-branch-select');
  const active = appState.branches.filter(b => b.estado === 'ACTIVA');
  if (appState.user.role === 'ADMINISTRADOR') {
    sel.disabled = false;
    sel.innerHTML = `<option value="0">Todas las sucursales</option>` + active.map(b => `<option value="${b.id}">${esc(b.nombre)}</option>`).join('');
    sel.value = String(appState.branchId);
  } else {
    appState.branchId = appState.user.sucursalId || active[0]?.id || 1;
    const assigned = appState.branches.find(b => b.id === appState.branchId);
    sel.innerHTML = `<option value="${appState.branchId}">${esc(assigned?.nombre || 'Sucursal')}</option>`;
    sel.disabled = true;
  }

  const { alerts, config } = await api.get(`/alerts?branchId=${appState.branchId}`);
  const activeCount = alerts.filter(a => a.estado === 'ACTIVA').length;
  const badge = document.getElementById('notif-badge');
  if (activeCount > 0 && (!config || config.canal_in_app)) {
    badge.textContent = activeCount;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

async function navigate(routeId) {
  appState.route = routeId;
  const item = NAV_ITEMS.find(n => n.id === routeId);
  document.getElementById('crumb-current').textContent = item ? item.label : 'Acceso Restringido';
  renderSidebar();
  await renderCurrentView();
}

async function renderCurrentView() {
  const main = document.getElementById('main-content');
  if (!canAccess(appState.route)) {
    main.innerHTML = `
      <div class="card forbidden-box">
        <div style="font-size:3rem;">🔒</div>
        <h1>403 — Acceso Restringido</h1>
        <p class="mt-1">Tu rol (<strong>${ROLE_LABELS[appState.user.role]}</strong>) no tiene permisos para este módulo (RN-004 / RN-008).</p>
        <button type="button" class="btn btn-primary mt-2" id="btn-403-home">Volver al Dashboard</button>
      </div>
    `;
    document.getElementById('btn-403-home').addEventListener('click', () => navigate('dashboard'));
    return;
  }

  const ctx = {
    user: appState.user,
    branchId: appState.branchId,
    branches: appState.branches,
    canAccess,
    navigate,
    refreshAll: async () => { await refreshBranchesAndBell(); await renderCurrentView(); }
  };

  try {
    switch (appState.route) {
      case 'dashboard': await renderDashboard(main, ctx); break;
      case 'inventario': await renderInventario(main, ctx); break;
      case 'entradas': await renderEntradas(main, ctx); break;
      case 'salidas': await renderSalidas(main, ctx); break;
      case 'kardex': await renderKardex(main, ctx); break;
      case 'catalogos': await renderCatalogos(main, ctx); break;
      case 'alertas': await renderAlertas(main, ctx); break;
      case 'usuarios': await renderUsuarios(main, ctx); break;
      case 'sucursales': await renderSucursales(main, ctx); break;
      case 'reportes': await renderReportes(main, ctx); break;
    }
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

async function enterSession(user) {
  appState.user = user;
  appState.branchId = user.role === 'ADMINISTRADOR' ? 0 : (user.sucursalId || 1);
  applyTheme(user.tema || 'light');
  showScreen('app-shell');
  await refreshBranchesAndBell();
  await navigate('dashboard');
}

function openForgotModal() {
  openModal({
    title: 'Recuperar Contraseña (RF-002 A1 / H4)', size: 'modal-sm',
    bodyHtml: `
      <div id="fp-1">
        <p class="mb-2">Ingresa tu correo registrado para generar un código temporal de restablecimiento.</p>
        <div class="form-group"><label class="form-label" for="fp-mail">Correo *</label><input id="fp-mail" type="email" class="form-control" /><div class="field-feedback" id="err-fp-mail"></div></div>
      </div>
      <div id="fp-2" class="hidden">
        <div id="fp-dev-box"></div>
        <div class="form-group mb-2"><label class="form-label" for="fp-tok">Código (6 dígitos) *</label><input id="fp-tok" class="form-control mono" /></div>
        <div class="form-group"><label class="form-label" for="fp-pwd">Nueva contraseña *</label><input id="fp-pwd" type="password" class="form-control" /></div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-secondary" id="fp-can">Cancelar</button><button type="button" class="btn btn-primary" id="fp-ok">Enviar Código</button>`
  });
  let step = 1;
  let email = '';
  document.getElementById('fp-can').addEventListener('click', closeModal);
  document.getElementById('fp-ok').addEventListener('click', async () => {
    try {
      if (step === 1) {
        email = document.getElementById('fp-mail').value.trim();
        const res = await api.post('/auth/forgot-password', { email });
        document.getElementById('fp-1').classList.add('hidden');
        document.getElementById('fp-2').classList.remove('hidden');
        document.getElementById('fp-ok').textContent = 'Restablecer Contraseña';
        if (res.devToken) {
          document.getElementById('fp-dev-box').innerHTML = `<div class="alert-banner mb-2"><span>🔑</span><div>Código generado (modo dev): <strong class="mono">${esc(res.devToken)}</strong></div></div>`;
        }
        step = 2;
      } else {
        await api.post('/auth/reset-password', {
          email,
          token: document.getElementById('fp-tok').value.trim(),
          newPassword: document.getElementById('fp-pwd').value
        });
        closeModal();
        showToast('Contraseña restablecida. Ya puedes iniciar sesión.', 'success');
      }
    } catch (err) { showToast(err.message, 'danger'); }
  });
}

async function init() {
  if (import.meta.env.VITE_APP_NAME) {
    document.getElementById('brand-app-name').textContent = import.meta.env.VITE_APP_NAME;
  }

  // Verificar salud del backend en la landing
  api.get('/health')
    .then(() => { document.getElementById('landing-api-badge').textContent = '✓ API & MySQL Conectados'; })
    .catch(() => {
      const b = document.getElementById('landing-api-badge');
      b.className = 'badge badge-warning';
      b.textContent = '▲ Backend offline';
    });

  document.getElementById('btn-go-login').addEventListener('click', () => { showScreen('view-auth'); switchAuthTab('login'); });
  document.getElementById('btn-hero-login').addEventListener('click', () => { showScreen('view-auth'); switchAuthTab('login'); });
  document.getElementById('btn-hero-prereg').addEventListener('click', () => { showScreen('view-auth'); switchAuthTab('prereg'); });
  document.getElementById('btn-back-landing').addEventListener('click', () => showScreen('view-landing'));
  document.getElementById('tab-login').addEventListener('click', () => switchAuthTab('login'));
  document.getElementById('tab-prereg').addEventListener('click', () => switchAuthTab('prereg'));
  document.getElementById('btn-open-forgot').addEventListener('click', openForgotModal);

  document.getElementById('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailEl = document.getElementById('login-email');
    const passEl = document.getElementById('login-password');
    const slot = document.getElementById('login-alert-slot');
    slot.innerHTML = '';
    const v1 = setFieldValidity(emailEl, document.getElementById('err-login-email'), emailEl.value.trim().length > 0, 'Campo obligatorio.');
    const v2 = setFieldValidity(passEl, document.getElementById('err-login-password'), passEl.value.length > 0, 'Campo obligatorio.');
    if (!v1 || !v2) return;

    try {
      const { token, user } = await api.post('/auth/login', { identifier: emailEl.value.trim(), password: passEl.value });
      setAuthToken(token);
      await enterSession(user);
      showToast(`Bienvenido(a), ${user.nombre}.`, 'success', 'Sesión iniciada');
    } catch (err) {
      slot.innerHTML = `<div class="alert-banner danger mb-2"><span>✕</span><div>${esc(err.message)}</div></div>`;
    }
  });

  document.getElementById('form-prereg').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/auth/preregister', {
        documento: document.getElementById('pr-doc').value,
        nombre: document.getElementById('pr-name').value,
        email: document.getElementById('pr-email').value,
        username: document.getElementById('pr-user').value,
        role: document.getElementById('pr-role').value,
        sucursalId: Number(document.getElementById('pr-branch').value),
        password: document.getElementById('pr-pass').value
      });
      e.target.reset();
      showToast(res.message, 'success');
      switchAuthTab('login');
    } catch (err) { showToast(err.message, 'danger'); }
  });

  document.getElementById('btn-logout').addEventListener('click', () => {
    setAuthToken(null);
    appState.user = null;
    showScreen('view-auth');
    switchAuthTab('login');
    showToast('Sesión cerrada.', 'info');
  });

  document.getElementById('btn-toggle-theme').addEventListener('click', async () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      await api.patch('/users/me/theme', { tema: next });
      showToast(`Tema ${next === 'dark' ? 'oscuro' : 'claro'} guardado en tu perfil.`, 'info');
    } catch (err) { showToast(err.message, 'danger'); }
  });

  document.getElementById('topbar-branch-select').addEventListener('change', async (e) => {
    appState.branchId = Number(e.target.value);
    await refreshBranchesAndBell();
    await renderCurrentView();
  });

  document.getElementById('btn-toggle-notif').addEventListener('click', async () => {
    const drawer = document.getElementById('notif-drawer');
    drawer.classList.toggle('hidden');
    if (!drawer.classList.contains('hidden')) {
      const { alerts } = await api.get(`/alerts?branchId=${appState.branchId}`);
      const list = document.getElementById('notif-drawer-list');
      list.innerHTML = alerts.map(a => `
        <div class="notif-item">
          <div class="flex justify-between"><span class="badge ${a.tipo === 'STOCK_AGOTADO' ? 'badge-danger' : 'badge-warning'}">${a.tipo === 'STOCK_AGOTADO' ? '✕ Agotado' : '▲ Bajo'}</span><span class="field-hint">${esc(a.sucursalNombre)}</span></div>
          <div><strong>${esc(a.sku)}</strong> — ${esc(a.productoNombre)}</div>
          <div class="field-hint">Actual: ${a.stock} / Mín: ${a.stockMinimo}</div>
        </div>
      `).join('') || `<div class="empty-state">✓ Sin alertas activas.</div>`;
    }
  });
  document.getElementById('btn-close-notif').addEventListener('click', () => document.getElementById('notif-drawer').classList.add('hidden'));
  document.getElementById('btn-open-alerts-view').addEventListener('click', () => {
    document.getElementById('notif-drawer').classList.add('hidden');
    navigate('alertas');
  });

  document.getElementById('btn-open-sidebar').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-overlay').classList.add('open');
  });
  const closeSb = () => {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
  };
  document.getElementById('btn-close-sidebar').addEventListener('click', closeSb);
  document.getElementById('sidebar-overlay').addEventListener('click', closeSb);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  // Restaurar sesión si existe token vigente
  if (getAuthToken()) {
    try {
      const { user } = await api.get('/auth/me');
      if (user) await enterSession(user);
    } catch {
      setAuthToken(null);
    }
  }
}

document.addEventListener('DOMContentLoaded', init);
