/**
 * Plugin Mongoose de borrado lógico / archivado.
 * Oculta automáticamente documentos con `archivada: true` en find*, countDocuments y aggregate,
 * salvo que se pase la opción `{ includeArchived: true }` o se filtre explícitamente por `archivada`.
 */
function hasExplicitArchivadaFilter(cond) {
  if (!cond || typeof cond !== 'object') return false;
  if (Object.prototype.hasOwnProperty.call(cond, 'archivada')) return true;
  if (Array.isArray(cond.$and) && cond.$and.some(hasExplicitArchivadaFilter)) return true;
  if (Array.isArray(cond.$or) && cond.$or.some(hasExplicitArchivadaFilter)) return true;
  return false;
}

function softArchivePlugin(schema) {
  schema.add({
    archivada: { type: Boolean, default: false, index: true },
    archivadaAt: { type: Date, default: null },
    archivadaMotivo: { type: String, default: '' },
  });

  const applyQueryFilter = function (next) {
    const opts = typeof this.getOptions === 'function' ? this.getOptions() : {};
    if (opts && opts.includeArchived) return next();

    const filter = typeof this.getFilter === 'function' ? this.getFilter() : {};
    if (hasExplicitArchivadaFilter(filter)) return next();

    this.where({ archivada: { $ne: true } });
    return next();
  };

  schema.pre(/^find/, applyQueryFilter);
  schema.pre('countDocuments', applyQueryFilter);

  schema.pre('aggregate', function (next) {
    const opts = this.options || {};
    if (opts.includeArchived) return next();

    const pipeline = this.pipeline();
    const first = pipeline[0];
    if (first && first.$match && hasExplicitArchivadaFilter(first.$match)) {
      return next();
    }

    // Si la primera etapa es $geoNear, $match debe ir inmediatamente después
    if (first && first.$geoNear) {
      pipeline.splice(1, 0, { $match: { archivada: { $ne: true } } });
    } else {
      pipeline.unshift({ $match: { archivada: { $ne: true } } });
    }
    return next();
  });
}

module.exports = softArchivePlugin;
