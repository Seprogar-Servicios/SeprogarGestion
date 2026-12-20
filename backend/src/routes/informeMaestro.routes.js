const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/informeMaestro.controller');
const { authenticateToken, authorizeRoles } = require('../middlewares/auth');

// Solo admin y super_admin
router.use(authenticateToken, authorizeRoles('admin'));

router.get('/resumen', ctrl.getResumenMaestro);
router.get('/gastos', ctrl.getGastos);
router.post('/gastos', ctrl.createGasto);
router.delete('/gastos/:id', ctrl.deleteGasto);

module.exports = router;
