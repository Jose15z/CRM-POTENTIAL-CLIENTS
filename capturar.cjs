const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const index = require('./entrega.json');
const base = process.env.DEMO_URL || 'http://127.0.0.1:4173';

async function verifyAndCapture(browser, row, display) {
  const [name, width, height] = display;
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    const response = await page.goto(base + row.demo, { waitUntil: 'load' });
    assert.equal(response.status(), 200);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(image => image.hasAttribute('src')).map(image => image.decode()));
    });
    assert.equal(await page.locator('.brand').textContent(), row.nombre);
    const hero = page.locator('.hero .action');
    const bounds = await hero.boundingBox();
    assert(bounds.y + bounds.height <= height, 'Acción principal queda fuera de la primera pantalla');
    const metrics = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert(metrics[0] <= metrics[1], 'Desbordamiento horizontal');
    const folder = row.capturas;
    fs.mkdirSync(folder, { recursive: true });
    await page.screenshot({ path: folder + name + '_01_inicio.png', animations: 'disabled' });
    await page.locator('.top a[href="#oferta"]').click();
    assert.equal(new URL(page.url()).hash, '#oferta');
    await page.locator('#oferta').screenshot({ path: folder + name + '_02_seccion_principal.png', animations: 'disabled' });
    await page.locator('[data-filter="0"]').click();
    assert.equal(await page.locator('.cards article:visible').count(), 1);
    assert.equal(await page.locator('[data-filter="0"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-detail="0"]').click();
    assert(await page.locator('dialog').isVisible());
    await page.locator('dialog img').evaluate(image => image.decode());
    await page.locator('dialog').screenshot({ path: folder + name + '_04_detalle.png', animations: 'disabled' });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog').isVisible(), false);
    await page.locator('[data-filter=""]').click();
    assert.equal(await page.locator('.cards article:visible').count(), 3);
    await hero.click();
    assert.equal(new URL(page.url()).hash, await hero.getAttribute('href'));
    await page.locator('.top a[href="#contacto"]').click();
    assert.equal(new URL(page.url()).hash, '#contacto');
    for (const link of await page.locator('.links a').all()) {
      const href = await link.getAttribute('href');
      assert.match(href, /^(tel:\+57\d{10}$|https:\/\/wa\.me\/57\d{10}$|https:\/\/)/);
    }
    await page.locator('#contacto').screenshot({ path: folder + name + '_03_contacto.png', animations: 'disabled' });
    await page.locator('input[name="nombre"]').fill('Cliente de prueba');
    await page.locator('textarea').fill('Consulta de prueba');
    await page.locator('.inquiry button').click();
    assert.match(await page.locator('.feedback').textContent(), /Cliente de prueba/);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' });
  const queue = index.flatMap(row => [['escritorio',1440,960],['movil',390,844]].map(display => [row, display]));
  const failures = [];
  try {
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let task = queue.shift(); task; task = queue.shift()) {
        try {
          await verifyAndCapture(browser, ...task);
        } catch (error) {
          failures.push(task[0].nombre + ' / ' + task[1][0] + ': ' + error.message);
        }
      }
    }));
  } finally {
    await browser.close();
  }
  assert(!failures.length, failures.join('\n'));
  console.log('30 demos comprobadas en 2 tamaños; 240 capturas.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
