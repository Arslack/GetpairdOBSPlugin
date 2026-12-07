#!/usr/bin/env bash
# Builds release/texte-distant-server_<version>_amd64.deb from release/server/app
# (made by `node packaging/build-server.js` on Linux x86_64).
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
here="$root/packaging/linux"
app="$root/release/server/app"
version="$(node -p "require('$root/packages/server/package.json').version")"
test -f "$app/texte-distant.cjs" || { echo "Run node packaging/build-server.js first." >&2; exit 1; }

pkg="$(mktemp -d)"
trap 'rm -rf "$pkg"' EXIT
chmod 755 "$pkg"
install -d "$pkg/DEBIAN" "$pkg/usr/lib" "$pkg/usr/bin" "$pkg/usr/lib/systemd/user" \
  "$pkg/usr/share/applications" "$pkg/usr/share/doc/texte-distant-server"
cp -r "$app" "$pkg/usr/lib/texte-distant"
install -m 755 "$here/texte-distant" "$pkg/usr/bin/texte-distant"
install -m 644 "$here/texte-distant.service" "$pkg/usr/lib/systemd/user/"
install -m 644 "$here/texte-distant-dock.desktop" "$pkg/usr/share/applications/"
{
  printf 'Texte distant\nCopyright (C) 2026 Texte distant contributors\n'
  printf 'License: GPL-2.0-or-later, see /usr/lib/texte-distant/LICENSE\n\n'
  cat "$app/THIRD-PARTY-LICENSES.txt"
} >"$pkg/usr/share/doc/texte-distant-server/copyright"

cat > "$pkg/DEBIAN/control" <<CONTROL
Package: texte-distant-server
Version: $version
Section: video
Priority: optional
Architecture: amd64
Maintainer: Texte distant contributors <noreply@github.com>
Homepage: https://github.com/Arslack/GetpairdOBSPlugin
Suggests: chromium-browser | google-chrome-stable | microsoft-edge-stable
Installed-Size: $(du -sk "$pkg/usr" | cut -f1)
Description: Texte distant server: tournament pairings to OBS texts
 Reads the pairings of a tournament (getpaird) and sends the texts to the
 "Texte distant" OBS plugin; dock web on http://127.0.0.1:8787/dock/.
 Start it with: systemctl --user enable --now texte-distant
CONTROL

mkdir -p "$root/release"
out="$root/release/texte-distant-server_${version}_amd64.deb"
dpkg-deb --root-owner-group --build "$pkg" "$out"
echo "$out"
