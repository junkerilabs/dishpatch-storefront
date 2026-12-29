"""Fills in a throwaway .env for the local backend, with made-up secrets for this run only."""
import base64
import json
import re
import secrets
import sys

root, out = sys.argv[1], sys.argv[2]
s = open(f"{root}/.env.example").read()


def put(key, value):
    global s
    s, n = re.subn(rf"(?m)^{key}=.*$", lambda _: f"{key}={value}", s)
    assert n, key


owner = secrets.token_hex(12)
seed = "Seed-" + secrets.token_hex(10)
put("POSTGRES_PASSWORD", owner)
put("DATABASE_MIGRATION_PASSWORD", owner)
put("DATABASE_PASSWORD", secrets.token_hex(12))
put("MQTT_WORKER_PASSWORD", secrets.token_hex(12))
for audience in ("CUSTOMER", "STAFF", "OPERATOR"):
    put(f"ACCESS_TOKEN_{audience}_KEYS", secrets.token_urlsafe(48))
key_id = secrets.randbelow(2**31 - 1) + 1
key = base64.b64encode(b"\x1a\x20" + secrets.token_bytes(32)).decode()
put("SECRETS_KEYSET", json.dumps({"primaryKeyId": key_id, "key": [{"keyData": {
    "typeUrl": "type.googleapis.com/google.crypto.tink.AesGcmKey", "value": key,
    "keyMaterialType": "SYMMETRIC"}, "status": "ENABLED", "keyId": key_id,
    "outputPrefixType": "TINK"}]}, separators=(",", ":")))
put("DISHPATCH_SEED_PASSWORD", seed)
put("TURNSTILE_ENABLED", "false")
put("PRINTING_ENABLED", "true")
put("GOOGLE_MAPS_SERVER_KEY", "not-a-real-key")
for limit in ("SIGN_IN", "UNAUTHORIZED", "OPERATOR_SIGN_IN", "OPERATOR_SECOND_STEP"):
    put(f"RATE_LIMIT_{limit}", "1000")
put("RATE_LIMIT_GLOBAL", "100000")
put("RATE_LIMIT_AUTHENTICATED", "100000")
open(f"{root}/.env", "w").write(s)
open(out, "w").write(f"E2E_API_ORIGIN=http://localhost:8080\nE2E_SEED_PASSWORD={seed}\nE2E_PRINTING=1\n")
