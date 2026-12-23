# Sourced by dev.sh. Clears the hosted keys from the environment, then sets only
# the non-blank ones from the repo-root .env (wherever it is run from). Lines are KEY=VALUE; quotes around VALUE are optional; # starts a comment line.
HOSTED_KEYS="DATABASE_URL RESEND_API_KEY MAIL_FROM ANTHROPIC_API_KEY DEGREEBUDDY_SECRET DEGREEBUDDY_ADMIN_TOKEN DEGREEBUDDY_ADMIN_EMAILS NEXT_PUBLIC_API_URL BACKEND_URL NEXT_PUBLIC_SITE_URL"
for k in $HOSTED_KEYS; do unset "$k"; done
_DB_ENV="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.env"
if [ -f "$_DB_ENV" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line#"${line%%[![:space:]]*}"}"
    case "$line" in ''|'#'*) continue ;; esac
    key="${line%%=*}"; val="${line#*=}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    val="${val%"${val##*[![:space:]]}"}"
    case "$val" in \"*\") val="${val:1:${#val}-2}" ;; \'*\') val="${val:1:${#val}-2}" ;; esac
    if [ -n "$val" ]; then export "$key=$val"; fi
  done < "$_DB_ENV"
fi
