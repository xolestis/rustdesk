"""Normal RustDesk registration and source-derived HTTP fixtures against a LAB."""
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import socket
import struct
import subprocess
import time
import urllib.error
import urllib.request
from uuid import UUID, uuid4

ID = '701116275'
UUID_TEXT = '61c9fede-f659-47d8-a527-32531db84efd'
DEVICE = base64.b64encode(UUID(UUID_TEXT).bytes).decode()
WEB = os.getenv('V7_TEST_WEB','http://127.0.0.1:21114')
API = os.getenv('V7_TEST_API','http://127.0.0.1:21120')
ROOT = Path(__file__).resolve().parents[1]
OPEN = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def request(path, method='GET', value=None, token=None, url=WEB, expected=200, headers=None):
    extra = {'Content-Type':'application/json', **(headers or {})}
    if token: extra['Authorization'] = 'Bearer '+token
    req = urllib.request.Request(url+'/api/'+path,data=json.dumps(value).encode() if value is not None else None,
                                 method=method,headers=extra)
    try: resp=OPEN.open(req,timeout=8)
    except urllib.error.HTTPError as error: resp=error
    with resp:
        body=resp.read()
        if 'application/json' in resp.headers.get('Content-Type','') and body: body=json.loads(body)
        assert resp.status==expected,(path,resp.status,body)
        return body

def eventually(fn, seconds=38):
    deadline=time.monotonic()+seconds
    while time.monotonic()<deadline:
        try:
            value=fn()
            if value: return value
        except (urllib.error.URLError,ConnectionError): pass
        time.sleep(.5)
    raise AssertionError('Condition LAB non atteinte')

def field(tag,data):
    if isinstance(data,str): data=data.encode()
    key=tag*8+2
    return (bytes([key]) if key<128 else bytes([(key&127)|128,key>>7]))+bytes([len(data)])+data

def register():
    with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as sock:
        sock.settimeout(4)
        endpoint=(os.getenv('V7_TEST_NATIVE','127.0.0.1'),21116)
        payload=field(1,ID)+field(2,UUID(UUID_TEXT).bytes)+field(3,bytes(range(1,33)))
        sock.sendto(field(15,payload),endpoint)
        assert sock.recv(256)==field(16,b'')
        sock.sendto(field(6,field(1,ID)),endpoint)
        assert sock.recv(256)==field(7,b'')

