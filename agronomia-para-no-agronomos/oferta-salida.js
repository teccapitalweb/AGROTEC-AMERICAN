(() => {
  "use strict";

  const peso = new Intl.NumberFormat("es-MX", {
    style: "currency", currency: "MXN", minimumFractionDigits: 0, maximumFractionDigits: 2,
  });
  const mexicoTime = new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Mexico_City", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const money = (cents) => peso.format(cents / 100);

  function mount({ request, canShow, accept }) {
    const dialog = document.querySelector("[data-ag-exit-offer]");
    if (typeof dialog?.showModal !== "function") return null;

    const button = dialog.querySelector("[data-ag-exit-accept]");
    const dismiss = dialog.querySelector(".ag-exit-offer__dismiss");
    const deadline = dialog.querySelector("[data-ag-exit-deadline]");
    const before = dialog.querySelector("[data-ag-exit-before]");
    const amount = dialog.querySelector("[data-ag-exit-price]");
    const shown = new Set();
    let pending;
    let offer;

    function cancel() {
      pending = null;
      offer = null;
      if (dialog.open) dialog.close();
    }

    dialog.addEventListener("close", () => {
      if (!dialog.open) offer = null;
    });
    button.addEventListener("click", () => {
      if (!offer) return;
      if (offer.expires <= Date.now()) {
        deadline.textContent = "La promoción terminó.";
        button.disabled = true;
        dismiss.focus();
        return;
      }
      const selected = offer;
      cancel();
      accept(selected.promocionSalida);
    });

    async function consider(session) {
      if (!session?.sessionId || session.promotional || shown.has(session.sessionId) || pending || !canShow()) return;
      const { attemptId, sessionId } = session;
      const ticket = Symbol();
      pending = ticket;
      try {
        const quote = await request("promocion-salida", { attemptId, sessionId });
        const expires = Date.parse(quote?.venceEn);
        if (pending !== ticket || !canShow() || quote?.disponible !== true || quote.moneda !== "MXN"
            || quote.anteriorCentavos !== session.amountCents || !Number.isSafeInteger(quote.ofertaCentavos)
            || quote.ofertaCentavos <= 0 || quote.anteriorCentavos - quote.ofertaCentavos !== 7000 || !(expires > Date.now())) return;
        before.textContent = money(quote.anteriorCentavos);
        amount.textContent = money(quote.ofertaCentavos);
        deadline.textContent = "Abre el formulario antes de las " + mexicoTime.format(expires) + " (hora de Ciudad de México).";
        offer = { promocionSalida: { attemptId, sessionId, ofertaCentavos: quote.ofertaCentavos }, expires };
        button.disabled = false;
        dialog.showModal();
        shown.add(sessionId);
      } catch {
        // Si el servidor no confirma la promoción, el formulario permanece cerrado.
      } finally {
        if (pending === ticket) pending = null;
      }
    }

    return { cancel, consider };
  }

  window.agOfertaSalida = { mount, money };
})();
