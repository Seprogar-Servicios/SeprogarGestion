const express = require('express');
const router = express.Router();
const {
  getLiquidaciones,
  getLiquidacionById,
  createLiquidacion,
  updateLiquidacion,
  deleteLiquidacion,
  getLiquidacionesByTecnico,
  getLiquidacionByTarea,
  getLiquidacionByNumeroTarea,
  exportLiquidacionesTecnico,
  exportReciboTecnicoExcel,
  exportLiquidacionesAdmin,
  exportCalculoMensual
} = require('../controllers/tareaLiquidacion.controller');
const { authenticateToken, authorizeRoles } = require('../middlewares/auth');

// Todas las rutas requieren autenticación
router.use(authenticateToken);

// Obtener todas las liquidaciones (solo admin)
router.get('/', authorizeRoles('admin'), getLiquidaciones);

// Exportar todas las liquidaciones (Admin) a PDF
router.get('/export', authorizeRoles('admin'), exportLiquidacionesAdmin);

// Exportar cálculo mensual (Admin) a PDF
router.get('/export/calculo-mensual', authorizeRoles('admin'), exportCalculoMensual);

// Obtener liquidaciones por técnico (admin y el propio técnico)
router.get('/tecnico/:tecnicoId', authorizeRoles('admin', 'usuario'), getLiquidacionesByTecnico);

// Exportar liquidaciones del técnico a PDF
router.get('/tecnico/:tecnicoId/export', authorizeRoles('admin', 'usuario'), exportLiquidacionesTecnico);

// Recibo de sueldo del técnico en Excel
router.get('/tecnico/:tecnicoId/recibo', authorizeRoles('admin', 'usuario'), exportReciboTecnicoExcel);

// Obtener liquidación por número de tarea (solo admin)
router.get('/tarea/numero/:numero', authorizeRoles('admin'), getLiquidacionByNumeroTarea);

// Obtener liquidación por tarea (solo admin)
router.get('/tarea/:tareaId', authorizeRoles('admin'), getLiquidacionByTarea);

// Obtener liquidación por ID (solo admin)
router.get('/:id', authorizeRoles('admin'), getLiquidacionById);

// Crear liquidación (solo admin)
router.post('/', authorizeRoles('admin'), createLiquidacion);

// Actualizar liquidación (solo admin)
router.put('/:id', authorizeRoles('admin'), updateLiquidacion);

// Eliminar liquidación (solo admin)
router.delete('/:id', authorizeRoles('admin'), deleteLiquidacion);

module.exports = router;
