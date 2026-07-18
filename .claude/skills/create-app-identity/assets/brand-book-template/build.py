#!/usr/bin/env python3
"""Ensambla el brand book: master.html + fragments/*.html -> brand-book.html (+ preview envuelto)."""
import pathlib, sys

BASE = pathlib.Path(__file__).resolve().parent
master = (BASE / "master.html").read_text(encoding="utf-8")

SLOTS = {
    "<!-- SLOT:COMPONENTES -->": BASE / "fragments" / "componentes.html",
    "<!-- SLOT:MOTION -->": BASE / "fragments" / "motion.html",
    "<!-- SLOT:DATOS -->": BASE / "fragments" / "datos.html",
    "<!-- SLOT:VOZ -->": BASE / "fragments" / "voz.html",
    "<!-- SLOT:PANTALLAS -->": BASE / "fragments" / "pantallas.html",
}

missing = []
for marker, frag in SLOTS.items():
    if frag.exists():
        master = master.replace(marker, frag.read_text(encoding="utf-8"))
    else:
        missing.append(frag.name)

# Inyecta las variantes de logo en la galería del capítulo Marca.
LOGOS = [
    ("prosecnur-lockup-principal.svg", "Lockup principal", "claro"),
    ("prosecnur-lockup-horizontal.svg", "Horizontal", "claro"),
    ("prosecnur-lockup-horizontal-oscuro.svg", "Horizontal · fondo oscuro", "oscuro"),
    ("prosecnur-lockup-vertical.svg", "Vertical / apilada", "claro"),
    ("prosecnur-isotipo.svg", "Isotipo", "claro"),
    ("prosecnur-isotipo-gradiente.svg", "Isotipo · gradiente (icono)", "claro"),
    ("prosecnur-isotipo-oscuro.svg", "Isotipo · invertido", "oscuro"),
    ("prosecnur-mono-negro.svg", "Monocromo negro", "claro"),
    ("prosecnur-mono-blanco.svg", "Monocromo blanco · knockout", "foto"),
    ("prosecnur-appicon.svg", "Icono de app · retícula macOS", "claro"),
]
logo_dir = BASE / "logo"
cells = []
for fname, label, fondo in LOGOS:
    p = logo_dir / fname
    if not p.exists():
        missing.append(fname)
        continue
    svg = p.read_text(encoding="utf-8").strip()
    cls = {"claro": "", "oscuro": " bb-dark", "foto": " bb-photo"}[fondo]
    # límite de tamaño en celda
    style = ' style="max-height:96px"' if "appicon" in fname or "isotipo" in fname else ""
    svg = svg.replace("<svg ", f"<svg{style} ", 1)
    cells.append(
        f'<div class="bb-logo-cell"><div class="bb-logo-view{cls}">{svg}</div>'
        f'<div class="bb-logo-meta"><span class="bb-logo-name">{label}</span>'
        f'<span class="bb-logo-file">{fname}</span></div></div>'
    )
master = master.replace("<!-- SLOT:LOGOS -->", "\n".join(cells))

out = BASE / "brand-book.html"
out.write_text(master, encoding="utf-8")

wrapped = ("<!doctype html><html lang='es'><head><meta charset='utf-8'>"
           "<meta name='viewport' content='width=device-width,initial-scale=1'></head><body>"
           + master + "</body></html>")
(BASE / "preview-book.html").write_text(wrapped, encoding="utf-8")

print(f"OK brand-book.html ({len(master)} bytes)")
if missing:
    print("PENDIENTES:", ", ".join(missing))
