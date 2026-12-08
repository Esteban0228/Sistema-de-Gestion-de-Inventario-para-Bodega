import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { verifyDatabaseConnection } from './config/db.js';
import authRoutes from './routes/auth.routes.js';
import usersRoutes from './routes/users.routes.js';
import branchesRoutes from './routes/branches.routes.js';
import catalogsRoutes from './routes/catalogs.routes.js';
import productsRoutes from './routes/products.routes.js';
import movementsRoutes from './routes/movements.routes.js';
import alertsRoutes from './routes/alerts.routes.js';
import reportsRoutes from './routes/reports.routes.js';

const app = express();

app.use(cors({ origin: env.corsOrigin, credentials: true }));
app.use(express.json());

app.get('/api/health', async (_req, res) => {
  try {
    await verifyDatabaseConnection();
    res.json({ status: 'ok', service: 'sgib-backend', database: 'connected' });
  } catch (err) {
    res.status(503).json({ status: 'error', database: 'disconnected', message: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/branches', branchesRoutes);
app.use('/api/catalogs', catalogsRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/movements', movementsRoutes);
app.use('/api/alerts', alertsRoutes);
app.use('/api/reports', reportsRoutes);

// Manejador global de errores
app.use((err, _req, res, _next) => {
  console.error('[SGIB Backend Error]', err);
  res.status(err.status || 500).json({
    error: err.message || 'Error interno del servidor.'
  });
});

app.listen(env.port, async () => {
  console.log(`[SGIB Backend] Escuchando en http://localhost:${env.port}`);
  try {
    await verifyDatabaseConnection();
    console.log(`[SGIB Backend] Conexión a MySQL (${env.db.database}) verificada.`);
  } catch (err) {
    console.warn(`[SGIB Backend] Aviso: MySQL aún no responde (${err.message}). Levanta Docker primero.`);
  }
});
