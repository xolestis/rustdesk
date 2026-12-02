"""Attempt genuine desktop sessions with two separate stock Linux profiles.

This optional qualification needs a disposable GitHub runner, Xvfb and sudo.
It never changes the RustDesk configuration of the runner's primary user.
"""
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import subprocess
import tempfile
import time
from integration import ROOT, eventually, request

assert os.environ.get('GITHUB_ACTIONS')=='true'
release = Path(os.environ['V7_CLIENT_FIXTURE'])
public = (release/'oss.pub').read_text().strip()
assert re.fullmatch(r'[A-Za-z0-9+/=]+',public)
suffix = secrets.token_hex(4)
password = secrets.token_hex(12)
token = request('login','POST',{'username':'databk','password':(ROOT/'.lab/admin').read_text().strip(),
    'type':'account'})['access_token']

def root(*args):
    return subprocess.run(['sudo','-n',*map(str,args)],check=True,stdout=subprocess.DEVNULL)

def terminate(process):
    subprocess.run(['sudo','-n','kill','-TERM','--','-'+str(process.pid)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try: process.wait(8)
    except subprocess.TimeoutExpired:
        subprocess.run(['sudo','-n','kill','-KILL','--','-'+str(process.pid)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        process.wait(4)

with tempfile.TemporaryDirectory(prefix='v7-desktop-') as name:
    temp=Path(name)
    temp.chmod(0o755)
    shutil.copytree(release/'squashfs-root',temp/'release',symlinks=True)
    binary = temp/'release/AppRun'
    users=[]
    host=None
    def profile(role,device):
        username='v7'+role+suffix if role=='operator' else None
        home=temp/role
        home.mkdir()
        if username:
            root('useradd','--no-create-home','--home-dir',home,username)
            users.append(username)
        data = home/'cfg/rustdesk'
        data.mkdir(parents=True)
        (home/'run').mkdir(mode=0o700)
        (data/'RustDesk.toml').write_text('id = "'+device+'"\n'+
            ('password = "'+password+'"\n' if role=='receiver' else ''))
        configuration = (
          '[options]\ncustom-rendezvous-server = "127.0.0.1:21116"\nrelay-server = "127.0.0.1:21117"\n'
          'api-server = "http://127.0.0.1:21120"\nkey = "'+public+'"\nallow-always-software-render = "Y"\n')
        if role=='receiver':
            configuration += 'approve-mode = "password"\nverification-method = "use-permanent-password"\n'
        (data/'RustDesk2.toml').write_text(configuration)
        if username: root('chown','-R',username,home)
        return username,home

    def launch(participant, name, args):
        user,home=participant
        with (temp/(name+'.log')).open('wb') as log:
            prefix=['sudo','-n','-u',user] if user else []
            return subprocess.Popen([*prefix,'env',
                'HOME='+str(home),'XDG_RUNTIME_DIR='+str(home/'run'),'XDG_CONFIG_HOME='+str(home/'cfg'),
                'RUST_LOG=info','dbus-run-session','--','xvfb-run','-a','-s','-screen 0 1280x900x24',
                str(binary),*args],cwd=home,stdout=log,stderr=log,start_new_session=True)

    def reports(device):
        response=request('audits/conn?pageSize=50&deviceId='+device,token=token)
        return [row for row in response['data'] if row.get('deviceId')==device]

    def native_logs():
        return subprocess.check_output(['docker','logs','sindora-v7-lab-hbbr-1'],text=True,stderr=subprocess.STDOUT)

    proofs=[]
    try:
        # Distinct fixed ephemeral IDs avoid reliance on a host MAC when both clients share the runner.
        receiver_id,operator_id='731116157','731116158'
        receiver=profile('receiver',receiver_id)
        operator=profile('operator',operator_id)
        host=launch(receiver,'host',['--server'])
        def available():
            if host.poll() is not None: raise AssertionError('Arrêt du poste contrôlé')
            return any(str(d.get('id'))==receiver_id and d.get('is_online') for d in request('devices?pageSize=100',token=token)['data'])
        eventually(available,70)
        for label,flags in [('direct',[]),('relaie',['--relay'])]:
            old_ids={r['id'] for r in reports(receiver_id)}
            initial_pairs=native_logs().count('got paired')
            gui=launch(operator,label,['--connect',receiver_id,'--password',password,*flags])
            try:
                def authorized():
                    if gui.poll() is not None: raise AssertionError('Arrêt du client technicien')
                    return next((r for r in reports(receiver_id) if r['id'] not in old_ids
                                 and r.get('establishedAt') and r.get('type')==0),None)
                row=eventually(authorized,30)
                def media():
                    logs=(temp/(label+'.log')).read_text(errors='replace')
                    for path in (operator[1]/'.local/share/logs/RustDesk').rglob('*.log'):
                        logs+='\n'+path.read_text(errors='replace')
                    if 'new video handler' not in logs: return False
                    if label=='direct':
                        return bool(re.search(r'used to establish (TCP|UDP|KCP) connection',logs))
                    return native_logs().count('got paired')>initial_pairs
                eventually(media,20)
            finally: terminate(gui)
            eventually(lambda: any(r['id']==row['id'] and r.get('closedAt') for r in reports(receiver_id)),30)
            proofs.append(label)
            print('PASS | 2 clients Linux officiels : bureau distant '+label+', vidéo et autorisation/fin Databk',flush=True)
    finally:
        if host is not None: terminate(host)
        classes = ('Permission denied','not found','cannot open','Xvfb failed','libGL error','User not known')
        for log in temp.glob('*.log'):
            errors=log.read_text(errors='replace') if log.exists() else ''
            matches=[line.replace(password,'[code LAB effacé]') for line in errors.splitlines()
                     if any(category.lower() in line.lower() for category in classes)]
            print('Démarrage '+log.stem+' : '+(' | '.join(matches[:2]) or 'aucun diagnostic système'),flush=True)
        for user in users:
            subprocess.run(['sudo','-n','pkill','-TERM','-u',user],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        root('chown','-R',str(os.getuid())+':'+str(os.getgid()),temp)
        for user in users:
            subprocess.run(['sudo','-n','userdel',user],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        # Only disclose exit categories and evidence. Client logs may contain temporary passwords.
        print('Parcours graphiques mesurés : '+(', '.join(proofs) or 'aucun'),flush=True)
