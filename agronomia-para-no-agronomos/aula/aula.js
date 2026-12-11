import { prepararCuenta } from './cuenta.js?v=contenido-4';
import { iniciarRegreso } from './pago.js?v=4';
import { prepararSurco } from './surco.js?v=campus-1';

const api = 'https://api.agrotecamerican.com/agronomia/';
const conectarSurco = prepararSurco(document.getElementById('asistente'), api + 'asistente');
const pdfBase = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';
const vistas = [...document.querySelectorAll('[data-vista]')];
const menu = document.querySelector('.menu');
const curso = document.getElementById('curso');
const seccionesCurso = new Set(['clases', 'materiales', 'certificado']);
const vistasConSesion = new Set(['inicio', 'cuenta', 'clases', 'materiales', 'herramienta', 'asistente', 'regalo']);
const vistasRecursos = [...document.querySelectorAll('[data-recursos]:not([data-regalo])')];
// El curso de regalo vive en su propia vista: solo lo abre quien pagó dentro del plazo de la oferta.
const REGALO = 'tomatillo';
const vistasRegalo = [...document.querySelectorAll('[data-recursos][data-regalo]')];
const tarjetaRegalo = document.querySelector('[data-regalo-tarjeta]');
const visor = document.querySelector('[data-visor]');
const visorTitulo = visor.querySelector('[data-visor-titulo]');
const visorMensaje = visor.querySelector('[data-visor-mensaje]');
const visorLienzo = visor.querySelector('[data-visor-lienzo]');
const visorDescarga = visor.querySelector('[data-visor-descargar]');
const visorPie = visor.querySelector('[data-visor-pie]');
const marcarClase = visor.querySelector('[data-marcar-clase]');
const paginas = visor.querySelector('[data-visor-pdf]');
const paginaActual = visor.querySelector('[data-pagina-actual]');
const paginaAnterior = paginas.querySelector('[data-pagina="-1"]');
const paginaSiguiente = paginas.querySelector('[data-pagina="1"]');
const accesoPlaneador = document.querySelector('[data-planeador-acceso]');
const mensajePlaneador = accesoPlaneador.querySelector('[data-planeador-mensaje]');
const entradaPlaneador = accesoPlaneador.querySelector('[data-planeador-entrada]');
const reintentarPlaneador = accesoPlaneador.querySelector('[data-planeador-reintentar]');
const destinoPlaneador = document.querySelector('[data-planeador-destino]');
const nombresClases = [...document.querySelectorAll('[data-temario] summary strong')].map((titulo) => titulo.textContent);
const programa = nombresClases.map((titulo, i) => ({ id: 'clase-' + (i + 1), titulo, bloqueado: true }));
const imagenClases = new URL('../assets/aula-clases.webp', import.meta.url).href;
const imagenMateriales = new URL('../assets/aula-materiales.webp', import.meta.url).href;
const imagenClasesRegalo = new URL('../assets/tomatillo-clases.webp', import.meta.url).href;
const imagenMaterialesRegalo = new URL('../assets/tomatillo-materiales.webp', import.meta.url).href;
let completadas = new Set();
let clasesCargadas = [];
let regalo = null;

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

function crear(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto) nodo.textContent = texto;
  return nodo;
}

function portada(src) {
  const imagen = crear('img');
  imagen.src = src;
  imagen.alt = '';
  imagen.loading = 'lazy';
  imagen.decoding = 'async';
  return imagen;
}

function duracionDe(item) {
  if (!Number.isFinite(item.duracion) || item.duracion <= 0) return '';
  const min = Math.max(1, Math.round(item.duracion / 60));
  const horas = Math.floor(min / 60);
  return horas ? horas + ' h ' + (min % 60) + ' min' : min + ' min';
}

