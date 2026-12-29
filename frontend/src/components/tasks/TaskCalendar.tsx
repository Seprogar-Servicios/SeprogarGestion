import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import esLocale from '@fullcalendar/core/locales/es';
import type {
  DateSelectArg,
  DatesSetArg,
  EventClickArg,
  EventInput,
} from '@fullcalendar/core';
import { Calendar, Plus } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchCalendarTasks } from '../../store/slices/tasksSlice';
import CalendarTasksFilter from '../filters/CalendarTasksFilter';
import AdminPageHeader from '../common/AdminPageHeader';
import TaskEventPopover from './TaskEventPopover';
import TaskQuickCreateModal, { type QuickCreateDefaults } from './TaskQuickCreateModal';
import type { Task, TaskFilters } from '../../types';
import { addDaysYmd, parseFranjaHoraria, toFechaEjecucionYmd } from '../../utils/franjaHoraria';
import { useTheme } from '../../hooks/useTheme';
import './TaskCalendar.css';
import { isAdminRole } from '../../utils/roles';
import { normalizeColor, textColorForBg } from '../../utils/tecnicoColors';
import { proveedorNombreOf } from '../../utils/whatsappTasks';

/** Sin técnico → beige/taupe (como el bloque de referencia) */
const UNASSIGNED_COLOR = { bg: '#BCAAA4', border: '#A1887F', text: '#3E2723' };

/** Cancelada → gris (antes usado para sin asignar) */
const CANCELLED_COLOR = { bg: '#9aa0a6', border: '#80868b', text: '#ffffff' };

/** Técnico asignado pero sin color propio */
const TECH_NO_COLOR = { bg: '#78909C', border: '#607D8B', text: '#ffffff' };

