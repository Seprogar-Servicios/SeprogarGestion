import React from 'react';

interface AdminPageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}

/**
 * Header unificado Seprogar para pantallas de la app.
 */
const AdminPageHeader: React.FC<AdminPageHeaderProps> = ({
  title,
  description,
  eyebrow = 'Administración',
  icon,
  actions,
}) => {
  return (
    <div className="relative overflow-hidden rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-blue-600 via-sky-600 to-indigo-600 text-white shadow-md">
      <div className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10 blur-2xl pointer-events-none" />
      <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          {icon && (
            <div className="flex-shrink-0 h-11 w-11 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 text-white flex items-center justify-center shadow-sm">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            {eyebrow && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-white/15 text-sky-50 border border-white/20 mb-1.5">
                {eyebrow}
              </span>
            )}
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-tight truncate">
              {title}
            </h1>
            {description && (
              <p className="mt-1 text-xs sm:text-sm text-white/85 max-w-2xl">
                {description}
              </p>
            )}
          </div>
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-center bg-white/95 dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 p-1.5 rounded-xl shadow-sm border border-white/30">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminPageHeader;
