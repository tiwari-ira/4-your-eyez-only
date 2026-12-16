import { createServer } from 'node:http';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { localDatabase } from './local-bindings.mjs';
import worker from '../dist/server/index.js';

const port=4173;
const origin='http://localhost:'+port;
const state=resolve('.diary-local');
await mkdir(resolve(state,'photos'),{recursive:true});
const filename=key=>resolve(state,'photos',key);
async function initialVerifier() {
  if (process.env.DIARY_INITIAL_VERIFIER) return process.env.DIARY_INITIAL_VERIFIER;
  const path=resolve(state,'initial-verifier');
  try { return await readFile(path,'utf8'); }
  catch(error) { if(error.code!=='ENOENT') throw error; }
  if (!process.stdin.isTTY) throw new Error('Run from an interactive terminal to create a local diary password.');
  const password=await new Promise((accept,reject)=>{
    process.stdout.write('Choose a password for this local diary (typing is hidden): ');
    process.stdin.setRawMode(true);
    process.stdin.setEncoding('utf8');
    let value='';
    function receive(input){
      for(const character of input){
        if(character==='\u0003'||character==='\r'||character==='\n'){
          process.stdin.off('data',receive);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');
          if(character==='\u0003'||!value)reject(new Error('No password was chosen.'));else accept(value);
          return;
        }
        if(character==='\b'||character==='\x7f')value=value.slice(0,-1);else value+=character;
      }
    }
    process.stdin.on('data',receive);
  });
  const salt=randomBytes(24).toString('hex');
  const verifier=salt+'.'+pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
  await writeFile(path,verifier,{flag:'wx',mode:0o600});
  return verifier;
}
const env={
  DIARY_INITIAL_VERIFIER:await initialVerifier(),
  DB:localDatabase(resolve(state,'archive.sqlite')),
  BUCKET:{
    put:(key,data)=>writeFile(filename(key),data),
    get:async key=>{try{return {body:await readFile(filename(key))};}catch(error){if(error.code==='ENOENT')return null;throw error;}},
    delete:async key=>{try{await unlink(filename(key));}catch(error){if(error.code!=='ENOENT')throw error;}}
  }
};
const server=createServer(async(req,res)=>{
  try {
    const method=req.method;
    const options={method,headers:req.headers};
    if(!['GET','HEAD'].includes(method))Object.assign(options,{body:Readable.toWeb(req),duplex:'half'});
    const result=await worker.fetch(new Request(origin+req.url,options),env);
    res.writeHead(result.status,Object.fromEntries(result.headers));
    if(result.body)Readable.fromWeb(result.body).pipe(res);else res.end();
  } catch { res.writeHead(500);res.end('Local preview request failed.'); }
});
server.listen(port,'localhost',()=>console.log('Local diary preview: '+origin));
