set -uo pipefail
export E2E_SEED_PASSWORD=$(grep ^DISHPATCH_SEED_PASSWORD= /tmp/server-after/.env | cut -d= -f2-)
web() { # folder port
  (cd "$1" && API_ORIGIN=http://localhost:8080 TRUSTED_PROXY_HOPS=0 PAYMENTS_RETURN_ORIGIN=http://localhost:$2 nohup npx next start --port "$2" > "/tmp/web-$2.log" 2>&1 &)
}
server() {
  [ -z "${pid:-}" ] || { kill "$pid"; wait "$pid"; }
  (cd /tmp/server-after && exec java -Xmx2g -jar "/tmp/$1.jar" --spring.profiles.active=local,seed) > "/tmp/server-$1.log" 2>&1 & pid=$!
  timeout 200 bash -c 'until curl -fs localhost:8080/actuator/health > /dev/null && grep -q "demo CUSTOMER\|already" /tmp/server-'$1'.log; do sleep 1; curl -fs localhost:8080/actuator/health > /dev/null && [ '$1' = after ] && sleep 3 && break; done'
}
web "$PWD" 3200; web /tmp/website-before 3201
status=0
server before; PHASE=before npx playwright test -c e2e/pictures/playwright.config.ts -g "before" 2>&1 | tee out/result-before.txt || status=1
server after; PHASE=after npx playwright test -c e2e/pictures/playwright.config.ts -g "after" 2>&1 | tee out/result-after.txt || status=1
exit $status
