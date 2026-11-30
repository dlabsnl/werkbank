#!/bin/sh
# Signs a release exe for the updates (update.rs) and checks the signature against the key built into Werkbank.
# The secret key comes on stdin (from the vault) and only lives in a throwaway container's memory.
# Usage: <secret key on stdin> build/sign.sh path/to/werkbank-X.Y.Z-windows-x64.exe X.Y.Z
set -eu
exe=$1 version=$2
dir=$(cd "$(dirname "$exe")" && pwd) name=$(basename "$exe")
key=$(sed -n 's/^const KEY: &str = "\(.*\)";$/\1/p' "$(dirname "$0")/../src-tauri/src/update.rs")
[ -n "$key" ] || { echo "no release key in update.rs" >&2; exit 1; }
docker run --rm -i --tmpfs /k:mode=700 -v "$dir":/w debian:13 sh -euc '
  cat > /k/key
  apt-get update -qq >/dev/null && apt-get install -y -qq minisign >/dev/null 2>&1 </dev/null
  minisign -S -s /k/key -m "/w/$1" -t "werkbank $2" >/dev/null
  minisign -V -P "$3" -m "/w/$1" -x "/w/$1.minisig"
' sh "$name" "$version" "$key"
