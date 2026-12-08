import {businessDate} from './business-model.js';
import {billingModels,usageActions,estimateService,decimal,amount,convert,usageCost} from './project-cost-model.js';
import {locale,translate} from './i18n.js';

const endpoint='/api/project-expenses/';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const fmt=(cents,currency)=>new Intl.NumberFormat(locale(),{style:'currency',currency}).format(amount(cents));
const nextMonth=(month,delta)=>{
 const date=new Date(month+'-01T00:00:00Z');
 date.setUTCMonth(date.getUTCMonth()+delta);
 return date.toISOString().slice(0,7);
};
const categories=['Domain registration','Email services','Web hosting','Cloud computing','VPS and dedicated servers','Database','Object storage','Video hosting','CDN','Security','AI and LLM APIs','SMS services','Payment gateways','Analytics','Marketing tools','Monitoring','Development tools','Software subscriptions','Licenses','Other'];
const providers=['Cloudflare','Namecheap','Resend','Amazon SES','Google Cloud','AWS','Azure','DigitalOcean','Hetzner','Vercel','OpenAI','Anthropic','DeepSeek'];
const units=['Emails','SMS messages','GB','TB','API requests','Input tokens','Output tokens','CPU hours','GPU hours','Storage hours','Bandwidth','Users','Seats','Transactions','Minutes','Video hours'];
const list=(id,items)=>`<datalist id="${id}">${items.map(value=>`<option value="${esc(value)}"></option>`).join('')}</datalist>`;
const options=(items,chosen)=>Object.entries(items).map(([value,label])=>`<option value="${esc(value)}" ${chosen===value?'selected':''}>${esc(label)}</option>`).join('');
const fieldHelp={
 name:"A name you recognize in your reports.",
 provider:"The company you pay for this service. Suggestions are optional.",
 category:"Group similar costs for comparison, such as hosting, email or AI.",
 plan:"The package listed on your invoice, such as Basic or Pro.",
 price:"The price for one billing cycle, before separate fees and taxes.",
 renewalPrice:"Enter a different renewal price with its renewal date.",
 registration:"A registration fee charged once on the start date.",
 setup:"A setup fee charged once on the start date.",
 fees:"Recurring fixed extras you pay each month.",
 feePercent:"A percentage charged on the subscription and usage costs.",
 tax:"Enter 14 for a 14% tax if applicable.",
 discount:"Enter the discount amount in the original currency.",
 discountEnd:"After this month the discount stops applying.",
 start:"Costs start in this month, including any one-time fees.",
 nextPayment:"The next date the provider expects payment.",
 renewal:"The date the provider renews your subscription.",
 expiration:"The last month included in the estimate.",
 unit:"For example, emails, GB, seats or API requests.",
 current:"Enter the quantity you expect to use this month.",
 free:"Units you can use before charges or plan allowance.",
 included:"Extra units already covered by your paid plan.",
 daily:"The provider’s maximum for a single day.",
 monthly:"The limit used to flag too much monthly usage.",
 annual:"The provider’s maximum for the year.",
 maximum:"The highest usage supported by the provider.",
 increment:"Enter 1000 if the provider bills extra usage in blocks of 1000 units.",
 minimum:"The least charged when paid overage applies.",
 interval:"Enter 3 and choose months for a charge every three months.",
 actual:"Enter what you actually paid, in the payment currency.",
 paymentDate:"The date the money was paid.",
 extra:"Extra charges for this service in this month.",
};
const field=(label,name,value='',attributes='',help=fieldHelp[name])=>`<label>${label}<input name="${name}" value="${esc(value)}" ${attributes}>${help?`<small>${help}</small>`:''}</label>`;
const numeric=(label,name,value='0',precision=2,help)=>field(label,name,value,`type="number" min="0" step="${10**-precision}" inputmode="decimal"`,help);
const date=(label,name,value)=>field(label,name,value,'type="date"');
const currency=(label,name,value)=>field(label,name,value,'pattern="[A-Z]{3}" maxlength="3" dir="ltr" placeholder="EGP" required','Enter the code on your invoice, such as USD or EGP.');
const box=(title,content)=>`<section class="card project-panel"><h2>${title}</h2>${content}</section>`;
const submit=(label='Save')=>`<div class="project-form-actions"><button class="primary" type="submit">${label}</button><p class="form-error" role="alert"></p></div>`;

