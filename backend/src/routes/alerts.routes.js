import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// GET /api/alerts (Alertas de stock bajo/agotado + configuración paramétrica H6)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const branchId = req.user.role === 'ADMINISTRADOR'
      ? Number(req.query.branchId || 0)
      : (req.user.sucursalId || 1);

    // Calculado en tiempo real sobre lotes activos + estado gestionada en alertas_stock
    const [rows] = await pool.query(
      `SELECT p.producto_id AS productoId, p.sku, p.nombre AS productoNombre, p.stock_minimo AS stockMinimo,
              s.sucursal_id AS sucursalId, s.nombre AS sucursalNombre,
              COALESCE(SUM(l.cantidad_disponible), 0) AS stock,
              a.alerta_id AS alertaId, COALESCE(a.estado, 'ACTIVA') AS estado
       FROM (SELECT DISTINCT producto_id, sucursal_id FROM lotes_inventario) ps
       INNER JOIN productos p ON p.producto_id = ps.producto_id
       INNER JOIN sucursales s ON s.sucursal_id = ps.sucursal_id AND s.estado = 'ACTIVA'
       LEFT JOIN lotes_inventario l ON l.producto_id = ps.producto_id AND l.sucursal_id = ps.sucursal_id AND l.cantidad_disponible > 0
       LEFT JOIN alertas_stock a ON a.producto_id = ps.producto_id AND a.sucursal_id = ps.sucursal_id
       ${branchId > 0 ? 'WHERE s.sucursal_id = ?' : ''}
       GROUP BY p.producto_id, s.sucursal_id, a.alerta_id, a.estado
       HAVING stock <= p.stock_minimo
       ORDER BY stock ASC`,
      branchId > 0 ? [branchId] : []
    );

    const alerts = rows.map(r => ({
      ...r,
      stock: Number(r.stock),
      tipo: Number(r.stock) === 0 ? 'STOCK_AGOTADO' : 'STOCK_BAJO'
    }));

    const [[config]] = await pool.query('SELECT * FROM config_notificaciones ORDER BY config_id ASC LIMIT 1');
    return res.json({ alerts, config });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/alerts/manage (marcar alerta como gestionada, RF-011 A1)
router.patch('/manage', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (req, res, next) => {
  try {
    const productoId = Number(req.body.productoId);
    const sucursalId = Number(req.body.sucursalId);
    const stock = Number(req.body.stock || 0);
    const stockMinimo = Number(req.body.stockMinimo || 1);
    const tipo = stock === 0 ? 'STOCK_AGOTADO' : 'STOCK_BAJO';

    await pool.query(
      `INSERT INTO alertas_stock (producto_id, sucursal_id, tipo_alerta, stock_actual, stock_minimo, estado, gestionada_en)
       VALUES (?, ?, ?, ?, ?, 'GESTIONADA', NOW())
       ON DUPLICATE KEY UPDATE estado = 'GESTIONADA', gestionada_en = NOW()`,
      [productoId, sucursalId, tipo, stock, stockMinimo]
    );
    return res.json({ message: 'Alerta marcada como gestionada.' });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/alerts/config (Guardar parámetros del panel H6)
router.put('/config', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (req, res, next) => {
  try {
    const { canalInApp, canalEmailDigest, frecuenciaDigest, destinatariosEmail } = req.body;
    await pool.query(
      `UPDATE config_notificaciones
       SET canal_in_app = ?, canal_email_digest = ?, frecuencia_digest = ?, destinatarios_email = ?
       WHERE config_id = 1`,
      [Boolean(canalInApp), Boolean(canalEmailDigest), frecuenciaDigest || 'CADA_6_HORAS', String(destinatariosEmail || '').trim()]
    );
    return res.json({ message: 'Parámetros de notificación guardados.' });
  } catch (err) {
    return next(err);
  }
});

// POST /api/alerts/send-digest (Registrar envío de correo consolidado multiproducto H6)
router.post('/send-digest', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (_req, res, next) => {
  try {
    await pool.query('UPDATE config_notificaciones SET ultimo_digest_enviado = NOW() WHERE config_id = 1');
    await pool.query("UPDATE alertas_stock SET incluida_en_digest = TRUE WHERE estado = 'ACTIVA'");
    return res.json({ message: 'Correo consolidado (digest multiproducto) procesado y registrado.' });
  } catch (err) {
    return next(err);
  }
});

export default router;
