import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// GET /api/branches
router.get('/', requireAuth, async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.sucursal_id AS id, s.nombre, s.direccion, s.ciudad, s.telefono, s.estado,
              COALESCE(SUM(l.cantidad_disponible), 0) AS totalUnits,
              COALESCE(SUM(l.cantidad_disponible * l.costo_unitario), 0) AS totalPepsValue
       FROM sucursales s
       LEFT JOIN lotes_inventario l ON l.sucursal_id = s.sucursal_id AND l.cantidad_disponible > 0
       GROUP BY s.sucursal_id
       ORDER BY s.sucursal_id ASC`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// POST /api/branches (RF-003, solo Admin)
router.post('/', requireAuth, requireRole('ADMINISTRADOR'), async (req, res, next) => {
  try {
    const { nombre, ciudad, direccion, telefono } = req.body;
    if (!nombre || String(nombre).trim().length < 3) {
      return res.status(400).json({ error: 'El nombre de la sucursal es obligatorio.' });
    }
    const [result] = await pool.query(
      "INSERT INTO sucursales (nombre, ciudad, direccion, telefono, estado) VALUES (?, ?, ?, ?, 'ACTIVA')",
      [String(nombre).trim(), String(ciudad || '').trim(), String(direccion || 'Por definir').trim(), String(telefono || '—').trim()]
    );
    return res.status(201).json({ id: result.insertId, message: 'Sucursal creada correctamente.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe una sucursal con ese nombre.' });
    }
    return next(err);
  }
});

// PATCH /api/branches/:id/status
router.patch('/:id/status', requireAuth, requireRole('ADMINISTRADOR'), async (req, res, next) => {
  try {
    const estado = req.body.estado === 'INACTIVA' ? 'INACTIVA' : 'ACTIVA';
    await pool.query('UPDATE sucursales SET estado = ? WHERE sucursal_id = ?', [estado, Number(req.params.id)]);
    return res.json({ message: `Sucursal marcada como ${estado}.` });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/branches/:id (RN-006: bloquea eliminación si tiene inventario o usuarios)
router.delete('/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [[lots]] = await pool.query('SELECT COUNT(*) AS c FROM lotes_inventario WHERE sucursal_id = ?', [id]);
    const [[users]] = await pool.query('SELECT COUNT(*) AS c FROM usuarios WHERE sucursal_id = ?', [id]);
    if (lots.c > 0 || users.c > 0) {
      return res.status(409).json({
        code: 'HAS_RELATIONS',
        error: 'No se puede eliminar: la sucursal tiene inventario o usuarios asociados (RN-006). Puede inactivarla en su lugar.'
      });
    }
    await pool.query('DELETE FROM sucursales WHERE sucursal_id = ?', [id]);
    return res.json({ message: 'Sucursal eliminada.' });
  } catch (err) {
    return next(err);
  }
});

export default router;
