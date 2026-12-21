import { fork, execFile, spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { promisify } from 'node:util';
import { join, resolve } from 'node:path';
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const run = promisify(execFile);
const repo = 'jfields-commits/band-tab-studio';
const home = process.cwd();
const host = '127.0.0.1';
const port = 18888;
const url = 'http://' + host + ':' + port;
const state = join(home, 'current.txt');
const folder = slot => join(home, 'build-' + slot);
const open = () => {
  if (process.platform === 'win32') spawn('explorer.exe', [url], {stdio:'ignore'}).unref();
};
let active, pending, busy = false;

async function launch(slot) {
  const cwd = folder(slot);
  const sha = readFileSync(join(cwd,'revision.txt'),'utf8').trim();
  const version = JSON.parse(readFileSync(join(cwd,'dist/version.json'),'utf8'));
  const childPort = port + 1 + slot;
  const child = fork(join(cwd,'scripts/dev-server.mts'), [], {
    cwd, execArgv:['--import', pathToFileURL(resolve('resolve.mjs')).href],
    env:{...process.env, PORT:String(childPort), BLOBS_PORT:String(port+3+slot),
      TABULOUS_DATA:join(home,'songs'), PICKY_FAKE:'1'}
  });
  await new Promise((ok,fail) => {
    const timer = setTimeout(()=>child.kill(),30000);
    child.once('exit',()=>{ clearTimeout(timer); fail(Error('Preview server stopped')); });
    child.once('message',()=>{ clearTimeout(timer); ok(); });
  });
  const build = {slot,sha,version,child,childPort};
  child.on('exit',()=>{
    if (pending === build) pending = undefined;
    if (active === build) { console.error('Reopen Tabulous Preview to restart.'); process.exit(1); }
  });
  return build;
}
function activate(build) {
  const old = active;
  writeFileSync(state,String(build.slot));
  active = build;
  pending = undefined;
  console.log('Preview',build.sha.slice(0,8),url,'  Local passcode: jam123');
  if (old) setTimeout(()=>old.child.kill(),3000);
  else open();
}
async function check() {
  if (busy || pending) return;
  busy = true;
  try {
    const {stdout} = await run('curl',['-fsSL','--max-time','25','https://api.github.com/repos/'+repo+'/branches/main'],{maxBuffer:16000000});
    const sha = JSON.parse(stdout).commit.sha;
    if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid GitHub revision');
    if (active?.sha === sha) return;
    console.log('Preparing',sha.slice(0,8),'from GitHub. First build can take a few minutes.');
    const slot = active?.slot === 0 ? 1 : 0;
    const cwd = folder(slot);
    const archive = join(home,'source.tar.gz');
    await run('curl',['-fsSL','--retry','2','--max-time','240','-o',archive,'https://codeload.github.com/'+repo+'/tar.gz/'+sha]);
    rmSync(cwd,{recursive:true,force:true,maxRetries:4});
    mkdirSync(cwd);
    await run('tar',['-xzf',archive,'--strip-components=1','-C',cwd]);
    rmSync(archive);
    for (const args of [['ci','--no-audit','--no-fund'],['run','build']]) {
      await run(process.platform === 'win32' ? 'cmd.exe' : 'npm',
        process.platform === 'win32' ? ['/d','/c','npm',...args] : args,
        {cwd,timeout:600000,maxBuffer:8000000});
    }
    writeFileSync(join(cwd,'revision.txt'),sha);
    const build = await launch(slot);
    if (active) { pending = build; console.log('Update ready. Click Reload in Tabulous.'); }
    else activate(build);
  } catch (e) { console.error(e.message,'\nWill retry in two minutes.'); }
  finally { busy = false; }
}
const server = createServer((req,res)=>{
  if (req.headers.host !== host+':'+port || (req.headers.origin && req.headers.origin !== url)) {
    res.writeHead(403).end(); return;
  }
  const path = req.url.split('?')[0];
  if (path === '/preview-status') { res.end('Tabulous Preview'); return; }
  if (!active) { res.writeHead(503,{'Retry-After':'5'}).end('Building Tabulous Preview. Please wait.'); return; }
  if (path === '/version.json') {
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify((pending || active).version)); return;
  }
  if (pending && req.method==='GET' && (path==='/' || path==='/index.html')) activate(pending);
  const upstream = request({host,port:active.childPort,path:req.url,method:req.method,headers:req.headers},r=>{
    res.writeHead(r.statusCode,{...r.headers,'cache-control':'no-store'});
    r.pipe(res);
  });
  upstream.on('error',()=>res.writeHead(502).end('Reopen Tabulous Preview.'));
  req.pipe(upstream);
});
server.on('error',async err=>{
  if (err.code==='EADDRINUSE' && await fetch(url+'/preview-status').then(r=>r.text()).catch(()=>null)==='Tabulous Preview') {
    open(); process.exit(0);
  }
  console.error(err.message); process.exit(1);
});
server.listen(port,host,async ()=>{
  if (existsSync(state)) {
    const slot=Number(readFileSync(state,'utf8'));
    if (slot===0 || slot===1) try { activate(await launch(slot)); } catch(e) { console.error(e.message); }
  }
  await check();
  setInterval(check,120000);
});
