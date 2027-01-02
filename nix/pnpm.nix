# The pnpm release that package.json's `packageManager` pins. Older versions
# reject the lockfile as out of date, and nixpkgs lags behind, so this installs
# the static release binary. Bump it whenever `packageManager` moves.
{
  lib,
  stdenvNoCC,
  fetchurl,
  nodejs-slim,
}:

let
  version = "12.26.0";
  sources = {
    x86_64-linux = {
      arch = "x64";
      sha256 = "69a290bc5f10574bac61086b969c902f73d979c6a1d81070600ba95408cabbe8";
    };
    aarch64-linux = {
      arch = "arm64";
      sha256 = "d90eb5287fe7adc27467d06388e2aafa37e3982de2ec4eaa08cd710b9b34b7b1";
    };
  };
  source = sources.${stdenvNoCC.hostPlatform.system};
in
stdenvNoCC.mkDerivation {
  pname = "pnpm";
  inherit version;

  src = fetchurl {
    url = "https://github.com/pnpm/pnpm/releases/download/v${version}/pnpm-linux-${source.arch}-musl.tar.gz";
    inherit (source) sha256;
  };
  sourceRoot = ".";

  installPhase = ''
    runHook preInstall
    install -Dm755 "$(find . -type f -name pnpm | head -1)" $out/bin/pnpm
    runHook postInstall
  '';
  dontFixup = true;

  # fetchPnpmDeps reads this from the pnpm it is given.
  passthru = { inherit nodejs-slim; };

  meta = {
    mainProgram = "pnpm";
    platforms = lib.attrNames sources;
  };
}