function filaClase(item, indice, siguiente) {
  const li = crear('li');
  const boton = crear('button', 'recursos__boton curso-fila');
  boton.type = 'button';
  boton.dataset.claseId = item.id;
  boton.dataset.publicado = String(!item.bloqueado);
  const hecho = completadas.has(item.id);
  boton.classList.toggle('curso-fila--siguiente', siguiente);
  const texto = crear('span', 'curso-fila__texto');
  texto.append(crear('small', 'rotulo', hecho ? 'Completada' : siguiente ? 'Tu siguiente clase' : item.bloqueado ? 'Clase del curso' : 'Disponible'),
    crear('strong', '', item.titulo),
    crear('span', 'curso-fila__duracion', [duracionDe(item), item.bloqueado ? '' : 'Disponible ahora'].filter(Boolean).join(' · ')));
  const icono = crear('span', 'curso-fila__play', hecho ? '✓' : item.bloqueado ? '—' : '▷');
  icono.setAttribute('aria-hidden', 'true');
  const numero = crear('span', 'curso-fila__numero', String(indice + 1).padStart(2, '0'));
  numero.setAttribute('aria-hidden', 'true');
  boton.append(numero, portada(imagenClases), texto, icono);
  boton.disabled = item.bloqueado;
  boton.addEventListener('click', () => void abrirRecurso('clases', item));
  li.append(boton);
  return li;
}

function filaClaseRegalo(item, indice) {
  const li = crear('li');
  const boton = crear('button', 'recursos__boton curso-fila');
  boton.type = 'button';
  boton.dataset.claseRegalo = item.id;
  const texto = crear('span', 'curso-fila__texto');
  texto.append(crear('small', 'rotulo', 'Clase ' + (indice + 1)), crear('strong', '', item.titulo),
    crear('span', 'curso-fila__duracion', [duracionDe(item), 'Disponible ahora'].filter(Boolean).join(' · ')));
  const icono = crear('span', 'curso-fila__play', '▷');
  icono.setAttribute('aria-hidden', 'true');
  const numero = crear('span', 'curso-fila__numero', String(indice + 1).padStart(2, '0'));
  numero.setAttribute('aria-hidden', 'true');
  boton.append(numero, portada(imagenClasesRegalo), texto, icono);
  boton.addEventListener('click', () => void abrirRecurso('clases', item, 'regalo/'));
  li.append(boton);
  return li;
}

function tarjetaMaterial(item, indice, { imagen = imagenMateriales, prefijo = '' } = {}) {
  const li = crear('li', 'material-tarjeta');
  const cubierta = crear('div', 'material-tarjeta__portada');
  const formato = String(item.formato || 'Archivo').toUpperCase();
  cubierta.append(portada(imagen), crear('span', 'material-tarjeta__formato', formato),
    crear('span', 'material-tarjeta__numero', String(indice + 1).padStart(2, '0')));
  const cuerpo = crear('div', 'material-tarjeta__cuerpo');
  const pie = crear('div', 'material-tarjeta__pie');
  const boton = crear('button', 'accion accion--principal', 'Abrir');
  boton.type = 'button';
  boton.setAttribute('aria-label', 'Abrir ' + item.titulo);
  boton.addEventListener('click', () => void abrirRecurso('materiales', item, prefijo));
  pie.append(crear('strong', '', '✓ Incluido'), boton);
  cuerpo.append(crear('h3', '', item.titulo), crear('p', '', 'Material del curso · ' + formato), pie);
  li.append(cubierta, cuerpo);
  return li;
}

