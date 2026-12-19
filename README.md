# Toc a la Terra

Web del restaurant Toc a la Terra (Vic).

## Estructura
- `index.html`, `nosaltres.html`, `carta.html`, `horaris.html`, `reserva.html`: pàgines públiques.
- `avis-legal.html`, `privacitat.html`, `cookies.html`: textos legals.
- `admin.html`: zona d'administració (carta, horaris, contacte, textos, colors i fotos).
- `assets/js/content.js`: llegeix el contingut de Supabase i el posa a la pàgina.
- `assets/js/admin.js`: editor de l'administració.
- `assets/js/config.js`: adreça i clau **pública** de Supabase (és segura al navegador).
- `supabase/`: estructura de la base de dades i seguretat (`migrations/`) i contingut inicial (`seed/`).
- `build.sh`: prepara la carpeta `dist/` amb només el que s'ha de publicar.

## Com funciona l'administració
El contingut editable es guarda a Supabase (projecte `toc-a-la-terra`). Tothom el pot llegir; només
l'administrador (`tocalaterra@gmail.com`) el pot canviar, i ho garanteix la base de dades.
Si Supabase no respon, la web mostra el contingut que porta escrit als fitxers HTML.

## Reserves
Les reserves no es guarden: el formulari obre WhatsApp amb el missatge escrit.

## Publicar
```sh
sh build.sh   # genera dist/
```
Es puja el contingut de `dist/`.
