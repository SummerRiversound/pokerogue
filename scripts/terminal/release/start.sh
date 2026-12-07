#!/bin/sh
# Start PokéRogue in the terminal from this folder (macOS, Linux)
cd "$(dirname "$0")" || exit 1
exec node game/play.js "$@"
