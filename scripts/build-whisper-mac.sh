#!/bin/bash
# Developer/release step. The booth only downloads the model.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/models/whisper"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
cd "$temp"
curl -fsSL --retry 3 https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.9.6 -o src.tgz
echo '7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445  src.tgz' | shasum -a 256 -c -
tar -xzf src.tgz
cd whisper.cpp-1.9.6
metal="OFF"
if [ "$(uname -m)" = "arm64" ]; then
  metal="ON"
fi
cmake -B out -DCMAKE_OSX_DEPLOYMENT_TARGET="${MACOSX_DEPLOYMENT_TARGET:-12.0}" \
  -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF \
  -DGGML_METAL="$metal" -DGGML_METAL_EMBED_LIBRARY="$metal" -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=ON
cmake --build out --target whisper-server --parallel 4
mkdir -p "$out"
cp out/bin/whisper-server LICENSE "$out/"
