async function test(){
 const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict'),crypto=require('node:crypto')
 const live=process.env.LIVE==='true',url=live?'https://vartazaryankaren14.github.io/Armenia-guide/':'https://guide.test/'
 const html=fs.readFileSync('index.html','utf8'),places=require('./catalog.json'),food=require('./restaurants.json'),all=places.concat(food)
 const version='guide-20261228-v18'
 assert.deepEqual(JSON.parse(html.match(/^const PLACES = (.+);$/m)[1]),places)
 assert.deepEqual(JSON.parse(html.match(/^const RESTAURANTS = (.+);$/m)[1]),food)
 assert.equal(places.length,72);assert.equal(food.length,8);assert.equal(new Set(all.map(p=>p.id)).size,80)
 assert.equal(new Set(all.flatMap(p=>p.photos)).size,245)
 if(live){
  for(const path of ['','restaurants.json']){
   const expected=fs.readFileSync(path||'index.html','utf8')
   for(let i=0;i<30;i++){
    const response=await fetch(url+path+'?v='+version+'&check='+i)
    if(response.ok&&await response.text()===expected)break
    if(i===29)throw Error('Pages did not update '+path)
    await new Promise(f=>setTimeout(f,6500))
   }
   console.log('Published bytes verified',path||'index.html')
  }
 }
 for(const p of food)for(const link of p.photos){
  const [path,hash]=link.split('?v=')
  const data=live?Buffer.from(await (await fetch(url+link)).arrayBuffer()):fs.readFileSync(path)
  assert.equal(crypto.createHash('sha256').update(data).digest('hex').slice(0,12),hash)
 }
 console.log('Passed 24 original restaurant file checks')
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,locale:'ru-RU'})
  const errors=[]
  page.setDefaultTimeout(7500)
  page.on('pageerror',e=>{errors.push(e.message);console.log('Page error',e.message)})
  await page.route('**/*',r=>{
   const u=r.request().url()
   if(u.startsWith('https://telegram.org/js/'))return r.fulfill({contentType:'text/javascript',body:'window.Telegram={WebApp:{ready(){},expand(){},openLink(x){window.last=x}}};'})
   if(!u.startsWith(url))return r.abort()
   if(live)return r.continue()
   const path=new URL(u).pathname.slice(1)||'index.html'
   return fs.existsSync(path)?r.fulfill({path}):r.abort()
  })
  const visit=async path=>page.goto(url+'?v='+version+path,{waitUntil:'domcontentloaded'})
  await visit('')
  const count=async n=>assert.equal(await page.locator('#listings [data-open]').count(),n)
  const click=s=>page.locator(s).click()
  await count(72)
  await click('[data-open="22"]');await click('#detailSave')
  await click('#closeDetail')
  await click('#foodShortcut');await count(8)
  for(const [k,n] of [['Армянская',7],['Грузинская',1],['Международная',1],['Все кухни',8]]){
   await click('[data-cat="'+k+'"]');await count(n)
  }
  for(const q of ['Каманча','Долмама','тун ламаджо','Туманян Хинкали','sherep','тархуном']){
   await page.fill('#search',q);await count(1)
  }
  await page.fill('#search','');await count(8)
  await click('[data-open="79"]');await click('#detailSave');await click('#closeDetail')
  await click('#favoritesNav');await count(2)
  await click('[data-cat="Где поесть"]');await count(1)
  await click('#homeNav');await count(72)
  await page.fill('#search','хинкали');await count(1)
  await page.fill('#search','кечарис');assert.ok(await page.locator('[data-open="22"]').count())
  await click('#foodNav');await count(8)
  await visit('&section=food');await count(8)
  await click('#favoritesNav');await count(2)
  await click('#foodNav')
  console.log('Cuisines, restaurant and landmark search, reload, favorites and deep link passed')
  for(const width of (live?[375]:[320,375,430,760])){
   await page.setViewportSize({width,height:812})
   const result=await page.evaluate(async ({all,width})=>{
    const $=s=>document.querySelector(s),els=s=>[...document.querySelectorAll(s)]
    function check(ok,msg){if(!ok)throw Error(width+' '+msg)}
    const inside=e=>{const b=e.getBoundingClientRect();check(b.left>=-1&&b.right<=innerWidth+1&&b.height>0,'overflow '+e.className)}
    check(document.documentElement.scrollWidth<=width+1,'page overflow')
    els('.bottom button,#categoryChips button,.food-card').forEach(inside)
    let imgs=0
    for(const [i,p] of all.entries()){
     if(!p.cuisines)continue
     $('[data-open="'+i+'"]').click()
     check($('.detail-name').textContent===p.name&&$('.detail-desc').textContent===p.description&&$('.tip').textContent.endsWith(p.tip),'text '+p.name)
     check($('.food-phone').getAttribute('href')==='tel:'+p.phone.replace(/\s+/g,'')&&$('.destination strong').textContent===p.address,'contact')
     check($('#detailMaps').href===p.yandex&&$('.food-site').href===p.site,'website')
     if(p.menu)check($('.food-menu').href===p.menu,'menu')
     for(const a of els('.food-detail a[data-external]')){window.last='';a.click();check(window.last===a.href,'link '+a.href)}
     els('.food-detail a,.food-detail .action,.food-detail .tip,.detail-name').forEach(inside)
     check($('#detail').scrollWidth<=$('#detail').clientWidth+1,'detail overflow')
     for(let j=0;j<3;j++){
      const img=$('#mainPhotoImage')
      check(img.getAttribute('src')===p.photos[j],'photo url')
      await img.decode();check(img.naturalWidth>0,'image')
      check($('#photoCredit a').getAttribute('href')===p.photoCredits[j].url,'credit')
      $('#photoCredit a').click();check(window.last===$('#photoCredit a').href,'source')
      imgs++;$('#photoNext').click()
     }
     $('#photoPrev').click();check($('#mainPhotoImage').getAttribute('src')===p.photos[2],'prev')
     $('#closeDetail').click()
    }
    return imgs
   },{all,width})
   assert.equal(result,24);console.log('Checked 8 dining cards and 24 decoded photos at',width)
  }
  await click('#homeNav')
  await page.evaluate(places=>{
   for(const [i,p] of places.entries()){
    document.querySelector('[data-open="'+i+'"]').click()
    document.querySelector('#detailMaps').click()
    if(window.last!==p.yandex||document.querySelector('.detail-name').textContent!==p.name||document.querySelectorAll('#galleryThumbs img').length!==p.photos.length)throw Error(p.id)
    document.querySelector('#closeDetail').click()
   }
  },places)
  assert.deepEqual(errors,[]);console.log('All 72 original galleries and map buttons pass')
 }finally{await browser.close()}
 if(!live){
  for(const p of food){
   try{
    const r=await fetch(p.yandex,{signal:AbortSignal.timeout(10000)})
    const dest=new URL(r.url),id=p.yandex.split('/').at(-2)
    console.log('Map',p.name,r.status,dest.hostname,dest.pathname.slice(0,72),dest.pathname.includes(id)?'OK':'review')
    await r.body.cancel()
   }catch(e){console.log('Map',p.name,e.message)}
   await new Promise(f=>setTimeout(f,900))
  }
 }else{
  const previousURL=await (await fetch(url+'?v=guide-20261228-v17')).text()
  console.log('Previously shared URL version',previousURL.match(/armenia-guide-version" content="([^"]+)/)?.[1])
  console.log('Default release version',(await (await fetch(url)).text()).match(/armenia-guide-version" content="([^"]+)/)?.[1])
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})
