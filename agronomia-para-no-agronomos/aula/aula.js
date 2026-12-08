import { prepararCuenta } from './cuenta.js?v=1';

const vistas = [...document.querySelectorAll('[data-vista]')];
const menu = document.querySelector('.menu');
const curso = document.getElementById('curso');
const seccionesCurso = new Set(['clases', 'materiales', 'certificado']);

let vistaActiva = 'inicio';
let cuentaIniciada = false;

function mostrar(enfocar = false) {
  const id = location.hash.slice(1);
  if (id !== 'contenido') vistaActiva = vistas.some(vista => vista.id === id) ? id : 'inicio';
  const enCurso = seccionesCurso.has(vistaActiva);

  curso.hidden = !enCurso;
  for (const vista of vistas) vista.hidden = vista.id !== vistaActiva;

  for (const elemento of menu.querySelectorAll('[data-seccion]')) {
    const actual = elemento.dataset.seccion === (enCurso ? 'clases' : vistaActiva);
    if (actual) elemento.setAttribute('aria-current', enCurso && vistaActiva !== 'clases' ? 'location' : 'page');
    else elemento.removeAttribute('aria-current');
  }
  for (const enlace of curso.querySelectorAll('[data-subnav]')) {
    if (enlace.hash === '#' + vistaActiva) enlace.setAttribute('aria-current', 'page');
    else enlace.removeAttribute('aria-current');
  }
  if (vistaActiva === 'cuenta' && !cuentaIniciada) {
    cuentaIniciada = true;
    void prepararCuenta(document.querySelector('[data-cuenta]'));
  }
  if (enfocar && id !== 'contenido') document.getElementById(vistaActiva).querySelector('h1').focus();
}

mostrar();
window.addEventListener('hashchange', () => mostrar(true));
