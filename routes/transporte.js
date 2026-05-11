const express  = require('express');
const router   = express.Router();
const {
  listarViajes, obtenerViaje, crearViaje, actualizarViaje, eliminarViaje,
  listarReservas, obtenerReserva, crearReserva, cancelarReserva,
  listarRutas, obtenerRuta, crearRuta, actualizarRuta, eliminarRuta,
  listarVehiculos, obtenerVehiculo, crearVehiculo, actualizarVehiculo, eliminarVehiculo,
} = require('../controllers/controllers');
const { verificarToken, soloRol } = require('../middleware/auth');

// VIAJES
router.get   ('/viajes',        verificarToken,                               listarViajes);
router.get   ('/viajes/:id',    verificarToken,                               obtenerViaje);
router.post  ('/viajes',        verificarToken, soloRol('admin'),             crearViaje);
router.put   ('/viajes/:id',    verificarToken, soloRol('admin','conductor'), actualizarViaje);
router.delete('/viajes/:id',    verificarToken, soloRol('admin'),             eliminarViaje);

// RESERVAS
router.get   ('/reservas',      verificarToken,                               listarReservas);
router.get   ('/reservas/:id',  verificarToken,                               obtenerReserva);
router.post  ('/reservas',      verificarToken, soloRol('pasajero','admin'),  crearReserva);
router.put   ('/reservas/:id',  verificarToken,                               cancelarReserva);
router.delete('/reservas/:id',  verificarToken, soloRol('admin'),             cancelarReserva);

// RUTAS
router.get   ('/rutas',         verificarToken,                               listarRutas);
router.get   ('/rutas/:id',     verificarToken,                               obtenerRuta);
router.post  ('/rutas',         verificarToken, soloRol('admin'),             crearRuta);
router.put   ('/rutas/:id',     verificarToken, soloRol('admin'),             actualizarRuta);
router.delete('/rutas/:id',     verificarToken, soloRol('admin'),             eliminarRuta);

// VEHÍCULOS
router.get   ('/vehiculos',     verificarToken,                               listarVehiculos);
router.get   ('/vehiculos/:id', verificarToken,                               obtenerVehiculo);
router.post  ('/vehiculos',     verificarToken, soloRol('admin'),             crearVehiculo);
router.put   ('/vehiculos/:id', verificarToken, soloRol('admin'),             actualizarVehiculo);
router.delete('/vehiculos/:id', verificarToken, soloRol('admin'),             eliminarVehiculo);

module.exports = router;