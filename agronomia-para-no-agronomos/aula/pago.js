import { medirCompra } from './compra-pixel.js?v=1';

const API_PAGO = 'https://api.agrotecamerican.com/agronomia/pago';
const CHECKOUT = 'agrotec-agronomia-checkout';
const TRANSITO = CHECKOUT + '-regreso';
const PASE = CHECKOUT + '-aula';
const CLAVE_SESION = /^cs_(?:test_|live_)?[A-Za-z0-9_]{1,135}$/;
const IDENTIFICADOR = /^[a-f0-9-]{36}$/i;

function guardar(clave, valor) {
  try {
    if (valor) sessionStorage.setItem(clave, JSON.stringify(valor));
    else sessionStorage.removeItem(clave);
  } catch {}
}

function leer(clave) {
  try { return JSON.parse(sessionStorage.getItem(clave)); }
  catch { return null; }
}

export function cerrarAccesoTemporal() {
  guardar(PASE, null);
  guardar(TRANSITO, null);
}

export function usuarioTemporal() {
  const pase = leer(PASE);
  if (!pase?.token?.startsWith('ag1.') || Date.parse(pase.vence) <= Date.now()) return null;
  return {
    getIdToken: async () => {
      if (Date.parse(pase.vence) <= Date.now()) throw new Error('Pase vencido');
      return pase.token;
    },
  };
}

function confeti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colores = ['#a4c238', '#fed667', '#fd9a51', '#e8b86c', '#1f8060'];
  const capa = document.createElement('div');
  capa.className = 'confeti-pago';
  capa.setAttribute('aria-hidden', 'true');

  const piezas = Array.from({ length: 36 }, (_, i) => {
    const pieza = document.createElement('span');
    pieza.style.setProperty('--x', (2 + Math.random() * 96) + '%');
    pieza.style.setProperty('--lado', (-55 + Math.random() * 110) + 'px');
    pieza.style.setProperty('--giro', (-540 + Math.random() * 1080) + 'deg');
    pieza.style.setProperty('--espera', Math.random() * .65 + 's');
    pieza.style.background = colores[i % colores.length];
    return pieza;
  });

  capa.append(...piezas);
  document.body.append(capa);
  setTimeout(() => capa.remove(), 3300);
}

function crearAviso() {
  const aviso = document.createElement('section');
  aviso.className = 'aviso-pago';
  const texto = document.createElement('p');
  texto.setAttribute('role', 'status');
  const accion = document.createElement('a');
  accion.href = '#cuenta';
  accion.textContent = 'Consultar en Mi cuenta';
  accion.className = 'accion';
  accion.hidden = true;
  aviso.append(texto, accion);
  const espacio = document.querySelector('main');
  if (espacio) espacio.prepend(aviso);
  else document.body.prepend(aviso);
  return { aviso, texto, accion };
}

export async function iniciarRegreso(onUsuario) {
  const direccion = new URL(location.href);
  const enviadoPorStripe = direccion.searchParams.get('pago') === 'recibido';
  const sessionId = direccion.searchParams.get('sesion');
  let regreso = leer(TRANSITO);
  const existente = usuarioTemporal();
  if (existente) onUsuario(existente);

  if (enviadoPorStripe) {
    const attemptId = leer(CHECKOUT)?.attemptId;
    if (CLAVE_SESION.test(sessionId ?? '') && IDENTIFICADOR.test(attemptId ?? '')) {
      regreso = { attemptId, sessionId };
      guardar(TRANSITO, regreso);
    } else if (existente) {
      regreso = null;
    }
    direccion.searchParams.delete('pago');
    direccion.searchParams.delete('sesion');
    history.replaceState(history.state, '', direccion);
  }

  if (!regreso) {
    if (enviadoPorStripe && !existente) {
      const { texto, accion } = crearAviso();
      texto.textContent = 'Consulta la inscripción con el correo que usaste en Stripe.';
      accion.hidden = false;
    }
    return;
  }

  const { aviso, texto, accion } = crearAviso();
  texto.textContent = 'Estamos verificando tu pago con Stripe…';
  const plazo = Date.now() + 38_000;
  while (Date.now() < plazo) {
    try {
      const respuesta = await fetch(API_PAGO, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(regreso),
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      });
      if (respuesta.status === 404 || respuesta.status === 400) {
        guardar(TRANSITO, null);
        texto.textContent = 'Consulta la inscripción con el correo que usaste en Stripe.';
        accion.hidden = false;
        return;
      }
      if (respuesta.ok) {
        const { estado, token, vence, compra, espera, regalos } = await respuesta.json();
        if (estado === 'confirmado' && typeof token === 'string'
            && token.startsWith('ag1.') && Date.parse(vence) > Date.now()) {
          guardar(PASE, { token, vence });
          guardar(TRANSITO, null);
          guardar(CHECKOUT, null);
          guardar(CHECKOUT + '-attempt', null);
          onUsuario({ getIdToken: async () => token });
          if (location.hash !== '#inicio') location.hash = '#inicio';
          // Quien pagó dentro del plazo de la oferta también recibe el curso de regalo; su tarjeta aparece en Inicio.
          texto.textContent = Array.isArray(regalos) && regalos.includes('tomatillo') ?
            '¡Bienvenido! También ganaste el curso Nutrición y manejo integral del tomatillo: lo encuentras en Inicio.' :
            '¡Inscripción confirmada! Ya estás en el aula de Agronomía.';
          aviso.classList.add('aviso-pago--confirmado');
          accion.href = '#clases';
          accion.textContent = 'Ver clases';
          accion.hidden = false;
          confeti();
          // La persona ya está dentro: la medición va al final y nunca detiene el acceso.
          medirCompra(compra);
          return;
        }
        // Una ficha de OXXO se paga en la tienda: la confirmación llega después, no en este momento.
        if (estado === 'pendiente' && espera === 'ficha') {
          texto.textContent = 'Tu ficha de OXXO está lista. Cuando la pagues en la tienda, tu inscripción se confirma sola; puede tardar hasta un día hábil. Después entra desde Mi cuenta con el correo que usaste al pagar.';
          accion.hidden = false;
          // El aula abre en su inicio, debajo de este aviso: se trae a la vista para que no pase inadvertido.
          aviso.scrollIntoView({ block: 'center' });
          return;
        }
      }
    } catch {
      // Un error temporal se vuelve a consultar dentro del plazo.
    }
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }

  texto.textContent = 'Tu pago puede tardar en confirmarse. Vuelve a consultar en Mi cuenta con el correo que usaste al pagar.';
  accion.hidden = false;
}
