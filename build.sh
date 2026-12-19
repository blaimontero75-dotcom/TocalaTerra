#!/bin/sh
# Prepara la carpeta "dist" amb només el que s'ha de publicar.
set -e
cd "$(dirname "$0")"
rm -rf dist
mkdir -p dist/assets/css dist/assets/js dist/assets/img
cp *.html dist/
cp assets/css/fonts.css assets/css/site.css assets/css/motion.css assets/css/admin.css dist/assets/css/
mkdir -p dist/assets/fonts
cp assets/fonts/nuF*.woff2 dist/assets/fonts/
cp assets/js/site.js assets/js/motion.js assets/js/config.js assets/js/content.js assets/js/admin.js dist/assets/js/
cp assets/img/*.jpg assets/img/*.png dist/assets/img/
rm -f dist/assets/img/mapa.jpg
