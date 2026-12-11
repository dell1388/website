# Visitors log for benpewitt.com (installed by /var/www/html/visitors/setup.sh,
# which copies this to /etc/nixos/visitors.nix and imports it).
{ pkgs, ... }:
{
  systemd.services.visitors = {
    description = "Visitors log: read nginx logs, rebuild /visitors/";
    after = [ "network-online.target" ];
    serviceConfig = {
      Type = "oneshot";
      ExecStart = "${pkgs.python3}/bin/python3 /var/lib/visitors/visitors.py update";
      Nice = 10;
      NoNewPrivileges = true;
      PrivateTmp = true;
      ProtectSystem = "strict";
      ProtectHome = true;
      ReadWritePaths = [ "/var/lib/visitors" ];
    };
  };
  systemd.timers.visitors = {
    wantedBy = [ "timers.target" ];
    timerConfig = { OnBootSec = "1min"; OnUnitActiveSec = "2min"; AccuracySec = "15s"; };
  };

  # The page is generated outside the web root and needs a password. (No
  # add_header here: it would drop the server's own headers in this location.)
  services.nginx.virtualHosts."benpewitt.com".locations."^~ /visitors/" = {
    alias = "/var/lib/visitors/www/";
    extraConfig = ''
      auth_basic "Visitors";
      auth_basic_user_file /var/lib/visitors/htpasswd;
      expires epoch;
    '';
  };
}