function pintarRecursos(vista, { mensaje = '', entrar = false, reintentar = false, elementos = [] } = {}) {
  const estado = vista.querySelector('[data-estado]');
  const lista = vista.querySelector('[data-lista]');
  const tipo = vista.dataset.recursos;
  estado.textContent = mensaje;
  estado.hidden = !mensaje;
  vista.querySelector('[data-entrar]').hidden = !entrar;
  vista.querySelector('[data-reintentar]').hidden = !reintentar;
  if (tipo === 'clases') {
    const registradas = new Map(elementos.map(item => [item.id, item]));
    const clases = programa.map(item => registradas.get(item.id) || item);
    const siguiente = clases.find(item => !item.bloqueado && !completadas.has(item.id));
    lista.hidden = false;
    lista.replaceChildren(...clases.map((item, i) => filaClase(item, i, item === siguiente)));
  } else {
    const recursos = vista.hasAttribute('data-resumen') ? elementos.slice(0, 3) : elementos;
    lista.hidden = !recursos.length;
    lista.replaceChildren(...recursos.map((item, i) => tarjetaMaterial(item, i)));
  }
}

function filtrarRecursos(elementos) {
  return elementos.filter((item) =>
    typeof item?.id === 'string' && /^[a-z0-9_-]{1,100}$/i.test(item.id) &&
    typeof item.titulo === 'string' && item.titulo.trim());
}

function pintarRegalo({ mensaje = '', entrar = false, reintentar = false, clases = [], materiales = [] } = {}) {
  for (const vista of vistasRegalo) {
    const esClases = vista.dataset.recursos === 'clases';
    const elementos = esClases ? clases : materiales;
    // El aviso se muestra una sola vez, en el bloque de las clases.
    const estado = vista.querySelector('[data-estado]');
    estado.textContent = esClases ? mensaje : '';
    estado.hidden = !estado.textContent;
    vista.querySelector('[data-entrar]').hidden = !(esClases && entrar);
    vista.querySelector('[data-reintentar]').hidden = !(esClases && reintentar);
    const lista = vista.querySelector('[data-lista]');
    lista.hidden = !elementos.length;
    lista.replaceChildren(...elementos.map((item, i) => esClases ? filaClaseRegalo(item, i) :
      tarjetaMaterial(item, i, { imagen: imagenMaterialesRegalo, prefijo: 'regalo/' })));
  }
  // «Lo ganaste…» solo se lee cuando el servidor entregó el curso.
  document.querySelector('[data-regalo-ganado]').hidden = !(clases.length || materiales.length);
  const cuenta = (total, uno, varios) => total ? total + ' ' + (total === 1 ? uno : varios) : '—';
  const segundos = clases.reduce((suma, item) => suma + (Number.isFinite(item.duracion) && item.duracion > 0 ? item.duracion : 0), 0);
  document.querySelector('[data-regalo-duracion]').textContent = segundos ? duracionDe({ duracion: segundos }) : '—';
  document.querySelector('[data-regalo-clases]').textContent = cuenta(clases.length, 'clase', 'clases');
  document.querySelector('[data-regalo-materiales]').textContent = cuenta(materiales.length, 'recurso', 'recursos');
}

