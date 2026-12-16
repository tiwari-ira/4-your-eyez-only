const encoder = new TextEncoder();
const sessionCookie = '__Host-diary';
const dayFormat = /^\d{4}-\d{2}-\d{2}$/;
const mime = { 'index.html':'text/html; charset=utf-8','app.js':'text/javascript; charset=utf-8',
  'site.css':'text/css; charset=utf-8','icon.svg':'image/svg+xml','manifest.webmanifest':'application/manifest+json' };
const headers = {
  'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive',
  'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', 'X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
};
const response = (body, status = 200, extra = {}) => new Response(body, {status,headers:{...headers,...extra}});
const json = (data, status = 200, extra = {}) => response(JSON.stringify(data),status,{'Content-Type':'application/json; charset=utf-8',...extra});
const error = (message,status) => json({message},status);
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
const random = size => hex(crypto.getRandomValues(new Uint8Array(size)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const settings = async (db,key) => (await db.prepare('SELECT value FROM settings WHERE key=?').bind(key).first())?.value;
const verifierOf = async env => await settings(env.DB,'verifier') || env.DIARY_INITIAL_VERIFIER || '';
const now = () => Math.floor(Date.now()/1000);
async function passwordHash(secret,salt) {
  const key = await crypto.subtle.importKey('raw',encoder.encode(secret),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256));
}
async function matches(secret,verifier) {
  if (typeof secret !== 'string' || secret.length>256 || !/^[a-f0-9]{48}\.[a-f0-9]{64}$/.test(verifier)) return false;
  const [salt,expected] = verifier.split('.');
  const actual = await passwordHash(secret,salt);
  let difference = 0;
  for (let i=0;i<expected.length;i++) difference |= actual.charCodeAt(i)^expected.charCodeAt(i);
  return difference === 0;
}
function cookie(value,maxAge) {
  return sessionCookie+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict'+(maxAge === undefined ? '' : '; Max-Age='+maxAge);
}
async function session(req,env) {
  const token = (req.headers.get('Cookie') || '').split(';').map(item=>item.trim()).find(item=>item.startsWith(sessionCookie+'='))?.split('=')[1];
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = await digest(token);
  const current = await verifierOf(env);
  const row = await env.DB.prepare('SELECT token FROM sessions WHERE token=? AND expires>? AND verifier=?').bind(hash,now(),await digest(current)).first();
  return row?.token || null;
}
async function input(req,limit) {
  if (!req.headers.get('Content-Type')?.startsWith('application/json')) throw new Invalid('Expected JSON.',415);
  const bytes = await boundedBytes(req,limit);
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Invalid('Invalid JSON.',400); }
}
async function boundedBytes(req,limit) {
  if (Number(req.headers.get('Content-Length')) > limit || !req.body) throw new Invalid('This file or entry exceeds the size limit.',413);
  const reader = req.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new Invalid('This file or entry exceeds the size limit.',413); }
    chunks.push(value);
  }
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk,offset); offset += chunk.length; }
  return buffer;
}
class Invalid extends Error { constructor(message,status) { super(message); this.status=status; } }
async function login(req,env) {
  const body = await input(req,4096);
  const attempt = env.DB.prepare(`INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET
    hits=CASE WHEN expires<=? THEN 1 ELSE hits+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING hits`);
  const time = now();
  const address = await digest('diary:'+(req.headers.get('CF-Connecting-IP') || 'unknown'));
  const [perIp,all] = await env.DB.batch([attempt.bind(address,time+900,time,time),attempt.bind('all',time+900,time,time)]);
  if (perIp.results[0].hits>8 || all.results[0].hits>100) return error('Too many attempts. Try again in 15 minutes.',429);
  const verifier = await verifierOf(env);
  if (!await matches(body.password,verifier)) return error('Not everything is meant for everyone.',401);
  const raw = random(32);
  const duration = body.remember ? 30*86400 : 12*3600;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM attempts WHERE bucket=? OR expires<=?').bind(address,time),
    env.DB.prepare('DELETE FROM sessions WHERE expires<=?').bind(time),
    env.DB.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(await digest(raw),time+duration,await digest(verifier))
  ]);
  return json({ok:true},200,{'Set-Cookie':cookie(raw,body.remember ? duration : undefined)});
}
function validDay(day) {
  if (typeof day !== 'string' || !dayFormat.test(day)) return false;
  const date = new Date(day+'T00:00:00Z');
  return !Number.isNaN(+date) && date.toISOString().slice(0,10) === day;
}
const clip = (field,length) => typeof field === 'string' ? field.slice(0,length) : '';
function clean(entry) {
  return [clip(entry.title,200),clip(entry.html,210000),clip(entry.plain,170000),clip(entry.mood,40),
    clip(entry.song,160),JSON.stringify(Array.isArray(entry.tags) ? entry.tags.slice(0,20).map(x=>clip(x,40)).filter(Boolean) : []),
    entry.favorite ? 1 : 0];
}
const unpack = row => row && ({...row,tags:JSON.parse(row.tags)});
const selectEntry = async (db,day) => unpack(await db.prepare('SELECT * FROM entries WHERE day=?').bind(day).first());
const insertEntry = `INSERT INTO entries (day,title,html,plain,mood,song,tags,favorite,created,modified,deleted,revision)
  VALUES (?,?,?,?,?,?,?,?,?,?,NULL,1) ON CONFLICT(day) DO NOTHING`;
