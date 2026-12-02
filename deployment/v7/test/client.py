"""Check the true HTTP exchange of the installed standard 1.5.3 service."""
import os
from pathlib import Path
import re
import signal
import subprocess
from integration import ROOT, eventually, request

testdir = Path(os.environ["V7_CLIENT_FIXTURE"])
testdir.mkdir(exist_ok=True,parents=True)
subprocess.run(['docker','cp','sindora-v7-lab-hbbs-1:/root/id_ed25519.pub',str(testdir/'oss.pub')],check=True)
public = (testdir/'oss.pub').read_text().strip()
assert re.fullmatch(r'[A-Za-z0-9+/=]+',public)
config = testdir/'config/rustdesk'
config.mkdir(exist_ok=True,parents=True)
(config/'RustDesk2.toml').write_text(f"""
[options]
custom-rendezvous-server = "127.0.0.1:21116"
relay-server = "127.0.0.1:21117"
api-server = "http://127.0.0.1:21120"
key = "{public}"
""")
token=request('login','POST',{'username':'databk','password':(ROOT/'.lab/admin').read_text().strip(),
    'type':'account'})['access_token']
with (testdir/'client.log').open('wb') as log:
    process=subprocess.Popen(['xvfb-run','-a',str(testdir/'squashfs-root/AppRun'),'--server'],
        env=dict(os.environ,XDG_CONFIG_HOME=str(testdir/'config')),stdout=log,stderr=log,start_new_session=True)
    try:
        def collected():
            assert process.poll() is None, 'Arrêt prématuré du client officiel'
            data=request('devices?pageSize=100',token=token)['data']
            web=subprocess.check_output(['docker','logs','sindora-v7-lab-web-1'],text=True,stderr=subprocess.STDOUT)
            def official(item):
                info=item.get('info',{})
                return str(item.get('id'))!='701116275' and item.get('is_online') and info.get('version')=='1.5.3' and info.get('os') and info.get('device_name')
            return any(official(item) for item in data) and all(
                re.search(r'8081 "POST /api/'+p+r'" 2\d\d',web) for p in ('sysinfo','heartbeat'))
        eventually(collected,105)
        print('PASS | AppImage officielle 1.5.3, registre OSS et télémétrie sysinfo/heartbeat dans Databk')
    except Exception:
        for line in (testdir/'client.log').read_text(errors='replace').splitlines()[-12:]:
            print(line)
        for log_path in (Path.home()/'.local/share/logs/RustDesk/server').glob('*.log'):
            for line in log_path.read_text(errors='replace').splitlines()[-16:]:
                print(line)
        raise
    finally:
        try: os.killpg(process.pid,signal.SIGTERM)
        except ProcessLookupError: pass
        process.wait(timeout=8)
