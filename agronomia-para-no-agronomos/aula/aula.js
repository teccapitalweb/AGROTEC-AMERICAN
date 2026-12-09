import { prepararCuenta } from './cuenta.js?v=contenido-1';
import { iniciarRegreso } from './pago.js?v=1';

const api = 'https://api.agrotecamerican.com/agronomia/';
const pdfBase = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';
const vistas = [...document.querySelectorAll('[data-vista]')];
const menu = document.querySelector('.menu');
const curso = document.getElementById('curso');
const seccionesCurso = new Set(['clases', 'materiales', 'certificado']);
const vistasConSesion = new Set(['cuenta', 'clases', 'materiales', 'herramienta']);
const vistasRecursos = [...document.querySelectorAll('[data-recursos]')];
const visor = document.querySelector('[data-visor]');
const visorTitulo = visor.querySelector('[data-visor-titulo]');
const visorMensaje = visor.querySelector('[data-visor-mensaje]');
const visorLienzo = visor.querySelector('[data-visor-lienzo]');
const visorDescarga = visor.querySelector('[data-visor-descargar]');
const paginas = visor.querySelector('[data-visor-pdf]');
const paginaActual = visor.querySelector('[data-pagina-actual]');
const paginaAnterior = paginas.querySelector('[data-pagina="-1"]');
const paginaSiguiente = paginas.querySelector('[data-pagina="1"]');
const accesoPlaneador = document.querySelector('[data-planeador-acceso]');
const mensajePlaneador = accesoPlaneador.querySelector('[data-planeador-mensaje]');
const entradaPlaneador = accesoPlaneador.querySelector('[data-planeador-entrada]');
const reintentarPlaneador = accesoPlaneador.querySelector('[data-planeador-reintentar]');
const destinoPlaneador = document.querySelector('[data-planeador-destino]');

let vistaActiva = 'inicio';
let cuentaIniciada = false;
let sesion = null;
let usuarioCuenta = null;
let usuarioPago = null;
let consulta = null;
let recurso = null;
let accesoConfirmado = null;
let cargaPlaneador = null;

async function solicitar(usuario, ruta, signal) {
  const token = await usuario.getIdToken();
  return fetch(api + ruta, {
    cache: 'no-store',
    credentials: 'omit',
    headers: { Authorization: 'Bearer ' + token },
    signal,
  });
}

function pintarRecursos(vista, { mensaje = '', entrar = false, reintentar = false, elementos = [] } = {}) {
  const estado = vista.querySelector('[data-estado]');
  const lista = vista.querySelector('[data-lista]');
  const tipo = vista.dataset.recursos;
  estado.textContent = mensaje;
  estado.hidden = !mensaje;
  vista.querySelector('[data-entrar]').hidden = !entrar;
  vista.querySelector('[data-reintentar]').hidden = !reintentar;
  lista.hidden = !elementos.length;
  lista.replaceChildren(...elementos.map((item) => {
    const li = document.createElement('li');
    const boton = document.createElement('button');
    const datos = document.createElement('span');
    const titulo = document.createElement('strong');
    const detalle = document.createElement('small');
    const accion = document.createElement('span');
    boton.className = 'recursos__boton';
    boton.type = 'button';
    titulo.textContent = item.titulo;
    if (tipo === 'materiales') {
      detalle.textContent = String(item.formato || 'Archivo').toUpperCase();
    } else if (Number.isFinite(item.duracion) && item.duracion > 0) {
      const minutos = Math.max(1, Math.round(item.duracion / 60));
      const horas = Math.floor(minutos / 60);
      detalle.textContent = horas ? horas + ' h ' + (minutos % 60) + ' min' : minutos + ' min';
    } else {
      detalle.textContent = typeof item.duracion === 'string' ? item.duracion : '';
    }
    detalle.hidden = !detalle.textContent;
    accion.className = 'recursos__abrir';
    accion.textContent = tipo === 'clases' ? 'Reproducir' : 'Abrir';
    datos.append(titulo, detalle);
    boton.append(datos, accion);
    boton.addEventListener('click', () => void abrirRecurso(tipo, item));
    li.append(boton);
    return li;
  }));
}

function mostrarAccesoPlaneador(mensaje, { entrar = false, reintentar = false } = {}) {
  mensajePlaneador.textContent = mensaje;
  accesoPlaneador.hidden = false;
  entradaPlaneador.hidden = !entrar;
  reintentarPlaneador.hidden = !reintentar;
  destinoPlaneador.hidden = true;
}

