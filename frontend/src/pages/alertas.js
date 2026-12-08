import { api } from '../api/client.js';
import { fmtDate, esc } from '../utils/format.js';
import { showToast } from '../components/ui.js';

export async function renderAlertas(main, ctx) {
  const { alerts, config } = await api.get(`/alerts?branchId=${ctx.branchId}`);
  const cfg = config || { canal_in_app: 1, canal_email_digest: 1, frecuencia_digest: 'CADA_6_HORAS', destinatarios_email: 'bodega@sgib.com,admin@sgib.com' };

  main.innerHTML = `
    <div>
      <h1>Centro de Alertas y Digest Multiproducto (H6 / RF-011)</h1>
      <p>Configura canales In-App y correos resumen consolidados persistidos en MySQL.</p>
    </div>

    <section class="card">
      <div class="card-header">
        <h3>Panel de Configuración Paramétrica</h3>
        <span class="badge badge-info">Último digest: ${fmtDate(cfg.ultimo_digest_enviado)}</span>
      </div>
      <div class="form-grid">
        <div class="form-group"><label class="switch"><input type="checkbox" id="cfg-inapp" ${cfg.canal_in_app ? 'checked' : ''} /><span><strong>Canal In-App (Campana y Toasts)</strong></span></label></div>
        <div class="form-group"><label class="switch"><input type="checkbox" id="cfg-email" ${cfg.canal_email_digest ? 'checked' : ''} /><span><strong>Canal Email Consolidado (Digest)</strong></span></label></div>
        <div class="form-group">
          <label class="form-label" for="cfg-freq">Frecuencia</label>
          <select id="cfg-freq" class="form-control">
            <option value="INMEDIATO_CONSOLIDADO" ${cfg.frecuencia_digest === 'INMEDIATO_CONSOLIDADO' ? 'selected' : ''}>Inmediato consolidado</option>
            <option value="CADA_6_HORAS" ${cfg.frecuencia_digest === 'CADA_6_HORAS' ? 'selected' : ''}>Cada 6 horas</option>
            <option value="DIARIO_8AM" ${cfg.frecuencia_digest === 'DIARIO_8AM' ? 'selected' : ''}>Diario 8:00 a.m.</option>
          </select>
        </div>
        <div class="form-group"><label class="form-label" for="cfg-dest">Destinatarios</label><input id="cfg-dest" class="form-control" value="${esc(cfg.destinatarios_email)}" /></div>
      </div>
      <div class="flex flex-wrap gap-1 mt-2">
        <button type="button" class="btn btn-primary" id="btn-save-cfg">Guardar Parámetros</button>
        <button type="button" class="btn btn-secondary" id="btn-send-digest">✉️ Procesar Envío de Digest Consolidado</button>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <h3>Plantilla de Correo Consolidado (Digest Multiproducto)</h3>
        <span class="badge badge-success">✓ 1 correo para ${alerts.length} producto(s)</span>
      </div>
      <div class="email-preview">
        <div class="email-preview-header">
          <div style="font-size:0.8rem; color:#94A3B8;">Para: ${esc(cfg.destinatarios_email)}</div>
          <div style="font-weight:700; margin-top:4px;">[SGIB Resumen] ${alerts.length} producto(s) requieren reabastecimiento</div>
        </div>
        <div class="email-preview-body">
          <div class="table-wrapper">
            <table>
              <thead><tr><th>Estado</th><th>Sucursal</th><th>SKU</th><th>Producto</th><th class="text-right">Actual</th><th class="text-right">Mínimo</th><th>Gestión</th></tr></thead>
              <tbody>
                ${alerts.map(a => `
                  <tr>
                    <td><span class="badge ${a.tipo === 'STOCK_AGOTADO' ? 'badge-danger' : 'badge-warning'}">${a.tipo === 'STOCK_AGOTADO' ? '✕ Agotado' : '▲ Stock Bajo'}</span></td>
                    <td>${esc(a.sucursalNombre)}</td>
                    <td class="mono">${esc(a.sku)}</td>
                    <td>${esc(a.productoNombre)}</td>
                    <td class="text-right font-bold">${a.stock}</td>
                    <td class="text-right">${a.stockMinimo}</td>
                    <td>
                      ${a.estado === 'GESTIONADA'
                        ? `<span class="badge badge-success">✓ Gestionada</span>`
                        : `<button type="button" class="btn btn-secondary btn-sm btn-man-a" data-p="${a.productoId}" data-s="${a.sucursalId}" data-st="${a.stock}" data-min="${a.stockMinimo}">Gestionar</button>`
                      }
                    </td>
                  </tr>
                `).join('') || `<tr><td colspan="7" class="empty-state">Sin alertas pendientes.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  `;

  document.getElementById('btn-save-cfg').addEventListener('click', async () => {
    try {
      await api.put('/alerts/config', {
        canalInApp: document.getElementById('cfg-inapp').checked,
        canalEmailDigest: document.getElementById('cfg-email').checked,
        frecuenciaDigest: document.getElementById('cfg-freq').value,
        destinatariosEmail: document.getElementById('cfg-dest').value
      });
      showToast('Parámetros de notificación guardados en MySQL.', 'success');
      await ctx.refreshAll();
    } catch (err) { showToast(err.message, 'danger'); }
  });

  document.getElementById('btn-send-digest').addEventListener('click', async () => {
    try {
      const res = await api.post('/alerts/send-digest', {});
      showToast(res.message, 'success');
      await ctx.refreshAll();
    } catch (err) { showToast(err.message, 'danger'); }
  });

  document.querySelectorAll('.btn-man-a').forEach(b => b.addEventListener('click', async () => {
    try {
      await api.patch('/alerts/manage', {
        productoId: Number(b.dataset.p), sucursalId: Number(b.dataset.s),
        stock: Number(b.dataset.st), stockMinimo: Number(b.dataset.min)
      });
      showToast('Alerta marcada como gestionada.', 'success');
      await ctx.refreshAll();
    } catch (err) { showToast(err.message, 'danger'); }
  }));
}
