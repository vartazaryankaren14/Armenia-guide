async function run(){
 const fs=require('node:fs'), strict=require('node:assert/strict');
 const live=process.env.GUIDE_LIVE==='yes', root='./';
 const catalog=JSON.parse(fs.readFileSync(root+'catalog.json','utf8')), html=fs.readFileSync(root+'index.html','utf8');
 const expected=JSON.parse(html.match(/^const PLACES = (.+);$/m)[1]);
 strict.deepEqual(catalog,expected);
 strict.equal(new Set(catalog.map(p=>p.tip)).size,72);
 strict.equal(new Set(catalog.map(p=>p.description)).size,72);
 strict.equal(new Set(catalog.flatMap(p=>p.photos)).size,221);

 const {chromium}=require('playwright-core');
 const url=live?'https://vartazaryankaren14.github.io/Armenia-guide/':'https://guide.test/';
 const version='guide-20261228-v17';
 if(live){
   for(const [path,exp] of [['',html],['catalog.json',fs.readFileSync('catalog.json','utf8')]]){
    for(let i=0;i<20;i++){
     const liveData=await fetch(url+path+'?v='+version+'&try='+i);
     if(liveData.ok&&(await liveData.text())===exp)break;
     if(i===19)throw Error('Published copy differs for '+path);
     await new Promise(f=>setTimeout(f,6500));
    }
    console.log('Published bytes verified',path||'index.html');
   }
 }
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,locale:'ru-RU'});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log('Page error',e.message)});
  await page.route('**/*',r=>{
   const u=r.request().url();
   if(u.startsWith('https://telegram.org/js/'))return r.fulfill({contentType:'text/javascript',body:'window.Telegram={WebApp:{ready(){},expand(){},openLink(x){window.last=x}}};'});
   if(u.startsWith(url)&&live)return r.continue();
   if(u.startsWith(url+'?'))return r.fulfill({contentType:'text/html',body:html});
   if(r.request().resourceType()==='image')return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"></svg>'});
   return r.abort();
  });
  await page.goto(url+'?v='+version,{waitUntil:'domcontentloaded',timeout:45000});
  strict.equal(await page.locator('meta[name=armenia-guide-version]').getAttribute('content'),version);
  strict.equal(await page.locator('#listings [data-open]').count(),72);
  for(const w of (live?[375]:[320,375,430,1024])){
    await page.setViewportSize({width:w,height:812});
    const result=await page.evaluate(cat=>{
     const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
     let photos=0,guides=0,chats=0,labels=0;
     cat.forEach((p,i)=>{
      const test=(cond,t)=>{if(!cond)throw Error(p.name+' '+t)};
      const checkLink=(a,exp)=>{
       test(a&&a.href===exp,'link '+(a&&a.href)+' '+exp);
       window.last='';a.click();test(window.last===exp,'Telegram handoff '+exp);
      };
      $('#listings [data-open="'+i+'"]').click();
      test($('.detail-name').textContent===p.name,'title');
      test($('.detail-desc').textContent===p.description,'description');
      test($('.tip strong').textContent==='Совет от нас'&&$('.tip').textContent.endsWith(p.tip),'tip');
      test($('.detail-text').textContent===p.how_to,'directions');
      test($('.destination strong').textContent===p.map_label,'label');
      test($('.map-coords').textContent===p.lat+', '+p.lon,'coordinate display');
      test($('#detail').scrollTop===0,'initial scroll');
      const map=new URL(p.yandex);
      const pt=p.lon+','+p.lat;
      test(map.hostname==='yandex.ru'&&map.searchParams.get('pt')===pt+',pm2rdm'&&map.searchParams.get('ll')===pt&&Number(map.searchParams.get('z'))>=12&&!map.searchParams.has('text'),'Yandex map target');
      checkLink($('#detailMaps'),p.yandex);
      const rows=all('.guide-row');test(rows.length===p.guides.length,'guide count');
      rows.forEach((r,j)=>{
       let g=p.guides[j];guides++;
       test(r.querySelector('h4').textContent===g.name,'operator');
       const tel=r.querySelector('.guide-call').getAttribute('href');
       test(tel==='tel:'+g.phone.replace(/\s+/g,'')&&/^tel:\+374\d{8}$/.test(tel),'phone '+tel);
       checkLink(r.querySelector('.guide-program'),g.url);
       if(g.whatsapp){checkLink(r.querySelector('.guide-chat'),g.whatsapp);chats++}
      });
      $('.place-meta summary').click();
      test($('.place-meta').open,'open details');
      test(all('.place-meta dd').every(e=>e.innerText.trim()&&!e.innerText.includes('undefined')),'meta');
      test($('#detail').scrollWidth<=$('#detail').clientWidth+1,'overflow');
      for(const a of all('.guide-tools a,#detailMaps,#detailSave,.map-coords,.place-meta summary,.detail-name,.tip')){
       let b=a.getBoundingClientRect();
       test(b.left>=-1&&b.right<=innerWidth+1&&b.height>0,'bounding box '+a.className+' '+b.left+' '+b.right+' '+innerWidth);
      }
      const imgs=all('#galleryThumbs img').map(el=>el.getAttribute('src'));photos+=imgs.length;
      test(JSON.stringify(imgs)===JSON.stringify(p.photos),'gallery');
      for(let j=0;j<imgs.length;j++){
       test($('#mainPhotoImage').getAttribute('src')===imgs[j],'photo');
       $('#photoNext').click();
      }
      $('#photoPrev').click();test($('#mainPhotoImage').getAttribute('src')===imgs.at(-1),'prev');
      if(p.guides.length)labels++;
      $('#closeDetail').click();
     });
     return {width:innerWidth,places:cat.length,photos,guides,placesWithGuides:labels,chats};
    },catalog);
    console.log('Verified',JSON.stringify(result));
  }
  await page.locator('#search').fill('кечарис');
  await page.locator('#listings [data-open="22"]').click();
  strict.equal(await page.locator('.detail-name').textContent(),'Монастырь Кечарис');
  await page.locator('#detailSave').click();
  await page.locator('#closeDetail').click();
  await page.locator('#favoritesNav').click();
  strict.equal(await page.locator('#listings [data-open]').count(),1);
  await page.locator('#listings [data-open="22"]').click();
  await page.locator('#detailMaps').click();
  strict.equal(await page.evaluate(()=>window.last),catalog[22].yandex);
  await page.locator('#detailSave').click();await page.locator('#closeDetail').click();
  await page.locator('#homeNav').click();
  strict.equal(await page.locator('#listings [data-open]').count(),72);
  if(live){
   const checked=await page.evaluate(async images=>{
    let passed=0;
    for(let i=0;i<images.length;i+=5){
     await Promise.all(images.slice(i,i+5).map(async src=>{
      let el=new Image();el.src=src;
      await el.decode();
      if(el.naturalWidth===0||el.naturalHeight===0)throw Error('Image did not load '+src);
      passed++;
     }));
    }
    return passed;
   },catalog.flatMap(p=>p.photos));
   strict.equal(checked,221);
   console.log('Photos decoded in live mobile browser:',checked);
   const defaultPage=await fetch(url);
   console.log('Default URL version', (await defaultPage.text()).match(/armenia-guide-version" content="([^"]+)/)?.[1]);
  }
  strict.deepEqual(errors,[]);
  console.log('Search, Kecharis map, gallery, favorites and back navigation OK');
 } finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
