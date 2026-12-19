const express = require('express');
const router = express.Router();
const tareaCtrl = require('../controllers/tarea.controller');
const { authenticateToken, authorizeRoles } = require('../middlewares/auth');
const {
  uploadFotosEvidencia,
  handleUploadError,
} = require('../middlewares/uploadTareaEvidencia');

// Todas requieren autenticación
router.use(authenticateToken);

// CRUD y vistas
router.post('/', tareaCtrl.createTarea);
router.get('/', tareaCtrl.getTareas);
router.get('/resumen', tareaCtrl.getTareasResumen);
router.get('/calendario', tareaCtrl.getTareasCalendario);
router.get('/mapa-vivo', tareaCtrl.getMapaVivo);
router.get('/mapa-dia', tareaCtrl.getMapaDia);
router.post('/recomendar-tecnicos', tareaCtrl.recomendarTecnicos);
router.get('/numero/:numero', tareaCtrl.getTareaByNumero);

// Informe de evidencia y presupuesto (técnico asignado y admin/super_admin) + PDF para seguro (solo admin/super_admin)
router.put('/:id/informe-seguro', tareaCtrl.updateInformeSeguro);
router.post('/:id/informe-seguro/fotos', uploadFotosEvidencia, handleUploadError, tareaCtrl.uploadInformeSeguroFotos);
router.get('/:id/informe-seguro/fotos/:filename', tareaCtrl.getInformeSeguroFoto);
router.delete('/:id/informe-seguro/fotos/:filename', tareaCtrl.deleteInformeSeguroFoto);
router.get('/:id/informe-seguro/pdf', authorizeRoles('admin'), tareaCtrl.exportInformeSeguroPdf);

router.get('/:id', tareaCtrl.getTareaById);
router.put('/:id', tareaCtrl.updateTarea);
router.delete('/:id', tareaCtrl.deleteTarea);
router.post('/delete-multiple', tareaCtrl.deleteMultipleTareas);

module.exports = router;