function projectForm(project){
 return `<form data-project-form class="project-form">
 ${field('Project name','name',project?.name,'maxlength="120" required','')}
 ${project?`<label>Reporting currency <bdi>${esc(project.currency)}</bdi></label>`:currency('Reporting currency','currency','EGP')}
 ${numeric('Monthly budget','monthly_budget',project?.monthly_budget)}
 ${numeric('Annual budget','annual_budget',project?.annual_budget)}
 ${submit(project?'Save project':'Create project')}</form>`;
}

function metricRow(metric={}){
 return `<fieldset class="project-usage-row"><legend>Usage metric</legend>
 ${field('Measurement unit','unit',metric.unit,'maxlength="70" required list="expense-units"')}
 ${numeric('Current monthly usage','current',metric.current,4)}
 ${numeric('Free allowance','free',metric.free,4)}
 ${numeric('Included allowance','included',metric.included,4)}
 ${numeric('Daily limit','daily',metric.daily,4)}
 ${numeric('Monthly limit','monthly',metric.monthly,4)}
 ${numeric('Annual limit','annual',metric.annual,4)}
 ${numeric('Maximum supported usage','maximum',metric.maximum,4)}
 <label>Action after allowance<select name="action">${options(usageActions,metric.action??'unknown')}</select><small>Choose what your provider does if you go over the allowance.</small></label>
 ${numeric('Price per billing increment','price',metric.price,6,'Enter the charge for one increment of extra usage.')}
 ${numeric('Billing increment','increment',metric.increment??'1',4)}
 ${numeric('Minimum charge','minimum',metric.minimum)}
 <button type="button" data-remove-metric>Remove metric</button></fieldset>`;
}

function serviceEditor(item,currencyCode,month){
 const c=item?.config??{};
 return `<form data-service-form class="project-form">
 ${field('Service name','name',c.name,'required maxlength="120"')}
 ${field('Provider','provider',c.provider,'required maxlength="120" list="expense-providers"')}
 ${field('Category','category',c.category,'required maxlength="120" list="expense-categories"')}
 ${field('Plan name','plan',c.plan,'maxlength="500"')}
 ${currency('Original currency','currency',c.currency??currencyCode)}
 <label>Billing frequency<select name="billing">${options(billingModels,c.billing??'monthly')}</select><small>How often the provider charges you. For usage billing, add a usage metric.</small></label>
 <div class="project-form project-wide" data-billing-custom>
  ${field('Interval','interval',c.interval??1,'type="number" min="1" max="3650" step="1"')}
  <label>Interval unit<select name="intervalUnit">${options({months:'Months',days:'Days'},c.intervalUnit??'months')}</select></label>
 </div>
 <div class="project-form project-wide" data-billing-base>
  ${numeric('Subscription price','price',c.price)}
  ${numeric('Renewal price','renewalPrice',c.renewalPrice)}
 </div>
 ${numeric('Registration price','registration',c.registration)}
 ${numeric('Setup fees','setup',c.setup)}
 ${numeric('Monthly additional fees','fees',c.fees)}
 ${numeric('Percentage fees (%)','feePercent',c.feePercent)}
 ${numeric('Taxes (%)','tax',c.tax)}
 ${numeric('Discount amount','discount',c.discount)}
 ${date('Discount expires','discountEnd',c.discountEnd)}
 ${date('Start date','start',c.start??month+'-01')}
 ${date('Next payment','nextPayment',c.nextPayment)}
 ${date('Renewal date','renewal',c.renewal)}
 ${date('Expiration date','expiration',c.expiration)}
 <details class="project-wide"><summary>Service details</summary><div class="project-form">
  ${field('Description','description',c.description,'maxlength="500"')}
  ${field('Purpose','purpose',c.purpose,'maxlength="500"')}
  ${field('Service status','status',c.status,'maxlength="500"')}
  ${field('Provider website','website',c.website,'type="url" maxlength="500"')}
  ${field('Pricing page','pricingUrl',c.pricingUrl,'type="url" maxlength="500"')}
  ${field('Provider dashboard','dashboardUrl',c.dashboardUrl,'type="url" maxlength="500"')}
  ${date('Last payment','lastPayment',c.lastPayment)}
  ${date('Free trial expires','trialEnd',c.trialEnd)}
  ${field('Payment method label','method',c.method,'maxlength="500"')}
  ${field('Notes','notes',c.notes,'maxlength="500"')}
  <label><input type="checkbox" name="autoRenew" ${c.autoRenew?'checked':''}> Automatic renewal</label>
 </div></details>
 <details class="project-wide" data-usage-details ${c.metrics?.length?'open':''}><summary>Usage and limits</summary>
  <div data-metrics>${(c.metrics??[]).map(metricRow).join('')}</div>
  <button type="button" data-add-metric>Add usage metric</button>
 </details>
 ${submit('Save service')}</form>`;
}

