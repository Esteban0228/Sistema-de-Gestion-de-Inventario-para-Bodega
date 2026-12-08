import { api } from '../api/client.js';
import { fmtCOP, parseCOP, applyCOPMask, fmtDate, esc, MOV_LABELS, setFieldValidity } from '../utils/format.js';
import { openModal, closeModal, showToast } from '../components/ui.js';

export async function renderInventario(main, ctx) {
  const { products, lots } = await api.get(`/products?branchId=${ctx.branchId}`);
  const canCreate = ctx.user.role !== 'VENDEDOR';

  main.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1>Catálogo de Inventario y Lotes PEPS</h1>
        <p>Valuación calculada en MySQL por lotes activos (<strong>PEPS / FIFO</strong>, H7).</p>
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
              <th>SKU</th><th>Producto / Ubicación</th><th>Categoría</th>
              <th class="text-right">Stock</th><th class="text-right">Precio Venta</th>
              <th class="text-right">Valorización PEPS</th><th>Estado</th><th>Acciones</th>
            </tr>
          </thead>
          <tbody id="inv-table-body"></tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>Desglose de Inventario por Lotes (Método PEPS / FIFO)</h3>
          <p class="field-hint">Orden cronológico de consumo automático</p>
        </div>
      </div>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Lote</th><th>Fecha Ingreso</th><th>SKU / Producto</th><th>Sucursal</th>
              <th>Origen</th><th class="text-right">Saldo</th><th class="text-right">Costo Unit.</th><th class="text-right">Valor Lote</th>
            </tr>
          </thead>
          <tbody>
            ${lots.map(l => `
              <tr>
                <td class="mono font-bold">${esc(l.codigo)}</td>
                <td>${fmtDate(l.fecha)}</td>
                <td><span class="mono">${esc(l.sku)}</span> — ${esc(l.productoNombre)}</td>
                <td>${esc(l.sucursalNombre)}</td>
                <td><span class="badge badge-info">${MOV_LABELS[l.origen] || l.origen}</span></td>
                <td class="text-right font-bold">${l.cantidadDisponible} / ${l.cantidadInicial}</td>
                <td class="text-right mono">${fmtCOP(l.costoUnitario)}</td>
                <td class="text-right mono font-bold">${fmtCOP(l.cantidadDisponible * l.costoUnitario)}</td>
              </tr>
            `).join('') || `<tr><td colspan="8" class="empty-state">No hay lotes activos.</td></tr>`}
          </tbody>
        </table>
      </div>
    </section>
  `;

  const drawProducts = () => {
    const q = document.getElementById('inv-search').value.trim().toLowerCase();
    const statusF = document.getElementById('inv-status-filter').value;
    const tbody = document.getElementById('inv-table-body');

    const filtered = products.filter(p => {
      const matchQ = !q || p.sku.toLowerCase().includes(q) || p.nombre.toLowerCase().includes(q);
      const stock = Number(p.stock);
      const st = stock === 0 ? 'AGOTADO' : (stock <= p.stockMinimo ? 'BAJO' : 'OPTIMO');
      return matchQ && (statusF === 'ALL' || statusF === st);
    });

    tbody.innerHTML = filtered.map(p => {
      const stock = Number(p.stock);
      const badge = stock === 0
        ? `<span class="badge badge-danger">✕ Agotado</span>`
        : stock <= p.stockMinimo
          ? `<span class="badge badge-warning">▲ Stock Bajo</span>`
          : `<span class="badge badge-success">✓ Óptimo</span>`;

      return `
        <tr>
          <td class="mono font-bold">${esc(p.sku)}</td>
          <td><strong>${esc(p.nombre)}</strong><div class="field-hint">${esc(p.pasillo)} · ${esc(p.estante)} · ${esc(p.nivel)} (${p.lotsCount} lotes)</div></td>
          <td>${esc(p.categoriaNombre)}</td>
          <td class="text-right font-bold">${stock} <span class="field-hint">/ mín ${p.stockMinimo}</span></td>
          <td class="text-right mono">${fmtCOP(p.precioVenta)}</td>
          <td class="text-right mono font-bold">${fmtCOP(p.pepsValue)}</td>
          <td>${badge}</td>
          <td><button type="button" class="btn btn-secondary btn-sm btn-det" data-id="${p.id}">Ver Ficha y Lotes</button></td>
        </tr>
      `;
    }).join('') || `<tr><td colspan="8" class="empty-state">Sin resultados.</td></tr>`;

    tbody.querySelectorAll('.btn-det').forEach(b => {
      b.addEventListener('click', () => openDetailModal(Number(b.dataset.id), ctx));
    });
  };

  document.getElementById('inv-search').addEventListener('input', drawProducts);
  document.getElementById('inv-status-filter').addEventListener('change', drawProducts);
  document.getElementById('btn-new-product')?.addEventListener('click', () => openNewProductModal(ctx));
  drawProducts();
}

async function openDetailModal(prodId, ctx) {
  const { product, lots, history } = await api.get(`/products/${prodId}/detail?branchId=${ctx.branchId}`);
  const stock = lots.reduce((a, l) => a + Number(l.cantidadDisponible), 0);
  const pepsVal = lots.reduce((a, l) => a + Number(l.cantidadDisponible) * Number(l.costoUnitario), 0);

  openModal({
    title: `Ficha Técnica: ${esc(product.sku)} — ${esc(product.nombre)}`,
    size: 'modal-lg',
    bodyHtml: `
      <div class="kpi-grid">
        <div class="kpi-card"><span class="kpi-label">Stock</span><span class="kpi-value">${stock} uds</span><span class="kpi-sub">Mínimo: ${product.stockMinimo}</span></div>
        <div class="kpi-card"><span class="kpi-label">Valorización PEPS</span><span class="kpi-value">${fmtCOP(pepsVal)}</span><span class="kpi-sub">Venta: ${fmtCOP(product.precioVenta)}</span></div>
        <div class="kpi-card"><span class="kpi-label">Ubicación</span><span class="kpi-value" style="font-size:1.1rem;">${esc(product.pasillo)} · ${esc(product.estante)} · ${esc(product.nivel)}</span><span class="kpi-sub">${esc(product.categoriaNombre)}</span></div>
      </div>
      <h4>Lotes Activos PEPS</h4>
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Lote</th><th>Fecha</th><th>Sucursal</th><th class="text-right">Saldo</th><th class="text-right">Costo Unit.</th><th class="text-right">Valor</th></tr></thead>
          <tbody>
            ${lots.map(l => `<tr><td class="mono">${esc(l.codigo)}</td><td>${fmtDate(l.fecha)}</td><td>${esc(l.sucursalNombre)}</td><td class="text-right font-bold">${l.cantidadDisponible}</td><td class="text-right mono">${fmtCOP(l.costoUnitario)}</td><td class="text-right mono font-bold">${fmtCOP(l.cantidadDisponible * l.costoUnitario)}</td></tr>`).join('') || `<tr><td colspan="6" class="empty-state">Sin lotes activos.</td></tr>`}
          </tbody>
        </table>
      </div>
      <h4>Historial del SKU</h4>
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Fecha</th><th>Referencia</th><th>Tipo</th><th class="text-right">Cant.</th><th class="text-right">Costo PEPS</th></tr></thead>
          <tbody>
            ${history.map(h => `<tr><td>${fmtDate(h.fecha)}</td><td class="mono">${esc(h.referencia)}</td><td>${MOV_LABELS[h.tipo] || h.tipo}</td><td class="text-right font-bold">${h.cantidad}</td><td class="text-right mono">${fmtCOP(h.costoPeps)}</td></tr>`).join('') || `<tr><td colspan="5" class="empty-state">Sin movimientos.</td></tr>`}
          </tbody>
        </table>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-primary" id="det-close">Cerrar</button>`
  });
  document.getElementById('det-close').addEventListener('click', closeModal);
}

