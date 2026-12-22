'use strict';
const $=id=>document.getElementById(id);
const key='chronometrazh.v2',minute=60000;
const dayFmt=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'});
const hm=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
const pad=n=>String(n).padStart(2,'0');
const dayKey=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const ordered=rows=>[...rows].sort((a,b)=>a.at-b.at);
const fresh=()=>Math.floor(Date.now()/minute)*minute;
const label={good:'Полезное',bad:'Неполезное',none:'Без оценки'};

let state={version:2,starts:{},rows:[]},editing=null,mode='task',week=false,broken=false,afterStart=null;
const uid=()=>globalThis.crypto?.randomUUID?.()??'e'+Date.now()+Math.random();
const copy=s=>JSON.parse(JSON.stringify(s));
function span(ms){let n=Math.round(ms/minute),h=Math.floor(n/60),m=n%60;return (h?h+' ч':'')+(h&&m?' ':'')+(m||!h?m+' мин':'')}
function create(tag,txt,cls){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e}
function dateBounds(date,wholeWeek){const a=new Date(date+'T00:00');if(wholeWeek)a.setDate(a.getDate()-((a.getDay()+6)%7));const b=new Date(a);b.setDate(b.getDate()+(wholeWeek?7:1));return [+a,+b]}

const sortRows=list=>[...list].sort((a,b)=>a.start-b.start);
const clock=t=>pad(new Date(t).getHours())+':'+pad(new Date(t).getMinutes());
const parse=(date,time)=>{const d=new Date(date+'T'+time);return Number.isFinite(+d)&&dayKey(d)===date&&clock(+d)===time?+d:NaN};
const within=(t,date)=>t>=dateBounds(date,false)[0]&&t<dateBounds(date,false)[1];
function validate(data){
 if(!data||!Array.isArray(data.rows)||data.rows.length>20000)throw Error('Неверная копия журнала.');
 if(data.version===1){
  const old=ordered(data.rows),starts={},rows=[];
  for(let i=0;i<old.length;i++){const r=old[i];if(!r||!Number.isSafeInteger(r.at)||r.at%minute||r.at<0||r.at>fresh()||!['task','end'].includes(r.kind)||(i&&old[i-1].at===r.at))throw Error('Неверная старая копия.');
   if(r.kind==='task'){const date=dayKey(new Date(r.at));starts[date]??=r.at;rows.push({id:r.id,title:r.title,rating:r.rating,kind:'task',start:r.at,end:old[i+1]?.at??null})}
  }
  return validate({version:2,starts,rows});
 }
 if(data.version!==2||!data.starts||typeof data.starts!=='object'||Array.isArray(data.starts))throw Error('Неизвестный формат копии.');
 const starts={},ids=new Set();
 for(const [d,t] of Object.entries(data.starts)){if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isSafeInteger(t)||t%minute||t<0||t>fresh()||dayKey(new Date(t))!==d)throw Error('Неверное начало дня.');starts[d]=t}
 const rows=sortRows(data.rows.map(r=>{
  if(!r||typeof r.id!=='string'||r.id.length>80||ids.has(r.id)||typeof r.title!=='string'||!r.title.trim()||r.title.length>160||!Object.hasOwn(label,r.rating)||!['task','pause'].includes(r.kind)||!Number.isSafeInteger(r.start)||r.start%minute||r.start<0||(r.end!==null&&(!Number.isSafeInteger(r.end)||r.end%minute||r.end<=r.start||(r.kind==='pause'&&r.end>r.start+1440*minute))))throw Error('Неверная запись в журнале.');
  ids.add(r.id);return {id:r.id,title:r.title,rating:r.rating,kind:r.kind,start:r.start,end:r.end};
 }));
 for(let i=1;i<rows.length;i++)if(rows[i-1].end===null||rows[i].start<rows[i-1].end)throw Error('Записи пересекаются.');
 return {version:2,starts,rows};
}
function feedback(s){$('feedback').textContent=s}
try{const raw=localStorage.getItem(key);if(raw)state=validate(JSON.parse(raw));else{const old=localStorage.getItem('chronometrazh.v1');if(old){state=validate(JSON.parse(old));localStorage.setItem(key,JSON.stringify(state))}}}catch(_){broken=true;feedback('Не удалось открыть журнал. Старые данные не удалены.')}
function save(next,replace=false){
 if(broken&&!replace){feedback('Сначала восстанови журнал из копии.');return false}
 try{next=validate(next);localStorage.setItem(key,JSON.stringify(next));state=next;broken=false;feedback('');render();globalThis.taktChanged?.();return true}catch(e){feedback(e.message||'Не удалось сохранить.');return false}
}
addEventListener('storage',e=>{if(e.key!==key||!e.newValue)return;try{state=validate(JSON.parse(e.newValue));broken=false;render()}catch(_){}});
function stats(rows,a,b,now=fresh()){const total={good:0,bad:0,none:0};for(const r of rows)if(r.end!==null&&r.end<=now)total[r.rating]+=Math.max(0,Math.min(r.end,b)-Math.max(r.start,a));return total}
const date=()=>$('date').value;
function dayRows(d){const [a,b]=dateBounds(d,false);return state.rows.filter(r=>r.start<b&&(r.end===null?r.start>=a:r.end>a))}
function latest(d){const [a,b]=dateBounds(d,false);return state.rows.filter(r=>r.start<b&&(r.end===null?r.start>=a:r.end>a)).at(-1)}
function baseline(d){const last=latest(d);if(last){if(last.end===null)return null;return Math.min(last.end,dateBounds(d,false)[1])}return state.starts[d]??null}
function render(){
 const d=date(), [a,b]=dateBounds(d,false),list=$('entries');list.replaceChildren();
 const start=state.starts[d]??(dayRows(d).length?Math.max(a,dayRows(d)[0].start):null);
 $('day-start-text').textContent=start===null?'Сначала укажи начало дня':'Начало дня: '+hm.format(start);
 $('set-start').textContent=start===null?'Начать день':'Изменить';
 const tasks=dayRows(d);
 if(!tasks.length)list.append(create('p','Записей пока нет.','empty'));
 for(const r of tasks){
  const el=create('article',undefined,'entry'+(r.kind==='pause'?' pause':'')),from=Math.max(a,r.start),to=r.end===null?null:Math.min(b,r.end),time=create('time',hm.format(from)+(to===null?'':(' – '+(to===b?'24:00':hm.format(to)))));
  const info=create('div');info.append(create('strong',r.title),create('small',to===null?'Старая незавершённая запись':span(to-from)+(r.end>fresh()?' · '+(r.start>fresh()?'запланировано':'в процессе'):'')));
  const actions=create('div',undefined,'entry-actions');const rating=create('select');rating.setAttribute('aria-label','Оценка: '+r.title);
  for(const [k,v] of Object.entries(label)){const o=create('option',v);o.value=k;rating.append(o)} rating.value=r.rating;
  rating.onchange=()=>{const n=copy(state);n.rows.find(x=>x.id===r.id).rating=rating.value;if(!save(n))rating.value=r.rating};
  const edit=create('button',r.end===null?'Завершить':'Изменить','ghost');edit.onclick=()=>openForm(r.kind,r);actions.append(rating,edit);el.append(time,info,actions);list.append(el);
 }
 chart();
 if(!$("progress").hidden)renderProgress();
}
function chart(){
 const [a,b]=dateBounds($('date').value,week),tot=stats(state.rows,a,b),rated=tot.good+tot.bad,percent=rated?Math.round(tot.good/rated*100):0;
 $('period-label').textContent=week?dayFmt.format(a)+' – '+dayFmt.format(b-1):dayFmt.format(a);
 $('ratio').textContent=rated?percent+'%':'—';
 $('ring').style.setProperty('--angle',rated?(tot.good/rated*100)+'%':'0%');
 $('ring').classList.toggle('empty-ring',!rated);
 $('stats').replaceChildren();
 for(const k of ['good','bad','none']){const row=create('div',undefined,'stat'),name=create('span');name.append(create('i',undefined,'dot '+k),label[k]);row.append(name,create('b',span(tot[k])));$('stats').append(row)}
 $('chart-note').textContent=rated?'Проценты рассчитаны только по времени с оценкой.':'Поставь оценку хотя бы одной завершённой записи, чтобы увидеть доли.';
}

