// Снимки 3D-стенда: общий вид, разрез, разнесённый вид, «Схема» (shema) — для перепадчика Rosemount 3051CD и датчика давления.
// node tools/detali/snimki.mjs --out docs/3d-snimki --prefix stalo [--port 8765] [--only pdt]
// Любой прибор по тексту документа (как создаёт справочник): --doc "uz::KROHNE UFM 3030::Ультразвуковой расходомер …[::rashodomer-uz]" (шаблон — если вид не узнан; можно несколько раз;
// с --doc снимаются только они).
// Сервер — python3 -m http.server в корне репозитория (запускается сам), service worker заблокирован,
// Chromium с программным WebGL (swiftshader). Пишет треугольники, кадры в секунду и ошибки консоли в <out>/<prefix>.json.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('out', 'docs/3d-snimki')), PREFIX = arg('prefix', 'snimok'), PORT = Number(arg('port', 8765));
const only = arg('only', '');
const require = createRequire(import.meta.url);
let pw; try { pw = require(process.env.PLAYWRIGHT || 'playwright'); } catch (e) { pw = require('/opt/node-tools/node_modules/playwright'); }

// модель датчика давления — как её создаёт справочник по документу (js/model3d/analiz.js)
const ctx = { window: {}, localStorage: { getItem: () => null, setItem() {} }, console };
vm.runInNewContext(readFileSync(path.join(ROOT, 'js/model3d/analiz.js'), 'utf8'), ctx);
const M3 = ctx.window.Model3D;
const a = M3.analyze({ id: 'doc-pt', name: 'Датчик давления Метран-150', kind: 'text', pages: ['Датчики давления Метран-150. Датчик избыточного давления, штуцер M20x1,5. Индикатор ЖКИ. Корпус электроники двухкамерный.'] });
const pt = M3.buildModel(a); pt.id = 'u-snimok-pt';
const models = [pt];
let DEVS = [{ key: 'pdt', url: '3d.html?pribor=rosemount-3051cd' }, { key: 'pt', url: '3d.html?model=' + pt.id }];
const docs = process.argv.flatMap((x, i) => x === '--doc' ? [process.argv[i + 1]] : []);
if (docs.length) DEVS = docs.map(d => {
  const [key, name, text, force] = d.split('::');
  const a = M3.analyze({ id: 'doc-' + key, name, kind: 'text', pages: [text || name] }, force || undefined);
  if (!a.ok) throw new Error(key + ': ' + a.why);
  const m = M3.buildModel(a);
  m.id = 'u-snimok-' + key; models.push(m);
  console.log(key, '→ шаблон', m.template);
  return { key, url: '3d.html?model=' + m.id };
});

const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
mkdirSync(OUT, { recursive: true });
const report = { date: new Date().toISOString(), items: [] };
const browser = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  for (const dev of DEVS) {
    if (only && only !== dev.key) continue;
    const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await ctxB.addInitScript(m => { try { localStorage.setItem('toir-3d-modeli', JSON.stringify(m)); } catch (e) {} }, models);
    const page = await ctxB.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${PORT}/${dev.url}`);
    await page.waitForFunction(() => window.toir3d && window.toir3d.triangles > 0, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    // кадры в секунду: сколько кадров нарисовано за 3 с (без видеокарты — заниженно)
    const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
    const tri = await page.evaluate(() => window.toir3d.triangles);
    const stage = page.locator('#stage');
    const shot = async view => { await page.waitForTimeout(1200); await stage.screenshot({ path: path.join(OUT, `${PREFIX}-${dev.key}-${view}.jpg`), type: 'jpeg', quality: 86 }); };
    await shot('obshchij');
    await page.click('[data-v=cut]'); await shot('razrez'); await page.click('[data-v=cut]');
    await page.click('[data-v=explode]'); await page.waitForTimeout(600);
    const triEx = await page.evaluate(() => window.toir3d.triangles);
    await shot('razneseno');
    await page.click('[data-v=explode]');
    // «Схема»: плоский вид в разрезе с подписями; на выходе — снова объёмный вид
    if (await page.locator('[data-v=scheme]').count()) {
      await page.waitForTimeout(600); await page.click('[data-v=scheme]'); await shot('shema'); await page.click('[data-v=scheme]');
    }
    // крупно — сам датчик без трубы (если просмотрщик умеет look); в разрезе
    const head = dev.key === 'pdt' ? ['housing', 'cover_front', 'cover_back', 'module', 'flange', 'manifold', 'gland', 'plate'] : ['housing', 'cover_front', 'cover_back', 'module', 'fitting', 'valve', 'glands', 'connector'];
    if (await page.evaluate(h => { if (!window.toir3d.look) return false; window.toir3d.look(h, false); return true; }, head)) {
      await shot('krupno');
      await page.click('[data-v=cut]'); await page.evaluate(h => window.toir3d.look(h, false), head); await shot('krupno-razrez'); await page.click('[data-v=cut]');
      await page.click('[data-v=xray]'); await page.evaluate(h => window.toir3d.look(h, false), head); await shot('krupno-rentgen'); await page.click('[data-v=xray]');
    }
    report.items.push({ device: dev.key, triangles: tri, trianglesExploded: triEx, fps: Math.round(fps * 10) / 10, errors });
    console.log(dev.key, 'треугольников', tri, 'кадров/с', fps.toFixed(1), 'ошибок', errors.length, errors.slice(0, 3));
    await ctxB.close();
  }
} finally {
  await browser.close(); srv.kill();
}
writeFileSync(path.join(OUT, PREFIX + '.json'), JSON.stringify(report, null, 1));
