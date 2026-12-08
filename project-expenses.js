import {pool} from './db.js';
import {isDate} from './public/business-model.js';
import {billingModels,usageActions,decimal,estimateService,convert} from './public/project-cost-model.js';

const monthPattern=/^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const monthValid=month=>typeof month==='string'&&monthPattern.test(month);
function currency(value){
 if(typeof value!=='string'||! /^[A-Z]{3}$/.test(value))throw Error('Use a three-letter currency code.');
 return value;
}
function text(value,max,required=false){
 if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw Error('Check the required fields and their length.');
 return value.trim();
}
function numeric(value,places=2){
 const input=String(value??'0')||'0';
 decimal(input,places);
 return input;
}
function date(value){
 if(!value)return '';
 if(!isDate(value))throw Error('Enter a valid date.');
 return value;
}
function url(value){
 const input=text(value??'',500);
 if(!input)return '';
 let parsed;
 try{parsed=new URL(input);}catch{throw Error('Enter a valid website link.');}
 if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)throw Error('Enter a valid website link.');
 return parsed.href;
}
function metric(input){
 const result={unit:text(input.unit,70,true),action:input.action};
 if(!Object.hasOwn(usageActions,result.action))throw Error('Select a valid usage action.');
 for(const key of ['free','included','daily','monthly','annual','current','increment','maximum'])result[key]=numeric(input[key],4);
 if(decimal(result.increment,4)===0n)throw Error('Billing increment must be greater than zero.');
 result.price=numeric(input.price,6);
 result.minimum=numeric(input.minimum);
 return result;
}
function service(input){
 const config={billing:input.billing,currency:currency(input.currency)};
 if(!Object.hasOwn(billingModels,config.billing))throw Error('Select a billing frequency.');
 for(const key of ['name','provider','category'])config[key]=text(input[key],120,true);
 for(const key of ['description','purpose','plan','status','notes','method'])config[key]=text(input[key]??'',500);
 if(/(?:\d[ -]?){13,19}/.test(config.method))throw Error('Enter a payment method name without card details.');
 for(const key of ['website','pricingUrl','dashboardUrl'])config[key]=url(input[key]);
 for(const key of ['price','registration','renewalPrice','setup','fees','discount','tax','feePercent'])config[key]=numeric(input[key]);
 for(const key of ['start','lastPayment','nextPayment','expiration','renewal','trialEnd','discountEnd'])config[key]=date(input[key]);
 if((config.billing==='once'||decimal(config.registration)>0n||decimal(config.setup)>0n)&&!config.start)throw Error('Enter a start date for one-time costs.');
 config.autoRenew=input.autoRenew===true;
 config.interval=Number(input.interval||1);
 config.intervalUnit=input.intervalUnit==='days'?'days':'months';
 if(!Number.isInteger(config.interval)||config.interval<1||config.interval>3650)throw Error('Enter a valid custom billing interval.');
 if(!Array.isArray(input.metrics)||input.metrics.length>12)throw Error('Add up to 12 usage metrics.');
 config.metrics=input.metrics.map(metric);
 return config;
}

