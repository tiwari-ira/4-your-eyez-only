'use strict';
const $ = (query, root=document) => root.querySelector(query);
const view=$('#view'), login=$('#login'), loginStatus=$('#login-status');
const state={entries:[],screen:'home',editor:null,mode:'',calendar:new Date(),navigation:0};
const themes={falloff:'The Fall-Off',forest:'2014 Forest Hills Drive',eyez:'4 Your Eyez Only',kod:'KOD'};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const dayKey=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>dayKey(new Date());
const label=key=>new Date(key+'T12:00:00').toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'});
const clock=d=>new Date(d).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
const option=(value,text,selected)=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(text)+'</option>';
const unique=items=>[...new Set(items.filter(Boolean))].sort();
const words=text=>text.trim().split(/\s+/).filter(Boolean).length;
const getPref=key=>{try{return localStorage.getItem('diary-'+key);}catch{return null;}};
const setPref=(key,value)=>{try{localStorage.setItem('diary-'+key,value);}catch{}};
function theme(name){
  document.documentElement.dataset.theme=Object.hasOwn(themes,name)?name:'falloff';
  setPref('theme',document.documentElement.dataset.theme);
}
theme(getPref('theme'));
async function api(path,method='GET',body,headers){
  const response=await fetch('/api/'+path,{method,cache:'no-store',
    headers:headers || (body?{'Content-Type':'application/json'}:{}),body:body && (headers?body:JSON.stringify(body))});
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error(data.message),{status:response.status,data});
  return data;
}
function liquidIntroPalette(){
  const stops=[[0,6,5,6],[.22,26,14,17],[.45,79,24,26],[.65,143,43,29],[.82,211,102,54],[1,244,194,128]];
  const colors=new Uint8Array(256*3);
  let segment=0;
  for(let i=0;i<256;i++){
    const value=i/255;
    if(value>stops[segment+1][0])segment++;
    const [from,r,g,b]=stops[segment], [to,endR,endG,endB]=stops[segment+1];
    const mix=(value-from)/(to-from);
    colors.set([r+(endR-r)*mix,g+(endG-g)*mix,b+(endB-b)*mix],i*3);
  }
  return colors;
}
function intro(replay=false){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  if(reduced.matches)return;
  const key='diary-liquid-intro';
  try{if(!replay&&sessionStorage.getItem(key))return;}catch{}
  const scene=$('#intro'), canvas=$('#intro-liquid'), skip=$('#skip');
  const context=canvas.getContext('2d',{alpha:false});
  if(!context)return;
  try{sessionStorage.setItem(key,'1');}catch{}
  const colors=liquidIntroPalette();
  const start=performance.now();
  const pointer={x:.24,y:.48};
  let target, frame, lastPaint=-Infinity, pixels, closing=false;
  scene.classList.remove('intro-leaving');
  for(const property of ['--reveal-x','--reveal-y','--reveal-radius'])scene.style.removeProperty(property);
  scene.hidden=false;
  login.inert=true;
  if(replay)skip.focus({preventScroll:true});
  function resize(){
    const scale=160/Math.max(scene.clientWidth,scene.clientHeight,1);
    canvas.width=Math.max(1,Math.round(scene.clientWidth*scale));
    canvas.height=Math.max(1,Math.round(scene.clientHeight*scale));
    pixels=context.createImageData(canvas.width,canvas.height);
  }
  function point(event){
    target={x:event.clientX/Math.max(scene.clientWidth,1),y:event.clientY/Math.max(scene.clientHeight,1)};
  }
  function finish(){
    if(closing)return;
    closing=true;
    cancelAnimationFrame(frame);
    scene.removeEventListener('pointermove',point);
    scene.removeEventListener('pointerdown',point);
    window.removeEventListener('resize',resize);
    document.removeEventListener('keydown',keyDown);
    reduced.removeEventListener('change',reduceMotion);
    scene.classList.add('intro-leaving');
    window.setTimeout(()=>{
      scene.hidden=true;
      login.inert=false;
      if(document.activeElement===skip)$('#password').focus();
    },reduced.matches?0:420);
  }
  function keyDown(event){if(event.key==='Escape')finish();}
  function reduceMotion(){if(reduced.matches)finish();}
  function paint(time){
    const {width,height,data}=pixels;
    const aspect=width/height;
    for(let y=0;y<height;y++){
      const v=y/height, dy=(v-pointer.y)/Math.max(1,aspect);
      const drift=2.2*Math.sin(v*5.5+time*.51);
      for(let x=0;x<width;x++){
        const u=x/width, dx=(u-pointer.x)*Math.min(aspect,1);
        const distance=dx*dx+dy*dy;
        const light=1/(1+distance*12);
        const flow=Math.sin(u*12+v*5+drift+time*.47+light*2.2);
        const cross=Math.sin(u*5.5-v*10+flow*2.5-time*.6);
        const fold=1-Math.abs(flow);
        const tone=Math.min(1,Math.max(0,.1+light*.32+(fold*fold*.5+cross*.17)*(.32+light*.75)));
        const color=Math.round(tone*255)*3, index=(y*width+x)*4;
        data[index]=colors[color];
        data[index+1]=colors[color+1];
        data[index+2]=colors[color+2];
        data[index+3]=255;
      }
    }
    context.putImageData(pixels,0,0);
  }
  function draw(now){
    const elapsed=now-start;
    const duration=target?8200:6200;
    if(elapsed>=duration){finish();return;}
    const time=elapsed/1000;
    const goal=target||{x:.49-.27*Math.cos(time*.82),y:.49+.15*Math.sin(time*1.26)};
    pointer.x+=(goal.x-pointer.x)*.13;
    pointer.y+=(goal.y-pointer.y)*.13;
    const reach=Math.max(0,(elapsed-(target?3850:2450))/duration);
    scene.style.setProperty('--reveal-x',pointer.x*100+'%');
    scene.style.setProperty('--reveal-y',pointer.y*100+'%');
    scene.style.setProperty('--reveal-radius',Math.min(170,10+reach*320)+'vmax');
    if(now-lastPaint>=30){paint(time);lastPaint=now;}
    frame=requestAnimationFrame(draw);
  }
  scene.addEventListener('pointermove',point);
  scene.addEventListener('pointerdown',point);
  window.addEventListener('resize',resize);
  document.addEventListener('keydown',keyDown);
  reduced.addEventListener('change',reduceMotion);
  skip.onclick=finish;
  resize();
  frame=requestAnimationFrame(draw);
  return true;
}
function locked(message=''){
  state.editor=null;view.hidden=true;view.replaceChildren();$('#header').hidden=true;$('#loading').hidden=true;
  login.hidden=false;loginStatus.textContent=message;$('#password').value='';
}
async function refresh(){state.entries=(await api('entries')).entries;}
async function boot(animate){
  try{
    const session=await api('session');
    $('#hint').hidden=!session.hint;
    if(!session.authenticated){locked();if(animate)intro();return;}
    await refresh();
    login.hidden=true;$('#loading').hidden=true;view.hidden=false;$('#header').hidden=false;
    await go('home');
  }catch{locked('The archive is temporarily unavailable. Try again shortly.');}
}
$('#show-password').onclick=event=>{
  const field=$('#password'), show=field.type==='password';
  field.type=show?'text':'password';event.currentTarget.textContent=show?'Hide':'Show';
  event.currentTarget.setAttribute('aria-pressed',show);
};
$('#login-form').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget, submit=$('button[type=submit]',form);submit.disabled=true;loginStatus.textContent='Unlocking…';
  try{await api('login','POST',{password:$('#password').value,remember:form.elements.remember.checked});await boot(false);}
  catch(error){loginStatus.textContent=error.message;}
  finally{submit.disabled=false;}
};
async function signOut(button,status){
  if(state.signingOut)return;
  state.signingOut=true;
  button.disabled=true;
  view.inert=true;
  status.textContent='';
  try{
    if(state.editor&&!await flush(state.editor)){
      status.textContent='Resolve the save issue before logging out.';
      return;
    }
    try{await api('logout','POST',{});}
    catch(error){if(error.status!==401)throw error;}
    state.navigation++;
    state.entries=[];
    locked('Logged out.');
    if(!intro(true))$('#password').focus();
  }catch(error){status.textContent=error.message;}
  finally{
    view.inert=false;
    button.disabled=false;
    state.signingOut=false;
  }
}
$('#header-logout').onclick=event=>void signOut(event.currentTarget,$('#header-logout-status'));
const active=()=>state.entries.filter(entry=>!entry.deleted);
function streaks(entries){
  const dates=new Set(entries.map(e=>e.day));
  const offset=(key,by)=>{const d=new Date(key+'T12:00:00');d.setDate(d.getDate()+by);return dayKey(d);};
  let cursor=dates.has(today())?today():offset(today(),-1),current=0,longest=0,run=0,previous='';
  while(dates.has(cursor)){current++;cursor=offset(cursor,-1);}
  for(const day of [...dates].sort()){run=previous&&offset(previous,1)===day?run+1:1;longest=Math.max(run,longest);previous=day;}
  return {current,longest};
}
function metrics(values){
  return '<div class="metrics">'+values.map(([name,value])=>'<div><strong>'+esc(value)+'</strong><span class="quiet">'+esc(name)+'</span></div>').join('')+'</div>';
}
async function go(screen,day){
  if(state.signingOut)return;
  const request=++state.navigation;
  if(state.editor&&!await flush(state.editor))return;
  if(request!==state.navigation)return;
  if(state.editor?.changed){
    try{await refresh();}catch(error){notice(state.editor,error.message);return;}
  }
  if(request!==state.navigation)return;
  state.editor=null;state.screen=screen;
  document.querySelectorAll('nav button').forEach(button=>{
    if(button.dataset.view===screen)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  });
  window.scrollTo(0,0);
  if(screen==='editor'){
    view.innerHTML='<p class="loading">Opening entry…</p>';
    try{const data=await api('entries/'+day);if(request===state.navigation)editor(day,data);}
    catch(error){if(request===state.navigation)view.textContent=error.message;}
  }else if(screen==='archive')archive();
  else if(screen==='stats')stats();
  else if(screen==='settings')settings();
  else home();
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-view]');
  if(button)void go(button.dataset.view,button.dataset.day);
});
function home(){
  const entries=active(),time=new Date(),hour=time.getHours(),greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
  view.innerHTML='<section class="home-frame"><div class="record-art" aria-hidden="true"><div class="record-disc"><div class="record-glint"></div></div></div><p class="eyebrow">'+
    esc(label(today()))+' / '+esc(clock(time))+'</p><h1>'+greeting+', Ira.</h1><p class="quiet">Some things are meant to be written, not spoken.</p>'+
    '<button class="primary" data-view="editor" data-day="'+today()+'">'+(entries.some(e=>e.day===today())?'Open Today’s Chapter':'Write Today’s Chapter')+
    '</button></section>'+metrics([['Entries',entries.length],['Current streak',streaks(entries).current+' days']]);
}
function calendar(area,entries,selected,interactive){
  const year=selected.getFullYear(),month=selected.getMonth(),first=new Date(year,month,1), days=new Set(entries.map(e=>e.day));
  const title=first.toLocaleDateString(undefined,{year:'numeric',month:'long'});
  const cells=Array.from({length:new Date(year,month+1,0).getDate()},(_,i)=>{
    const key=dayKey(new Date(year,month,i+1)), cls=(days.has(key)?'written ':'')+(key===today()?'selected':'');
    return interactive?'<button class="'+cls+'" aria-label="'+esc(label(key)+(days.has(key)?', entry saved':''))+'" data-view="editor" data-day="'+key+'">'+(i+1)+'</button>':
      '<span class="'+cls+'">'+(i+1)+'</span>';
  });
  area.innerHTML='<div class="cal-head"><button data-shift="-1" aria-label="Previous month">‹</button><strong>'+esc(title)+
    '</strong><button data-shift="1" aria-label="Next month">›</button></div><div class="cal-grid">'+
    ['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=>'<span class="weekday">'+d+'</span>').join('')+'<span></span>'.repeat(first.getDay())+cells.join('')+'</div>';
  area.querySelectorAll('[data-shift]').forEach(button=>button.onclick=()=>{
    const shift=button.dataset.shift,next=new Date(year,month+Number(shift),1);
    if(interactive)state.calendar=next;
    calendar(area,entries,next,interactive);$('[data-shift="'+shift+'"]',area).focus();
  });
}
function archive(){
  const entries=active();
  view.innerHTML='<p class="eyebrow">THE TRACKLIST</p><h1>The Archive</h1><div class="filters"><input type="search" id="query" aria-label="Search entries" placeholder="Search entries">'+
    '<select aria-label="Year" id="year">'+option('','All years')+unique(entries.map(e=>e.day.slice(0,4))).reverse().map(y=>option(y,y)).join('')+'</select>'+
    '<select aria-label="Month" id="month">'+option('','All months')+Array.from({length:12},(_,i)=>option(pad(i+1),new Date(2000,i,1).toLocaleDateString(undefined,{month:'long'}))).join('')+'</select>'+
    '<select aria-label="Mood" id="mood-filter">'+option('','All moods')+unique(entries.map(e=>e.mood)).map(x=>option(x,x)).join('')+'</select>'+
    '<select aria-label="Tag" id="tag">'+option('','All tags')+unique(entries.flatMap(e=>e.tags)).map(x=>option(x,x)).join('')+'</select>'+
    '<select aria-label="Sort" id="sort">'+option('new','Newest first')+option('old','Oldest first')+'</select>'+
    '<select aria-label="Archive view" id="mode">'+option('','All entries',state.mode)+option('favorites','Bookmarks',state.mode)+
    option('on-this-day','On This Day',state.mode)+option('trash','Recently deleted',state.mode)+'</select></div>'+
    '<div class="archive-grid"><div id="tracks" aria-live="polite"></div><section class="calendar" aria-label="Entry calendar"></section></div>';
  const tracks=$('#tracks'), lookup=new Map(), perYear=new Map();
  for(const entry of entries){const year=entry.day.slice(0,4),n=(perYear.get(year)||0)+1;perYear.set(year,n);lookup.set(entry.day,String(n).padStart(3,'0'));}
  let search=0,debounce;
  async function showTracks(){
    if(!tracks.isConnected)return;
    const request=++search,mode=$('#mode').value,year=$('#year').value,month=$('#month').value,mood=$('#mood-filter').value,tag=$('#tag').value;
    const sort=$('#sort').value,query=$('#query').value.trim();
    state.mode=mode;
    let chosen=(mode==='trash'?state.entries.filter(e=>e.deleted):entries).filter(e=>
      (!year||e.day.startsWith(year))&&(!month||e.day.slice(5,7)===month)&&(!mood||e.mood===mood)&&(!tag||e.tags.includes(tag))&&
      (mode!=='favorites'||e.favorite)&&(mode!=='on-this-day'||(e.day<today()&&e.day.slice(5)===today().slice(5))));
    if(query&&mode!=='trash'){
      try{const found=new Set((await api('search','POST',{query})).days);chosen=chosen.filter(e=>found.has(e.day));}
      catch(error){if(request===search&&tracks.isConnected)tracks.textContent=error.message;return;}
    }else if(query)chosen=chosen.filter(e=>(e.title+' '+e.excerpt).toLowerCase().includes(query.toLowerCase()));
    if(request!==search||!tracks.isConnected)return;
    if(sort==='new')chosen.reverse();
    tracks.innerHTML=chosen.length?chosen.map(e=>'<button class="track" data-view="editor" data-day="'+e.day+'"><span>'+
      (e.deleted?'IN BIN':'TRACK '+lookup.get(e.day))+'</span><span><strong>'+esc(e.title||'Untitled track')+'</strong><small>'+esc(label(e.day)+
      (e.mood?' · '+e.mood:'')+(e.favorite?' · Bookmarked':''))+'</small><small>'+esc(e.excerpt)+'</small></span></button>').join(''):
      '<p class="empty">'+(state.entries.length?'No matching entries.':'Your first entry will appear here.')+'</p>';
  }
  view.querySelectorAll('.filters select').forEach(select=>select.onchange=showTracks);
  $('#query').oninput=()=>{clearTimeout(debounce);debounce=setTimeout(showTracks,260);};
  calendar($('.calendar'),entries,state.calendar,true);void showTracks();
}
function stats(){
  const entries=active(),s=streaks(entries);
  const frequencies=list=>Object.entries(list.filter(Boolean).reduce((a,v)=>{a[v]=(a[v]||0)+1;return a;},Object.create(null))).sort((a,b)=>b[1]-a[1]);
  const peak=frequencies(entries.map(e=>e.day.slice(0,7)))[0];
  const month=peak?new Date(peak[0]+'-01T12:00:00').toLocaleDateString(undefined,{month:'long',year:'numeric'}):'—';
  const list=(title,data)=>'<section><h3>'+title+'</h3>'+(data.length?'<ul>'+data.slice(0,8).map(([x,n])=>'<li>'+esc(x)+' · '+n+'</li>').join('')+
    '</ul>':'<p class="quiet">No entries yet.</p>')+'</section>';
  view.innerHTML='<h1>The Discography</h1>'+metrics([['Entries',entries.length],['Words',entries.reduce((total,e)=>total+e.words,0).toLocaleString()],
    ['Current streak',s.current+' days'],['Longest streak',s.longest+' days'],['Most active month',month]])+
    '<div class="archive-grid"><div class="library-lists">'+list('Moods',frequencies(entries.map(e=>e.mood)))+list('Tags',frequencies(entries.flatMap(e=>e.tags)))+
    list('Songs',frequencies(entries.map(e=>e.song)))+'</div><section class="calendar" aria-label="Writing activity"></section></div>';
  calendar($('.calendar'),entries,new Date(),false);
}

function cleanHtml(html){
  const parsed=new DOMParser().parseFromString(String(html||''),'text/html');
  const permit=new Set(['P','DIV','BR','B','STRONG','I','EM','U','S','STRIKE','DEL','H1','H2','H3','BLOCKQUOTE','UL','OL','LI']);
  const exclude=new Set(['SCRIPT','STYLE','SVG','MATH','IFRAME','OBJECT','TEMPLATE','NOSCRIPT']);
  const result=document.createElement('div');
  function copy(node,parent){
    if(node.nodeType===Node.TEXT_NODE){parent.append(node.textContent);return;}
    if(node.nodeType!==Node.ELEMENT_NODE||exclude.has(node.tagName))return;
    if(permit.has(node.tagName)){const tag=document.createElement(node.tagName.toLowerCase());parent.append(tag);parent=tag;}
    for(const child of node.childNodes)copy(child,parent);
  }
  for(const child of parsed.body.childNodes)copy(child,result);
  return result.innerHTML;
}
function snapshot(e){
  return {title:$('#entry-title').value,html:cleanHtml($('#writing').innerHTML),plain:$('#writing').innerText.replace(/\s+/g,' ').trim(),
    mood:$('#mood').value,song:$('#song').value,tags:unique($('#tags').value.split(',').map(tag=>tag.trim())),favorite:e.favorite,revision:e.revision};
}
function notice(e,message,saving=false){
  if(state.editor!==e)return;
  const line=$('.save-state');line.dataset.state=saving?'saving':'';line.replaceChildren();
  if(saving)line.append(Object.assign(document.createElement('span'),{className:'mini-record'}),' ');
  line.append(message);
}
function dirty(e){
  e.dirty=true;clearTimeout(e.timer);
  if(!e.conflict)e.timer=setTimeout(()=>void save(e),1400);
}
async function save(e){
  if(e.pending)return e.pending;
  if(!e.dirty)return true;
  if(e.conflict)return false;
  const payload=snapshot(e);
  if(payload.html.length>210000||payload.plain.length>170000){
    notice(e,'This entry is over the size limit. Shorten it or download your draft.');return false;
  }
  e.dirty=false;notice(e,'Saving…',true);
  e.pending=(async()=>{
    try{
      const result=await api('entries/'+e.day,'PUT',payload);
      e.revision=result.revision;e.changed=true;notice(e,'Saved at '+clock(result.modified));
      if(e.dirty)e.timer=setTimeout(()=>void save(e),1400);
      return true;
    }catch(error){
      e.dirty=true;
      if(error.status===409){e.conflict=error.data.entry||{};conflict(e);}
      else{
        notice(e,error.status===401?'Session expired. Keep this page open and sign in in another tab.':
          navigator.onLine?error.message:'Offline. Keep this page open until it reconnects.');
        if(!error.status||error.status>=500)e.timer=setTimeout(()=>void save(e),6000);
      }
      return false;
    }finally{e.pending=null;}
  })();
  return e.pending;
}
async function flush(e){
  clearTimeout(e.timer);
  if(e.pending&&!await e.pending)return false;
  clearTimeout(e.timer);
  while(e.dirty)if(!await save(e))return false;
  return true;
}
function conflict(e){
  notice(e,'This entry changed on another device.');
  const line=$('.save-state');
  const actions=[
    ['Download draft',()=>download(e.day+'-draft.md',asMarkdown({...snapshot(e),day:e.day}),'text/markdown')],
    ['Open newer version',()=>{if(confirm('Replace this draft with the saved version?')){state.editor=null;void go('editor',e.day);}}]
  ];
  if(e.conflict.revision&&!e.conflict.deleted)actions.push(['Keep my version',()=>{
    if(confirm('Replace the newer entry with the version in this window?')){e.revision=e.conflict.revision;e.conflict=null;void save(e);}
  }]);
  for(const [name,action] of actions){
    const button=Object.assign(document.createElement('button'),{textContent:name,className:'error-action',onclick:action});
    line.append(button);
  }
}
window.addEventListener('beforeunload',event=>{
  if(state.editor&&(state.editor.dirty||state.editor.pending)){event.preventDefault();event.returnValue='';}
});
window.addEventListener('online',()=>{if(state.editor?.dirty)void save(state.editor);});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.editor?.dirty)void save(state.editor);});
function editor(day,{entry,photos}){
  if(entry?.deleted){
    view.innerHTML='<p class="eyebrow">'+esc(label(day))+'</p><h1>'+esc(entry.title||'Untitled track')+
      '</h1><p class="quiet">This entry is in Recently Deleted.</p><div class="page-actions"><button data-view="archive">Back to archive</button>'+
      '<button class="primary" id="restore-entry">Restore entry</button></div><p class="status" role="status"></p>';
    $('#restore-entry').onclick=async()=>{
      try{await api('entries/'+day,'PATCH',{action:'restore',revision:entry.revision});await refresh();await go('editor',day);}
      catch(error){$('.status').textContent=error.message;}
    };
    return;
  }
  view.replaceChildren($('#editor-template').content.cloneNode(true));
  const e=state.editor={day,photos,revision:entry?.revision||0,favorite:!!entry?.favorite,dirty:false};
  const writing=$('#writing'),paper=$('.paper');
  $('.paper-date').textContent=label(day)+' / '+clock(entry?.created || Date.now());
  $('#entry-title').value=entry?.title||'';writing.innerHTML=cleanHtml(entry?.html);
  $('#mood').value=entry?.mood||'';$('#song').value=entry?.song||'';$('#tags').value=entry?.tags.join(', ')||'';
  function count(){const total=words(writing.innerText);$('.writing-count').textContent=total+' words · '+Math.ceil(total/220)+' min read';}
  function changed(){count();dirty(e);}
  function bookmark(){
    $('#favorite').textContent=e.favorite?'Bookmarked':'Bookmark';$('#favorite').setAttribute('aria-pressed',e.favorite);
  }
  function paperMode(){
    const dark=getPref('paper')==='dark';paper.classList.toggle('dark',dark);
    $('#dark-paper').setAttribute('aria-pressed',dark);$('#dark-paper').textContent=dark?'Light paper':'Dark paper';
  }
  count();bookmark();paperMode();renderPhotos(e);
  if(entry)notice(e,'Saved at '+clock(entry.modified));
  for(const field of ['#entry-title','#mood','#song','#tags','#writing'])$(field).oninput=changed;
  writing.addEventListener('paste',event=>{event.preventDefault();document.execCommand('insertText',false,event.clipboardData.getData('text/plain'));changed();});
  writing.addEventListener('drop',event=>event.preventDefault());
  view.querySelectorAll('[data-command]').forEach(button=>{
    button.onmousedown=event=>event.preventDefault();
    button.onclick=()=>{writing.focus();document.execCommand(button.dataset.command,false,button.dataset.value||null);changed();};
  });
  $('#title-idea').onclick=()=>{
    const field=$('#entry-title'),suggestion=writing.innerText.trim().split(/\s+/).slice(0,7).join(' ').replace(/[,.!?;:]+$/,'');
    if(suggestion&&(!field.value||confirm('Replace this entry’s title?'))){field.value=suggestion;changed();}
  };
  $('#favorite').onclick=()=>{e.favorite=!e.favorite;bookmark();changed();};
  $('#dark-paper').onclick=()=>{setPref('paper',paper.classList.contains('dark')?'light':'dark');paperMode();};
  $('#export-entry').onclick=()=>download(day+'.md',asMarkdown({...snapshot(e),day}),'text/markdown');
  $('#photos').onchange=async event=>{
    const field=event.currentTarget,files=[...field.files];field.disabled=true;
    try{
      if(!files.length)return;
      if(!e.revision)e.dirty=true;
      if(!await flush(e))return;
      for(const file of files){
        if(state.editor!==e)break;
        notice(e,'Uploading photo…',true);
        e.photos.push(await upload(day,await compress(file),file.name));
        if(state.editor===e)renderPhotos(e);
      }
      notice(e,'Photos saved');
    }catch(error){notice(e,error.message);}
    finally{field.disabled=false;field.value='';}
  };
  const trash=Object.assign(document.createElement('button'),{textContent:'Delete entry'});
  trash.onclick=async()=>{
    if(!e.revision&&!e.dirty){await go('archive');return;}
    if(!confirm('Move this entry to Recently Deleted?')||!await flush(e))return;
    try{await api('entries/'+day,'PATCH',{action:'trash',revision:e.revision});state.editor=null;await refresh();await go('archive');}
    catch(error){notice(e,error.message);}
  };
  $('.editor-actions').append(trash);
}
function decodeName(name){try{return decodeURIComponent(name);}catch{return name;}}
function renderPhotos(e){
  const area=$('.photos');area.replaceChildren();
  for(const photo of e.photos){
    const image=Object.assign(document.createElement('img'),{src:'/api/photo/'+photo.id,alt:decodeName(photo.name),loading:'lazy'});
    const remove=Object.assign(document.createElement('button'),{textContent:'Remove photo'});
    remove.onclick=async()=>{
      if(!confirm('Permanently remove this photo?'))return;
      try{await api('photo/'+photo.id,'DELETE');e.photos=e.photos.filter(p=>p.id!==photo.id);if(state.editor===e)renderPhotos(e);}
      catch(error){notice(e,error.message);}
    };
    const figure=document.createElement('figure');figure.append(image,remove);area.append(figure);
  }
}
async function compress(file){
  const bitmap=await createImageBitmap(file);
  try{
    const ratio=Math.min(1,1600/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.83));
    if(!blob)throw new Error('This photo could not be compressed.');
    return blob;
  }finally{bitmap.close();}
}
function upload(day,blob,name){
  return api('photo/'+day,'POST',blob,{'Content-Type':blob.type,'X-Photo-Name':encodeURIComponent(name).slice(0,155)});
}
function download(filename,content,type='application/json'){
  const url=URL.createObjectURL(new Blob([content],{type}));
  const link=Object.assign(document.createElement('a'),{href:url,download:filename});
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function serialize(html,markdown=true){
  const parsed=new DOMParser().parseFromString(cleanHtml(html),'text/html');
  function render(node,index=0,ordered=false){
    if(node.nodeType===Node.TEXT_NODE)return node.textContent;
    if(node.nodeType!==Node.ELEMENT_NODE)return '';
    const tag=node.tagName,text=[...node.childNodes].map((child,i)=>render(child,i,tag==='OL')).join('');
    if(tag==='BR')return '\n';
    if(/^H[1-3]$/.test(tag))return (markdown?'#'.repeat(Number(tag[1])+1)+' ':'')+text+'\n\n';
    if(tag==='LI')return (ordered?(index+1)+'. ':'- ')+text+'\n';
    if(['UL','OL','DIV','P'].includes(tag))return text+'\n\n';
    if(!markdown)return text;
    if(['B','STRONG'].includes(tag))return '**'+text+'**';
    if(['I','EM'].includes(tag))return '*'+text+'*';
    if(['S','DEL','STRIKE'].includes(tag))return '~~'+text+'~~';
    if(tag==='BLOCKQUOTE')return text.trim().split('\n').map(line=>'> '+line).join('\n')+'\n\n';
    return text;
  }
  return [...parsed.body.childNodes].map(node=>render(node)).join('').trim();
}
function asMarkdown(entry,markdown=true){
  const info=[entry.mood&&'Mood: '+entry.mood,entry.song&&'Song: '+entry.song,entry.tags?.length&&'Tags: '+entry.tags.join(', ')].filter(Boolean);
  return (markdown?'# ':'')+(entry.title||'Untitled track')+'\n\n'+entry.day+(entry.deleted?' (recently deleted)':'')+
    (info.length?'\n'+info.join('\n'):'')+'\n\n'+serialize(entry.html,markdown);
}

const photoData=blob=>new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
});
async function backup(format,status){
  const {entries}=await api('entries'), result=[];
  for(const [i,item] of entries.entries()){
    status('Preparing entry '+(i+1)+' of '+entries.length+'…');
    const {entry,photos}=await api('entries/'+item.day);
    if(!entry)continue;
    if(format==='json'){
      const images=[];
      for(const photo of photos){
        const response=await fetch('/api/photo/'+photo.id,{cache:'no-store'});
        if(!response.ok)throw new Error('A photo could not be retrieved. Try the backup again.');
        images.push({name:decodeName(photo.name),data:await photoData(await response.blob())});
      }
      result.push({...entry,images});
    }else result.push(entry);
  }
  const output=format==='json'?JSON.stringify({format:'4-your-eyez-only',version:1,entries:result}):
    result.map(entry=>asMarkdown(entry,format==='md')).join('\n\n––––––––––\n\n');
  download('4-your-eyez-only-'+today()+'.'+format,output,format==='json'?'application/json':'text/plain');
  status('Export ready.');
}
async function restore(file,status){
  const backup=JSON.parse(await file.text());
  if(backup?.format!=='4-your-eyez-only'||backup.version!==1||!Array.isArray(backup.entries))
    throw new Error('Choose a JSON backup from this diary.');
  const existing=new Set((await api('entries')).entries.map(e=>e.day));
  let restored=0,skipped=0,missingPhotos=0;
  for(const entry of backup.entries){
    if(!entry||!/^\d{4}-\d{2}-\d{2}$/.test(entry.day)||existing.has(entry.day)){skipped++;continue;}
    const html=cleanHtml(entry.html);
    status('Restoring '+entry.day+'…');
    let saved;
    try{saved=await api('entries/'+entry.day,'PUT',{...entry,html,plain:serialize(html,false).replace(/\s+/g,' ').trim(),revision:0});}
    catch(error){if(error.status===409||error.status===404){skipped++;continue;}throw error;}
    restored++;existing.add(entry.day);
    for(const photo of Array.isArray(entry.images)?entry.images:[]){
      try{
        if(typeof photo.data!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(photo.data))
          throw new Error('Invalid image');
        const [metadata,base64]=photo.data.split(',');
        const bytes=Uint8Array.from(atob(base64),character=>character.charCodeAt(0));
        await upload(entry.day,new Blob([bytes],{type:metadata.slice(5,-7)}),photo.name||'Journal photo');
      }catch{missingPhotos++;}
    }
    if(entry.deleted)await api('entries/'+entry.day,'PATCH',{action:'trash',revision:saved.revision});
  }
  await refresh();
  status('Restored '+restored+' · Skipped '+skipped+(missingPhotos?' · Photos unavailable: '+missingPhotos:''));
}
function settings(){
  view.innerHTML='<h1>Settings</h1><section class="setting"><h2>Album theme</h2><label>Theme<select id="theme">'+
    Object.entries(themes).map(([key,name])=>option(key,name,document.documentElement.dataset.theme)).join('')+'</select></label></section>'+
    '<section class="setting"><h2>Backup &amp; storage</h2><p class="quiet">JSON includes your photos and can be restored here. Existing dates are kept when restoring.</p>'+
    '<p class="quiet" id="usage">Checking photo storage…</p><div class="page-actions"><button data-export="json">Download JSON backup</button>'+
    '<button data-export="md">Export Markdown</button><button data-export="txt">Export plain text</button>'+
    '<label class="file-label">Restore JSON backup<input type="file" id="restore-backup" accept=".json,application/json"></label></div><p class="status" id="backup-status" role="status"></p></section>'+
    '<section class="setting"><h2>Archive password</h2><p class="quiet">Use a unique password before you share the link.</p>'+
    '<label class="check"><input type="checkbox" id="hint-toggle"> Show the password hint on the login page</label><p id="hint-status" class="status" role="status"></p>'+
    '<form id="change-password"><label>Current password<input type="password" name="current" autocomplete="current-password" required></label>'+
    '<label>New password<input type="password" name="next" autocomplete="new-password" required minlength="12" maxlength="256"></label>'+
    '<button class="primary" type="submit">Change password</button><p id="password-status" class="status" role="status"></p></form></section>'+
    '<section class="setting"><h2>Listening</h2><a href="https://open.spotify.com/artist/6l3HvQ5sa6mXTsMTB19rO5" target="_blank" rel="noopener noreferrer">J. Cole on Spotify</a></section>'+
    '<section class="setting"><button id="logout">Lock the archive</button><p id="logout-status" class="status" role="status"></p></section>';
  $('#theme').onchange=event=>theme(event.target.value);
  const hint=$('#hint-toggle'),usage=$('#usage');
  hint.disabled=true;
  void api('session').then(data=>{hint.checked=data.hint;hint.disabled=false;}).catch(()=>{});
  void api('storage').then(data=>{
    usage.textContent=(data.bytes/1e6).toFixed(1)+' MB of '+(data.limit/1e6)+' MB photo storage used.'+
      (data.bytes>=data.limit*.8?' Storage is nearly full. Download a backup before removing old photos.':'');
  }).catch(error=>{usage.textContent=error.message;});
  hint.onchange=async()=>{
    const feedback=$('#hint-status');
    if(hint.checked&&!confirm('Anyone who opens the link will see this clue. Show it on the login page?')){hint.checked=false;return;}
    try{await api('settings','POST',{hint:hint.checked});$('#hint').hidden=!hint.checked;feedback.textContent='Password hint updated.';}
    catch(error){hint.checked=!hint.checked;feedback.textContent=error.message;}
  };
  $('#change-password').onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget,button=$('button',form),feedback=$('#password-status');
    button.disabled=true;
    try{await api('password','POST',{current:form.elements.current.value,next:form.elements.next.value});form.reset();$('#hint').hidden=true;
      locked('Password updated. Enter your new password to unlock the archive.');}
    catch(error){feedback.textContent=error.message;}
    finally{button.disabled=false;}
  };
  $('#logout').onclick=event=>void signOut(event.currentTarget,$('#logout-status'));
  const feedback=$('#backup-status'),restoreInput=$('#restore-backup'),exporters=[...view.querySelectorAll('[data-export]')];
  const status=message=>{feedback.textContent=message;};
  async function transfer(task){
    restoreInput.disabled=true;exporters.forEach(button=>button.disabled=true);
    try{await task();}
    catch(error){status(error.message);}
    finally{restoreInput.disabled=false;exporters.forEach(button=>button.disabled=false);}
  }
  exporters.forEach(button=>button.onclick=()=>void transfer(()=>backup(button.dataset.export,status)));
  restoreInput.onchange=event=>{const file=event.target.files[0];event.target.value='';if(file)void transfer(()=>restore(file,status));};
}
void boot(true);
