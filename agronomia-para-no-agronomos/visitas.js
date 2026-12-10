// Recorrido de cada visita a la página del curso, para el panel de cursos de Tec Capital: de dónde
// llegó, cuánto tiempo estuvo a la vista cada sección, si reprodujo el video y si abrió el pago.
// Cada aviso lleva los totales acumulados de la visita, así que un aviso perdido no la descompone.
(() => {
  "use strict";

  const ENDPOINT = "https://tec-capital-cursos.teccapitalweb.workers.dev/visit-events";
  const CURSO = "agronomia";
  const SLUG = "agronomia-para-no-agronomos";
  // Solo la página publicada avisa: una copia local o de prueba no registra visitas.
  if (!["agrotecamerican.com", "www.agrotecamerican.com"].includes(location.hostname)) return;
  if (!location.pathname.split("/").includes(SLUG)) return;

  const CLAVE_VISITANTE = "agrotec:cursos:visitante";
  const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
  const FUENTES = {
    fb: "facebook", facebook: "facebook", messenger: "facebook", meta: "facebook",
    ig: "instagram", instagram: "instagram", google: "google",
    whatsapp: "whatsapp", bing: "bing", tiktok: "tiktok",
    youtube: "youtube", email: "email", newsletter: "email",
  };
  const MEDIO_DE_ANUNCIO = /^(?:cpc|ppc|cpm|paid|paid[-_ ]?social|ads?|display|anuncios?)$/i;
  // Los nombres son los que el panel ya sabe mostrar.
  const SECCIONES = [
    ["inicio", "section.hero"],
    ["contenido", "section.course-focus, #resultados, #incluye"],
    ["confianza", "section.proof-strip"],
    ["instructor", "#ponente"],
    ["temario", "#temario"],
    ["certificado", "#certificado"],
    ["herramienta", "#herramienta"],
    ["oferta", "#inscripcion"],
    ["preguntas", "section.faq"],
  ];
  const VISITA_MAXIMA = 6 * 3600 * 1000;
  const PAUSA_MAXIMA = 60 * 1000;
  const ENTRE_AVISOS = 5000;

  // Canal de llegada y, cuando el enlace lo dice, el anuncio que trajo a la persona.
  function llegada() {
    const consulta = new URLSearchParams(location.search);
    const dato = (nombre) => (consulta.get(nombre) || "").trim();
    const fuente = dato("utm_source").toLowerCase();
    let canal = "direct";
    if (Object.hasOwn(FUENTES, fuente)) canal = FUENTES[fuente];
    else if (document.referrer) {
      try {
        const origen = new URL(document.referrer);
        const nombre = origen.hostname.match(/(?:^|\.)(facebook|instagram|google|whatsapp|bing|tiktok|youtube)\./i)?.[1];
        canal = origen.host === location.host ? "internal" : nombre ? FUENTES[nombre.toLowerCase()] :
          origen.hostname === "youtu.be" ? "youtube" : origen.hostname === "wa.me" ? "whatsapp" : "referral";
      } catch { canal = "unknown"; }
    }
    // Las apps de Facebook e Instagram a veces ocultan de dónde viene el clic, pero dejan su marca en el enlace.
    if (canal === "direct" && consulta.has("fbclid")) canal = "facebook";
    const campana = dato("utm_campaign").slice(0, 80);
    const anuncio = MEDIO_DE_ANUNCIO.test(dato("utm_medium")) || ["gclid", "ttclid", "msclkid"].some((c) => consulta.has(c)) ||
      (consulta.has("fbclid") && Boolean(campana || dato("utm_id") || dato("ad_id")));
    return { canal, anuncio, campana };
  }

  // Un identificador al azar que no dice quién es la persona: solo une sus visitas desde este navegador.
  function visitanteAnonimo() {
    const nuevo = crypto.randomUUID();
    try {
      const anterior = localStorage.getItem(CLAVE_VISITANTE);
      if (UUID.test(anterior)) return anterior;
      localStorage.setItem(CLAVE_VISITANTE, nuevo);
    } catch {}
    return nuevo;
  }

  function tipoDeEquipo() {
    const agente = navigator.userAgent || "";
    if (/iPad|Tablet|PlayBook|Silk/i.test(agente) || (/Android/i.test(agente) && !/Mobile/i.test(agente)) ||
        (/Macintosh/i.test(agente) && navigator.maxTouchPoints > 1)) return "tablet";
    return /Mobi|iPhone|iPod|Android/i.test(agente) ? "phone" : "desktop";
  }

  if (typeof crypto?.randomUUID !== "function") return;
  const sesion = crypto.randomUUID();
  const visitante = visitanteAnonimo();
  const equipo = tipoDeEquipo();
  const { canal, anuncio, campana } = llegada();
  const inicio = Date.now();
  const tiempos = {};
  const alturas = new Map();
  const nombres = new Map();
  const video = document.querySelector(".hero video");
  let marca = performance.now();
  let aLaVista = document.visibilityState === "visible";
  let videoActivo = false, enPago = false;
  let visible = 0, visto = 0, reproducciones = 0, primeraReproduccion = null, pagos = 0, primerPago = null;
  let ultimoAviso = -Infinity, ultimaFirma = "";

  const edad = () => Math.min(VISITA_MAXIMA, Math.max(0, Date.now() - inicio));

  function seccionALaVista() {
    let nombre = null, mayor = 0;
    for (const [elemento, alto] of alturas) if (alto > mayor) { mayor = alto; nombre = nombres.get(elemento); }
    return nombre;
  }

  // Reparte el tiempo transcurrido desde la última marca entre lo que estaba a la vista en ese tramo.
  // Se llama antes de cada cambio de estado, para que el tramo se cuente con el estado anterior.
  function acreditar() {
    const ahora = performance.now();
    const tramo = ahora - marca;
    marca = ahora;
    const contaba = aLaVista;
    aLaVista = document.visibilityState === "visible";
    // Un tramo muy largo es un equipo suspendido, no alguien mirando la página.
    if (!contaba || tramo <= 0 || tramo > PAUSA_MAXIMA) return;
    visible += tramo;
    const seccion = enPago ? "pago" : seccionALaVista();
    if (seccion) tiempos[seccion] = (tiempos[seccion] || 0) + tramo;
    if (videoActivo) visto += tramo;
  }

  function avisar(urgente = false) {
    if (Date.now() - inicio > VISITA_MAXIMA) return;
    const ahora = performance.now();
    if (!urgente && ahora - ultimoAviso < ENTRE_AVISOS) return;
    const tope = (valor) => Math.min(VISITA_MAXIMA, Math.round(valor));
    const sections = {};
    for (const [nombre, ms] of Object.entries(tiempos)) if (ms >= 1000) sections[nombre] = tope(ms);
    const datos = {
      course: CURSO, session: sesion, visitor: visitante, source: canal, paid: anuncio ? 1 : 0, campaign: campana,
      device: equipo, age: edad(), visible: tope(visible), sections,
      plays: Math.min(999, reproducciones), watched: tope(visto), playAt: primeraReproduccion,
      forms: Math.min(999, pagos), formAt: primerPago,
    };
    // Sin cambios en los totales no hay nada nuevo que contar.
    const firma = JSON.stringify([Math.floor(visible / 1000), Math.floor(visto / 1000), reproducciones, pagos, Object.keys(sections).length]);
    if (firma === ultimaFirma) return;
    ultimaFirma = firma;
    ultimoAviso = ahora;
    try {
      fetch(ENDPOINT, {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true,
        headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(datos),
      }).catch(() => {});
    } catch {}
  }

  if ("IntersectionObserver" in window) {
    const observador = new IntersectionObserver((entradas) => {
      acreditar();
      for (const entrada of entradas) alturas.set(entrada.target, entrada.isIntersecting ? entrada.intersectionRect.height : 0);
    }, { threshold: [0, .1, .25, .5, .75, 1] });
    for (const [nombre, selector] of SECCIONES) {
      for (const elemento of document.querySelectorAll(selector)) {
        nombres.set(elemento, nombre);
        // Medida de arranque: el observador avisa hasta que el navegador pinta y la visita ya está corriendo.
        const caja = elemento.getBoundingClientRect();
        alturas.set(elemento, Math.max(0, Math.min(caja.bottom, window.innerHeight) - Math.max(caja.top, 0)));
        observador.observe(elemento);
      }
    }
  }

  video?.addEventListener("play", () => {
    acreditar();
    videoActivo = true;
    reproducciones++;
    primeraReproduccion ??= edad();
    avisar(true);
  });
  for (const fin of ["pause", "ended"]) {
    video?.addEventListener(fin, () => { acreditar(); videoActivo = false; avisar(); });
  }
  document.addEventListener("visibilitychange", () => {
    acreditar();
    if (document.visibilityState === "hidden") avisar(true);
  });
  window.addEventListener("pagehide", () => { acreditar(); avisar(true); });
  setInterval(() => { acreditar(); avisar(); }, 15000);

  window.agVisita = {
    // El pago lleva el identificador anónimo para que la compra encuentre las visitas de quien la hizo.
    visitante: () => visitante,
    pagoAbierto() {
      acreditar();
      enPago = true;
      pagos++;
      primerPago ??= edad();
      avisar(true);
    },
    pagoCerrado() { acreditar(); enPago = false; avisar(); },
  };
  // El primer aviso registra la visita aunque la persona se vaya enseguida.
  avisar(true);
})();
