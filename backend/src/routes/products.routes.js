import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { syncStockAlerts } from '../services/pepsService.js';

const router = Router();

// GET /api/products (con stock real y valuación PEPS sumando lotes activos, H7)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const branchId = req.user.role === 'ADMINISTRADOR'
      ? Number(req.query.branchId || 0)
      : (req.user.sucursalId || 1);

    const lotJoinCond = branchId > 0
      ? 'l.producto_id = p.producto_id AND l.cantidad_disponible > 0 AND l.sucursal_id = ?'
      : 'l.producto_id = p.producto_id AND l.cantidad_disponible > 0';

    const [products] = await pool.query(
      `SELECT p.producto_id AS id, p.sku, p.nombre, p.descripcion,
              p.categoria_id AS categoriaId, c.nombre AS categoriaNombre,
              p.proveedor_id AS proveedorId, pr.razon_social AS proveedorNombre,
              p.precio_compra_ref AS precioCompraRef, p.precio_venta AS precioVenta,
              p.stock_minimo AS stockMinimo,
              p.ubicacion_pasillo AS pasillo, p.ubicacion_estante AS estante, p.ubicacion_nivel AS nivel,
              COALESCE(SUM(l.cantidad_disponible), 0) AS stock,
              COALESCE(SUM(l.cantidad_disponible * l.costo_unitario), 0) AS pepsValue,
              COUNT(l.lote_id) AS lotsCount
       FROM productos p
       INNER JOIN categorias c ON c.categoria_id = p.categoria_id
       INNER JOIN proveedores pr ON pr.proveedor_id = p.proveedor_id
       LEFT JOIN lotes_inventario l ON ${lotJoinCond}
       GROUP BY p.producto_id
       ORDER BY p.producto_id ASC`,
      branchId > 0 ? [branchId] : []
    );

    const [lots] = await pool.query(
      `SELECT l.lote_id AS id, l.codigo_lote AS codigo, l.producto_id AS productoId,
              p.sku, p.nombre AS productoNombre, l.sucursal_id AS sucursalId, s.nombre AS sucursalNombre,
              l.fecha_ingreso AS fecha, l.cantidad_inicial AS cantidadInicial,
              l.cantidad_disponible AS cantidadDisponible, l.costo_unitario AS costoUnitario, l.origen
       FROM lotes_inventario l
       INNER JOIN productos p ON p.producto_id = l.producto_id
       INNER JOIN sucursales s ON s.sucursal_id = l.sucursal_id
       WHERE l.cantidad_disponible > 0 ${branchId > 0 ? 'AND l.sucursal_id = ?' : ''}
       ORDER BY l.fecha_ingreso ASC, l.lote_id ASC`,
      branchId > 0 ? [branchId] : []
    );

    return res.json({ products, lots });
  } catch (err) {
    return next(err);
  }
});

// GET /api/products/:id/detail (ficha técnica + lotes PEPS + historial SKU)
router.get('/:id/detail', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const branchId = req.user.role === 'ADMINISTRADOR'
      ? Number(req.query.branchId || 0)
      : (req.user.sucursalId || 1);

    const [[product]] = await pool.query(
      `SELECT p.producto_id AS id, p.sku, p.nombre, p.descripcion,
              c.nombre AS categoriaNombre, pr.razon_social AS proveedorNombre,
              p.precio_compra_ref AS precioCompraRef, p.precio_venta AS precioVenta,
              p.stock_minimo AS stockMinimo,
              p.ubicacion_pasillo AS pasillo, p.ubicacion_estante AS estante, p.ubicacion_nivel AS nivel
       FROM productos p
       INNER JOIN categorias c ON c.categoria_id = p.categoria_id
       INNER JOIN proveedores pr ON pr.proveedor_id = p.proveedor_id
       WHERE p.producto_id = ?`,
      [id]
    );
    if (!product) return res.status(404).json({ error: 'Producto no encontrado.' });

    const [lots] = await pool.query(
      `SELECT l.lote_id AS id, l.codigo_lote AS codigo, l.fecha_ingreso AS fecha,
              l.cantidad_disponible AS cantidadDisponible, l.costo_unitario AS costoUnitario,
              l.origen, s.nombre AS sucursalNombre
       FROM lotes_inventario l
       INNER JOIN sucursales s ON s.sucursal_id = l.sucursal_id
       WHERE l.producto_id = ? AND l.cantidad_disponible > 0 ${branchId > 0 ? 'AND l.sucursal_id = ?' : ''}
       ORDER BY l.fecha_ingreso ASC`,
      branchId > 0 ? [id, branchId] : [id]
    );

    const [history] = await pool.query(
      `SELECT m.movimiento_id AS id, m.fecha_movimiento AS fecha, m.numero_referencia AS referencia,
              m.tipo_movimiento AS tipo, d.cantidad, d.costo_peps_calculado AS costoPeps
       FROM movimiento_detalles d
       INNER JOIN movimientos_inventario m ON m.movimiento_id = d.movimiento_id
       WHERE d.producto_id = ? ${branchId > 0 ? 'AND m.sucursal_id = ?' : ''}
       ORDER BY m.fecha_movimiento DESC LIMIT 20`,
      branchId > 0 ? [id, branchId] : [id]
    );

    return res.json({ product, lots, history });
  } catch (err) {
    return next(err);
  }
});

