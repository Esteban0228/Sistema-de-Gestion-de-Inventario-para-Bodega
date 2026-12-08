import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// Categorías (RF-004, RN-010, RN-006)
router.get('/categories', requireAuth, async (req, res, next) => {
  try {
    const branchId = Number(req.query.branchId || 0);
    const effectiveBranch = req.user.role === 'ADMINISTRADOR' ? branchId : (req.user.sucursalId || 1);
    const [rows] = await pool.query(
      `SELECT c.categoria_id AS id, c.sucursal_id AS sucursalId, s.nombre AS sucursalNombre,
              c.nombre, c.descripcion, c.estado
       FROM categorias c
       INNER JOIN sucursales s ON s.sucursal_id = c.sucursal_id
       ${effectiveBranch > 0 ? 'WHERE c.sucursal_id = ?' : ''}
       ORDER BY c.categoria_id ASC`,
      effectiveBranch > 0 ? [effectiveBranch] : []
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/categories', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (req, res, next) => {
  try {
    const sucursalId = req.user.role === 'ADMINISTRADOR' ? (Number(req.body.sucursalId) || 1) : (req.user.sucursalId || 1);
    const nombre = String(req.body.nombre || '').trim();
    if (nombre.length < 3) return res.status(400).json({ error: 'Nombre de categoría obligatorio (mín. 3 letras).' });

    const [result] = await pool.query(
      "INSERT INTO categorias (sucursal_id, nombre, descripcion, estado) VALUES (?, ?, ?, 'ACTIVA')",
      [sucursalId, nombre, String(req.body.descripcion || '').trim()]
    );
    return res.status(201).json({ id: result.insertId, message: 'Categoría creada.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'RN-010: La categoría ya existe en esta sucursal.' });
    }
    return next(err);
  }
});

router.patch('/categories/:id/status', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (req, res, next) => {
  try {
    const estado = req.body.estado === 'INACTIVA' ? 'INACTIVA' : 'ACTIVA';
    await pool.query('UPDATE categorias SET estado = ? WHERE categoria_id = ?', [estado, Number(req.params.id)]);
    return res.json({ message: `Categoría marcada como ${estado}.` });
  } catch (err) {
    return next(err);
  }
});

router.delete('/categories/:id', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [[prods]] = await pool.query('SELECT COUNT(*) AS c FROM productos WHERE categoria_id = ?', [id]);
    if (prods.c > 0) {
      return res.status(409).json({
        code: 'HAS_RELATIONS',
        error: 'RN-006: No se puede eliminar porque existen productos asociados. Puede inactivarla en su lugar.'
      });
    }
    await pool.query('DELETE FROM categorias WHERE categoria_id = ?', [id]);
    return res.json({ message: 'Categoría eliminada.' });
  } catch (err) {
    return next(err);
  }
});

// Proveedores (RF-005)
router.get('/suppliers', requireAuth, async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT proveedor_id AS id, nit, razon_social AS razonSocial, telefono, email, direccion, estado FROM proveedores ORDER BY proveedor_id ASC'
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/suppliers', requireAuth, requireRole('ADMINISTRADOR', 'ENCARGADO_BODEGA'), async (req, res, next) => {
  try {
    const { nit, razonSocial, telefono, email, direccion } = req.body;
    if (!nit || !razonSocial || !telefono || !email) {
      return res.status(400).json({ error: 'Debe completar NIT, razón social y datos de contacto del proveedor.' });
    }
    const [result] = await pool.query(
      'INSERT INTO proveedores (nit, razon_social, telefono, email, direccion) VALUES (?, ?, ?, ?, ?)',
      [String(nit).trim(), String(razonSocial).trim(), String(telefono).trim(), String(email).trim(), String(direccion || '—').trim()]
    );
    return res.status(201).json({ id: result.insertId, message: 'Proveedor registrado.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Este NIT ya se encuentra registrado.' });
    }
    return next(err);
  }
});

export default router;
