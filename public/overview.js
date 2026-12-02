import {businessDate,financials,isLowStock} from './business-model.js';
import {formatMoney,locale,translate} from './i18n.js';

export function overview(data,esc){
 const zone=data.settings?.time_zone;
 const today=businessDate(undefined,zone);
 const month=today.slice(0,7);
 const sales=financials(data,month);
 const orders=data.orders??[];
 const orderCount=orders.filter(order=>businessDate(order.date,zone).startsWith(month)).length;
 const needsReply=data.conversations.filter(chat=>chat.status==='Needs reply').length;
 const failures=(data.chatJobs??[]).filter(job=>job.state==='failed').length;
 const low=data.products.filter(product=>isLowStock(product,data.settings));
 const paid=orders.filter(order=>order.status==='Paid');
 const totals=new Map();
 for(const order of paid){
  if(!businessDate(order.paid_at??order.date,zone).startsWith(month))continue;
  const total=totals.get(order.product_id)??{units:0,cents:0};
  total.units+=order.quantity;
  total.cents+=order.quantity*Math.round(order.unit_price*100);
  totals.set(order.product_id,total);
 }
 const best=data.products.filter(product=>totals.has(product.id))
  .sort((a,b)=>totals.get(b.id).units-totals.get(a.id).units).slice(0,3);
 const metrics=[
  ['Paid sales this month',formatMoney(sales.revenue),'↗'],
  ['Orders this month',orderCount.toLocaleString(locale()),'▤'],
  ['Conversations waiting for a reply',needsReply.toLocaleString(locale()),'◌'],
  ['Net profit / loss',formatMoney(sales.net),'◫']
 ];
 return `<div class="heading dashboard-title"><h1>Business overview</h1><time datetime="${month}" dir="ltr">${month}</time></div>
 <div class="metrics overview-metrics">${metrics.map(([label,value,icon])=>`
  <article class="metric"><span class="overview-symbol" aria-hidden="true">${icon}</span>
  <strong><bdi>${value}</bdi></strong><small>${label}</small></article>`).join('')}</div>
 <div class="overview-grid">
  <section class="card overview-panel"><h2>Sales in the last 7 days</h2>${salesChart(paid,today,zone,esc)}</section>
  <div class="overview-side">
   <section class="card overview-panel"><h2>Needs attention</h2><div class="overview-alerts">
    <button class="overview-alert stock-alert-tone" data-go="warehouse" data-stock-attention data-jump="warehouse-stock"><span>Low-stock products</span><strong>${low.length.toLocaleString(locale())}</strong></button>
    <button class="overview-alert reply-alert-tone" data-go="inbox" data-open-needs-reply><span>Conversations waiting for a reply</span><strong>${needsReply.toLocaleString(locale())}</strong></button>
    ${failures?`<button class="overview-alert failure-alert-tone" data-go="inbox"><span>Assistant replies failed</span><strong>${failures.toLocaleString(locale())}</strong></button>`:''}
   </div></section>
   <section class="card overview-panel"><h2>Top products this month</h2>
    ${best.length?`<ul class="overview-products">${best.map(product=>{const total=totals.get(product.id);return `<li><div>
      <b data-user-content>${esc(product.name)}</b><small>${total.units.toLocaleString(locale())} <span>Units</span></small>
      </div><bdi>${formatMoney(total.cents/100)}</bdi></li>`;}).join('')}</ul>`:'<p>No paid orders this month.</p>'}
   </section>
  </div>
 </div>
 <div class="top-actions overview-tools">
  ${data.products.length?'<button data-create="order">Record sale</button>':''}
  <button data-go="expenses" data-jump="business-expense">Record expense</button>
  <button data-go="cash">Cash flow</button>
  <button id="export">↗ Export report</button>
 </div>`;
}

function salesChart(orders,today,zone,esc){
 const lastDay=Date.parse(today+'T00:00:00Z');
 const days=new Map(Array.from({length:7},(_,index)=>[
  new Date(lastDay-(6-index)*86400000).toISOString().slice(0,10),0
 ]));
 for(const order of orders){
  const day=businessDate(order.paid_at??order.date,zone);
  if(days.has(day))days.set(day,days.get(day)+order.quantity*Math.round(order.unit_price*100));
 }
 const maximum=Math.max(1,...days.values());
 const points=[...days].map(([day,cents],index)=>({day,cents,x:35+index*95,y:202-cents/maximum*172}));
 const line=points.map(({x,y})=>x+','+y).join(' ');
 const formatter=new Intl.DateTimeFormat(locale(),{weekday:'short',timeZone:'UTC'});
 return `<svg class="sales-curve" viewBox="0 0 640 223" aria-hidden="true">
  <defs><linearGradient id="sales-fill" x2="0" y2="1"><stop stop-color="#27704a" stop-opacity=".22"/><stop offset="100%" stop-color="#27704a" stop-opacity=".04"/></linearGradient></defs>
  ${[30,73,116,159,202].map(y=>`<path d="M35 ${y}H605" class="sales-gridline"/>`).join('')}
  <polygon points="35,202 ${line} 605,202" fill="url(#sales-fill)"/>
  <polyline points="${line}" class="sales-line"/>
  ${points.map(({x,y,cents,day})=>`<circle cx="${x}" cy="${y}" r="4"><title>${esc(day+' · '+formatMoney(cents/100))}</title></circle>`).join('')}
 </svg><ol class="sales-days" dir="ltr">${points.map(({day,cents})=>`<li dir="auto"><span>${esc(formatter.format(new Date(day)))}</span><bdi>${formatMoney(cents/100)}</bdi></li>`).join('')}</ol>
 ${maximum===1&&points.every(point=>!point.cents)?`<p class="sales-empty">${translate('No paid sales in this period.')}</p>`:''}`;
}