const STATUS_LABELS: Record<string, string> = {
  pendiente: 'Pendiente',
  'en progreso': 'En progreso',
  reprogramada: 'Reprogramada',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

const colorFromTask = (task: Task): { bg: string; border: string; text: string } => {
  if (task.estado === 'cancelada') {
    return CANCELLED_COLOR;
  }
  const tecnicos = Array.isArray(task.tecnicos) ? task.tecnicos : [];
  if (tecnicos.length === 0) {
    return UNASSIGNED_COLOR;
  }
  for (const t of tecnicos) {
    if (typeof t === 'object' && t !== null) {
      const c = normalizeColor((t as { color?: string }).color);
      if (c) {
        return { bg: c, border: c, text: textColorForBg(c) };
      }
    }
  }
  return TECH_NO_COLOR;
};

const techNamesFromTask = (task: Task): string[] => {
  const tecnicos = Array.isArray(task.tecnicos) ? task.tecnicos : [];
  return tecnicos
    .map((t) => (typeof t === 'object' && t && 'nombre' in t ? String(t.nombre || '') : ''))
    .map((n) => n.trim())
    .filter(Boolean);
};

/** "Pablo Ceccato" → "Pablo C." (vista compacta mes) */
const shortTechLabel = (nombre: string): string => {
  const parts = nombre.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
};

const especialidadNombreOf = (esp: Task['especialidad']): string => {
  if (!esp) return '';
  if (typeof esp === 'string') return esp;
  if (typeof esp === 'object' && esp && 'nombre' in esp) {
    return String(esp.nombre || '').trim();
  }
  return '';
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const toLocalYmd = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const toLocalHm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

const taskToEvent = (task: Task, opts?: { includeProveedor?: boolean }): EventInput | null => {
  const ymd = toFechaEjecucionYmd(task.fechaEjecucion);
  if (!ymd) return null;

  const colors = colorFromTask(task);
  const techNames = techNamesFromTask(task);
  const techLabel = techNames.length > 0 ? techNames.join(' · ') : 'Sin técnico';
  const techShort =
    techNames.length > 0
      ? techNames.map(shortTechLabel).join(' · ')
      : 'Sin técnico';
  const title = task.numero ? `#${task.numero} · ${task.titulo}` : task.titulo;
  const franja = parseFranjaHoraria(task.franja_horaria);
  const estadoLabel = STATUS_LABELS[task.estado] || task.estado;
  const isVip = Boolean(task.vip);
  const proveedorLabel = opts?.includeProveedor ? proveedorNombreOf(task.proveedor) : '';
  const especialidadLabel = especialidadNombreOf(task.especialidad);

  const base: EventInput = {
    id: task._id,
    title,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    textColor: colors.text,
    classNames: [
      task.estado === 'cancelada' ? 'is-cancelled' : '',
      task.estado === 'reprogramada' ? 'is-rescheduled' : '',
      isVip ? 'is-vip' : '',
      `estado-${String(task.estado || '').replace(/\s+/g, '-')}`,
    ].filter(Boolean),
    extendedProps: {
      task,
      techLabel,
      techShort,
      estadoLabel,
      isVip,
      estado: task.estado,
      proveedorLabel,
      especialidadLabel,
    },
  };

  if (franja) {
    const endYmd = franja.crossesMidnight ? addDaysYmd(ymd, 1) : ymd;
    return {
      ...base,
      start: `${ymd}T${franja.startTime}:00`,
      end: `${endYmd}T${franja.endTime}:00`,
      allDay: false,
      extendedProps: {
        ...base.extendedProps,
        // Etiqueta propia en 24h (ej. 21:00 – 00:00), sin am/pm
        timeLabel: `${franja.startTime} – ${franja.endTime}`,
      },
    };
  }

  return {
    ...base,
    start: ymd,
    allDay: true,
  };
};

const MOBILE_MQ = '(max-width: 639px)';

const TaskCalendar: React.FC = () => {
  const dispatch = useAppDispatch();
  const { tasks, loading } = useAppSelector((state) => state.tasks);
  const { user } = useAppSelector((state) => state.auth);
  const { isDarkMode } = useTheme();
  const calendarRef = useRef<FullCalendar>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const slotHoverRef = useRef<HTMLDivElement | null>(null);

  const canCreate = isAdminRole(user);
  const canSeeProveedor = isAdminRole(user);

  const [filters, setFilters] = useState<TaskFilters>({});
  const [visibleRange, setVisibleRange] = useState<{ desde: string; hasta: string } | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [quickCreate, setQuickCreate] = useState<QuickCreateDefaults | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(MOBILE_MQ).matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(MOBILE_MQ);
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const clearSlotHover = useCallback(() => {
    slotHoverRef.current?.remove();
    slotHoverRef.current = null;
  }, []);

  const updateSlotHover = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!canCreate || quickCreate) {
        clearSlotHover();
        return;
      }

      const target = e.target as HTMLElement;
      const shell = shellRef.current;
      if (!shell) {
        clearSlotHover();
        return;
      }

      // Vista mes: hover por CSS de día
      if (target.closest('.fc-daygrid-body') && !target.closest('.fc-timegrid')) {
        clearSlotHover();
        return;
      }

      if (
        target.closest('.fc-event') ||
        target.closest('.fc-col-header') ||
        target.closest('.fc-timegrid-axis') ||
        target.closest('.fc-highlight') ||
        target.closest('.fc-toolbar')
      ) {
        clearSlotHover();
        return;
      }

      const timeBody = target.closest('.fc-timegrid-body') as HTMLElement | null;
      if (!timeBody) {
        clearSlotHover();
        return;
      }

      // Los slots son filas a ancho completo; la columna se deduce por X
      const cols = Array.from(
        timeBody.querySelectorAll('.fc-timegrid-cols .fc-timegrid-col')
      ) as HTMLElement[];
      const dayCols = cols.filter((c) => !c.classList.contains('fc-timegrid-axis'));
      const col = dayCols.find((c) => {
        const r = c.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX < r.right;
      });
      if (!col) {
        clearSlotHover();
        return;
      }

      const frame =
        (col.querySelector('.fc-timegrid-col-frame') as HTMLElement | null) || col;

      const slotSample = shell.querySelector('.fc-timegrid-slot') as HTMLElement | null;
      const slotHeight = slotSample?.getBoundingClientRect().height || 48;
      if (slotHeight <= 0) {
        clearSlotHover();
        return;
      }

      // Y relativo al área de slots (misma altura que las columnas)
      const slotsEl = timeBody.querySelector('.fc-timegrid-slots') as HTMLElement | null;
      const yBase = (slotsEl || frame).getBoundingClientRect();
      const y = e.clientY - yBase.top;
      if (y < 0 || y >= yBase.height) {
        clearSlotHover();
        return;
      }

      const index = Math.floor(y / slotHeight);
      const top = index * slotHeight;

      let el = slotHoverRef.current;
      if (!el) {
        el = document.createElement('div');
        el.className = 'task-calendar-slot-hover';
        slotHoverRef.current = el;
      }
      if (el.parentElement !== frame) {
        if (getComputedStyle(frame).position === 'static') {
          frame.style.position = 'relative';
        }
        frame.appendChild(el);
      }
      el.style.top = `${top}px`;
      el.style.height = `${slotHeight}px`;
      el.style.display = 'block';
    },
    [canCreate, quickCreate, clearSlotHover]
  );

  useEffect(() => () => clearSlotHover(), [clearSlotHover]);

  const handleFiltersChange = (newFilters: TaskFilters) => {
    setFilters(newFilters);
  };

  const calendarFiltersForReload = useMemo((): Record<string, string> => {
    const base: Record<string, string> = {};
    if (visibleRange) {
      base.fechaDesde = visibleRange.desde;
      base.fechaHasta = visibleRange.hasta;
    }
    if (filters.estado) base.estado = String(filters.estado);
    if (filters.tecnico) base.tecnico = String(filters.tecnico);
    if (user && !isAdminRole(user)) base.usuario = user._id;
    return base;
  }, [visibleRange, filters.estado, filters.tecnico, user]);

  const loadCalendar = useCallback(() => {
    if (!visibleRange) return;

    const calendarFilters: TaskFilters = {
      ...filters,
      fechaDesde: visibleRange.desde,
      fechaHasta: visibleRange.hasta,
    };

    if (user && !isAdminRole(user)) {
      calendarFilters.usuario = user._id;
    }

    dispatch(fetchCalendarTasks(calendarFilters));
  }, [dispatch, filters, visibleRange, user]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const handleDatesSet = (arg: DatesSetArg) => {
    const desde = arg.startStr.slice(0, 10);
    const end = new Date(arg.end);
    end.setDate(end.getDate() - 1);
    const hasta = toLocalYmd(end);

    setVisibleRange((prev) => {
      if (prev && prev.desde === desde && prev.hasta === hasta) return prev;
      return { desde, hasta };
    });
  };

  const events = useMemo(() => {
    if (!Array.isArray(tasks)) return [];

    return tasks
      .filter((task) => {
        if (filters.estado && task.estado !== filters.estado) return false;
        if (filters.tecnico) {
          const tecnicos = Array.isArray(task.tecnicos) ? task.tecnicos : [];
          if (tecnicos.length === 0) return false;
          const found = tecnicos.some((t) => {
            if (typeof t === 'object' && t !== null) return t._id === filters.tecnico;
            return t === filters.tecnico;
          });
          if (!found) return false;
        }
        return true;
      })
      .map((task) =>
        taskToEvent(
          canSeeProveedor ? task : { ...task, proveedor: undefined },
          { includeProveedor: canSeeProveedor }
        )
      )
      .filter((e): e is EventInput => e !== null);
  }, [tasks, filters.estado, filters.tecnico, canSeeProveedor]);

  const handleEventClick = (info: EventClickArg) => {
    info.jsEvent.preventDefault();
    const task = info.event.extendedProps.task as Task | undefined;
    if (task) {
      setSelectedTask(task);
    }
  };

  const openCreateFromRange = (start: Date, end: Date, allDay: boolean) => {
    if (!canCreate) return;

    const fechaEjecucion = toLocalYmd(start);
    if (allDay) {
      setQuickCreate({ fechaEjecucion, allDay: true });
      return;
    }

    let horaFin = toLocalHm(end);
    if (end.getTime() <= start.getTime()) {
      const plus = new Date(start.getTime() + 60 * 60 * 1000);
      horaFin = toLocalHm(plus);
    }

    setQuickCreate({
      fechaEjecucion,
      horaInicio: toLocalHm(start),
      horaFin,
      allDay: false,
    });
  };

  const handleSelect = (arg: DateSelectArg) => {
    arg.view.calendar.unselect();
    openCreateFromRange(arg.start, arg.end, arg.allDay);
  };

  const handleDateClick = (arg: { date: Date; allDay: boolean }) => {
    if (!canCreate) return;
    if (arg.allDay) {
      openCreateFromRange(arg.date, arg.date, true);
      return;
    }
    const end = new Date(arg.date.getTime() + 60 * 60 * 1000);
    openCreateFromRange(arg.date, end, false);
  };

  const renderEventContent = useCallback((arg: { event: { title: string; start: Date | null; end: Date | null; extendedProps: Record<string, unknown> }; timeText: string; view: { type: string } }) => {
    const techLabel = String(arg.event.extendedProps.techLabel || 'Sin técnico');
    const techShort = String(arg.event.extendedProps.techShort || techLabel);
    const customTime = String(arg.event.extendedProps.timeLabel || '');
    const estadoLabel = String(arg.event.extendedProps.estadoLabel || '');
    const isVip = Boolean(arg.event.extendedProps.isVip);
    const especialidadLabel = String(arg.event.extendedProps.especialidadLabel || '');
    const proveedorLabel = canSeeProveedor
      ? String(arg.event.extendedProps.proveedorLabel || '')
      : '';
    const fallbackTime =
      arg.event.start && arg.event.end
        ? `${toLocalHm(arg.event.start)} – ${toLocalHm(arg.event.end)}`
        : arg.timeText;
    const timeLabel = customTime || fallbackTime;
    const isMonth = arg.view.type === 'dayGridMonth';
    const isList = arg.view.type.startsWith('list');
    const durationMin =
      arg.event.start && arg.event.end
        ? Math.max(0, (arg.event.end.getTime() - arg.event.start.getTime()) / 60000)
        : 0;
    // En vistas timed, resaltar más cuando la franja da altura de sobra
    const isRoomy = !isMonth && !isMobile && (isList || durationMin >= 60);
    const tech = isMonth || isMobile ? techShort : techLabel;
    const tooltipParts = [
      techLabel,
      especialidadLabel,
      estadoLabel,
      proveedorLabel,
      timeLabel,
      arg.event.title,
    ].filter(Boolean);

    // Celular: chips compactos (técnico + tipo + título; VIP mínimo). Detalle completo al tocar el evento.
    if (isMobile && !isList) {
      return (
        <div
          className={`fc-event-tech-wrap is-mobile-compact ${isMonth ? 'is-month' : 'is-timed'}`}
          title={tooltipParts.join(' · ')}
        >
          <div className="fc-event-tech-name">{tech}</div>
          {!isMonth && timeLabel ? (
            <span className="fc-event-tech-time">{timeLabel}</span>
          ) : null}
          {especialidadLabel ? (
            <span className="fc-event-flag fc-event-flag-especialidad" title={especialidadLabel}>
              {especialidadLabel}
            </span>
          ) : null}
          <span className="fc-event-tech-task">{arg.event.title}</span>
          {isVip ? <span className="fc-event-flag fc-event-flag-vip">VIP</span> : null}
        </div>
      );
    }

    const badges = (
      <div className="fc-event-flags">
        {isVip ? <span className="fc-event-flag fc-event-flag-vip">VIP</span> : null}
        {especialidadLabel ? (
          <span className="fc-event-flag fc-event-flag-especialidad" title={especialidadLabel}>
            {especialidadLabel}
          </span>
        ) : null}
        {estadoLabel ? (
          <span className="fc-event-flag fc-event-flag-estado" title={estadoLabel}>
            {estadoLabel}
          </span>
        ) : null}
        {proveedorLabel && !isMonth ? (
          <span className="fc-event-flag fc-event-flag-proveedor" title={proveedorLabel}>
            {proveedorLabel}
          </span>
        ) : null}
      </div>
    );

    if (isList) {
      return (
        <div className={`fc-event-tech-list${isRoomy ? ' is-roomy' : ''}`}>
          {timeLabel ? <span className="fc-event-tech-time">{timeLabel}</span> : null}
          <span className="fc-event-tech-badge">{tech}</span>
          {badges}
          <span className="fc-event-tech-task">{arg.event.title}</span>
        </div>
      );
    }

    return (
      <div
        className={`fc-event-tech-wrap ${isMonth ? 'is-month' : 'is-timed'}${isRoomy ? ' is-roomy' : ''}`}
        title={tooltipParts.join(' · ')}
      >
        <div className="fc-event-tech-name" title={techLabel}>
          {tech}
        </div>
        {badges}
        <div className="fc-event-tech-meta">
          {timeLabel ? <span className="fc-event-tech-time">{timeLabel}</span> : null}
          {proveedorLabel && isMonth ? (
            <span className="fc-event-proveedor" title={proveedorLabel}>
              {proveedorLabel}
            </span>
          ) : null}
          <span className="fc-event-tech-task">{arg.event.title}</span>
        </div>
      </div>
    );
  }, [canSeeProveedor, isMobile]);

  const filterTrailing = (
    <>
      <div className="hidden sm:flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
        <span className="font-medium text-slate-600 dark:text-slate-300">
          Color = técnico · beige = sin asignar · gris = cancelada
        </span>
      </div>
      {loading && (
        <span className="text-[11px] text-blue-600 dark:text-blue-400 animate-pulse">Cargando…</span>
      )}
    </>
  );

  return (
    <div className="h-[calc(100vh-5.5rem)] min-h-0 flex flex-col gap-2 animate-fadeIn">
      <AdminPageHeader
        title="Calendario"
        description={
          isMobile
            ? undefined
            : canCreate
              ? 'Clic o arrastre en la grilla para crear una tarea'
              : 'Tus tareas programadas'
        }
        eyebrow="Operación"
        icon={<Calendar className="h-5 w-5" />}
        actions={
          canCreate ? (
          <button
              type="button"
              onClick={() =>
                setQuickCreate({
                  fechaEjecucion: toLocalYmd(new Date()),
                  horaInicio: '09:00',
                  horaFin: '10:00',
                  allDay: false,
                })
              }
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 border border-gray-200 dark:border-gray-600 shadow-sm hover:shadow text-sm font-medium"
            >
              <Plus className="h-4 w-4 text-blue-600" />
              Crear
          </button>
          ) : undefined
        }
      />

      <CalendarTasksFilter
        filters={filters}
        onFiltersChange={handleFiltersChange}
        trailing={filterTrailing}
      />

      <div
        ref={shellRef}
        className={`task-calendar-shell flex-1 min-h-0 bg-white dark:bg-gray-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden ${
          isDarkMode ? 'dark' : ''
        } ${canCreate ? 'task-calendar-can-create' : ''} ${isMobile ? 'is-mobile' : ''}`}
        onMouseMove={canCreate ? updateSlotHover : undefined}
        onMouseLeave={clearSlotHover}
      >
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          initialView="timeGridDay"
          locale={esLocale}
          firstDay={0}
          headerToolbar={
            isMobile
              ? {
                  left: 'prev,next',
                  center: 'title',
                  right: 'timeGridDay,listWeek',
                }
              : {
                  left: 'prev,next today',
                  center: 'title',
                  right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
                }
          }
          footerToolbar={
            isMobile
              ? {
                  left: 'today',
                  center: '',
                  right: 'dayGridMonth,timeGridWeek',
                }
              : false
          }
          buttonText={{
            today: 'Hoy',
            month: 'Mes',
            week: 'Semana',
            day: 'Día',
            list: 'Agenda',
          }}
          height="100%"
          stickyHeaderDates
          nowIndicator
          dayMaxEvents={isMobile ? 2 : 3}
          moreLinkText={(n) => `+${n} más`}
          slotMinTime="00:00:00"
          slotMaxTime="24:00:00"
          scrollTime="07:00:00"
          slotDuration="00:30:00"
          slotLabelInterval="01:00:00"
          allDaySlot
          allDayText="Todo el día"
          weekends
          editable={false}
          selectable={canCreate}
          selectMirror
          selectMinDistance={4}
          unselectAuto
          events={events}
          eventContent={renderEventContent}
          displayEventTime={false}
          displayEventEnd={false}
          datesSet={handleDatesSet}
          eventClick={handleEventClick}
          select={(arg) => {
            clearSlotHover();
            handleSelect(arg);
          }}
          dateClick={handleDateClick}
          /* Reloj 24h: 00:00 … 23:00 (medianoche = 00:00, mediodía = 12:00) */
          eventTimeFormat={{
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }}
          slotLabelFormat={{
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }}
          dayHeaderFormat={{ weekday: 'short', day: 'numeric', omitCommas: true }}
        />
                      </div>
                      
      {selectedTask && (
        <TaskEventPopover
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          onUpdated={(updated) => {
            setSelectedTask(updated);
            loadCalendar();
          }}
        />
      )}

      {quickCreate && (
        <TaskQuickCreateModal
          defaults={quickCreate}
          onClose={() => setQuickCreate(null)}
          onCreated={loadCalendar}
          calendarFilters={calendarFiltersForReload}
        />
      )}
    </div>
  );
};

export default TaskCalendar;