async function abrirPlaneador() {
  if (vistaActiva !== 'herramienta' || !accesoConfirmado || cargaPlaneador || destinoPlaneador.firstElementChild) return;
  const control = new AbortController();
  cargaPlaneador = control;
  const limite = setTimeout(() => control.abort(), 12000);
  mostrarAccesoPlaneador('Cargando el planeador…');
  try {
    const { cargarPlaneador } = await import('../herramienta/planeador.js?v=planeador-1');
    await cargarPlaneador(destinoPlaneador, accesoConfirmado.uid, control.signal);
    if (cargaPlaneador !== control) return;
    accesoPlaneador.hidden = true;
    destinoPlaneador.hidden = false;
  } catch {
    if (cargaPlaneador === control) {
      mostrarAccesoPlaneador('No pudimos abrir el planeador. Intenta nuevamente.', { reintentar: true });
    }
  } finally {
    clearTimeout(limite);
    if (cargaPlaneador === control) cargaPlaneador = null;
  }
}

reintentarPlaneador.addEventListener('click', () => {
  if (accesoConfirmado) void abrirPlaneador();
  else void actualizarContenido(sesion);
});

export async function actualizarContenido(usuario) {
  if (sesion !== usuario) {
    cerrarVisor();
    accesoConfirmado = null;
    cargaPlaneador?.abort();
    cargaPlaneador = null;
    destinoPlaneador.replaceChildren();
  }
  sesion = usuario;
  consulta?.abort();
  consulta = null;

  if (!usuario || usuario.emailVerified === false) {
    mostrarAccesoPlaneador(usuario ? 'Verifica tu correo en Mi cuenta para acceder al planeador.' :
      'Inicia sesión con el correo que usaste al comprar el curso.', { entrar: true });
    for (const vista of vistasRecursos) {
      const mensaje = usuario ? 'Verifica tu correo en Cuenta para abrir los recursos.' :
        'Inicia sesión con el correo de tu inscripción para abrir los recursos.';
      pintarRecursos(vista, { mensaje, entrar: true });
    }
    return;
  }

  const control = new AbortController();
  consulta = control;
  const limite = setTimeout(() => control.abort(), 12000);
  if (!accesoConfirmado) mostrarAccesoPlaneador('Comprobando tu inscripción…');
  for (const vista of vistasRecursos) pintarRecursos(vista, { mensaje: 'Cargando tu contenido…' });
  try {
    const respuesta = await solicitar(usuario, 'contenido', control.signal);
    if (consulta !== control) return;
    if (respuesta.status === 401 || respuesta.status === 403) {
      accesoConfirmado = null;
      cargaPlaneador?.abort();
      cargaPlaneador = null;
      destinoPlaneador.replaceChildren();
      mostrarAccesoPlaneador('El planeador completo está disponible con una inscripción confirmada.', { entrar: true });
      for (const vista of vistasRecursos) {
        pintarRecursos(vista, {
          mensaje: 'Consulta tu inscripción en Cuenta para acceder a los recursos.',
          entrar: true,
        });
      }
      return;
    }
    if (!respuesta.ok) throw new Error('contenido no disponible');
    accesoConfirmado = usuario;
    void abrirPlaneador();
    const contenido = await respuesta.json();
    if (consulta !== control) return;
    for (const vista of vistasRecursos) {
      const tipo = vista.dataset.recursos;
      if (!Array.isArray(contenido[tipo])) throw new Error('contenido incompleto');
      const elementos = contenido[tipo].filter((item) =>
        typeof item?.id === 'string' && /^[a-z0-9_-]{1,100}$/i.test(item.id) &&
        typeof item.titulo === 'string' && item.titulo.trim());
      const mensaje = tipo === 'clases' ? 'Las grabaciones aún están en preparación.' :
        'Los materiales aún están en preparación.';
      pintarRecursos(vista, elementos.length ? { elementos } : { mensaje });
    }
  } catch {
    if (consulta !== control) return;
    if (!accesoConfirmado) mostrarAccesoPlaneador('No pudimos comprobar tu inscripción.', { reintentar: true });
    for (const vista of vistasRecursos) {
      pintarRecursos(vista, { mensaje: 'No pudimos cargar el contenido. Intenta nuevamente.', reintentar: true });
    }
  } finally {
    clearTimeout(limite);
  }
}

