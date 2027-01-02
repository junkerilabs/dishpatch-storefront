import re,secrets,base64,json
p='.env'; s=open('.env.example').read()
i=secrets.randbelow(2**31-1)+1; k=base64.b64encode(b"\x1a\x20"+secrets.token_bytes(32)).decode()
ks=json.dumps({"primaryKeyId":i,"key":[{"keyData":{"typeUrl":"type.googleapis.com/google.crypto.tink.AesGcmKey","value":k,"keyMaterialType":"SYMMETRIC"},"status":"ENABLED","keyId":i,"outputPrefixType":"TINK"}]},separators=(",",":"))
r=lambda n=24: secrets.token_urlsafe(n)
pg=r()
def st(k,v):
    global s
    s=re.sub(rf'(?m)^#?\s*{k}=.*$',lambda m:f'{k}={v}',s) if re.search(rf'(?m)^#?\s*{k}=',s) else s+f'\n{k}={v}\n'
st('POSTGRES_PASSWORD',pg); st('DATABASE_MIGRATION_PASSWORD',pg); st('DATABASE_PASSWORD',r()); st('SECRETS_KEYSET',ks)
for n in ('CUSTOMER','STAFF','OPERATOR'): st(f'ACCESS_TOKEN_{n}_KEYS',base64.b64encode(secrets.token_bytes(48)).decode())
st('MQTT_WORKER_PASSWORD',r()); st('DISHPATCH_SEED_PASSWORD','local-'+r(12))
for n in ('UNAUTHORIZED','RESTAURANT_LOOKUP','RESTAURANT_LOOKUP_BY_CODE','DEVICE_PAIR','DEVICE_PAIR_WITH_CODE','DEVICE_SIGN_IN','SIGN_IN','GLOBAL','AUTHENTICATED','STAFF_PIN','STAFF_PIN_ADDRESS','EMPLOYEE_PIN'): st(f'RATE_LIMIT_{n}',5000)
st('TURNSTILE_ENABLED','false'); st('DEVICE_LIMIT_PER_LOCATION','12')
open(p,'w').write(s)
