const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const crypto=require('node:crypto');
const {chromium}=require('playwright-core');
const http=require('node:http');
const sharp=require('sharp');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
module.exports=async function validate(){
 const catalog=JSON.parse(await fs.readFile('catalog.json','utf8'));
 const pages=await fs.readFile('index.html','utf8');
 const manifests=JSON.parse(await fs.readFile('gallery-input/manifest.json','utf8'));
 const checks=JSON.parse(await fs.readFile('gallery-input/results.json','utf8'));
 const cache=new Map();
 const expected=new Map(Object.entries(manifests.expected));
 for(const item of checks)expected.set(item.file,item.webpHash);
 assert.equal(catalog.length,72);
 assert.deepEqual(catalog,JSON.parse(pages.match(/^const PLACES = (.+);$/m)[1]));
 const ids=catalog.map(p=>p.id);
 assert.equal(new Set(ids).size,catalog.length);
 assert(ids.includes('ag_043')&&!ids.includes('ag_097')&&!ids.includes('ag_056'));
 const images=catalog.flatMap(x=>x.photos);
 assert.equal(images.length,221);
 assert.equal(new Set(images).size,221);
 assert.equal(new Set(catalog.map(p=>p.region)).size,11);
 assert.deepEqual(catalog.filter(x=>x.photos.length!==3).map(p=>[p.id,p.photos.length]),[['ag_047',4],['ag_050',5],['ag_041',5]]);
 assert.equal(catalog.find(p=>p.id==='ag_050').photos.filter(f=>f.includes('/ag_097_')).length,2);
 const used=new Set();
 let total=0;
 for(const src of images) {
  assert(/^images\/places\/[a-z0-9_]+\.webp\?v=[0-9a-f]{12}$/.test(src));
  const file=src.split('?')[0], filename=file.split('/').pop();
  const bytes=await fs.readFile(file);
  const digest=hash(bytes);
  if(expected.has(filename)){assert.equal(expected.get(filename),digest,file);used.add(filename)}
  const m=await sharp(bytes).metadata();
  assert.equal(m.format,'webp',file);
  const preview=await sharp(bytes,{failOn:'error'}).resize(16,16).raw().toBuffer();
  assert(preview.length>0);
  total+=bytes.length;
 }
 assert.equal(used.size,expected.size);
 console.log('Gallery files',images.length,'verified against Drive inputs',used.size,'size',total);
 const app=http.createServer(async(req,res)=>{
  let url=new URL(req.url,'http://127.0.0.1');
  const path=url.pathname.slice(1)||'index.html';
  if(!['index.html','catalog.json','photo-review.html'].includes(path)&&!/^images\/places\/[a-z0-9_]+\.webp$/.test(path)){res.writeHead(404).end();return}
  try{
   const bytes=await fs.readFile(path);
   res.writeHead(200,{'Content-Type':path.endsWith('.webp')?'image/webp':path.endsWith('.json')?'application/json':'text/html; charset=utf-8','Cache-Control':'public,max-age=600'});
   res.end(bytes);
  }catch{res.writeHead(404).end()}
 });
 await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  const origin='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',resp=>{if(resp.status()>=400&&resp.url().includes('images/places'))errors.push(resp.url())});
  await page.route('https://telegram.org/js/telegram-web-app.js',r=>r.fulfill({body:'window.Telegram={WebApp:{ready(){},expand(){}}};',contentType:'text/javascript'}));
  await page.route('https://raw.githubusercontent.com/**',r=>{errors.push('fallback: '+r.request().url());return r.abort()});
  await page.goto(origin);
  await page.evaluate(()=>localStorage.setItem('armenia_saved',JSON.stringify(['ag_056','ag_097','ag_050','ag_043'])));
  await page.reload();
  assert.equal(await page.locator('.place-card').count(),72);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('armenia_saved'))),['ag_050','ag_043']);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  for (const [q,n] of [['Ангельский каньон',1],['Сагмосаванк и ущелье Касах',1],['Крепость Бжни',0],['',72]]){
    await page.fill('#search',q);
    assert.equal(await page.locator('.place-card').count(),n,'query '+q);
  }
  await page.click('#favoritesNav');
  assert.equal(await page.locator('.place-card').count(),2);
  await page.click('#homeNav');
  assert.equal(await page.locator('.place-card').count(),72);
  for(const [id,qty] of [['ag_043',3],['ag_050',5],['ag_047',4],['ag_041',5],['garni_001',3],['geghard_001',3]]) {
    const index=catalog.findIndex(p=>p.id===id);
    await page.click('[data-open="'+index+'"]');
    assert.equal(await page.locator('#galleryThumbs img').count(),qty);
    for(let i=0;i<qty;i++){
      await page.locator('#mainPhotoImage').evaluate(img=>img.decode());
      assert.equal(await page.locator('#mainPhotoImage').getAttribute('src'),catalog[index].photos[i]);
      assert.equal(await page.textContent('#photoCount'),(i+1)+' / '+qty);
      const credit=await page.textContent('#photoCredit');
      assert(!/undefined|null/.test(credit),credit);
      if(id==='ag_050'&&i>2)assert(credit.includes('Касах'));
      await page.click('#photoNext');
    }
    assert.equal(await page.textContent('#photoCount'),'1 / '+qty);
    await page.click('#photoPrev');
    assert.equal(await page.textContent('#photoCount'),qty+' / '+qty);
    await page.click('#closeDetail');
  }
  console.log('Mobile cards, search, favourites and gallery controls passed');
  await page.goto(origin+'/photo-review.html');
  await page.waitForSelector('.site');
  assert.equal(await page.locator('.site').count(),72);
  assert.equal(await page.locator('.photo img').count(),221);
  const all=await page.locator('.photo img').evaluateAll(async pics=>{
    let valid=0;
    for(let i=0;i<pics.length;i+=6)await Promise.all(pics.slice(i,i+6).map(async p=>{p.loading='eager';await p.decode();if(p.naturalWidth>0)valid++}));
    return valid;
  });
  assert.equal(all,221);
  assert.deepEqual(errors,[]);
  console.log('Mobile Chrome decoded',all,'images in all',catalog.length,'galleries.');
 } finally {if(browser)await browser.close();app.close()}
};
