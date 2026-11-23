import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, writeFile, mkdir, rename, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createJourneyHandler } from '../api/journey.js';
const root = resolve(fileURLToPath(new URL('../',import.meta.url)));
const journeySamplePath = resolve(root, '.preview/journey-recap.mp4');
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mp3':'audio/mpeg','.mp4':'video/mp4','.jpg':'image/jpeg','.png':'image/png','.json':'application/json; charset=utf-8'};

async function serveJourneySample(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const file = await stat(journeySamplePath).catch(() => null);
  if (!file?.isFile() || file.size === 0) {
    res.writeHead(404).end();
    return;
  }
  const size = file.size;
  let start = 0, end = size - 1;
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) {
      start = Math.max(0, size - Number(match[2]));
    } else {
      start = size;
    }
    if (start >= size || end < start) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.writeHead(range ? 206 : 200, {
    'Content-Type': 'video/mp4',
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
  });
  if (req.method === 'HEAD') res.end();
  else {
    const stream = createReadStream(journeySamplePath, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }
}
let snapshot;
const previewJourney = createJourneyHandler(async () => {
  snapshot ??= await loadStorySnapshot();
  return snapshot;
}, () => 'demo-hanh-trinh');
async function loadStorySnapshot() {
  try {
    const response=await fetch('https://savethedates.vercel.app/api/data',{signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw Error(`upstream ${response.status}`);
    const data=await response.json();
    if(!data.config || !Array.isArray(data.milestones))throw Error('Invalid story response');
    await mkdir(resolve(root,'.preview'),{recursive:true});
    const backup=resolve(root,'.preview/story-cache.json');
    await writeFile(backup+'.tmp',JSON.stringify(data,null,2),'utf8');
    await rename(backup+'.tmp',backup);
    return data;
  } catch(error) {
    for(const filename of ['.preview/story-cache.json','.preview/recovery/recovered-full.json','.preview/recovery/recovered-partial.json']){
      try{
        const data=JSON.parse(await readFile(resolve(root,filename),'utf8'));
        if(!data.config || !Object.keys(data.config).length || !Array.isArray(data.milestones) || !data.milestones.length)continue;
        console.log(`Using local recovery: ${filename} (${data.milestones.length} milestones)`);
        return {...data,unlocked:true,recovery:{...data.recovery,local:true,partial:!!data.recovery?.partial,source:filename}};
      }catch{}
    }
    throw error;
  }
}
let cakeClaimed=false;
const uploads=new Map();
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if (url.pathname === '/__preview/journey-recap.mp4') {
    await serveJourneySample(req, res);
    return;
  }
  if(url.pathname==='/admin' || url.pathname==='/admin.html'){res.writeHead(302,{Location:'/our-story'});res.end();return;}
  if(url.pathname.startsWith('/__preview/media/')){const item=uploads.get(url.pathname);if(!item){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',item.type);res.end(item.body);return;}
  if(url.pathname.startsWith('/api/')){
    if (url.pathname === '/api/journey') {
      res.status = code => { res.statusCode = code; return res; };
      await previewJourney(req, res);
      return;
    }
    if (url.pathname === '/api/media' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(307, { Location: `https://savethedates.vercel.app/api/media${url.search}` });
      res.end();
      return;
    }
    res.setHeader('Content-Type','application/json; charset=utf-8');
    if(url.pathname==='/api/cake' && req.method==='POST'){
      try{
        const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks).toString());
        if(body.action==='reset'){
          if(req.headers['x-cake-password']!=='6thang'){res.writeHead(401);res.end(JSON.stringify({error:'Sai mật khẩu reset.'}));return;}
          cakeClaimed=false;res.end(JSON.stringify({ok:true}));return;
        }
        if(body.action!=='claim')throw Error('Invalid action');
        const show=!cakeClaimed;cakeClaimed=true;res.end(JSON.stringify({show}));
      }catch{res.writeHead(400);res.end(JSON.stringify({error:'Invalid request'}));}return;
    }
    if(url.pathname==='/api/presence'){res.writeHead(410);res.end(JSON.stringify({code:'PRESENCE_NOT_CONFIGURED',retired:true}));return;}
    // Local preview reads the public existing data. It never writes to production.
    if(url.pathname==='/api/data' && req.method==='GET'){
      try {
        if (!snapshot) snapshot = await loadStorySnapshot();
        res.end(JSON.stringify({ ...snapshot, preview:true }));
      } catch {
        res.writeHead(502).end(JSON.stringify({error:'Không tải được dữ liệu website hiện tại và chưa có bản sao lưu trên máy.'}));
      }
      return;
    }
    if(req.headers['x-admin-password']!=='demo'){res.writeHead(401);res.end(JSON.stringify({error:'Bản xem thử: dùng mật khẩu demo. Các thay đổi chỉ lưu tạm trên máy.'}));return;}
    if(url.pathname==='/api/auth' && req.method==='POST'){res.end('{"ok":true}');return;}
    if(!snapshot){res.writeHead(503);res.end('{"error":"Hãy tải lại trang để đọc dữ liệu trước."}');return;}
    if(url.pathname==='/api/demo-upload' && req.method==='POST'){
      const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>15*1024*1024){res.writeHead(413);res.end('{"error":"Ảnh vượt quá 15 MB."}');return;}chunks.push(chunk);}
      const type=req.headers['content-type'];if(!['image/jpeg','image/png','image/webp','image/gif'].includes(type)){res.writeHead(400);res.end('{"error":"Định dạng ảnh không hợp lệ."}');return;}
      const path=`/__preview/media/${randomUUID()}`;uploads.set(path,{body:Buffer.concat(chunks),type});res.end(JSON.stringify({url:`http://127.0.0.1:4173${path}`}));return;
    }
    if(url.pathname==='/api/milestones' && req.method==='DELETE'){snapshot.milestones=snapshot.milestones.filter(m=>m.id!==url.searchParams.get('id'));res.end('{"ok":true}');return;}
    if(req.method==='POST' && ['/api/config','/api/milestones'].includes(url.pathname)){
      try{const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks).toString());if(url.pathname==='/api/config')snapshot.config={...snapshot.config,...body};else{const index=snapshot.milestones.findIndex(m=>m.id===body.id);if(index<0)snapshot.milestones.push(body);else snapshot.milestones[index]=body;}res.end('{"ok":true}');}catch{res.writeHead(400);res.end('{"error":"Dữ liệu không hợp lệ."}');}return;
    }
    res.writeHead(404);res.end('{"error":"API không có trong bản xem thử."}');return;
  }
  const routes={'/':'anniversary.html','/our-story':'index.html'};
  try{const path=resolve(root,routes[url.pathname] || '.'+decodeURIComponent(url.pathname));if(!path.startsWith(root+sep) || /(^|[\\/])\./.test(path.slice(root.length+1)) || path.startsWith(resolve(root,'api')+sep)){res.writeHead(403);res.end('Forbidden');return;}const content=await readFile(path);res.setHeader('Content-Type',types[extname(path)] || 'application/octet-stream');res.end(content);}catch{res.writeHead(404);res.end('Not found');}
}).listen(4173,'127.0.0.1',()=>console.log('Anniversary preview: http://127.0.0.1:4173 · Admin: http://127.0.0.1:4173/admin'));
