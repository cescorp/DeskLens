"""Orden para que una IA (Claude Code, Codex, Gemini, la ✦ IA de DeskLens…) agregue, cree o abra archivos en las partes de
un proyecto de DeskLens. Habla con el DeskLens que está abierto en este PC (127.0.0.1); no toca nada por su cuenta.

Uso (la IA lo ejecuta; tú respondes en el chat):
  python desklens_ia.py opciones "Tienda Online" Material [--archivo C:\\ruta\\informe.pdf]
      → carpetas de esa parte (a, b, c…) para preguntarte cuál, y si DeskLens abre ese tipo de archivo
  python desklens_ia.py copiar "Tienda Online" "H:\\Material\\tienda" "C:\\ruta\\informe.pdf" [--conflicto renombrar|reemplazar]
  python desklens_ia.py mover  "Tienda Online" "H:\\Material\\tienda" "C:\\ruta\\informe.pdf" [--conflicto …]
  python desklens_ia.py crear  "Tienda Online" "H:\\Codigo\\tienda" notas.md [--desde borrador.txt]   (vacío si no)
  python desklens_ia.py abrir  "Tienda Online" "H:\\Material\\tienda" informe.pdf
  python desklens_ia.py agregar-carpeta "Tienda Online" Material "H:\\Drive\\fotos-tienda"
      → agrega una carpeta entera a esa parte (con su ancla, como ＋ Añadir carpetas); no mueve nada

Copiar, mover, crear y agregar-carpeta esperan a que confirmes en la ventana de DeskLens (hasta 3 min), salvo que
esa confirmación esté apagada en ⚙ Ajustes › IA. Lo hecho se abre en una pestaña
si DeskLens ve ese tipo. Puerto: el de ⚙ Ajustes (config.json) o la variable DESKLENS_PUERTO.
Para la IA: lee primero historial/organizador/MAPA.md (proyectos, partes y carpetas) y PREGUNTA al usuario la carpeta
(a, b, c…) y si copiar o mover antes de ejecutar copiar/mover/crear.
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent


def puerto():
    if os.environ.get("DESKLENS_PUERTO"):
        return int(os.environ["DESKLENS_PUERTO"])
    try:
        return int(json.loads((RAIZ / "config.json").read_text(encoding="utf-8-sig")).get("ajustes", {}).get("puerto", 8765))
    except (OSError, ValueError):
        return 8765


def llamar(ruta, datos=None):
    url = f"http://127.0.0.1:{puerto()}{ruta}"
    req = urllib.request.Request(url, data=None if datos is None else json.dumps(datos).encode("utf-8"),
                                 headers={"X-DeskLens": "1", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return {"error": "?", **json.loads(e.read() or b"{}")}
        except ValueError:
            return {"error": f"HTTP {e.code}"}
    except OSError:
        return {"error": "DeskLens no está abierto en este PC (o usa otro puerto)."}


def salir(d, codigo=0):
    print(json.dumps(d, ensure_ascii=False, indent=2))
    sys.exit(codigo)


def proyecto_id(nombre):
    r = llamar("/api/ia/opciones", {"proyecto": nombre})
    if r.get("error") or not r.get("id"):
        salir(r, 1)
    return r["id"]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="orden", required=True)
    o = sub.add_parser("opciones"); o.add_argument("proyecto"); o.add_argument("parte", nargs="?", default=""); o.add_argument("--archivo", default="")
    for a in ("copiar", "mover"):
        s = sub.add_parser(a); s.add_argument("proyecto"); s.add_argument("carpeta"); s.add_argument("origen")
        s.add_argument("--conflicto", choices=["renombrar", "reemplazar"], default="")
    c = sub.add_parser("crear"); c.add_argument("proyecto"); c.add_argument("carpeta"); c.add_argument("nombre"); c.add_argument("--desde", default="")
    b = sub.add_parser("abrir"); b.add_argument("proyecto"); b.add_argument("carpeta"); b.add_argument("nombre")
    g = sub.add_parser("agregar-carpeta"); g.add_argument("proyecto"); g.add_argument("parte"); g.add_argument("ruta")
    a = ap.parse_args()

    if a.orden == "opciones":
        r = llamar("/api/ia/opciones", {"proyecto": a.proyecto, "parte": a.parte, "archivo": str(Path(a.archivo).resolve()) if a.archivo else ""})
        salir(r, 1 if r.get("error") else 0)

    if a.orden == "agregar-carpeta":
        pedido = {"accion": "carpeta", "id": proyecto_id(a.proyecto), "parte": a.parte, "ruta": str(Path(a.ruta).resolve())}
    else:
        pedido = {"accion": a.orden, "id": proyecto_id(a.proyecto), "carpeta": a.carpeta}
    if a.orden in ("copiar", "mover"):
        pedido.update(origen=str(Path(a.origen).resolve()), conflicto=a.conflicto)
    elif a.orden == "crear":
        pedido.update(nombre=a.nombre, contenido=Path(a.desde).read_text(encoding="utf-8") if a.desde else "")
    elif a.orden == "abrir":
        pedido.update(nombre=a.nombre)
    r = llamar("/api/ia/pedir", pedido)
    if r.get("error"):
        salir(r, 1)
    if a.orden != "abrir" and r.get("estado") == "espera":
        print("Esperando a que lo confirmes en la ventana de DeskLens…", file=sys.stderr)
    fin = time.time() + 180
    while time.time() < fin:
        e = llamar(f"/api/ia/estado?id={r['id']}")
        if e.get("estado") in ("hecho", "cancelado", "error", "desconocido"):
            if e["estado"] == "hecho" and not e.get("abre") and a.orden != "agregar-carpeta":
                e["aviso"] = "DeskLens no abre este tipo de archivo: está en su carpeta, ábrelo con su programa."
            salir(e, 0 if e["estado"] == "hecho" else 1)
        time.sleep(0.7)
    salir({"estado": "sin respuesta", "error": "Nadie confirmó en la ventana en 3 minutos."}, 1)


if __name__ == "__main__":
    main()
