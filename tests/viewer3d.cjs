// Запуск с локальным сервером и Playwright описан в docs/3d-testing.md.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');
const url = process.env.BASE_URL || 'http://127.0.0.1:8111/';
const errors = [];

async function run(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  page.on('pageerror', e => { errors.push(e.message); console.error(e); });
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await page.reload();
  const tap = sel => page.locator(sel).tap();
  async function scene() {
    await page.waitForFunction(() => window.toir3d?.triangles > 0 && document.querySelector('#partSelect').options.length > 1);
    assert.equal(await page.locator('#back').isVisible(), true);
    assert.equal(await page.locator('#sceneError').isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  async function shot(name) {
    if (process.env.SHOTS) {
      await page.evaluate(() => new Promise(resolve => {
        let n = 0;
        function frame() { if (++n >= 15) resolve(); else requestAnimationFrame(frame); }
        requestAnimationFrame(frame);
      }));
      await page.screenshot({path: path.join(process.env.SHOTS, name + '.png')});
    }
  }
  if (!process.env.MATRIX_ONLY) {
    if (process.argv[2]) {
      const file = path.resolve(process.argv[2]);
      await tap('#fab');
      const chooser = page.waitForEvent('filechooser');
      await tap('[data-a=files]');
      await (await chooser).setFiles(file);
      await tap('[data-a=ok]');
      await page.waitForFunction(() => Biblioteka.docs.size > 0, null, {timeout: 120000});
      await tap('#open3d');
      await tap('[data-mk]');
      assert.equal(await page.locator('#cdRange option').count(), 7);
      await page.selectOption('#cdRange', '2');
      await tap('[data-build]');
      await scene();
      const m = await page.evaluate(() => JSON.parse(localStorage['toir-3d-modeli'])[0]);
      assert.equal(m.signal.url.v, 250);
      assert.equal(m.signal.minSpan.v, 2.5);
      assert.equal(m.signal.supply.min, 10.5);
      assert.equal(m.signal.alarm.sets.doc.hi, 21.75);
      assert.equal(m.signal.alarm.sets.doc.lo, 3.75);
      assert.equal(m.signal.damping.max, 36);
      console.log('PDF', m.name, m.signal.url.src, JSON.stringify(m.values.A));
      await shot('catalog');
    } else {
      await tap('#open3d');
      await tap('[data-m=rosemount-3051cd]');
      await scene();
    }
    const rect = await page.locator('#cv').boundingBox();
    const x = rect.x + rect.width * 0.5, y = rect.y + rect.height * 0.5;
    const start = await page.evaluate(() => toir3d.cameraState);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 75, y + 24, {steps: 4}); await page.mouse.up();
    await page.waitForFunction(p => Math.abs(toir3d.cameraState.position[0] - p) > 1, start.position[0]);
    await page.mouse.wheel(0, -160);
    await page.waitForFunction(d => toir3d.cameraState.distance < d, start.distance);
    assert.equal(await page.locator('.prin-cap').isVisible(), false);
    await tap('[data-v=reset]');
    await tap('[data-v=labels]');
    await page.locator('.lbl3d:visible').first().tap();
    await page.waitForSelector('#partBox .part-name');
    await tap('.pc'); await tap('[data-v=labels]');
    await tap('[data-tab=work]');
    await tap('[data-pct="25"]');
    await page.waitForFunction(() => document.querySelector('#roI').textContent.startsWith('8,00'));
    await tap('[data-v=sqrt]');
    await page.waitForFunction(() => document.querySelector('#roI').textContent.startsWith('12,00'));
    await tap('[data-v=lin]');
    await tap('[data-tab=dims]');
    const size = page.locator('[data-p=Ll]');
    await size.fill('315'); await size.blur();
    await page.reload(); await scene();
    assert.equal(await size.inputValue(), '315');
    await tap('[data-tab=dims]');
    await tap('#dimsReset');
    assert.equal(await size.inputValue(), '230');
    await tap('[data-tab=part]');
    await page.selectOption('#partSelect', 'board');
    await tap('.inspect');
    assert.equal(await page.evaluate(() => toir3d.isolated), 'board');
    await shot('board');
    await tap('.inspect'); await tap('.pc');
    await tap('[data-v=full]');
    await page.waitForSelector('body.fs #liveControl input');
    await page.locator('#liveControl input').press('Home');
    await page.waitForFunction(() => document.querySelector('#roI').textContent.startsWith('4,00'));
    await tap('.prin-btn'); await page.waitForSelector('.plv:not(:empty)');
    await shot('principle');
    await tap('.pc'); await tap('[data-v=full]');
    await page.waitForSelector('body:not(.fs) #workDP #dp', {state:'attached'});
    await tap('[data-tab=faults]');
    await tap('#faultList [data-f=open]');
    await page.waitForFunction(() => document.querySelector('#roI').textContent.startsWith('0,00'));
    await tap('#faultsOff');
    await tap('#faultList [data-f=elec]');
    await page.waitForFunction(() => document.querySelector('#roI').textContent.startsWith('21,75'));
    await tap('#faultsOff');
    await tap('#faultList [data-show=board]');
    await tap('#partBox .primary[data-q]');
    await page.waitForURL(/index.html/);
    await page.waitForFunction(() => !!window.Model3D);
    console.log('OK: offline navigation, dimensions, inspection, fullscreen, loop, faults and search');
    if (process.env.ONLY_PDF) { assert.deepEqual(errors, []); return; }
  }
  // Одинаковая проверка рендерера и событий интерфейса на всех шаблонах.
  const ids = await page.evaluate(() => Model3D.TEMPLATES.map(t => {
    const a = Model3D.analyze({ id: t.id, name: t.kind, kind: 'text', pages: [t.kind] }, t.id);
    const m = Model3D.buildModel(a);
    if (!Model3D.store.add(m)) throw Error('storage');
    return [t.id, m.id];
  }));
  for (const [template, id] of ids) {
    await page.goto(url + '3d.html?model=' + id); await scene();
    const stats = await page.evaluate(() => {
      const $ = sel => document.querySelector(sel);
      const click = sel => $(sel).click();
      const check = (v, msg) => { if (!v) throw Error(msg); };
      const change = (el, v, event = 'change') => { el.value = v; el.dispatchEvent(new Event(event, {bubbles:true})); };
      toir3d.pause(true);
      const stats = toir3d.explodeStats();
      check(stats.moving > 0, 'explode');
      for (const key of ['explode', 'cut', 'xray', 'labels']) {
        const b = $('[data-v=' + key + ']');
        b.click(); check(b.ariaPressed === 'true', key);
        if (key === 'cut') change($('#slice input'), '32', 'input');
        toir3d.tick(0.25);
        check(toir3d.triangles > 0, key);
        if (key === 'labels') check($('.lbl3d:not([hidden])'), key);
        b.click();
      }
      click('[data-v=reset]');
      const main = $('#workGen input[type=range]') || $('#dp');
      change(main, Number(main.max) * 0.6, 'input');
      click('[data-tab=faults]');
      const faults = [...document.querySelectorAll('#faultList [data-f]')].map(b => b.dataset.f);
      for (const f of faults) {
        const sel = '#faultList [data-f="' + f + '"]';
        click(sel); check($(sel).ariaPressed === 'true', f); click(sel);
      }
      click('[data-tab=dims]');
      const n = $('#dimList input[type=number]');
      if (n) {
        change(n, Number(n.max) + 10); check(n.value === n.max, 'max');
        change(n, ''); check(n.value === n.max, 'empty');
        click('#dimsReset');
      }
      let edits = 0;
      // Каждая настройка независимо от остальных. Полный перебор сочетаний не требуется.
      for (const field of document.querySelectorAll('#dimList [data-p]')) {
        const original = field.value;
        const values = field.options ? Array.from(field.options, o => o.value)
          : field.type === 'number' ? [field.min, field.max] : ['PT-101'];
        for (const v of values) {
          change(field, v);
          check(field.value === v, field.dataset.p + ' = ' + v);
          edits++;
        }
        change(field, original);
      }
      click('#dimsReset');
      for (const b of document.querySelectorAll('#segMed button, #segGas button')) {
        b.click(); check(b.ariaPressed === 'true', 'medium');
      }
      let steps = 0, variants = 0;
      const walk = () => {
        click('.prin-btn');
        check($('.pn').textContent.startsWith('1/'), 'first step');
        do {
          check(!$('.prin-cap').hidden && $('.pt').textContent, 'step');
          toir3d.tick(0.5);
          check(toir3d.triangles > 0, 'empty scene');
          steps++;
          if ($('.px').disabled) break;
          click('.px');
        } while (steps < 100);
        check(steps < 100, 'next');
        if (!$('.pp').disabled) click('.pp');
        click('.pt'); check($('.pbody').hidden, 'collapse'); click('.pc');
      };
      const choice = $('[data-p=pe]') || $('[data-p=sensor]');
      if (choice) for (const o of choice.options) { change(choice, o.value); variants++; walk(); }
      else walk();
      click('#dimsReset'); click('[data-tab=work]');
      toir3d.pause(false);
      return { ...stats, steps, variants, edits, faults: faults.length };
    });
    await page.waitForFunction(() => /\d/.test(document.querySelector('#roI').textContent));
    assert.equal(await page.locator('#tab-work').innerText().then(s => /NaN|Infinity/.test(s)), false);
    await tap('[data-v=full]');
    const live = page.locator('#liveControl input');
    await live.press('End');
    await page.waitForFunction(() => document.querySelector('#liveControl span')?.textContent.length > 0);
    await tap('[data-v=full]');
    await page.waitForSelector('body:not(.fs)');
    console.log(template, JSON.stringify(stats));
    assert.deepEqual(errors, []);
  }
  await page.setViewportSize({width:320,height:680}); await tap('.prin-btn'); await shot('compact');
  await page.setViewportSize({width:1100,height:720}); await shot('desktop');
  assert.deepEqual(errors, []);
}
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME || undefined, args:['--enable-unsafe-swiftshader']});
  try { await run(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
