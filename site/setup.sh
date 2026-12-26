#!/bin/bash
# Standstill setup, for Mac and Linux.
# It downloads Rayhunter from the EFF's GitHub page, checks the download, and runs the EFF's own installer on your hotspot.
# The download is deleted at the end.
set -u

main() {
  local FROM="${STANDSTILL_FROM:-https://github.com/EFForg/rayhunter/releases/latest/download}" LATEST="${STANDSTILL_LATEST:-https://github.com/EFForg/rayhunter/releases/latest}" WAIT="${STANDSTILL_WAIT:-3}"
  if [ -n "${STANDSTILL_TEST:-}" ]; then exec 3<&0; else exec 3</dev/tty || { echo "Paste this into Terminal, please."; return 1; }; fi
  bold() { printf '\n\033[1m%s\033[0m\n' "$1"; }
  stop() { printf '\n\033[31m%s\033[0m\n' "$1"; exit 1; }
  ask() { printf '%s ' "$1"; IFS= read -r REPLY <&3 || stop "No answer, so I stopped."; }

  # Lots of home routers live at the TP-Link's address too, and the installer must never run on one of those.
  # So look for two things Rayhunter's own installer relies on: the M7350's settings script, or its web command page.
  is_m7350() {
    local P R; for P in js/settings.min.js settings.min.js; do R="$(curl -fs --max-time 6 "http://$IP/$P" | head -c 300 | tr -d '\0')"; case "$R" in ''|'<'*|*'<html'*|*'<HTML'*|*'<!'*) ;; *) return 0;; esac; done
    R="$(curl -fs --max-time 6 -d '{"module":"webServer","action":0}' "http://$IP/cgi-bin/qcmap_web_cgi" | head -c 2000 | tr -d '\0')"; case "$R" in '{'*'"result"'*) return 0;; esac; return 1
  }

  bold "Which hotspot do you have?"
  echo "  1  Orbic RC400L"; echo "  2  Kajeet RC400L (looks like the Orbic, from a school or library)"; echo "  3  TP-Link M7350"
  local KIND; while :; do ask "Type 1, 2 or 3:"; case "$REPLY" in 1|2|3) KIND=$REPLY; break;; esac; done
  local IP=192.168.1.1; [ "$KIND" = 3 ] && IP=192.168.0.1; IP="${STANDSTILL_IP:-$IP}"

  local OS; case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) OS=macos-arm;; Darwin-x86_64) OS=macos-intel; [ "$(sysctl -n sysctl.proc_translated 2>/dev/null)" = 1 ] && OS=macos-arm;;
    Linux-x86_64) OS=linux-x64;; Linux-aarch64|Linux-arm64) OS=linux-aarch64;; Linux-armv7*|Linux-armv8*) OS=linux-armv7;;
    *) stop "Rayhunter doesn't have an installer for this computer. Try a Mac, Linux or Windows one.";; esac
  command -v unzip >/dev/null || stop "This needs 'unzip'. Install it, then paste the line again."

  bold "Downloading Rayhunter from the EFF (about 20 MB)"
  TMP="$(mktemp -d)" || stop "Couldn't make a temporary folder."; trap 'rm -rf "$TMP"' EXIT
  local TAG; TAG="$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$LATEST")" || stop "Can't reach GitHub. Check your internet, then paste the line again."; TAG="${TAG##*/}"
  case "$TAG" in v[0-9]*) ;; *) stop "GitHub didn't say which version is newest. Try again in a few minutes.";; esac
  local NAME="rayhunter-$TAG-$OS"
  curl -fL --progress-bar "$FROM/$NAME.zip" -o "$TMP/r.zip" && curl -fsSL "$FROM/$NAME.zip.sha256" -o "$TMP/r.sha" || stop "The download didn't finish. Check your internet, then paste the line again."
  local WANT GOT; WANT="$(cut -d' ' -f1 "$TMP/r.sha" | tr 'A-F' 'a-f')"; if command -v shasum >/dev/null; then GOT="$(shasum -a 256 "$TMP/r.zip" | cut -d' ' -f1)"; else GOT="$(sha256sum "$TMP/r.zip" | cut -d' ' -f1)"; fi
  [ ${#WANT} = 64 ] && [ "$WANT" = "$GOT" ] || stop "The download got damaged on the way, so I didn't use it. Paste the line again."
  unzip -q "$TMP/r.zip" -d "$TMP" || stop "Couldn't open the download."
  [ -f "$TMP/$NAME/installer" ] || stop "The EFF changed how Rayhunter is packed. Please report this on Standstill's GitHub page."
  chmod +x "$TMP/$NAME/installer"; [ "$(uname -s)" = Darwin ] && xattr -d com.apple.quarantine "$TMP/$NAME/installer" 2>/dev/null
  echo "Downloaded $TAG and checked it."

  bold "Now join the hotspot's Wi-Fi on this computer"
  echo "It has no internet, or very little. That's fine, stay on it."
  local ODD=''; while :; do
    ask "Press Return once you've joined."
    if [ "$KIND" = 3 ]; then
      if is_m7350 || { [ "${ODD:-}" = 1 ] && [ "$REPLY" = HOTSPOT ]; }; then break; fi
      if curl -s -o /dev/null --max-time 6 "http://$IP/"; then
        echo "Something answered, but it doesn't look like an M7350. It may be your home router, so I left it alone. Check which Wi-Fi you're on."
        echo "Only if you're sure this is the hotspot, type HOTSPOT before you press Return."; ODD=1; continue
      fi
    else case "$(curl -s --max-time 6 "http://$IP/goform/GetLoginInfo")" in *retcode*) break;; esac; fi
    echo "I can't see the hotspot yet. Check the Wi-Fi name, wait a few seconds, and try again."
  done

  local PASS=''
  if [ "$KIND" = 1 ]; then bold "What's the hotspot's Wi-Fi password?"; echo "You won't see it as you type. If you've changed the admin password, use that one."; printf 'Password: '; if [ -t 3 ]; then IFS= read -rs PASS <&3; echo; else IFS= read -r PASS <&3; fi; [ -n "$PASS" ] || stop "No password, so I stopped. Paste the line again when you have it."; fi
  [ "$KIND" = 2 ] && PASS='$m@rt$p0tc0nf!g'

  bold "Installing. Don't turn the hotspot off."
  if [ "$KIND" = 3 ]; then (cd "$TMP/$NAME" && ./installer tplink --admin-ip "$IP" <&3); else (cd "$TMP/$NAME" && ./installer orbic --admin-ip "$IP" --admin-password "$PASS" <&3); fi || stop "The installer stopped. The usual reason is a wrong password. The lines above say more. It's safe to try again."

  bold "Waiting for the hotspot to restart. Join its Wi-Fi again if it drops."
  local i; for i in $(seq 1 80); do case "$(curl -fs --max-time 3 "http://$IP${STANDSTILL_PORT-:8080}/api/qmdl-manifest" | tr -d '\0')" in '{'*'"current_entry"'*) printf '\n\033[32m\033[1mDone. Your hotspot is listening for fake towers.\033[0m\nYou can close this window and go back to the Standstill page.\n'; return 0;; esac; printf '.'; sleep "$WAIT"; done
  echo; echo "It's installed, but I couldn't reach it to check. Look for a green line across the top of its screen."; echo "If it's there, you're done. If not, turn the hotspot off and on again."
}
main "$@"
