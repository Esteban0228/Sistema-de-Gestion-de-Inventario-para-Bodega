import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { simulatePeps, consumePeps, syncStockAlerts } from '../services/pepsService.js';

const router = Router();

// GET /api/movements (Kárdex transaccional con filtros)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const branchId = req.user.role === 'ADMINISTRADOR'
      ? Number(req.query.branchId || 0)
      : (req.user.sucursalId || 1);
    const tipo = String(req.query.tipo || 'ALL');
    const q = String(req.query.q || '').trim().toLowerCase();

    const conditions = [];
    const params = [];
    if (branchId > 0) {
      conditions.push('m.sucursal_id = ?');
      params.push(branchId);
    }
    if (tipo !== 'ALL') {
      conditions.push('m.tipo_movimiento = ?');
      params.push(tipo);
    }
    if (q) {
      conditions.push('(LOWER(m.numero_referencia) LIKE ? OR LOWER(COALESCE(m.observaciones, "")) LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const [movs] = await pool.query(
      `SELECT m.movimiento_id AS id, m.tipo_movimiento AS tipo, m.fecha_movimiento AS fecha,
              m.sucursal_id AS sucursalId, s.nombre AS sucursalNombre,
              u.nombre_completo AS usuarioNombre, m.medio_pago AS medioPago,
              m.numero_referencia AS referencia, m.total_venta AS totalVenta,
              m.costo_total_peps AS costoTotalPeps, m.observaciones,
              (SELECT COUNT(*) FROM movimiento_detalles d WHERE d.movimiento_id = m.movimiento_id) AS itemsCount
       FROM movimientos_inventario m
       INNER JOIN sucursales s ON s.sucursal_id = m.sucursal_id
       INNER JOIN usuarios u ON u.usuario_id = m.usuario_id
       ${where}
       ORDER BY m.fecha_movimiento DESC, m.movimiento_id DESC
       LIMIT 100`,
      params
    );
    return res.json(movs);
  } catch (err) {
    return next(err);
  }
});

// GET /api/movements/:id (Detalle comprobante con lotes consumidos PEPS)
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [[mov]] = await pool.query(
      `SELECT m.movimiento_id AS id, m.tipo_movimiento AS tipo, m.fecha_movimiento AS fecha,
              s.nombre AS sucursalNombre, u.nombre_completo AS usuarioNombre,
              m.medio_pago AS medioPago, m.numero_referencia AS referencia,
              m.total_venta AS totalVenta, m.costo_total_peps AS costoTotalPeps, m.observaciones
       FROM movimientos_inventario m
       INNER JOIN sucursales s ON s.sucursal_id = m.sucursal_id
       INNER JOIN usuarios u ON u.usuario_id = m.usuario_id
       WHERE m.movimiento_id = ?`,
      [id]
    );
    if (!mov) return res.status(404).json({ error: 'Movimiento no encontrado.' });

    const [details] = await pool.query(
      `SELECT d.detalle_id AS id, d.producto_id AS productoId, p.sku, p.nombre AS productoNombre,
              d.cantidad, d.precio_unitario AS precioUnitario, d.costo_peps_calculado AS costoPeps
       FROM movimiento_detalles d
       INNER JOIN productos p ON p.producto_id = d.producto_id
       WHERE d.movimiento_id = ?`,
      [id]
    );

    for (const det of details) {
      const [lots] = await pool.query(
        `SELECT l.codigo_lote AS codigo, c.cantidad_consumida AS cantidad, c.costo_unitario_lote AS costoUnitario
         FROM consumo_lotes_peps c
         INNER JOIN lotes_inventario l ON l.lote_id = c.lote_id
         WHERE c.detalle_id = ?`,
        [det.id]
      );
      det.lotesUsados = lots;
    }

    return res.json({ ...mov, detalles: details });
  } catch (err) {
    return next(err);
  }
});

