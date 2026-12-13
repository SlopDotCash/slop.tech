set -eu
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' || { echo "vc-box needs Node 24 or later; this machine has $(node --version)" >&2; exit 1; }
box="$HOME/.local/share/slop-box"
rm -rf "$box"
mkdir -p "$box/bin" "$box/dist" "$HOME/.local/bin"
mv "$HOME/vc-box" "$box/bin/vc-box"
mv "$HOME/vc-box.mjs" "$box/dist/vc-box.mjs"
chmod 755 "$box/bin/vc-box"
ln -sfn ../share/slop-box/bin/vc-box "$HOME/.local/bin/vc-box"
