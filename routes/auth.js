const express  = require('express');
const router   = express.Router();
const ctrl     = require('../controllers/controllers');
const { verificarToken, soloRol } = require('../middleware/auth');

// ─── VIAJES ────────────────────────────────────────────────────────────────
router.get   ('/viajes',         verificarToken,                       ctrl.listarViajes);
router.get   ('/viajes/:id',     verificarToken,                       ctrl.obtenerViaje);
router.post  ('/viajes',         verificarToken, soloRol('admin'),     ctrl.crearViaje);
router.put   ('/viajes/:id',     verificarToken, soloRol('admin','conductor'), ctrl.actualizarViaje);
router.delete('/viajes/:id',     verificarToken, soloRol('admin'),     ctrl.eliminarViaje);

// ─── RESERVAS ──────────────────────────────────────────────────────────────
router.get   ('/reservas',       verificarToken,                       ctrl.listarReservas);
router.get   ('/reservas/:id',   verificarToken,                       ctrl.obtenerReserva);
router.post  ('/reservas',       verificarToken, soloRol('pasajero','admin'), ctrl.crearReserva);
router.put   ('/reservas/:id',   verificarToken,                       ctrl.cancelarReserva);
router.delete('/reservas/:id',   verificarToken, soloRol('admin'),     ctrl.cancelarReserva);

// ─── RUTAS DE TRANSPORTE ───────────────────────────────────────────────────
router.get   ('/rutas',          verificarToken,                       ctrl.listarRutas);
router.get   ('/rutas/:id',      verificarToken,                       ctrl.obtenerRuta);
router.post  ('/rutas',          verificarToken, soloRol('admin'),     ctrl.crearRuta);
router.put   ('/rutas/:id',      verificarToken, soloRol('admin'),     ctrl.actualizarRuta);
router.delete('/rutas/:id',      verificarToken, soloRol('admin'),     ctrl.eliminarRuta);

// ─── VEHÍCULOS ─────────────────────────────────────────────────────────────
router.get   ('/vehiculos',      verificarToken,                       ctrl.listarVehiculos);
router.get   ('/vehiculos/:id',  verificarToken,                       ctrl.obtenerVehiculo);
router.post  ('/vehiculos',      verificarToken, soloRol('admin'),     ctrl.crearVehiculo);
router.put   ('/vehiculos/:id',  verificarToken, soloRol('admin'),     ctrl.actualizarVehiculo);
router.delete('/vehiculos/:id',  verificarToken, soloRol('admin'),     ctrl.eliminarVehiculo);

module.exports = router;