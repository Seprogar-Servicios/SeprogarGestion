/**
 * Middleware para autenticación mediante API Key
 * Usado principalmente por el worker de WhatsApp
 */
const crypto = require('crypto');

/**
 * Middleware para validar API Key
 * @param {Object} req - Objeto de solicitud Express
 * @param {Object} res - Objeto de respuesta Express
 * @param {Function} next - Función para continuar al siguiente middleware
 */
const validateApiKey = (req, res, next) => {
  const expectedKey = process.env.API_KEY;
  if (!expectedKey || typeof expectedKey !== 'string' || !expectedKey.trim()) {
    return res.status(503).json({ message: 'API Key no configurada en el servidor' });
  }

  const authHeader = req.headers['authorization'];
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'API Key requerida' });
  }
  
  const apiKey = authHeader.split(' ')[1] || '';
  const a = Buffer.from(apiKey, 'utf8');
  const b = Buffer.from(expectedKey, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ message: 'API Key inválida' });
  }
  
  // Si la API Key es válida, continuar
  next();
};

module.exports = { validateApiKey };