// POST /api/movements/entries (Entradas multiproducto -> crea lotes PEPS, RF-007)
router.post('/entries', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const sucursalId = req.user.role === 'ADMINISTRADOR'
      ? (Number(req.body.sucursalId) || 1)
      : (req.user.sucursalId || 1);
    const proveedorId = Number(req.body.proveedorId);
    const referencia = String(req.body.referencia || `OC-${Date.now().toString().slice(-6)}`).trim();
    const items = Array.isArray(req.body.items) ? req.body.items : [];

    if (!items.length) return res.status(400).json({ error: 'Agrega al menos un producto a la entrada.' });

    await conn.beginTransaction();

    const [movRes] = await conn.query(
      `INSERT INTO movimientos_inventario (tipo_movimiento, sucursal_id, usuario_id, proveedor_id, numero_referencia, total_venta, costo_total_peps, observaciones)
       VALUES ('ENTRADA_COMPRA', ?, ?, ?, ?, 0, 0, ?)`,
      [sucursalId, req.user.id, proveedorId || null, referencia, `Entrada multiproducto (${items.length} línea(s))`]
    );
    const movimientoId = movRes.insertId;
    let totalCosto = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const productoId = Number(item.productoId);
      const cantidad = Number(item.cantidad);
      const costoUnitario = Number(item.costoUnitario);
      if (!(cantidad > 0) || !(costoUnitario > 0)) {
        throw Object.assign(new Error('Cantidad y costo unitario deben ser mayores a cero.'), { status: 400 });
      }

      const lotCode = `LOT-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${i + 1}`;
      const [lotRes] = await conn.query(
        `INSERT INTO lotes_inventario (codigo_lote, producto_id, sucursal_id, cantidad_inicial, cantidad_disponible, costo_unitario, origen)
         VALUES (?, ?, ?, ?, ?, ?, 'ENTRADA_COMPRA')`,
        [lotCode, productoId, sucursalId, cantidad, cantidad, costoUnitario]
      );

      const sub = cantidad * costoUnitario;
      totalCosto += sub;

      const [detRes] = await conn.query(
        `INSERT INTO movimiento_detalles (movimiento_id, producto_id, cantidad, precio_unitario, costo_peps_calculado)
         VALUES (?, ?, ?, ?, ?)`,
        [movimientoId, productoId, cantidad, costoUnitario, sub]
      );

      await conn.query(
        'INSERT INTO consumo_lotes_peps (detalle_id, lote_id, cantidad_consumida, costo_unitario_lote) VALUES (?, ?, ?, ?)',
        [detRes.insertId, lotRes.insertId, cantidad, costoUnitario]
      );

      await syncStockAlerts(conn, productoId, sucursalId);
    }

    await conn.query('UPDATE movimientos_inventario SET costo_total_peps = ? WHERE movimiento_id = ?', [totalCosto, movimientoId]);
    await conn.commit();

    return res.status(201).json({
      id: movimientoId,
      referencia,
      totalCosto,
      message: `Entrada ${referencia} confirmada con ${items.length} lote(s) PEPS.`
    });
  } catch (err) {
    await conn.rollback();
    if (err.status) return res.status(err.status).json({ error: err.message });
    return next(err);
  } finally {
    conn.release();
  }
});

// POST /api/movements/dispatches/preview (Simulación PEPS en vivo para maestro-detalle H12)
router.post('/dispatches/preview', requireAuth, async (req, res, next) => {
  try {
    const sucursalId = req.user.role === 'ADMINISTRADOR'
      ? (Number(req.body.sucursalId) || 1)
      : (req.user.sucursalId || 1);
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    const results = [];

    for (const item of items) {
      const sim = await simulatePeps(pool, Number(item.productoId), sucursalId, Number(item.cantidad), false);
      results.push({ productoId: Number(item.productoId), cantidad: Number(item.cantidad), ...sim });
    }
    return res.json({ items: results });
  } catch (err) {
    return next(err);
  }
});

