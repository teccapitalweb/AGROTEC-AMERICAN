import { abrirGuardadoPlaneador } from "./guardado.js?v=1";

export async function cargarPlaneador(destino, cuenta, signal) {
  const url = new URL("./?v=planeador-2", import.meta.url);
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("No se pudo abrir el planeador");
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  const root = page.querySelector("[data-planeador]");
  signal.throwIfAborted();
  if (!root) throw new Error("El planeador no está disponible");
  montarPlaneador(root, { cuenta });
  destino.replaceChildren(root);
}

export function montarPlaneador(root, { demo = false, cuenta, alCalcular } = {}) {
  root.toggleAttribute("data-demo", demo);
  const form = root.querySelector("#datos");
  const inputs = [...form.querySelectorAll("input[name]")];
  const results = new Map([...root.querySelectorAll("[data-resultado]")].map(node => [node.dataset.resultado, node]));
  const status = root.querySelector("[data-estado]");
  const plot = root.querySelector("[data-parcela]");
  const distribution = root.querySelector("[data-distribucion]");
  const download = root.querySelector("[data-exportar]");
  const guardado = !demo && cuenta ? abrirGuardadoPlaneador(cuenta) : null;
  const number = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });
  const hectares = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 4 });
  const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
  const example = {
    largo: "20", ancho: "10", surco: "80", planta: "30",
    semilla: "2.5", preparacion: "250", insumos: "420", mano: "680",
    rendimiento: "1.4", precio: "32",
  };
  let showingExample = false;
  let revision = 0;

  function fill(values) {
    for (const input of inputs) {
      const value = values?.[input.name];
      input.value = typeof value === "string" ? value.slice(0, input.maxLength) : "";
    }
  }

  function mostrarPlan(plan) {
    fill(plan?.values ?? example);
    showingExample = !plan || plan.example === true;
  }

  function capturarPlan() {
    const values = Object.fromEntries(inputs.map(input => [input.name, input.value]));
    return { values, example: showingExample };
  }

  function readValue(input) {
    const value = input.value.trim();
    const normalized = value.replace(",", ".");
    const normalizedNumber = /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized) ? Number(normalized) : NaN;
    const valid = normalizedNumber >= Number(input.dataset.min) && normalizedNumber <= Number(input.dataset.max);
    const invalid = Boolean(value) && !valid;
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    return { value: valid ? normalizedNumber : null, invalid };
  }

  function capacity(meters, spacingInCentimeters) {
    if (meters === null || spacingInCentimeters === null) return null;
    const quotient = meters * 100 / spacingInCentimeters;
    return Math.floor(quotient + quotient * Number.EPSILON);
  }

  function output(key, value, format = number, unit = "") {
    results.get(key).value = value === null ? "—" : format.format(value) + unit;
  }

  function render() {
    const data = Object.fromEntries(inputs.map(input => [input.name, readValue(input)]));
    const invalid = (keys) => keys.some(key => data[key].invalid);
    const invalidLot = invalid(["largo", "ancho", "surco", "planta"]);
    const invalidBudget = invalid(["semilla", "preparacion", "insumos", "mano"]);
    const invalidHarvest = invalid(["rendimiento", "precio"]);
    root.querySelector("[data-error-lote]").hidden = !invalidLot;
    root.querySelector("[data-error-costos]").hidden = !invalidBudget;
    root.querySelector("[data-error-cosecha]").hidden = !invalidHarvest;

    const { largo, ancho, surco, planta, semilla, preparacion, insumos, mano, rendimiento, precio } =
      Object.fromEntries(Object.entries(data).map(([key, field]) => [key, field.value]));
    const area = largo === null || ancho === null ? null : largo * ancho;
    const rows = capacity(ancho, surco);
    const perRow = capacity(largo, planta);
    const plants = rows === null || perRow === null ? null : rows * perRow;
    const investment = plants === null || invalidBudget ? null : plants * (semilla ?? 0) +
      (preparacion ?? 0) + (insumos ?? 0) + (mano ?? 0);
    const harvest = plants === null || rendimiento === null ? null : plants * rendimiento;
    const revenue = harvest === null || precio === null ? null : harvest * precio;
    const balance = revenue === null || investment === null ? null : revenue - investment;

    output("area", area, number, " m²");
    output("plantas", plants);
    output("surcos", rows);
    output("porSurco", perRow);
    output("inversion", investment, money);
    output("costoPlanta", investment !== null && plants > 0 ? investment / plants : null, money);
    output("cosecha", harvest, number, " kg");
    output("costoKilo", investment !== null && harvest > 0 ? investment / harvest : null, money);
    output("ingreso", revenue, money);
    output("saldo", balance, money);
    results.get("saldo").toggleAttribute("data-perdida", balance !== null && balance < 0);
    download.disabled = demo || plants === null || invalidLot || invalidBudget || invalidHarvest;

    plot.toggleAttribute("data-vacia", !plants);
    if (plants > 0) {
      plot.style.setProperty("--lineas", Math.min(rows, 15));
      plot.style.setProperty("--largo", Math.max(1.1, Math.min(2.9, (largo / ancho) + 1)));
      const density = number.format(plants / area);
      const plotArea = area >= 100
        ? " · " + hectares.format(area / 10_000) + " ha de superficie útil"
        : "";
      distribution.textContent = density + " plantas/m²" + plotArea + ".";
    } else {
      distribution.textContent = plants === 0
        ? "Con estas medidas no cabe una planta con la separación indicada."
        : "Ingresa las medidas del lote y las dos separaciones.";
    }
    alCalcular?.({ plantas: results.get("plantas").value, inversion: results.get("inversion").value, largo, ancho, surco });
  }

  function estado(mensaje) {
    if (status.textContent !== mensaje) status.textContent = mensaje;
  }

  function agregarAccion(texto, accion) {
    const boton = root.ownerDocument.createElement("button");
    boton.type = "button";
    boton.textContent = texto;
    boton.hidden = true;
    boton.addEventListener("click", accion);
    status.before(boton);
    return boton;
  }

  function estadoDelGuardado(resultado, etiqueta) {
    if (resultado === "conflicto") return "Otra pestaña cambió el plan guardado. Tu borrador sigue en esta pestaña.";
    if (resultado === "ilegible") return "Hay datos guardados que el planeador no pudo leer. El borrador sigue en esta pestaña.";
    if (resultado === "no-disponible") return "El guardado del navegador no está disponible. Conserva esta pestaña para seguir con tu borrador.";
    return etiqueta || "Datos guardados en este navegador.";
  }

  const inicial = guardado?.cargar() ?? { estado: "nuevo", plan: null };
  const historico = guardado?.cargarHistorico();
  const botonReciente = guardado && agregarAccion("Cargar guardado reciente", () => {
    if (!window.confirm("¿Cargar el guardado más reciente? Esto reemplazará el borrador de esta pestaña.")) return;
    revision += 1;
    const actual = guardado.cargar();
    botonReciente.hidden = true;
    if (actual.estado === "nuevo" || actual.estado === "guardado") {
      mostrarPlan(actual.plan);
      if (botonHistorico) botonHistorico.hidden = actual.estado !== "nuevo";
      render();
    }
    estado(estadoDelGuardado(actual.estado, actual.plan ? "Guardado reciente cargado." : "Ejemplo cargado."));
  });
  const botonHistorico = historico && agregarAccion("Recuperar plan anterior", recuperarHistorico);

  if (botonHistorico) {
    botonHistorico.hidden = inicial.estado !== "nuevo";
    agregarAccion("Descargar datos anteriores", descargarHistorico).hidden = false;
  }

  async function recuperarHistorico() {
    if (!window.confirm("¿Recuperar en esta cuenta el plan anterior de este navegador? Elige esta opción si el plan es tuyo.")) return;
    const turno = ++revision;
    const resultado = await guardado.guardar(historico, { soloNuevo: true, activo: () => root.isConnected && turno === revision });
    if (turno !== revision || resultado === "cancelado") return;
    if (resultado === "guardado") {
      botonHistorico.hidden = true;
      mostrarPlan(historico);
      render();
    }
    botonReciente.hidden = resultado !== "conflicto";
    estado(estadoDelGuardado(resultado, "Plan anterior recuperado en esta cuenta."));
  }

  async function update(label) {
    render();
    if (!guardado) {
      estado(label || "Datos disponibles en esta pestaña.");
      return;
    }
    const turno = ++revision;
    const resultado = await guardado.guardar(capturarPlan(), { activo: () => turno === revision });
    if (!root.isConnected || turno !== revision || resultado === "cancelado") return;
    if (botonHistorico && resultado === "guardado") botonHistorico.hidden = true;
    botonReciente.hidden = resultado !== "conflicto";
    estado(estadoDelGuardado(resultado, label));
  }

  function autorizarReemplazo(pregunta) {
    return !guardado || showingExample || !inputs.some(input => input.value.trim()) || window.confirm(pregunta);
  }

  form.addEventListener("submit", event => event.preventDefault());
  form.addEventListener("input", () => {
    showingExample = false;
    update();
  });
  root.querySelector("[data-ejemplo]").addEventListener("click", () => {
    if (!autorizarReemplazo("¿Cargar el ejemplo? En el aula esta acción reemplaza los datos de tu plan.")) return;
    fill(example);
    showingExample = true;
    update("Ejemplo cargado.");
  });
  root.querySelector("[data-limpiar]").addEventListener("click", () => {
    if (!autorizarReemplazo("¿Limpiar tu plan? En el aula los campos vacíos se guardarán automáticamente.")) return;
    fill(null);
    showingExample = false;
    update("Campos limpios.");
    inputs[0].focus();
  });
  root.querySelector("[data-ver-resultados]").addEventListener("click", () => {
    root.querySelector("#resultados").focus();
  });
  const nombreCampo = input => input.labels[0].childNodes[0].textContent.trim();

  function descargarCsv(filas, archivo) {
    const csv = [["Concepto", "Valor"], ...filas].map(row => row.map(value =>
      '"' + String(value).replaceAll('"', '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = archivo;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function descargarHistorico() {
    if (!window.confirm("¿Descargar los datos anteriores de este navegador? Elige esta opción si el plan es tuyo.")) return;
    const campos = inputs.map(input => {
      const valor = historico.values[input.name] ?? "";
      return [nombreCampo(input), /^[\s]*[=+@-]/u.test(valor) || /^[\t\r\n]/u.test(valor) ? "'" + valor : valor];
    });
    descargarCsv(campos, "planeador-de-cultivo-anterior.csv");
  }

  download.addEventListener("click", () => {
    if (download.disabled) return;
    const fields = inputs.map(input => [nombreCampo(input), readValue(input).value ?? ""]);
    const totals = [...results.values()].map(output => [
      output.closest("dl > div").querySelector("dt").textContent, output.value,
    ]);
    descargarCsv([...fields, ...totals], "planeador-de-cultivo.csv");
  });

  mostrarPlan(inicial.plan);
  estado(estadoDelGuardado(inicial.estado, inicial.plan && !showingExample ? "Datos guardados en este navegador." : "Ejemplo cargado."));
  render();
}
