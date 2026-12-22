import React from 'react';

export type HeaderTone =
  | 'blue'
  | 'emerald'
  | 'indigo'
  | 'violet'
  | 'amber'
  | 'cyan'
  | 'slate';

const TONE_GRADIENTS: Record<HeaderTone, string> = {
  blue: 'from-blue-600 via-indigo-600 to-violet-600',
  emerald: 'from-emerald-600 via-teal-600 to-cyan-700',
  indigo: 'from-indigo-600 via-violet-600 to-purple-700',
  violet: 'from-violet-600 via-purple-600 to-fuchsia-700',
  amber: 'from-amber-600 via-orange-600 to-rose-600',
  cyan: 'from-cyan-600 via-teal-600 to-emerald-600',
  slate: 'from-slate-700 via-blue-700 to-indigo-700',
};

function inferTone(title: string, eyebrow?: string): HeaderTone {
  const text = `${title} ${eyebrow || ''}`.toLowerCase();
  if (/(reclamo|aviso|alerta|urgente|queja)/.test(text)) return 'amber';
  if (/(liquidaci|pago|recibo|finanz|maestro|cobranz|factur)/.test(text)) return 'emerald';
  if (/(consorcio|edificio)/.test(text)) return 'indigo';
  if (/(usuario|t[eé]cnico|supervisi|perfil|equipo)/.test(text)) return 'violet';
  if (/(an[aá]lisis|estad[ií]stica|m[eé]trica|reporte)/.test(text)) return 'cyan';
  if (/(cat[aá]logo|material|proveedor|especialidad|motivo|import|export)/.test(text)) return 'slate';
  return 'blue';
}

interface AdminPageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  tone?: HeaderTone;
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
  tone,
}) => {
  const gradient = TONE_GRADIENTS[tone || inferTone(title, eyebrow)];

  return (
    <div className={`relative shrink-0 overflow-hidden rounded-2xl p-5 sm:p-6 bg-gradient-to-r ${gradient} text-white shadow-md`}>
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
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-white/15 text-white/95 border border-white/20 mb-1.5">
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
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-center bg-white/95 dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 p-1.5 rounded-xl shadow-sm border border-white/30 [&_button]:cursor-pointer [&_a]:cursor-pointer [&_button]:transition-all [&_a]:transition-all [&_button:hover]:brightness-95 [&_a:hover]:brightness-95 [&_button:active]:scale-[0.98] [&_a:active]:scale-[0.98]">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminPageHeader;
