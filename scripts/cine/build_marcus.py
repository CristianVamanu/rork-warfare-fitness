"""Inlines the Inter font into marcus_src.html, giving one self-contained marcus.html.
python build_marcus.py Inter.woff2 out.html   (Inter is the variable font, weights 100-900)"""
import sys, base64, pathlib
src = (pathlib.Path(__file__).parent / 'marcus_src.html').read_text()
font = base64.b64encode(pathlib.Path(sys.argv[1]).read_bytes()).decode()
pathlib.Path(sys.argv[2]).write_text(src.replace('__FONT__', 'data:font/woff2;base64,' + font))
