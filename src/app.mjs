import {parseXER, selectProject, audit, compare, toCSV} from './core.mjs';
import {demoXER, updatedDemoXER} from './demo.mjs';
const $=id=>document.getElementById(id);
const state={mode:'audit',current:null,reference:null,rows:[],linkRows:[],page:0,columns:[],ready:false};
const pageSize=100;
const auditFields=['code','name','project','type','severity','detail'];
const compareFields=['code','name','change','field','before','after'];
const headings={code:'Activity ID',name:'Activity name',project:'Project ID',type:'Finding',severity:'Severity',detail:'Details',change:'Change',field:'Field',before:'Reference',after:'Current'};
function node(tag,value,klass){const el=document.createElement(tag);el.textContent=String(value??'');if(klass)el.className=klass;return el;}
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
function clearResults(){
  state.ready=false;state.rows=[];state.linkRows=[];$('results').hidden=true;$('export').disabled=true;$('exportLinks').hidden=true;
}
function setData(which, data, name){
  state[which]=data;$ (which+'Name').textContent=name;
  const select=$(which+'Project'), wrap=$(which+'SelectWrap');
  select.replaceChildren();
  const ids=[...new Set(data.activities.map(a=>String(a.proj_id||'')))];
  const names=new Map(data.projects.map(p=>[String(p.proj_id),p.proj_short_name||p.proj_id]));
  if(ids.length>1) select.append(new Option('All projects',''));
  ids.forEach(id=>select.append(new Option(names.get(id)||id||'Unnamed project',id)));
  wrap.hidden=ids.length<=1||(which==='reference'&&state.mode==='audit');
  clearResults();
  status(name+' loaded. Run the review.');
}
for(const which of ['current','reference']){
  $(which+'File').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      if(file.size>80*1024*1024) throw new Error('File exceeds the 80 MB browser limit.');
      const bytes=await file.arrayBuffer();
      let raw=new TextDecoder('utf-8').decode(bytes);
      if(raw.includes('\uFFFD')) raw=new TextDecoder('windows-1252').decode(bytes);
      setData(which,parseXER(raw),file.name);
    }catch(err){state[which]=null;$(which+'Name').textContent='No valid XER loaded';$(which+'SelectWrap').hidden=true;clearResults();status(err.message,true);}
  });
  $(which+'Project').addEventListener('change',()=>{clearResults();status('Project selection changed. Run the review.');});
}
function mode(next){
  state.mode=next;
  const isAudit=next==='audit';
  $('auditTab').classList.toggle('active',isAudit);$('compareTab').classList.toggle('active',!isAudit);
  $('auditTab').setAttribute('aria-selected',String(isAudit));$('compareTab').setAttribute('aria-selected',String(!isAudit));
  $('referenceWrap').hidden=isAudit;$('referenceSelectWrap').hidden=isAudit||$('referenceProject').options.length<=1;$('thresholds').hidden=!isAudit;
  clearResults();status(isAudit?'Load a schedule and run the health check.':'Load the current and reference schedules.');
}
$('auditTab').onclick=()=>mode('audit');$('compareTab').onclick=()=>mode('compare');
$('demo').onclick=()=>{
  $('currentFile').value='';$('referenceFile').value='';
  setData('current',parseXER(updatedDemoXER),'Fictional sample — updated');
  setData('reference',parseXER(demoXER),'Fictional sample — reference');
  run();
};
function metrics(items){
  $('metrics').replaceChildren(...items.map(([label,value])=>{
    const card=node('div','','metric');card.append(node('span',label),node('strong',value));return card;
  }));
}
function run(){
  clearResults();
  try{
    if(!state.current)throw new Error('Select the current XER file first.');
    const current=selectProject(state.current,$('currentProject').value);
    const fmt=n=>n===null?'N/A':n;
    if(state.mode==='audit'){
      const inputIds=['hours','float','duration'];
      if(inputIds.some(id=>$(id).value.trim()===''||!$(id).checkValidity()))throw new Error('Enter valid threshold values.');
      const res=audit(current,{hoursPerDay:$('hours').value,floatDays:$('float').value,durationDays:$('duration').value});
      const s=res.summary;
      state.rows=res.issues;state.linkRows=res.linkIssues;state.columns=auditFields;
      metrics([['Activities',s.activities],['Open activities',s.open],['Completed',s.complete],['Float ≤ 0 (open)',s.critical],['Negative float',s.negativeFloat],['High float',s.highFloat],['High float rate',s.highFloatRate.toFixed(1)+'%'],['Missing predecessors',fmt(s.missingPred)],['Missing successors',fmt(s.missingSucc)],['Mandatory constraint findings',s.mandatory],['Long remaining duration',s.longDuration],['Cycle-blocked activities',s.cycleBlocked]]);
      $('tableTitle').textContent='Activity findings';
      $('notes').textContent='Thresholds use the selected hours/day, not individual P6 calendars. Most checks cover incomplete activities. External or missing link endpoints are flagged separately. '+(current.hasRelationships?'':'TASKPRED was absent; open-end checks are unavailable. ')+'Cycle-blocked records can include downstream activities.';
      $('linksPanel').hidden=false;
      $('linksBody').replaceChildren(...state.linkRows.slice(0,100).map(r=>{
        const tr=node('tr','');for(const f of ['predecessor','successor','type','issue'])tr.append(node('td',r[f]));return tr;
      }));
      if(!state.linkRows.length){const tr=node('tr',''),td=node('td','No relationship findings.');td.colSpan=4;tr.append(td);$('linksBody').append(tr);}
      $('linksCount').textContent=state.linkRows.length>100?'Showing first 100 of '+state.linkRows.length+' findings; CSV contains all.':state.linkRows.length+' relationship findings.';
      $('exportLinks').hidden=false;$('exportLinks').disabled=!state.linkRows.length;
    }else{
      if(!state.reference)throw new Error('Select the reference XER file as well.');
      const before=selectProject(state.reference,$('referenceProject').value);
      if(new Set(current.activities.map(a=>a.proj_id)).size>1||new Set(before.activities.map(a=>a.proj_id)).size>1)throw new Error('Select one project in each file before comparing.');
      state.rows=compare(before,current);state.columns=compareFields;
      const distinct=kind=>new Set(state.rows.filter(r=>r.change===kind).map(r=>r.code)).size;
      metrics([['Reference activities',before.activities.length],['Current activities',current.activities.length],['Added',distinct('Added')],['Removed',distinct('Removed')],['Modified',distinct('Modified')],['Field changes',state.rows.filter(r=>r.change==='Modified').length]]);
      $('notes').textContent='Activities are matched by activity code across the two selected schedules. Only supported TASK fields are compared; resources, costs, WBS, calendars and network changes are not compared.';
      $('tableTitle').textContent='Schedule changes';$('linksPanel').hidden=true;
    }
    state.ready=true;$('results').hidden=false;$('export').disabled=!state.rows.length;
    $('search').value='';$('filter').replaceChildren(new Option('All findings',''));
    const f=state.mode==='audit'?'type':'change';
    for(const v of [...new Set(state.rows.map(r=>r[f]))].sort())$('filter').append(new Option(v,v));
    state.page=0;render();status('Review complete. '+state.rows.length+' activity-level finding(s).');
  }catch(err){status(err.message,true);clearResults();}
}
function render(){
  if(!state.ready)return;
  const q=$('search').value.toLowerCase().trim(), f=$('filter').value;
  const rows=state.rows.filter(r=>(!f||r[state.mode==='audit'?'type':'change']===f)&&(!q||Object.values(r).join(' ').toLowerCase().includes(q)));
  const pages=Math.max(1,Math.ceil(rows.length/pageSize));state.page=Math.min(state.page,pages-1);
  const header=node('tr','');state.columns.forEach(c=>header.append(node('th',headings[c]||c)));$('head').replaceChildren(header);
  const body=$('body');body.replaceChildren();
  for(const r of rows.slice(state.page*pageSize,(state.page+1)*pageSize)){
    const tr=node('tr','');
    for(const c of state.columns){
      const td=node('td','');
      if(c==='severity'||c==='change')td.append(node('span',r[c],'pill '+r[c]));else td.textContent=String(r[c]??'');
      tr.append(td);
    }
    body.append(tr);
  }
  if(!rows.length){const tr=node('tr',''), td=node('td','No matching findings.');td.colSpan=state.columns.length;tr.append(td);body.append(tr);}
  $('page').textContent=`Page ${state.page+1} of ${pages} · ${rows.length} results`;
  $('prev').disabled=state.page===0;$('next').disabled=state.page+1>=pages;
}
function download(rows,columns,filename){
  const blob=new Blob([toCSV(rows,columns)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob), a=node('a','');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('run').onclick=run;
$('search').oninput=$('filter').onchange=()=>{state.page=0;render();};
$('prev').onclick=()=>{state.page--;render();};$('next').onclick=()=>{state.page++;render();};
$('export').onclick=()=>download(state.rows,state.columns,state.mode==='audit'?'schedule-health.csv':'schedule-comparison.csv');
$('exportLinks').onclick=()=>download(state.linkRows,['predecessor','successor','type','issue'],'relationship-findings.csv');
