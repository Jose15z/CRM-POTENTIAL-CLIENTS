import csv
import html
import json
import re
import unicodedata
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
escape = html.escape

def slug(name):
    ascii_name = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode()
    return re.sub('[^a-z0-9]+', '-', ascii_name.lower()).strip('-')

def page(title, body, attrs='', font='Inter', style=''):
    fonts = quote(font).replace('%20', '+')
    return f'''<!doctype html>
<html lang="es-CO"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>{escape(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family={fonts}&display=swap"><link rel="stylesheet" href="/shared/site.css"></head>
<body {attrs} style="{style}">{body}<script src="/shared/site.js" defer></script></body></html>'''

def demo(row, design, record):
    name = row['Negocio']
    title, action, section, offers, field, colors, font, layout, audience = design.split('|')
    primary_id = 'contacto' if action.startswith(('Cotizar', 'Consultar', 'Armar')) else 'oferta'
    items = [item.split('/', 1) for item in offers.split(';')]
    contact_links = []
    for key, label, prefix in [('whatsapp','WhatsApp','https://wa.me/57'),('phone','Llamar','tel:+57'),('map','Cómo llegar',''),('social','Red social oficial','')]:
        value = record.get(key)
        if value:
            url = prefix + value
            contact_links.append(f'<a class="secondary" href="{escape(url)}">{label} ↗</a>')
    cards = []
    filters = ['<button type="button" data-filter="" aria-pressed="true">Todo</button>']
    for pos, (item, detail) in enumerate(items):
        filename = ['one.webp','two.webp','hero.webp'][pos]
        filters.append(f'<button type="button" data-filter="{pos}" aria-pressed="false">{escape(item)}</button>')
        cards.append(f'''<article data-category="{pos}"><img src="images/{filename}" alt="" width="480" height="300"><div class="card-copy"><h3>{escape(item)}</h3><p>{escape(detail)}</p><button type="button" class="detail" data-detail="{pos}">Ver detalle <span aria-hidden="true">↗</span></button></div></article>''')
    address = record.get('address')
    where = escape(address) if address else 'Armenia, Quindío'
    offer_note = 'Contenido de muestra. Consulta la oferta vigente con el negocio.'
    contact_title = action if primary_id == 'contacto' else {
        'Menú':'Consulta la carta vigente', 'Menú y eventos':'Consulta por tu evento', 'Portafolio':'Cuéntanos qué tienes en mente',
        'Proyectos':'Cuéntanos sobre tu espacio', 'Vehículos':'Consulta por un vehículo', 'Colección':'Consulta disponibilidad'
    }.get(section, 'Haz una consulta')
    card_data = escape(json.dumps(items, ensure_ascii=False), quote=True)
    captions = ['Catálogo de referencia', 'Fotografía ilustrativa']
    variant = f'brand-{row["Orden"]}'
    body = f'''
<a class="skip" href="#inicio">Ir al contenido</a>
<header class="top"><a class="brand" href="#inicio">{escape(name)}</a><nav aria-label="Principal"><a href="#oferta">{escape(section)}</a><a href="#contacto">Contacto</a></nav></header>
<main>
<section class="hero" id="inicio" aria-labelledby="title">
<div class="hero-text"><span class="label">Armenia, Quindío</span><h1 id="title">{escape(title)}</h1><a class="action" href="#{primary_id}">{escape(action)} <span aria-hidden="true">↗</span></a></div>
<figure class="hero-image"><img src="images/hero.webp" alt="" width="1200" height="780"><figcaption>{captions[1]}</figcaption></figure></section>
<section class="content" id="oferta"><div class="section-head"><div><h2>{escape(section)}</h2><p>{offer_note}</p></div><div class="filters" role="group" aria-label="Filtrar por categoría">{''.join(filters)}</div></div>
<div class="cards">{''.join(cards)}</div></section>
<section class="contact" id="contacto"><div class="contact-text"><span class="label">Contacto</span><h2>{escape(contact_title)}</h2><p class="address">{where}</p><div class="links">{''.join(contact_links)}</div></div>
<form class="inquiry"><p class="demo-note">Formulario de demostración. La consulta se prepara en esta página.</p><label>Tu nombre<input name="nombre" placeholder="Escribe tu nombre" required maxlength="100"></label><label>{escape(field)}<textarea name="consulta" rows="2" required maxlength="800"></textarea></label><button type="submit" class="action">Probar consulta <span aria-hidden="true">↗</span></button><p class="feedback" role="status"></p></form></section>
</main>
<footer><span>{escape(name)}</span><span>Propuesta de sitio web</span></footer>
<dialog data-items="{card_data}"><form method="dialog"><button class="close" aria-label="Cerrar detalle">×</button></form><img alt="" width="480" height="300"><div class="dialog-copy"><p class="label">Ejemplo ilustrativo</p><h2></h2><p class="description"></p><a class="action" href="#contacto">Consultar</a></div></dialog>'''
    bg, fg, accent = colors.split()
    style = f"--bg:{bg};--fg:{fg};--accent:{accent};--title:'{font}'"
    return page(f'{name} · Armenia', body, f'class="{layout} {variant}"', font, style), action, audience