function cerrarVisor() {
  const anterior = recurso;
  recurso = null;
  if (anterior) {
    anterior.control.abort();
    anterior.renderizado?.cancel();
    void anterior.pdf?.destroy().catch(() => {});
    if (anterior.urlArchivo) URL.revokeObjectURL(anterior.urlArchivo);
  }
  if (visor.open) visor.close();
  visorLienzo.replaceChildren();
  visorLienzo.hidden = true;
  visorDescarga.removeAttribute('href');
  visorDescarga.hidden = true;
  paginas.hidden = true;
}

function abrirVideo(url, titulo) {
  const destino = new URL(url);
  const permitido = ['iframe.mediadelivery.net', 'iframe.bunny.net'].includes(destino.hostname);
  const firma = /^[a-f0-9]{64}$/i.test(destino.searchParams.get('token') || '') &&
    /^[0-9]{9,15}$/.test(destino.searchParams.get('expires') || '');
  if (destino.protocol !== 'https:' || !permitido || !destino.pathname.startsWith('/embed/') || !firma ||
      destino.username || destino.password) throw new Error('reproductor inválido');
  const iframe = document.createElement('iframe');
  iframe.src = destino.href;
  iframe.title = titulo;
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  visorLienzo.replaceChildren(iframe);
  visorLienzo.hidden = false;
  visorMensaje.textContent = '';
}

