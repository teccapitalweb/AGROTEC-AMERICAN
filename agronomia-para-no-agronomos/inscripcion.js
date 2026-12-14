(() => {
  "use strict";

  const config = window.AGROTEC_COURSE_CONFIG?.checkout;
  const controls = [...document.querySelectorAll(".js-buy")];
  if (!controls.length) return;

  const storageKey = "agrotec-agronomia-checkout";
  const attemptKey = storageKey + "-attempt";
  const promotionKey = storageKey + "-promotion";
  const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
  const api = config?.enabled && config.apiBase ? new URL(config.apiBase.replace(/\/$/, "") + "/", location.href) : null;
  // El pago se completa dentro de la página, en un formulario que ocupa toda la pantalla del teléfono.
  const modal = document.querySelector("[data-pay-modal]");
  const mount = modal?.querySelector("[data-pay-mount]");
  const loading = modal?.querySelector("[data-pay-status]");
  const failure = modal?.querySelector("[data-pay-error]");
  const closeButton = modal?.querySelector("[data-pay-close]");
  const paymentAmount = modal?.querySelector("[data-pay-amount]");
  const retry = failure?.querySelector("[data-pay-retry]");
  const sessionPattern = /^cs_(?:test_|live_)?[A-Za-z0-9_]{1,135}$/;
  const exitOffer = window.agOfertaSalida?.mount({
    request,
    canShow: () => modal?.hidden && document.visibilityState === "visible"
      && !document.querySelector("dialog[open], [data-ag-regalo]:not([hidden])"),
    accept: startPromotion,
  });
  let pending = false;
  let attempt;
  let checkout = null;
  let opening = 0;
  let opener = null;
  let stripeScript = null;
  let stripe = null;
  let covered = [];
  let mountedPayment;
  let promotion = read(promotionKey);

  function read(key) {
    try { return JSON.parse(sessionStorage.getItem(key)); }
    catch { return null; }
  }

  function remember(key, value) {
    try {
      if (value) sessionStorage.setItem(key, JSON.stringify(value));
      else sessionStorage.removeItem(key);
    } catch {
      // The aula can still recover a confirmed registration by email.
    }
  }

  function rememberPromotion(selected) {
    promotion = selected;
    remember(promotionKey, selected);
  }

  function checkoutAttempt(renew) {
    if (!renew) {
      const saved = attempt || read(attemptKey);
      if (UUID.test(saved?.id) && saved.until > Date.now()) return saved.id;
      const session = read(storageKey);
      if (UUID.test(session?.attemptId) && session.deadline > Date.now()) return session.attemptId;
    }
    attempt = { id: crypto.randomUUID(), until: Date.now() + 3_600_000 };
    remember(attemptKey, attempt);
    return attempt.id;
  }

  async function request(path, body) {
    const response = await fetch(new URL(path, api), {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(body ? 20_000 : 8_000),
      ...(body ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      } : {}),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      throw Object.assign(new Error("No se pudo abrir el pago."), {
        code: result?.code ?? (typeof result?.error === "string" ? result.error : result?.error?.code),
      });
    }
    return result;
  }

  // Stripe solo se carga cuando alguien abre el pago: una visita que no compra no lo descarga.
  function loadStripe() {
    if (window.Stripe) return Promise.resolve();
    stripeScript ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://js.stripe.com/dahlia/stripe.js";
      script.onload = resolve;
      script.onerror = () => {
        stripeScript = null;
        script.remove();
        reject(new Error("Stripe no cargó."));
      };
      document.head.append(script);
    });
    return stripeScript;
  }

  // The gift offer travels with the payment while its hour is open; only the server decides whether it is won.
  async function giftData() {
    try {
      const data = await window.agRegalo?.datosCheckout();
      return data && typeof data === "object" ? data : {};
    } catch {
      return {};
    }
  }

  async function openPayment(turn, renew = false) {
    const selected = promotion;
    const previousPayment = read(storageKey);
    const attemptId = selected?.attemptId ?? checkoutAttempt(renew);
    const started = performance.now();
    const visitorId = window.agVisita?.visitante();
    const gift = await giftData();
    let result;
    try {
      [result] = await Promise.all([
        request("checkout", {
          attemptId, ui: "embedded", ...(visitorId ? { visitorId } : {}), ...gift,
          ...(selected ? { promocionSalida: selected.promocionSalida } : {}),
        }),
        loadStripe(),
      ]);
    } catch (error) {
      if (!selected && turn === opening && error.code === "sesion_cerrada" && !renew) return openPayment(turn, true);
      throw error;
    }
    if (turn !== opening) return;
    const lifetime = Date.parse(result.expiresAt) - Date.parse(result.serverTime);
    const remaining = lifetime - (performance.now() - started);
    // Stripe's key for the form is opaque (it carries characters such as %): only its start and size are checked.
    if (typeof result.clientSecret !== "string" || !/^cs_(?:live|test)_[\x21-\x7e]{8,2000}$/.test(result.clientSecret) ||
        !Number.isFinite(remaining) || remaining <= 0 || lifetime > 3_605_000) {
      throw new Error("Respuesta de pago inválida.");
    }
    const validAmount = result.currency === "MXN" && Number.isSafeInteger(result.amountCents) && result.amountCents > 0;
    if (selected && (!validAmount || result.amountCents !== selected.promocionSalida.ofertaCentavos
        || !sessionPattern.test(result.sessionId))) {
      throw Object.assign(new Error("El importe de Stripe no coincide con la promoción."), { code: "importe_promocion_invalido" });
    }
    stripe ??= window.Stripe(config.publishableKey);
    const create = stripe.createEmbeddedCheckoutPage ?? stripe.initEmbeddedCheckout;
    const form = await create.call(stripe, { fetchClientSecret: async () => result.clientSecret });
    // Closing the form while it loads leaves nothing mounted behind.
    if (turn !== opening) {
      form.destroy();
      return;
    }
    const promotional = Boolean(selected || (previousPayment?.attemptId === attemptId && previousPayment.promotional));
    // Mantiene el intento asociado al aula si Stripe devuelve al comprador tras el pago.
    remember(storageKey, { deadline: Date.now() + remaining, attemptId, ...(promotional ? { promotional } : {}) });
    remember(attemptKey, null);
    attempt = null;
    if (paymentAmount && validAmount && window.agOfertaSalida) {
      paymentAmount.textContent = "Total " + window.agOfertaSalida.money(result.amountCents) + " MXN";
      paymentAmount.hidden = false;
    }
    checkout = form;
    loading.hidden = true;
    form.mount(mount);
    mountedPayment = sessionPattern.test(result.sessionId) && validAmount
      ? { attemptId, sessionId: result.sessionId, amountCents: result.amountCents, promotional }
      : null;
    rememberPromotion(null);
  }

  function setBusy(busy) {
    pending = busy;
    for (const button of controls) {
      button.disabled = busy;
      const label = button.querySelector("[data-buy-label]");
      if (label) label.textContent = busy ? "Abriendo el pago…" : "Inscribirme";
      const amount = button.querySelector("[data-buy-amount]");
      if (amount) amount.hidden = busy;
    }
  }

  const messages = document.querySelectorAll("[data-checkout-message]");
  const errors = {
    sin_lugares: "El cupo del curso está completo por el momento.",
    sesion_completada: "Stripe ya recibió este pago. Entra a tu aula desde «Ya compré».",
    inscripcion_no_disponible: "Las inscripciones están cerradas por el momento.",
    precio_no_disponible: "No pudimos consultar el precio. Vuelve a intentar en un momento.",
    promocion_salida_no_disponible: "La promoción ya no está disponible. Puedes volver a abrir el formulario con el precio vigente.",
    importe_promocion_invalido: "Stripe devolvió un importe distinto al de la promoción. Vuelve a intentarlo.",
  };

  function showModal(trigger) {
    opener = trigger;
    // What stays behind the form cannot be reached with the keyboard or a screen reader.
    covered = [...document.querySelectorAll("body > .skip-link, body > header, body > main, body > footer, body > .mobile-buy")]
      .filter((element) => !element.inert);
    for (const element of covered) element.inert = true;
    modal.hidden = false;
    closeButton.focus();
  }

  function closeModal(offerAfterClose = true) {
    if (modal.hidden) return;
    const closedPayment = mountedPayment;
    mountedPayment = null;
    opening++;
    modal.hidden = true;
    for (const element of covered) element.inert = false;
    covered = [];
    if (checkout) {
      try { checkout.destroy(); } catch { /* Stripe already removed it. */ }
      checkout = null;
    }
    mount.replaceChildren();
    setBusy(false);
    window.agVisita?.pagoCerrado();
    opener?.focus();
    if (offerAfterClose) void exitOffer?.consider(closedPayment);
  }

  async function loadPayment() {
    const turn = ++opening;
    setBusy(true);
    failure.hidden = true;
    loading.hidden = false;
    if (paymentAmount) paymentAmount.hidden = true;
    if (retry) {
      retry.textContent = "Reintentar";
      retry.hidden = false;
    }
    try {
      await openPayment(turn);
    } catch (error) {
      if (turn !== opening) return;
      loading.hidden = true;
      if (promotion && ["promocion_salida_no_disponible", "sesion_completada", "sesion_cerrada"].includes(error.code)) {
        rememberPromotion(null);
        if (retry) retry.textContent = "Revisar precio actual";
      }
      if (retry && error.code === "sesion_completada") retry.hidden = true;
      failure.querySelector("p").textContent = errors[error.code] || "No pudimos abrir el pago. Revisa tu conexión y vuelve a intentar.";
      failure.hidden = false;
    } finally {
      if (turn === opening) setBusy(false);
    }
  }

  async function enroll(event) {
    if (pending) return;
    exitOffer?.cancel();
    for (const message of messages) message.hidden = true;
    if (!api || !modal || !config.publishableKey) {
      const local = event.currentTarget.closest("[data-payment-area]")?.querySelector("[data-checkout-message]");
      const message = local || messages[0];
      message.textContent = errors.inscripcion_no_disponible;
      message.hidden = false;
      if (!local) message.scrollIntoView({ block: "nearest" });
      return;
    }
    window.agPx?.checkoutIniciado();
    window.agVisita?.pagoAbierto();
    showModal(event.currentTarget);
    await loadPayment();
  }

  function startPromotion(promocionSalida) {
    if (!modal.hidden || pending) return;
    rememberPromotion({ attemptId: crypto.randomUUID(), promocionSalida });
    window.agVisita?.pagoAbierto();
    showModal(opener);
    void loadPayment();
  }

  for (const button of controls) button.addEventListener("click", enroll);
  closeButton?.addEventListener("click", () => closeModal());
  retry?.addEventListener("click", loadPayment);
  modal?.addEventListener("click", (event) => {
    if (event.target === modal) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal && !modal.hidden) closeModal();
  });

  const places = document.querySelector("[data-enrollment-places]");
  async function refreshPlaces() {
    if (!places) return;
    if (!api) {
      places.textContent = "Inscripción cerrada";
      return;
    }
    try {
      const status = await request("status").catch(() => request("status"));
      const count = status.availablePlaces;
      if (!status.enabled) places.textContent = "Inscripción cerrada";
      else if (!Number.isSafeInteger(count) || count < 0) places.textContent = "Disponibilidad por confirmar";
      else if (count === 0) places.textContent = "Cupo completo";
      else places.textContent = count === 1 ? "Solo queda 1 cupo" : "Solo quedan " + count + " cupos";
    } catch {
      places.textContent = "Disponibilidad por confirmar";
    }
  }

  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    // Coming back from the aula with the browser's back button: the finished form is not shown again.
    if (modal) closeModal(false);
    exitOffer?.cancel();
    setBusy(false);
    refreshPlaces();
  });
  window.addEventListener("online", refreshPlaces);
  refreshPlaces();
})();
