(() => {
  "use strict";

  const form = document.getElementById("datos");
  const inputs = [...form.querySelectorAll("input[name]")];
  const results = new Map([...document.querySelectorAll("[data-resultado]")].map(node => [node.dataset.resultado, node]));
  const status = document.querySelector("[data-estado]");
  const plot = document.querySelector("[data-parcela]");
  const distribution = document.querySelector("[data-distribucion]");
  const storageKey = "agrotec-planeador-cultivo-v1";
  const number = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });
  const hectares = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 4 });
  const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
  const example = {
    largo: "20", ancho: "10", surco: "80", planta: "30",
    semilla: "2.5", preparacion: "250", insumos: "420", mano: "680",
    rendimiento: "1.4", precio: "32",
  };
  let showingExample = false;

  function fill(values) {
    for (const input of inputs) {
      const value = values?.[input.name];
      input.value = typeof value === "string" ? value.slice(0, input.maxLength) : "";
    }
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.values && typeof saved.values === "object") {
        fill(saved.values);
        showingExample = saved.example === true;
        return showingExample ? "Ejemplo cargado." : "Datos guardados en este navegador.";
      }
    } catch {
      // Unavailable storage does not affect the calculation.
    }

    fill(example);
    showingExample = true;
    return "Ejemplo cargado.";
  }

  function save() {
    try {
      const values = Object.fromEntries(inputs.map(input => [input.name, input.value]));
      localStorage.setItem(storageKey, JSON.stringify({ values, example: showingExample }));
      return true;
    } catch {
      return false;
    }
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
    document.querySelector("[data-error-lote]").hidden = !invalidLot;
    document.querySelector("[data-error-costos]").hidden = !invalidBudget;
    document.querySelector("[data-error-cosecha]").hidden = !invalidHarvest;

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
    output("ingreso", revenue, money);
    output("saldo", balance, money);
    results.get("saldo").toggleAttribute("data-perdida", balance !== null && balance < 0);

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
  }

  function update(label) {
    const saved = save();
    render();
    const message = label || (saved ? "Datos guardados en este navegador." : "Datos disponibles en esta pestaña.");
    if (status.textContent !== message) status.textContent = message;
  }

  form.addEventListener("submit", event => event.preventDefault());
  form.addEventListener("input", () => {
    showingExample = false;
    update();
  });
  document.querySelector("[data-ejemplo]").addEventListener("click", () => {
    fill(example);
    showingExample = true;
    update("Ejemplo cargado.");
  });
  document.querySelector("[data-limpiar]").addEventListener("click", () => {
    fill(null);
    showingExample = false;
    update("Campos limpios.");
    inputs[0].focus();
  });

  status.textContent = restore();
  render();
})();
