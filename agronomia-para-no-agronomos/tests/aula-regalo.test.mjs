import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

const aula = new URL("../aula/", import.meta.url);
const [page, main, payment, account] = await Promise.all(
  ["index.html", "aula.js", "pago.js", "cuenta.js"].map((name) => readFile(new URL(name, aula), "utf8")),
);

test("the gift course has its own card in Inicio and its own view, hidden until the server grants it", () => {
  const card = page.match(/<section class="regalo-tarjeta"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(card, "Missing gift card");
  assert.match(card, /data-regalo-tarjeta hidden>/);
  assert.match(card, /<span class="rotulo">Tu curso de regalo<\/span>/);
  assert.match(card, /<h2 id="regalo-tarjeta-titulo">Nutrición y manejo integral del tomatillo<\/h2>/);
  assert.match(card, /<a class="accion accion--principal" href="#regalo">Abrir curso/);
  // The card sits in Inicio, before the course's own syllabus.
  assert.ok(page.indexOf("data-regalo-tarjeta") > page.indexOf('id="inicio"'));
  assert.ok(page.indexOf("data-regalo-tarjeta") < page.indexOf('id="temario-inicio"'));

  const view = page.match(/<section class="vista" id="regalo" data-vista aria-labelledby="titulo-regalo" hidden>[\s\S]*?\n      <\/section>\r?\n/)?.[0];
  assert.ok(view, "Missing gift view");
  assert.match(view, /<h1 id="titulo-regalo" tabindex="-1">Nutrición y manejo integral del tomatillo<\/h1>/);
  assert.match(view, /<a class="volver-inicio" href="#inicio">/);
  assert.match(view, /data-recursos="clases" data-regalo/);
  assert.match(view, /data-recursos="materiales" data-regalo/);
  for (const name of ["tomatillo-portada", "tomatillo-clases", "tomatillo-materiales"]) {
    assert.ok(existsSync(new URL("../assets/" + name + ".webp", aula)), name);
  }
});

test("the aula shows the gift only to whom the server reports it, with the tomatillo covers", () => {
  // The course's own lists never receive the gift's classes, and the other way around.
  assert.match(main, /const vistasRecursos = \[\.\.\.document\.querySelectorAll\('\[data-recursos\]:not\(\[data-regalo\]\)'\)\];/);
  assert.match(main, /const vistasRegalo = \[\.\.\.document\.querySelectorAll\('\[data-recursos\]\[data-regalo\]'\)\];/);
  assert.match(main, /tarjetaRegalo\.hidden = !\(Array\.isArray\(contenido\.regalos\) && contenido\.regalos\.includes\(REGALO\)\);/);
  assert.match(main, /const REGALO = 'tomatillo';/);
  // The gift's content, classes and files come from its own protected routes.
  assert.match(main, /solicitar\(usuario, 'regalo\/contenido', actual\.control\.signal\)/);
  assert.match(main, /abrirRecurso\('clases', item, 'regalo\/'\)/);
  assert.match(main, /tarjetaMaterial\(item, i, \{ imagen: imagenMaterialesRegalo, prefijo: 'regalo\/' \}\)/);
  assert.match(main, /solicitar\(usuario, prefijo \+ tipo \+ '\/' \+ encodeURIComponent\(item\.id\), abierto\.control\.signal\)/);
  assert.match(main, /new URL\('\.\.\/assets\/tomatillo-clases\.webp', import\.meta\.url\)/);
  assert.match(main, /new URL\('\.\.\/assets\/tomatillo-materiales\.webp', import\.meta\.url\)/);
  // A buyer outside the offer's hour gets an explanation instead of an error.
  assert.match(main, /error === 'sin_regalo'/);
  // Only the course's own classes count toward its progress.
  assert.match(main, /if \(!prefijo\) \{\s*abierto\.claseId = item\.id;/);
  // Signing out or changing account clears the gift.
  assert.match(main, /tarjetaRegalo\.hidden = true;\s*regalo\?\.control\.abort\(\);\s*regalo = null;\s*pintarRegalo\(\);/);
});

test("the welcome after paying names the gift when it was won", () => {
  assert.match(payment, /regalos\.includes\('tomatillo'\) \?\s*'¡Bienvenido! También ganaste el curso Nutrición y manejo integral del tomatillo: lo encuentras en Inicio\.'/);
  assert.match(account, /const \{ acceso, regalos \} = await respuesta\.json\(\);/);
  assert.match(account, /También tienes tu curso de regalo, Nutrición y manejo integral del tomatillo/);
});
