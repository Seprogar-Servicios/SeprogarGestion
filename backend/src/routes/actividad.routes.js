const express = require('express');
const router = express.Router();
const { authenticateToken, authorizeRoles } = require('../middlewares/auth');
const actividadCtrl = require('../controllers/actividad.controller');

// Exclusivo Super Admin
router.use(authenticateToken, authorizeRoles('super_admin'));

router.get('/', actividadCtrl.getActividad);
router.get('/export', actividadCtrl.exportActividadExcel);

module.exports = router;
