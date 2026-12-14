import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const [source, html, enrollment, styles] = await Promise.all(
  ["regalo.js", "index.html", "inscripcion.js", "regalo.css"].map((name) => readFile(new URL(name, root), "utf8")),
);

const BROWSER = "3f2b8c1e-9a4d-4c5e-8f6a-1b2c3d4e5f60";
const API = "https://api.agrotecamerican.com/agronomia/regalo/apartar";
const HOUR = 3_600_000;
const flush = () => new Promise((resolve) => setImmediate(resolve));

function element(extra = {}) {
  const listeners = {};
  return {
    hidden: true,
    inert: false,
    textContent: "",
    dataset: {},
    style: {},
    focused: 0,
    addEventListener(type, run) { (listeners[type] ??= []).push(run); },
    fire(type, event = {}) { for (const run of listeners[type] ?? []) run({ target: this, ...event }); },
    focus() { this.focused++; },
    closest: () => null,
    ...extra,
  };
}

// The gift server: one window per browser, opened the first time it is asked for and never renewed.
function server({ refuse = false } = {}) {
  const windows = new Map();
  return {
    windows,
    answer(body, now) {
      if (refuse) return { status: 409, data: { error: "sin_lugares" } };
      let window = windows.get(body.navegadorId);
      if (!window) windows.set(body.navegadorId, window = { opened: now, expires: now + HOUR, claimed: false });
      if (now >= window.expires) return { status: 409, data: { error: "regalo_vencido" } };
      if (body.reclamar) window.claimed = true;
      return {
        status: 200,
        data: {
          token: "token-" + body.navegadorId.slice(0, 8),
          venceEn: new Date(window.expires).toISOString(),
          ahora: new Date(now).toISOString(),
          cursoRegaloSlug: "tomatillo",
          reclamada: window.claimed,
        },
      };
    },
  };
}

// The landing with only what regalo.js touches, a clock under the test's control and the gift server above.
function landing({ gifts = server(), storage = new Map(), clock = Date.parse("2026-12-11T18:00:00Z"), reducedMotion = false } = {}) {
  let monotonic = 50_000;
  let nextId = 1;
  const timers = [];
  const requests = [];
  const appended = [];
  const observers = [];
  const box = element();
  const accept = element();
  const ribbon = element({ offsetHeight: 44 });
  const payment = element();
  const promises = [element(), element()];
  const clocks = [element(), element()];
  const covered = [element(), element()];
  const classes = new Set();
  const properties = {};
  const scrolls = [];
  box.querySelector = (selector) => (selector === "[data-ag-regalo-aceptar]" ? accept : null);
  const root = {
    classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), contains: (name) => classes.has(name) },
    style: { overflow: "", setProperty: (name, value) => { properties[name] = value; } },
  };
  const documentListeners = {};
  const windowListeners = {};
  const document = {
    documentElement: root,
    visibilityState: "visible",
    activeElement: null,
    openDialog: null,
    body: { append: (node) => appended.push(node) },
    querySelector(selector) {
      if (selector === "[data-ag-regalo]") return box;
      if (selector === "[data-ag-gano]") return ribbon;
      if (selector === "[data-pay-modal]") return payment;
      if (selector === "dialog[open]") return this.openDialog;
      if (selector === "[data-ag-confeti]") return appended.find((node) => "agConfeti" in node.dataset && !node.removed) ?? null;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === "[data-ag-regalo-promesa]") return promises;
      if (selector === "[data-ag-regalo-reloj]") return clocks;
      if (selector.startsWith("body > ")) return covered;
      return [];
    },
    addEventListener(type, run) { (documentListeners[type] ??= []).push(run); },
    createElement: () => ({
      dataset: {}, style: {}, setAttribute() {}, remove() { this.removed = true; },
      getContext: () => new Proxy({}, { get: () => () => {} }),
    }),
  };
  const context = {
    AGROTEC_COURSE_CONFIG: { checkout: { enabled: true, apiBase: "https://api.agrotecamerican.com/agronomia" } },
    document,
    crypto: { randomUUID: () => BROWSER },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) },
    performance: { now: () => monotonic },
    Date: { now: () => clock, parse: Date.parse },
    AbortController,
    MutationObserver: class { constructor(run) { observers.push(run); } observe() {} },
    matchMedia: () => ({ matches: reducedMotion }),
    requestAnimationFrame: () => 0,
    innerWidth: 390,
    innerHeight: 800,
    devicePixelRatio: 2,
    scrollTo: (options) => scrolls.push(options),
    addEventListener(type, run) { (windowListeners[type] ??= []).push(run); },
    setTimeout(run, delay = 0) { const id = nextId++; timers.push({ id, at: monotonic + delay, run }); return id; },
    clearTimeout(id) { const index = timers.findIndex((timer) => timer.id === id); if (index >= 0) timers.splice(index, 1); },
    async fetch(url, options) {
      const body = JSON.parse(options.body);
      requests.push({ url, options, body });
      const { status, data } = gifts.answer(body, clock);
      return { ok: status < 400, status, json: async () => data };
    },
  };
  context.window = context;
  vm.runInNewContext(source, context);

  return {
    box, accept, ribbon, payment, promises, clocks, covered, classes, properties, requests, appended, scrolls, storage, gifts, document,
    window: context,
    get clock() { return clock; },
    // A change of the computer's clock moves Date.now() but not the monotonic clock.
    shiftWallClock(ms) { clock += ms; },
    async advance(ms) {
      const end = monotonic + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const due = timers[0];
        if (!due || due.at > end) break;
        timers.shift();
        clock += due.at - monotonic;
        monotonic = due.at;
        due.run();
        await flush();
      }
      clock += end - monotonic;
      monotonic = end;
      await flush();
    },
    paymentToggled(open) { payment.hidden = !open; for (const run of observers) run(); },
  };
}

