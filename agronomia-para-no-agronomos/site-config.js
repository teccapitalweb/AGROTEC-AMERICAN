window.AGROTEC_COURSE_CONFIG = Object.freeze({
  course: {
    slug: "agronomia-para-no-agronomos",
    title: "Agronomía para no agrónomos",
    modality: "Online",
    format: "Clases grabadas",
    durationHours: 6,
    access: "Sin vencimiento",
    certificate: "Certificado digital IPCIL",
  },
  pricing: {
    currency: "MXN",
    apiUrl: "https://tec-capital-cursos.teccapitalweb.workers.dev/precios/agronomia",
    currentAmountMinor: 55000,
    referenceAmountMinor: 105000,
    referenceValidated: true,
    offerLabel: "Precio de lanzamiento",
    offerVersion: "agro-2026-01",
  },
  promotion: {
    enabled: false,
    mode: "none",
    startsAt: null,
    expiresAt: null,
    serverAuthoritative: true,
  },
  checkout: {
    enabled: true,
    apiBase: "https://api.agrotecamerican.com/agronomia",
    // Llave pública de Stripe: identifica la cuenta que cobra y no permite mover dinero.
    publishableKey: "pk_live_51TMAcSA7If2CqXs9NuKsM1cVT9n5agProkMR8HFiT6QTXzS0g9PtiokZ4cpT1Qo3rk9bbsrZHx9sOUbE9UEOjgGs00n1OM3Y9b",
  },
  instructor: {
    name: "Ing. Irene del Pilar García Pérez",
    shortBio:
      "Ingeniera Agrónoma especialista en Recursos Naturales, con más de 15 años de experiencia profesional.",
  },
  certificate: {
    issuer: "IPCIL",
    verifiableFolio: true,
    automaticOnPayment: false,
    note:
      "Sujeto al mecanismo autorizado de emisión, aprobación y validación de IPCIL.",
  },
});
