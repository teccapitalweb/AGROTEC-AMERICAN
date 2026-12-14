import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const [html, css, js, config] = await Promise.all([
  readFile(new URL("index.html", root), "utf8"),
  readFile(new URL("styles.css", root), "utf8"),
  readFile(new URL("app.js", root), "utf8"),
  readFile(new URL("site-config.js", root), "utf8"),
]);

test("renders the confirmed course facts from central configuration", () => {
  assert.match(config, /modality:\s*"Online"/);
  assert.match(config, /durationHours:\s*6/);
  assert.match(config, /currentAmountMinor:\s*55000/);
  assert.match(config, /referenceAmountMinor:\s*105000/);
  assert.match(config, /access:\s*"Sin vencimiento"/);
});

test("opens the payment inside the page and retains the attempt used by the aula", async () => {
  assert.match(config, /checkout:[\s\S]*?enabled:\s*true/);
  assert.match(config, /publishableKey:\s*"pk_live_[A-Za-z0-9]+"/);
  const enrollment = await readFile(new URL("inscripcion.js", root), "utf8");
  assert.match(enrollment, /request\("status"\)/);
  assert.match(enrollment, /count === 1 \? "Solo queda 1 cupo" : "Solo quedan " \+ count \+ " cupos"/);
  assert.match(html, /data-course-offer-label>Oferta del curso/);
  assert.match(html, /data-offer-saving hidden>Ahorras/);
  // The server is asked for a payment that opens inside the page, never for a page of its own.
  assert.match(enrollment, /request\("checkout",\s*\{\s*attemptId, ui: "embedded", \.\.\.\(visitorId \? \{ visitorId \} : \{\}\), \.\.\.gift,/);
  assert.match(enrollment, /remember\(storageKey, \{ deadline: Date\.now\(\) \+ remaining, attemptId(?:,|\s*\})/);
  // Stripe's key for the form is opaque: the real ones carry % among letters and digits.
  const accepted = enrollment.match(/!(\/\^cs_.+?\$\/)\.test\(result\.clientSecret\)/)?.[1];
  assert.ok(accepted, "Missing the check of the key of the payment form");
  const key = new RegExp(accepted.slice(1, -1));
  assert.ok(key.test("cs_live_a1B2c3D4e5_secret_fidwbEhqYWAnPydgaGdgYWFgYScpJ2lkfGpwcVF8dWAnPyd2bGtiaWBabHFgaCcpJ3dgYWx3YGZxSmtGamh1aWBxbGprJz8nZGlyZHx2J3gl%2F%3D"));
  assert.ok(key.test("cs_test_a1B2c3D4e5_secret_abc123"));
  for (const wrong of ["", "pi_live_a1B2c3D4e5_secret_abc", "cs_live_", "cs_live_a1B2c3D4 e5_secret", "cs_live_a1B2c3D4\ne5_secret", "https://checkout.stripe.com/c/pay/cs_live_a1B2c3D4"]) {
    assert.equal(key.test(wrong), false, wrong);
  }
  assert.match(enrollment, /stripe\.createEmbeddedCheckoutPage \?\? stripe\.initEmbeddedCheckout/);
  assert.match(enrollment, /form\.mount\(mount\)/);
  assert.doesNotMatch(enrollment, /location\.assign|location\.href\s*=|window\.open|checkout\.stripe\.com/);
  // Closing the form removes Stripe's form, and a slow answer never mounts on a closed form.
  assert.match(enrollment, /function closeModal\([^)]*\) \{[\s\S]*?opening\+\+;[\s\S]*?checkout\.destroy\(\)[\s\S]*?mount\.replaceChildren\(\);/);
  assert.match(enrollment, /if \(turn !== opening\) \{\s*form\.destroy\(\);\s*return;\s*\}/);

  const modal = html.match(/<div class="pay-modal" data-pay-modal role="dialog" aria-modal="true" aria-labelledby="pay-modal-title" hidden>[\s\S]*?\r?\n    <\/div>\r?\n/)?.[0];
  assert.ok(modal, "Missing payment form");
  assert.match(modal, /<h2 id="pay-modal-title">Completa tu pago<\/h2>/);
  assert.match(modal, /data-pay-close aria-label="Cerrar el pago"/);
  assert.match(modal, /data-pay-status role="status">Preparando tu inscripción…/);
  assert.match(modal, /data-pay-retry>Reintentar</);
  assert.match(modal, /<div data-pay-mount><\/div>/);
  // It is a plain layer, not a <dialog>: the bank's verification window has to appear above it.
  assert.doesNotMatch(html + enrollment, /<dialog[^>]*data-pay|showModal\(\)/);
  // On a phone the form takes the whole screen.
  const phone = css.match(/@media \(max-width: 640px\) \{\s*\.pay-modal \{[\s\S]*?\n\}/)?.[0];
  assert.ok(phone, "Missing phone layout of the payment form");
  assert.match(phone, /\.pay-modal__card \{[^}]*height: 100dvh;[^}]*border-radius: 0;/);
  assert.match(phone, /\.pay-modal \{[^}]*padding: 0;/);
  assert.match(css, /html:has\(\.pay-modal:not\(\[hidden\]\)\) \{ overflow: hidden; \}/);
  // Stripe loads only when the payment opens, and no secret ever reaches the page.
  assert.doesNotMatch(html + js + config, /js\.stripe\.com/);
  assert.match(enrollment, /script\.src = "https:\/\/js\.stripe\.com\/dahlia\/stripe\.js";/);
  assert.doesNotMatch(html + js + config + enrollment, /sk_(?:live|test)_|rk_(?:live|test)_|whsec_/i);
});

test("reports each visit of the published page to the Tec Capital panel", async () => {
  const visits = await readFile(new URL("visitas.js", root), "utf8");
  assert.match(html, /<script src="\.\/visitas\.js\?v=1"><\/script>\s*<script src="\.\/oferta-salida\.js\?v=\d+"><\/script>\s*<script src="\.\/inscripcion\.js\?v=pago-\d+"><\/script>/);
  const open = (hostname, { search = "", referrer = "", stored = null, agent = "Mozilla/5.0 (Windows NT 10.0)" } = {}) => {
    const sent = [];
    const listeners = {};
    const store = new Map(stored ? [["agrotec:cursos:visitante", stored]] : []);
    let clock = 1_000;
    const video = { addEventListener: (name, run) => { listeners[name] = run; } };
    const window = {
      innerHeight: 800,
      addEventListener: (name, run) => { listeners[name] = run; },
    };
    const context = {
      window, URL, URLSearchParams,
      location: { hostname, host: hostname, pathname: "/agronomia-para-no-agronomos/", search },
      document: {
        referrer, visibilityState: "visible",
        querySelector: (selector) => (selector === ".hero video" ? video : null),
        querySelectorAll: () => [],
        addEventListener: (name, run) => { listeners[name] = run; },
      },
      navigator: { userAgent: agent, maxTouchPoints: 0 },
      crypto: { randomUUID: () => crypto.randomUUID() },
      localStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
      performance: { now: () => clock },
      Date: { now: () => 1_800_000_000_000 + clock },
      setInterval: () => 0,
      fetch: (url, options) => { sent.push({ url, options, data: JSON.parse(options.body) }); return Promise.resolve(); },
    };
    vm.runInNewContext(visits, context);
    return { window, sent, listeners, store, wait: (ms) => { clock += ms; } };
  };

  const page = open("agrotecamerican.com", { search: "?utm_source=fb&utm_medium=paid&utm_campaign=Agronom%C3%ADa%20dic", agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148" });
  assert.equal(page.sent.length, 1);
  const [first] = page.sent;
  assert.equal(first.url, "https://tec-capital-cursos.teccapitalweb.workers.dev/visit-events");
  assert.equal(first.options.method, "POST");
  assert.equal(first.options.credentials, "omit");
  assert.equal(first.options.headers["Content-Type"], "text/plain;charset=UTF-8");
  // Exactly the fields the panel accepts: one more or one less and it rejects the visit.
  assert.deepEqual(Object.keys(first.data), ["course", "session", "visitor", "source", "paid", "campaign", "device", "age", "visible",
    "sections", "plays", "watched", "playAt", "forms", "formAt"]);
  const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
  assert.match(first.data.session, uuid);
  assert.match(first.data.visitor, uuid);
  assert.notEqual(first.data.session, first.data.visitor);
  assert.deepEqual({ ...first.data, session: "", visitor: "" }, {
    course: "agronomia", session: "", visitor: "", source: "facebook", paid: 1, campaign: "Agronomía dic", device: "phone",
    age: 0, visible: 0, sections: {}, plays: 0, watched: 0, playAt: null, forms: 0, formAt: null,
  });
  assert.equal(page.store.get("agrotec:cursos:visitante"), first.data.visitor);
  assert.equal(page.window.agVisita.visitante(), first.data.visitor);

  // Playing the video and opening the payment are told at once, with running totals.
  page.wait(4_000);
  page.listeners.play();
  page.wait(6_000);
  page.listeners.pause();
  page.wait(2_000);
  page.window.agVisita.pagoAbierto();
  page.wait(3_000);
  page.window.agVisita.pagoCerrado();
  page.listeners.pagehide();
  const last = page.sent.at(-1).data;
  assert.equal(last.session, first.data.session);
  assert.deepEqual([last.plays, last.playAt, last.watched, last.forms, last.formAt], [1, 4_000, 6_000, 1, 12_000]);
  assert.equal(last.visible, 15_000);
  assert.deepEqual(last.sections, { pago: 3_000 });
  assert.ok(new TextEncoder().encode(JSON.stringify(last)).length < 2048);

  // A returning visitor keeps the same anonymous id and starts a new visit.
  const back = open("www.agrotecamerican.com", { stored: first.data.visitor, referrer: "https://www.google.com/" });
  assert.equal(back.sent[0].data.visitor, first.data.visitor);
  assert.notEqual(back.sent[0].data.session, first.data.session);
  assert.deepEqual([back.sent[0].data.source, back.sent[0].data.paid, back.sent[0].data.device], ["google", 0, "desktop"]);

  // A local or preview copy reports nothing and leaves nothing in the browser.
  for (const hostname of ["localhost", "127.0.0.1", "teccapitalweb.github.io"]) {
    const copy = open(hostname);
    assert.equal(copy.sent.length, 0, hostname);
    assert.equal(copy.store.size, 0, hostname);
    assert.equal(copy.window.agVisita, undefined, hostname);
  }
});

test("contains no visit-based or fake urgency mechanism", () => {
  const source = html + js + config;
  assert.doesNotMatch(source, /localStorage|sessionStorage|visitCount|visit_count/i);
  assert.doesNotMatch(source, /12\s*(?:→|->)\s*10|10\s*(?:→|->)\s*8/i);
  assert.match(config, /promotion:[\s\S]*?enabled:\s*false/);
  assert.match(config, /mode:\s*"none"/);
});

test("protects certificate integrity", () => {
  assert.match(html, /muestra ilustrativa y anonimizada/i);
  assert.match(html, /La compra no genera el certificado de forma automática/i);
  assert.match(config, /automaticOnPayment:\s*false/);
  assert.doesNotMatch(html, /MIGUEL ÁNGEL GALICIA GARCÍA|IPCI-AGRO-2026-2880/i);
});

test("ships the five official modules closed by default", () => {
  assert.equal((html.match(/<details class="module">/g) ?? []).length, 5);
  assert.doesNotMatch(html, /<details class="module"\s+open/);
});

test("includes responsive and reduced-motion safeguards", () => {
  assert.match(css, /@media \(max-width: 560px\)/);
  assert.match(css, /@media \(max-width: 360px\)/);
  assert.match(css, /\.hero__visual\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/);
  assert.match(css, /grid-template-areas:\s*"copy" "visual" "purchase"/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /width=device-width, initial-scale=1/);
});

test("keeps Irene's portrait only in the instructor section", () => {
  assert.equal((html.match(/irene-garcia\.png/g) ?? []).length, 1);

  const instructorStart = html.indexOf('id="ponente"');
  const instructorEnd = html.indexOf('id="certificado"');
  assert.ok(instructorStart >= 0, "Missing instructor section");
  assert.ok(instructorEnd > instructorStart, "Missing section after instructor");

  const instructorMarkup = html.slice(instructorStart, instructorEnd);
  assert.match(instructorMarkup, /<img[^>]+src="\.\/assets\/irene-garcia\.png"/);
});

test("embeds the local promotional video with controls and a poster", () => {
  assert.match(html, /<figure class="hero__visual">\s*<video controls playsinline preload="none"/);
  assert.match(html, /poster="\.\/assets\/video-promocional\.webp"/);
  assert.match(html, /<source src="\.\/assets\/video-promocional\.mp4" type="video\/mp4"/);
  assert.ok(existsSync(new URL("assets/video-promocional.webp", root)));
  assert.ok(existsSync(new URL("assets/video-promocional.mp4", root)));
});

test("keeps the shared course sections and a single partner carousel", async () => {
  assert.match(html, /Conoce el curso/);
  assert.match(html, /Ya compré/);
  assert.match(html, /id="certificado"/);
  assert.match(html, /id="inscripcion"/);
  assert.match(html, /Preguntas frecuentes/);
  assert.doesNotMatch(html, /class="aula-acceso"|AgroTec América en cifras|class="course-intro"|class="closing"/i);
  assert.equal((html.match(/data-logo-carousel/g) ?? []).length, 1);
  const carousel = await readFile(new URL("proof-strip.css", root), "utf8");
  assert.match(carousel, /@keyframes logo-carousel/);
  assert.match(carousel, /prefers-reduced-motion/);
  assert.doesNotMatch(html + js + carousel, /Pausar carrusel|Reanudar carrusel|data-carousel-pause/);
});

test("offers the cultivation planner instead of reviews and preserves the certificate layout", () => {
  assert.doesNotMatch(html, /course-reviews|Reseñas de <em>Sinergia Agrícola/);
  assert.match(html, /href="\.\/herramienta\/" data-abrir-demo/);
  assert.match(html, /<dialog class="tool-dialog" data-demo-dialog/);
  assert.doesNotMatch(html, /<iframe[^>]*data-demo-frame[^>]*\ssrc=/);
  assert.match(html, /\.\/assets\/icono-curso\.webp/);
  assert.match(css, /\.certificate-preview img\s*\{[^}]*width:\s*100%[^}]*height:\s*auto/);
});

test("does not advertise a purchasable schema offer while checkout is inactive", () => {
  assert.doesNotMatch(html, /"@type"\s*:\s*"Offer"/);
});

test("uses unique ids and valid in-page anchors", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  const idSet = new Set(ids);
  const anchors = [...html.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
  anchors.forEach((anchor) => assert.ok(idSet.has(anchor), `Missing target for #${anchor}`));
});

test("all local images and fonts referenced by the page exist", () => {
  const assetRefs = new Set([
    ...[...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map((match) => match[1]),
    ...[...css.matchAll(/url\("\.\/(assets\/[^"]+)"\)/g)].map((match) => match[1]),
    ...[...js.matchAll(/"\.\/(assets\/[^"]+)"/g)].map((match) => match[1]),
  ]);
  assetRefs.forEach((asset) => assert.ok(existsSync(new URL(asset, root)), `Missing ${asset}`));
});

test("measures the course with the Meta pixel only on the published page", async () => {
  const block = html.match(/<!-- pixel-cursos:inicio -->\s*<script>([\s\S]*?)<\/script>\s*<!-- pixel-cursos:fin -->/);
  assert.ok(block, "Missing pixel block");
  const visit = (hostname, pathname = "/agronomia-para-no-agronomos/", price = "$1,050") => {
    const scripts = [];
    const window = { AGROTEC_COURSE_CONFIG: { pricing: { currency: "MXN" } } };
    const document = {
      createElement: () => ({}),
      getElementsByTagName: () => [{ parentNode: { insertBefore: (node) => scripts.push(node) } }],
      querySelector: (selector) => (selector === "[data-current-price]" && price ? { textContent: price } : null),
    };
    vm.runInNewContext(block[1], { window, document, location: { hostname, pathname } });
    const events = () => JSON.parse(JSON.stringify(Array.from(window.fbq?.queue ?? [], (call) => Array.from(call))));
    return { window, scripts, events };
  };
  const course = { content_name: "agronomia-para-no-agronomos", content_ids: ["agronomia-para-no-agronomos"], content_type: "product" };

  for (const hostname of ["agrotecamerican.com", "www.agrotecamerican.com"]) {
    const page = visit(hostname);
    assert.equal(page.scripts.length, 1);
    assert.equal(page.scripts[0].src, "https://connect.facebook.net/en_US/fbevents.js");
    assert.equal(page.scripts[0].async, true);
    assert.deepEqual(page.events(), [["init", "2380050672518265"], ["track", "PageView"], ["track", "ViewContent", course]]);
    page.window.agPx.checkoutIniciado();
    page.window.agPx.checkoutIniciado();
    assert.deepEqual(page.events().slice(3), [["track", "InitiateCheckout", { ...course, value: 1050, currency: "MXN" }]]);
  }

  const unpriced = visit("agrotecamerican.com", "/agronomia-para-no-agronomos/index.html", "");
  unpriced.window.agPx.checkoutIniciado();
  assert.deepEqual(unpriced.events().at(-1), ["track", "InitiateCheckout", course]);

  for (const [hostname, pathname] of [["localhost", undefined], ["127.0.0.1", undefined],
    ["teccapitalweb.github.io", "/AGROTEC-AMERICAN/agronomia-para-no-agronomos/"], ["agrotecamerican.com", "/otra-pagina/"]]) {
    const copy = visit(hostname, pathname);
    assert.equal(copy.scripts.length, 0, hostname);
    assert.equal(copy.window.fbq, undefined, hostname);
    assert.equal(copy.window.agPx, undefined, hostname);
  }

  const enrollment = await readFile(new URL("inscripcion.js", root), "utf8");
  assert.match(enrollment, /window\.agPx\?\.checkoutIniciado\(\);\s*window\.agVisita\?\.pagoAbierto\(\);\s*showModal\(event\.currentTarget\);\s*await loadPayment\(\);/);
  assert.match(html, /<script src="\.\/inscripcion\.js\?v=pago-\d+"><\/script>/);
  // The purchase is confirmed in the aula, which reports it: the landing does not.
  assert.doesNotMatch(block[1], /Purchase/);
});

test("the privacy notice declares the Meta pixel the course page loads", async () => {
  const notice = await readFile(new URL("../privacidad.html", root), "utf8");
  assert.match(html, /<a href="\.\.\/privacidad\.html">Aviso de privacidad<\/a>/);
  assert.match(notice, /<strong>Píxel de Meta<\/strong>/);
  assert.match(notice, /<strong>Meta Platforms<\/strong>/);
  assert.doesNotMatch(notice, /No utilizamos cookies de rastreo publicitario/);
  // The aula reports confirmed purchases, so the notice has to say so.
  assert.match(notice, /las visitas, los inicios de pago y las compras/);
  assert.match(notice, /la compra se confirmó y su importe/);
});

test("the privacy notice declares the payment form and the visit statistics of the course page", async () => {
  const notice = await readFile(new URL("../privacidad.html", root), "utf8");
  assert.match(notice, /Versión 1\.4/);
  assert.match(notice, /<strong>Stripe<\/strong> — En las páginas de nuestros cursos, para mostrar el formulario de pago dentro de la misma página/);
  assert.match(notice, /con tarjeta o en OXXO/);
  assert.match(notice, /<strong>Estadísticas de visita<\/strong>/);
  assert.match(notice, /<strong>Tec Capital Web<\/strong>/);
  assert.match(notice, /un identificador al azar, que no contiene tu nombre ni tu correo/);
  assert.match(notice, /tu dirección IP no se conserva/);
  assert.match(notice, /ese identificador se relaciona con tu inscripción/);
});

test("the privacy notice declares the identifier the gift offer keeps", async () => {
  const notice = await readFile(new URL("../privacidad.html", root), "utf8");
  assert.match(notice, /<strong>Curso de regalo<\/strong> — En las páginas de nuestros cursos que ofrecen un curso de regalo por tiempo limitado/);
  assert.match(notice, /el plazo de la oferta empieza la primera vez que la ves y no se renueva/);
  assert.match(notice, /Nuestro servidor conserva solo una huella de ese identificador/);
});
