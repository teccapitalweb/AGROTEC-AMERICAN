(() => {
  "use strict";

  // Oferta del curso de regalo, con la misma regla que Gallinas de Postura y Embutidos en Visión Pecuaria:
  // la hora empieza la primera vez que este navegador ve la oferta, no se renueva, y el servidor solo
  // otorga el curso si Stripe confirma el pago antes de que termine.
  const config = window.AGROTEC_COURSE_CONFIG?.checkout;
  const caja = document.querySelector("[data-ag-regalo]");
  const cinta = document.querySelector("[data-ag-gano]");
  const aceptar = caja?.querySelector("[data-ag-regalo-aceptar]");
  if (!config?.enabled || !config.apiBase || !caja || !cinta || !aceptar || typeof crypto?.randomUUID !== "function") return;

  const API = config.apiBase.replace(/\/$/, "") + "/regalo/apartar";
  const REGALO = "tomatillo";
  const raiz = document.documentElement;
  const pago = document.querySelector("[data-pay-modal]");
  const promesas = document.querySelectorAll("[data-ag-regalo-promesa]");
  const relojes = document.querySelectorAll("[data-ag-regalo-reloj]");
  const claveNavegador = "agrotec:regalo:navegador";
  const claveReclamo = "agrotec:regalo:" + REGALO;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const sinMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let navegadorId;
  let reserva = null;
  let rechazo = false;
  let reclamo = leerReclamo();
  let consultandoReserva = null;
  let listo = false;
  let intentoHecho = false;
  let ventanaMostrada = false;
  let tic = null;
  let desborde = "";
  let focoAnterior = null;
  let cubiertos = [];

  function leer(clave) { try { return localStorage.getItem(clave); } catch { return null; } }
  function escribir(clave, valor) { try { localStorage.setItem(clave, valor); } catch { /* La oferta sigue en esta visita. */ } }

  function leerReclamo() {
    try {
      const dato = JSON.parse(leer(claveReclamo));
      return dato && UUID.test(dato.navegadorId) && typeof dato.token === "string" && dato.token &&
        Number.isFinite(dato.venceEn) && Number.isFinite(dato.desfase) ? dato : null;
    } catch { return null; }
  }

  // Un identificador al azar que solo sirve para respetar la hora de la oferta en este navegador.
  function idNavegador() {
    if (navegadorId) return navegadorId;
    const guardado = leer(claveNavegador);
    navegadorId = reclamo?.navegadorId || (UUID.test(guardado) ? guardado : crypto.randomUUID());
    escribir(claveNavegador, navegadorId);
    return navegadorId;
  }

  // Mientras el pago está abierto, o hay otra ventana del curso encima, la oferta espera.
  function enLanding() {
    return (!pago || pago.hidden) && !document.querySelector("dialog[open]");
  }

  // El tiempo restante se calcula con el reloj del servidor y con un reloj que no cambia si se mueve la hora del equipo.
  function restante(dato) {
    if (!dato) return 0;
    const porReloj = dato.venceEn - Date.now() - dato.desfase;
    const porTiempo = dato.limiteMonotono === undefined ? porReloj : dato.limiteMonotono - performance.now();
    return Math.max(0, Math.min(porReloj, porTiempo));
  }

  async function apartar(id, reclamar = false) {
    const controlador = new AbortController();
    const limite = setTimeout(() => controlador.abort(), 4500);
    const desde = performance.now();
    try {
      const respuesta = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        credentials: "omit",
        body: JSON.stringify({ navegadorId: id, ...(reclamar ? { reclamar } : {}) }),
        signal: controlador.signal,
      });
      if (id !== navegadorId) return null;
      if (!respuesta.ok) {
        rechazo = respuesta.status >= 400 && respuesta.status < 500 && respuesta.status !== 408 && respuesta.status !== 429;
        return null;
      }
      const dato = await respuesta.json();
      const venceEn = Date.parse(dato.venceEn);
      const ahora = Date.parse(dato.ahora);
      if (dato.cursoRegaloSlug !== REGALO || typeof dato.token !== "string" || !dato.token ||
          !Number.isFinite(venceEn) || !Number.isFinite(ahora) || id !== navegadorId) return null;
      rechazo = false;
      return {
        token: dato.token, navegadorId: id, venceEn, reclamada: dato.reclamada === true,
        desfase: ahora + performance.now() - desde - Date.now(),
        limiteMonotono: desde + venceEn - ahora,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(limite);
    }
  }

  function guardarReclamo() {
    const { token, navegadorId: id, venceEn, desfase } = reserva;
    reclamo = { token, navegadorId: id, venceEn, desfase };
    escribir(claveReclamo, JSON.stringify(reclamo));
  }

  function ajustarAltura() {
    raiz.style.setProperty("--ag-gano-h", cinta.offsetHeight + "px");
  }

  function cerrar() {
    if (caja.hidden) return;
    caja.hidden = true;
    for (const elemento of cubiertos) elemento.inert = false;
    cubiertos = [];
    if (raiz.style.overflow === "hidden") raiz.style.overflow = desborde;
    if (enLanding()) focoAnterior?.focus?.({ preventScroll: true });
  }

  function pintar() {
    const ms = restante(reserva);
    const reclamado = ms > 0 && reclamo?.navegadorId === reserva?.navegadorId;
    const viendoLanding = enLanding();
    const mostrar = ms > 0 && viendoLanding && (reclamado || (ventanaMostrada && caja.hidden));
    const cambioCinta = cinta.hidden === mostrar;
    cinta.hidden = !mostrar;
    raiz.classList.toggle("ag-regalo-activo", mostrar);
    for (const promesa of promesas) promesa.hidden = !mostrar;
    if (!ms || !viendoLanding || reclamado) cerrar();
    clearTimeout(tic);
    tic = null;
    if (!ms) return;
    const total = Math.ceil(ms / 1000);
    const reloj = String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
    for (const nodo of relojes) nodo.textContent = reloj;
    if (mostrar && cambioCinta) ajustarAltura();
    tic = setTimeout(pintar, Math.min(1000, ms));
  }

  async function presentar() {
    if (!listo || !enLanding() || document.visibilityState === "hidden") return;
    if (!intentoHecho) {
      const id = idNavegador();
      intentoHecho = true;
      consultandoReserva = apartar(id);
      const nueva = await consultandoReserva;
      if (id !== navegadorId) return;
      reserva = nueva;
      if (reserva && (reserva.reclamada || reclamo?.navegadorId === navegadorId)) guardarReclamo();
      pintar();
    }
    if (ventanaMostrada || !restante(reserva) || reclamo || !enLanding() || document.visibilityState === "hidden") return;
    ventanaMostrada = true;
    focoAnterior = document.activeElement;
    desborde = raiz.style.overflow;
    // Lo que queda detrás de la oferta no se alcanza con el teclado ni con un lector de pantalla.
    cubiertos = [...document.querySelectorAll("body > .skip-link, body > header, body > main, body > footer, body > .mobile-buy")]
      .filter((elemento) => !elemento.inert);
    for (const elemento of cubiertos) elemento.inert = true;
    caja.hidden = false;
    raiz.style.overflow = "hidden";
    pintar();
    aceptar.focus({ preventScroll: true });
  }

  function confeti() {
    try {
      if (sinMovimiento() || document.querySelector("[data-ag-confeti]")) return;
      const lienzo = document.createElement("canvas");
      lienzo.dataset.agConfeti = "";
      lienzo.setAttribute("aria-hidden", "true");
      lienzo.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483646";
      document.body.append(lienzo);
      const dibujo = lienzo.getContext("2d");
      const densidad = Math.min(window.devicePixelRatio || 1, 2);
      lienzo.width = innerWidth * densidad;
      lienzo.height = innerHeight * densidad;
      const colores = ["#d2e85b", "#087a39", "#168342", "#ffffff", "#f97316", "#fde68a"];
      const piezas = Array.from({ length: 150 }, (_, i) => ({
        x: Math.random() * lienzo.width,
        y: -Math.random() * lienzo.height * 0.7,
        vx: (Math.random() - 0.5) * 5 * densidad,
        vy: (2 + Math.random() * 4) * densidad,
        w: (6 + Math.random() * 6) * densidad,
        h: (5 + Math.random() * 6) * densidad,
        r: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 0.3,
        c: colores[i % colores.length],
      }));
      const inicio = performance.now();
      const cuadro = (momento) => {
        const avance = (momento - inicio) / 4500;
        dibujo.clearRect(0, 0, lienzo.width, lienzo.height);
        dibujo.globalAlpha = avance > 0.75 ? Math.max(0, 1 - (avance - 0.75) * 4) : 1;
        for (const p of piezas) {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.03 * densidad;
          p.r += p.vr;
          dibujo.save();
          dibujo.translate(p.x, p.y);
          dibujo.rotate(p.r);
          dibujo.fillStyle = p.c;
          dibujo.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          dibujo.restore();
        }
        if (avance < 1) requestAnimationFrame(cuadro);
        else lienzo.remove();
      };
      requestAnimationFrame(cuadro);
    } catch {
      // El confeti es un adorno: nunca detiene la oferta.
    }
  }

  function sincronizar() {
    pintar();
    void presentar();
  }

  caja.addEventListener("click", (evento) => {
    if (evento.target === caja || evento.target.closest("[data-ag-regalo-cerrar]")) {
      cerrar();
      pintar();
    }
  });
  aceptar.addEventListener("click", () => {
    if (caja.hidden || !restante(reserva) || !enLanding()) return pintar();
    guardarReclamo();
    void apartar(reclamo.navegadorId, true);
    pintar();
    confeti();
    window.scrollTo({ top: 0, behavior: sinMovimiento() ? "auto" : "smooth" });
  });
  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape" && !caja.hidden) {
      cerrar();
      pintar();
    }
  });
  if (pago) new MutationObserver(sincronizar).observe(pago, { attributes: true, attributeFilter: ["hidden"] });
  for (const ventana of document.querySelectorAll("dialog")) ventana.addEventListener("close", sincronizar);
  document.addEventListener("visibilitychange", sincronizar);
  window.addEventListener("pageshow", sincronizar);
  window.addEventListener("online", () => {
    if (!reserva && !rechazo) intentoHecho = false;
    sincronizar();
  });
  // Si la oferta se acepta en otra pestaña, esta muestra la misma cuenta regresiva.
  window.addEventListener("storage", (evento) => {
    if (evento.key !== claveReclamo) return;
    reclamo = leerReclamo();
    if (reclamo && reclamo.navegadorId !== navegadorId) {
      navegadorId = reclamo.navegadorId;
      reserva = null;
      consultandoReserva = null;
      intentoHecho = false;
    }
    sincronizar();
  });
  window.addEventListener("resize", () => { if (!cinta.hidden) ajustarAltura(); });

  window.agRegalo = {
    sincronizar,
    // El pago lleva la oferta mientras su hora sigue abierta; el servidor decide si se gana el curso.
    async datosCheckout() {
      const id = idNavegador();
      const dato = reserva || await consultandoReserva || reclamo;
      return { navegadorId: id, ...(dato?.navegadorId === id && restante(dato) > 0 ? { reservaRegalo: dato.token } : {}) };
    },
  };
  setTimeout(() => { listo = true; void presentar(); }, 1500);
})();
