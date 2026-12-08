import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// POST /api/auth/login (RF-002 + RN-009 bloqueo por 5 intentos)
router.post('/login', async (req, res, next) => {
  try {
    const identifier = String(req.body.identifier || req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Debe ingresar usuario/correo y contraseña.' });
    }

    const [rows] = await pool.query(
      `SELECT u.*, r.role_name
       FROM usuarios u
       INNER JOIN roles r ON r.role_id = u.role_id
       WHERE LOWER(u.email) = ? OR LOWER(u.username) = ?
       LIMIT 1`,
      [identifier, identifier]
    );

    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    }

    if (user.bloqueado_hasta && new Date(user.bloqueado_hasta) > new Date()) {
      return res.status(423).json({
        error: 'Cuenta bloqueada temporalmente por 15 minutos tras 5 intentos fallidos (RN-009).'
      });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      const nextAttempts = (user.intentos_fallidos || 0) + 1;
      const lockUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60000) : null;
      await pool.query(
        'UPDATE usuarios SET intentos_fallidos = ?, bloqueado_hasta = ? WHERE usuario_id = ?',
        [nextAttempts, lockUntil, user.usuario_id]
      );
      return res.status(401).json({
        error: lockUntil
          ? 'Cuenta bloqueada temporalmente por 15 minutos tras 5 intentos fallidos (RN-009).'
          : `Usuario o contraseña incorrectos. (Intento ${nextAttempts}/5)`
      });
    }

    if (user.estado === 'PENDIENTE') {
      return res.status(403).json({
        error: 'Tu pre-registro está pendiente de autorización por un Administrador (H5).'
      });
    }
    if (user.estado === 'INACTIVO') {
      return res.status(403).json({
        error: 'Su cuenta se encuentra inactiva, contacte al administrador.'
      });
    }

    await pool.query(
      'UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso = NOW() WHERE usuario_id = ?',
      [user.usuario_id]
    );

    const payload = {
      id: user.usuario_id,
      nombre: user.nombre_completo,
      email: user.email,
      username: user.username,
      role: user.role_name,
      sucursalId: user.sucursal_id,
      tema: user.tema_preferido || 'light'
    };

    const token = jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
    return res.json({ token, user: payload });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/preregister (H5: solicitud pública en estado PENDIENTE)
router.post('/preregister', async (req, res, next) => {
  try {
    const { documento, nombre, email, username, password, role, sucursalId } = req.body;
    if (!/^\d{6,12}$/.test(String(documento || '').trim())) {
      return res.status(400).json({ error: 'El documento debe contener entre 6 y 12 dígitos.' });
    }
    if (!nombre || String(nombre).trim().length < 3) {
      return res.status(400).json({ error: 'El nombre completo es obligatorio.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())) {
      return res.status(400).json({ error: 'Correo electrónico inválido.' });
    }
    if (!/^(?=.*[A-Z])(?=.*\d).{8,}$/.test(String(password || ''))) {
      return res.status(400).json({ error: 'La contraseña debe tener mínimo 8 caracteres, 1 mayúscula y 1 número.' });
    }
    const allowedPublicRoles = ['ENCARGADO_BODEGA', 'VENDEDOR'];
    const targetRole = allowedPublicRoles.includes(role) ? role : 'VENDEDOR';

    const [[roleRow]] = await pool.query('SELECT role_id FROM roles WHERE role_name = ?', [targetRole]);
    const hash = await bcrypt.hash(password, 10);

    await pool.query(
      `INSERT INTO usuarios (documento, nombre_completo, email, username, password_hash, role_id, sucursal_id, estado, origen_registro)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDIENTE', 'PRE_REGISTRO_PUBLICO')`,
      [
        String(documento).trim(),
        String(nombre).trim(),
        String(email).trim().toLowerCase(),
        String(username || '').trim().toLowerCase(),
        hash,
        roleRow.role_id,
        Number(sucursalId) || 1
      ]
    );

    return res.status(201).json({
      message: 'Solicitud de pre-registro enviada. Queda pendiente de autorización del Administrador.'
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'El documento, correo o usuario ya se encuentra registrado.' });
    }
    return next(err);
  }
});

// POST /api/auth/forgot-password (H4)
router.post('/forgot-password', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const [[user]] = await pool.query('SELECT usuario_id FROM usuarios WHERE LOWER(email) = ?', [email]);
    if (!user) {
      return res.status(404).json({ error: 'No encontramos una cuenta asociada a ese correo.' });
    }

    const tokenCode = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 15 * 60000);
    await pool.query(
      'INSERT INTO password_reset_tokens (usuario_id, token_code, expires_at) VALUES (?, ?, ?)',
      [user.usuario_id, tokenCode, expiresAt]
    );

    // En desarrollo retornamos devToken para facilitar la validación sin servidor SMTP externo
    return res.json({
      message: 'Código de verificación generado y enviado al correo registrado.',
      devToken: env.nodeEnv !== 'production' ? tokenCode : undefined
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/reset-password (H4)
router.post('/reset-password', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const tokenCode = String(req.body.token || '').trim();
    const newPassword = String(req.body.newPassword || '');
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres.' });
    }

    const [[row]] = await pool.query(
      `SELECT t.token_id, u.usuario_id
       FROM password_reset_tokens t
       INNER JOIN usuarios u ON u.usuario_id = t.usuario_id
       WHERE LOWER(u.email) = ? AND t.token_code = ? AND t.usado = FALSE AND t.expires_at > NOW()
       ORDER BY t.token_id DESC LIMIT 1`,
      [email, tokenCode]
    );

    if (!row) {
      return res.status(400).json({ error: 'Código inválido o expirado.' });
    }

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE usuarios SET password_hash = ?, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE usuario_id = ?',
      [hash, row.usuario_id]
    );
    await pool.query('UPDATE password_reset_tokens SET usado = TRUE WHERE token_id = ?', [row.token_id]);

    return res.json({ message: 'Contraseña restablecida correctamente.' });
  } catch (err) {
    return next(err);
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const [[u]] = await pool.query(
      `SELECT u.usuario_id AS id, u.nombre_completo AS nombre, u.email, u.username,
              r.role_name AS role, u.sucursal_id AS sucursalId, u.tema_preferido AS tema
       FROM usuarios u INNER JOIN roles r ON r.role_id = u.role_id
       WHERE u.usuario_id = ?`,
      [req.user.id]
    );
    return res.json({ user: u });
  } catch (err) {
    return next(err);
  }
});

// GET /api/auth/public-branches (lista mínima de sucursales activas para el formulario de pre-registro)
router.get('/public-branches', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      "SELECT sucursal_id AS id, nombre, ciudad FROM sucursales WHERE estado = 'ACTIVA' ORDER BY nombre ASC"
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

export default router;
