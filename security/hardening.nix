# Web hardening for benpewitt.com. Installed by security/setup.sh, which copies
# this to /etc/nixos/hardening.nix and imports it. It adds to the server blocks in
# configuration.nix and visitors.nix and replaces nothing there. No SSH, firewall
# or user settings in here, so it cannot lock anyone out of the server.
{ lib, ... }:
let
  # What a service that only talks to nginx never needs. mkDefault: anything
  # set in configuration.nix wins.
  sandbox = lib.mapAttrs (_: lib.mkDefault) {
    NoNewPrivileges = true;
    PrivateTmp = true;
    PrivateDevices = true;
    ProtectHome = true;
    ProtectSystem = "full";
    ProtectKernelTunables = true;
    ProtectKernelModules = true;
    ProtectKernelLogs = true;
    ProtectControlGroups = true;
    ProtectClock = true;
    ProtectHostname = true;
    RestrictSUIDSGID = true;
    RestrictRealtime = true;
    RestrictNamespaces = true;
    LockPersonality = true;
    CapabilityBoundingSet = "";
    MemoryMax = "600M";
    TasksMax = 256;
  };
in
{
  services.nginx.commonHttpConfig = ''
    # Requests per second from one address: for pages and files, for the Name
    # Nursery API, and for the password-protected pages.
    limit_req_zone $binary_remote_addr zone=site:10m rate=100r/s;
    limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
    limit_req_zone $binary_remote_addr zone=locked:10m rate=1r/s;
    limit_req_status 429;
  '';

  services.nginx.virtualHosts."benpewitt.com" = {
    # Every location inherits these, as long as none has an add_header of its own.
    extraConfig = ''
      limit_req zone=site burst=1000 nodelay;
      add_header Strict-Transport-Security "max-age=15768000" always;
      add_header X-Content-Type-Options "nosniff" always;
      add_header X-Frame-Options "SAMEORIGIN" always;
      add_header Content-Security-Policy "frame-ancestors 'self'" always;
      add_header Referrer-Policy "strict-origin-when-cross-origin" always;
      add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
    '';
    locations = {
      "/baby-names/api/".extraConfig = "limit_req zone=api burst=40 nodelay;";
      "^~ /visitors/".extraConfig = "limit_req zone=locked burst=30 nodelay;";
      # The web root is a git checkout: server code and setup files are not pages.
      "~ ^/(ops|security|accounts)/".extraConfig = "return 404;";
      "~* [.](py|pyc|nix|sh|service|timer|bak|patch|bundle)$".extraConfig = "return 404;";
      "~ ^/[A-Za-z]+[.]md$".extraConfig = "return 404;";
    };
  };

  systemd.services.baby-names.serviceConfig = sandbox;
  # The wizard game: reachable through nginx only, and as nobody in particular
  # unless configuration.nix names a user.
  systemd.services.aetherfall = {
    environment.HOST = lib.mkDefault "127.0.0.1";
    serviceConfig = sandbox // { DynamicUser = lib.mkDefault true; };
  };
}
