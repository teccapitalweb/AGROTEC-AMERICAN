(() => {
  "use strict";

  const config = window.AGROTEC_COURSE_CONFIG?.checkout;
  const dialog = document.querySelector("[data-stripe-dialog]");
  if (!config?.enabled || !config.apiBase || !dialog) return;

  const api = new URL(config.apiBase.replace(/\/$/, "") + "/", location.href);
  const storageKey = "agrotec-agronomia-checkout";
  const attemptKey = storageKey + "-attempt";
  const timer = dialog.querySelector("[data-stripe-timer]");
  const clock = dialog.querySelector("[data-stripe-clock]");
  const message = dialog.querySelector("[data-stripe-message]");
  const reserve = dialog.querySelector("[data-stripe-create]");
  const proceed = dialog.querySelector("[data-stripe-continue]");
  let cachedStatus;
  let opening;
  let pending = false;
  let soldOut = false;
  let completed = false;
  let tick;
  let session = restore();
  let monotonicEnd = session ? performance.now() + session.deadline - Date.now() : 0;
  let attempt = restoreAttempt();

  function paymentUrl(value) {
    try {
      const url = new URL(value);
      return url.origin === "https://checkout.stripe.com" && url.pathname.startsWith("/c/pay/")
        ? url.href : null;
    } catch {
      return null;
    }
  }

  function restore() {
    try {
      const data = JSON.parse(sessionStorage.getItem(storageKey));
      const url = paymentUrl(data?.url);
      return url && Number.isFinite(data?.deadline) && data.deadline > Date.now()
        ? { url, deadline: data.deadline, attemptId: data.attemptId, resume: data.resume === true } : null;
    } catch {
      return null;
    }
  }

  function remember(resume) {
    if (!session) return;
    session.resume = resume;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(session));
    } catch {
      // The active payment can still continue in this tab.
    }
  }

  function restoreAttempt() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(attemptKey));
      return saved?.id && saved.until > Date.now() ? saved : null;
    } catch {
      return null;
    }
  }

  function checkoutAttempt() {
    if (attempt?.until > Date.now()) return attempt.id;
    attempt = { id: crypto.randomUUID(), until: Date.now() + 3_600_000 };
    try {
      sessionStorage.setItem(attemptKey, JSON.stringify(attempt));
    } catch {
      // Storage may be unavailable in private browsing.
    }
    return attempt.id;
  }

  function finishAttempt() {
    attempt = null;
    try {
      sessionStorage.removeItem(attemptKey);
    } catch {
      // No persisted attempt needs cleanup when storage is disabled.
    }
  }

  async function request(path, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(new URL(path, api), {
        cache: "no-store",
        credentials: "omit",
        ...options,
        signal: controller.signal,
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result) return result;
      const description = result?.mensaje ?? result?.message ?? result?.error?.message ?? result?.error;
      const error = new Error(typeof description === "string" ? description : "");
      error.status = response.status;
      error.code = result?.code ?? result?.error?.code;
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  function status() {
    if (!cachedStatus || cachedStatus.until <= Date.now()) {
      cachedStatus = {
        until: Date.now() + 15_000,
        check: request("status").catch(() => ({ enabled: false })),
      };
    }
    return cachedStatus.check;
  }

  async function available() {
    return (await status()).enabled === true;
  }

  function setMessage(text = "") {
    message.textContent = text;
    message.hidden = !text;
  }

  function paint() {
    clearTimeout(tick);
    const remaining = session ? Math.min(monotonicEnd - performance.now(), session.deadline - Date.now()) : 0;
    if (session && remaining <= 0) {
      session = null;
      setMessage("La sesión de pago venció. Puedes preparar otra cuando estés listo.");
    }

    reserve.hidden = Boolean(session) || completed;
    reserve.disabled = pending || soldOut;
    timer.hidden = !session;
    proceed.hidden = !session;
    if (!session) {
      proceed.removeAttribute("href");
      return;
    }

    const seconds = Math.ceil(remaining / 1_000);
    const minutesText = String(Math.floor(seconds / 60)).padStart(2, "0");
    const secondsText = String(seconds % 60).padStart(2, "0");
    clock.textContent = minutesText + ":" + secondsText;
    proceed.href = session.url;
    if (dialog.open) tick = setTimeout(paint, Math.min(1_000, remaining));
  }

  function open() {
    if (dialog.open) return Promise.resolve(true);
    if (opening) return opening;

    opening = status().then(({ enabled, availablePlaces }) => {
      if (!enabled) return false;
      soldOut = availablePlaces === 0 && !(attempt?.until > Date.now());
      if (!completed) setMessage(soldOut && !session ? "Por el momento no hay cupos disponibles." : "");
      dialog.showModal();
      paint();
      remember(true);
      return true;
    }).finally(() => { opening = null; });
    return opening;
  }

  reserve.addEventListener("click", async () => {
    if (pending || session || soldOut || completed) return;
    pending = true;
    reserve.textContent = "Preparando pago…";
    setMessage();
    paint();

    const started = performance.now();
    try {
      const attemptId = checkoutAttempt();
      const result = await request("checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId }),
      });
      const url = paymentUrl(result.url);
      const lifetime = Date.parse(result.expiresAt) - Date.parse(result.serverTime);
      const remaining = lifetime - (performance.now() - started);
      if (!url || !Number.isFinite(remaining) || remaining <= 0 || lifetime > 3_605_000) {
        throw new Error("Respuesta de pago inválida.");
      }

      session = { url, deadline: Date.now() + remaining, attemptId };
      monotonicEnd = performance.now() + remaining;
      remember(dialog.open);
      finishAttempt();
    } catch (error) {
      if (error.status === 409) {
        cachedStatus = null;
        if (error.code === "sesion_cerrada") finishAttempt();
        if (error.code === "sesion_completada") completed = true;
        if (error.code === "sin_lugares") soldOut = true;
        setMessage(error.message || "No pudimos continuar con esta sesión de pago.");
      } else {
        setMessage("No pudimos preparar el pago. Inténtalo de nuevo en un momento.");
      }
    } finally {
      pending = false;
      reserve.textContent = "Preparar pago";
      paint();
      if (dialog.open && session) proceed.focus();
    }
  });

  proceed.addEventListener("click", (event) => {
    paint();
    if (!session) {
      event.preventDefault();
      reserve.focus();
      return;
    }
    remember(true);
  });

  dialog.addEventListener("close", () => {
    clearTimeout(tick);
    if (!dialog.open) remember(false);
  });

  window.addEventListener("pageshow", () => {
    if (session?.resume && !new URLSearchParams(location.search).has("paid")) void open();
    else if (dialog.open) paint();
  });

  window.agrotecCheckout = Object.freeze({ status, available, open });
  void available();
})();