test("the offer opens once, with the server's hour, and accepting it starts the countdown", async () => {
  const page = landing();
  await page.advance(1_499);
  assert.equal(page.requests.length, 0, "the offer waits a moment after the page opens");
  await page.advance(1);
  assert.equal(page.requests.length, 1);
  assert.equal(page.requests[0].url, API);
  assert.deepEqual(page.requests[0].body, { navegadorId: BROWSER });
  assert.equal(page.requests[0].options.credentials, "omit");

  // The window names the gift and the time left; the page behind it is out of reach.
  assert.equal(page.box.hidden, false);
  assert.equal(page.accept.focused, 1);
  assert.equal(page.window.document.documentElement.style.overflow, "hidden");
  assert.ok(page.covered.every((node) => node.inert));
  assert.deepEqual(page.clocks.map((node) => node.textContent), ["60:00", "60:00"]);
  assert.equal(page.ribbon.hidden, true);
  assert.ok(page.promises.every((node) => node.hidden));

  page.accept.fire("click");
  await page.advance(0);
  // Accepting closes the window, claims the offer, throws confetti and shows the countdown on top of the page.
  assert.equal(page.box.hidden, true);
  assert.ok(page.covered.every((node) => !node.inert));
  assert.equal(page.window.document.documentElement.style.overflow, "");
  assert.deepEqual(page.requests[1].body, { navegadorId: BROWSER, reclamar: true });
  assert.equal(page.gifts.windows.get(BROWSER).claimed, true);
  assert.equal(page.appended.filter((node) => "agConfeti" in node.dataset).length, 1);
  assert.equal(page.scrolls.length, 1);
  assert.equal(page.ribbon.hidden, false);
  assert.ok(page.classes.has("ag-regalo-activo"));
  assert.equal(page.properties["--ag-gano-h"], "44px");
  assert.ok(page.promises.every((node) => !node.hidden));
  assert.equal(JSON.parse(page.storage.get("agrotec:regalo:tomatillo")).navegadorId, BROWSER);

  await page.advance(60_000);
  assert.deepEqual(page.clocks.map((node) => node.textContent), ["59:00", "59:00"]);
  // Moving the computer's clock back does not add time to the offer.
  page.shiftWallClock(-600_000);
  await page.advance(1_000);
  assert.equal(page.clocks[0].textContent, "58:59");
  page.shiftWallClock(600_000);

  // The payment carries the offer while its hour is open.
  assert.deepEqual({ ...(await page.window.agRegalo.datosCheckout()) }, { navegadorId: BROWSER, reservaRegalo: "token-3f2b8c1e" });

  // The countdown steps aside while the payment form is open.
  page.paymentToggled(true);
  assert.equal(page.ribbon.hidden, true);
  page.paymentToggled(false);
  assert.equal(page.ribbon.hidden, false);

  await page.advance(HOUR);
  // When the hour ends, the offer is gone and the payment no longer carries it.
  assert.equal(page.ribbon.hidden, true);
  assert.ok(!page.classes.has("ag-regalo-activo"));
  assert.ok(page.promises.every((node) => node.hidden));
  assert.deepEqual({ ...(await page.window.agRegalo.datosCheckout()) }, { navegadorId: BROWSER });
});