async function entries(req,env,path) {
  const db=env.DB;
  if (path==='/api/entries' && req.method==='GET') {
    const {results} = await db.prepare(`SELECT day,title,mood,song,tags,favorite,created,modified,deleted,revision,
      substr(plain,1,170) AS excerpt, CASE WHEN length(trim(plain))=0 THEN 0 ELSE
      length(trim(plain))-length(replace(trim(plain),' ',''))+1 END AS words FROM entries ORDER BY day`).all();
    return json({entries:results.map(unpack)});
  }
  if (path==='/api/search' && req.method==='POST') {
    const body=await input(req,4096);
    const query=clip(body.query,150).trim();
    const {results}=await db.prepare(`SELECT day FROM entries WHERE deleted IS NULL AND
      (instr(lower(title),lower(?)) OR instr(lower(plain),lower(?)) OR instr(lower(tags),lower(?)) OR instr(lower(song),lower(?)))`)
      .bind(query,query,query,query).all();
    return json({days:results.map(row=>row.day)});
  }
  const day=path.split('/').at(-1);
  if (!path.startsWith('/api/entries/') || !validDay(day)) return null;
  if (req.method==='GET') {
    const entry = await selectEntry(db,day);
    if (!entry) return json({entry:null,photos:[]});
    const {results} = await db.prepare('SELECT id,name,type,bytes FROM photos WHERE day=? ORDER BY id').bind(day).all();
    return json({entry,photos:results});
  }
  if (req.method==='PUT') {
    const body=await input(req,900000);
    const time=new Date().toISOString();
    const fields=clean(body);
    const write = body.revision===0
      ? db.prepare(insertEntry).bind(day,...fields,time,time)
      : db.prepare(`UPDATE entries SET title=?,html=?,plain=?,mood=?,song=?,tags=?,favorite=?,modified=?,revision=revision+1
          WHERE day=? AND revision=? AND deleted IS NULL`).bind(...fields,time,day,body.revision);
    const result=await write.run();
    if (!result.meta.changes) return json({message:'A newer version exists on another device.',entry:await selectEntry(db,day)},409);
    return json({revision:body.revision+1,modified:time});
  }
  if (req.method==='PATCH') {
    const body=await input(req,4096);
    if (!['trash','restore'].includes(body.action)) return error('Invalid entry action.',400);
    const time=new Date().toISOString();
    const result=await db.prepare('UPDATE entries SET deleted=?,modified=?,revision=revision+1 WHERE day=? AND revision=?')
      .bind(body.action==='trash' ? time : null,time,day,body.revision).run();
    return result.meta.changes ? json({ok:true}) : error('This entry changed. Reload and try again.',409);
  }
  return null;
}
function photoType(bytes) {
  const sig=hex(bytes.slice(0,12));
  if (sig.startsWith('ffd8ff')) return 'image/jpeg';
  if (sig.startsWith('89504e470d0a1a0a')) return 'image/png';
  if (sig.startsWith('52494646') && sig.slice(16,24)==='57454250') return 'image/webp';
  return null;
}
const photoLimit = env => env.BUCKET ? 500_000_000 : 200_000_000;
async function addPhoto(env,day,id,name,type,bytes) {
  const db=env.DB;
  const insert=db.prepare(`INSERT INTO photos SELECT ?,?,?,?,? WHERE
    EXISTS(SELECT 1 FROM entries WHERE day=? AND deleted IS NULL) AND
    (SELECT coalesce(sum(bytes),0) FROM photos)+?<=? RETURNING id`)
    .bind(id,day,name,type,bytes.length,day,bytes.length,photoLimit(env));
  if (env.BUCKET) {
    if (!await insert.first()) return false;
    try { await env.BUCKET.put(id,bytes); }
    catch (exception) { await db.prepare('DELETE FROM photos WHERE id=?').bind(id).run(); throw exception; }
    return true;
  }
  const chunks=[insert];
  const size=500_000;
  for (let offset=0;offset<bytes.length;offset+=size) {
    chunks.push(db.prepare(`INSERT INTO photo_chunks SELECT ?,?,?
      WHERE EXISTS(SELECT 1 FROM photos WHERE id=?)`)
      .bind(id,offset/size,bytes.slice(offset,offset+size),id));
  }
  const [photo]=await db.batch(chunks);
  return photo.results.length>0;
}
async function getPhoto(env,id,size) {
  if (env.BUCKET) return (await env.BUCKET.get(id))?.body;
  const {results}=await env.DB.prepare('SELECT payload FROM photo_chunks WHERE photo_id=? ORDER BY part').bind(id).all();
  const bytes=new Uint8Array(size);
  let offset=0;
  for (const {payload} of results) {
    const chunk=new Uint8Array(payload);
    bytes.set(chunk,offset);
    offset+=chunk.length;
  }
  return offset===size ? bytes : null;
}
async function photos(req,env,path) {
  const part=path.split('/').at(-1);
  if (req.method==='POST' && validDay(part)) {
    const entry=await selectEntry(env.DB,part);
    if (!entry || entry.deleted) return error('Save the entry before adding a photo.',409);
    const bytes=await boundedBytes(req,3_000_000);
    const type=photoType(bytes);
    if (!type) return error('Use a JPEG, PNG, or WebP image.',415);
    const id=random(16);
    const name=clip(req.headers.get('X-Photo-Name'),160) || 'Journal photo';
    if (!await addPhoto(env,part,id,name,type,bytes)) return error('Photo storage is full or this entry is in the bin.',409);
    return json({id,name,type,bytes:bytes.length},201);
  }
  if (!/^[a-f0-9]{32}$/.test(part)) return error('Photo unavailable.',404);
  const row=await env.DB.prepare('SELECT type,bytes FROM photos WHERE id=?').bind(part).first();
  if (!row) return error('Photo unavailable.',404);
  if (req.method==='DELETE') {
    if (env.BUCKET) await env.BUCKET.delete(part);
    await env.DB.prepare('DELETE FROM photos WHERE id=?').bind(part).run();
    return json({ok:true});
  }
  if (req.method!=='GET') return error('Method unavailable.',405);
  const image=await getPhoto(env,part,row.bytes);
  return image ? response(image,200,{'Content-Type':row.type}) : error('Photo unavailable.',404);
}
async function api(req,env,url) {
  const path=url.pathname;
  if (req.method!=='GET' && req.headers.get('Origin')!==url.origin) return error('Request origin unavailable.',403);
  if (path==='/api/login' && req.method==='POST') return login(req,env);
  const auth=await session(req,env);
  if (path==='/api/session' && req.method==='GET') return json({authenticated:!!auth,hint:await settings(env.DB,'hint')==='1'});
  if (!auth) return error('Unlock the archive to continue.',401);
  if (path==='/api/logout' && req.method==='POST') {
    await env.DB.prepare('DELETE FROM sessions WHERE token=?').bind(auth).run();
    return json({ok:true},200,{'Set-Cookie':cookie('',0)});
  }
  if (path==='/api/password' && req.method==='POST') {
    const body=await input(req,4096);
    const previous=await verifierOf(env);
    if (!await matches(body.current,previous)) return error('Current password is incorrect.',400);
    if (typeof body.next!=='string' || body.next.length<12 || body.next.length>256) return error('Use a new password with 12 to 256 characters.',400);
    const salt=random(24);
    const next=salt+'.'+await passwordHash(body.next,salt);
    const stored=await env.DB.prepare(`INSERT INTO settings VALUES ('verifier',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE settings.value=?`)
      .bind(next,previous).run();
    if (!stored.meta.changes) return error('The password changed. Sign in again.',409);
    await env.DB.prepare("INSERT INTO settings VALUES ('hint','0') ON CONFLICT(key) DO UPDATE SET value='0'").run();
    return json({ok:true},200,{'Set-Cookie':cookie('',0)});
  }
  if (path==='/api/settings' && req.method==='POST') {
    const body=await input(req,4096);
    await env.DB.prepare("INSERT INTO settings VALUES ('hint',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
      .bind(body.hint ? '1' : '0').run();
    return json({ok:true});
  }
  if (path==='/api/storage' && req.method==='GET') {
    const used=await env.DB.prepare('SELECT coalesce(sum(bytes),0) AS bytes FROM photos').first();
    return json({bytes:used.bytes,limit:photoLimit(env)});
  }
  if (path.startsWith('/api/photo/')) return photos(req,env,path);
  return await entries(req,env,path) || error('Page unavailable.',404);
}
export default {
  async fetch(req,env) {
    const url=new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req,env,url); }
      catch (exception) {
        if (exception instanceof Invalid) return error(exception.message,exception.status);
        return error('The archive could not complete that request. Try again.',500);
      }
    }
    if (!['GET','HEAD'].includes(req.method)) return error('Method unavailable.',405);
    const file=url.pathname==='/' ? 'index.html' : url.pathname.slice(1);
    if (file==='robots.txt') return response('User-agent: *\nDisallow: /\n',200,{'Content-Type':'text/plain'});
    if (!Object.hasOwn(mime,file)) return error('Page unavailable.',404);
    return response(req.method==='HEAD' ? null : assets[file],200,{'Content-Type':mime[file]});
  }
};
export {validDay,photoType,matches};
