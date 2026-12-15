const CLAVE_HISTORICA = "agrotec-planeador-cultivo-v1";

function leerPlan(raw) {
  if (raw === null) return null;
  const plan = JSON.parse(raw);
  if (!plan?.values || typeof plan.values !== "object" || Array.isArray(plan.values) ||
      Object.values(plan.values).some(value => typeof value !== "string")) {
    throw new Error("No se pudo leer el plan guardado");
  }
  return plan;
}

async function conBloqueo(locks, clave, tarea) {
  if (!locks?.request) return tarea();
  let ejecutada = false;
  try {
    return await locks.request(clave, () => {
      ejecutada = true;
      return tarea();
    });
  } catch (error) {
    if (ejecutada) throw error;
    return tarea();
  }
}

export function abrirGuardadoPlaneador(cuenta, entorno = globalThis) {
  const clave = "agrotec-planeador-alumno-v1:" + cuenta;
  let referencia;

  function cargar() {
    let raw;
    try {
      raw = entorno.localStorage.getItem(clave);
    } catch {
      return { estado: "no-disponible", plan: null };
    }
    try {
      const plan = leerPlan(raw);
      referencia = raw;
      return { estado: plan ? "guardado" : "nuevo", plan };
    } catch {
      return { estado: "ilegible", plan: null };
    }
  }

  function cargarHistorico() {
    try {
      return leerPlan(entorno.localStorage.getItem(CLAVE_HISTORICA));
    } catch {
      return null;
    }
  }

  async function guardar(datos, { soloNuevo = false, activo = () => true } = {}) {
    try {
      return await conBloqueo(entorno.navigator?.locks, clave, () => {
        if (!activo()) return "cancelado";
        const almacen = entorno.localStorage;
        const raw = almacen.getItem(clave);
        if (referencia === undefined) return "ilegible";
        if (raw !== referencia || (soloNuevo && raw !== null)) return "conflicto";
        const anterior = leerPlan(raw);
        const siguiente = JSON.stringify({
          ...anterior,
          values: { ...anterior?.values, ...datos.values },
          example: datos.example,
        });
        if (siguiente !== raw) almacen.setItem(clave, siguiente);
        referencia = siguiente;
        return "guardado";
      });
    } catch {
      return "no-disponible";
    }
  }

  return { cargar, cargarHistorico, guardar };
}
