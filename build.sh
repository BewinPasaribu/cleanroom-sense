#!/bin/bash
# Build both deployable versions from the single-file source app/pemantauan-ruang.html
#   out/firebase  -> Firebase Hosting + Firestore + Storage
#   out/server    -> self-hosted Node.js server (no internet needed)
set -e
cd "$(dirname "$0")"
VER="${1:-1.0}"
[ -d node_modules ] || npm install
[ -d fb/node_modules ] || (cd fb && npm install)
[ -d srv/fonts/node_modules ] || (cd srv/fonts && npm install)
python3 fb/build_fb.py "$VER" out/firebase
python3 srv/build_srv.py out/firebase/public out/server
echo "Done: out/firebase and out/server"
