import React from 'react';

export type HubTab = {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
};

type Props = {
  tabs: HubTab[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
};

/** Tabs reutilizables para hubs de menú consolidados */
const HubTabs: React.FC<Props> = ({ tabs, active, onChange, className = '' }) => (
  <div className={`flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-700 pb-3 ${className}`}>
    {tabs.map((tab) => {
      const Icon = tab.icon;
      const selected = active === tab.id;
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
            selected
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
          }`}
        >
          {Icon && <Icon className="h-4 w-4" />}
          {tab.label}
        </button>
      );
    })}
  </div>
);

export default HubTabs;
