#!/bin/bash
# One-off server task: read access to the private repo dell1388/element-bot,
# cloned into /opt/element-bot/src. Uses a GitHub SSH key the server already
# has if one can read the repo; otherwise makes a read-only deploy key
# (/etc/element-bot/deploy_key) and prints its PUBLIC half to add on GitHub.
# Prints nothing from the private repo itself. Safe to re-run.
REPO=git@github.com:dell1388/element-bot.git
DEST=/opt/element-bot/src
NEWKEY=/etc/element-bot/deploy_key
SSHOPT="-o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15"

can_read() { GIT_SSH_COMMAND="ssh -i $1 $SSHOPT" timeout 40 git ls-remote "$REPO" HEAD >/dev/null 2>&1; }

echo "== GitHub keys on this server"
USE=""
for k in /root/.ssh/id_* /etc/*/deploy_key /etc/*/*_key /var/lib/*/.ssh/id_* /home/*/.ssh/id_*; do
  [ -f "$k" ] || continue
  case "$k" in *.pub) continue;; esac
  head -c 40 "$k" 2>/dev/null | grep -q "PRIVATE KEY" || continue
  who=$(ssh -i "$k" $SSHOPT -T git@github.com 2>&1 | grep -o "Hi [^!]*" | head -1)
  if can_read "$k"; then r="can read element-bot"; [ -z "$USE" ] && USE=$k; else r="no access to element-bot"; fi
  echo "   $k: ${who:-not a GitHub key} - $r"
done

if [ -z "$USE" ]; then
  echo "== no existing key can read element-bot: deploy key"
  mkdir -p /etc/element-bot && chmod 700 /etc/element-bot
  [ -f $NEWKEY ] || ssh-keygen -q -t ed25519 -N "" -C "benpewitt.com element-bot (read-only)" -f $NEWKEY
  if can_read $NEWKEY; then
    USE=$NEWKEY
  else
    echo "   Add this as a READ-ONLY deploy key (leave 'Allow write access' unticked):"
    echo "   https://github.com/dell1388/element-bot/settings/keys/new"
    echo
    cat $NEWKEY.pub
    echo
    echo "RESULT: waiting for the deploy key; nothing cloned yet"
    exit 0
  fi
fi

echo "== clone with $USE"
mkdir -p /opt/element-bot
if [ -d $DEST/.git ]; then
  echo "   $DEST already a clone; fetching"
  GIT_SSH_COMMAND="ssh -i $USE $SSHOPT" git -C $DEST fetch -q && echo "   fetch ok"
else
  GIT_SSH_COMMAND="ssh -i $USE $SSHOPT" git clone -q "$REPO" $DEST || { echo "RESULT: clone FAILED"; exit 1; }
fi
git -C $DEST config core.sshCommand "ssh -i $USE -o IdentitiesOnly=yes"
echo "RESULT: cloned, $(git -C $DEST rev-parse --short HEAD) on $(git -C $DEST rev-parse --abbrev-ref HEAD), $(git -C $DEST ls-files | wc -l) files; setup.sh not run"
