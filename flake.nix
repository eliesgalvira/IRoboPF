{
  description = "Entorno de desarrollo y comprobaciones de IRoboPF";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      sistemas = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];
      porSistema = f: nixpkgs.lib.genAttrs sistemas (sistema: f nixpkgs.legacyPackages.${sistema});
    in
    {
      devShells = porSistema (
        pkgs:
        let
          irobopfCli = pkgs.writeShellScriptBin "irobopf" ''
            raiz="$(${pkgs.git}/bin/git rev-parse --show-toplevel 2>/dev/null || pwd)"
            exec ${pkgs.bun}/bin/bun "$raiz/cli/irobopf.ts" "$@"
          '';
        in
        {
          default = pkgs.mkShellNoCC {
            packages = [
              pkgs.bun
              pkgs.nodejs_24
              pkgs.nushell
              pkgs.ripgrep
              pkgs.git
              irobopfCli
            ];
          };
        }
      );

      formatter = porSistema (pkgs: pkgs.nixfmt);
    };
}
