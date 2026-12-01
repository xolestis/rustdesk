#!/usr/bin/env python3
"""Normal native OSS traffic and console operations against the disposable V6 LAB."""
import contextlib
import hashlib
import json
import os
from pathlib import Path
import socket
import struct
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[1]
ADDR = '192.0.2.2' if os.environ.get('V6_LOCAL_OSS_BIN') else '127.0.0.1'
WEB = 'http://127.0.0.1:21226'
API = 'http://127.0.0.1:21227'
NAT = 21115 if ADDR == '192.0.2.2' else 22215
RELAY = NAT + 2
LIVE = '701116010'
OFF = '701116011'
ORPHAN = '701116012'
OPEN = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def step(message):
    print('PASS | ' + message, flush=True)


def eventually(requirement, seconds=38):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            result = requirement()
            if result:
                return result
        except (ConnectionError, urllib.error.URLError, TimeoutError):
            pass
        time.sleep(0.25)
    raise AssertionError('Condition LAB non atteinte')


def field(tag, data):
    if isinstance(data, str):
        data = data.encode()
    key = tag * 8 + 2
    assert len(data) < 128
    return (bytes([key]) if key < 128 else bytes([(key & 127) | 128, key >> 7])) + bytes([len(data)]) + data


def connection(port):
    return socket.create_connection((ADDR, port), timeout=3)


def send(sock, data):
    header = bytes([len(data) << 2]) if len(data) <= 63 else struct.pack('<H', len(data) * 4 + 1)
    sock.sendall(header + data)


def read(sock, size):
    data = b''
    while len(data) < size:
        chunk = sock.recv(size - len(data))
        assert chunk, 'Flux relayé interrompu'
        data += chunk
    return data


def register(id, token):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.settimeout(4)
        sock.sendto(field(15, field(1,id) + field(2,token.bytes) + field(3,bytes(range(1,33)))), (ADDR,NAT+1))
        assert sock.recv(256) == field(16,b'')
        sock.sendto(field(6,field(1,id)),(ADDR,NAT+1))
        assert sock.recv(256) == field(7,b'')


def refresh(id):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.settimeout(3)
        sock.sendto(field(6,field(1,id)),(ADDR,NAT+1))
        assert sock.recv(256) == field(7,b'')


def relay(stack, logs):
    identity = str(uuid.uuid4())
    a, b = [stack.enter_context(connection(RELAY)) for _ in range(2)]
    send(a,field(18,field(1,LIVE) + field(2,identity)))
    eventually(lambda: 'New relay request ' + identity in logs())
    send(b,field(18,field(1,OFF) + field(2,identity)))
    eventually(lambda: 'Relayrequest ' + identity in logs())
    return a,b


def traffic(a,b, text):
    payload = text.encode()
    a.sendall(payload)
    assert read(b, len(payload)) == payload
    b.sendall(payload)
    assert read(a,len(payload)) == payload


def request(path, method='GET', obj=None, cookie=None, origin=WEB, extra=None, base=WEB):
    headers = {'Content-Type':'application/json'}
    if base==WEB or origin!=WEB:
        headers['Origin']=origin
    if cookie:
        headers['Cookie'] = cookie
    headers.update(extra or {})
    body = json.dumps(obj).encode() if obj is not None else None
    req = urllib.request.Request(base + path, data=body, method=method, headers=headers)
    try:
        response = OPEN.open(req, timeout=6)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        payload = response.read()
        result = json.loads(payload) if 'application/json' in response.headers['Content-Type'] else payload
        return response.status,result,response.headers


def login(name,password):
    code, _, headers = request('/api/login','POST',{'login':name,'password':password})
    assert code == 200
    cookie = headers['Set-Cookie']
    assert all(value in cookie for value in ('HttpOnly','SameSite=Strict','Path=/'))
    return cookie.split(';')[0]


def operation(path, method, value, cookie, expected=200):
    code, result, _ = request(path,method,value,cookie)
    assert code == expected, (path,code,result)
    return result


def docker(*args, **kwargs):
    return subprocess.check_output(['docker',*args], text=True, cwd=ROOT, **kwargs)


def compose(*args, **kwargs):
    return docker('compose','--env-file','.lab/network.env','--file','compose.lab.yml',*args, **kwargs)


