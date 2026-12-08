import { api } from '../api/client.js';
import { fmtCOP, esc, ROLE_LABELS, downloadCSV } from '../utils/format.js';
import { openModal, closeModal, confirmAction, showToast } from '../components/ui.js';

// GESTIÓN DE USUARIOS Y BANDEJA DE PRE-REGISTROS (RF-001, H5, H13)
export async function renderUsuarios(main, ctx) {
  const users = await api.get('/users');
  const pending = users.filter(u => u.estado === 'PENDIENTE');
  const registered = users.filter(u => u.estado !== 'PENDIENTE');

  main.innerHTML = `
    <div class="flex flex-wrap justify-between items-center gap-2">
      <div><h1>Gestión de Usuarios y Onboarding Dual (RF-001 / H5)</h1><p>Autorización de pre-registros con <code class="mono">HARD DELETE</code> real en MySQL y switch Activo/Inactivo.</p></div>
      <button type="button" class="btn btn-primary" id="btn-adm-new-u">+ Alta Administrativa Directa</button>
    </div>

    <section class="card">
      <div class="card-header">
        <div><h3>Bandeja de Pre-registros Pendientes</h3><p class="field-hint">Rechazar ejecuta DELETE físico en la tabla usuarios (H5).</p></div>
        <span class="badge ${pending.length ? 'badge-warning' : 'badge-success'}">${pending.length} pendiente(s)</span>
      </div>
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Documento</th><th>Nombre</th><th>Correo / Usuario</th><th>Rol</th><th>Sucursal</th><th>Decisión</th></tr></thead>
          <tbody>
            ${pending.map(u => `
              <tr>
                <td class="mono">${esc(u.documento)}</td>
                <td><strong>${esc(u.nombre)}</strong></td>
                <td>${esc(u.email)} <div class="field-hint mono">@${esc(u.username)}</div></td>
                <td>${ROLE_LABELS[u.role]}</td>
                <td>${esc(u.sucursalNombre || '—')}</td>
                <td>
                  <div class="flex gap-1">
                    <button type="button" class="btn btn-success btn-sm btn-app-u" data-id="${u.id}">✓ Aprobar</button>
                    <button type="button" class="btn btn-outline-danger btn-sm btn-rej-u" data-id="${u.id}" data-name="${esc(u.nombre)}">✕ Rechazar (Hard Delete)</button>
                  </div>
                </td>
              </tr>
            `).join('') || `<tr><td colspan="6" class="empty-state">✓ Sin pre-registros pendientes.</td></tr>`}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-header"><h3>Usuarios Registrados</h3></div>
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Documento</th><th>Nombre</th><th>Correo</th><th>Rol</th><th>Sucursal</th><th>Estado</th></tr></thead>
          <tbody>
            ${registered.map(u => {
              const isSelf = u.id === ctx.user.id;
              return `
                <tr>
                  <td class="mono">${esc(u.documento)}</td>
                  <td><strong>${esc(u.nombre)}</strong> ${isSelf ? '<span class="badge badge-info">Tú</span>' : ''}</td>
                  <td>${esc(u.email)}</td>
                  <td>
                    <select class="form-control sel-u-role" data-id="${u.id}" data-suc="${u.sucursalId || 1}" ${isSelf ? 'disabled' : ''} style="min-height:36px; padding:4px 8px;">
                      <option value="ADMINISTRADOR" ${u.role === 'ADMINISTRADOR' ? 'selected' : ''}>Administrador</option>
                      <option value="ENCARGADO_BODEGA" ${u.role === 'ENCARGADO_BODEGA' ? 'selected' : ''}>Encargado de Bodega</option>
                      <option value="VENDEDOR" ${u.role === 'VENDEDOR' ? 'selected' : ''}>Vendedor</option>
                    </select>
                  </td>
                  <td>${u.role === 'ADMINISTRADOR' ? 'Global' : esc(u.sucursalNombre || '—')}</td>
                  <td>
                    <label class="switch">
                      <input type="checkbox" class="sw-u-st" data-id="${u.id}" ${u.estado === 'ACTIVO' ? 'checked' : ''} ${isSelf ? 'disabled' : ''} />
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

  document.querySelectorAll('.btn-app-u').forEach(b => b.addEventListener('click', async () => {
    try { const r = await api.post(`/users/${b.dataset.id}/approve`, {}); showToast(r.message, 'success'); await ctx.refreshAll(); }
    catch (e) { showToast(e.message, 'danger'); }
  }));

  document.querySelectorAll('.btn-rej-u').forEach(b => b.addEventListener('click', () => {
    confirmAction({
      title: 'Confirmar HARD DELETE (H5)',
      message: `¿Rechazar y eliminar físicamente de MySQL la solicitud de <strong>${esc(b.dataset.name)}</strong>?`,
      confirmLabel: 'Confirmar Hard Delete',
      onConfirm: async () => {
        try { const r = await api.del(`/users/${b.dataset.id}/reject`); showToast(r.message, 'warning'); await ctx.refreshAll(); }
        catch (e) { showToast(e.message, 'danger'); }
      }
    });
  }));

  document.querySelectorAll('.sw-u-st').forEach(sw => sw.addEventListener('change', async () => {
    try { await api.patch(`/users/${sw.dataset.id}`, { estado: sw.checked ? 'ACTIVO' : 'INACTIVO' }); showToast('Estado actualizado.', 'info'); await ctx.refreshAll(); }
    catch (e) { showToast(e.message, 'danger'); }
  }));

  document.querySelectorAll('.sel-u-role').forEach(sel => sel.addEventListener('change', async () => {
    try { await api.patch(`/users/${sel.dataset.id}`, { role: sel.value, sucursalId: Number(sel.dataset.suc) }); showToast('Rol actualizado.', 'success'); await ctx.refreshAll(); }
    catch (e) { showToast(e.message, 'danger'); }
  }));

  document.getElementById('btn-adm-new-u').addEventListener('click', () => {
    openModal({
      title: 'Alta Administrativa Directa (RF-001)', size: 'modal-md',
      bodyHtml: `
        <div class="form-grid">
          <div class="form-group"><label class="form-label">Documento *</label><input id="au-doc" class="form-control" /></div>
          <div class="form-group"><label class="form-label">Nombre *</label><input id="au-name" class="form-control" /></div>
          <div class="form-group"><label class="form-label">Correo *</label><input id="au-mail" type="email" class="form-control" /></div>
          <div class="form-group"><label class="form-label">Usuario *</label><input id="au-user" class="form-control" /></div>
          <div class="form-group"><label class="form-label">Rol</label><select id="au-role" class="form-control"><option value="ENCARGADO_BODEGA">Encargado de Bodega</option><option value="VENDEDOR">Vendedor</option><option value="ADMINISTRADOR">Administrador</option></select></div>
          <div class="form-group"><label class="form-label">Sucursal</label><select id="au-suc" class="form-control">${ctx.branches.filter(s => s.estado === 'ACTIVA').map(s => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('')}</select></div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" id="au-can">Cancelar</button><button type="button" class="btn btn-primary" id="au-ok">Crear Usuario</button>`
    });
    document.getElementById('au-can').addEventListener('click', closeModal);
    document.getElementById('au-ok').addEventListener('click', async () => {
      try {
        await api.post('/users', {
          documento: document.getElementById('au-doc').value, nombre: document.getElementById('au-name').value,
          email: document.getElementById('au-mail').value, username: document.getElementById('au-user').value,
          role: document.getElementById('au-role').value, sucursalId: Number(document.getElementById('au-suc').value)
        });
        closeModal(); showToast('Usuario creado en estado ACTIVO (clave inicial: Sgib2026*).', 'success'); await ctx.refreshAll();
      } catch (e) { showToast(e.message, 'danger'); }
    });
  });
}

