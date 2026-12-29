const express = require('express');
const router = express.Router();
const tareaCtrl = require('../controllers/tarea.controller');
const { authenticateToken, authorizeRoles } = require('../middlewares/auth');
const {
  uploadFotosEvidencia,
  uploadComprobanteMaterialReal,
  handleUploadError,
} = require('../middlewares/uploadTareaEvidencia');

// Todas requieren autenticación
router.use(authenticateToken);

// CRUD y vistas
router.post('/', authorizeRoles('admin'), tareaCtrl.createTarea);
router.get('/', tareaCtrl.getTareas);
router.get('/resumen', tareaCtrl.getTareasResumen);
router.get('/calendario', tareaCtrl.getTareasCalendario);
router.get('/mapa-vivo', authorizeRoles('admin'), tareaCtrl.getMapaVivo);
router.get('/mapa-dia', authorizeRoles('admin'), tareaCtrl.getMapaDia);
router.post('/recomendar-tecnicos', authorizeRoles('admin'), tareaCtrl.recomendarTecnicos);
router.get('/numero/:numero', tareaCtrl.getTareaByNumero);

// Informe de evidencia y presupuesto (técnico asignado y admin/super_admin) + resolución y PDF para seguro (solo admin/super_admin)
router.put('/:id/informe-seguro', tareaCtrl.updateInformeSeguro);
router.put('/:id/resolucion-seguro', authorizeRoles('admin'), tareaCtrl.resolverSeguro);
router.post('/:id/informe-seguro/fotos', uploadFotosEvidencia, handleUploadError, tareaCtrl.uploadInformeSeguroFotos);
router.get('/:id/informe-seguro/fotos/:filename', tareaCtrl.getInformeSeguroFoto);
router.delete('/:id/informe-seguro/fotos/:filename', tareaCtrl.deleteInformeSeguroFoto);
router.post('/:id/informe-seguro/comprobante-material-real', uploadComprobanteMaterialReal, handleUploadError, tareaCtrl.uploadComprobanteMaterialReal);
router.get('/:id/informe-seguro/comprobante-material-real', tareaCtrl.getComprobanteMaterialReal);
router.delete('/:id/informe-seguro/comprobante-material-real', tareaCtrl.deleteComprobanteMaterialReal);
router.get('/:id/informe-seguro/pdf', authorizeRoles('admin'), tareaCtrl.exportInformeSeguroPdf);

router.get('/:id/actividad', authorizeRoles('admin'), tareaCtrl.getTareaActividad);
router.get('/:id', tareaCtrl.getTareaById);
router.put('/:id', tareaCtrl.updateTarea);
router.delete('/:id', authorizeRoles('admin'), tareaCtrl.deleteTarea);
router.post('/delete-multiple', authorizeRoles('admin'), tareaCtrl.deleteMultipleTareas);

module.exports = router;