function openForm(kind,r=null){
 editing=r?.id??null;mode=kind;const d=r?dayKey(new Date(r.start)):date(),start=kind==='start'?state.starts[d]??dayRows(d)[0]?.start:r?.start??baseline(d),now=fresh();
 $('form-title').textContent=kind==='start'?'Начало дня':kind==='pause'?'Изменить паузу':r?'Изменить занятие':'Записать занятие';
 $('name-label').hidden=kind!=='task';$('name').required=kind==='task';$('rating-label').hidden=kind==='start';$('pause-duration-label').hidden=kind!=='pause';$('start-time').required=kind!=='pause';
 $('time-label').textContent=kind==='start'?'Начало':'Конец';
 $('name').value=r?.title??'';$('rating').value=r?.rating??'none';$('start-date').value=d;
 let proposed=kind==='start'?(start??(d===dayKey(new Date())?now:parse(d,'08:00'))):(r?.end??(d===dayKey(new Date())?now:Math.min((start??parse(d,'08:00'))+60*minute,dateBounds(d,false)[1]-minute)));
 if(kind==='task'&&!r&&start!==null&&proposed<=start)proposed=Math.min(start+15*minute,dateBounds(d,false)[1]-minute);
 $('start-time').value=clock(proposed);$('start-time').parentElement.hidden=kind==='pause';$('pause-duration').value=r?.end?Math.round((r.end-r.start)/minute):15;
 if($('auto-start')){$('auto-start').hidden=kind!=='task';$('auto-start-value').textContent=start===null?'—':hm.format(start);$('time-grid').hidden=kind==='pause';$('time-grid').classList.toggle('single',kind==='start');
 const historical=d!==dayKey(new Date())?'Запись за '+dayFmt.format(parse(d,'12:00'))+'. ':'';
 $('interval-info').textContent=historical+(kind==='start'?'Укажи, с какого времени вести учёт.':kind==='pause'&&start!==null?'Начало: '+hm.format(start):'');}else $('interval-info').textContent=kind==='start'?'Укажи, с какого времени вести учёт.':start===null?'':'Начало автоматически: '+hm.format(start);
 $('remove').hidden=!r;$('error').textContent='';$('editor').showModal();$(kind==='task'?'name':kind==='pause'?'pause-duration':'start-time').focus();
}
function ensureStart(action){
 const d=date(),last=latest(d),legacy=state.rows.find(r=>r.end===null&&r.start<dateBounds(d,false)[1]);
 if(legacy){feedback('Сначала заверши старую открытую запись.');openForm(legacy.kind,legacy);return}
 if(last?.end===null){openForm(last.kind,last);return}
 if(baseline(d)===null){afterStart=action;openForm('start');return}
 action();
}
function appendPause(){
 const d=date(),start=baseline(d),end=start+15*minute;
 if(start===null){feedback('Сначала укажи начало дня.');return}
 if(end>dateBounds(d,false)[1]){feedback('Пауза пересечёт полночь. Запиши её после завершения.');return}
 const n=copy(state);n.rows.push({id:uid(),title:'Пауза',kind:'pause',rating:'none',start,end});if(save(n))feedback('Пауза 15 минут добавлена. Длительность можно изменить.');
}
$('new-entry').onclick=()=>ensureStart(()=>openForm('task'));
$('quick-pause').onclick=()=>ensureStart(appendPause);
$('set-start').onclick=()=>{afterStart=null;openForm('start')};
$('form').onsubmit=e=>{
 e.preventDefault();const d=$('start-date').value,n=copy(state),time=parse(d,$('start-time').value),bad=s=>$('error').textContent=s;
 if(mode==='start'){
  if(!Number.isFinite(time)||time>fresh())return bad('Выбери время не позже текущего.');
  const first=n.rows.find(r=>within(r.start,d)),old=n.starts[d]??first?.start;
  if(first&&first.start===old){if(first.end!==null&&time>=first.end)return bad('Начало должно быть раньше конца первого занятия.');first.start=time}
  n.starts[d]=time;
  if(!save(n))return bad('Не удалось сохранить начало: '+$('feedback').textContent);
  $('editor').close();const action=afterStart;afterStart=null;if(action)action();return
 }
 const idx=n.rows.findIndex(r=>r.id===editing),record=idx>=0?n.rows[idx]:null,start=record?.start??baseline(d),end=mode==='pause'?start+Number($('pause-duration').value)*minute:time;
 if(start===null||!Number.isFinite(end)||end<=start)return bad('Конец должен быть позже начала.');
 if(mode==='pause'&&(!Number.isInteger(Number($('pause-duration').value))||Number($('pause-duration').value)<1||Number($('pause-duration').value)>1440))return bad('Укажи целое число минут от 1 до 1440.');
 if(end>dateBounds(d,false)[1]&&(!record||record.end===null||record.end<=dateBounds(d,false)[1]))return bad('Запись не должна выходить за выбранный день.');
 const title=mode==='pause'?'Пауза':$('name').value.trim();if(!title)return bad('Напиши, чем занимался.');
 if(record){const next=n.rows[idx+1];if(next&&next.start===record.end){if(next.end!==null&&end>=next.end)return bad('Новый конец должен быть раньше конца следующего занятия.');next.start=end} else if(next&&end>next.start)return bad('Запись пересекается со следующим занятием.');
  Object.assign(record,{title,end,rating:$('rating').value});
 }else n.rows.push({id:uid(),kind:'task',title,start,end,rating:$('rating').value});
 if(save(n))$('editor').close();else bad($('feedback').textContent||'Запись не сохранена.');
};
$('remove').onclick=()=>{if(confirm('Удалить эту запись? Остальные записи останутся без изменений.')){const n=copy(state);n.rows=n.rows.filter(r=>r.id!==editing);if(save(n))$('editor').close()}};
$('cancel').onclick=()=>{afterStart=null;$('editor').close()};$('editor').addEventListener('cancel',()=>{afterStart=null});
function tab(view){for(const [section,id] of [['journal','log-tab'],['analytics','chart-tab'],['progress','progress-tab']]){const on=section===view;$(section).hidden=!on;if(on)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current')}render()}
$('log-tab').onclick=()=>tab('journal');$('chart-tab').onclick=()=>tab('analytics');$('progress-tab').onclick=()=>tab('progress');
function period(v){week=v;$('day-period').setAttribute('aria-pressed',String(!v));$('week-period').setAttribute('aria-pressed',String(v));chart()}
$('day-period').onclick=()=>period(false);$('week-period').onclick=()=>period(true);

// Read-only historical view, independent of the journal date.
let progressDays=7,progressSelected=null;
const historyDayFmt=new Intl.DateTimeFormat('ru-RU',{weekday:'short',day:'numeric',month:'short'});
const historyRangeFmt=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',year:'numeric'});
const shiftDay=(d,n)=>{const a=new Date(d+'T12:00');a.setDate(a.getDate()+n);return dayKey(a)};
const sumStats=t=>t.good+t.bad+t.none;
const percentOf=t=>t.good+t.bad?Math.round(t.good/(t.good+t.bad)*100):null;
function historyRows(rows,end,days,now=fresh()){
 return Array.from({length:days},(_,i)=>{const d=shiftDay(end,-i),[a,b]=dateBounds(d,false);return {d,a,tot:stats(rows,a,b,now)}});
}
function renderProgress(){
 const today=dayKey(new Date()),input=$('progress-date');
 input.max=today;
 if(!input.value||input.value>today)input.value=today;
 const end=input.value,days=historyRows(state.rows,end,progressDays),first=days.at(-1),last=days[0],total={good:0,bad:0,none:0};
 for(const {tot} of days)for(const k of Object.keys(total))total[k]+=tot[k];
 const max=Math.max(1,...days.map(({tot})=>sumStats(tot))),ratio=percentOf(total);
 $('progress-range').textContent=historyRangeFmt.format(first.a)+' — '+historyRangeFmt.format(last.a);
 $('progress-ratio').textContent=ratio===null?'—':ratio+'%';
 $('progress-total').textContent=span(sumStats(total));
 $('progress-next').disabled=end>=today;$('progress-today').disabled=end===today;
 $('progress-breakdown').replaceChildren();
 for(const k of ['good','bad','none']){const el=create('div'),name=create('span');name.append(create('i',undefined,'dot '+k),label[k]);el.append(name,create('b',span(total[k])));$('progress-breakdown').append(el)}
 $('progress-note').textContent=sumStats(total)?'Доля пользы считается только по оценённому времени.':'Нет завершённых записей за этот период.';
 const list=$('progress-days');list.replaceChildren();
 for(const {d,a,tot} of days){
  const sum=sumStats(tot),pct=percentOf(tot),open=d===progressSelected,records=dayRows(d);
  const row=create('div',undefined,'progress-row'),btn=create('button',undefined,'progress-day');btn.type='button';btn.setAttribute('aria-expanded',String(open));btn.setAttribute('aria-controls','detail-'+d);
  const title=create('span',undefined,'progress-day-name');title.append(create('strong',historyDayFmt.format(a)),create('small',sum?span(sum):records.length?'Нет завершённых':'Нет записей'));
  const track=create('span',undefined,'progress-track');track.setAttribute('aria-hidden','true');
  for(const k of ['good','bad','none']){const seg=create('i',undefined,'progress-seg '+k);seg.style.width=(tot[k]/max*100)+'%';track.append(seg)}
  const score=create('b',pct===null?'—':pct+'%','progress-percent');btn.append(title,track,score);
  const detail=create('div',undefined,'progress-details');detail.id='detail-'+d;detail.hidden=!open;
  if(open){
   const breakdown=create('div',undefined,'progress-day-breakdown');
   for(const k of ['good','bad','none']){const el=create('span');el.append(create('i',undefined,'dot '+k),label[k]+': '+span(tot[k]));breakdown.append(el)}
   detail.append(breakdown);
   const diary=create('div',undefined,'progress-records');
   diary.append(create('h3','Записи дня'+(records.length?' · '+records.length:'')));
   if(!records.length)diary.append(create('p','За этот день записей нет.','hint'));
   const [,b]=dateBounds(d,false);
   for(const r of records){
    const from=Math.max(a,r.start),to=r.end===null?null:Math.min(b,r.end);
    const time=clock(from)+(to===null?' —':(' – '+(to===b?'24:00':clock(to))));
    const row=create('article',undefined,'progress-record'),info=create('div',undefined,'progress-record-info'),meta=create('small',undefined,'progress-record-meta'),rating=create('span',undefined,'progress-record-rating');
    info.append(create('strong',r.title),meta);
    meta.textContent=time+' · '+(to===null?'Не завершено':span(to-from)+(r.end>fresh()?' · '+(r.start>fresh()?'запланировано':'в процессе'):''));
    rating.append(create('i',undefined,'dot '+r.rating),label[r.rating]);row.append(info,rating);diary.append(row);
   }
   detail.append(diary);
  }
  btn.onclick=()=>{progressSelected=open?null:d;renderProgress();const replacement=$('detail-'+d)?.previousElementSibling;replacement?.focus()};
  row.append(btn,detail);list.append(row);
 }
}
function setProgressEnd(d){const today=dayKey(new Date());$('progress-date').value=d>today?today:d;progressSelected=null;renderProgress()}
$('progress-date').value=dayKey(new Date());$('progress-date').max=$('progress-date').value;
$('progress-date').onchange=()=>setProgressEnd($('progress-date').value||dayKey(new Date()));
$('progress-prev').onclick=()=>setProgressEnd(shiftDay($('progress-date').value,-progressDays));
$('progress-next').onclick=()=>setProgressEnd(shiftDay($('progress-date').value,progressDays));
$('progress-today').onclick=()=>setProgressEnd(dayKey(new Date()));
function setProgressDays(n){progressDays=n;$('progress-7').setAttribute('aria-pressed',String(n===7));$('progress-30').setAttribute('aria-pressed',String(n===30));progressSelected=null;renderProgress()}
$('progress-7').onclick=()=>setProgressDays(7);$('progress-30').onclick=()=>setProgressDays(30);

$('export').onclick=()=>{if(broken){feedback('Текущую копию открыть не удалось.');return}const a=create('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));a.download='takt-'+dayKey(new Date())+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('import').onclick=()=>$('backup').click();$('backup').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>5000000)throw Error('Файл слишком большой.');const next=validate(JSON.parse(await f.text()));if((state.rows.length||broken)&&!confirm('Заменить журнал записями из этой копии?'))return;if(save(next,true))feedback('Копия восстановлена.')}catch(err){feedback(err instanceof SyntaxError?'Это не копия журнала в формате JSON.':err.message)}};
$('date').value=dayKey(new Date());$('date').max=$('date').value;$('date').onchange=()=>{if(!$('date').value)$('date').value=dayKey(new Date());render()};render();
setInterval(()=>{if(!$('editor').open)render()},60000);