async function cargarRegalo(forzar = false) {
  if (vistaActiva !== 'regalo') return;
  const usuario = sesion;
  if (!usuario || usuario.emailVerified === false) {
    regalo?.control.abort();
    regalo = null;
    pintarRegalo({
      mensaje: usuario ? 'Verifica tu correo en Cuenta para abrir tu curso de regalo.' :
        'Inicia sesión con el correo de tu inscripción para abrir tu curso de regalo.',
      entrar: true,
    });
    return;
  }
  if (!forzar && regalo?.usuario === usuario && regalo.estado !== 'error') return;
  regalo?.control.abort();
  const actual = { usuario, control: new AbortController(), estado: 'cargando' };
  regalo = actual;
  const limite = setTimeout(() => actual.control.abort(), 12000);
  pintarRegalo({ mensaje: 'Cargando tu curso de regalo…' });
  try {
    const respuesta = await solicitar(usuario, 'regalo/contenido', actual.control.signal);
    if (regalo !== actual) return;
    if (respuesta.status === 401 || respuesta.status === 403) {
      const { error } = await respuesta.json().catch(() => ({}));
      if (regalo !== actual) return;
      actual.estado = 'listo';
      pintarRegalo(error === 'sin_regalo' ?
        { mensaje: 'Este curso es el regalo para quienes completaron su pago dentro del plazo de la oferta.' } :
        { mensaje: 'Consulta tu inscripción en Cuenta para abrir tu curso de regalo.', entrar: true });
      return;
    }
    if (!respuesta.ok) throw new Error('regalo no disponible');
    const contenido = await respuesta.json();
    if (regalo !== actual) return;
    if (!Array.isArray(contenido.clases) || !Array.isArray(contenido.materiales)) throw new Error('regalo incompleto');
    actual.estado = 'listo';
    const clases = filtrarRecursos(contenido.clases);
    const materiales = filtrarRecursos(contenido.materiales);
    pintarRegalo(clases.length || materiales.length ? { clases, materiales } :
      { mensaje: 'Las clases de tu curso de regalo aún están en preparación.' });
  } catch {
    if (regalo !== actual) return;
    actual.estado = 'error';
    pintarRegalo({ mensaje: 'No pudimos cargar tu curso de regalo. Intenta nuevamente.', reintentar: true });
  } finally {
    clearTimeout(limite);
  }
}