async function openNewProductModal(ctx) {
  const [cats, provs] = await Promise.all([api.get('/catalogs/categories'), api.get('/catalogs/suppliers')]);
  const activeSucs = ctx.branches.filter(b => b.estado === 'ACTIVA');
  const defaultSuc = ctx.branchId || ctx.user.sucursalId || activeSucs[0]?.id || 1;

  openModal({
    title: 'Registrar Nuevo Producto (RF-006 / H8)',
    size: 'modal-lg',
    bodyHtml: `
      <div class="alert-banner"><span>ℹ️</span><div>Con <strong>Stock Inicial &gt; 0</strong> se crea automáticamente el lote PEPS y el movimiento <code class="mono">INVENTARIO_INICIAL</code> en MySQL (H8).</div></div>
      <div class="form-grid">
        <div class="form-group"><label class="form-label" for="np-sku">SKU <span class="req">*</span></label><input id="np-sku" class="form-control mono" placeholder="EL-TAL-05" /><div class="field-feedback" id="err-np-sku"></div></div>
        <div class="form-group"><label class="form-label" for="np-name">Nombre <span class="req">*</span></label><input id="np-name" class="form-control" /><div class="field-feedback" id="err-np-name"></div></div>
        <div class="form-group"><label class="form-label" for="np-cat">Categoría</label><select id="np-cat" class="form-control">${cats.filter(c => c.estado === 'ACTIVA').map(c => `<option value="${c.id}">${esc(c.nombre)} (${esc(c.sucursalNombre)})</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="np-prov">Proveedor</label><select id="np-prov" class="form-control">${provs.map(p => `<option value="${p.id}">${esc(p.razonSocial)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="np-buy">Costo Compra (COP) <span class="req">*</span></label><input id="np-buy" class="form-control mono" placeholder="$ 25.000" /><div class="field-feedback" id="err-np-buy"></div></div>
        <div class="form-group"><label class="form-label" for="np-sell">Precio Venta (COP) <span class="req">*</span></label><input id="np-sell" class="form-control mono" placeholder="$ 38.000" /><div class="field-feedback" id="err-np-sell"></div></div>
        <div class="form-group"><label class="form-label" for="np-min">Stock Mínimo <span class="req">*</span></label><input id="np-min" type="number" min="1" value="5" class="form-control" /><div class="field-feedback" id="err-np-min"></div></div>
        <div class="form-group"><label class="form-label" for="np-init">Stock Inicial</label><input id="np-init" type="number" min="0" value="0" class="form-control" /><div class="field-feedback" id="err-np-init"></div></div>
        <div class="form-group"><label class="form-label" for="np-suc">Sucursal</label><select id="np-suc" class="form-control" ${ctx.user.role !== 'ADMINISTRADOR' ? 'disabled' : ''}>${activeSucs.map(s => `<option value="${s.id}" ${s.id === defaultSuc ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="np-loc">Ubicación</label><input id="np-loc" class="form-control" value="P-01 / E-01 / N-01" /></div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-secondary" id="np-cancel">Cancelar</button><button type="button" class="btn btn-primary" id="np-save" disabled>Guardar Producto</button>`
  });

  const skuEl = document.getElementById('np-sku');
  const nameEl = document.getElementById('np-name');
  const buyEl = document.getElementById('np-buy');
  const sellEl = document.getElementById('np-sell');
  const minEl = document.getElementById('np-min');
  const initEl = document.getElementById('np-init');
  const saveBtn = document.getElementById('np-save');

  const validate = () => {
    skuEl.value = skuEl.value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const v1 = setFieldValidity(skuEl, document.getElementById('err-np-sku'), skuEl.value.length >= 3, 'Mínimo 3 caracteres.');
    const v2 = setFieldValidity(nameEl, document.getElementById('err-np-name'), nameEl.value.trim().length >= 3, 'Nombre obligatorio.');
    const buy = parseCOP(buyEl.value);
    const sell = parseCOP(sellEl.value);
    const v3 = setFieldValidity(buyEl, document.getElementById('err-np-buy'), buy > 0, 'Costo debe ser > $ 0.');
    const v4 = setFieldValidity(sellEl, document.getElementById('err-np-sell'), sell > buy && sell > 0, sell <= buy ? 'RN-007: Precio venta debe ser mayor al costo.' : `Margen: ${fmtCOP(sell - buy)}`);
    const v5 = setFieldValidity(minEl, document.getElementById('err-np-min'), parseInt(minEl.value, 10) > 0, 'RN-011: Debe ser > 0.');
    const v6 = setFieldValidity(initEl, document.getElementById('err-np-init'), parseInt(initEl.value, 10) >= 0, 'No puede ser negativo.');
    saveBtn.disabled = !(v1 && v2 && v3 && v4 && v5 && v6);
  };

  [skuEl, nameEl, minEl, initEl].forEach(el => el.addEventListener('input', validate));
  [buyEl, sellEl].forEach(el => el.addEventListener('input', () => { applyCOPMask(el); validate(); }));
  document.getElementById('np-cancel').addEventListener('click', closeModal);

  saveBtn.addEventListener('click', async () => {
    try {
      const loc = document.getElementById('np-loc').value.split('/').map(s => s.trim());
      const res = await api.post('/products', {
        sku: skuEl.value.trim(),
        nombre: nameEl.value.trim(),
        categoriaId: Number(document.getElementById('np-cat').value),
        proveedorId: Number(document.getElementById('np-prov').value),
        precioCompra: parseCOP(buyEl.value),
        precioVenta: parseCOP(sellEl.value),
        stockMinimo: parseInt(minEl.value, 10),
        stockInicial: parseInt(initEl.value, 10) || 0,
        sucursalId: Number(document.getElementById('np-suc').value),
        pasillo: loc[0], estante: loc[1], nivel: loc[2]
      });
      closeModal();
      showToast(res.message, 'success');
      await ctx.refreshAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
}