// POST /api/movements/dispatches (Salidas / Ventas Multiproducto Maestro-Detalle con liquidación PEPS, H12, RF-008, RF-009)
router.post('/dispatches', requireAuth, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const sucursalId = req.user.role === 'ADMINISTRADOR'
      ? (Number(req.body.sucursalId) || 1)
      : (req.user.sucursalId || 1);
    const tipo = String(req.body.tipo || 'SALIDA_VENTA');
    const validTypes = ['SALIDA_VENTA', 'SALIDA_DANO_PERDIDA', 'SALIDA_DEVOLUCION', 'SALIDA_AJUSTE'];
    if (!validTypes.includes(tipo)) {
      return res.status(400).json({ error: 'RN-005: Tipo de salida inválido.' });
    }
    if (req.user.role === 'VENDEDOR' && tipo !== 'SALIDA_VENTA') {
      return res.status(403).json({ error: 'Un vendedor solo puede registrar salidas por venta.' });
    }

    const isSale = tipo === 'SALIDA_VENTA';
    const medioPago = isSale ? (req.body.medioPago || 'EFECTIVO') : null;
    const referencia = String(req.body.referencia || `FAC-${Date.now().toString().slice(-6)}`).trim();
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ error: 'Agrega al menos un producto al despacho.' });

    await conn.beginTransaction();

    const [movRes] = await conn.query(
      `INSERT INTO movimientos_inventario (tipo_movimiento, sucursal_id, usuario_id, medio_pago, numero_referencia, total_venta, costo_total_peps, observaciones)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?)`,
      [tipo, sucursalId, req.user.id, medioPago, referencia, `Despacho multiproducto (${items.length} ref.) liquidado por PEPS`]
    );
    const movimientoId = movRes.insertId;

    let totalVenta = 0;
    let costoTotalPeps = 0;

    for (const item of items) {
      const productoId = Number(item.productoId);
      const cantidad = Number(item.cantidad);
      if (!(cantidad > 0)) {
        throw Object.assign(new Error('La cantidad debe ser mayor a cero.'), { status: 400 });
      }

      const [[prod]] = await conn.query('SELECT sku, precio_venta FROM productos WHERE producto_id = ?', [productoId]);
      if (!prod) throw Object.assign(new Error('Producto no encontrado.'), { status: 404 });

      const peps = await consumePeps(conn, productoId, sucursalId, cantidad);
      if (!peps.ok) {
        throw Object.assign(new Error(`Existencia insuficiente para ${prod.sku} (faltan ${peps.faltante} uds).`), { status: 409 });
      }

      const unitPrice = isSale ? Number(prod.precio_venta) : 0;
      const lineSale = unitPrice * cantidad;
      totalVenta += lineSale;
      costoTotalPeps += peps.costoTotal;

      const [detRes] = await conn.query(
        `INSERT INTO movimiento_detalles (movimiento_id, producto_id, cantidad, precio_unitario, costo_peps_calculado)
         VALUES (?, ?, ?, ?, ?)`,
        [movimientoId, productoId, cantidad, unitPrice, peps.costoTotal]
      );

      for (const b of peps.breakdown) {
        await conn.query(
          'INSERT INTO consumo_lotes_peps (detalle_id, lote_id, cantidad_consumida, costo_unitario_lote) VALUES (?, ?, ?, ?)',
          [detRes.insertId, b.loteId, b.cantidad, b.costoUnitario]
        );
      }

      await syncStockAlerts(conn, productoId, sucursalId);
    }

    await conn.query(
      'UPDATE movimientos_inventario SET total_venta = ?, costo_total_peps = ? WHERE movimiento_id = ?',
      [totalVenta, costoTotalPeps, movimientoId]
    );

    await conn.commit();
    return res.status(201).json({
      id: movimientoId,
      referencia,
      totalVenta,
      costoTotalPeps,
      message: `Operación ${referencia} liquidada por PEPS correctamente.`
    });
  } catch (err) {
    await conn.rollback();
    if (err.status) return res.status(err.status).json({ error: err.message });
    return next(err);
  } finally {
    conn.release();
  }
});

export default router;
