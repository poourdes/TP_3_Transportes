require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const path    = require('path');

const authRoutes       = require('./routes/auth');
const transporteRoutes = require('./routes/transporte');

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── MIDDLEWARES GLOBALES ──────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ─── ARCHIVOS ESTÁTICOS (frontend) ────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ─── RUTAS API ─────────────────────────────────────────────────────────────
app.use('/api/auth',  authRoutes);
app.use('/api',       transporteRoutes);

// ─── RUTA RAÍZ → frontend ─────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── HANDLER DE ERRORES GLOBAL ─────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Error no manejado:', err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// ─── ARRANCAR SERVIDOR ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚌  Servidor corriendo en http://localhost:${PORT}`);
});