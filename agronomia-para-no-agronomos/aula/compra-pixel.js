// Avisa al píxel de Meta de los cursos que una compra quedó confirmada.
// Solo se usa al volver de Stripe con el pago confirmado: una visita normal al aula
// no carga el píxel ni envía nada a Meta.
const PIXEL = '2380050672518265';
const CURSO = 'agronomia-para-no-agronomos';
const SITIOS = ['agrotecamerican.com', 'www.agrotecamerican.com'];
const EVENTO = /^ag_purchase_[0-9a-f]{64}$/;
const CLAVE = 'agrotec-agronomia-compra-medida-';

function cargarPixel(ventana) {
  if (!ventana.fbq) {
    const fbq = ventana.fbq = function () {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
      else fbq.queue.push(arguments);
    };
    if (!ventana._fbq) ventana._fbq = fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    // El aula es privada: el píxel no sigue la navegación dentro de ella.
    fbq.disablePushState = true;
    const script = ventana.document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    ventana.document.head.append(script);
  }
  // Tampoco registra por su cuenta los clics ni el contenido de la página.
  ventana.fbq('set', 'autoConfig', false, PIXEL);
  ventana.fbq('init', PIXEL);
}

// `compra` llega del servidor de pagos: { monto, moneda, eventoId }.
// Devuelve true solo cuando la compra se avisó en esta llamada.
export function medirCompra(compra, ventana = globalThis) {
  try {
    if (!SITIOS.includes(ventana.location.hostname)) return false;
    const { monto, moneda, eventoId } = compra ?? {};
    if (typeof monto !== 'number' || !Number.isFinite(monto) || monto <= 0) return false;
    if (moneda !== 'MXN' || typeof eventoId !== 'string' || !EVENTO.test(eventoId)) return false;

    const clave = CLAVE + eventoId;
    try { if (ventana.localStorage.getItem(clave)) return false; } catch {}

    cargarPixel(ventana);
    ventana.fbq('track', 'Purchase', {
      content_name: CURSO, content_ids: [CURSO], content_type: 'product', value: monto, currency: moneda,
    }, { eventID: eventoId });
    try { ventana.localStorage.setItem(clave, '1'); } catch {}
    return true;
  } catch {
    return false;
  }
}