test("coming back keeps the same hour: the countdown returns and the offer is not shown again", async () => {
  const gifts = server();
  const storage = new Map();
  const first = landing({ gifts, storage });
  await first.advance(1_500);
  first.accept.fire("click");
  await first.advance(20 * 60_000);

  const again = landing({ gifts, storage, clock: first.clock });
  await again.advance(1_500);
  assert.equal(again.requests[0].body.navegadorId, BROWSER);
  assert.equal(again.box.hidden, true);
  assert.equal(again.ribbon.hidden, false);
  // Twenty minutes and the moment the page takes to ask have gone by.
  assert.equal(again.clocks[1].textContent, "39:59");
  assert.equal(gifts.windows.size, 1);
});

test("closing the offer keeps the countdown, and a refused offer shows nothing", async () => {
  const page = landing({ reducedMotion: true });
  await page.advance(1_500);
  page.box.fire("click", { target: { closest: (selector) => (selector === "[data-ag-regalo-cerrar]" ? {} : null) } });
  assert.equal(page.box.hidden, true);
  assert.equal(page.ribbon.hidden, false);
  assert.equal(page.storage.has("agrotec:regalo:tomatillo"), false);
  assert.equal((await page.window.agRegalo.datosCheckout()).reservaRegalo, "token-3f2b8c1e");

  const full = landing({ gifts: server({ refuse: true }) });
  await full.advance(1_500);
  assert.equal(full.box.hidden, true);
  assert.equal(full.ribbon.hidden, true);
  assert.ok(full.promises.every((node) => node.hidden));
  assert.deepEqual({ ...(await full.window.agRegalo.datosCheckout()) }, { navegadorId: BROWSER });
});

test("the offer waits while the payment or another window of the page is open", async () => {
  const page = landing();
  page.payment.hidden = false;
  await page.advance(1_500);
  assert.equal(page.requests.length, 0);
  page.paymentToggled(false);
  await page.advance(0);
  assert.equal(page.box.hidden, false);

  const demo = landing();
  demo.document.openDialog = {};
  await demo.advance(1_500);
  assert.equal(demo.box.hidden, true);
});

test("the landing wires the offer, the countdown and the payment together", () => {
  // The countdown's button is one more «Inscribirme»: the payment script collects it when the page loads.
  const ribbon = html.match(/<div class="ag-gano" data-ag-gano hidden>[\s\S]*?<\/div>/)?.[0];
  assert.ok(ribbon, "Missing countdown ribbon");
  assert.match(ribbon, /<button class="ag-gano__boton js-buy" type="button"><span data-buy-label>Inscribirme<\/span><\/button>/);
  assert.match(ribbon, /data-ag-regalo-reloj role="timer"/);
  assert.ok(html.indexOf('data-ag-gano') < html.indexOf('<script src="./inscripcion.js'));

  const offer = html.match(/<div class="ag-regalo" data-ag-regalo role="dialog" aria-modal="true"[^>]*hidden>[\s\S]*?\n    <\/div>\r?\n/)?.[0];
  assert.ok(offer, "Missing gift offer");
  assert.match(offer, /<img src="\.\/assets\/tomatillo-portada\.webp"/);
  assert.match(offer, />Curso de regalo</);
  assert.match(offer, /Llévate gratis el curso Nutrición y manejo integral del tomatillo/);
  assert.match(offer, /Paga <strong>Agronomía para no agrónomos<\/strong> antes de que termine el contador/);
  assert.match(offer, /<span>Tiempo restante<\/span><strong data-ag-regalo-reloj role="timer"><\/strong>/);
  assert.match(offer, /data-ag-regalo-aceptar>Quiero mi lugar</);
  assert.match(offer, /data-ag-regalo-cerrar>Ahora no</);
  assert.match(offer, /ficha de OXXO/);

  // The lines that promise the gift next to the price start hidden.
  const promises = [...html.matchAll(/<li data-ag-regalo-promesa hidden>/g)];
  assert.equal(promises.length, 2);
  assert.match(styles, /\[data-ag-regalo-promesa\]\[hidden\] \{ display: none !important; \}/);

  assert.match(html, /<link rel="stylesheet" href="\.\/regalo\.css\?v=1" \/>/);
  assert.match(html, /<script src="\.\/inscripcion\.js\?v=pago-\d+"><\/script>\s*<script src="\.\/regalo\.js\?v=1"><\/script>/);
  // The payment asks the offer for its data before asking for the form.
  assert.match(enrollment, /const gift = await giftData\(\);[\s\S]*?request\("checkout",\s*\{\s*attemptId, ui: "embedded", \.\.\.\(visitorId \? \{ visitorId \} : \{\}\), \.\.\.gift,/);
  assert.match(enrollment, /async function giftData\(\) \{\s*try \{\s*const data = await window\.agRegalo\?\.datosCheckout\(\);/);
});
