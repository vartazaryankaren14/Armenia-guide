#!/usr/bin/env python3
"""Download reference photos for private review and gently enhance, without altering geography."""
import io, json, math, pathlib, re, time, urllib.request, zipfile
from PIL import Image, ImageEnhance, ImageFilter, ImageOps, ImageDraw, ImageFont
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/"azat-enhanced"
OUT.mkdir(exist_ok=True)
REFERENCES=[
 ("01","Бирюзовое озеро и берега",[
  "https://hyurservice.com/images/private_tours/1/17422051575449/1920x1440.webp",
  "https://hyurservice.com/images/private_tours/1/17422051575449/1200x920.webp",
  "https://hyurservice.com/images/private_tours/1/17422051575449/600x460.webp",
 ],"Hyur Service"),
 ("02","Закат над водохранилищем",[
  "https://www.armgeo.am/wp-content/uploads/2015/04/0-47.jpg",
  "https://i0.wp.com/www.armgeo.am/wp-content/uploads/2015/04/0-47.jpg?ssl=1",
  "https://i0.wp.com/www.armgeo.am/wp-content/uploads/2015/04/0-47.jpg?resize=960%2C640&ssl=1"
 ],"Armenian Geographic"),
 ("03","Берега с высоты",[
  "https://www.hatis.am/images_list/uploaded/image_37Oob4tKN3_AzatReservoir%282%29.webp"
 ],"Hatis"),
 ("04","Вид в сторону Арарата",[
  "https://35photo.pro/photos_series_prev/29939/29939037_1000n.jpg",
  "https://35photo.pro/photos_main/29939/29939037_1000n.jpg"
 ],"35photo"),
 ("05","Тихая вода и отражения",[
  "https://www.armtrailstour.am/public/uploads/0000/20/2022/09/10/alexandr-hovhannisyan-eknypzrh-y4-unsplash.jpg",
  "https://armtrailstour.am/public/uploads/0000/20/2022/09/10/alexandr-hovhannisyan-eknypzrh-y4-unsplash.jpg",
 ],"ArmTrailsTour"),
]
def download(url):
 req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0 (compatible; ImageReview/1.0)","Accept":"image/avif,image/webp,image/*;q=0.8,*/*;q=0.5"})
 with urllib.request.urlopen(req,timeout=18) as resp:
  content=resp.read(14_000_000)
  if len(content)<7000:raise ValueError("Too small: "+str(len(content)))
  img=Image.open(io.BytesIO(content));img.load()
  if img.width<400 or img.height<280:raise ValueError("Too small image")
  return img.convert("RGB")
def enhance(src):
 img=ImageOps.exif_transpose(src).convert("RGB")
 w,h=img.size
 # Enhance without hallucinating details or reshaping any scenery.
 # 2x upscale for modest photos, smaller upscale for already large originals.
 factor=min(2.0,3400/w,2500/h)
 factor=max(1.0,factor)
 if factor>1:img=img.resize((round(w*factor),round(h*factor)),Image.Resampling.LANCZOS)
 img=ImageEnhance.Brightness(img).enhance(1.035)
 img=ImageEnhance.Contrast(img).enhance(1.055)
 img=ImageEnhance.Color(img).enhance(1.045)
 img=img.filter(ImageFilter.UnsharpMask(radius=1.4,percent=112,threshold=3))
 return img
records=[]
def process(key,title,source,img):
 out=enhance(img)
 filename=f"azat_{key}_enhanced.jpg"
 out.save(OUT/filename,format="JPEG",quality=94,subsampling=0,optimize=True)
 records.append({"number":key,"title":title,"source":source,"original_pixels":f"{img.width}×{img.height}","export_pixels":f"{out.width}×{out.height}","filename":filename})
 print("OK",key,title,img.size,"=>",out.size,flush=True)
for key,title,urls,provider in REFERENCES:
 errors=[]
 for url in urls:
  try:
   src=download(url)
   process(key,title,url,src)
   break
  except Exception as exc:
   errors.append(url+" -> "+str(exc)[:150])
 else:
  print("SKIPPED",key,provider," ; ".join(errors),flush=True)
# Add existing actual Armenia Guide gallery photos for side-by-side choice
for i in range(1,4):
 file=ROOT/f"images/places/ag_107_{i}.webp"
 if file.is_file():
  im=Image.open(file).convert("RGB")
  process(f"guide_{i}","Сейчас в Armenia Guide: фото "+str(i),f"Armenia Guide: images/places/ag_107_{i}.webp",im)
if len(records)<3:raise RuntimeError("Not enough photos could be processed")
def contact_sheet(rows):
 W=1380; cell_w=660; cell_h=470
 nrows=math.ceil(len(rows)/2)
 sheet=Image.new("RGB",(W,100+nrows*cell_h),(248,248,245))
 d=ImageDraw.Draw(sheet)
 d.text((30,25),"AZAT RESERVOIR - ENHANCED PHOTO SELECTION",fill=(40,40,40))
 for idx,x in enumerate(rows):
  im=Image.open(OUT/x["filename"]).convert("RGB")
  im.thumbnail((640,420),Image.Resampling.LANCZOS)
  col=idx%2; row=idx//2
  px=20+col*680;py=92+row*cell_h
  sheet.paste(im,(px+(640-im.width)//2,py))
  d.text((px+15,py+425),x["filename"]+" | "+x["original_pixels"],fill=(30,30,30))
 sheet.save(OUT/"preview_all.jpg",quality=90)
contact_sheet(records)
with open(OUT/"sources.json","w",encoding="utf-8") as f:json.dump(records,f,ensure_ascii=False,indent=2)
with open(OUT/"README.txt","w",encoding="utf-8") as f:
 f.write("AZAT RESERVOIR: enhanced photographs for private review\n\n"
 "Light sharpening, modest lighting and color enhancement, and high-quality resampling.\n"
 "NO structures, lakeshores, mountains or sky were invented or geometrically edited.\n"
 "An upscale alone cannot recreate detail missing in the source.\n"
 "Some photos are copyrighted. Check licensing/permission before public site use.\n"
 "01-05: sources from previous selection when downloadable. guide_1-3: current gallery on website.\n\n"
 "Files are JPEG, usable for selecting and replacing guide photos.\n\n")
zip_path=ROOT/"azat-reservoir-enhanced-photos.zip"
with zipfile.ZipFile(zip_path,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=2) as z:
 for file in sorted(OUT.iterdir()):
  z.write(file,arcname="Азатское водохранилище/"+file.name)
with zipfile.ZipFile(zip_path) as z:
 assert z.testzip() is None
print("FINAL",len(records), "files",zip_path.stat().st_size, "bytes",flush=True)
