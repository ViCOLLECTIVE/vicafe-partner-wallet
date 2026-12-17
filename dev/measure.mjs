import { chromium, devices } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
for (const [w,h] of [[375,667],[375,553],[360,640],[430,932]]) {
  const c = await b.newContext({ viewport:{width:w,height:h}, isMobile:true, hasTouch:true, deviceScaleFactor:1 });
  const p = await c.newPage(); await p.goto('http://localhost:4173/'); await p.waitForTimeout(400);
  console.log(w+'x'+h, await p.evaluate(()=>({doc:document.documentElement.scrollHeight, btnBottom:Math.round(document.getElementById('submit').getBoundingClientRect().bottom)})));
  await c.close();
}
await b.close();
