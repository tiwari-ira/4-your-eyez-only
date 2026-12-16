import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import worker,{validDay,matches} from '../dist/server/index.js';
import { localDatabase } from '../scripts/local-bindings.mjs';

const pass='a-test-password-only';
const salt='a'.repeat(48);
const fixture=salt+'.'+pbkdf2Sync(pass,salt,100000,32,'sha256').toString('hex');
const origin='https://diary.example.test';

function setup({databasePhotos=false}={}) {
  const objects=new Map();
  const env={
    DIARY_INITIAL_VERIFIER:fixture,DB:localDatabase(),
    BUCKET:databasePhotos ? undefined : {
      async put(key,body){objects.set(key,body);},
      async get(key){return objects.has(key)?{body:objects.get(key)}:null;},
      async delete(key){objects.delete(key);}
    }
  };
  function request(path,{method='GET',body,cookie,source=origin,ip='192.0.2.1',upload}={}) {
    const headers={'CF-Connecting-IP':ip};
    if(method!=='GET')headers.Origin=source;
    if(cookie)headers.Cookie=cookie;
    if(body)headers['Content-Type']=upload?'image/png':'application/json';
    return worker.fetch(new Request(origin+path,{method,headers,body:body&&(upload?body:JSON.stringify(body))}),env);
  }
  async function login(password=pass,opts={}) {
    const response=await request('/api/login',{method:'POST',body:{password,remember:true},...opts});
    return {response,cookie:response.headers.get('Set-Cookie')?.split(';')[0]};
  }
  return {request,login};
}

test('Pages stores a private multi-chunk photo in D1 and removes it with its metadata',async()=>{
  const {request,login}=setup({databasePhotos:true});
  const {cookie}=await login();
  const day='2026-12-16';
  await request('/api/entries/'+day,{method:'PUT',cookie,body:{revision:0,title:'Photo entry'}});
  const bytes=new Uint8Array(530_000);
  bytes.set([137,80,78,71,13,10,26,10]);
  bytes[510_000]=154;
  const upload=await request('/api/photo/'+day,{method:'POST',cookie,body:bytes,upload:true});
  assert.equal(upload.status,201);
  const path='/api/photo/'+(await upload.json()).id;
  assert.equal((await request(path)).status,401);
  assert.deepEqual(new Uint8Array(await (await request(path,{cookie})).arrayBuffer()),bytes);
  assert.equal((await request(path,{method:'DELETE',cookie})).status,200);
  assert.equal((await request(path,{cookie})).status,404);
  assert.equal((await (await request('/api/storage',{cookie})).json()).bytes,0);
});

test('calendar validation and runtime password verification',async()=>{
  assert.equal(validDay('2028-02-29'),true);
  assert.equal(validDay('2026-02-29'),false);
  assert.equal(await matches(pass,fixture),true);
  assert.equal(await matches('wrong',fixture),false);
});

test('password login, private API, rate limiting, cross-origin checks and session revocation',async()=>{
  const {request,login}=setup();
  const page=await request('/');
  assert.equal(page.status,200);
  assert.match(await page.text(),/Enter the Archive/);
  assert.equal((await request('/api/entries')).status,401);
  assert.equal((await login('wrong')).response.status,401);
  const {response,cookie}=await login();
  assert.equal(response.status,200);
  assert.match(response.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict; Max-Age=2592000/);
  assert.equal((await request('/api/search',{method:'POST',body:{query:'all'},cookie,source:'https://other.example.test'})).status,403);
  await request('/api/logout',{method:'POST',body:{},cookie});
  assert.equal((await request('/api/entries',{cookie})).status,401);
  for(let i=0;i<8;i++)assert.equal((await login('wrong',{ip:'192.0.2.2'})).response.status,401);
  assert.equal((await login(pass,{ip:'192.0.2.2'})).response.status,429);
});

test('date uniqueness, cross-session persistence, full text search, conflicts, bin and private images',async()=>{
  const {request,login}=setup();
  const a=(await login()).cookie,b=(await login()).cookie;
  const date='/api/entries/2026-12-16';
  const saved=await request(date,{method:'PUT',cookie:a,body:{title:'Start',html:'<p>Year one</p>',plain:'Year one',tags:['notes'],revision:0}});
  assert.equal(saved.status,200);
  assert.equal((await request(date,{method:'PUT',cookie:b,body:{title:'Stale',revision:0}})).status,409);
  assert.equal((await (await request(date,{cookie:b})).json()).entry.html,'<p>Year one</p>');
  assert.deepEqual((await (await request('/api/search',{method:'POST',cookie:b,body:{query:'year one'}})).json()).days,['2026-12-16']);
  const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,1,2,3]);
  const image=await request('/api/photo/2026-12-16',{method:'POST',cookie:a,body:bytes,upload:true});
  assert.equal(image.status,201);
  const path='/api/photo/'+(await image.json()).id;
  assert.equal((await request(path)).status,401);
  assert.equal((await request(path,{cookie:b})).headers.get('Content-Type'),'image/png');
  assert.equal((await request(date,{method:'PATCH',cookie:a,body:{action:'trash',revision:1}})).status,200);
  assert.ok((await (await request(date,{cookie:b})).json()).entry.deleted);
  assert.equal((await request(date,{method:'PATCH',cookie:b,body:{action:'restore',revision:2}})).status,200);
  assert.equal((await (await request(date,{cookie:b})).json()).entry.deleted,null);
});

test('password rotation expires other devices and removes the public clue',async()=>{
  const {request,login}=setup();
  const a=(await login()).cookie,b=(await login()).cookie;
  await request('/api/settings',{method:'POST',cookie:a,body:{hint:true}});
  assert.equal((await (await request('/api/session')).json()).hint,true);
  assert.equal((await request('/api/password',{method:'POST',cookie:a,body:{current:pass,next:'new-test-password-only'}})).status,200);
  assert.equal((await request('/api/entries',{cookie:b})).status,401);
  assert.equal((await login()).response.status,401);
  assert.equal((await login('new-test-password-only')).response.status,200);
  assert.equal((await (await request('/api/session')).json()).hint,false);
});
