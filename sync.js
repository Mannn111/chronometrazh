/* TAKT: encrypted, per-device journal snapshots. No credentials in source. */
(() => {
'use strict';
const byId=id=>document.getElementById(id);
const STORE='takt.sync.v1',JOURNAL='chronometrazh.v2',MARKER='takt-sync-v1.txt',PREFIX='takt-device-',EMPTY={version:2,starts:{},rows:[]};
let cfg=null,busy=false,applying=false,timer=null,queued=false,flashToken='',error='';
const encode=bytes=>btoa(Array.from(new Uint8Array(bytes),b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const codeOK=s=>/^[A-Za-z0-9_-]{43}$/.test(s)&&decode(s).length===32;
const json=v=>JSON.stringify(v),same=(a,b)=>json(a)===json(b);
const clone=o=>JSON.parse(json(o));
const deviceFile=id=>PREFIX+id+'.json';
function canonical(s){return validate(s)}
function current(){return canonical(state)}
function flatten(s){const out={};for(const [d,t] of Object.entries(s.starts))out['s:'+d]=t;for(const r of s.rows)out['r:'+r.id]=r;return out}
function materialize(versions){const s=clone(EMPTY);for(const [k,e] of Object.entries(versions)){if(e.v===null)continue;if(k.startsWith('s:'))s.starts[k.slice(2)]=e.v;else if(k.startsWith('r:')&&e.v.id===k.slice(2))s.rows.push(e.v);else throw Error('Неверная облачная запись.')}return canonical(s)}
function vectorMerge(a,b){const out={...a};for(const [k,v] of Object.entries(b))out[k]=Math.max(out[k]||0,v);return out}
function compare(a,b){let gt=false,lt=false;for(const k of new Set([...Object.keys(a),...Object.keys(b)])){if((a[k]||0)>(b[k]||0))gt=true;if((a[k]||0)<(b[k]||0))lt=true}return gt&&lt?null:gt?1:lt?-1:0}
function join(a,b){const out=clone(a);for(const [k,e] of Object.entries(b)){const old=out[k];if(!old){out[k]=e;continue}const c=compare(old.c,e.c);if(c===-1)out[k]=e;else if(c===null||c===0){if(!same(old.v,e.v))throw Error('Одновременные изменения одной записи. Синхронизация остановлена; копии сохранены.');out[k]={v:e.v,c:vectorMerge(old.c,e.c)}}}return out}
function changes(base,local,prior,device){const a=flatten(base),b=flatten(local),out=clone(prior);for(const k of new Set([...Object.keys(a),...Object.keys(b)])){const old=a[k]??null,v=b[k]??null;if(!same(old,v)){const c={...(out[k]?.c||{})};c[device]=(c[device]||0)+1;out[k]={v,c}}}return out}
function checkVersions(v){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>60000)throw Error('Неверный формат облачной копии.');for(const [k,e] of Object.entries(v)){if(!/^(?:s:\d{4}-\d{2}-\d{2}|r:.{1,80})$/.test(k)||!e||!Object.hasOwn(e,'v')||!e.c||typeof e.c!=='object'||Array.isArray(e.c)||!Object.keys(e.c).length)throw Error('Неверный формат облачной копии.');for(const [d,n] of Object.entries(e.c))if(!/^[a-f0-9-]{36}$/.test(d)||!Number.isSafeInteger(n)||n<1)throw Error('Неверная версия облачной копии.')}return v}
async function cipherKey(code){return crypto.subtle.importKey('raw',decode(code),{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function encrypt(versions,code,name){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(name)},await cipherKey(code),new TextEncoder().encode(json({version:1,versions})));return json({version:1,iv:encode(iv),data:encode(data)})}
async function decrypt(content,code,name){try{const e=JSON.parse(content);if(e.version!==1)throw Error();const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(e.iv),additionalData:new TextEncoder().encode(name)},await cipherKey(code),decode(e.data));const v=JSON.parse(new TextDecoder().decode(raw));if(v.version!==1)throw Error();return checkVersions(v.versions)}catch(_){throw Error('Не удалось расшифровать облако. Проверь код синхронизации. Записи не изменены.')}}
async function api(path,token,method='GET',body){const res=await fetch('https://api.github.com'+path,{method,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?json(body):undefined,cache:'no-store'});if(!res.ok)throw Error(res.status===401?'GitHub не принял токен. Подключи его заново.':res.status===403?'GitHub не разрешил запрос. Проверь право gist.':'GitHub: HTTP '+res.status);return res.json()}
async function findGist(token){let result=null;for(let page=1;page<=10;page++){const g=await api('/gists?per_page=100&page='+page,token);for(const x of g)if(x.files?.[MARKER]){if(result)throw Error('Найдено несколько облачных журналов. Ничего не изменено.');result=x}if(g.length<100)return result}throw Error('Не удалось проверить все облачные журналы.')}
async function readFile(file){if(!file.truncated&&typeof file.content==='string')return file.content;const url=new URL(file.raw_url);if(url.protocol!=='https:'||url.hostname!=='gist.githubusercontent.com')throw Error('Неверный адрес облачной копии.');const res=await fetch(url.href,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(!res.ok)throw Error('Не удалось скачать облачную копию.');return res.text()}
async function remoteVersions(c){const g=await api('/gists/'+c.gist,c.token);if(g.public||g.owner?.login!==c.user||!g.files?.[MARKER])throw Error('Облачный журнал не принадлежит подключённому аккаунту.');let out={};const files=Object.entries(g.files).filter(([n])=>/^takt-device-[a-f0-9-]{36}\.json$/.test(n));if(!files.length)throw Error('Облачная копия отсутствует. Записи не изменены.');for(const [name,file] of files)out=join(out,await decrypt(await readFile(file),c.code,name));return out}
function persist(c){localStorage.setItem(STORE,json(c));cfg=c}
function status(text,kind=''){error=kind==='error'?text:'';byId('sync-open').textContent=text;byId('sync-open').dataset.status=kind;byId('sync-message').textContent=text}
function ui(){byId('sync-setup').hidden=!!cfg;byId('sync-connected').hidden=!cfg;byId('sync-account').textContent=cfg?'GitHub @'+cfg.user+' · шифрование AES-256':'';
byId('sync-now').disabled=busy;byId('sync-disconnect').disabled=busy}
function schedule(){if(!cfg||applying)return;clearTimeout(timer);timer=setTimeout(sync,1300)}
globalThis.taktChanged=()=>{if(!applying)schedule()};
function apply(s){if(same(current(),s))return;if(broken)throw Error('Восстанови локальный журнал прежде, чем подключить облако.');applying=true;try{if(!save(s))throw Error('Не удалось сохранить облачные записи в браузере.')}finally{applying=false}}
async function sync(){if(!cfg)return;if(busy){queued=true;return}if(byId('editor').open){schedule();return}if(!navigator.onLine){status('Облако: нет сети','error');return}
busy=true;ui();status('Облако: синхронизация…');try{
const c=cfg,remote=await remoteVersions(c);if(cfg!==c)return;
if(byId('editor').open){queued=true;return}
const local=current(),mine=changes(c.base,local,c.versions,c.device),merged=join(remote,mine),next=materialize(merged);
const needsWrite=!same(mine,c.versions)||c.pending===true;
// Persist the merge plan before applying the merged local state. On interruption the plan can be retried.
const plan={...c,versions:merged,base:next,pending:needsWrite,previous:local};persist(plan);
try{apply(next)}catch(e){persist(c);throw e}
delete plan.previous;persist(plan);
if(needsWrite){const filename=deviceFile(c.device);await api('/gists/'+c.gist,c.token,'PATCH',{files:{[filename]:{content:await encrypt(merged,c.code,filename)}}});persist({...cfg,pending:false})}
status('Облако: сохранено','ok');
}catch(e){status('Облако: '+(e.message||'ошибка синхронизации'),'error')}finally{busy=false;ui();if(queued){queued=false;schedule()}}
}
async function connect(e){e.preventDefault();if(busy)return;const token=flashToken||byId('sync-token').value.trim(),code=byId('sync-code').value.trim();if(!token||!codeOK(code)){status('Нужны токен GitHub и 43-символьный код.','error');return}if(broken){status('Сначала восстанови локальный журнал.','error');return}
busy=true;ui();status('Облако: подключение…');try{const user=await api('/user',token);const gist=await findGist(token);const c={token,code,device:crypto.randomUUID(),user:user.login,base:clone(EMPTY),versions:{},pending:false};if(gist){c.gist=gist.id;const cloud=await remoteVersions(c),local=current(),mine=changes(EMPTY,local,{},c.device),merged=join(cloud,mine),next=materialize(merged);const needsWrite=Object.keys(mine).length>0;persist({...c,versions:merged,base:next,pending:needsWrite,previous:local});try{apply(next)}catch(err){localStorage.removeItem(STORE);cfg=null;throw err}const plan={...cfg};delete plan.previous;persist(plan);if(needsWrite){const filename=deviceFile(c.device);await api('/gists/'+c.gist,c.token,'PATCH',{files:{[filename]:{content:await encrypt(merged,code,filename)}}});persist({...cfg,pending:false})}
}else{const local=current(),versions=changes(EMPTY,local,{},c.device),filename=deviceFile(c.device);const created=await api('/gists',token,'POST',{description:'TAKT — encrypted journal (do not delete)',public:false,files:{[MARKER]:{content:'TAKT encrypted journal v1'},[filename]:{content:await encrypt(versions,code,filename)}}});c.gist=created.id;c.versions=versions;c.base=local;persist(c)}
byId('sync-token').value='';byId('sync-code').value='';flashToken='';status('Облако: сохранено','ok');
}catch(err){status('Облако: '+(err.message||'не удалось подключиться'),'error')}finally{busy=false;ui();if(queued){queued=false;schedule()}}}
try{const raw=localStorage.getItem(STORE);if(raw){const c=JSON.parse(raw);if(!codeOK(c.code)||!c.token||!c.gist||!c.device)throw Error();checkVersions(c.versions);canonical(c.base);if(c.previous){if(same(current(),c.previous)){apply(c.base)}delete c.previous;persist(c)}else cfg=c}}catch(_){cfg=null}
byId('sync-open').onclick=()=>{ui();byId('sync-message').textContent=cfg?(error||'Автоматическая синхронизация включена.'):error||'Подключи устройства к одному аккаунту GitHub.';byId('sync-dialog').showModal()};
byId('sync-close').onclick=()=>byId('sync-dialog').close();
byId('sync-flash').onclick=()=>{try{const f=JSON.parse(localStorage.getItem('flash_oled_cloud_sync_v1')||'null');if(!f?.token)throw Error();flashToken=f.token;byId('sync-token').value='';byId('sync-token').placeholder='Подключён вход FLASH';byId('sync-message').textContent='Вход FLASH найден. Теперь нужен код синхронизации ТАКТ.'}catch(_){byId('sync-message').textContent='На этом устройстве FLASH не подключён. Введи токен GitHub.'}};
byId('sync-token').oninput=()=>{flashToken=''};
byId('sync-generate').onclick=()=>{byId('sync-code').type='text';byId('sync-code').value=encode(crypto.getRandomValues(new Uint8Array(32)));byId('sync-message').textContent='Сохрани этот код. На втором устройстве используй именно его.'};
byId('sync-form').onsubmit=connect;byId('sync-now').onclick=sync;
byId('sync-copy').onclick=async()=>{if(!cfg)return;try{await navigator.clipboard.writeText(cfg.code);byId('sync-message').textContent='Код скопирован. Не отправляй его посторонним.'}catch(_){byId('sync-message').textContent='Не удалось автоматически скопировать код: '+cfg.code}};
byId('sync-disconnect').onclick=()=>{if(busy||!confirm('Отключить синхронизацию только на этом устройстве? Записи останутся.'))return;localStorage.removeItem(STORE);cfg=null;clearTimeout(timer);status('Облако: не подключено');ui()};
addEventListener('online',sync);addEventListener('focus',sync);document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
addEventListener('storage',e=>{if(e.key===STORE&&e.newValue&&!busy){try{cfg=JSON.parse(e.newValue);ui()}catch(_){}}if(e.key===JOURNAL)schedule()});
setInterval(()=>{if(!document.hidden)sync()},30000);
ui();if(cfg){status('Облако: подключено');sync()}
})();