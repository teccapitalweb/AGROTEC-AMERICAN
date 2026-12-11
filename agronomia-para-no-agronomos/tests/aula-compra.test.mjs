import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const aula = new URL("../aula/", import.meta.url);
const read = (name) => readFile(new URL(name, aula), "utf8");
const PIXEL = "2380050672518265";
const EVENT = "ag_purchase_" + "a1".repeat(32);
const purchase = { monto: 550, moneda: "MXN", eventoId: EVENT };

// The module is browser code: it runs here against a stand-in for the window.
async function loadMeasure() {
  const source = (await read("compra-pixel.js")).replace("export function medirCompra", "function medirCompra");
  return vm.runInNewContext(source + "\nmedirCompra;", {});
}

function fakeWindow(hostname = "agrotecamerican.com", { storage = "works", fbq } = {}) {
  const scripts = [];
  const saved = new Map();
  const window = {
    location: { hostname },
    document: {
      createElement: (tag) => ({ tag }),
      head: { append: (node) => scripts.push(node) },
    },
    localStorage: {
      getItem(key) {
        if (storage === "blocked") throw new Error("blocked");
        return saved.get(key) ?? null;
      },
      setItem(key, value) {
        if (storage === "blocked") throw new Error("blocked");
        saved.set(key, value);
      },
    },
  };
  if (fbq) window.fbq = fbq;
  return { window, scripts, saved };
}

// The queue is built inside the sandbox: copy it into arrays of this realm before comparing.
const calls = (window) => Array.from(window.fbq?.queue ?? [], (args) => Array.from(args));

test("the aula reports a confirmed purchase to the Meta pixel once", async () => {
  const measure = await loadMeasure();
  for (const hostname of ["agrotecamerican.com", "www.agrotecamerican.com"]) {
    const { window, scripts, saved } = fakeWindow(hostname);
    assert.equal(measure(purchase, window), true);
    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].tag, "script");
    assert.equal(scripts[0].src, "https://connect.facebook.net/en_US/fbevents.js");
    assert.equal(scripts[0].async, true);
    // Inside the private aula the pixel neither follows navigation nor records clicks on its own.
    assert.equal(window.fbq.disablePushState, true);
    assert.deepEqual(JSON.parse(JSON.stringify(calls(window))), [
      ["set", "autoConfig", false, PIXEL],
      ["init", PIXEL],
      ["track", "Purchase", {
        content_name: "agronomia-para-no-agronomos",
        content_ids: ["agronomia-para-no-agronomos"],
        content_type: "product",
        value: 550,
        currency: "MXN",
      }, { eventID: EVENT }],
    ]);
    assert.deepEqual([...saved.keys()], ["agrotec-agronomia-compra-medida-" + EVENT]);

    // A reload or a second answer from the server does not report the same purchase again.
    assert.equal(measure(purchase, window), false);
    assert.equal(calls(window).length, 3);
    assert.equal(scripts.length, 1);
  }
});

test("the aula sends nothing to Meta without a valid confirmed purchase on the published site", async () => {
  const measure = await loadMeasure();
  for (const hostname of ["localhost", "127.0.0.1", "teccapitalweb.github.io", "agrotecamerican.com.example"]) {
    const { window, scripts } = fakeWindow(hostname);
    assert.equal(measure(purchase, window), false, hostname);
    assert.equal(scripts.length, 0);
    assert.equal(window.fbq, undefined);
  }
  const invalid = [
    undefined, null, {}, "compra",
    { ...purchase, monto: 0 }, { ...purchase, monto: -550 }, { ...purchase, monto: "550" },
    { ...purchase, monto: Number.NaN }, { ...purchase, monto: Infinity },
    { ...purchase, moneda: "USD" }, { ...purchase, moneda: undefined },
    { ...purchase, eventoId: undefined }, { ...purchase, eventoId: 550 },
    { ...purchase, eventoId: "vp_purchase_" + "a1".repeat(32) },
    { ...purchase, eventoId: EVENT.slice(0, -1) }, { ...purchase, eventoId: EVENT + "0" },
    { ...purchase, eventoId: EVENT.toUpperCase() },
  ];
  for (const data of invalid) {
    const { window, scripts } = fakeWindow();
    assert.equal(measure(data, window), false, JSON.stringify(data));
    assert.equal(scripts.length, 0);
    assert.equal(window.fbq, undefined);
  }
  // A broken page environment never throws into the confirmation flow.
  assert.equal(measure(purchase, {}), false);
  assert.equal(measure(purchase, { location: { hostname: "agrotecamerican.com" } }), false);
});

test("the purchase is still reported when the browser blocks storage or the pixel is already loaded", async () => {
  const measure = await loadMeasure();
  const blocked = fakeWindow("agrotecamerican.com", { storage: "blocked" });
  assert.equal(measure(purchase, blocked.window), true);
  assert.deepEqual(calls(blocked.window).map((args) => args.slice(0, 2)), [["set", "autoConfig"], ["init", PIXEL], ["track", "Purchase"]]);

  const sent = [];
  const loaded = fakeWindow("agrotecamerican.com", { fbq: (...args) => sent.push(args) });
  assert.equal(measure(purchase, loaded.window), true);
  assert.equal(loaded.scripts.length, 0);
  assert.deepEqual(sent.map((args) => args.slice(0, 2)), [["set", "autoConfig"], ["init", PIXEL], ["track", "Purchase"]]);
});

test("the aula loads the pixel only from the confirmed return from Stripe", async () => {
  const [page, main, account, payment, measure] = await Promise.all(
    ["index.html", "aula.js", "cuenta.js", "pago.js", "compra-pixel.js"].map(read),
  );
  // A normal visit to the aula has no pixel: only the purchase module knows about it.
  for (const source of [page, main, account, payment]) {
    assert.doesNotMatch(source, /fbq|fbevents|facebook|pixel-cursos/i);
  }
  assert.match(measure, /connect\.facebook\.net\/en_US\/fbevents\.js/);
  assert.doesNotMatch(measure, /PageView|ViewContent|InitiateCheckout/);

  assert.match(payment, /^import \{ medirCompra \} from '\.\/compra-pixel\.js\?v=1';/);
  assert.equal(payment.match(/medirCompra\(/g).length, 1);
  // It is reported after access is stored and shown, inside the confirmed branch.
  assert.match(payment, /estado === 'confirmado'[\s\S]*guardar\(PASE, \{ token, vence \}\);[\s\S]*confeti\(\);[\s\S]*medirCompra\(compra\);\s*return;/);
  assert.match(payment, /const \{ estado, token, vence, compra, espera, regalos \} = await respuesta\.json\(\);/);
  // An OXXO voucher is paid later at the store: the aula says so instead of waiting for it.
  assert.match(payment, /estado === 'pendiente' && espera === 'ficha'[\s\S]*?Tu ficha de OXXO está lista[\s\S]*?return;/);
  assert.ok(payment.indexOf("espera === 'ficha'") > payment.indexOf('medirCompra(compra);'));

  // Both importers must load the same copy of pago.js, and the page the new aula.js.
  assert.match(main, /from '\.\/pago\.js\?v=4';/);
  assert.match(account, /from '\.\/pago\.js\?v=4';/);
  assert.match(main, /from '\.\/cuenta\.js\?v=contenido-4';/);
  assert.match(page, /<script type="module" src="\.\/aula\.js\?v=campus-4"><\/script>/);
});
