#!/usr/bin/env bash
# Vercel builds on Linux. Keep the local Vite workflow usable without Rust.
set -euo pipefail

toolchain=1.92.0
if ! command -v rustup >/dev/null; then
  # The build image may not have rustup. Install it only in this build sandbox.
  temp="$(mktemp -d)"
  export CARGO_HOME="$temp/cargo" RUSTUP_HOME="$temp/rustup"
  export PATH="$CARGO_HOME/bin:$PATH"
  curl --proto '=https' --tlsv1.2 --fail --silent --show-error --retry 3 \
    https://static.rust-lang.org/rustup/archive/1.28.2/x86_64-unknown-linux-gnu/rustup-init \
    -o "$temp/rustup-init"
  echo "20a06e644b0d9bd2fbdbfd52d42540bdde820ea7df86e92e533c073da0cdd43c  $temp/rustup-init" | sha256sum -c -
  chmod +x "$temp/rustup-init"
  "$temp/rustup-init" -y --no-modify-path --default-toolchain none
fi

rustup toolchain install "$toolchain" --profile minimal --target wasm32-unknown-unknown --no-self-update
export RUSTUP_TOOLCHAIN="$toolchain"
cargo test --locked --manifest-path engine/Cargo.toml
npm run wasm
npm run test:hall
npm run build
