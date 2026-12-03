#!/usr/bin/env bash
# Turns a blank Ubuntu 24.04 server into the running app. It automates
# MIGRATION.md steps 1, 2, 5, 6, 7 and 8; that file explains each one.
#
# Before you run it, as root on the NEW server:
#   1. Put the saved settings file at /root/.env   (from your password manager)
#   2. bash rebuild-server.sh yourdomain.com
#
# It does NOT touch DNS, does NOT request a TLS certificate and never prints
# the settings file. Safe to run again if it stops part-way.
set -euo pipefail

DOMAIN="${1:-}"
REPO="https://github.com/CristianVamanu/rork-warfare-fitness.git"
BRANCH="claude/vercel-installer-stuck-gtqub3"   # the branch the live site deploys from
APP_DIR="/root/rork-warfare-fitness"
ENV_SRC="/root/.env"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = "0" ] || die "Run this as root."
[ -n "$DOMAIN" ] || die "Give the domain: bash rebuild-server.sh yourdomain.com"
[ -f "$ENV_SRC" ] || [ -f "$APP_DIR/.env" ] || die "Put the saved settings file at $ENV_SRC first. Without it the app cannot start (see MIGRATION.md, 'If you lost the .env')."

say "1/7 Base packages (Node 24, git, nginx, certbot, pm2)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1)" != "v24" ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
fi
apt-get install -y nodejs git nginx certbot python3-certbot-nginx
command -v pm2 >/dev/null 2>&1 || npm install -g pm2
node -v | grep -q '^v24\.' || die "Node 24 is required, found $(node -v)."

say "2/7 Code"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch origin "$BRANCH"
  git -C "$APP_DIR" checkout "$BRANCH"
  git -C "$APP_DIR" reset --hard "origin/$BRANCH"
else
  git clone --branch "$BRANCH" "$REPO" "$APP_DIR"
fi
cd "$APP_DIR"

say "3/7 Settings file"
if [ ! -f .env ]; then cp "$ENV_SRC" .env; fi
chmod 600 .env
for k in ENCRYPTION_KEY FIREBASE_PROJECT_ID FIREBASE_CLIENT_EMAIL FIREBASE_PRIVATE_KEY NEXT_PUBLIC_FIREBASE_PROJECT_ID NEXT_PUBLIC_APP_URL; do
  grep -qE "^${k}=.+" .env || die "$k is missing from the settings file."
done
grep -qE '^CRON_SECRET=.+' .env || echo "    note: CRON_SECRET is not set, so the scheduled jobs will be skipped."
grep -qE '^WEBHOOK_SECRET=.+' .env || echo "    note: WEBHOOK_SECRET is not set, so push-to-deploy will be skipped."

say "4/7 Install and build (the slow part, 5 to 15 minutes)"
npm ci --no-audit --no-fund
npm run build

say "5/7 Start the app and keep it running after a reboot"
if pm2 describe warfare-fitness >/dev/null 2>&1; then pm2 reload ecosystem.config.js --env production --update-env
else pm2 start ecosystem.config.js --env production; fi
if grep -qE '^WEBHOOK_SECRET=.+' .env; then
  pm2 delete webhook-listener >/dev/null 2>&1 || true
  ( cd deploy-webhook && WEBHOOK_SECRET="$(grep -E '^WEBHOOK_SECRET=' ../.env | cut -d= -f2-)" pm2 start webhook.js --name webhook-listener )
fi
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null
ok=""
for _ in $(seq 1 30); do
  if curl -fsS http://localhost:3000/api/health 2>/dev/null | grep -q '"status":"ok"'; then ok=1; break; fi
  sleep 2
done
[ -n "$ok" ] || die "The app did not answer on port 3000. Look at: pm2 logs warfare-fitness"

say "6/7 Web server"
cat > /etc/nginx/sites-available/warfare-fitness <<NGINX
server {
    listen 80;
    server_name ${DOMAIN} www.${DOMAIN};
    client_max_body_size 50M;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
        proxy_read_timeout 300s;
    }

    # GitHub push -> auto-deploy. The listener only answers on /webhook.
    location /webhook {
        proxy_pass http://localhost:4001;
        proxy_set_header Host \$host;
    }
}
NGINX
ln -sf /etc/nginx/sites-available/warfare-fitness /etc/nginx/sites-enabled/warfare-fitness
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx
systemctl reload nginx

say "7/7 Scheduled jobs (written by deploy.sh from the settings file)"
bash deploy.sh || echo "    deploy.sh reported a problem. The app is still running; read its output above."
echo "    scheduled jobs installed: $(crontab -l 2>/dev/null | grep -c warfare-fitness || true)"

cat <<DONE

Done. The app is running on this server.
  health:  $(curl -fsS http://localhost:3000/api/health | head -c 90)

What is left for you (MIGRATION.md has the detail):
  a. TLS certificate:   certbot --nginx -d ${DOMAIN} -d www.${DOMAIN}
                        (needs the Cloudflare proxy off for a minute, step 8)
  b. Point the domain:  Cloudflare, DNS, change the A record to this server's IP (step 9)
  c. Check:             log in, open a workout, load an image, open Admin (step 11)
  d. Old backups:       copy the backups/ folder across if you still have it (step 4)
DONE
