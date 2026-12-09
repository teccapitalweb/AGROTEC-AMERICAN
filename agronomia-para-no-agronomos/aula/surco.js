export function prepararSurco(root, endpoint) {
  const acceso = root.querySelector('[data-surco-acceso]');
  const panel = root.querySelector('[data-surco-chat]');
  const registro = panel.querySelector('[data-surco-mensajes]');
  const formulario = panel.querySelector('[data-surco-form]');
  const campo = formulario.elements.mensaje;
  const enviar = formulario.querySelector('button');
  const sugerencias = panel.querySelector('[data-surco-sugerencias]');
  const estado = panel.querySelector('[data-surco-estado]');
  let usuario = null;
  let historial = [];
  let solicitud = null;

  function mensaje(rol, texto) {
    const globo = document.createElement('article');
    const nombre = document.createElement('strong');
    const cuerpo = document.createElement('p');
    globo.className = 'surco-chat__globo';
    globo.dataset.rol = rol;
    nombre.textContent = rol === 'alumno' ? 'Tú' : 'Surco';
    cuerpo.textContent = texto;
    globo.append(nombre, cuerpo);
    registro.append(globo);
    registro.scrollTop = registro.scrollHeight;
    return globo;
  }

  function limpiar() {
    solicitud?.abort();
    solicitud = null;
    historial = [];
    registro.replaceChildren();
    estado.textContent = '';
    sugerencias.hidden = false;
    campo.value = '';
    enviar.disabled = false;
    if (usuario) mensaje('surco', '¡Hola! Soy Surco, tu asistente de Agronomía. Cuéntame qué cultivo estás observando o qué tema del curso quieres practicar.');
  }

  panel.querySelector('[data-surco-reiniciar]').addEventListener('click', () => {
    limpiar();
    campo.focus();
  });
  sugerencias.addEventListener('click', (event) => {
    const boton = event.target.closest('button');
    if (!boton || solicitud) return;
    campo.value = boton.textContent;
    formulario.requestSubmit();
  });
  formulario.addEventListener('submit', async (event) => {
    event.preventDefault();
    const pregunta = campo.value.trim();
    if (!usuario || solicitud || !pregunta) return;
    const control = new AbortController();
    solicitud = control;
    const limite = setTimeout(() => control.abort(), 25000);
    const linea = mensaje('alumno', pregunta);
    campo.value = '';
    enviar.disabled = true;
    estado.textContent = 'Surco está respondiendo…';
    try {
      const token = await usuario.getIdToken();
      const respuesta = await fetch(endpoint, {
        method: 'POST', cache: 'no-store', credentials: 'omit', signal: control.signal,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mensaje: pregunta, historial: historial.slice(-4) }),
      });
      if (solicitud !== control) return;
      if (respuesta.status === 401 || respuesta.status === 403) throw new Error('Revisa tu inscripción en Mi cuenta y vuelve a intentar.');
      if (respuesta.status === 429) throw new Error('Llegaste al límite temporal de consultas. Intenta más tarde.');
      if (!respuesta.ok) throw new Error('Surco no pudo responder en este momento. Puedes reintentar tu pregunta.');
      const { mensaje: texto } = await respuesta.json();
      if (solicitud !== control) return;
      if (typeof texto !== 'string' || !texto.trim()) throw new Error('La respuesta llegó vacía. Intenta nuevamente.');
      mensaje('surco', texto);
      historial = [...historial.slice(-2), { rol: 'alumno', texto: pregunta }, { rol: 'surco', texto }];
      sugerencias.hidden = true;
      estado.textContent = '';
    } catch (error) {
      if (solicitud !== control) return;
      linea.remove();
      campo.value ||= pregunta;
      estado.textContent = error instanceof TypeError || control.signal.aborted
        ? 'No se pudo completar la consulta. Revisa tu conexión y vuelve a intentar.' : error.message;
    } finally {
      clearTimeout(limite);
      if (solicitud === control) {
        solicitud = null;
        enviar.disabled = false;
      }
    }
  });

  return (cuenta) => {
    if (usuario === cuenta) return;
    usuario = cuenta;
    limpiar();
    acceso.hidden = Boolean(cuenta);
    panel.hidden = !cuenta;
  };
}
