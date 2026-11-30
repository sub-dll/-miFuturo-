const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { loginRateLimiter } = require('../middlewares/securityMiddleware');

router.post('/registro', authController.registrarUsuario);
router.post('/login', loginRateLimiter, authController.iniciarSesion);

router.post('/recuperar', authController.solicitarRecuperacion);
router.get('/restablecer', authController.mostrarRestablecimiento);
router.post('/restablecer', authController.restablecerPassword);

router.get('/logout', authController.cerrarSesion);

module.exports = router;