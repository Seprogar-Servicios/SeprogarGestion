const express = require('express');
const router = express.Router();
const avisoCtrl = require('../controllers/aviso.controller');
const { authenticateToken, authorizeRoles } = require('../middlewares/auth');

router.use(authenticateToken);

// Endpoints habilitados para todos los usuarios autenticados (filtrados por rol en el controller)
router.get('/mis-avisos', avisoCtrl.getMisAvisos);
router.put('/leer-todos', avisoCtrl.marcarTodosLeidos);
router.put('/:id/leer', avisoCtrl.marcarLeido);

// ABM y avisos generales: solo admin y super_admin (super_admin pasa por authorizeRoles)
router.get('/activos', authorizeRoles('admin'), avisoCtrl.getActivos);
router.get('/', authorizeRoles('admin'), avisoCtrl.getAvisos);
router.post('/', authorizeRoles('admin'), avisoCtrl.createAviso);
router.put('/:id', authorizeRoles('admin'), avisoCtrl.updateAviso);
router.delete('/:id', authorizeRoles('admin'), avisoCtrl.deleteAviso);

module.exports = router;