def main():
    eventually(lambda: request('login-options') is not None)
    if os.getenv('V7_TEST_PASSWORD'):
        password=os.environ['V7_TEST_PASSWORD']
    else:
        password=(ROOT/'.lab/admin').read_text().strip()
    token=request('login','POST',{'username':'databk','password':password,'type':'account'})['access_token']
    request('devices',expected=401)
    for path in ('servers','audit/conn','heartbeat','sysinfo','system-update/health'):
        request(path,expected=404)
    request('settings/general',url=API,expected=404)
    request('login-options',url=API,headers={'Origin':'http://other.lab'},expected=403)
    print('PASS | accès Databk et isolation des deux ingress',flush=True)
    register()
    if os.getenv('V7_TEST_NATIVE') is None:
        subprocess.run(['bash','lab.sh','native-logs'],cwd=ROOT,check=True)
    accessible=lambda path:request(path,token=token)
    def device():
        items=accessible('devices?pageSize=100')['data']
        return next((entry for entry in items if str(entry.get('id'))==ID),None)
    native=eventually(device)
    assert any(item['guid']==native['guid'] for item in accessible('devices?unassigned=1')['data'])
    print('PASS | identité HBBS importée dans le parc Databk avant tout heartbeat',flush=True)
    api=lambda path,data,status=200:request(path,'POST',data,url=API,expected=status)
    reporter={'id':ID,'uuid':DEVICE}
    assert api('sysinfo',dict(reporter,id='701116276'))==b'ID_NOT_FOUND'
    assert api('sysinfo',dict(reporter,hostname='Poste LAB',version='1.5.3',os='Windows fixture'))==b'SYSINFO_UPDATED'
    api('heartbeat',dict(reporter,ver=1005003,modified_at=0))
    api('heartbeat',dict(reporter,uuid='YXNkZmdo',ver=1005003,modified_at=0),409)
    request('device-groups','POST',{'name':'Société LAB','note':'Société de test'},token=token)
    groups=accessible('device-groups?pageSize=100')['data']
    group=next(item for item in groups if item['name']=='Société LAB')
    request('device-groups/'+group['guid'],'POST',[native['guid']],token=token)
    assert eventually(lambda: device() and 'Société LAB' in json.dumps(device(),ensure_ascii=False))
    assert all(item['guid']!=native['guid'] for item in accessible('devices?unassigned=1')['data'])
    print('PASS | sysinfo, heartbeat, groupe entreprise, affectation et filtre sans groupe Databk',flush=True)
    def connection(nonce,**data):
        return api('audit/conn',dict(reporter,nonce=str(nonce),conn_id=15,session_id=99,**data))
    assert connection(uuid4(),action='new')==b''
    assert connection(uuid4(),peer=['712345678','LAB'],type=0)==b''
    assert connection(uuid4(),action='close')==b''
    file=dict(reporter,nonce=str(uuid4()),conn_id=15,peer_id='712345678',type=1,path=r'C:\Dossier privé\preuve.txt',is_file=True,
        info=json.dumps({'num':1,'files':[['',35]],'ip':'private-marker','name':'private-marker'}))
    assert api('audit/file',file)==b''
    assert api('audit/file',file)==b''
    assert api('audit/alarm',dict(reporter,nonce=str(uuid4()),conn_id=15,typ=9,info='{}'))==b''
    session=next(row for row in accessible('audits/conn?pageSize=20')['data'] if row['deviceId']==ID)
    assert session['requestedAt'] and session['establishedAt'] and session['closedAt'],session
    items=accessible('audits/file?pageSize=20')['data']
    assert len(items)==1 and 'preuve.txt' in json.dumps(items)
    assert 'private-marker' not in json.dumps(items) and 'privé' not in json.dumps(items,ensure_ascii=False)
    print('PASS | trames HTTP synthétiques de connexion et transfert, 200 vide, dédoublonnage et minimisation',flush=True)
    with socket.create_connection(('127.0.0.1',21117),timeout=4) as a, socket.create_connection(('127.0.0.1',21117),timeout=4) as b:
        relay_id = str(uuid4())
        def relay_register(sock):
            message=field(18,field(1,ID)+field(2,relay_id))
            assert len(message)<=63
            sock.sendall(bytes([len(message)<<2])+message)
        relay_register(a)
        time.sleep(.15)
        relay_register(b)
        time.sleep(.15)
        for src,dst in [(a,b),(b,a)]:
            payload=b'sindora-v7-relay-fixture'
            src.sendall(payload)
            assert dst.recv(len(payload),socket.MSG_WAITALL)==payload
    print('PASS | flux TCP bidirectionnel relayé par le véritable HBBR 1.1.16',flush=True)
    if not os.getenv('V7_NO_TOTP_TEST'):
        setup=request('2fa/setup','POST',{},token=token)
        assert setup['otpauth_url'].startswith('otpauth://totp/')
        seed=setup['secret']
        key=base64.b32decode(seed+'='*((-len(seed))%8))
        digest=hmac.new(key,struct.pack('>Q',int(time.time())//30),'sha1').digest()
        offset=digest[-1]&15
        code=str((struct.unpack('>I',digest[offset:offset+4])[0]&0x7fffffff)%1000000).zfill(6)
        request('2fa/verify','POST',{'code':code},token=token)
        request('2fa','DELETE',{'code':code},token=token)
        print('PASS | Databk TOTP, URI QR, enrôlement et désactivation avec code valide',flush=True)

if __name__=='__main__': main()
