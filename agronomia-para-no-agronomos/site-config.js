window.AGROTEC_COURSE_CONFIG = Object.freeze({
  course: {
    slug: "agronomia-para-no-agronomos",
    title: "Agronomía para no agrónomos",
    modality: "Online",
    format: "Clases grabadas",
    durationHours: 5,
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
    enabled: false,
    phase: "preview",
    apiBase: "https://api.agrotecamerican.com/agronomia",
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