async function mostrarPagina(abierto, n) {
  if (recurso !== abierto || n < 1 || n > abierto.documento.numPages || abierto.renderizando) return;
  abierto.renderizando = true;
  paginaAnterior.disabled = true;
  paginaSiguiente.disabled = true;
  try {
    const pagina = await abierto.documento.getPage(n);
    if (recurso !== abierto) return;
    const base = pagina.getViewport({ scale: 1 });
    const densidad = Math.min(window.devicePixelRatio || 1, 2);
    const ancho = Math.min(visorLienzo.clientWidth || visor.clientWidth || 300, 820);
    const viewport = pagina.getViewport({ scale: ancho * densidad / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Página ' + n + ' de ' + visorTitulo.textContent);
    visorLienzo.replaceChildren(canvas);
    visorLienzo.scrollTop = 0;
    abierto.renderizado = pagina.render({ canvas, viewport });
    await abierto.renderizado.promise;
    if (recurso !== abierto) return;
    abierto.pagina = n;
    paginaActual.textContent = n + ' de ' + abierto.documento.numPages;
    visorMensaje.textContent = '';
  } finally {
    if (recurso === abierto) {
      abierto.renderizando = false;
      paginaAnterior.disabled = abierto.pagina <= 1;
      paginaSiguiente.disabled = abierto.pagina >= abierto.documento.numPages;
    }
  }
}

async function abrirPdf(abierto, archivo) {
  const pdf = await import(pdfBase + 'legacy/build/pdf.min.mjs');
  if (recurso !== abierto) return;
  pdf.GlobalWorkerOptions.workerSrc = pdfBase + 'legacy/build/pdf.worker.min.mjs';
  const data = await archivo.arrayBuffer();
  if (recurso !== abierto) return;
  abierto.pdf = pdf.getDocument({
    data,
    isEvalSupported: false,
    cMapUrl: pdfBase + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: pdfBase + 'standard_fonts/',
    wasmUrl: pdfBase + 'wasm/',
  });
  abierto.documento = await abierto.pdf.promise;
  if (recurso !== abierto) return;
  abierto.pagina = 1;
  visorLienzo.hidden = false;
  paginas.hidden = false;
  await mostrarPagina(abierto, 1);
}

const formatos = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/msword': 'doc',
  'text/csv': 'csv',
  'application/zip': 'zip',
};

async function abrirRecurso(tipo, item) {
  if (!sesion) return;
  cerrarVisor();
  const usuario = sesion;
  const abierto = { control: new AbortController() };
  const limite = setTimeout(() => abierto.control.abort(), 20000);
  recurso = abierto;
  visorTitulo.textContent = item.titulo;
  visorMensaje.textContent = 'Abriendo…';
  visor.showModal();

  try {
    const respuesta = await solicitar(usuario, tipo + '/' + encodeURIComponent(item.id), abierto.control.signal);
    if (recurso !== abierto) return;
    if (respuesta.status === 401 || respuesta.status === 403) {
      visorMensaje.textContent = 'Tu sesión ya no permite abrir este recurso. Revisa tu acceso en Cuenta.';
      return;
    }
    if (!respuesta.ok) throw new Error('recurso no disponible');
    if (tipo === 'clases') {
      const { embedUrl, url } = await respuesta.json();
      if (recurso === abierto) abrirVideo(embedUrl || url, item.titulo);
      return;
    }

    const archivo = await respuesta.blob();
    if (recurso !== abierto) return;
    const formato = formatos[archivo.type.split(';')[0]];
    if (typeof formato !== 'string') throw new Error('tipo de archivo no válido');
    abierto.urlArchivo = URL.createObjectURL(archivo);
    visorDescarga.href = abierto.urlArchivo;
    const nombre = item.titulo.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim().slice(0, 110);
    visorDescarga.download = nombre.replace(new RegExp('\\.' + formato + '$', 'i'), '') + '.' + formato;
    visorDescarga.hidden = false;
    if (formato === 'pdf') {
      try {
        await abrirPdf(abierto, archivo);
      } catch {
        if (recurso !== abierto) return;
        visorLienzo.replaceChildren();
        visorLienzo.hidden = true;
        paginas.hidden = true;
        visorMensaje.textContent = 'El visor no pudo abrir este PDF. Puedes descargarlo para leerlo.';
      }
    } else {
      visorMensaje.textContent = 'El archivo está listo para descargar.';
    }
  } catch {
    if (recurso === abierto) visorMensaje.textContent = 'No pudimos abrir el recurso. Cierra el visor y vuelve a intentarlo.';
  } finally {
    clearTimeout(limite);
  }
}

for (const boton of paginas.querySelectorAll('[data-pagina]')) {
  boton.addEventListener('click', () => {
    const abierto = recurso;
    if (!abierto?.documento) return;
    void mostrarPagina(abierto, abierto.pagina + Number(boton.dataset.pagina)).catch(() => {
      if (recurso === abierto) visorMensaje.textContent = 'No pudimos mostrar esta página. Intenta nuevamente o descarga el PDF.';
    });
  });
}

visor.querySelector('[data-visor-cerrar]').addEventListener('click', cerrarVisor);
visor.addEventListener('cancel', (evento) => {
  evento.preventDefault();
  cerrarVisor();
});
for (const vista of vistasRecursos) {
  vista.querySelector('[data-reintentar]').addEventListener('click', () => void actualizarContenido(sesion));
}

function mostrar(enfocar = false) {
  const id = location.hash.slice(1);
  if (id !== 'contenido') vistaActiva = vistas.some(vista => vista.id === id) ? id : 'inicio';
  const enCurso = seccionesCurso.has(vistaActiva);
  curso.hidden = !enCurso;
  for (const vista of vistas) vista.hidden = vista.id !== vistaActiva;

  const seleccion = enCurso ? 'clases' : vistaActiva;
  for (const elemento of menu.querySelectorAll('[data-seccion]')) {
    if (elemento.dataset.seccion === seleccion) elemento.setAttribute('aria-current', enCurso && vistaActiva !== 'clases' ? 'location' : 'page');
    else elemento.removeAttribute('aria-current');
  }
  for (const enlace of curso.querySelectorAll('[data-subnav]')) {
    if (enlace.hash === '#' + vistaActiva) enlace.setAttribute('aria-current', 'page');
    else enlace.removeAttribute('aria-current');
  }

  if (vistasConSesion.has(vistaActiva) && !cuentaIniciada) {
    cuentaIniciada = true;
    void prepararCuenta(document.querySelector('[data-cuenta]'), (usuario) => {
      if (usuarioCuenta && !usuario) usuarioPago = null;
      usuarioCuenta = usuario;
      return actualizarContenido(usuarioCuenta || usuarioPago);
    });
  }
  void abrirPlaneador();
  if (enfocar && id !== 'contenido') document.getElementById(vistaActiva).querySelector('h1').focus();
}

mostrar();
void iniciarRegreso((usuario) => {
  usuarioPago = usuario;
  return actualizarContenido(usuarioCuenta || usuarioPago);
});
window.addEventListener('hashchange', () => {
  cerrarVisor();
  mostrar(true);
});