function pintarAvance() {
  const porcentaje = Math.round(completadas.size / programa.length * 100);
  document.querySelector('[data-avance]').value = completadas.size;
  document.querySelector('[data-avance-texto]').textContent = porcentaje + '%';
  document.querySelector('[data-estado-avance]').textContent = porcentaje === 100 ? 'Completado' : porcentaje > 0 ? 'En progreso' : 'Por empezar';
  document.querySelector('[data-comenzar]').firstChild.textContent = porcentaje > 0 ? 'Continuar curso ' : 'Comenzar curso ';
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
    conectarSurco(null);
    accesoConfirmado = null;
    cargaPlaneador?.abort();
    cargaPlaneador = null;
    destinoPlaneador.replaceChildren();
    clasesCargadas = [];
    completadas = new Set();
    tarjetaRegalo.hidden = true;
    regalo?.control.abort();
    regalo = null;
    pintarRegalo();
    if (usuario?.uid) {
      try {
        const guardado = JSON.parse(localStorage.getItem('agronomia-avance:' + usuario.uid));
        if (Array.isArray(guardado)) completadas = new Set(guardado.filter(id => programa.some(item => item.id === id)));
      } catch {}
    }
    pintarAvance();
  }
  sesion = usuario;
  void cargarRegalo();
  const avatar = document.querySelector('[data-avatar-cuenta]');
  avatar.dataset.inicial = usuario?.displayName?.trim().charAt(0).toUpperCase() || usuario?.email?.charAt(0).toUpperCase() || '';
  for (const contador of document.querySelectorAll('[data-total-materiales]')) contador.textContent = '—';
  consulta?.abort();
  consulta = null;

  if (!usuario || usuario.emailVerified === false) {
    tarjetaRegalo.hidden = true;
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
      tarjetaRegalo.hidden = true;
      conectarSurco(null);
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
    conectarSurco(usuario);
    void abrirPlaneador();
    const contenido = await respuesta.json();
    if (consulta !== control) return;
    if (!Array.isArray(contenido.clases) || !Array.isArray(contenido.materiales)) throw new Error('contenido incompleto');
    tarjetaRegalo.hidden = !(Array.isArray(contenido.regalos) && contenido.regalos.includes(REGALO));
    clasesCargadas = filtrarRecursos(contenido.clases);
    const materiales = filtrarRecursos(contenido.materiales);
    for (const contador of document.querySelectorAll('[data-total-materiales]')) {
      contador.textContent = materiales.length + (materiales.length === 1 ? ' recurso' : ' recursos');
    }
    for (const vista of vistasRecursos) {
      const tipo = vista.dataset.recursos;
      const elementos = tipo === 'clases' ? clasesCargadas : materiales;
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
  marcarClase.hidden = true;
  paginas.hidden = true;
  visorPie.hidden = true;
  visor.removeAttribute('data-documento');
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
    const disponible = Math.max(100, visorLienzo.clientHeight - 16);
    const ancho = Math.min(visorLienzo.clientWidth - 16 || 284, disponible * base.width / base.height, 820);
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
  visor.dataset.documento = '';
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

async function abrirRecurso(tipo, item, prefijo = '') {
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
    const respuesta = await solicitar(usuario, prefijo + tipo + '/' + encodeURIComponent(item.id), abierto.control.signal);
    if (recurso !== abierto) return;
    if (respuesta.status === 401 || respuesta.status === 403) {
      visorMensaje.textContent = 'Tu sesión ya no permite abrir este recurso. Revisa tu acceso en Cuenta.';
      return;
    }
    if (!respuesta.ok) throw new Error('recurso no disponible');
    if (tipo === 'clases') {
      const { embedUrl, url } = await respuesta.json();
      if (recurso === abierto) {
        abrirVideo(embedUrl || url, item.titulo);
        // Solo las clases del curso cuentan para su avance; las del regalo no se marcan.
        if (!prefijo) {
          abierto.claseId = item.id;
          marcarClase.hidden = completadas.has(item.id);
          visorPie.hidden = marcarClase.hidden;
        }
      }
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
    visorPie.hidden = false;
    if (formato === 'pdf') {
      try {
        await abrirPdf(abierto, archivo);
      } catch {
        if (recurso !== abierto) return;
        visorLienzo.replaceChildren();
        visorLienzo.hidden = true;
        paginas.hidden = true;
        visor.removeAttribute('data-documento');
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

marcarClase.addEventListener('click', () => {
  if (!recurso?.claseId) return;
  completadas.add(recurso.claseId);
  if (sesion?.uid) {
    try { localStorage.setItem('agronomia-avance:' + sesion.uid, JSON.stringify([...completadas])); } catch {}
  }
  pintarAvance();
  cerrarVisor();
  for (const vista of vistasRecursos.filter(vista => vista.dataset.recursos === 'clases')) {
    pintarRecursos(vista, { elementos: clasesCargadas });
  }
  document.querySelector('[data-vista]:not([hidden]) [data-clase-id]:not(:disabled)')?.focus({ preventScroll: true });
});

document.querySelector('[data-comenzar]').addEventListener('click', event => {
  const item = clasesCargadas.find(clase => !completadas.has(clase.id));
  if (!item) return;
  event.preventDefault();
  void abrirRecurso('clases', item);
});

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
for (const vista of vistasRegalo) {
  vista.querySelector('[data-reintentar]').addEventListener('click', () => void cargarRegalo(true));
}

function mostrar(enfocar = false) {
  const id = location.hash.slice(1);
  if (id !== 'contenido') vistaActiva = vistas.some(vista => vista.id === id) ? id : 'inicio';
  const enCurso = seccionesCurso.has(vistaActiva);
  curso.hidden = !enCurso;
  for (const vista of vistas) vista.hidden = vista.id !== vistaActiva;

  // El curso de regalo se abre desde Inicio: el menú lo indica ahí.
  const seleccion = enCurso ? 'clases' : vistaActiva === 'regalo' ? 'inicio' : vistaActiva;
  const dentro = (enCurso && vistaActiva !== 'clases') || vistaActiva === 'regalo';
  for (const elemento of menu.querySelectorAll('[data-seccion]')) {
    if (elemento.dataset.seccion === seleccion) elemento.setAttribute('aria-current', dentro ? 'location' : 'page');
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
  void cargarRegalo();
  if (enfocar && id !== 'contenido') {
    document.getElementById('contenido').scrollTop = 0;
    document.getElementById(vistaActiva).querySelector('h1').focus({ preventScroll: true });
  }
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
