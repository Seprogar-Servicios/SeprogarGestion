const jwt = require('jsonwebtoken');
const config = require('../config');
const Usuario = require('../models/User');

// Caché corta en memoria para reducir 1 roundtrip a MongoDB en cada request autenticada
const AUTH_CACHE_TTL_MS = 30 * 1000;
const AUTH_CACHE_MAX = 500;
const authUserCache = new Map();

const invalidateAuthUserCache = (userId) => {
  if (!userId) {
    authUserCache.clear();
    return;
  }
  authUserCache.delete(String(userId));
};

const getCachedUserById = async (userId) => {
  const key = String(userId);
  const now = Date.now();
  const cached = authUserCache.get(key);
  if (cached && now < cached.expiresAt) {
    return cached.user;
  }
  const user = await Usuario.findById(userId)
    .select('_id nombre email rol aprobado especialidad tokenVersion')
    .lean();
  if (user) {
    if (authUserCache.size >= AUTH_CACHE_MAX) {
      const oldestKey = authUserCache.keys().next().value;
      if (oldestKey) authUserCache.delete(oldestKey);
    }
    authUserCache.set(key, { user, expiresAt: now + AUTH_CACHE_TTL_MS });
  } else {
    authUserCache.delete(key);
  }
  return user;
};

// Middleware para verificar JWT y usuario aprobado
const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Token requerido' });
  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret);
    const user = await getCachedUserById(decoded.id);
    if (!user) return res.status(401).json({ message: 'Usuario no encontrado' });
    if (!user.aprobado) return res.status(403).json({ message: 'Cuenta pendiente de aprobación' });
    if ((decoded.tv ?? 0) !== (user.tokenVersion || 0)) {
      invalidateAuthUserCache(decoded.id);
      return res.status(401).json({ message: 'Sesión revocada, iniciá sesión nuevamente' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Token inválido o expirado' });
  }
};

// Middleware para verificar roles
// super_admin tiene acceso a todo (poder sobre el resto de roles)
const authorizeRoles = (...roles) => {
  // Aplanar el array de roles en caso de que venga anidado
  const flatRoles = roles.flat(Infinity);
  
  return (req, res, next) => {
    
    if (!req.user) {
      return res.status(401).json({ message: 'No autenticado' });
    }

    if (req.user.rol === 'super_admin') {
      return next();
    }
    
    if (!flatRoles.includes(req.user.rol)) {
      return res.status(403).json({ 
        message: 'No autorizado',
        userRole: req.user.rol,
        requiredRoles: flatRoles
      });
    }
    
    next();
  };
};

module.exports = { authenticateToken, authorizeRoles, invalidateAuthUserCache };
