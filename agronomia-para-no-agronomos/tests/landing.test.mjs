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

test("opens Stripe directly and retains the attempt used by the aula", async () => {
  assert.match(config, /checkout:[\s\S]*?enabled:\s*true/);
  const enrollment = await readFile(new URL("inscripcion.js", root), "utf8");
  assert.match(enrollment, /request\("status"\)/);
  assert.match(enrollment, /count === 1 \? "Solo queda 1 cupo" : "Solo quedan " \+ count \+ " cupos"/);
  assert.match(html, /data-course-offer-label>Oferta del curso/);
  assert.match(html, /data-offer-saving hidden>Ahorras/);
  assert.match(enrollment, /request\("checkout", \{ attemptId \}\)/);
  assert.match(enrollment, /remember\(storageKey, \{ url: url.href, deadline: .*?, attemptId \}\)/);
  assert.match(enrollment, /location\.assign\(url\.href\)/);
  assert.doesNotMatch(html + enrollment, /data-stripe-dialog|data-purchase-dialog|Continuar a Stripe|showModal\(/i);
  assert.doesNotMatch(html + js + config, /js\.stripe\.com|sk_(?:live|test)_|whsec_/i);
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
  assert.match(enrollment, /window\.agPx\?\.checkoutIniciado\(\);\s*await openStripe\(\);/);
  assert.match(html, /<script src="\.\/inscripcion\.js\?v=pixel-1"><\/script>/);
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
