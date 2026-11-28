#!/usr/bin/env python3
"""Create a review ZIP of every photo currently shown by Armenia Guide's index.html.

This is read-only: no live galleries or image files are changed.
"""
import base64
import csv
import hashlib
import html
import io
import json
import re
import zipfile
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "index.html").read_text(encoding="utf-8")
MARKER = "const PLACES = "
pos = HTML.find(MARKER)
if pos < 0:
    raise RuntimeError("Could not find the live PLACES gallery in index.html")
PLACES, used = json.JSONDecoder().raw_decode(HTML[pos + len(MARKER):])
if not isinstance(PLACES, list) or not PLACES:
    raise RuntimeError("The embedded gallery is not a list")
CATALOG = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
if {p["id"] for p in PLACES} != {p["id"] for p in CATALOG}:
    raise RuntimeError("The list of places differs between index.html and catalog.json")
if len({p["id"] for p in PLACES}) != len(PLACES):
    raise RuntimeError("Duplicate place identifiers")

FOLDER = "Armenia_Guide_Фото_для_замены"
DEST = ROOT / "Armenia_Guide_Photos_for_review.zip"
MANIFEST = []
CARDS = []
unsafe = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
used_folders = set()
number = 0
total_bytes = 0
with zipfile.ZipFile(DEST, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1,
                     allowZip64=True) as archive:
    for order, place in enumerate(PLACES, 1):
        uid = place["id"]
        name = place["name"]
        safe_name = unsafe.sub("-", name).strip(" .")[:115]
        folder = f"{order:02d} - {safe_name} [{uid}]"
        if folder in used_folders:
            raise RuntimeError("Duplicate folder " + folder)
        used_folders.add(folder)
        tiles = []
        for slot, source in enumerate(place.get("photos", []), 1):
            if source.startswith("data:image/"):
                match = re.fullmatch(r"data:image/(webp|jpeg|png);base64,(.+)", source, re.DOTALL)
                if not match:
                    raise RuntimeError(f"Unsupported embedded image for {uid} slot {slot}")
                data = base64.b64decode(match.group(2), validate=True)
                ext = {"webp": "webp", "jpeg": "jpg", "png": "png"}[match.group(1)]
                code_path = "[embedded in index.html]"
            else:
                code_path = source.split("?", 1)[0].split("#", 1)[0]
                if not code_path.startswith("images/places/"):
                    raise RuntimeError("Unexpected photo path: " + code_path)
                imagefile = ROOT / code_path
                if not imagefile.is_file():
                    raise FileNotFoundError(f"{uid} slot {slot}: {imagefile}")
                data = imagefile.read_bytes()
                ext = imagefile.suffix.lower().lstrip(".")
                if ext not in ("webp", "jpg", "jpeg", "png"):
                    raise RuntimeError("Unsupported file extension " + ext)
            if len(data) < 50:
                raise RuntimeError(f"Image too small: {uid} slot {slot}")
            image_name = f"{uid}_{slot}.{ext}"
            rel = f"{folder}/{image_name}"
            archive.writestr(f"{FOLDER}/{rel}", data)
            digest = hashlib.sha256(data).hexdigest()
            MANIFEST.append({
                "id": uid, "place": name, "region": place.get("region", ""),
                "slot": slot, "folder": folder, "filename": image_name,
                "current_source": code_path, "sha256_original": digest,
            })
            escaped = html.escape(rel, quote=True)
            tiles.append(
                f'<a href="{quote(rel)}" target="_blank" title="Открыть изображение">'
                f'<img src="{quote(rel)}" loading="lazy" alt="{html.escape(name)} — фото {slot}">'
                f'<span>Фото {slot} · {html.escape(image_name)}</span></a>'
            )
            number += 1
            total_bytes += len(data)
        CARDS.append(
            f'<section class="card"><h2>{order:02d}. {html.escape(name)}</h2>'
            f'<small>{html.escape(place.get("region",""))} · {html.escape(uid)}</small>'
            f'<div class="photos">{"".join(tiles)}</div></section>'
        )
    csvio = io.StringIO()
    writer = csv.DictWriter(csvio, MANIFEST[0].keys(), delimiter=";")
    writer.writeheader()
    writer.writerows(MANIFEST)
    archive.writestr(f"{FOLDER}/СПИСОК_ФОТО.csv", "\ufeff" + csvio.getvalue())

    instructions = """ARMENIA GUIDE — ПАПКИ С ФОТОГРАФИЯМИ ДЛЯ ПРОВЕРКИ

Внутри — по одной папке на каждое место в Armenia Guide.
Все изображения скопированы из текущего кода сайта (index.html), включая
изображения, встроенные непосредственно в страницу.

Файлы <ID>_1.webp, <ID>_2.webp, <ID>_3.webp соответствуют порядку
фотографий в карточке: первая, вторая, третья.

КАК МЕНЯТЬ:
1. Распакуйте ZIP на компьютер.
2. Откройте «ПРОСМОТР_ВСЕХ_ФОТО.html» для просмотра картинок в браузере
   или открывайте папки по названиям достопримечательностей.
3. Замените не понравившееся фото новым, сохранив номер слота (1, 2, 3)
   и, по возможности, то же имя файла. Можно использовать .jpg/.png/.webp.
4. Не переименовывайте папки и не удаляйте идентификаторы [ag_...].
5. Упакуйте измененные папки в ZIP и отправьте его в ChatGPT.
   Можно прислать только изменённые папки, не обязательно весь архив.

ВЫГРУЗКА НЕ МЕНЯЕТ САЙТ. После получения отредактированного архива я
сверю изменения и подгружу новые фотографии в Armenia Guide.

«СПИСОК_ФОТО.csv» содержит идентификаторы, пути к изображениям в коде и
контрольные суммы. Не нужно редактировать этот файл.
Часть фотографий в проекте сгенерирована ИИ; они не являются
документальными снимками достопримечательностей.
"""
    archive.writestr(f"{FOLDER}/ИНСТРУКЦИЯ.txt", instructions)
    sheet = """<!doctype html><html lang="ru"><head><meta charset="utf-8">
<title>Armenia Guide — Все фотографии для проверки</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,-apple-system,Arial,sans-serif;background:#f7f5f2;color:#262525;margin:0 auto;max-width:1250px;padding:28px}
h1{margin-bottom:4px}p{color:#645e56}.toolbar{position:sticky;top:0;padding:14px 0;background:#f7f5f2;z-index:2}
input{box-sizing:border-box;border:1px solid #d2cbc4;border-radius:8px;padding:12px;font-size:16px;width:100%}
.card{background:white;border:1px solid #e6e1da;border-radius:12px;padding:16px;margin:16px 0}
h2{font-size:20px;margin:0 0 4px}small{color:#888}.photos{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:12px}
.photos a{color:#333;text-decoration:none;min-width:0}.photos img{display:block;width:100%;height:190px;object-fit:cover;border-radius:8px;background:#eee}
.photos span{display:block;font-size:12px;overflow-wrap:anywhere;margin-top:5px}
@media(max-width:640px){body{padding:14px}.photos{grid-template-columns:1fr}.photos img{height:240px}}
</style></head><body><h1>Armenia Guide — просмотр фотографий</h1>
<p>Все места и текущие фотографии из сайта. Нажмите на изображение, чтобы открыть его крупнее.</p>
<div class="toolbar"><input id="q" placeholder="Поиск по названию места или области" oninput="filterCards()"></div>
<div id="catalog">""" + "\n".join(CARDS) + """</div>
<script>function filterCards(){const q=document.getElementById('q').value.toLocaleLowerCase('ru');
for(const c of document.querySelectorAll('.card'))c.hidden=!c.textContent.toLocaleLowerCase('ru').includes(q)}
</script></body></html>"""
    archive.writestr(f"{FOLDER}/ПРОСМОТР_ВСЕХ_ФОТО.html", sheet)

with zipfile.ZipFile(DEST) as z:
    filenames = z.namelist()
    if len(MANIFEST) != number or number < 100 or len(used_folders) != len(PLACES):
        raise RuntimeError("Incomplete photo export")
    if len(filenames) != number + 3:
        raise RuntimeError("Unexpected ZIP entry count")
    bad = z.testzip()
    if bad:
        raise RuntimeError("ZIP validation failed: " + bad)
print(f"EXPORTED places={len(PLACES)} photos={number} bytes={total_bytes} ZIP={DEST.stat().st_size}")