// GESTIÓN DE SUCURSALES (RF-003, RN-006, H13)
export async function renderSucursales(main, ctx) {
  const branches = await api.get('/branches');
  main.innerHTML = `
    <div class="flex flex-wrap justify-between items-center gap-2">
      <div><h1>Gestión de Sucursales (RF-003)</h1><p>Protección RN-006 contra eliminación de sedes con inventario o usuarios.</p></div>
      <button type="button" class="btn btn-primary" id="btn-new-suc">+ Nueva Sucursal</button>
    </div>
    <section class="card">
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Sucursal</th><th>Ciudad / Dirección</th><th>Teléfono</th><th class="text-right">Unidades</th><th class="text-right">Valor PEPS</th><th>Estado</th><th>Acciones</th></tr></thead>
          <tbody>
            ${branches.map(s => `
              <tr>
                <td><strong>${esc(s.nombre)}</strong></td>
                <td>${esc(s.ciudad)} <div class="field-hint">${esc(s.direccion)}</div></td>
                <td>${esc(s.telefono)}</td>
                <td class="text-right font-bold">${s.totalUnits}</td>
                <td class="text-right mono">${fmtCOP(s.totalPepsValue)}</td>
                <td><span class="badge ${s.estado === 'ACTIVA' ? 'badge-success' : 'badge-neutral'}">${s.estado}</span></td>
                <td>
                  <div class="flex gap-1">
                    <button type="button" class="btn btn-secondary btn-sm btn-st-s" data-id="${s.id}" data-next="${s.estado === 'ACTIVA' ? 'INACTIVA' : 'ACTIVA'}">${s.estado === 'ACTIVA' ? 'Inactivar' : 'Activar'}</button>
                    <button type="button" class="btn btn-outline-danger btn-sm btn-dl-s" data-id="${s.id}">Eliminar</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.querySelectorAll('.btn-st-s').forEach(b => b.addEventListener('click', async () => {
    await api.patch(`/branches/${b.dataset.id}/status`, { estado: b.dataset.next });
    showToast('Estado de sucursal actualizado.', 'info');
    await ctx.refreshAll();
  }));

  document.querySelectorAll('.btn-dl-s').forEach(b => b.addEventListener('click', async () => {
    try {
      await api.del(`/branches/${b.dataset.id}`);
      showToast('Sucursal eliminada.', 'success');
      await ctx.refreshAll();
    } catch (err) {
      if (err.code === 'HAS_RELATIONS') {
        confirmAction({
          title: 'Eliminación bloqueada (RN-006)', message: err.message,
          confirmLabel: 'Inactivar Sucursal', confirmClass: 'btn-primary',
          onConfirm: async () => {
            await api.patch(`/branches/${b.dataset.id}/status`, { estado: 'INACTIVA' });
            showToast('Sucursal inactivada.', 'info');
            await ctx.refreshAll();
          }
        });
      } else showToast(err.message, 'danger');
    }
  }));

  document.getElementById('btn-new-suc').addEventListener('click', () => {
    openModal({
      title: 'Nueva Sucursal', size: 'modal-sm',
      bodyHtml: `
        <div class="form-group"><label class="form-label">Nombre *</label><input id="s-n" class="form-control" /></div>
        <div class="form-group"><label class="form-label">Ciudad *</label><input id="s-c" class="form-control" /></div>
        <div class="form-group"><label class="form-label">Dirección</label><input id="s-d" class="form-control" /></div>
        <div class="form-group"><label class="form-label">Teléfono</label><input id="s-t" class="form-control" /></div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" id="s-can">Cancelar</button><button type="button" class="btn btn-primary" id="s-ok">Guardar</button>`
    });
    document.getElementById('s-can').addEventListener('click', closeModal);
    document.getElementById('s-ok').addEventListener('click', async () => {
      try {
        await api.post('/branches', { nombre: document.getElementById('s-n').value, ciudad: document.getElementById('s-c').value, direccion: document.getElementById('s-d').value, telefono: document.getElementById('s-t').value });
        closeModal(); showToast('Sucursal creada.', 'success'); await ctx.refreshAll();
      } catch (e) { showToast(e.message, 'danger'); }
    });
  });
}

