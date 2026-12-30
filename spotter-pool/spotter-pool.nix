# Vehicle Spotter's review pool (app.py). Installed by spotter-pool/setup.sh, which
# copies this to /etc/nixos/spotter-pool.nix and imports it.
#
# The program has no network at all: systemd opens two unix sockets that only the
# web server can connect to. What reaches the review socket has passed the same
# password as /visitors/.
{ config, pkgs, ... }:
let
  socket = name: {
    description = "Vehicle Spotter review pool, ${name} socket";
    wantedBy = [ "sockets.target" ];
    socketConfig = {
      ListenStream = "/run/spotter-pool/${name}.sock";
      FileDescriptorName = name;
      Service = "spotter-pool.service";
      SocketUser = "root";
      SocketGroup = config.services.nginx.group;
      SocketMode = "0660";
    };
  };
in
{
  systemd.sockets.spotter-pool-public = socket "public";
  systemd.sockets.spotter-pool-review = socket "review";

  systemd.services.spotter-pool = {
    description = "Vehicle Spotter review pool";
    wantedBy = [ "multi-user.target" ];
    requires = [ "spotter-pool-public.socket" "spotter-pool-review.socket" ];
    after = [ "spotter-pool-public.socket" "spotter-pool-review.socket" ];
    serviceConfig = {
      ExecStart = "${pkgs.python3}/bin/python3 -I /var/www/html/spotter-pool/app.py serve";
      Sockets = [ "spotter-pool-public.socket" "spotter-pool-review.socket" ];
      Restart = "always";
      RestartSec = 2;
      DynamicUser = true;
      StateDirectory = "spotter-pool";
      StateDirectoryMode = "0700";
      UMask = "0077";
      PrivateNetwork = true;
      RestrictAddressFamilies = "AF_UNIX";
      IPAddressDeny = "any";
      ProtectSystem = "strict";
      ProtectHome = true;
      PrivateTmp = true;
      PrivateDevices = true;
      ProtectKernelTunables = true;
      ProtectKernelModules = true;
      ProtectKernelLogs = true;
      ProtectControlGroups = true;
      ProtectClock = true;
      ProtectHostname = true;
      ProtectProc = "invisible";
      RestrictRealtime = true;
      RestrictNamespaces = true;
      LockPersonality = true;
      NoNewPrivileges = true;
      CapabilityBoundingSet = "";
      SystemCallArchitectures = "native";
      SystemCallFilter = [ "@system-service" "~@privileged" ];
      SystemCallErrorNumber = "EPERM";
      MemoryMax = "200M";
      TasksMax = 100;
    };
  };

  services.nginx.commonHttpConfig = ''
    limit_req_zone $binary_remote_addr zone=spotterpool:5m rate=2r/s;
  '';

  # (No add_header here: it would drop the server's own headers in these locations.)
  services.nginx.virtualHosts."benpewitt.com".locations = {
    "^~ /vehicle-spotter/api/" = {
      proxyPass = "http://unix:/run/spotter-pool/public.sock";
      extraConfig = ''
        limit_req zone=spotterpool burst=20 nodelay;
        client_max_body_size 16k;
        proxy_set_header X-Pool-IP $remote_addr;
        proxy_read_timeout 15s;
      '';
    };
    "^~ /visitors/spotter/" = {
      proxyPass = "http://unix:/run/spotter-pool/review.sock";
      extraConfig = ''
        auth_basic "Visitors";
        auth_basic_user_file /var/lib/visitors/htpasswd;
        limit_req zone=spotterpool burst=40 nodelay;
        client_max_body_size 16k;
        proxy_set_header Authorization "";
        proxy_read_timeout 15s;
      '';
    };
    # The program and its setup files are not pages.
    "^~ /spotter-pool/".extraConfig = "return 404;";
  };
}
