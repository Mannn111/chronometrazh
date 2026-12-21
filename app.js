'use strict';
const $=id=>document.getElementById(id);
const key='chronometrazh.v1',minute=60000;
const dayFmt=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'});
const hm=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
const pad=n=>String(n).padStart(2,'0');
const dayKey=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const ordered=rows=>[...rows].sort((a,b)=>a.at-b.at);
const fresh=()=>Math.floor(Date.now()/minute)*minute;
const label={good:'Полезное',bad:'Неполезное',none:'Без оценки'};
let rows=[], editing=null, mode='task', week=false, broken=false;
function valid(data){
 if(!data||data.version!==1||!Array.isArray(data.rows)||data.rows.length>20000)throw Error('Не удалось прочитать копию журнала.');
 const keys=new Set(),times=new Set();
 return ordered(data.rows.map(r=>{
  if(!r||typeof r.id!=='string'||r.id.length>80||keys.has(r.id)||!Number.isSafeInteger(r.at)||r.at%minute||r.at<0||r.at>fresh()||times.has(r.at)||!['task','end'].includes(r.kind)||!Object.hasOwn(label,r.rating)||typeof r.title!=='string'||r.title.length>160||(r.kind==='task'&&!r.title.trim()))throw Error('В копии есть неверные или повторяющиеся записи.');
  keys.add(r.id);times.add(r.at);return {id:r.id,at:r.at,kind:r.kind,title:r.kind==='end'?'':r.title,rating:r.kind==='end'?'none':r.rating};
 }));
}
function feedback(s){$('feedback').textContent=s}
try{const raw=localStorage.getItem(key);if(raw)rows=valid(JSON.parse(raw))}catch(_){broken=true;feedback('Не удалось открыть журнал. Восстанови его из резервной копии.')}
function save(next,replace=false){
 if(broken&&!replace){feedback('Сохранение недоступно. Сначала восстанови журнал.');return false}
 try{localStorage.setItem(key,JSON.stringify({version:1,rows:next}));rows=next;broken=false;feedback('');render();return true}catch(_){feedback('Браузер не разрешил сохранить изменения.');return false}
}
addEventListener('storage',e=>{if(e.key!==key)return;try{rows=e.newValue?valid(JSON.parse(e.newValue)):[];broken=false;render()}catch(_){}});
function span(ms){let n=Math.round(ms/minute),h=Math.floor(n/60),m=n%60;return (h?h+' ч':'')+(h&&m?' ':'')+(m||!h?m+' мин':'')}
function create(tag,txt,cls){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e}
function dateBounds(date,wholeWeek){const a=new Date(date+'T00:00');if(wholeWeek)a.setDate(a.getDate()-((a.getDay()+6)%7));const b=new Date(a);b.setDate(b.getDate()+(wholeWeek?7:1));return [+a,+b]}
function intervals(data){return data.map((r,i)=>({...r,end:data[i+1]?.at??null})).filter(r=>r.kind==='task')}
function stats(data,a,b){const total={good:0,bad:0,none:0};for(const r of intervals(data))if(r.end!==null)total[r.rating]+=Math.max(0,Math.min(r.end,b)-Math.max(r.at,a));return total}
function render(){
 const [a,b]=dateBounds($('date').value,false), list=$('entries');list.replaceChildren();
 const tasks=intervals(rows).filter(r=>r.at<b&&(r.at>=a||(r.end!==null&&r.end>a)));
 const markers=rows.filter(r=>r.kind==='end'&&r.at>=a&&r.at<b);
 const visible=ordered([...tasks,...markers]);
 if(!visible.length)list.append(create('p','Записей нет. Добавь первое занятие, когда будешь готов.','empty'));
 for(const r of visible){
  const el=create('article',undefined,'entry'+(r.kind==='end'?' end':'')), time=create('time',hm.format(Math.max(a,r.at)));
  if(r.kind==='task'&&r.end!==null)time.textContent+=' – '+(r.end>=b?'24:00':hm.format(r.end));
  if(r.kind==='end'){const edit=create('button','Изменить','ghost');edit.onclick=()=>openForm('end',r);el.append(time,create('strong','День завершён'),edit);list.append(el);continue}
  const info=create('div'); info.append(create('strong',r.title),create('small',r.end===null?'До следующей записи':span(Math.min(b,r.end)-Math.max(a,r.at))+(r.at<a?' · с прошлого дня':'')));
  const actions=create('div',undefined,'entry-actions');const status=create('select');status.setAttribute('aria-label','Оценка: '+r.title);
  for(const [k,v] of Object.entries(label)){const option=create('option',v);option.value=k;status.append(option)}
  status.value=r.rating;status.onchange=()=>{if(!save(rows.map(x=>x.id===r.id?{...x,rating:status.value}:x)))status.value=r.rating};
  const edit=create('button','Изменить','ghost');edit.onclick=()=>openForm('task',r);actions.append(status,edit);el.append(time,info,actions);list.append(el);
 }
 const last=rows.filter(r=>r.at<b).at(-1);$('end-day').hidden=!last||last.kind!=='task'||last.at<a;
 chart();
}
function chart(){
 const [a,b]=dateBounds($('date').value,week),tot=stats(rows,a,b),rated=tot.good+tot.bad,percent=rated?Math.round(tot.good/rated*100):0;
 $('period-label').textContent=week?dayFmt.format(a)+' – '+dayFmt.format(b-1):dayFmt.format(a);
 $('ratio').textContent=rated?percent+'%':'—';
 $('ring').style.setProperty('--angle',rated?(tot.good/rated*100)+'%':'0%');
 $('ring').classList.toggle('empty-ring',!rated);
 $('stats').replaceChildren();
 for(const k of ['good','bad','none']){const row=create('div',undefined,'stat'),name=create('span');name.append(create('i',undefined,'dot '+k),label[k]);row.append(name,create('b',span(tot[k])));$('stats').append(row)}
 $('chart-note').textContent=rated?'Проценты рассчитаны только по времени с оценкой.':'Поставь оценку хотя бы одной завершённой записи, чтобы увидеть доли.';
}
function openForm(kind,r=null){
 const now=new Date(), d=r?new Date(r.at):now;editing=r?.id??null;mode=kind;
 $('form-title').textContent=kind==='end'?'Завершить день':r?'Изменить запись':'Что я делаю?';
 $('name-label').hidden=kind==='end';$('rating-label').hidden=kind==='end';$('name').required=kind==='task';
 $('time-label').textContent=kind==='end'?'Время завершения':'Начало';
 $('name').value=r?.title??'';$('rating').value=r?.rating??'none';$('start-date').value=r?dayKey(d):$('date').value;$('start-date').max=dayKey(now);
 $('start-time').value=r||$('date').value===dayKey(now)?pad(d.getHours())+':'+pad(d.getMinutes()):kind==='end'?'23:59':'09:00';
 $('remove').hidden=!r;$('error').textContent='';$('editor').showModal();$(kind==='task'?'name':'start-time').focus();
}
$('form').onsubmit=e=>{
 e.preventDefault();
 const title=$('name').value.trim(),date=$('start-date').value,time=$('start-time').value,dt=new Date(date+'T'+time),at=+dt;
 const bad=s=>$('error').textContent=s;
 if(mode==='task'&&!title)return bad('Напиши, чем занимался.');
 if(!Number.isFinite(at)||dayKey(dt)!==date||pad(dt.getHours())+':'+pad(dt.getMinutes())!==time||at<0||at>fresh())return bad('Выбери корректное время не позже текущего.');
 if(rows.some(r=>r.at===at&&r.id!==editing))return bad('На это время уже есть запись. Измени её или выбери другую минуту.');
 if(mode==='end'&&rows.filter(r=>r.at<at&&r.id!==editing).at(-1)?.kind!=='task')return bad('Укажи время после начала занятия.');
 const changed={id:editing??(globalThis.crypto?.randomUUID?.()??'e'+Date.now()+Math.random()),kind:mode,title:mode==='end'?'':title,at,rating:mode==='end'?'none':$('rating').value};
 const previous=$('date').value;$('date').value=date;
 if(save(ordered([...rows.filter(r=>r.id!==editing),changed]))){$('editor').close();$('date').dispatchEvent(new Event('change'));}else{$('date').value=previous;bad('Изменения не сохранились в браузере.')}
};
$('remove').onclick=()=>{if(confirm('Удалить запись? Длительность соседних занятий будет пересчитана.')&&save(rows.filter(x=>x.id!==editing)))$('editor').close()};
$('cancel').onclick=()=>$('editor').close();$('new-entry').onclick=()=>openForm('task');$('end-day').onclick=()=>openForm('end');
function tab(showChart){$('analytics').hidden=!showChart;$('journal').hidden=showChart;for(const [id,on] of [['log-tab',!showChart],['chart-tab',showChart]]){if(on)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current')}render()}
$('log-tab').onclick=()=>tab(false);$('chart-tab').onclick=()=>tab(true);
function period(v){week=v;$('day-period').setAttribute('aria-pressed',String(!v));$('week-period').setAttribute('aria-pressed',String(v));chart()}
$('day-period').onclick=()=>period(false);$('week-period').onclick=()=>period(true);
$('export').onclick=()=>{if(broken){feedback('Открыть текущие записи для копии не удалось.');return}const a=create('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,rows},null,2)],{type:'application/json'}));a.download='chronometrazh-'+dayKey(new Date())+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('import').onclick=()=>$('backup').click();$('backup').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>5000000)throw Error('Файл слишком большой.');const next=valid(JSON.parse(await f.text()));if((rows.length||broken)&&!confirm('Заменить журнал записями из этой копии?'))return;if(save(next,true))feedback('Копия восстановлена.')}catch(err){feedback(err instanceof SyntaxError?'Это не копия журнала в формате JSON.':err.message)}};
$('date').value=dayKey(new Date());$('date').max=$('date').value;$('date').onchange=()=>{if(!$('date').value)$('date').value=dayKey(new Date());render()};render();