// POST /api/products (RF-006, RN-007, RN-011 y H8: stockInicial > 0 crea INVENTARIO_INICIAL + lote)
router.post('/', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const sku = String(req.body.sku || '').trim().toUpperCase();
    const nombre = String(req.body.nombre || '').trim();
    const categoriaId = Number(req.body.categoriaId);
    const proveedorId = Number(req.body.proveedorId);
    const precioCompra = Number(req.body.precioCompra);
    const precioVenta = Number(req.body.precioVenta);
    const stockMinimo = Number(req.body.stockMinimo);
    const stockInicial = Number(req.body.stockInicial || 0);
    const sucursalId = req.user.role === 'ADMINISTRADOR'
      ? (Number(req.body.sucursalId) || 1)
      : (req.user.sucursalId || 1);

    if (sku.length < 3 || nombre.length < 3) {
      return res.status(400).json({ error: 'SKU y nombre del producto son obligatorios (mín. 3 caracteres).' });
    }
    if (!(precioCompra > 0) || !(precioVenta > precioCompra)) {
      return res.status(400).json({ error: 'RN-007: El precio de venta debe ser mayor al costo de compra.' });
    }
    if (!(stockMinimo > 0)) {
      return res.status(400).json({ error: 'RN-011: El stock mínimo debe ser mayor a cero.' });
    }
    if (stockInicial < 0) {
      return res.status(400).json({ error: 'El stock inicial no puede ser negativo.' });
    }

    await conn.beginTransaction();

    const [prodRes] = await conn.query(
      `INSERT INTO productos (sku, nombre, descripcion, categoria_id, proveedor_id, precio_compra_ref, precio_venta, stock_minimo, ubicacion_pasillo, ubicacion_estante, ubicacion_nivel)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sku, nombre, String(req.body.descripcion || '').trim(),
        categoriaId, proveedorId, precioCompra, precioVenta, stockMinimo,
        req.body.pasillo || 'P-01', req.body.estante || 'E-01', req.body.nivel || 'N-01'
      ]
    );
    const productoId = prodRes.insertId;

    let lotCode = null;
    if (stockInicial > 0) {
      // H8: Crea lote inicial PEPS y movimiento INVENTARIO_INICIAL atómicamente
      lotCode = `LOT-INI-${Date.now().toString().slice(-5)}-${productoId}`;
      const [lotRes] = await conn.query(
        `INSERT INTO lotes_inventario (codigo_lote, producto_id, sucursal_id, cantidad_inicial, cantidad_disponible, costo_unitario, origen)
         VALUES (?, ?, ?, ?, ?, ?, 'INVENTARIO_INICIAL')`,
        [lotCode, productoId, sucursalId, stockInicial, stockInicial, precioCompra]
      );

      const costoTotal = stockInicial * precioCompra;
      const ref = `INI-${new Date().getFullYear()}-${String(productoId).padStart(3, '0')}`;
      const [movRes] = await conn.query(
        `INSERT INTO movimientos_inventario (tipo_movimiento, sucursal_id, usuario_id, proveedor_id, numero_referencia, total_venta, costo_total_peps, observaciones)
         VALUES ('INVENTARIO_INICIAL', ?, ?, ?, ?, 0, ?, ?)`,
        [sucursalId, req.user.id, proveedorId, ref, costoTotal, `Apertura automática por alta de producto (${lotCode})`]
      );

      const [detRes] = await conn.query(
        `INSERT INTO movimiento_detalles (movimiento_id, producto_id, cantidad, precio_unitario, costo_peps_calculado)
         VALUES (?, ?, ?, ?, ?)`,
        [movRes.insertId, productoId, stockInicial, precioCompra, costoTotal]
      );

      await conn.query(
        `INSERT INTO consumo_lotes_peps (detalle_id, lote_id, cantidad_consumida, costo_unitario_lote)
         VALUES (?, ?, ?, ?)`,
        [detRes.insertId, lotRes.insertId, stockInicial, precioCompra]
      );

      await syncStockAlerts(conn, productoId, sucursalId);
    }

    await conn.commit();
    return res.status(201).json({
      id: productoId,
      lotCode,
      message: lotCode
        ? `Producto creado con lote ${lotCode} y movimiento INVENTARIO_INICIAL en Kárdex.`
        : 'Producto registrado con existencia inicial en 0.'
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Este SKU ya existe en el catálogo.' });
    }
    return next(err);
  } finally {
    conn.release();
  }
});

export default router;
