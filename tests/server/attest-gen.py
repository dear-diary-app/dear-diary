import subprocess,hashlib,base64,sys,os
def run(*a,**k): return subprocess.run(a,check=True,capture_output=True,**k).stdout
def L(n): return bytes([n]) if n<128 else (b'\x81'+bytes([n]) if n<256 else b'\x82'+n.to_bytes(2,'big'))
def T(t,c): return t+L(len(c))+c
def seq(*p): return T(b'\x30',b''.join(p))
def octet(b): return T(b'\x04',b)
def enum(n): return T(b'\x0a',bytes([n]))
def integer(n): return T(b'\x02',bytes([n]))
def explicit(tagnum,content):  # context, constructed, high tag number
    hi=[]; n=tagnum
    hi.append(n&0x7f); n>>=7
    while n: hi.append((n&0x7f)|0x80); n>>=7
    return b'\xbf'+bytes(reversed(hi))+L(len(content))+content
def kd(challenge,pkg,digest,level=1,boot=0):
    appid=seq(T(b'\x31',seq(octet(pkg.encode()),integer(1))),T(b'\x31',octet(bytes.fromhex(digest))))
    sw=seq(explicit(709,octet(appid)))
    tee=seq(explicit(704,seq(octet(b'k'*32),T(b'\x01',b'\xff'),enum(boot),integer(1))))
    return seq(integer(4),enum(level),integer(4),enum(level),octet(challenge.encode()),octet(b''),sw,tee)
def mk(name,challenge,pkg,digest,level=1,boot=0):
    d=f'/tmp/att/{name}';os.makedirs(d,exist_ok=True);os.chdir(d)
    run('openssl','ecparam','-name','secp384r1','-genkey','-noout','-out','root.key')
    run('openssl','req','-x509','-new','-key','root.key','-subj','/CN=Test Root','-days','30','-sha384','-out','root.pem','-addext','basicConstraints=critical,CA:TRUE')
    run('openssl','ecparam','-name','prime256v1','-genkey','-noout','-out','int.key')
    run('openssl','req','-new','-key','int.key','-subj','/CN=Int','-out','int.csr')
    open('ca.ext','w').write('basicConstraints=critical,CA:TRUE\n')
    run('openssl','x509','-req','-in','int.csr','-CA','root.pem','-CAkey','root.key','-CAcreateserial','-days','30','-sha384','-extfile','ca.ext','-out','int.pem')
    run('openssl','genrsa','-out','leaf.key','2048')
    run('openssl','req','-new','-key','leaf.key','-subj','/CN=Leaf','-out','leaf.csr')
    open('leaf.ext','w').write('1.3.6.1.4.1.11129.2.1.17=DER:'+kd(challenge,pkg,digest,level,boot).hex()+'\n')
    run('openssl','x509','-req','-in','leaf.csr','-CA','int.pem','-CAkey','int.key','-CAcreateserial','-days','30','-sha256','-extfile','leaf.ext','-out','leaf.pem')
    ders=[run('openssl','x509','-in',f+'.pem','-outform','DER') for f in('leaf','int','root')]
    spki=run('openssl','x509','-in','root.pem','-pubkey','-noout'); rs=run('openssl','pkey','-pubin','-outform','DER',input=spki)
    leafspki=run('openssl','pkey','-pubin','-outform','DER',input=run('openssl','x509','-in','leaf.pem','-pubkey','-noout'))
    return {'chain':[base64.b64encode(x).decode() for x in ders],'root':hashlib.sha256(rs).hexdigest(),'leaf':base64.b64encode(leafspki).decode()}
import json
D='aa'*32
out={'good':mk('good','nonce-123','com.deardiary.privateapp',D),
 'wrongpkg':mk('wp','nonce-123','com.evil.app',D),
 'wrongsig':mk('ws','nonce-123','com.deardiary.privateapp','bb'*32),
 'software':mk('sw','nonce-123','com.deardiary.privateapp',D,level=0),
 'otherroot':mk('or','nonce-123','com.deardiary.privateapp',D),
 'failedboot':mk('fb','nonce-123','com.deardiary.privateapp',D,boot=3)}
json.dump(out,open('/tmp/att/chains.json','w'))
print('ok')
