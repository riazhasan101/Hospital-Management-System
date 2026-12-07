#!/usr/bin/env bash
# Run on the server by the deploy job (piped in over SSH; the deploy user only needs the docker group):
#   bash -s -- <domain> <upstream>          e.g.  doctorly.rizotic.com doctorly-web:80
#
# The server's single Caddy (in the masjid-time stack) owns ports 80/443. It sits on the shared Docker network `edge`
# and imports every file in /opt/caddy-sites (mounted at /etc/caddy/sites). This writes one site file for <domain> and
# reloads Caddy when the file changed. HTTPS certificates stay Caddy's job.
set -euo pipefail
DOMAIN="${1:?domain}"; UPSTREAM="${2:?upstream}"
SITE="$DOMAIN {
	encode gzip
	reverse_proxy $UPSTREAM
}
"

# /opt is root's; write through a throwaway container instead of needing sudo
OLD=$(docker run --rm -v /opt/caddy-sites:/s caddy:2-alpine sh -c "cat '/s/$DOMAIN.caddy' 2>/dev/null || true")
if [ "$OLD" != "${SITE%$'\n'}" ]; then
  printf '%s' "$SITE" | docker run --rm -i -v /opt/caddy-sites:/s caddy:2-alpine sh -c "cat > '/s/$DOMAIN.caddy'"
  echo "site file written: /opt/caddy-sites/$DOMAIN.caddy"
fi

CADDY=$(docker ps -q --filter label=com.docker.compose.service=caddy --filter network=edge | head -1)
if [ -z "$CADDY" ]; then
  echo "!! no Caddy container on the edge network yet; $DOMAIN is not served until it joins (docs/DEPLOY.md §9)" >&2
  exit 0
fi
docker exec "$CADDY" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
echo "Caddy reloaded"