def run(browser_password, capture, native_logs, export, backup_verify, official_client=None):
    eventually(lambda: request('/api/health')[0] == 200)
    assert request('/')[0] == 200 and b'Sindora' in request('/')[1]
    assert request('/api/snapshot')[0] == 401
    assert request('/api/login','POST',{'login':'admin','password':browser_password},origin='http://invalid.local')[0] == 403
    assert request('/api/health',extra={'Host':'invalid.local'})[0] == 403
    admin = login('admin', browser_password)
    op = lambda url, method='GET', value=None, expected=200: operation(url,method,value,admin,expected)
    step('authentification, cookie, refus des accès anonymes et mutations cross-origin')
    assert all(p['id'] not in [LIVE,OFF] for p in op('/api/snapshot')['peers'])
    register(LIVE,uuid.uuid4())
    register(OFF,uuid.uuid4())
    export()
    def seen():
        refresh(LIVE)
        data = op('/api/snapshot')
        peers = {p['id']:p for p in data['peers']}
        return data if peers.get(LIVE, {}).get('online') is True and peers.get(OFF, {}).get('online') is True else None
    state = eventually(seen)
    assert state['registry']['fresh'] and state['registry']['total'] >= 2
    assert all(service['up'] is True for service in state['services'])
    assert ORPHAN not in [peer['id'] for peer in state['peers']]
    step('nouveaux ID OSS inventoriés sans API client et présence positive mesurée')
    password = uuid.uuid4().hex + 'fixture'
    op('/api/users','POST',{'login':'tech-lab','password':password,'role':'technician'})
    technician = login('tech-lab',password)
    assert not operation('/api/snapshot','GET',None,technician)['peers']
    company = op('/api/companies','POST',{'name':'Société LAB','notes':'Ligne 1\nLigne 2'})['id']
    other = op('/api/companies','POST',{'name':'Autre société'})['id']
    op(f'/api/companies/{company}','PATCH',{'name':'Sindora LAB'})
    op('/api/devices','PATCH',{'ids':[LIVE],'company_id':company,'alias':'Poste LAB','notes':'Installation de test'})
    op('/api/devices','PATCH',{'ids':[OFF],'company_id':other})
    tech_id = next(u['id'] for u in op('/api/users') if u['login']=='tech-lab')
    op(f'/api/users/{tech_id}/grants','PUT',{'companies':[company]})
    operation('/api/devices','GET',None,technician,401)
    technician = login('tech-lab',password)
    assert [row['id'] for row in operation('/api/devices','GET',None,technician)]==[LIVE]
    assert [row['id'] for row in operation('/api/companies','GET',None,technician)]==[company]
    operation('/api/devices/'+OFF,'GET',None,technician,404)
    operation('/api/devices/'+OFF+'/launch','POST',{},technician,404)
    assert operation('/api/devices/'+LIVE+'/launch','POST',{},technician)['uri']=='rustdesk://connect/'+LIVE
    assert [p['id'] for p in operation('/api/snapshot','GET',None,technician)['peers']]==[LIVE]
    step('entreprises, affectations, fiches, visibilité par entreprise et lancement journalisé')
    for path in ['/api/events','/api/users']:
        operation(path,'GET',None,technician,403)
    operation('/api/collections','POST',{'name':'Non autorisé','kind':'book'},technician,403)
    assert op('/api/servers',expected=404) == {'error':'Ressource introuvable'}
    assert op('/api/heartbeat','POST',{},404) == {'error':'Ressource introuvable'}
    def send_api(path,fields,expected=200):
        status,body,_ = request('/api/'+path,'POST',fields,base=API)
        assert status==expected,(path,status,body)
        return body
    reporter = {'id':LIVE,'uuid':'YWJjLTEyMzQ='}
    assert request('/api/me',base=API)[0]==404
    assert request('/api/heartbeat','POST',reporter,base=API,origin='http://foreign.local')[0]==403
    assert send_api('sysinfo',dict(reporter,id=ORPHAN))==b'ID_NOT_FOUND'
    assert send_api('sysinfo',dict(reporter,hostname='Lab fixture',os='Windows fixture',version='1.5.3',password='DO-NOT-STORE'))==b'SYSINFO_UPDATED'
    assert send_api('heartbeat',dict(reporter,ver=1005003,conns=[25],modified_at=0))=={}
    send_api('heartbeat',dict(reporter,uuid='YXNkZmdo'),409)
    def event(action,nonce,**extra):
        payload = dict(reporter,conn_id=25,session_id=123,nonce=nonce,**extra)
        if action: payload['action']=action
        return send_api('audit/conn',payload)
    assert event('new','conn-new-nonce')==b''
    assert event(None,'conn-accepted-nonce',peer=[OFF,'omitted-name'],type=0)==b''
    time.sleep(.025)
    assert event('close','conn-close-nonce')==b''
    transfer = dict(reporter,conn_id=25,nonce='file-emitted-once',peer_id=OFF,type=1,is_file=True,
        path='C:\\Confidentiel\\test.txt',info=json.dumps({'num':1,'files':[['',35]],'ip':'private-marker'}))
    assert send_api('audit/file',transfer)==b''
    assert send_api('audit/file',transfer)==b''
    assert send_api('audit/alarm',dict(reporter,typ=9,nonce='alarm-fixture'))==b''
    send_api('audit/file',dict(transfer,type=3),400)
    send_api('sysinfo',dict(reporter,hostname='x'*33000),413)
    info = op('/api/devices/'+LIVE)['system']
    assert info['hostname']=='Lab fixture' and info['heartbeat']
    declared = op('/api/history?category=session&source=rustdesk-client')['items']
    assert len(declared)==3
    authorized = next(x for x in declared if x['kind']=='conn_authorized')
    assert authorized['declaredEnd'] and authorized['payload']['transport'] is None and authorized['actor'] is None
    launched = next(row for row in op('/api/history?category=session')['items'] if row['kind']=='launch')
    assert not launched['payload'] and launched['actor']=='tech-lab'
    op(f"/api/history/{authorized['id']}/notes",'POST',{'note':'Intervention de test'})
    table = op('/api/history?category=transfer')['items']
    assert len(table)==1 and table[0]['payload']['files']==[{'name':'test.txt','size':35}],table
    assert table[0]['payload']['result'] is None
    assert 'omitted-name' not in json.dumps(declared) and 'private-marker' not in json.dumps(table)
    status, csv, headers = request('/api/journal.csv?category=transfer',cookie=technician)
    assert status==200 and b'test.txt' in csv and headers['Content-Type'].startswith('text/csv')
    assert OFF.encode() not in csv
    assert not operation('/api/history?category=transfer&q='+OFF,'GET',None,technician)['items']
    assert request('/api/sysinfo_ver','POST',{},base=API)[0]==400
    step('HTTP client simulé conforme au code 1.5.3, séparation, taille, dédoublonnage, conflit UUID et CSV')
    step('historique persistant de lancement, autorisation et fin déclarées, note et métadonnées de transfert sans résultat')
    for kind in ['book','group']:
        op('/api/collections','POST',{'name':'LAB '+kind,'kind':kind})
    group = next(c for c in op('/api/collections') if c['kind'] == 'group')
    op(f"/api/collections/{group['id']}/entries",'POST',{'device':LIVE,'label':'Poste LAB'})
    op(f"/api/collections/{group['id']}",'PATCH',{'name':'Groupe LAB'})
    assert any(c['name']=='Groupe LAB' and c['entries'][0]['device']==LIVE for c in operation('/api/collections','GET',None,technician))
    tech_id = next(u['id'] for u in op('/api/users') if u['login']=='tech-lab')
    op(f'/api/users/{tech_id}','PATCH',{'enabled':False})
    operation('/api/snapshot','GET',None,technician,401)
    step('RBAC technicien, carnets et groupes, révocation, routes Databk absentes sur la console administrative')
    with contextlib.ExitStack() as stack:
        a,b = relay(stack,native_logs)
        traffic(a,b,'avant collecte')
        capture()
        deadline = time.monotonic() + 50
        repeat = 0
        while True:
            refresh(LIVE)
            traffic(a,b,'pendant collecte')
            peers = {p['id']:p['online'] for p in op('/api/snapshot')['peers']}
            repeat += 1
            if peers.get(OFF) is False and peers.get(LIVE) is True:
                break
            assert time.monotonic() < deadline
            time.sleep(3)
        traffic(a,b,'après collecte')
        assert repeat >= 2
    history = eventually(lambda: (result if any(event['kind']=='relay_paired' for event in result['observed']) else None)
                         if (result := op('/api/events')) else None)
    assert all('192.0.2.2' not in e['label'] for e in history['observed'])
    assert any(e['kind']=='presence' and e.get('device')==OFF for e in history['observed'])
    assert any(e['action']=='entry_saved' for e in history['administrative'])
    step('passage hors ligne mesuré, flux TCP bidirectionnel maintenu pendant les sondes, journaux et événements réels')
    assert eventually(lambda: any(event['kind']=='relay_paired' for event in op('/api/history?category=session')['items']))
    backup_verify()
    step('sauvegarde SQLite et restauration dans un espace neuf avec révocation des sessions')
    if os.environ.get('V6_BROWSER_PATH'):
        subprocess.run(['node','test/browser.mjs'],cwd=ROOT,
                       env=dict(os.environ,V6_BROWSER_PASSWORD=browser_password),check=True)
    if official_client:
        official_client(op)
    enrollment = op('/api/mfa/enroll','POST')
    assert enrollment['image'].startswith('data:image/png;base64,')
    import base64, hmac
    def code(slot, secret=enrollment['secret']):
        key = base64.b32decode(secret+'='*((-len(secret))%8))
        digest=hmac.new(key,struct.pack('>Q',slot),'sha1').digest()
        start=digest[-1]&15
        return str((struct.unpack('>I',digest[start:start+4])[0]&0x7fffffff)%1000000).zfill(6)
    slot=int(time.time())//30
    op('/api/mfa/confirm','POST',{'code':code(slot-2)},400)
    codes=op('/api/mfa/confirm','POST',{'code':code(slot)})['codes']
    assert len(codes)==10 and len(set(codes))==10
    identity={'login':'admin','password':browser_password}
    def authenticate(data,expected):
        status,_,headers=request('/api/login','POST',data)
        assert status==expected,status
        return headers.get('Set-Cookie','').split(';')[0]
    authenticate(identity,428)
    authenticate(dict(identity,code=code(slot)),401)
    next_cookie=authenticate(dict(identity,code=code(slot+1)),200)
    authenticate(dict(identity,code=code(slot+1)),401)
    authenticate(dict(identity,code=codes[0]),200)
    authenticate(dict(identity,code=codes[0]),401)
    op('/api/settings','PATCH',{'retention':30,'require_mfa':True})
    operation('/api/snapshot','GET',None,next_cookie,401)
    final_cookie=authenticate(dict(identity,code=codes[1]),200)
    operation('/api/settings','GET',None,final_cookie)
    second_pass = uuid.uuid4().hex + 'fixture'
    operation('/api/users','POST',{'login':'tech-mfa','password':second_pass,'role':'technician'},final_cookie)
    restricted = login('tech-mfa',second_pass)
    operation('/api/snapshot','GET',None,restricted,428)
    second_enrollment=operation('/api/mfa/enroll','POST',None,restricted)
    second_codes=operation('/api/mfa/confirm','POST',{'code':code(int(time.time())//30,second_enrollment['secret'])},restricted)['codes']
    operation('/api/snapshot','GET',None,restricted)
    second_id = next(item['id'] for item in operation('/api/users','GET',None,final_cookie) if item['login']=='tech-mfa')
    operation(f'/api/mfa/reset/{second_id}','POST',{'code':'invalid'},final_cookie,403)
    operation(f'/api/mfa/reset/{second_id}','POST',{'code':codes[2]},final_cookie)
    operation('/api/snapshot','GET',None,restricted,401)
    restricted = authenticate({'login':'tech-mfa','password':second_pass,'code':second_codes[0]},200)
    operation('/api/snapshot','GET',None,restricted,428)
    step('MFA QR, anti-rejeu, secours à usage unique, enrôlement obligatoire et réinitialisation avec révocation')




def container():
    password = (ROOT/'.lab/admin_password').read_text().strip()
    commands = ['bash',str(ROOT/'lab.sh'),'logs']
    def capture():
        subprocess.run(commands, check=True, stdout=subprocess.DEVNULL)
    relay_id = compose('ps','-q','hbbr-oss').strip()
    def logs():
        return docker('logs','--tail','50','--timestamps',relay_id,stderr=subprocess.STDOUT)
    def export():
        compose('exec','-T','exporter','node','/app/export-registry.mjs','/registry/db_v2.sqlite3','/input/registry.json')
    def backup_verify():
        prefix = '/data/v6-recette-' + uuid.uuid4().hex
        compose('exec','-T','console','node','/app/backup.mjs','save','/data/console.sqlite',prefix+'.sqlite')
        compose('exec','-T','console','node','/app/backup.mjs','restore',prefix+'.sqlite',prefix+'-restore.sqlite')
        script = "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[1],{readOnly:true});if(!d.prepare(\"SELECT name FROM collections WHERE name='Groupe LAB'\").get() || d.prepare('SELECT * FROM sessions').get())process.exit(1);"
        compose('exec','-T','console','node','-e',script,prefix+'-restore.sqlite')
    allowed = {
        'console':{'/data','/state','/run/secrets/admin_password','/run/secrets/mfa_key'},
        'collector':{'/input','/logs','/state'},
        'exporter':{'/registry','/input'},
    }
    for service, targets in allowed.items():
        name = compose('ps','-q',service).strip()
        cfg = json.loads(docker('inspect',name))[0]
        mounts = {m['Destination']:m for m in cfg['Mounts']}
        assert set(mounts) == targets and all(mounts[target]['RW'] is False for target in mounts
          if target in ({'/state','/run/secrets/admin_password','/run/secrets/mfa_key'} if service == 'console' else {'/logs','/input'} if service=='collector' else {'/registry'}))
        assert cfg['Config']['User']=='1000:1000'
        assert cfg['HostConfig']['Privileged'] is False and cfg['HostConfig']['ReadonlyRootfs']
        assert 'ALL' in cfg['HostConfig']['CapDrop']
        assert cfg['HostConfig']['NetworkMode'] == {'console':'sindora-v61-oss-lab_browser',
          'collector':'sindora-v61-oss-lab_native','exporter':'none'}[service]
        assert not any('V6_ADMIN_PASSWORD=' in e for e in cfg['Config']['Env'])
    assert compose('exec','-T','collector','node','-e',"const f=require('fs');for(const p of ['/run/secrets/admin_password','/root/id_ed25519','/var/run/docker.sock'])if(f.existsSync(p))process.exit(1)").strip()==''
    step('droits des trois conteneurs, absence de docker.sock et ACL du secret console')
    def official_client(operation_admin):
        run_dir = Path(os.environ['V61_OFFICIAL_CLIENT_DIR'])
        native_id = compose('ps','-q','hbbs-oss').strip()
        docker('cp',native_id+':/root/id_ed25519.pub',str(run_dir/'lab.pub'))
        env = dict(os.environ,V61_CLIENT_CONF=str(run_dir/'config'),V61_CLIENT_PUB=str(run_dir/'lab.pub'))
        with (run_dir/'process.log').open('wb') as stdout:
            process = subprocess.Popen(['bash','test/official-client.sh',str(run_dir)], cwd=ROOT,env=env,
                                       stdout=stdout,stderr=stdout,start_new_session=True)
            try:
                def telemetry():
                    if process.poll() is not None:
                        raise AssertionError('Arrêt prématuré du service client officiel')
                    return next((p for p in operation_admin('/api/devices') if p['id'] not in [LIVE,OFF] and
                        p.get('system') and p['system']['version']=='1.5.3' and p['system']['heartbeat'] and
                        p['system']['sys_at'] and p['online'] is True),None)
                observation = eventually(telemetry,100)
                assert observation['system']['hostname'] and observation['system']['os']
                step('client Linux officiel précompilé RustDesk 1.5.3 : ID OSS, présence, sysinfo et heartbeat réels')
            except Exception:
                for line in (run_dir/'process.log').read_text(errors='replace').splitlines()[-12:]:
                    print(line)
                log_dir = Path.home()/'.local/share/logs/RustDesk/server'
                for log_file in log_dir.glob('*.log'):
                    for line in log_file.read_text(errors='replace').splitlines()[-15:]:
                        print(line)
                raise
            finally:
                import signal
                try: os.killpg(process.pid,signal.SIGTERM)
                except ProcessLookupError: pass
                process.wait(timeout=10)
    run(password,capture,logs,export,backup_verify,official_client if os.environ.get('V61_OFFICIAL_CLIENT_DIR') else None)


def local():
    assert {line.split(':',1)[0].strip() for line in Path('/proc/net/dev').read_text().splitlines()[2:]} == {'lo'}
    binaries = Path(os.environ['V6_LOCAL_OSS_BIN']).resolve()
    with tempfile.TemporaryDirectory(prefix='v6-oss-') as name, contextlib.ExitStack() as stack:
        folder = Path(name)
        for directory in ['native','admin','in','state']:
            (folder/directory).mkdir()
        def start(args,cwd,env,log):
            out = stack.enter_context(log.open('wb'))
            process = subprocess.Popen(args,cwd=cwd,env=env,stdout=out,stderr=out)
            def stop():
                if process.poll() is None:
                    process.terminate()
                    try: process.wait(6)
                    except subprocess.TimeoutExpired: process.kill(); process.wait()
            stack.callback(stop)
        def local_command(*args,**kwargs):
            subprocess.run(['node',*args],check=True,cwd=ROOT,stdout=subprocess.DEVNULL,**kwargs)
        native = folder/'native'
        env = dict(os.environ, HOME=str(native), RUST_LOG='info')
        start([binaries/'hbbs','-r',f'{ADDR}:{RELAY}'],native,env,folder/'native-hbbs')
        start([binaries/'hbbr'],native,env,folder/'native-hbbr')
        key = native/'id_ed25519'
        eventually(lambda: key.exists() and key.stat().st_size>0)
        digest = hashlib.sha256(key.read_bytes()).digest()
        for port in [NAT,NAT+1,RELAY]:
            def listen():
                with connection(port):
                    return True
            eventually(listen)
        secret = uuid.uuid4().hex
        (folder/'password').write_text(secret)
        (folder/'mfa').write_text(uuid.uuid4().hex+uuid.uuid4().hex)
        paths = dict(os.environ,V6_DATA_DIR=str(folder/'admin'),V6_SNAPSHOT=str(folder/'state/snapshot.json'),
          V6_ADMIN_PASSWORD_FILE=str(folder/'password'),V61_MFA_KEY_FILE=str(folder/'mfa'),V61_API_PORT='21227',V6_ORIGIN=WEB,V6_PORT='21226',V6_INSECURE_LAB='1',
          V6_INPUT_DIR=str(folder/'in'),V6_HBBS_HOST=ADDR,V6_HBBR_HOST=ADDR,V6_INTERVAL_MS='5000')
        start(['node','dist/server.mjs'],ROOT,paths,folder/'server')
        start(['node','dist/collector.mjs'],ROOT,paths,folder/'collector')
        def logs():
            return (folder/'native-hbbr').read_text()
        def capture():
            from datetime import datetime, timezone
            now = datetime.now(timezone.utc).isoformat()
            for service in ['hbbs','hbbr']:
                data = (folder/('native-'+service)).read_text().splitlines()[-200:]
                (folder/f'in/{service}.log').write_text(''.join(f'{now} {line}\n' for line in data))
                (folder/f'in/{service}.log.json').write_text(json.dumps({'at':now}))
        def export():
            local_command('dist/export-registry.mjs',native/'db_v2.sqlite3',folder/'in/registry.json')
        def backup_verify():
            import sqlite3
            source = folder/'admin/console.sqlite'
            destination = folder/'restored.sqlite'
            local_command('dist/backup.mjs','save',source,folder/'backup.sqlite')
            local_command('dist/backup.mjs','restore',folder/'backup.sqlite',destination)
            with sqlite3.connect(destination) as db:
                assert db.execute("SELECT id FROM collections WHERE name='Groupe LAB'").fetchone()
                assert not db.execute('SELECT * FROM sessions').fetchone()
                assert db.execute('PRAGMA user_version').fetchone()[0]==2
                assert db.execute('SELECT id FROM companies').fetchone()
            assert hashlib.sha256(key.read_bytes()).digest() == digest
        run(secret,capture,logs,export,backup_verify)


if __name__ == '__main__':
    local() if os.environ.get('V6_LOCAL_OSS_BIN') else container()
