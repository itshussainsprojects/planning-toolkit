/**
 * Planning Toolkit Lite — independent schedule review utilities.
 * All schedule values remain local to the browser.
 */
const clean = v => String(v ?? '').trim();
const num = v => clean(v) === '' || !Number.isFinite(Number(v)) ? null : Number(v);
const upper = v => clean(v).toUpperCase();
const done = a => ['TK_COMPLETE','COMPLETE','COMPLETED'].includes(upper(a.status_code));
const milestone = a => ['TT_MILE','TT_FINMILE'].includes(upper(a.task_type));
const startMilestone = a => upper(a.task_type) === 'TT_MILE';
const finishMilestone = a => upper(a.task_type) === 'TT_FINMILE';
const id = a => clean(a.task_id);
const code = a => clean(a.task_code) || id(a);
const project = a => clean(a.proj_id);
const key = (p,c) => JSON.stringify([p,c]);
const validDate = v => clean(v) || null;
export function parseXER(raw) {
  const tables = Object.create(null);
  let table = null, fields = null;
  for (const original of String(raw).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) {
    const [tag,...cells] = original.split('\t');
    if (tag === '%T') {
      table = upper(cells[0]); fields = null;
      if (table) tables[table] ??= [];
    } else if (tag === '%F' && table) fields = cells.map(clean);
    else if (tag === '%R' && table && fields) {
      const row = Object.create(null);
      fields.forEach((f,i) => { if(f) row[f] = cells[i] ?? ''; });
      tables[table].push(row);
    }
  }
  if (!tables.TASK?.length) throw new Error('No TASK rows found. Select an exported Primavera P6 XER containing activities.');
  if (!tables.TASK.some(a => clean(a.task_id))) throw new Error('TASK records have no task_id field.');
  return { activities: tables.TASK, relationships: tables.TASKPRED ?? [], projects: tables.PROJECT ?? [], hasRelationships: !!tables.TASKPRED };
}
export function selectProject(data, selected='') {
  const activities = selected ? data.activities.filter(a => project(a) === selected) : data.activities;
  const ids = new Set(activities.map(id));
  // Keep external ties if present; they are reported separately, not silently rejected.
  return {...data, activities, relationships: data.relationships.filter(r =>
    ids.has(clean(r.task_id)) || ids.has(clean(r.pred_task_id)))};
}
export function audit(data, options={}) {
  const hours = Number(options.hoursPerDay ?? 8);
  const floatLimit = Number(options.floatDays ?? 44);
  const durationLimit = Number(options.durationDays ?? 44);
  if (!(hours>0) || !(floatLimit>=0) || !(durationLimit>=0)) throw new Error('Invalid thresholds.');
  const active = data.activities.filter(a => !done(a));
  const allIds = new Set(data.activities.map(id));
  const incoming = new Map(), outgoing = new Map();
  const issues = [], linkIssues = [];
  const add = (a, type, severity, detail) => issues.push({code: code(a), name: clean(a.task_name), type, severity, detail, project: project(a)});
  const seen = new Set(), seenLinks = new Set();
  for(const a of data.activities) {
    if(!id(a)) add(a,'Missing activity ID','error','TASK record has no ID.');
    if(seen.has(id(a))) add(a,'Duplicate activity ID','error','Repeated TASK ID.');
    seen.add(id(a));
  }
  for (const r of data.relationships) {
    const pred=clean(r.pred_task_id), succ=clean(r.task_id), type=upper(r.pred_type) || 'UNKNOWN';
    const relKey=JSON.stringify([pred,succ,type]);
    const detail = {predecessor:pred, successor:succ, type};
    if (seenLinks.has(relKey)) linkIssues.push({...detail, issue:'Duplicate relationship'});
    seenLinks.add(relKey);
    if(pred === succ) linkIssues.push({...detail, issue:'Self relationship'});
    if (!allIds.has(pred) || !allIds.has(succ)) linkIssues.push({...detail, issue:'Endpoint outside selected scope or missing'});
    if (!['PR_FS','PR_SS','PR_FF','PR_SF','FS','SS','FF','SF'].includes(type)) linkIssues.push({...detail,issue:'Unknown relationship type'});
    const lag=num(r.lag_hr_cnt);
    if(lag !== null && lag < 0) linkIssues.push({...detail, issue:'Negative lag'});
    // Ignore self-relationships; any other recorded tie counts, including external ties.
    if(pred && succ && pred!==succ) {
      incoming.set(succ,(incoming.get(succ)||0)+1);
      outgoing.set(pred,(outgoing.get(pred)||0)+1);
    }
  }
  for(const a of active) {
    if(data.hasRelationships && !startMilestone(a) && !incoming.has(id(a))) add(a,'Missing predecessor','warning','No recorded incoming relationship.');
    if(data.hasRelationships && !finishMilestone(a) && !outgoing.has(id(a))) add(a,'Missing successor','warning','No recorded outgoing relationship.');
    const tf=num(a.total_float_hr_cnt), dur=num(a.remain_drtn_hr_cnt);
    if(tf!==null && tf<0) add(a,'Negative float','error',`${(tf/hours).toFixed(2)} days`);
    if(tf!==null && tf/hours>floatLimit) add(a,'High float','warning',`${(tf/hours).toFixed(2)} days > ${floatLimit}`);
    if(!milestone(a) && dur!==null && dur/hours>durationLimit) add(a,'Long remaining duration','warning',`${(dur/hours).toFixed(2)} days > ${durationLimit}`);
    for(const field of ['cstr_type','cstr_type2']) {
      const c=upper(a[field]);
      if(c && !['CS_NONE','NONE'].includes(c)) {
        const hard=['CS_MSO','CS_MFO'].includes(c);
        add(a,hard?'Mandatory constraint':'Other constraint',hard?'error':'info',`${field}: ${c}`);
      }
    }
    if(tf===null) add(a,'Missing float','info','No numeric total float in record.');
  }
  const codes = new Map();
  for(const a of data.activities) {
    const k=key(project(a),code(a));
    if(codes.has(k)) add(a,'Duplicate activity code','error','Repeated activity code within project.');
    codes.set(k,a);
  }
  // Kahn's algorithm: identifies records blocked by a directed cycle (including downstream nodes).
  const indegree=new Map([...allIds].map(k=>[k,0])), adjacency=new Map();
  for(const r of data.relationships) {
    const p=clean(r.pred_task_id), s=clean(r.task_id);
    if(!allIds.has(p)||!allIds.has(s)) continue;
    if(!adjacency.has(p)) adjacency.set(p,[]);
    adjacency.get(p).push(s); indegree.set(s,indegree.get(s)+1);
  }
  const queue=[...indegree].filter(([,d])=>d===0).map(([k])=>k);
  let processed=0;
  for(let i=0;i<queue.length;i++) {
    const k=queue[i]; processed++;
    for(const s of adjacency.get(k)||[]) {indegree.set(s,indegree.get(s)-1); if(indegree.get(s)===0) queue.push(s);}
  }
  const count=t=>issues.filter(i=>i.type===t).length;
  const eligible=active.length;
  return {issues, linkIssues, summary:{activities:data.activities.length, open:eligible, complete:data.activities.length-eligible,
    relationships:data.relationships.length, critical:active.filter(a=>num(a.total_float_hr_cnt)!==null&&num(a.total_float_hr_cnt)<=0).length,
    negativeFloat:count('Negative float'), highFloat:count('High float'), highFloatRate:eligible?100*count('High float')/eligible:0,
    missingPred:data.hasRelationships?count('Missing predecessor'):null, missingSucc:data.hasRelationships?count('Missing successor'):null,
    mandatory:count('Mandatory constraint'), longDuration:count('Long remaining duration'), cycleBlocked:allIds.size-processed}};
}
export function compare(before, after) {
  // Intended for two exports of one project; project internal IDs can change after import.
  const index = (data,label) => {
    const m=new Map();
    for (const a of data.activities) {
      if(!clean(a.task_code)) throw new Error(label+' contains an activity without an activity code.');
      const k=code(a);
      if(m.has(k)) throw new Error(label+' contains duplicate activity code '+k+'. Select one project in each file.');
      m.set(k,a);
    }
    return m;
  };
  const a=index(before,'Reference'), b=index(after,'Current'), rows=[];
  const fields=[
    ['Name','task_name',clean],['Status','status_code',clean],['Type','task_type',clean],
    ['Planned start','target_start_date',validDate],['Planned finish','target_end_date',validDate],
    ['Early start','early_start_date',validDate],['Early finish','early_end_date',validDate],
    ['Actual start','act_start_date',validDate],['Actual finish','act_end_date',validDate],
    ['Remaining duration (h)','remain_drtn_hr_cnt',num],['Total float (h)','total_float_hr_cnt',num],
    ['Physical progress (%)','phys_complete_pct',num],['Primary constraint','cstr_type',clean],
    ['Secondary constraint','cstr_type2',clean],['Primary constraint date','cstr_date',validDate],['Secondary constraint date','cstr_date2',validDate]
  ];
  for(const k of new Set([...a.keys(),...b.keys()])) {
    const old=a.get(k), cur=b.get(k);
    if(!old||!cur) rows.push({code:k,name:clean((cur||old).task_name),change:cur?'Added':'Removed',field:'Activity',before:old?'Present':'Absent',after:cur?'Present':'Absent'});
    else for(const [label,f,fn] of fields) {
      const x=fn(old[f]), y=fn(cur[f]);
      if(x!==y) rows.push({code:k,name:clean(cur.task_name),change:'Modified',field:label,before:x??'',after:y??''});
    }
  }
  return rows;
}
export function toCSV(rows, columns) {
  // Escaping text cells also mitigates spreadsheet formula injection.
  const cell=value=>{
    let s=String(value??'');
    if(typeof value==='string' && /^[\s]*[=+\-@]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+[columns.map(cell).join(','),...rows.map(r=>columns.map(c=>cell(r[c])).join(','))].join('\r\n');
}