function rateFor(details,source,month){
 return source===details.project.currency?'1':details.rates.find(rate=>rate.source===source&&rate.month===month)?.rate??null;
}

export function figures(details,month,services,useSelectedRate=false){
 const totals={estimate:0n,paid:0n,fixed:0n,variable:0n,once:0n,forecast:0n,missing:0,forecastMissing:0,
  estimatedCount:0,forecastCount:0,estimatedByCurrency:new Map(),forecastByCurrency:new Map(),paidByCurrency:new Map()};
 const add=(map,code,value)=>map.set(code,(map.get(code)??0n)+value);
 for(const service of services){
  const record=details.records.find(row=>row.month===month&&row.service_id===service.id);
  if(record?.paid&&record.snapshot.converted!=null){
   const snap=record.snapshot;
   totals.paid+=BigInt(snap.converted);
   add(totals.paidByCurrency,snap.paymentCurrency??snap.config.currency,decimal(snap.actual));
  }
  if(service.archived)continue;
  const config=service.config;
  const rate=rateFor(details,config.currency,month);
  const estimate=estimateService(config,month);
  const converted=convert(estimate.total,rate);
  if(converted===null)totals.missing++;
  else{totals.estimate+=converted;totals.estimatedCount++;}
  add(totals.estimatedByCurrency,config.currency,estimate.total);
  for(const key of ['fixed','variable','once'])totals[key]+=convert(estimate[key],rate)??0n;
  for(let offset=0;offset<12;offset++){
   const period=nextMonth(month,offset);
   const planned=offset===0?estimate.total:estimateService(config,period).total;
   const forecastRate=rateFor(details,config.currency,period)??(useSelectedRate?rate:null);
   const projected=convert(planned,forecastRate);
   if(projected===null)totals.forecastMissing++;
   else{totals.forecast+=projected;totals.forecastCount++;}
   add(totals.forecastByCurrency,config.currency,planned);
  }
 }
 return totals;
}

function recordForm(details,item,month){
 const existing=details.records.find(row=>row.service_id===item.id&&row.month===month);
 const snap=existing?.snapshot;
 const config=snap?.config??item.config;
 return `<form data-record-form="${item.id}" data-service-currency="${esc(config.currency)}" data-saved-rate-month="${esc(snap?.rateMonth)}" class="project-form">
 <p class="project-wide" dir="ltr">${month} · ${esc(config.currency)}</p>
 ${field('Price for this month','price',config.price,'type="number" min="0" step="0.01"','Use a different price for this month if your bill changed.')}
 ${numeric('Additional charges','extra',snap?.extra)}
 ${config.metrics.map((m,index)=>field(esc(m.unit),'usage-'+index,snap?.usage?.[index]??m.current,'type="number" min="0" step="0.0001"')).join('')}
 <label data-payment-rate>Exchange rate month<select name="rateMonth"></select></label>
 <label>Payment status<select name="paid">${options({no:'Unpaid',yes:'Paid'},'no')}</select><small>Keep it unpaid for an estimate. Choose paid to record a real payment.</small></label>
 ${currency('Payment currency','paymentCurrency',config.currency)}
 ${field('Actual paid amount','actual','','type="number" min="0" step="0.01"')}
 ${date('Payment date','paymentDate')}
 <p class="project-wide" data-payment-preview role="status" hidden></p>
 ${field('Notes','notes',snap?.notes,'maxlength="500"')}
 ${submit('Save monthly record')}</form>`;
}

