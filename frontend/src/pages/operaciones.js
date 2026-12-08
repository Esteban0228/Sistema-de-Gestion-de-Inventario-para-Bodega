import { api } from '../api/client.js';
import { fmtCOP, parseCOP, applyCOPMask, fmtDate, esc, MOV_LABELS, setFieldValidity, downloadCSV } from '../utils/format.js';
import { openModal, closeModal, confirmAction, showToast } from '../components/ui.js';

// ENTRADAS MULTIPRODUCTO (RF-007)
export async function renderEntradas(main, ctx) {
  const [{ products }, provs] = await Promise.all([api.get('/products'), api.get('/catalogs/suppliers')]);
  const activeSucs = ctx.branches.filter(s => s.estado === 'ACTIVA');
  const defaultSuc = ctx.branchId || ctx.user.sucursalId || activeSucs[0]?.id || 1;
  const cart = [];

  main.innerHTML = `
    <div><h1>Entradas de Inventario (RF-007)</h1><p>Cada línea crea un nuevo lote <strong>PEPS</strong> en MySQL.</p></div>
    <section class="card">
      <div class="form-grid mb-2">
        <div class="form-group"><label class="form-label" for="ent-suc">Sucursal</label><select id="ent-suc" class="form-control" ${ctx.user.role !== 'ADMINISTRADOR' ? 'disabled' : ''}>${activeSucs.map(s => `<option value="${s.id}" ${s.id === defaultSuc ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="ent-prov">Proveedor</label><select id="ent-prov" class="form-control">${provs.map(p => `<option value="${p.id}">${esc(p.razonSocial)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="ent-ref">Referencia</label><input id="ent-ref" class="form-control mono" value="OC-${Date.now().toString().slice(-5)}" /></div>
      </div>
      <div class="form-grid items-center">
        <div class="form-group"><label class="form-label" for="ent-prod">Producto</label><select id="ent-prod" class="form-control">${products.map(p => `<option value="${p.id}">${esc(p.sku)} — ${esc(p.nombre)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="ent-qty">Cantidad</label><input id="ent-qty" type="number" min="1" value="10" class="form-control" /><div class="field-feedback" id="err-ent-qty"></div></div>
        <div class="form-group"><label class="form-label" for="ent-cost">Costo Unit. (COP)</label><input id="ent-cost" class="form-control mono" value="${fmtCOP(products[0]?.precioCompraRef || 10000)}" /><div class="field-feedback" id="err-ent-cost"></div></div>
        <div class="form-group" style="justify-content:flex-end;"><button type="button" class="btn btn-secondary" id="btn-add-ent">+ Agregar Línea</button></div>
      </div>
      <div class="table-wrapper mt-2">
        <table>
          <thead><tr><th>Producto</th><th class="text-right">Cant.</th><th class="text-right">Costo Unit.</th><th class="text-right">Subtotal</th><th>Acción</th></tr></thead>
          <tbody id="ent-body"></tbody>
        </table>
      </div>
      <div class="flex justify-between items-center mt-2">
        <div><strong>Total Entrada:</strong> <span class="mono font-bold" id="ent-tot">$ 0</span></div>
        <button type="button" class="btn btn-success" id="btn-save-ent" disabled>Confirmar Entrada</button>
      </div>
    </section>
  `;

  const costEl = document.getElementById('ent-cost');
  costEl.addEventListener('input', () => applyCOPMask(costEl));
  document.getElementById('ent-prod').addEventListener('change', (e) => {
    const p = products.find(x => x.id === Number(e.target.value));
    if (p) costEl.value = fmtCOP(p.precioCompraRef);
  });

  const drawCart = () => {
    const tbody = document.getElementById('ent-body');
    const tot = cart.reduce((a, i) => a + i.cantidad * i.costoUnitario, 0);
    document.getElementById('ent-tot').textContent = fmtCOP(tot);
    document.getElementById('btn-save-ent').disabled = cart.length === 0;
    tbody.innerHTML = cart.map((i, idx) => {
      const p = products.find(x => x.id === i.productoId);
      return `<tr><td><span class="mono">${esc(p.sku)}</span> — ${esc(p.nombre)}</td><td class="text-right font-bold">${i.cantidad}</td><td class="text-right mono">${fmtCOP(i.costoUnitario)}</td><td class="text-right mono font-bold">${fmtCOP(i.cantidad * i.costoUnitario)}</td><td><button type="button" class="btn btn-outline-danger btn-sm btn-rm" data-idx="${idx}">Quitar</button></td></tr>`;
    }).join('') || `<tr><td colspan="5" class="empty-state">Agrega productos a la orden de entrada.</td></tr>`;
    tbody.querySelectorAll('.btn-rm').forEach(b => b.addEventListener('click', () => { cart.splice(Number(b.dataset.idx), 1); drawCart(); }));
  };

  document.getElementById('btn-add-ent').addEventListener('click', () => {
    const qtyEl = document.getElementById('ent-qty');
    const qty = parseInt(qtyEl.value, 10);
    const cost = parseCOP(costEl.value);
    const v1 = setFieldValidity(qtyEl, document.getElementById('err-ent-qty'), qty > 0, 'Debe ser > 0.');
    const v2 = setFieldValidity(costEl, document.getElementById('err-ent-cost'), cost > 0, 'Debe ser > $ 0.');
    if (!v1 || !v2) return;
    cart.push({ productoId: Number(document.getElementById('ent-prod').value), cantidad: qty, costoUnitario: cost });
    drawCart();
  });

  document.getElementById('btn-save-ent').addEventListener('click', async () => {
    try {
      const res = await api.post('/movements/entries', {
        sucursalId: Number(document.getElementById('ent-suc').value),
        proveedorId: Number(document.getElementById('ent-prov').value),
        referencia: document.getElementById('ent-ref').value.trim(),
        items: cart
      });
      showToast(res.message, 'success');
      await ctx.refreshAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
  drawCart();
}

// SALIDAS / VENTAS MULTIPRODUCTO MAESTRO-DETALLE CON LIQUIDACIÓN PEPS (H12)
export async function renderSalidas(main, ctx) {
  const activeSucs = ctx.branches.filter(s => s.estado === 'ACTIVA');
  const defaultSuc = ctx.branchId || ctx.user.sucursalId || activeSucs[0]?.id || 1;
  const isSeller = ctx.user.role === 'VENDEDOR';
  let currentProducts = [];
  let cart = [];

  main.innerHTML = `
    <div><h1>Salidas y Ventas Multiproducto (Maestro-Detalle PEPS)</h1><p>Liquidación transaccional por consumo real de lotes <strong>PEPS/FIFO</strong> en MySQL (H12).</p></div>
    <section class="card">
      <div class="form-grid">
        <div class="form-group"><label class="form-label" for="sal-suc">Sucursal</label><select id="sal-suc" class="form-control" ${ctx.user.role !== 'ADMINISTRADOR' ? 'disabled' : ''}>${activeSucs.map(s => `<option value="${s.id}" ${s.id === defaultSuc ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="sal-type">Tipo de salida (RN-005)</label><select id="sal-type" class="form-control"><option value="SALIDA_VENTA">Venta (Facturación)</option>${!isSeller ? `<option value="SALIDA_DANO_PERDIDA">Daño / Pérdida</option><option value="SALIDA_DEVOLUCION">Devolución a Proveedor</option><option value="SALIDA_AJUSTE">Ajuste</option>` : ''}</select></div>
        <div class="form-group" id="sal-pay-grp"><label class="form-label" for="sal-pay">Medio de pago</label><select id="sal-pay" class="form-control"><option value="EFECTIVO">Efectivo</option><option value="TARJETA">Tarjeta</option><option value="TRANSFERENCIA">Transferencia</option></select></div>
        <div class="form-group"><label class="form-label" for="sal-ref">Referencia</label><input id="sal-ref" class="form-control mono" value="FAC-${Date.now().toString().slice(-5)}" /></div>
      </div>
      <hr style="border:none; border-top:1px solid var(--border-subtle); margin:16px 0;" />
      <div class="form-grid items-center">
        <div class="form-group"><label class="form-label" for="sal-prod">Producto</label><select id="sal-prod" class="form-control"></select></div>
        <div class="form-group"><label class="form-label" for="sal-qty">Cantidad</label><input id="sal-qty" type="number" min="1" value="1" class="form-control" /><div class="field-feedback" id="err-sal-qty"></div></div>
        <div class="form-group" style="justify-content:flex-end;"><button type="button" class="btn btn-secondary" id="btn-add-sal">+ Agregar al Despacho</button></div>
      </div>
      <div class="table-wrapper mt-2">
        <table>
          <thead><tr><th>Producto</th><th class="text-right">Cant.</th><th>Lotes PEPS a Consumir</th><th class="text-right">Costo PEPS</th><th class="text-right">Subtotal Venta</th><th>Acción</th></tr></thead>
          <tbody id="sal-body"></tbody>
        </table>
      </div>
      <div class="flex flex-wrap justify-between items-center mt-2 gap-2">
        <div class="flex flex-wrap gap-2">
          <div><span class="text-muted">Costo PEPS:</span> <strong class="mono" id="sal-cost">$ 0</strong></div>
          <div><span class="text-muted">Total Venta:</span> <strong class="mono" style="color:var(--primary);" id="sal-sell">$ 0</strong></div>
          <div><span class="text-muted">Margen PEPS:</span> <strong class="mono" style="color:var(--success);" id="sal-mgn">$ 0</strong></div>
        </div>
        <button type="button" class="btn btn-primary" id="btn-confirm-sal" disabled>Confirmar Despacho PEPS</button>
      </div>
    </section>
  `;

  const sucSel = document.getElementById('sal-suc');
  const typeSel = document.getElementById('sal-type');
  const prodSel = document.getElementById('sal-prod');

  const loadBranchProds = async () => {
    const res = await api.get(`/products?branchId=${sucSel.value}`);
    currentProducts = res.products;
    prodSel.innerHTML = currentProducts.map(p => `<option value="${p.id}">${esc(p.sku)} — ${esc(p.nombre)} (Disp: ${p.stock})</option>`).join('');
  };

  const drawCart = async () => {
    const isSale = typeSel.value === 'SALIDA_VENTA';
    document.getElementById('sal-pay-grp').classList.toggle('hidden', !isSale);
    const tbody = document.getElementById('sal-body');
    document.getElementById('btn-confirm-sal').disabled = cart.length === 0;

    if (!cart.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Agrega uno o más productos al despacho.</td></tr>`;
      document.getElementById('sal-cost').textContent = '$ 0';
      document.getElementById('sal-sell').textContent = isSale ? '$ 0' : '—';
      document.getElementById('sal-mgn').textContent = isSale ? '$ 0' : '—';
      return;
    }

    const preview = await api.post('/movements/dispatches/preview', { sucursalId: Number(sucSel.value), items: cart });
    let sumCost = 0; let sumSell = 0;
    tbody.innerHTML = preview.items.map((item, idx) => {
      const p = currentProducts.find(x => x.id === item.productoId);
      const sellSub = isSale ? item.cantidad * Number(p.precioVenta) : 0;
      sumCost += item.costoTotal; sumSell += sellSub;
      return `
        <tr>
          <td><strong>${esc(p.sku)}</strong> — ${esc(p.nombre)}</td>
          <td class="text-right font-bold">${item.cantidad}</td>
          <td>${item.breakdown.map(b => `<div class="field-hint mono">${esc(b.codigo)}: ${b.cantidad} × ${fmtCOP(b.costoUnitario)}</div>`).join('')}</td>
          <td class="text-right mono">${fmtCOP(item.costoTotal)}</td>
          <td class="text-right mono font-bold">${isSale ? fmtCOP(sellSub) : '—'}</td>
          <td><button type="button" class="btn btn-outline-danger btn-sm btn-rm-s" data-idx="${idx}">Quitar</button></td>
        </tr>
      `;
    }).join('');
    document.getElementById('sal-cost').textContent = fmtCOP(sumCost);
    document.getElementById('sal-sell').textContent = isSale ? fmtCOP(sumSell) : '—';
    document.getElementById('sal-mgn').textContent = isSale ? fmtCOP(sumSell - sumCost) : '—';
    tbody.querySelectorAll('.btn-rm-s').forEach(b => b.addEventListener('click', () => { cart.splice(Number(b.dataset.idx), 1); drawCart(); }));
  };

  sucSel.addEventListener('change', async () => { cart = []; await loadBranchProds(); await drawCart(); });
  typeSel.addEventListener('change', drawCart);

  document.getElementById('btn-add-sal').addEventListener('click', async () => {
    const qtyEl = document.getElementById('sal-qty');
    const qty = parseInt(qtyEl.value, 10);
    const prodId = Number(prodSel.value);
    const p = currentProducts.find(x => x.id === prodId);
    const inCart = cart.filter(i => i.productoId === prodId).reduce((a, b) => a + b.cantidad, 0);

    if (!(qty > 0)) return setFieldValidity(qtyEl, document.getElementById('err-sal-qty'), false, 'Cantidad debe ser > 0.');
    if (qty + inCart > Number(p.stock)) return setFieldValidity(qtyEl, document.getElementById('err-sal-qty'), false, `Stock insuficiente (máx. disponible: ${Number(p.stock) - inCart}).`);
    setFieldValidity(qtyEl, document.getElementById('err-sal-qty'), true, 'Validado contra lotes PEPS.');

    const existing = cart.find(i => i.productoId === prodId);
    if (existing) existing.cantidad += qty; else cart.push({ productoId: prodId, cantidad: qty });
    await drawCart();
  });

  document.getElementById('btn-confirm-sal').addEventListener('click', async () => {
    try {
      const res = await api.post('/movements/dispatches', {
        sucursalId: Number(sucSel.value),
        tipo: typeSel.value,
        medioPago: document.getElementById('sal-pay').value,
        referencia: document.getElementById('sal-ref').value.trim(),
        items: cart
      });
      showToast(res.message, 'success');
      await openReceipt(res.id);
      await ctx.refreshAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  await loadBranchProds();
  await drawCart();
}

export async function openReceipt(movId) {
  const mov = await api.get(`/movements/${movId}`);
  openModal({
    title: `Comprobante ${esc(mov.referencia)} — ${MOV_LABELS[mov.tipo] || mov.tipo}`,
    size: 'modal-lg',
    bodyHtml: `
      <div class="flex justify-between"><div><strong>Sucursal:</strong> ${esc(mov.sucursalNombre)} · <strong>Usuario:</strong> ${esc(mov.usuarioNombre)}</div><div><strong>Fecha:</strong> ${fmtDate(mov.fecha)}</div></div>
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Producto</th><th class="text-right">Cant.</th><th>Trazabilidad Lotes PEPS</th><th class="text-right">Costo PEPS</th><th class="text-right">Venta</th></tr></thead>
          <tbody>
            ${mov.detalles.map(d => `
              <tr>
                <td><span class="mono">${esc(d.sku)}</span> — ${esc(d.productoNombre)}</td>
                <td class="text-right font-bold">${d.cantidad}</td>
                <td>${(d.lotesUsados || []).map(l => `<div class="field-hint mono">${esc(l.codigo)}: ${l.cantidad} × ${fmtCOP(l.costoUnitario)}</div>`).join('')}</td>
                <td class="text-right mono">${fmtCOP(d.costoPeps)}</td>
                <td class="text-right mono font-bold">${Number(mov.totalVenta) > 0 ? fmtCOP(d.cantidad * d.precioUnitario) : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="flex justify-between"><strong>Costo Total PEPS: ${fmtCOP(mov.costoTotalPeps)}</strong>${Number(mov.totalVenta) > 0 ? `<strong style="color:var(--primary);">Total Venta: ${fmtCOP(mov.totalVenta)}</strong>` : ''}</div>
    `,
    footerHtml: `<button type="button" class="btn btn-primary" id="rcp-ok">Cerrar</button>`
  });
  document.getElementById('rcp-ok').addEventListener('click', closeModal);
}

// KÁRDEX Y CONSULTAS (RF-010, RF-012)
export async function renderKardex(main, ctx) {
  main.innerHTML = `
    <div class="flex justify-between items-center">
      <div><h1>Kárdex Transaccional</h1><p>Historial persistido de entradas, salidas, ventas e inventario inicial.</p></div>
      <button type="button" class="btn btn-secondary" id="btn-kx-csv">⬇ Exportar CSV</button>
    </div>
    <section class="card">
      <div class="filter-bar mb-2">
        <div class="form-group"><label class="form-label" for="kx-q">Buscar referencia</label><input id="kx-q" class="form-control" placeholder="FAC-, OC-, INI-..." /></div>
        <div class="form-group"><label class="form-label" for="kx-type">Tipo</label><select id="kx-type" class="form-control"><option value="ALL">Todos</option>${Object.entries(MOV_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      </div>
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Fecha</th><th>Referencia</th><th>Tipo</th><th>Sucursal</th><th>Ítems</th><th class="text-right">Costo PEPS</th><th class="text-right">Venta</th><th>Detalle</th></tr></thead>
          <tbody id="kx-body"></tbody>
        </table>
      </div>
    </section>
  `;
  let lastData = [];
  const load = async () => {
    const q = encodeURIComponent(document.getElementById('kx-q').value.trim());
    const tipo = document.getElementById('kx-type').value;
    lastData = await api.get(`/movements?branchId=${ctx.branchId}&tipo=${tipo}&q=${q}`);
    const tbody = document.getElementById('kx-body');
    tbody.innerHTML = lastData.map(m => `
      <tr>
        <td>${fmtDate(m.fecha)}</td>
        <td class="mono font-bold">${esc(m.referencia)}</td>
        <td><span class="badge ${m.tipo.startsWith('SALIDA') ? 'badge-warning' : 'badge-info'}">${MOV_LABELS[m.tipo] || m.tipo}</span></td>
        <td>${esc(m.sucursalNombre)}</td>
        <td>${m.itemsCount}</td>
        <td class="text-right mono">${fmtCOP(m.costoTotalPeps)}</td>
        <td class="text-right mono font-bold">${Number(m.totalVenta) > 0 ? fmtCOP(m.totalVenta) : '—'}</td>
        <td><button type="button" class="btn btn-secondary btn-sm btn-kx-v" data-id="${m.id}">Comprobante</button></td>
      </tr>
    `).join('') || `<tr><td colspan="8" class="empty-state">Sin resultados.</td></tr>`;
    tbody.querySelectorAll('.btn-kx-v').forEach(b => b.addEventListener('click', () => openReceipt(Number(b.dataset.id))));
  };
  document.getElementById('kx-q').addEventListener('input', load);
  document.getElementById('kx-type').addEventListener('change', load);
  document.getElementById('btn-kx-csv').addEventListener('click', () => {
    downloadCSV('kardex_sgib.csv', 'Fecha,Referencia,Tipo,CostoPEPS,Venta\n' + lastData.map(m => `${fmtDate(m.fecha)},${m.referencia},${m.tipo},${m.costoTotalPeps},${m.totalVenta}`).join('\n'));
  });
  await load();
}

// CATÁLOGOS: CATEGORÍAS Y PROVEEDORES (RF-004, RF-005, RN-006, RN-010)
export async function renderCatalogos(main, ctx) {
  const [cats, provs] = await Promise.all([api.get(`/catalogs/categories?branchId=${ctx.branchId}`), api.get('/catalogs/suppliers')]);
  main.innerHTML = `
    <div><h1>Categorías y Proveedores</h1><p>Categorías por sucursal (RN-010) con protección RN-006 y proveedores con NIT único.</p></div>
    <section class="card">
      <div class="card-header"><h3>Categorías</h3><button type="button" class="btn btn-primary btn-sm" id="btn-add-cat">+ Nueva Categoría</button></div>
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Nombre</th><th>Sucursal</th><th>Descripción</th><th>Estado</th><th>Acciones</th></tr></thead>
          <tbody>
            ${cats.map(c => `<tr><td><strong>${esc(c.nombre)}</strong></td><td>${esc(c.sucursalNombre)}</td><td>${esc(c.descripcion)}</td><td><span class="badge ${c.estado === 'ACTIVA' ? 'badge-success' : 'badge-neutral'}">${c.estado}</span></td><td><button type="button" class="btn btn-outline-danger btn-sm btn-del-c" data-id="${c.id}" data-name="${esc(c.nombre)}">Eliminar</button></td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>
    <section class="card">
      <div class="card-header"><h3>Proveedores</h3><button type="button" class="btn btn-primary btn-sm" id="btn-add-prov">+ Nuevo Proveedor</button></div>
      <div class="table-wrapper">
        <table>
          <thead><tr><th>NIT</th><th>Razón Social</th><th>Teléfono</th><th>Correo</th><th>Dirección</th></tr></thead>
          <tbody>${provs.map(p => `<tr><td class="mono">${esc(p.nit)}</td><td><strong>${esc(p.razonSocial)}</strong></td><td>${esc(p.telefono)}</td><td>${esc(p.email)}</td><td>${esc(p.direccion)}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    </section>
  `;

  document.querySelectorAll('.btn-del-c').forEach(b => b.addEventListener('click', async () => {
    try {
      await api.del(`/catalogs/categories/${b.dataset.id}`);
      showToast('Categoría eliminada.', 'success');
      await ctx.refreshAll();
    } catch (err) {
      if (err.code === 'HAS_RELATIONS') {
        confirmAction({
          title: 'Eliminación bloqueada (RN-006)',
          message: err.message,
          confirmLabel: 'Inactivar Categoría',
          confirmClass: 'btn-primary',
          onConfirm: async () => {
            await api.patch(`/catalogs/categories/${b.dataset.id}/status`, { estado: 'INACTIVA' });
            showToast('Categoría inactivada.', 'info');
            await ctx.refreshAll();
          }
        });
      } else showToast(err.message, 'danger');
    }
  }));

  document.getElementById('btn-add-cat').addEventListener('click', () => {
    const activeSucs = ctx.branches.filter(s => s.estado === 'ACTIVA');
    openModal({
      title: 'Nueva Categoría', size: 'modal-sm',
      bodyHtml: `
        <div class="form-group"><label class="form-label" for="c-suc">Sucursal</label><select id="c-suc" class="form-control" ${ctx.user.role !== 'ADMINISTRADOR' ? 'disabled' : ''}>${activeSucs.map(s => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="c-name">Nombre *</label><input id="c-name" class="form-control" /></div>
        <div class="form-group"><label class="form-label" for="c-desc">Descripción</label><input id="c-desc" class="form-control" /></div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" id="c-can">Cancelar</button><button type="button" class="btn btn-primary" id="c-ok">Guardar</button>`
    });
    document.getElementById('c-can').addEventListener('click', closeModal);
    document.getElementById('c-ok').addEventListener('click', async () => {
      try {
        await api.post('/catalogs/categories', { sucursalId: Number(document.getElementById('c-suc').value), nombre: document.getElementById('c-name').value, descripcion: document.getElementById('c-desc').value });
        closeModal(); showToast('Categoría creada.', 'success'); await ctx.refreshAll();
      } catch (err) { showToast(err.message, 'danger'); }
    });
  });

  document.getElementById('btn-add-prov').addEventListener('click', () => {
    openModal({
      title: 'Nuevo Proveedor', size: 'modal-sm',
      bodyHtml: `
        <div class="form-group"><label class="form-label">NIT *</label><input id="p-nit" class="form-control mono" /></div>
        <div class="form-group"><label class="form-label">Razón Social *</label><input id="p-rs" class="form-control" /></div>
        <div class="form-group"><label class="form-label">Teléfono *</label><input id="p-tel" class="form-control" /></div>
        <div class="form-group"><label class="form-label">Correo *</label><input id="p-mail" type="email" class="form-control" /></div>
        <div class="form-group"><label class="form-label">Dirección</label><input id="p-dir" class="form-control" /></div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" id="p-can">Cancelar</button><button type="button" class="btn btn-primary" id="p-ok">Guardar</button>`
    });
    document.getElementById('p-can').addEventListener('click', closeModal);
    document.getElementById('p-ok').addEventListener('click', async () => {
      try {
        await api.post('/catalogs/suppliers', { nit: document.getElementById('p-nit').value, razonSocial: document.getElementById('p-rs').value, telefono: document.getElementById('p-tel').value, email: document.getElementById('p-mail').value, direccion: document.getElementById('p-dir').value });
        closeModal(); showToast('Proveedor registrado.', 'success'); await ctx.refreshAll();
      } catch (err) { showToast(err.message, 'danger'); }
    });
  });
}
