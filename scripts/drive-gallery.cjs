const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const sharp = require('sharp');
const assert = require('node:assert/strict');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function fetchTegher(sha256) {
  const name = "-Տեղերի_վանական_համալիր_30.jpg".normalize('NFC');
  const prefix=crypto.createHash('md5').update(name).digest('hex');
  const url = 'https://upload.wikimedia.org/wikipedia/commons/'+prefix[0]+'/'+prefix.slice(0,2)+'/'+encodeURIComponent(name);
  for (let i=0;i<4;i++) {
    try {
      const r=await fetch(url,{headers:{'User-Agent':'ArmeniaGuideGallery/1.0 (https://github.com/vartazaryankaren14/Armenia-guide)'},signal:AbortSignal.timeout(60000)});
      if (!r.ok) throw Error('Commons status '+r.status);
      const b=Buffer.from(await r.arrayBuffer());
      assert.equal(digest(b),sha256,'Only accept the exact Google Drive file');
      return b;
    } catch (e) {console.log(e.message); if (i===3)throw e; await wait(6000*(i+1));}
  }
}
async function run(){
 const manifest=JSON.parse(await fs.readFile('gallery-input/manifest.json','utf8'));
 const results=[];
 for(const item of manifest.files){
   const {file,hash,from}=item;
   assert(/^[a-z0-9_]+\.webp$/.test(file));
   const dst='images/places/'+file;
   const src=from==='tegher'?await fetchTegher(hash):await fs.readFile(from==='existing'?dst:'gallery-input/'+file+'.source');
   assert.equal(digest(src),hash);
   const img=sharp(src,{failOn:'error'});
   const info=await img.metadata();
   assert(['jpeg','webp','png'].includes(info.format)&&info.width&&info.height);
   const output=from==='existing'?src:await img.rotate().resize({width:2560,height:2560,fit:'inside',withoutEnlargement:true}).webp({quality:92,effort:5,smartSubsample:true}).toBuffer();
   const decoded=await sharp(output).raw().toBuffer({resolveWithObject:true});
   const m=await sharp(output).metadata();
   assert.equal(m.format,'webp');assert(!m.exif&&!m.xmp);assert(decoded.info.width>0&&decoded.info.height>0);
   if(from!=='existing')await fs.writeFile(dst,output);
   results.push({file,sourceHash:hash,webpHash:digest(output),size:output.length,width:m.width,height:m.height});
   console.log(file,info.format,info.width,info.height,'=>',m.width,m.height,output.length);
 }
 await fs.writeFile('gallery-input/results.json',JSON.stringify(results,null,2)+'\n');
 if(manifest.validate) await require('../gallery-input/check.cjs')();
}
run().catch(e=>{console.error(e);process.exitCode=1;});