function correctionForm(row){
 const snap=row.snapshot;
 const source=snap.paymentCurrency??snap.config.currency;
 return `<form data-record-form="${row.service_id}" data-record-month="${row.month}" data-correction="${snap.corrections?.length??0}"
  data-service-currency="${source}" data-saved-rate-month="${esc(snap.rateMonth)}" class="project-form">
  <input type="hidden" name="paid" value="yes">
  <p class="project-wide"><span>Previously recorded amount</span> <bdi>${fmt(decimal(snap.actual),source)}</bdi></p>
  ${currency('Payment currency','paymentCurrency',source)}
  ${field('Actual paid amount','actual',snap.actual,'type="number" min="0" step="0.01"')}
  ${date('Payment date','paymentDate',snap.paymentDate)}
  <label data-payment-rate>Exchange rate month<select name="rateMonth"></select></label>
  ${field('Reason for correction','reason','','maxlength="500" required')}
  <p class="project-wide" data-payment-preview role="status"></p>
  ${submit('Save correction')}</form>`;
}

function history(details,month){
 const previous=nextMonth(month,-1);
 const records=details.records.filter(row=>[month,previous].includes(row.month));
 const ccy=details.project.currency;
 const available=details.services.filter(item=>!item.archived&&
  !records.some(row=>row.service_id===item.id&&row.month===month&&row.paid));
 return box('Expense history',`<p>Saved amounts keep their original price and exchange rate.</p>
 <div class="project-selector">
 ${available.length?`<label>Service name<select data-history-service>
 ${available.map(item=>`<option value="${item.id}" data-user-content>${esc(item.config.name)}</option>`).join('')}</select></label>
 <button type="button" class="primary" data-history-add>Record an expense</button>`:
 details.services.some(item=>!item.archived)?'<p>All active services have a confirmed payment for this month. Choose another month to add a record.</p>':
 '<button type="button" class="primary" data-service-new>Add service</button>'}
 </div>
 <div class="table-wrap"><table><thead><tr><th>Service name</th><th>Month</th><th>Original amount</th><th>Reporting amount</th><th>Exchange rate</th><th>Payment status</th><th>Compared with previous month</th><th>Actions</th></tr></thead><tbody>
 ${records.map(row=>{
  const snap=row.snapshot;
  const amountInCurrency=snap.actual!=null?decimal(snap.actual):BigInt(snap.estimate??'0');
  const before=row.month===month&&records.find(other=>other.month===previous&&other.service_id===row.service_id);
  const difference=before?.snapshot.converted!=null&&snap.converted!=null?BigInt(snap.converted)-BigInt(before.snapshot.converted):null;
  const beforeAmount=before?.snapshot.actual!=null?decimal(before.snapshot.actual):
    before?.snapshot.estimate!=null?BigInt(before.snapshot.estimate):null;
  const originalCurrency=snap.paymentCurrency??snap.config.currency;
  const sameCurrency=beforeAmount!==null&&(before.snapshot.paymentCurrency??before.snapshot.config.currency)===originalCurrency&&snap.estimate!=null;
  const change=difference===null||BigInt(before.snapshot.converted)===0n?'':new Intl.NumberFormat(locale(),{style:'percent',maximumFractionDigits:1})
    .format(Number(difference)/Number(before.snapshot.converted));
  return `<tr><td data-user-content>${esc(snap.config.name)}</td><td>${row.month}</td><td>${snap.estimate!=null||row.paid?fmt(amountInCurrency,originalCurrency):'—'}</td>
  <td>${snap.converted!=null?fmt(BigInt(snap.converted),ccy):'—'}</td><td><bdi>${esc(snap.rate??'—')}</bdi></td>
  <td>${row.paid?'Paid':'Unpaid'}</td><td>${difference===null?'—':fmt(difference,ccy)} ${change?`<bdi>(${change})</bdi>`:''}
  ${sameCurrency&&originalCurrency!==ccy?`<small>${fmt(amountInCurrency-beforeAmount,originalCurrency)}</small>`:''}</td>
  <td>${row.paid?`<button type="button" data-correct-payment="${row.service_id}" data-record-month="${row.month}">Correct payment</button>
  ${snap.corrections?.length?`<small>Corrected payment</small>`:''}`:''}</td></tr>`;
 }).join('')||'<tr><td colspan="8">No saved monthly records.</td></tr>'}</tbody></table></div>`);
}

