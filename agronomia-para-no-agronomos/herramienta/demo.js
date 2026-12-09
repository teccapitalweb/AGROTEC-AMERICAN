import { montarPlaneador } from "./planeador.js?v=planeador-1";

const root = document.querySelector("[data-planeador]");
const clock = document.querySelector("[data-reloj-demo]");
const timer = clock.querySelector("[data-tiempo-demo]");
const end = document.querySelector("[data-fin-demo]");
const key = "agrotec-planeador-demo-v1";
const duration = 180_000;
const integrated = new URLSearchParams(location.search).get("vista") === "integrada" && parent !== window;

if (integrated) {
  document.querySelector("[data-barra-demo]").hidden = true;
  document.body.classList.add("demo-cultivo--integrada");
  end.querySelector("[data-ir-inscripcion]").addEventListener("click", (event) => {
    event.preventDefault();
    parent.postMessage("agrotec-demo:inscripcion", location.origin);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") parent.postMessage("agrotec-demo:cerrar", location.origin);
  });
}

let expires = Date.now() + duration;
try {
  const previous = Number(localStorage.getItem(key));
  if (previous > 0 && previous <= expires) expires = previous;
  localStorage.setItem(key, String(expires));
} catch {
  // The trial can still run when browser storage is unavailable.
}

const interval = setInterval(tick, 250);
function tick() {
  const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
  if (seconds) {
    const remaining = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    if (timer.textContent !== remaining) timer.textContent = remaining;
    return;
  }
  clearInterval(interval);
  root.hidden = clock.hidden = true;
  end.hidden = false;
  if (root.contains(document.activeElement)) end.querySelector("h2").focus();
}

if (expires > Date.now()) {
  montarPlaneador(root, { demo: true });
  clock.hidden = false;
}
tick();
