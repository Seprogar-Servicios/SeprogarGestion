const Usuario = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { userRegisterSchema } = require('../utils/validators');

// Registrar usuario (endpoint público de solicitud: SIEMPRE crea rol 'usuario' pendiente de aprobación)
exports.register = async (req, res) => {
  const { error, value } = userRegisterSchema.validate(req.body, { stripUnknown: true });
  if (error) return res.status(400).json({ message: error.details[0].message });
  try {
    const email = String(value.email || '').trim().toLowerCase();
    const exists = await Usuario.findOne({ email });
    if (exists) return res.status(409).json({ message: 'Email ya registrado' });
    const hash = await bcrypt.hash(value.password, 10);
    // Whitelist estricta: nadie puede auto-asignarse rol privilegiado ni aprobarse vía registro público
    const usuario = new Usuario({
      nombre: value.nombre,
      email,
      password: hash,
      rol: 'usuario',
      aprobado: false,
      telefono: value.telefono || null,
      direccion: value.direccion || null,
      localidad: value.localidad || null,
    });
    await usuario.save();
    res.status(201).json({ message: 'Registro exitoso. Espera aprobación del administrador.' });
  } catch (err) {
    res.status(500).json({ message: 'Error en el registro' });
  }
};

// Login
exports.login = async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    return res.status(400).json({ message: 'Email y contraseña requeridos' });
  }
  try {
    const usuario = await Usuario.findOne({ email });
    if (!usuario) return res.status(401).json({ message: 'Credenciales inválidas' });
    if (!usuario.aprobado) return res.status(403).json({ message: 'Cuenta pendiente de aprobación' });
    const valid = await bcrypt.compare(password, usuario.password);
    if (!valid) return res.status(401).json({ message: 'Credenciales inválidas' });
    const tv = usuario.tokenVersion || 0;
    const accessToken = jwt.sign(
      { id: usuario._id, rol: usuario.rol, tv },
      config.jwt.accessSecret,
      { expiresIn: config.jwt.accessExpiresIn }
    );
    const refreshToken = jwt.sign(
      { id: usuario._id, tv },
      config.jwt.refreshSecret,
      { expiresIn: config.jwt.refreshExpiresIn }
    );
    res.json({ 
      accessToken, 
      refreshToken, 
      user: { 
        id: usuario._id, 
        nombre: usuario.nombre, 
        email: usuario.email, 
        rol: usuario.rol,
        telefono: usuario.telefono || null 
      } 
    });
  } catch (err) {
    res.status(500).json({ message: 'Error en login' });
  }
};

// Refresh token
exports.refreshToken = async (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken || typeof refreshToken !== 'string') {
    return res.status(400).json({ message: 'Refresh token requerido' });
  }
  try {
    const decoded = jwt.verify(refreshToken, config.jwt.refreshSecret);
    const usuario = await Usuario.findById(decoded.id).select('_id rol aprobado tokenVersion');
    if (!usuario) return res.status(401).json({ message: 'Usuario no encontrado' });
    if (!usuario.aprobado) return res.status(403).json({ message: 'Cuenta pendiente de aprobación' });
    if ((decoded.tv ?? 0) !== (usuario.tokenVersion || 0)) {
      return res.status(401).json({ message: 'Sesión revocada, iniciá sesión nuevamente' });
    }

    const accessToken = jwt.sign(
      { id: usuario._id, rol: usuario.rol, tv: usuario.tokenVersion || 0 },
      config.jwt.accessSecret,
      { expiresIn: config.jwt.accessExpiresIn }
    );
    // Formato compatible con el frontend ({ data: { accessToken } }) y legacy ({ accessToken })
    res.json({ accessToken, data: { accessToken } });
  } catch (err) {
    return res.status(401).json({ message: 'Refresh token inválido o expirado' });
  }
};

// Logout: incrementa tokenVersion para invalidar access y refresh tokens emitidos
exports.logout = async (req, res) => {
  try {
    let userId = req.user?._id || null;
    if (!userId) {
      const authHeader = req.headers['authorization'];
      const token = authHeader && authHeader.split(' ')[1];
      if (token) {
        try {
          const decoded = jwt.verify(token, config.jwt.accessSecret);
          userId = decoded.id;
        } catch {
          // Token ya expirado o inválido; intentar con refreshToken del body si viene
        }
      }
    }
    if (!userId && typeof req.body?.refreshToken === 'string') {
      try {
        const decoded = jwt.verify(req.body.refreshToken, config.jwt.refreshSecret);
        userId = decoded.id;
      } catch {
        // Ignorar
      }
    }
    if (userId) {
      await Usuario.findByIdAndUpdate(userId, { $inc: { tokenVersion: 1 } });
      const { invalidateAuthUserCache } = require('../middlewares/auth');
      invalidateAuthUserCache(userId);
    }
    res.json({ message: 'Logout exitoso' });
  } catch {
    res.json({ message: 'Logout exitoso' });
  }
};
