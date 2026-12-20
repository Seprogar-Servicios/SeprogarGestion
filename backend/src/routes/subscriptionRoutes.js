const express = require('express');
const router = express.Router();
const { subscribe, unsubscribe } = require('../controllers/subscriptionController');
const { authenticateToken, authorizeRoles } = require('../middlewares/auth');

// Push: habilitado para admin, super_admin (pasa automático) y técnicos ('usuario')

// @route   POST /api/subscribe
// @desc    Registrar suscripción push del dispositivo
// @access  Admin / Super Admin / Técnico
router.post('/', authenticateToken, authorizeRoles('admin', 'usuario'), subscribe);

// @route   DELETE /api/subscribe
// @desc    Eliminar suscripción push del dispositivo
// @access  Admin / Super Admin / Técnico
router.delete('/', authenticateToken, authorizeRoles('admin', 'usuario'), unsubscribe);

module.exports = router;