def build():
    with (ROOT/'negocios.csv').open() as source:
        rows = [r for r in csv.DictReader(source) if r['Orden'].isdigit() and r['Sector'] and r['Fuente principal']]
    designs = (ROOT/'concepts.txt').read_text().splitlines()
    research_path = ROOT/'research.json'
    research = json.loads(research_path.read_text()) if research_path.exists() else {}
    assert len(rows) == len(designs) == len({slug(row['Negocio']) for row in rows})
    index = []
    output = []
    for row, design in zip(rows, designs, strict=True):
        name = row['Negocio']
        key = slug(name)
        record = research.get(name, {})
        rendered, action, audience = demo(row, design, record)
        folder = ROOT/'demos'/key
        folder.mkdir(parents=True, exist_ok=True)
        (folder/'index.html').write_text(rendered)
        photos = f'capturas/{key.replace("-", "_")}/'
        count = len(list((ROOT/photos).glob('*.png')))
        pending = record.get('pending', ['Verificar datos y canales de contacto'])
        pending = list(dict.fromkeys(['Horarios vigentes', *pending]))
        url = f'/demos/{key}/'
        if count:
            files = sorted((ROOT/photos).glob('*.png'))
            gallery = []
            for view in ('escritorio', 'movil'):
                figures = []
                for image in files:
                    if image.name.startswith(view + '_'):
                        label = image.stem.split('_', 2)[-1].replace('_', ' ').capitalize()
                        figures.append(f'<figure><a href="{image.name}"><img src="{image.name}" alt="{label}" loading="lazy"></a><figcaption>{label}</figcaption></figure>')
                gallery.append(f'<section><h2>{view.capitalize()}</h2><div class="capture-grid">{"".join(figures)}</div></section>')
            capture_body = f'<main class="index-content"><p><a href="/">Índice</a> · <a href="{url}">Abrir demo</a></p><h1>{escape(name)}</h1><p>{count} capturas de la propuesta.</p>{"".join(gallery)}</main>'
            (ROOT/photos/'index.html').write_text(page(f'Capturas · {name}', capture_body, 'class="capture-index"', 'Instrument Sans'))
        index.append(f'<tr><th scope="row">{escape(name)}</th><td><a href="{url}">Abrir demo ↗</a></td><td><a href="/{photos}">Ver carpeta</a> <small>{count} PNG</small></td><td>{escape(action)}</td><td>{escape("; ".join(pending))}</td></tr>')
        output.append(dict(nombre=name, demo=url, capturas=photos, cantidad=count, accion=action, pendientes=pending, publico=audience, fuentes=record.get('sources',[])))
    body = f'''<main class="index-content"><header><p class="label">Armenia, Quindío</p><h1>Propuestas web</h1><p>{len(rows)} negocios locales. Abre una demo para recorrerla o revisa sus capturas.</p></header>
<div class="table-wrap"><table><thead><tr><th>Negocio</th><th>Vista previa</th><th>Capturas</th><th>Acción principal</th><th>Datos pendientes</th></tr></thead><tbody>{''.join(index)}</tbody></table></div></main>'''
    (ROOT/'index.html').write_text(page('Propuestas web · Armenia', body, 'class="portfolio"', 'Instrument Sans'))
    (ROOT/'entrega.json').write_text(json.dumps(output, ensure_ascii=False, indent=2)+'\n')

if __name__ == '__main__':
    build()
