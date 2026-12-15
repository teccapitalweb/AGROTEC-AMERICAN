import { montarPlaneador } from "./planeador.js?v=planeador-2";

const root = document.querySelector("[data-planeador]");
const clock = document.querySelector("[data-reloj-demo]");
const timer = clock.querySelector("[data-tiempo-demo]");
const preview = document.querySelector("[data-escenario]");
const dimensions = preview.querySelector("[data-medidas-demo]");
const plantCount = preview.querySelector("[data-plantas-demo]");
const investment = preview.querySelector("[data-inversion-demo]");
const spacingOptions = [...preview.querySelectorAll("[data-separacion]")];
const end = document.querySelector("[data-fin-demo]");
const key = "agrotec-planeador-demo-v1";
const duration = 180_000;
const number = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });
const integrated = new URLSearchParams(location.search).get("vista") === "integrada" && parent !== window;
let mounted = false;
let interval;

if (integrated) {
  document.querySelector("[data-barra-demo]").hidden = true;
  document.body.classList.add("demo-cultivo--integrada");
  for (const link of document.querySelectorAll("[data-ir-inscripcion]")) {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      parent.postMessage("agrotec-demo:inscripcion", location.origin);
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") parent.postMessage("agrotec-demo:cerrar", location.origin);
  });
}

function updatePreview({ plantas, inversion, largo, ancho, surco }) {
  if (plantCount.textContent !== plantas) plantCount.textContent = plantas;
  if (investment.textContent !== inversion) investment.textContent = inversion;
  const label = largo === null || ancho === null
    ? "Completa las medidas de tu lote"
    : "Lote de " + number.format(largo) + " × " + number.format(ancho) + " m";
  if (dimensions.textContent !== label) dimensions.textContent = label;
  for (const button of spacingOptions) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.separacion) === surco));
  }
}

for (const button of spacingOptions) {
  button.addEventListener("click", () => {
    const input = root.querySelector("#surco");
    input.value = button.dataset.separacion;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

preview.querySelector("[data-editar-lote]").addEventListener("click", () => {
  const title = root.querySelector("#titulo-lote");
  title.focus({ preventScroll: true });
  title.scrollIntoView({ block: "start" });
});

let expires = Date.now() + duration;
try {
  const previous = Number(localStorage.getItem(key));
  if (previous > 0 && previous <= expires) expires = previous;
} catch {
  // The trial can still run when browser storage is unavailable.
}

function tick() {
  const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
  if (seconds) {
    const remaining = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    if (timer.textContent !== remaining) timer.textContent = remaining;
    return;
  }

  clearInterval(interval);
  const focused = root.contains(document.activeElement) || preview.contains(document.activeElement);
  root.hidden = clock.hidden = preview.hidden = true;
  end.hidden = false;
  if (focused) end.querySelector("h2").focus();
}

function startTrial() {
  try {
    localStorage.setItem(key, String(expires));
  } catch {
    // The timer can continue in this tab.
  }
  if (!mounted) {
    montarPlaneador(root, { demo: true, alCalcular: updatePreview });
    mounted = true;
  }
  end.hidden = true;
  root.hidden = clock.hidden = preview.hidden = false;
  interval = setInterval(tick, 500);
  tick();
}

end.querySelector("[data-reiniciar-demo]").addEventListener("click", () => {
  expires = Date.now() + duration;
  startTrial();
  preview.querySelector("h2").focus();
});

if (expires > Date.now()) startTrial();
else tick();