export async function projectExpenseRoutes(req,res,route,{body,invalid,json}){
 if(!route.startsWith('/api/project-expenses/'))return;
 const segment=route.slice('/api/project-expenses/'.length);
 if(segment==='projects'&&req.method==='GET'){
  const {rows}=await pool.query('SELECT * FROM expense_projects ORDER BY id');
  return json(res,200,{projects:rows});
 }
 if(segment==='projects'&&req.method==='POST'){
  const input=await body(req);
  let values;
  try{values=[text(input.name,120,true),currency(input.currency),numeric(input.monthly_budget),numeric(input.annual_budget)];}catch(error){return invalid(error.message);}
  const {rows:[project]}=await pool.query('INSERT INTO expense_projects(name,currency,monthly_budget,annual_budget) VALUES($1,$2,$3,$4) RETURNING *',values);
  return json(res,201,project);
 }
 const match=segment.match(/^([1-9]\d{0,9})(?:\/(services|rates|records|copy)(?:\/([1-9]\d{0,9}))?)?$/);
 if(!match||[match[1],match[3]].some(id=>Number(id)>2147483647))return json(res,404,{error:'Not found'});
 const [,projectId,resource,id]=match;
 const {rows:[project]}=await pool.query('SELECT * FROM expense_projects WHERE id=$1',[projectId]);
 if(!project)return json(res,404,{error:'Project not found.'});
 if(!resource&&req.method==='GET'){
  const [services,rates,records]=await Promise.all([
   pool.query('SELECT id,config,archived FROM external_services WHERE project_id=$1 ORDER BY id',[projectId]),
   pool.query('SELECT month,source,target,rate,notes,entered_at FROM project_exchange_rates WHERE project_id=$1 ORDER BY month DESC',[projectId]),
   pool.query('SELECT service_id,month,paid,snapshot FROM project_expense_records WHERE project_id=$1 ORDER BY month DESC,service_id',[projectId])
  ]);
  return json(res,200,{project,services:services.rows,rates:rates.rows,records:records.rows});
 }
 if(!resource&&req.method==='PUT'){
  const input=await body(req);
  let values;
  try{values=[text(input.name,120,true),numeric(input.monthly_budget),numeric(input.annual_budget)];}catch(error){return invalid(error.message);}
  await pool.query('UPDATE expense_projects SET name=$2,monthly_budget=$3,annual_budget=$4 WHERE id=$1',[projectId,...values]);
  return json(res,200,{ok:true});
 }
 if(resource==='services'&&['POST','PUT'].includes(req.method)){
  const input=await body(req);
  if(id&&typeof input.archived==='boolean'){
   const result=await pool.query('UPDATE external_services SET archived=$3 WHERE project_id=$1 AND id=$2',[projectId,id,input.archived]);
   return json(res,result.rowCount?200:404,{ok:!!result.rowCount});
  }
  let config;
  try{config=service(input);}catch(error){return invalid(error.message);}
  if(id){
   const result=await pool.query('UPDATE external_services SET config=$3 WHERE project_id=$1 AND id=$2',[projectId,id,config]);
   return json(res,result.rowCount?200:404,{ok:!!result.rowCount});
  }
  const {rows:[created]}=await pool.query('INSERT INTO external_services(project_id,config) VALUES($1,$2) RETURNING id',[projectId,config]);
  return json(res,201,created);
 }
 if(resource==='rates'&&req.method==='PUT'){
  const input=await body(req);
  let source,rate,notes;
  try{
   source=currency(input.source);rate=numeric(input.rate,8);notes=text(input.notes??'',500);
   if(source===project.currency||decimal(rate,8)===0n||!monthValid(input.month))throw Error('Enter the month and a positive rate for another currency.');
  }catch(error){return invalid(error.message);}
  await pool.query(`INSERT INTO project_exchange_rates(project_id,month,source,target,rate,notes)
   VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(project_id,month,source,target)
   DO UPDATE SET rate=EXCLUDED.rate,notes=EXCLUDED.notes,entered_at=NOW()`,[projectId,input.month,source,project.currency,rate,notes]);
  return json(res,200,{ok:true});
 }
 if(resource==='copy'&&req.method==='POST'){
  const input=await body(req);
  if(!monthValid(input.month))return invalid('Enter a valid month.');
  const previous=new Date(input.month+'-01T00:00:00Z');
  previous.setUTCMonth(previous.getUTCMonth()-1);
  const result=await pool.query(`INSERT INTO project_expense_records(project_id,service_id,month,snapshot,paid)
   SELECT r.project_id,r.service_id,$2, (r.snapshot-'actual'-'paymentCurrency'-'estimateRate'-'corrections'-'paymentDate'-'rate'-'rateMonth'-'converted'-'estimate'-'usage') ||
   jsonb_build_object('usage', '{}'::jsonb),false
   FROM project_expense_records r JOIN external_services s ON s.id=r.service_id AND s.project_id=r.project_id
   WHERE r.project_id=$1 AND r.month=$3 AND NOT s.archived AND r.snapshot->'config'->>'billing'<>'once'
   ON CONFLICT DO NOTHING`,[projectId,input.month,previous.toISOString().slice(0,7)]);
  return json(res,200,{copied:result.rowCount});
 }
 if(resource==='records'&&id&&req.method==='PUT'){
  const input=await body(req);
  if(!monthValid(input.month))return invalid('Enter a valid month.');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const {rows:[item]}=await client.query('SELECT config,archived FROM external_services WHERE project_id=$1 AND id=$2 FOR UPDATE',[projectId,id]);
   if(!item){await client.query('ROLLBACK');return json(res,404,{error:'Service not found.'});}
   const {rows:[existing]}=await client.query('SELECT snapshot,paid FROM project_expense_records WHERE project_id=$1 AND service_id=$2 AND month=$3',[projectId,id,input.month]);
   const correction=input.correction===true;
   const audit=existing?.snapshot.corrections??[];
   if(correction&&(!existing?.paid||input.revision!==audit.length)){
    await client.query('ROLLBACK');
    return json(res,409,{error:'Payment changed. Refresh and try again.'});
   }
   if(!correction&&(item.archived||existing?.paid)){
    await client.query('ROLLBACK');return json(res,409,{error:'Archived services and confirmed payments cannot be changed.'});
   }
   const config=structuredClone(existing?.snapshot.config??item.config);
   const paid=correction||input.paid===true;
   let actual,paymentCurrency,paymentDate,notes,usage,extra,estimate,reason;
   try{
    if(input.price!==undefined&&input.price!=='')config.price=numeric(input.price);
    actual=paid?numeric(input.actual):null;
    paymentCurrency=paid?currency(input.paymentCurrency??config.currency):null;
    paymentDate=paid?date(input.paymentDate):'';
    if(paid&&(!paymentDate||input.actual===''||input.actual==null))throw Error('Enter the paid amount and payment date.');
    if(correction)reason=text(input.reason,500,true);
    notes=text(input.notes??'',500);
    extra=numeric(input.extra);
    usage=Object.fromEntries(config.metrics.map((metric,index)=>[index,numeric(input.usage?.[index]??metric.current,4)]));
    estimate=estimateService(config,input.month,usage).total+decimal(extra);
   }catch(error){return invalid(error.message);}
   const rateMonth=input.rateMonth||input.month;
   if(!monthValid(rateMonth)||rateMonth>input.month)return invalid('Select the expense month or a previous exchange rate.');
   const source=paymentCurrency??config.currency;
   const sources=[...new Set([source,config.currency])].filter(code=>code!==project.currency);
   const {rows:rates}=sources.length?await client.query(`SELECT source,month,rate FROM project_exchange_rates
    WHERE project_id=$1 AND target=$2 AND source=ANY($3::text[]) AND month=ANY($4::text[])`,
    [projectId,project.currency,sources,[input.month,rateMonth]]):{rows:[]};
   const findRate=(code,month)=>code===project.currency?'1':rates.find(row=>row.source===code&&row.month===month)?.rate??null;
   const rate=findRate(source,rateMonth);
   if((paid||input.rateMonth)&&rate===null)return invalid('Enter an exchange rate or select a previous rate.');
   const estimateRate=source===config.currency?rate:findRate(config.currency,input.month);
   const converted=convert(paid?decimal(actual):estimate,rate);
   const convertedValue=converted===null?null:String(converted);
   let snapshot={config,usage,extra,estimate:String(estimate),actual,paymentCurrency,paymentDate,notes,rate,estimateRate,
    rateMonth:rate?rateMonth:null,converted:convertedValue};
   if(correction){
    const {actual:previousAmount,paymentDate:previousDate,rate:previousRate,rateMonth:previousMonth,
     converted:previousConverted}=existing.snapshot;
    snapshot={...existing.snapshot,actual,paymentCurrency,paymentDate,rate,rateMonth,converted:convertedValue,
     estimateRate:Object.hasOwn(existing.snapshot,'estimateRate')?existing.snapshot.estimateRate:previousRate,
     corrections:[...audit,{reason,correctedAt:new Date().toISOString(),actual:previousAmount,paymentDate:previousDate,
      paymentCurrency:existing.snapshot.paymentCurrency??config.currency,rate:previousRate,
      rateMonth:previousMonth,converted:previousConverted}]};
   }
   await client.query(`INSERT INTO project_expense_records(project_id,service_id,month,snapshot,paid) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(project_id,service_id,month) DO UPDATE SET snapshot=EXCLUDED.snapshot,paid=EXCLUDED.paid`,
    [projectId,id,input.month,snapshot,paid]);
   await client.query('COMMIT');
   return json(res,200,{ok:true});
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
 }
 return json(res,404,{error:'Not found'});
}
