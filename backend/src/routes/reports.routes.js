import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// GET /api/reports/dashboard
router.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    const branchId = req.user.role === 'ADMINISTRADOR'
      ? Number(req.query.branchId || 0)
      : (req.user.sucursalId || 1);

    const [[inv]] = await pool.query(
      `SELECT COALESCE(SUM(cantidad_disponible), 0) AS totalUnits,
              COALESCE(SUM(cantidad_disponible * costo_unitario), 0) AS totalPepsValue
       FROM lotes_inventario
       WHERE cantidad_disponible > 0 ${branchId > 0 ? 'AND sucursal_id = ?' : ''}`,
      branchId > 0 ? [branchId] : []
    );

    const [[sales]] = await pool.query(
      `SELECT COALESCE(SUM(total_venta), 0) AS totalSales, COUNT(*) AS salesCount
       FROM movimientos_inventario
       WHERE tipo_movimiento = 'SALIDA_VENTA' ${branchId > 0 ? 'AND sucursal_id = ?' : ''}`,
      branchId > 0 ? [branchId] : []
    );

    const [recentMovements] = await pool.query(
      `SELECT m.movimiento_id AS id, m.fecha_movimiento AS fecha, m.numero_referencia AS referencia,
              m.tipo_movimiento AS tipo, s.nombre AS sucursalNombre,
              m.costo_total_peps AS costoTotalPeps, m.total_venta AS totalVenta
       FROM movimientos_inventario m
       INNER JOIN sucursales s ON s.sucursal_id = m.sucursal_id
       ${branchId > 0 ? 'WHERE m.sucursal_id = ?' : ''}
       ORDER BY m.fecha_movimiento DESC LIMIT 6`,
      branchId > 0 ? [branchId] : []
    );

    return res.json({
      totalUnits: Number(inv.totalUnits),
      totalPepsValue: Number(inv.totalPepsValue),
      totalSales: Number(sales.totalSales),
      salesCount: Number(sales.salesCount),
      recentMovements
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/reports/branches-comparison (RF-013, solo Administrador)
router.get('/branches-comparison', requireAuth, requireRole('ADMINISTRADOR'), async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.sucursal_id AS id, s.nombre, s.ciudad, s.estado,
              COALESCE((SELECT SUM(l.cantidad_disponible) FROM lotes_inventario l WHERE l.sucursal_id = s.sucursal_id AND l.cantidad_disponible > 0), 0) AS totalUnits,
              COALESCE((SELECT SUM(l.cantidad_disponible * l.costo_unitario) FROM lotes_inventario l WHERE l.sucursal_id = s.sucursal_id AND l.cantidad_disponible > 0), 0) AS totalPepsValue,
              COALESCE((SELECT SUM(m.total_venta) FROM movimientos_inventario m WHERE m.sucursal_id = s.sucursal_id AND m.tipo_movimiento = 'SALIDA_VENTA'), 0) AS ventasTotales,
              COALESCE((SELECT SUM(m.costo_total_peps) FROM movimientos_inventario m WHERE m.sucursal_id = s.sucursal_id AND m.tipo_movimiento = 'SALIDA_VENTA'), 0) AS costoVentas,
              (SELECT COUNT(*) FROM movimientos_inventario m WHERE m.sucursal_id = s.sucursal_id) AS movCount
       FROM sucursales s
       ORDER BY s.sucursal_id ASC`
    );

    const data = rows.map(r => ({
      ...r,
      totalUnits: Number(r.totalUnits),
      totalPepsValue: Number(r.totalPepsValue),
      ventasTotales: Number(r.ventasTotales),
      costoVentas: Number(r.costoVentas),
      margen: Number(r.ventasTotales) - Number(r.costoVentas),
      hasMovs: Number(r.movCount) > 0
    }));

    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

export default router;
