(() => {
  "use strict";

  const config = window.AGROTEC_COURSE_CONFIG?.checkout;
  const controls = [...document.querySelectorAll(".js-buy")];
  if (!controls.length) return;

  const storageKey = "agrotec-agronomia-checkout";
  const attemptKey = storageKey + "-attempt";
  const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
  const api = config?.enabled && config.apiBase ? new URL(config.apiBase.replace(/\/$/, "") + "/", location.href) : null;
  let pending = false;
  let attempt;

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
      signal: AbortSignal.timeout(8_000),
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

  async function openStripe(renew = false) {
    const attemptId = checkoutAttempt(renew);
    const started = performance.now();
    let result;
    try {
      result = await request("checkout", { attemptId });
    } catch (error) {
      if (error.code === "sesion_cerrada" && !renew) return openStripe(true);
      throw error;
    }
    const url = new URL(result.url);
    const lifetime = Date.parse(result.expiresAt) - Date.parse(result.serverTime);
    const remaining = lifetime - (performance.now() - started);
    if (url.origin !== "https://checkout.stripe.com" || !url.pathname.startsWith("/c/pay/") ||
        !Number.isFinite(remaining) || remaining <= 0 || lifetime > 3_605_000) {
      throw new Error("Respuesta de pago inválida.");
    }
    remember(storageKey, { url: url.href, deadline: Date.now() + remaining, attemptId });
    remember(attemptKey, null);
    attempt = null;
    location.assign(url.href);
  }

  function setBusy(busy) {
    pending = busy;
    for (const button of controls) {
      button.disabled = busy;
      const label = button.querySelector("[data-buy-label]");
      if (label) label.textContent = busy ? "Abriendo Stripe…" : "Inscribirme";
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
  };

  async function enroll(event) {
    if (pending) return;
    for (const message of messages) message.hidden = true;
    const local = event.currentTarget.closest("[data-payment-area]")?.querySelector("[data-checkout-message]");
    const message = local || messages[0];
    setBusy(true);
    try {
      if (!api) throw Object.assign(new Error(), { code: "inscripcion_no_disponible" });
      window.agPx?.checkoutIniciado();
      await openStripe();
    } catch (error) {
      message.textContent = errors[error.code] || "No pudimos abrir Stripe. Vuelve a intentar.";
      message.hidden = false;
      if (!local) message.scrollIntoView({ block: "nearest" });
      setBusy(false);
    }
  }

  for (const button of controls) button.addEventListener("click", enroll);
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
    setBusy(false);
    refreshPlaces();
  });
  window.addEventListener("online", refreshPlaces);
  refreshPlaces();
})();
