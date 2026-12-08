// Motor de valuación y consumo PEPS / FIFO (H7, H8, H12) + Alertas automáticas (H6)

export async function simulatePeps(conn, productoId, sucursalId, cantidadSolicitada, lockRows = false) {
  const sql = `
    SELECT lote_id, codigo_lote, fecha_ingreso, cantidad_disponible, costo_unitario
    FROM lotes_inventario
    WHERE producto_id = ? AND sucursal_id = ? AND cantidad_disponible > 0
    ORDER BY fecha_ingreso ASC, lote_id ASC
    ${lockRows ? 'FOR UPDATE' : ''}
  `;
  const [lots] = await conn.query(sql, [productoId, sucursalId]);

  let remaining = Number(cantidadSolicitada);
  let costoTotal = 0;
  const breakdown = [];

  for (const lot of lots) {
    if (remaining <= 0) break;
    const take = Math.min(lot.cantidad_disponible, remaining);
    const unitCost = Number(lot.costo_unitario);
    breakdown.push({
      loteId: lot.lote_id,
      codigo: lot.codigo_lote,
      fecha: lot.fecha_ingreso,
      cantidad: take,
      costoUnitario: unitCost,
      subtotalCosto: take * unitCost
    });
    costoTotal += take * unitCost;
    remaining -= take;
  }

  return {
    ok: remaining === 0,
    faltante: remaining,
    costoTotal,
    breakdown
  };
}

export async function consumePeps(conn, productoId, sucursalId, cantidadSolicitada) {
  const sim = await simulatePeps(conn, productoId, sucursalId, cantidadSolicitada, true);
  if (!sim.ok) return sim;

  for (const item of sim.breakdown) {
    await conn.query(
      'UPDATE lotes_inventario SET cantidad_disponible = cantidad_disponible - ? WHERE lote_id = ?',
      [item.cantidad, item.loteId]
    );
  }
  return sim;
}

export async function syncStockAlerts(conn, productoId, sucursalId) {
  const [[prod]] = await conn.query(
    'SELECT stock_minimo FROM productos WHERE producto_id = ?',
    [productoId]
  );
  if (!prod) return;

  const [[agg]] = await conn.query(
    'SELECT COALESCE(SUM(cantidad_disponible), 0) AS stock FROM lotes_inventario WHERE producto_id = ? AND sucursal_id = ?',
    [productoId, sucursalId]
  );
  const stock = Number(agg.stock);

  if (stock > prod.stock_minimo) {
    await conn.query(
      'DELETE FROM alertas_stock WHERE producto_id = ? AND sucursal_id = ?',
      [productoId, sucursalId]
    );
    return;
  }

  const tipo = stock === 0 ? 'STOCK_AGOTADO' : 'STOCK_BAJO';
  await conn.query(
    `INSERT INTO alertas_stock (producto_id, sucursal_id, tipo_alerta, stock_actual, stock_minimo, estado)
     VALUES (?, ?, ?, ?, ?, 'ACTIVA')
     ON DUPLICATE KEY UPDATE
       tipo_alerta = VALUES(tipo_alerta),
       stock_actual = VALUES(stock_actual),
       stock_minimo = VALUES(stock_minimo),
       estado = 'ACTIVA'`,
    [productoId, sucursalId, tipo, stock, prod.stock_minimo]
  );
}