export async function openProjectExpenses(root,api){
 let projectId,details,projects=[],selectedMonth=businessDate().slice(0,7);
 let serviceDraft=null,dialog=null,useSelectedRate=false;
 const request=(path,method,data)=>api(endpoint+path,{method,body:JSON.stringify(data)});
 const update=async()=>{
  if(!root.isConnected)return;
  details=projectId?await api(endpoint+projectId):null;
  if(root.isConnected)render();
 };
 function render(){
  const project=details?.project;
  const month=selectedMonth;
  const services=details?.services.filter(item=>!item.archived||details.records.some(row=>row.service_id===item.id&&row.month===month))??[];
  const totals=project?figures(details,month,services,useSelectedRate):null;
  const displays=(value,missing=0,count=1)=>missing&&!count?'Exchange rate required':fmt(value,project.currency)+(missing?' *':'');
  const originals=map=>map?[...map].filter(([code])=>code!==project.currency)
   .map(([code,value])=>`<small><bdi>${fmt(value,code)}</bdi></small>`).join(''):'';
  const monthlyBudget=project?decimal(project.monthly_budget):0n;
  const annualBudget=project?decimal(project.annual_budget):0n;

  root.innerHTML=`<div class="heading"><h1>Project Expenses &amp; Subscriptions</h1></div>
  <div class="project-selector"><label>Project <select data-project-select>${options(Object.fromEntries(projects.map(item=>[item.id,item.name])),String(projectId??''))}</select></label>
   <label>Month <input type="month" data-project-month value="${month}"></label>
   <button data-project-new type="button" class="primary">New project</button></div>
  ${!project?box('Create your first project',projectForm()):`
   <div class="metrics project-summary">${[
    ['Estimated monthly expenses',displays(totals.estimate,totals.missing,totals.estimatedCount),totals.estimatedByCurrency],
    ['12-month forecast',displays(totals.forecast,totals.forecastMissing,totals.forecastCount),totals.forecastByCurrency],
    ['Actual paid expenses',displays(totals.paid),totals.paidByCurrency],
    ['Fixed charges',displays(totals.fixed,totals.missing,totals.estimatedCount)],
    ['Variable charges',displays(totals.variable,totals.missing,totals.estimatedCount)],
    ['One-time charges',displays(totals.once,totals.missing,totals.estimatedCount)],
    ['Monthly budget',monthlyBudget?fmt(monthlyBudget,project.currency):'Budget not set'],
    ['Remaining monthly budget',monthlyBudget?fmt(monthlyBudget-totals.paid,project.currency):'—'],
    ['Annual budget',annualBudget?fmt(annualBudget,project.currency):'Budget not set'],
    ['Active services',details.services.filter(item=>!item.archived).length]
   ].map(([label,value,map])=>`<article class="metric"><div>${label}</div><strong><bdi>${value}</bdi></strong>${originals(map)}</article>`).join('')}</div>
   <p class="project-estimate-note">Recurring prices are spread across their billing period. Actual payments appear separately.</p>
   <label><input type="checkbox" data-forecast-rate ${useSelectedRate?'checked':''}> Use the selected month’s rate for missing forecast months</label>
   ${totals.missing||totals.forecastMissing?'<p class="notice">Reporting totals can be incomplete when an exchange rate is missing. Original amounts remain visible.</p>':''}
   ${box('External services',`<div class="project-toolbar"><button type="button" class="primary" data-service-new>Add service</button>
    <button type="button" data-copy-month>Copy previous month</button><p data-project-status role="status"></p></div>
    <div class="table-wrap"><table><thead><tr><th>Service name</th><th>Provider</th><th>Plan name</th><th>Billing frequency</th><th>Current subscription price</th><th>Current monthly estimate</th><th>12-month forecast</th><th>Next payment</th><th>Actions</th></tr></thead><tbody>
    ${details.services.map(item=>{
     const record=details.records.find(row=>row.service_id===item.id&&row.month===month);
     const c=item.config;
     const estimate=estimateService(c,month);
     const currentEquivalent=convert(estimate.total,rateFor(details,c.currency,month));
     const paid=record?.paid?record.snapshot:null;
     const annual=Array.from({length:12},(_,offset)=>estimateService(c,nextMonth(month,offset)).total).reduce((a,b)=>a+b,0n);
     const next=c.nextPayment||c.renewal||c.trialEnd||c.expiration;
     return `<tr><td><b data-user-content>${esc(c.name)}</b><small data-user-content>${esc(c.category)}</small></td>
      <td data-user-content>${esc(c.provider)}</td><td data-user-content>${esc(c.plan||'—')}</td><td>${billingModels[c.billing]}</td>
      <td><bdi>${fmt(decimal(c.price),c.currency)}</bdi></td><td><bdi>${fmt(estimate.total,c.currency)}</bdi>
      ${c.currency===project.currency?'':currentEquivalent===null?'<small>Exchange rate required</small>':
       `<small><bdi>${fmt(currentEquivalent,project.currency)}</bdi></small>`}
      ${c.metrics.map(m=>{
       const current=m.current;
       const result=usageCost(m,current);
       return `<small><bdi data-user-content>${esc(m.unit)}</bdi> <bdi>${esc(current)}${Number(m.monthly)?' / '+esc(m.monthly):''}</bdi>
        ${Number(m.monthly)&&Number(current)>Number(m.monthly)?'<span>Above monthly limit</span>':''} · ${fmt(result.charge,c.currency)}</small>
        <small><span>Remaining allowance</span> <bdi>${(Number(result.remaining)/10000).toLocaleString(locale())}</bdi></small>`;
      }).join('')}</td><td>${fmt(annual,c.currency)}</td><td><bdi>${esc(next||'—')}</bdi></td>
      <td><div class="project-toolbar">${item.archived?'<span>Archived</span>':`
       <button data-service-edit="${item.id}">Edit</button><button data-service-duplicate="${item.id}">Duplicate</button>
       ${paid?`<div><span>Paid</span> <bdi>${fmt(decimal(paid.actual),paid.paymentCurrency??paid.config.currency)}</bdi>
        ${paid.converted!=null&&(paid.paymentCurrency??paid.config.currency)!==project.currency?
         `<small><bdi>${fmt(BigInt(paid.converted),project.currency)}</bdi></small>`:''}</div>`:`<button data-record-edit="${item.id}">Monthly record</button>`}
       <button data-archive-service="${item.id}">Archive</button>`}
       ${c.website?`<a class="site-button" href="${esc(c.website)}" target="_blank" rel="noopener noreferrer">Provider website</a>`:''}
      </div></td></tr>`;
    }).join('')||'<tr><td colspan="9">Add your first service.</td></tr>'}</tbody></table></div>`)}
   ${history(details,month)}
   ${box('Monthly exchange rates',`<form data-rate-form class="project-form">
    ${currency('Source currency','source','USD')}${field('Month','month',month,'type="month" required')}
    ${numeric('Exchange rate','rate','',8)}${field('Notes','notes','','maxlength="500"')}
    <small class="project-wide">Enter how much one unit of the source currency costs in your reporting currency.</small>
    ${submit('Save exchange rate')}</form>
    <div class="table-wrap"><table><thead><tr><th>Month</th><th>Source currency</th><th>Reporting currency</th><th>Exchange rate</th><th>Notes</th><th></th></tr></thead><tbody>
    ${details.rates.map((rate,index)=>`<tr><td>${rate.month}</td><td>${rate.source}</td><td>${rate.target}</td><td>${esc(rate.rate)}</td><td data-user-content>${esc(rate.notes)}</td><td><button data-rate-edit="${index}">Edit</button></td></tr>`).join('')}</tbody></table></div>`)}
   <details class="card project-panel"><summary>Edit project</summary>${projectForm(project)}</details>`}
  <dialog class="entry-dialog" data-expense-dialog></dialog>
  ${list('expense-providers',providers)}${list('expense-categories',categories)}${list('expense-units',units)}`;
  dialog=root.querySelector('[data-expense-dialog]');
  const forecastToggle=root.querySelector('[data-forecast-rate]');
  if(forecastToggle)forecastToggle.onchange=()=>{useSelectedRate=forecastToggle.checked;render();root.querySelector('[data-forecast-rate]').focus();};
  root.querySelector('[data-project-select]').onchange=event=>{projectId=Number(event.target.value);void guarded(update);};
  root.querySelector('[data-project-month]').onchange=event=>{
   if(event.target.value){selectedMonth=event.target.value;render();}
  };
 }
 async function guarded(work,where=root){
  try{await work();}catch(error){
   const target=where.querySelector('.form-error')??root.querySelector('[data-project-status]');
   if(target)target.textContent=translate(error.message);
   else if(root.isConnected)root.textContent=translate(error.message);
  }
 }
 function showDialog(title,content){
  dialog.innerHTML=`<div class="project-dialog"><div class="dialog-heading"><h2>${title}</h2><button type="button" data-close-expense aria-label="Close">×</button></div>${content}</div>`;
  dialog.showModal();
 }
 function syncBilling(){
  const form=dialog.querySelector('[data-service-form]');
  const billing=form.elements.billing.value;
  const custom=form.querySelector('[data-billing-custom]');
  const base=form.querySelector('[data-billing-base]');
  custom.hidden=billing!=='custom';
  base.hidden=['free','paygo','usage'].includes(billing);
  if(billing==='once')base.querySelector('[name=renewalPrice]').closest('label').hidden=true;
  else base.querySelector('[name=renewalPrice]').closest('label').hidden=false;
 }
 function syncPayment(form,rebuildRates){
  const paid=form.elements.paid.value==='yes';
  const month=form.dataset.recordMonth??selectedMonth;
  const source=paid?form.elements.paymentCurrency.value:form.dataset.serviceCurrency;
  const target=details.project.currency;
  const rates=form.elements.rateMonth;
  const showRate=source!==target;
  const fields=['paymentCurrency','actual','paymentDate'];
  for(const name of fields){
   const control=form.elements[name];
   control.closest('label').hidden=!paid;
   control.disabled=!paid;
   control.required=paid;
  }
  rates.closest('label').hidden=!showRate;
  rates.disabled=!showRate;
  if(rebuildRates){
   const chosen=rates.value||form.dataset.savedRateMonth;
   const available=details.rates.filter(rate=>rate.source===source&&rate.month<=month);
   rates.innerHTML='<option value="">'+esc(translate('Use selected month'))+'</option>'+
    available.map(rate=>`<option value="${rate.month}">${rate.month} · ${esc(rate.rate)}</option>`).join('');
   rates.value=available.some(rate=>rate.month===chosen)?chosen:'';
  }
  const preview=form.querySelector('[data-payment-preview]');
  preview.hidden=!paid;
  preview.replaceChildren();
  if(!paid||!/^[A-Z]{3}$/.test(source)||!form.elements.actual.value)return;
  const rate=rateFor(details,source,rates.disabled?month:rates.value||month);
  let paidAmount;
  try{paidAmount=decimal(form.elements.actual.value);}catch{return;}
  const result=convert(paidAmount,rate);
  if(result===null)preview.textContent=translate('Enter an exchange rate or select a previous rate.');
  else{
   const value=document.createElement('bdi');
   value.textContent=fmt(paidAmount,source)+' = '+fmt(result,target);
   preview.append(value);
  }
 }
 root.onchange=event=>{if(event.target.matches('[data-service-form] [name=billing]'))syncBilling();};
 root.oninput=event=>{
  const form=event.target.closest('[data-record-form]');
  if(form)syncPayment(form,event.target.matches('[name=paymentCurrency],[name=paid]'));
 };

 root.onclick=event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const matched=details?.services.find(item=>item.id===Number(button.dataset.serviceEdit??button.dataset.serviceDuplicate??button.dataset.recordEdit??button.dataset.archiveService));
  if(button.matches('[data-project-new]'))showDialog('New project',projectForm());
  if(button.matches('[data-close-expense]'))dialog.close();
  if(button.matches('[data-service-new],[data-service-edit],[data-service-duplicate]')){
   serviceDraft=button.hasAttribute('data-service-edit')?matched.id:null;
   showDialog(serviceDraft?'Edit service':'Add service',serviceEditor(matched,details.project.currency,selectedMonth));
   syncBilling();
  }
  if(button.matches('[data-add-metric]')){
   const metrics=dialog.querySelector('[data-metrics]');
   if(metrics.children.length<12)metrics.insertAdjacentHTML('beforeend',metricRow());
  }
  if(button.matches('[data-remove-metric]'))button.closest('fieldset').remove();
  if(button.matches('[data-correct-payment]')){
   const row=details.records.find(record=>record.service_id===Number(button.dataset.correctPayment)&&record.month===button.dataset.recordMonth);
   if(row?.paid){
    showDialog('Correct payment',correctionForm(row));
    syncPayment(dialog.querySelector('[data-record-form]'),true);
   }
  }
  if(button.matches('[data-record-edit],[data-history-add]')){
   const item=matched??details.services.find(service=>service.id===Number(root.querySelector('[data-history-service]').value));
   showDialog('Monthly record',recordForm(details,item,selectedMonth));
   syncPayment(dialog.querySelector('[data-record-form]'),true);
  }
  if(button.matches('[data-archive-service]'))void guarded(async()=>{
   await request(projectId+'/services/'+matched.id,'PUT',{archived:true});await update();
  });
  if(button.matches('[data-copy-month]'))void guarded(async()=>{
   const result=await request(projectId+'/copy','POST',{month:selectedMonth});
   await update();
   root.querySelector('[data-project-status]').textContent=result.copied+' '+translate('records copied');
  });
  if(button.matches('[data-rate-edit]')){
   const rate=details.rates[Number(button.dataset.rateEdit)];
   const form=root.querySelector('[data-rate-form]');
   for(const key of ['source','month','rate','notes'])form.elements[key].value=rate[key];
   form.elements.rate.focus();
  }
 };
 root.onsubmit=event=>{
  event.preventDefault();
  const form=event.target;
  const button=form.querySelector('button[type=submit]');
  button.disabled=true;
  void guarded(async()=>{
   try{
    const data=Object.fromEntries(new FormData(form));
    if(form.matches('[data-project-form]')){
     if(form.closest('dialog')||!projectId){
      const created=await request('projects','POST',data);
      projectId=created.id;
     }else await request(projectId,'PUT',data);
     ({projects}=await api(endpoint+'projects'));
    }else if(form.matches('[data-service-form]')){
     data.autoRenew=form.elements.autoRenew.checked;
     data.metrics=[...form.querySelectorAll('[data-metrics] fieldset')].map(row=>Object.fromEntries(
      [...row.querySelectorAll('input,select')].map(input=>[input.name,input.value])));
     if(form.querySelector('[data-billing-base]').hidden){data.price='0';data.renewalPrice='0';}
     await request(projectId+'/services'+(serviceDraft?'/'+serviceDraft:''),serviceDraft?'PUT':'POST',data);
    }else if(form.matches('[data-rate-form]'))await request(projectId+'/rates','PUT',data);
    else if(form.matches('[data-record-form]')){
     data.month=form.dataset.recordMonth??selectedMonth;data.paid=data.paid==='yes';
     if(form.hasAttribute('data-correction')){data.correction=true;data.revision=Number(form.dataset.correction);}
     data.usage=Object.fromEntries(Object.entries(data).filter(([key])=>key.startsWith('usage-')).map(([key,value])=>[key.slice(6),value]));
     await request(projectId+'/records/'+form.dataset.recordForm,'PUT',data);
    }
    if(dialog.open)dialog.close();
    await update();
   }finally{button.disabled=false;}
  },form);
 };
 ({projects}=await api(endpoint+'projects'));
 projectId=projects[0]?.id;
 await update();
}
