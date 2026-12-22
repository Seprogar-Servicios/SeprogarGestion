const Especialidad = require('../models/Especialidad');
const Proveedor = require('../models/Proveedor');

const TTL_MS = 60 * 1000; // 60 segundos

const cache = {
  especialidades: { map: null, expiresAt: 0, inflight: null },
  proveedores: { map: null, expiresAt: 0, inflight: null },
};

async function loadMap(key, Model) {
  const entry = cache[key];
  const now = Date.now();
  if (entry.map && now < entry.expiresAt) {
    return entry.map;
  }
  if (entry.inflight) {
    return entry.inflight;
  }
  entry.inflight = Model.find({})
    .select('_id nombre')
    .lean()
    .then((docs) => {
      const map = new Map();
      for (const doc of docs) {
        map.set(String(doc._id), { _id: doc._id, nombre: doc.nombre });
      }
      entry.map = map;
      entry.expiresAt = Date.now() + TTL_MS;
      entry.inflight = null;
      return map;
    })
    .catch((err) => {
      entry.inflight = null;
      throw err;
    });
  return entry.inflight;
}

function getEspecialidadesMap() {
  return loadMap('especialidades', Especialidad);
}

function getProveedoresMap() {
  return loadMap('proveedores', Proveedor);
}

function invalidateCatalogCache(key) {
  if (!key || key === 'especialidades') {
    cache.especialidades.map = null;
    cache.especialidades.expiresAt = 0;
  }
  if (!key || key === 'proveedores') {
    cache.proveedores.map = null;
    cache.proveedores.expiresAt = 0;
  }
}

module.exports = {
  getEspecialidadesMap,
  getProveedoresMap,
  invalidateCatalogCache,
};
