const Agenda = require('agenda');
const config = require('../config');
const Tarea = require('../models/Tarea');
const Usuario = require('../models/User');
const Subscription = require('../models/Subscription');
const { sendNotification } = require('../utils/push');
const { sendPush, sendEmail } = require('../controllers/notification.controller');

// Configuración de Agenda.js (5 min alcanza porque el único job recurrente corre cada 10 min; ahorra queries en Atlas M0)
const agenda = new Agenda({
  db: { address: config.mongoUri, collection: 'jobs' },
  processEvery: '5 minutes',
});

/** Fecha y minutos actuales en zona horaria Argentina (America/Argentina/Buenos_Aires, UTC-3). */
function getArgentinaNow() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const ymdHoy = `${parts.year}-${parts.month}-${parts.day}`;
  const minutesNow = Number(parts.hour) * 60 + Number(parts.minute);

  // Calcular mañana sumando 1 día al mediodía UTC de ymdHoy (evita edge cases DST)
  const tomorrowDate = new Date(`${ymdHoy}T12:00:00Z`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const ymdManana = tomorrowDate.toISOString().slice(0, 10);

  return { ymdHoy, ymdManana, minutesNow };
}

/** Parsea una franja tipo "09:00 - 12:00" o "9:00 a 12:00" → { startMin, endMin } o null. */
function parseFranjaHoraria(franja) {
  if (!franja || typeof franja !== 'string') return null;
  const matches = [...franja.matchAll(/(\d{1,2}):(\d{2})/g)];
  if (matches.length === 0) return null;
  const startMin = Number(matches[0][1]) * 60 + Number(matches[0][2]);
  const endMin =
    matches.length >= 2
      ? Number(matches[1][1]) * 60 + Number(matches[1][2])
      : startMin + 120; // si solo tiene hora de inicio, asumimos ventana de 2h
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin)) return null;
  return { startMin, endMin };
}

/** Envía una notificación Push únicamente a usuarios con rol admin o super_admin. */
async function sendPushToAdmins(payload) {
  try {
    const admins = await Usuario.find({
      rol: { $in: ['admin', 'super_admin'] },
      aprobado: true,
    })
      .select('_id')
      .lean();
    if (!admins.length) return;
    const adminIds = admins.map((a) => a._id);
    const subs = await Subscription.find({ user: { $in: adminIds } });
    if (!subs.length) return;

    await Promise.allSettled(subs.map((sub) => sendNotification(sub, payload)));
  } catch (err) {
    console.error('[agenda] Error enviando push a admins:', err.message);
  }
}

// Job: Recordatorio de tarea puntual
agenda.define('recordatorio-tarea', async (job) => {
  const { tareaId } = job.attrs.data;
  const tarea = await Tarea.findById(tareaId).populate('tecnicos');
  if (!tarea) return;
  const mensaje = `Recordatorio: La tarea "${tarea.titulo}" está programada para el ${tarea.fechaEjecucion}`;
  for (const tecnico of tarea.tecnicos) {
    await sendPush(tecnico._id, { title: 'Recordatorio de tarea', body: mensaje });
    await sendEmail(tecnico.email, 'Recordatorio de tarea', mensaje);
  }
});

// Job periódico: Alertas operativas SOLO para admin y super_admin
agenda.define('verificar-alertas-tareas', async () => {
  try {
    const { ymdHoy, ymdManana, minutesNow } = getArgentinaNow();

    // 1 y 2) Tareas de HOY en estado pendiente con técnico asignado: retraso de inicio / franja vencida
    const tareasHoy = await Tarea.find({
      fechaEjecucion: ymdHoy,
      estado: 'pendiente',
      tecnicos: { $exists: true, $ne: [] },
    })
      .populate('tecnicos', 'nombre')
      .select('numero titulo cliente franja_horaria tecnicos alertasEnviadas')
      .lean();

    for (const t of tareasHoy) {
      const franja = parseFranjaHoraria(t.franja_horaria);
      if (!franja) continue;

      const tecNombre = t.tecnicos?.[0]?.nombre || 'El técnico';
      const labelOrden = t.numero ? `#${t.numero}` : t.titulo || 'Sin número';

      // Alerta 2: venció la franja horaria y el técnico nunca inició la tarea
      if (minutesNow >= franja.endMin && !t.alertasEnviadas?.franjaVencidaAt) {
        await sendPushToAdmins({
          title: `No llegó en franja — Orden ${labelOrden}`,
          body: `${tecNombre} no inició la tarea de ${t.cliente || 'cliente'} (franja ${t.franja_horaria} vencida).`,
          url: `/tasks/${t._id}`,
        });
        await Tarea.updateOne(
          { _id: t._id },
          { $set: { 'alertasEnviadas.franjaVencidaAt': new Date() } }
        );
        continue;
      }

      // Alerta 1: pasaron >= 10 min desde el inicio de la franja y sigue pendiente
      if (
        minutesNow >= franja.startMin + 10 &&
        minutesNow < franja.endMin &&
        !t.alertasEnviadas?.retrasoInicioAt
      ) {
        await sendPushToAdmins({
          title: `Técnico retrasado — Orden ${labelOrden}`,
          body: `${tecNombre} todavía no inició la tarea de ${t.cliente || 'cliente'} (franja ${t.franja_horaria}).`,
          url: `/tasks/${t._id}`,
        });
        await Tarea.updateOne(
          { _id: t._id },
          { $set: { 'alertasEnviadas.retrasoInicioAt': new Date() } }
        );
      }
    }

    // 3) Tareas para MAÑANA (o HOY) sin técnico asignado
    const tareasSinTecnico = await Tarea.find({
      fechaEjecucion: { $in: [ymdHoy, ymdManana] },
      estado: 'pendiente',
      $or: [{ tecnicos: { $exists: false } }, { tecnicos: { $size: 0 } }],
      'alertasEnviadas.sinTecnico1DiaAt': null,
    })
      .select('numero titulo cliente fechaEjecucion franja_horaria')
      .lean();

    for (const t of tareasSinTecnico) {
      const labelOrden = t.numero ? `#${t.numero}` : t.titulo || 'Sin número';
      const cuando = t.fechaEjecucion === ymdHoy ? 'HOY' : `mañana (${t.fechaEjecucion})`;
      await sendPushToAdmins({
        title: `Tarea sin técnico asignado — Orden ${labelOrden}`,
        body: `La tarea de ${t.cliente || 'cliente'} es para ${cuando} y aún no tiene técnico asignado.`,
        url: `/tasks/${t._id}`,
      });
      await Tarea.updateOne(
        { _id: t._id },
        { $set: { 'alertasEnviadas.sinTecnico1DiaAt': new Date() } }
      );
    }
  } catch (err) {
    console.error('[agenda] Error en verificar-alertas-tareas:', err.message);
  }
});

agenda.startAgendaJobs = async () => {
  await agenda.start();
  await agenda.every('10 minutes', 'verificar-alertas-tareas');
};

module.exports = agenda;