// REPORTES COMPARATIVOS MULTI-SUCURSAL (RF-013, H13)
export async function renderReportes(main) {
  const rows = await api.get('/reports/branches-comparison');
  const maxVal = Math.max(1, ...rows.map(r => r.totalPepsValue));

  main.innerHTML = `
    <div class="flex flex-wrap justify-between items-center gap-2">
      <div><h1>Reportes Comparativos Multi-Sucursal (RF-013)</h1><p>Consolidado de existencias, valorización PEPS y ventas por sede.</p></div>
      <button type="button" class="btn btn-secondary" id="btn-rep-csv">⬇ Exportar CSV</button>
    </div>
    <section class="card">
      <div class="card-header"><h3>Valorización PEPS por Sucursal</h3></div>
      ${rows.map(r => `
        <div class="bar-row">
          <div class="flex justify-between"><strong>${esc(r.nombre)} (${esc(r.ciudad)})</strong><span class="mono font-bold">${fmtCOP(r.totalPepsValue)} (${r.totalUnits} uds)</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((r.totalPepsValue / maxVal) * 100)}%;"></div></div>
        </div>
      `).join('')}
    </section>
    <section class="card">
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Sucursal</th><th>Estado</th><th class="text-right">Existencias</th><th class="text-right">Valor PEPS</th><th class="text-right">Ventas</th><th class="text-right">Margen PEPS</th><th>Observación</th></tr></thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td><strong>${esc(r.nombre)}</strong></td>
                <td><span class="badge ${r.estado === 'ACTIVA' ? 'badge-success' : 'badge-neutral'}">${r.estado}</span></td>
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

  document.getElementById('btn-rep-csv').addEventListener('click', () => {
    downloadCSV('reporte_sucursales_sgib.csv', 'Sucursal,Ciudad,Unidades,ValorPEPS,Ventas,MargenPEPS\n' + rows.map(r => `${r.nombre},${r.ciudad},${r.totalUnits},${r.totalPepsValue},${r.ventasTotales},${r.margen}`).join('\n'));
  });
}
