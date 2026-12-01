"""Check TLS, hostname validation and Secure cookies on both compiled listeners."""
import json
import os
from pathlib import Path
import ssl
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import uuid

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix='v61-tls-') as name:
    tmp = Path(name)
    cert, key = tmp/'cert.pem', tmp/'cert-key.pem'
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-sha256','-nodes',
                    '-subj','/CN=Sindora test','-addext','subjectAltName=IP:127.0.0.1',
                    '-keyout',key,'-out',cert,'-days','1'],
                   check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    password = uuid.uuid4().hex
    (tmp/'admin_password').write_text(password)
    env = dict(os.environ,V6_ORIGIN='https://127.0.0.1:23226',V6_PORT='23226',V6_BIND='127.0.0.1',
               V6_DATA_DIR=name,V6_SNAPSHOT=str(tmp/'absent.json'),V6_ADMIN_PASSWORD_FILE=str(tmp/'admin_password'),
               V61_API_PORT='23227',V61_API_ORIGIN='https://127.0.0.1:23227',V61_TLS_CERT=str(cert),V61_TLS_KEY=str(key))
    tls = ssl.create_default_context(cafile=str(cert))
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPSHandler(context=tls))
    process = subprocess.Popen(['node','dist/server.mjs'],cwd=root,env=env)
    try:
        for i in range(40):
            if process.poll() is not None:
                raise RuntimeError('Le backend TLS a quitté prématurément')
            try:
                with opener.open(env['V6_ORIGIN']+'/api/health',timeout=2) as res:
                    assert res.status==200 and res.headers['Strict-Transport-Security']
                    break
            except urllib.error.URLError:
                time.sleep(.15)
        else:
            raise TimeoutError('Backend TLS indisponible')
        request = urllib.request.Request(env['V6_ORIGIN']+'/api/login',
          json.dumps({'login':'admin','password':password}).encode(),method='POST',headers={
            'Content-Type':'application/json','Origin':env['V6_ORIGIN']})
        with opener.open(request,timeout=2) as res:
            cookie = res.headers['Set-Cookie']
            assert cookie.startswith('__Host-sindora=') and 'Secure' in cookie and 'HttpOnly' in cookie
        request = urllib.request.Request(env['V61_API_ORIGIN']+'/api/sysinfo_ver',b'',method='POST')
        with opener.open(request,timeout=2) as res:
            assert res.read()==b'1'
        request = urllib.request.Request(env['V61_API_ORIGIN']+'/api/me',headers={'Cookie':cookie})
        try:
            with opener.open(request,timeout=2):
                raise AssertionError('Route administrative ouverte sur le port client')
        except urllib.error.HTTPError as error:
            assert error.code==404
        print('PASS | HTTPS avec CA de LAB, cookie Secure et séparation du port client')
    finally:
        process.terminate()
        process.wait(timeout=8)
