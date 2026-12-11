import { cerrarAccesoTemporal } from './pago.js?v=4';

const API_ACCESO = 'https://api.agrotecamerican.com/agronomia/acceso';
const URL_CUENTA = 'https://agrotecamerican.com/agronomia-para-no-agronomos/aula/#cuenta';
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCa6zt7YD3QUzGxyPky0zPPfjQwhtYMeTw',
  authDomain: 'agroclub-mx.firebaseapp.com',
  projectId: 'agroclub-mx',
  appId: '1:231737548143:web:6651621c2cbad8a31a9c9a',
};

async function abrirFirebase() {
  const [app, auth] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js'),
  ]);
  const instancia = auth.getAuth(app.initializeApp(FIREBASE_CONFIG));
  instancia.languageCode = 'es';
  return { instancia, auth };
}

function errorCuenta(error) {
  switch (error?.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Puedes volver a intentar con Google o entrar con correo y contraseña.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes o entra con correo y contraseña.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Revisa el correo y la contraseña o solicita un enlace para recuperar el acceso.';
    case 'auth/email-already-in-use':
    case 'auth/account-exists-with-different-credential':
      return 'Ya hay una cuenta con ese correo. Inicia sesión con el método que usaste al crearla.';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Elige una contraseña que cumpla los requisitos de seguridad.';
    case 'auth/too-many-requests':
      return 'Espera unos minutos antes de volver a intentarlo.';
    default:
      return 'No pudimos completar esta solicitud. Intenta de nuevo.';
  }
}

export async function prepararCuenta(panel, onUsuario = () => {}) {
  const mensaje = panel.querySelector('[data-cuenta-mensaje]');
  const entrada = panel.querySelector('[data-cuenta-entrada]');
  const sesion = panel.querySelector('[data-cuenta-sesion]');
  const correo = panel.querySelector('[data-cuenta-correo]');
  const formulario = panel.querySelector('[data-cuenta-form]');
  const verificar = panel.querySelector('[data-cuenta-verificar]');
  const reintentar = panel.querySelector('[data-cuenta-reintentar]');
  let firebase;
  let consulta;
  let operando = false;

  try {
    firebase = await abrirFirebase();
  } catch {
    mensaje.textContent = 'No pudimos cargar el inicio de sesión. Vuelve a cargar esta página.';
    reintentar.hidden = false;
    reintentar.addEventListener('click', () => location.reload());
    return;
  }

  const { instancia, auth } = firebase;
  const mensajeVerificacion = 'Verifica tu correo antes de consultar la inscripción.';
  const indicar = (texto) => { mensaje.textContent = texto; };

  async function consultar(usuario, actualizar = false) {
    consulta?.abort();
    const control = new AbortController();
    consulta = control;

    if (!usuario) {
      onUsuario(null);
      correo.textContent = '';
      sesion.hidden = true;
      entrada.hidden = false;
      indicar('');
      return;
    }

    entrada.hidden = true;
    sesion.hidden = false;
    correo.textContent = usuario.email ?? '';
    verificar.hidden = true;
    indicar('Consultando tu inscripción…');

    try {
      if (actualizar) await usuario.reload();
      if (control.signal.aborted) return;
      if (!usuario.emailVerified) {
        onUsuario(null);
        verificar.hidden = false;
        indicar(mensajeVerificacion);
        return;
      }

      const token = await usuario.getIdToken(actualizar);
      if (control.signal.aborted) return;
      const limite = setTimeout(() => control.abort('tiempo'), 10000);
      try {
        const respuesta = await fetch(API_ACCESO, {
          headers: { Authorization: 'Bearer ' + token },
          signal: control.signal,
          cache: 'no-store',
          credentials: 'omit',
        });
        if (control.signal.aborted) return;
        if (respuesta.status === 403) {
          verificar.hidden = false;
          indicar(mensajeVerificacion);
          return;
        }
        if (!respuesta.ok) throw new Error('Consulta no disponible.');
        const { acceso, regalos } = await respuesta.json();
        if (control.signal.aborted) return;
        if (acceso === true) {
          onUsuario(usuario);
          indicar(Array.isArray(regalos) && regalos.includes('tomatillo') ?
            'Inscripción confirmada. También tienes tu curso de regalo, Nutrición y manejo integral del tomatillo: ábrelo desde Inicio.' :
            'Inscripción confirmada. Consulta las clases y los materiales en el aula.');
        } else if (acceso === false) {
          onUsuario(null);
          indicar('Aún no hay una inscripción confirmada para este correo. Si acabas de pagar, vuelve a consultar en unos minutos.');
        } else {
          throw new Error('Respuesta de inscripción no válida.');
        }
      } finally {
        clearTimeout(limite);
      }
    } catch {
      if (consulta === control && (!control.signal.aborted || control.signal.reason === 'tiempo')) {
        indicar('No pudimos consultar tu inscripción ahora. Vuelve a intentarlo.');
      }
    }
  }

  async function ejecutar(accion) {
    if (operando) return;
    operando = true;
    const botones = Array.from(panel.querySelectorAll('button'));
    botones.forEach((boton) => { boton.disabled = true; });
    try {
      await accion();
    } catch (error) {
      indicar(errorCuenta(error));
    } finally {
      botones.forEach((boton) => { boton.disabled = false; });
      operando = false;
    }
  }

  auth.onAuthStateChanged(instancia, (usuario) => consultar(usuario), () => {
    indicar('No pudimos comprobar tu sesión. Vuelve a cargar esta página.');
    reintentar.hidden = false;
    reintentar.onclick = () => location.reload();
  });

  panel.querySelector('[data-entrar-google]').addEventListener('click', () => ejecutar(async () => {
    const proveedor = new auth.GoogleAuthProvider();
    proveedor.setCustomParameters({ prompt: 'select_account' });
    await auth.signInWithPopup(instancia, proveedor);
  }));

  formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    ejecutar(async () => {
      const email = formulario.elements.email.value.trim();
      const password = formulario.elements.password.value;
      if (evento.submitter?.value === 'crear') {
        await auth.createUserWithEmailAndPassword(instancia, email, password);
      } else {
        await auth.signInWithEmailAndPassword(instancia, email, password);
      }
      formulario.reset();
    });
  });

  panel.querySelector('[data-recuperar]').addEventListener('click', () => {
    if (!formulario.elements.email.reportValidity()) return;
    ejecutar(async () => {
      await auth.sendPasswordResetEmail(instancia, formulario.elements.email.value.trim(), { url: URL_CUENTA });
      indicar('Si existe una cuenta con ese correo, recibirás instrucciones para recuperar la contraseña.');
    });
  });

  verificar.addEventListener('click', () => ejecutar(async () => {
    const usuario = instancia.currentUser;
    if (!usuario) return;
    await auth.sendEmailVerification(usuario, { url: URL_CUENTA });
    if (usuario === instancia.currentUser) indicar('Enviamos el enlace a tu correo. Después de verificarlo, elige «Volver a consultar».');
  }));

  panel.querySelector('[data-cuenta-revisar]').addEventListener('click', () => ejecutar(() => consultar(instancia.currentUser, true)));
  panel.querySelector('[data-cuenta-salir]').addEventListener('click', () => ejecutar(async () => {
    cerrarAccesoTemporal();
    await auth.signOut(instancia);
  }));
}
