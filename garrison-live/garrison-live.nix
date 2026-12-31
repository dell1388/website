# The queue and referee of Garrison's 5v5 against a player (server.mjs). Installed by garrison-live/setup.sh, which
# copies this to /etc/nixos/garrison-live.nix and imports it.
#
# The program has no network at all: systemd opens a unix socket that only the web server can connect to. It
# writes nothing to disk.
{ config, pkgs, ... }:
{
  systemd.sockets.garrison-live = {
    description = "Garrison 5v5 socket";
    wantedBy = [ "sockets.target" ];
    socketConfig = {
      ListenStream = "/run/garrison-live/live.sock";
      SocketUser = "root";
      SocketGroup = config.services.nginx.group;
      SocketMode = "0660";
    };
  };

  systemd.services.garrison-live = {
    description = "Garrison 5v5, queue and referee";
    wantedBy = [ "multi-user.target" ];
    requires = [ "garrison-live.socket" ];
    after = [ "garrison-live.socket" ];
    serviceConfig = {
      ExecStart = "${pkgs.nodejs}/bin/node --max-old-space-size=96 /var/www/html/garrison-live/server.mjs";
      Restart = "always";
      RestartSec = 2;
      DynamicUser = true;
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
      SystemCallFilter = [ "@system-service" "@pkey" "~@privileged" ];
      SystemCallErrorNumber = "EPERM";
      MemoryMax = "250M";
      CPUQuota = "50%";
      TasksMax = 40;
    };
  };

  services.nginx.commonHttpConfig = ''
    limit_req_zone $binary_remote_addr zone=garrisonlive:5m rate=1r/s;
  '';

  # (No add_header here: it would drop the server's own headers in these locations.)
  services.nginx.virtualHosts."benpewitt.com".locations = {
    "= /garrison-live/ws" = {
      proxyPass = "http://unix:/run/garrison-live/live.sock";
      extraConfig = ''
        limit_req zone=garrisonlive burst=20 nodelay;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header X-Live-From $remote_addr;
        proxy_read_timeout 40s;
        proxy_send_timeout 40s;
      '';
    };
    # The program and its setup files are not pages.
    "^~ /garrison-live/".extraConfig = "return 404;";
  };
}
