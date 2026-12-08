import { api } from '../api/client.js';
import { fmtCOP, fmtDate, esc, MOV_LABELS } from '../utils/format.js';

export async function renderDashboard(main, ctx) {
  const [dash, alertRes] = await Promise.all([
    api.get(`/reports/dashboard?branchId=${ctx.branchId}`),
    api.get(`/alerts?branchId=${ctx.branchId}`)
  ]);
  const alerts = alertRes.alerts || [];
  const activeAlertsCount = alerts.filter(a => a.estado === 'ACTIVA').length;

  main.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1>Panel Operativo</h1>
        <p>Datos en tiempo real desde MySQL con valorización por lotes <strong>PEPS / FIFO</strong>.</p>
      </div>
      <div class="flex flex-wrap gap-1">
        ${ctx.canAccess('entradas') ? `<button type="button" class="btn btn-secondary" id="dash-go-entry">📥 Nueva Entrada</button>` : ''}
        <button type="button" class="btn btn-primary" id="dash-go-dispatch">📤 Salida / Venta Multiproducto</button>
      </div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Unidades en Stock</span>
        <span class="kpi-value">${dash.totalUnits.toLocaleString('es-CO')}</span>
        <span class="kpi-sub">Suma real de lotes activos</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Valorización Real (PEPS)</span>
        <span class="kpi-value">${fmtCOP(dash.totalPepsValue)}</span>
        <span class="kpi-sub">Lote × costo unitario propio</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Alertas Activas</span>
        <span class="kpi-value" style="color:${activeAlertsCount > 0 ? 'var(--danger)' : 'var(--success)'};">${activeAlertsCount}</span>
        <span class="kpi-sub">${alerts.filter(a => a.tipo === 'STOCK_AGOTADO').length} agotados · ${alerts.filter(a => a.tipo === 'STOCK_BAJO').length} bajo mínimo</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Ventas Registradas</span>
        <span class="kpi-value">${fmtCOP(dash.totalSales)}</span>
        <span class="kpi-sub">${dash.salesCount} comprobante(s)</span>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>Actividad Reciente del Kárdex</h3>
          <p class="field-hint">Últimos movimientos persistidos en base de datos</p>
        </div>
        ${ctx.canAccess('kardex') ? `<button type="button" class="btn btn-secondary btn-sm" id="dash-go-kardex">Ver Kárdex Completo</button>` : ''}
      </div>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr><th>Fecha</th><th>Referencia</th><th>Tipo</th><th>Sucursal</th><th class="text-right">Costo PEPS</th><th class="text-right">Total Venta</th></tr>
          </thead>
          <tbody>
            ${dash.recentMovements.map(m => `
              <tr>
                <td>${fmtDate(m.fecha)}</td>
                <td class="mono">${esc(m.referencia)}</td>
                <td><span class="badge ${m.tipo.startsWith('SALIDA') ? 'badge-warning' : 'badge-info'}">${MOV_LABELS[m.tipo] || m.tipo}</span></td>
                <td>${esc(m.sucursalNombre)}</td>
                <td class="text-right mono">${fmtCOP(m.costoTotalPeps)}</td>
                <td class="text-right mono font-bold">${Number(m.totalVenta) > 0 ? fmtCOP(m.totalVenta) : '—'}</td>
              </tr>
            `).join('') || `<tr><td colspan="6" class="empty-state">No hay movimientos registrados.</td></tr>`}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.getElementById('dash-go-dispatch')?.addEventListener('click', () => ctx.navigate('salidas'));
  document.getElementById('dash-go-entry')?.addEventListener('click', () => ctx.navigate('entradas'));
  document.getElementById('dash-go-kardex')?.addEventListener('click', () => ctx.navigate('kardex'));
}
