#!/bin/sh
# Replaces the Vercel crons in vercel.json when self-hosting.
# Calls the app's cron endpoints with `Authorization: Bearer $CRON_SECRET`
# on the same schedule (UTC, like Vercel). Keep this list in sync with
# vercel.json "crons".
set -eu

: "${CRON_SECRET:?CRON_SECRET must be set (same value as the app)}"
BASE_URL="${CRON_BASE_URL:-http://app:3000}"

# The secret goes into a root-only file, not into the crontab line or `ps`.
umask 077
printf '%s' "$CRON_SECRET" > /run/cron-secret

cat > /usr/local/bin/call-cron <<SCRIPT
#!/bin/sh
# usage: call-cron /api/cron/<name>
path="\$1"
started=\$(date -u +%Y-%m-%dT%H:%M:%SZ)
out=\$(wget -q -O - -T 120 \
  --header "Authorization: Bearer \$(cat /run/cron-secret)" \
  "${BASE_URL}\$path" 2>&1) && status=ok || status=FAILED
echo "[\$started] \$path \$status \$(printf '%s' "\$out" | head -c 500)"
SCRIPT
chmod 700 /usr/local/bin/call-cron

cat > /etc/crontabs/root <<CRONTAB
# min hour dom mon dow  command
0   *    *   *   *    /usr/local/bin/call-cron /api/cron/timer-reminders > /proc/1/fd/1 2>&1
*/5 *    *   *   *    /usr/local/bin/call-cron /api/cron/weekly-reports  > /proc/1/fd/1 2>&1
*/5 *    *   *   *    /usr/local/bin/call-cron /api/cron/daily-reports   > /proc/1/fd/1 2>&1
*/5 *    *   *   *    /usr/local/bin/call-cron /api/cron/leaderboard-rollups > /proc/1/fd/1 2>&1
CRONTAB

echo "[cron] calling ${BASE_URL}/api/cron/* (timer-reminders hourly, weekly/daily-reports and leaderboard-rollups every 5 min, UTC)"
if [ "${CRON_RUN_ON_START:-false}" = "true" ]; then
  /usr/local/bin/call-cron /api/cron/timer-reminders
  /usr/local/bin/call-cron /api/cron/weekly-reports
  /usr/local/bin/call-cron /api/cron/daily-reports
  /usr/local/bin/call-cron /api/cron/leaderboard-rollups
fi
exec crond -f -l 8
