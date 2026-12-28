import fs from "node:fs";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
const all = JSON.parse(fs.readFileSync("catalog.json","utf8"));
assert.equal(all.length,72);
const links=new Set();
for (const p of all) {
  const u=new URL(p.yandex);
  assert.equal(u.origin+u.pathname,"https://yandex.ru/maps/");
  assert(!u.searchParams.has('text'));
  assert.equal(u.searchParams.get("ll"),p.lon+","+p.lat);
  assert.equal(u.searchParams.get("pt"),p.lon+","+p.lat+",pm2rdm");
  assert(+p.lat>38.8 && +p.lat<41.4 && +p.lon>43.4 && +p.lon<46.7);
  assert(+u.searchParams.get("z")>=14);
  links.add(p.yandex);
}
assert.equal(links.size,72);
console.log("Passed: 72 unique, centered, zoomed pins");
async function check(url) {
  const original=new URL(url);
  try{
    const r=await fetch(url,{headers:{"user-agent":"ArmeniaGuide/1.0 (website link check)"},signal:AbortSignal.timeout(15000)});
    const dest=new URL(r.url);
    const html=(await r.text()).slice(0,200000);
    const title=(html.match(/<title[^>]*>([^<]*)<\/title>/i)||[])[1]||'';
    const blocked=r.status===403 || r.status===429 || /captcha|showcaptcha|not a robot|робот|are you human/i.test(title+' '+dest.pathname);
    if(blocked)return 'restricted';
    if(!r.ok)return "HTTP "+r.status;
    if(original.hostname==='yandex.ru'){
      console.log('Map response',dest.origin,dest.pathname.slice(0,100),dest.searchParams.get('ll'),dest.searchParams.get('pt'),title.slice(0,80));
      if(!dest.pathname.includes('/maps') || !/^(?:www\.)?yandex\.(ru|am|com)$/.test(dest.hostname))return 'redirect';
      const center=dest.searchParams.get('ll');
      if(!center||center.split(',').some((v,i)=>Math.abs(+v-original.searchParams.get("ll").split(',')[i])>0.000002))return 'moved';
      if(!dest.searchParams.has('pt'))return 'missing pin';
    }
    return 'ok';
  }catch(e){return 'unavailable: '+e.message.slice(0,64)}
}
async function maps(){
  let passed=0;
  for (const p of all) {
    const status=await check(p.yandex);
    console.log("Map",p.id,p.name,status);
    if(status==='ok')passed++;
    if(status!=='ok' && !passed)break;
    await delay(1500);
  }
  console.log("Yandex Maps HTTP links retaining coordinates:",passed,"/",all.length);
}
async function routes(){
  const urls=[...new Set(all.flatMap(p=>(p.guides||[]).map(g=>g.url)))];
  let passed=0;
  const blocked=new Set();
  for (const u of urls){
    const host=new URL(u).host;
    if(blocked.has(host))continue;
    const status=await check(u);
    console.log("Program",u,status);
    if(status==='restricted')blocked.add(host);
    if(status==='ok')passed++;
    await delay(650);
  }
  console.log("Program pages available from runner:",passed,"/",urls.length);
}
await maps();
