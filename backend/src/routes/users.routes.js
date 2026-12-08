import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// PATCH /api/users/me/theme (H2: preferencia de tema vinculada a usuario autenticado)
router.patch('/me/theme', requireAuth, async (req, res, next) => {
  try {
    const tema = req.body.tema === 'dark' ? 'dark' : 'light';
    await pool.query('UPDATE usuarios SET tema_preferido = ? WHERE usuario_id = ?', [tema, req.user.id]);
    return res.json({ tema });
  } catch (err) {
    return next(err);
  }
});

// Rutas exclusivas de Administrador (RF-001, RN-004, H5, H13)
router.get('/', requireAuth, requireRole('ADMINISTRADOR'), async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.usuario_id AS id, u.documento, u.nombre_completo AS nombre, u.email, u.username,
              r.role_name AS role, u.sucursal_id AS sucursalId, s.nombre AS sucursalNombre,
              u.estado, u.origen_registro AS origen, u.created_at AS createdAt
       FROM usuarios u
       INNER JOIN roles r ON r.role_id = u.role_id
       LEFT JOIN sucursales s ON s.sucursal_id = u.sucursal_id
       ORDER BY FIELD(u.estado, 'PENDIENTE', 'ACTIVO', 'INACTIVO'), u.usuario_id ASC`
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// POST /api/users (Alta administrativa directa -> ACTIVO)
router.post('/', requireAuth, requireRole('ADMINISTRADOR'), async (req, res, next) => {
  try {
    const { documento, nombre, email, username, password, role, sucursalId } = req.body;
    const [[roleRow]] = await pool.query('SELECT role_id FROM roles WHERE role_name = ?', [role || 'VENDEDOR']);
    if (!roleRow) return res.status(400).json({ error: 'Rol inválido.' });

    const hash = await bcrypt.hash(password || 'Sgib2026*', 10);
    const assignedBranch = role === 'ADMINISTRADOR' ? null : (Number(sucursalId) || 1);

    const [result] = await pool.query(
      `INSERT INTO usuarios (documento, nombre_completo, email, username, password_hash, role_id, sucursal_id, estado, origen_registro)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVO', 'ADMIN_DIRECTO')`,
      [String(documento).trim(), String(nombre).trim(), String(email).trim().toLowerCase(), String(username).trim().toLowerCase(), hash, roleRow.role_id, assignedBranch]
    );
    return res.status(201).json({ id: result.insertId, message: 'Usuario creado en estado ACTIVO.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Documento, correo o usuario ya existe.' });
    }
    return next(err);
  }
});

// PATCH /api/users/:id (cambiar rol o estado ACTIVO/INACTIVO)
router.patch('/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ error: 'No puedes modificar tu propio estado o rol.' });
    }
    const { role, estado, sucursalId } = req.body;
    if (role) {
      const [[r]] = await pool.query('SELECT role_id FROM roles WHERE role_name = ?', [role]);
      if (!r) return res.status(400).json({ error: 'Rol inválido.' });
      const branch = role === 'ADMINISTRADOR' ? null : (Number(sucursalId) || 1);
      await pool.query('UPDATE usuarios SET role_id = ?, sucursal_id = ? WHERE usuario_id = ?', [r.role_id, branch, id]);
    }
    if (estado && ['ACTIVO', 'INACTIVO'].includes(estado)) {
      await pool.query('UPDATE usuarios SET estado = ? WHERE usuario_id = ?', [estado, id]);
    }
    return res.json({ message: 'Usuario actualizado correctamente.' });
  } catch (err) {
    return next(err);
  }
});

// POST /api/users/:id/approve (H5: autorizar pre-registro -> ACTIVO)
router.post('/:id/approve', requireAuth, requireRole('ADMINISTRADOR'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [result] = await pool.query(
      "UPDATE usuarios SET estado = 'ACTIVO' WHERE usuario_id = ? AND estado = 'PENDIENTE'",
      [id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Pre-registro pendiente no encontrado.' });
    }
    return res.json({ message: 'Pre-registro autorizado y activado.' });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/users/:id/reject (H5: HARD DELETE físico de pre-registro rechazado)
router.delete('/:id/reject', requireAuth, requireRole('ADMINISTRADOR'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [result] = await pool.query(
      "DELETE FROM usuarios WHERE usuario_id = ? AND estado = 'PENDIENTE'",
      [id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Pre-registro pendiente no encontrado.' });
    }
    return res.json({ message: 'Pre-registro rechazado y eliminado físicamente (HARD DELETE).' });
  } catch (err) {
    return next(err);
  }
});

export default router;
