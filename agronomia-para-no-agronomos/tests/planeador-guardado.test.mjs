import assert from "node:assert/strict";
import test from "node:test";

import { abrirGuardadoPlaneador } from "../herramienta/guardado.js";

const historico = "agrotec-planeador-cultivo-v1";
const claveAlumno = "agrotec-planeador-alumno-v1:alumno-prueba";
const ejemploGuardado = {
  values: {
    largo: "24,25", ancho: "11", surco: "75", planta: "35",
    semilla: "1.85", preparacion: "450", insumos: "285", mano: "0",
    rendimiento: "1,55", precio: "42",
  },
  example: false,
};

function preparar(entradas = [], locks) {
  const datos = new Map(entradas);
  const entorno = {
    navigator: { locks },
    localStorage: {
      getItem: clave => datos.get(clave) ?? null,
      setItem: (clave, valor) => datos.set(clave, valor),
    },
  };
  return { datos, entorno, abrir: () => abrirGuardadoPlaneador("alumno-prueba", entorno) };
}

test("el aula restaura el guardado anterior con la clave Firebase y sin reescribirlo", async () => {
  const anterior = { ...ejemploGuardado, etiqueta: "plan anterior", values: { ...ejemploGuardado.values, extra: "conservar" } };
  const raw = JSON.stringify(anterior, null, 2);
  const { datos, entorno, abrir } = preparar([[claveAlumno, raw]]);
  const version = abrir();
  assert.deepEqual(version.cargar(), { estado: "guardado", plan: anterior });
  assert.equal(datos.get(claveAlumno), raw);
  assert.deepEqual(abrirGuardadoPlaneador("otra-cuenta", entorno).cargar(), { estado: "nuevo", plan: null });

  assert.equal(await version.guardar({ values: { largo: "31" }, example: false }), "guardado");
  assert.deepEqual(JSON.parse(datos.get(claveAlumno)), { ...anterior, values: { ...anterior.values, largo: "31" } });
});

test("el plan de la versión pública se recupera explícitamente y la copia anterior queda disponible", async () => {
  const raw = JSON.stringify(ejemploGuardado);
  const { datos, abrir } = preparar([[historico, raw]]);
  const herramienta = abrir();
  assert.deepEqual(herramienta.cargar(), { estado: "nuevo", plan: null });
  assert.deepEqual(herramienta.cargarHistorico(), ejemploGuardado);
  assert.equal(datos.has(claveAlumno), false);

  assert.equal(await herramienta.guardar(herramienta.cargarHistorico(), { soloNuevo: true }), "guardado");
  assert.deepEqual(JSON.parse(datos.get(claveAlumno)), ejemploGuardado);
  assert.equal(datos.get(historico), raw);
  assert.equal(await herramienta.guardar({ values: { largo: "32" }, example: false }, { soloNuevo: true }), "conflicto");
  assert.equal(datos.get(claveAlumno), raw);
});

test("una copia abierta antes de un guardado no puede reemplazar el plan reciente sin Web Locks", async () => {
  const { datos, abrir } = preparar([[claveAlumno, JSON.stringify(ejemploGuardado)]]);
  const otraPestana = abrir();
  const primera = abrir();
  otraPestana.cargar();
  primera.cargar();

  assert.equal(await primera.guardar({ values: { largo: "41" }, example: false }), "guardado");
  assert.equal(await otraPestana.guardar({ values: { largo: "20" }, example: true }), "conflicto");
  assert.equal(JSON.parse(datos.get(claveAlumno)).values.largo, "41");
  assert.equal(otraPestana.cargar().plan.values.largo, "41");
  assert.equal(await otraPestana.guardar({ values: { largo: "43" }, example: false }), "guardado");
});

test("un guardado concurrente queda protegido cuando el navegador concede el bloqueo", async () => {
  let cola = Promise.resolve();
  const locks = {
    request(clave, operacion) {
      assert.equal(clave, claveAlumno);
      const resultado = cola.then(operacion);
      cola = resultado.catch(() => {});
      return resultado;
    },
  };
  const { datos, abrir } = preparar([], locks);
  const primera = abrir();
  const otraPestana = abrir();
  primera.cargar();
  otraPestana.cargar();
  const [guardado, rechazado] = await Promise.all([
    primera.guardar(ejemploGuardado),
    otraPestana.guardar({ values: { largo: "20" }, example: true }),
  ]);
  assert.equal(guardado, "guardado");
  assert.equal(rechazado, "conflicto");
  assert.deepEqual(JSON.parse(datos.get(claveAlumno)), ejemploGuardado);
});

test("los datos ilegibles siguen intactos aunque se intente guardar otro plan", async () => {
  for (const raw of ["{", "null", '{"values":[]}', '{"values":{"largo":35}}']) {
    const { datos, abrir } = preparar([[claveAlumno, raw]]);
    const herramienta = abrir();
    assert.deepEqual(herramienta.cargar(), { estado: "ilegible", plan: null });
    assert.equal(await herramienta.guardar(ejemploGuardado), "ilegible");
    assert.equal(datos.get(claveAlumno), raw);
  }
});
