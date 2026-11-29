"""Inlines the fonts, the rank badges and the logo into marcus_src.html, giving one self-contained marcus.html.
python build_marcus.py <Inter.woff2> <out.html>   (run from anywhere; badge and logo art come from public/)"""
import sys, base64, pathlib
here = pathlib.Path(__file__).parent; pub = here.parent.parent / 'public'
b64 = lambda p, mime: f'data:{mime};base64,' + base64.b64encode(pathlib.Path(p).read_bytes()).decode()
s = (here / 'marcus_src.html').read_text()
s = s.replace('__FONT__', b64(sys.argv[1], 'font/woff2')).replace('__KANIT__', b64(pub / 'fonts/kanit-800-italic.woff2', 'font/woff2'))
for k, f in {'recruit': '1_recruit', 'bronze': '2_bronze', 'silver': '3_silver', 'gold': '4_gold', 'elite': '7_elite', 'apex': '9_apex'}.items():
    s = s.replace(f'__A_{k}__', b64(pub / f'strength/badges/wf_rank_{f}.webp', 'image/webp'))
s = s.replace('__A_logo__', b64(pub / 'brand/logo-wf.webp', 'image/webp'))
pathlib.Path(sys.argv[2]).write_text(s)
