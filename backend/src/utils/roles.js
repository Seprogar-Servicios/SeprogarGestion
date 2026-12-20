const SUPER_ADMIN = 'super_admin';
const ADMIN = 'admin';
const MAX_SUPER_ADMINS = 2;
const DEFAULT_SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@seprogar.com')
  .trim()
  .toLowerCase();
const LEGACY_ADMIN_EMAIL = 'admin@futurgas.com';

const isSuperAdmin = (userOrRol) => {
  const rol = typeof userOrRol === 'string' ? userOrRol : userOrRol?.rol;
  return rol === SUPER_ADMIN;
};

/** Admin o Super Admin (poder operativo completo) */
const isPrivilegedAdmin = (userOrRol) => {
  const rol = typeof userOrRol === 'string' ? userOrRol : userOrRol?.rol;
  return rol === SUPER_ADMIN || rol === ADMIN;
};

/** Super Admin principal (por defecto): no puede ser degradado ni eliminado por otros Super Admins */
const isProtectedSuperAdmin = (user) => {
  if (!user || user.rol !== SUPER_ADMIN) return false;
  if (user.esSuperAdminPrincipal === true) return true;
  const email = String(user.email || '').trim().toLowerCase();
  return email === DEFAULT_SUPER_ADMIN_EMAIL || email === LEGACY_ADMIN_EMAIL;
};

module.exports = {
  SUPER_ADMIN,
  ADMIN,
  MAX_SUPER_ADMINS,
  isSuperAdmin,
  isPrivilegedAdmin,
  isProtectedSuperAdmin,
};
