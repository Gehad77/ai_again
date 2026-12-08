export const billingModels={
 free:'Free',daily:'Daily',weekly:'Weekly',monthly:'Monthly',quarterly:'Quarterly',
 semiannual:'Semi-annually',annual:'Annually',biennial:'Every two years',custom:'Custom interval',
 once:'One-time payment',paygo:'Pay-as-you-go',usage:'Usage-based',hybrid:'Hybrid billing'
};
export const usageActions={
 charge:'Additional usage charges',suspend:'Service suspension',manual:'Manual upgrade',
 automatic:'Automatic provider upgrade',unknown:'Unknown'
};

export function decimal(value,places=2){
 const input=String(value??'');
 const pattern=new RegExp(`^\\d{1,10}(?:\\.\\d{1,${places}})?$`);
 if(!pattern.test(input))throw new RangeError('Enter a valid nonnegative number.');
 const [whole,fraction='']=input.split('.');
 return BigInt(whole+fraction.padEnd(places,'0'));
}
const round=(numerator,denominator)=>(numerator+denominator/2n)/denominator;
const ceil=(numerator,denominator)=>(numerator+denominator-1n)/denominator;
const percent=(amount,rate)=>round(amount*decimal(rate),10000n);
export function amount(cents){
 const absolute=cents<0n?-cents:cents;
 return `${cents<0n?'-':''}${absolute/100n}.${String(absolute%100n).padStart(2,'0')}`;
}

export function usageCost(metric,current=metric.current){
 const used=decimal(current,4);
 const free=decimal(metric.free,4);
 const included=decimal(metric.included,4);
 const excess=used>free+included?used-free-included:0n;
 let charge=0n;
 if(excess&&metric.action==='charge'){
  const increment=decimal(metric.increment,4);
  charge=ceil(excess,increment)*decimal(metric.price,6);
  charge=round(charge,10000n);
  const minimum=decimal(metric.minimum);
  if(charge<minimum)charge=minimum;
 }
 return {charge,remainingFree:free>used?free-used:0n,remaining:free+included>used?free+included-used:0n,excess};
}

export function estimateService(service,month,usage={}){
 const [year,index]=month.split('-').map(Number);
 const days=BigInt(new Date(Date.UTC(year,index,0)).getUTCDate());
 const starts=service.start?.slice(0,7);
 const ends=service.expiration?.slice(0,7);
 if((starts&&month<starts)||(ends&&month>ends)||(service.billing==='once'&&month!==starts))return {fixed:0n,variable:0n,once:0n,total:0n};
 const price=decimal(service.price);
 const monthShare=(cost,months)=>{
  const position=BigInt(year*12+index-1)%months;
  return round(cost*(position+1n),months)-round(cost*position,months);
 };
 const divisor={monthly:1n,quarterly:3n,semiannual:6n,annual:12n,biennial:24n};
 let fixed=0n;
 if(service.billing==='daily')fixed=price*days;
 else if(service.billing==='weekly')fixed=round(price*days,7n);
 else if(service.billing==='custom')fixed=service.intervalUnit==='days'?round(price*days,BigInt(service.interval)):monthShare(price,BigInt(service.interval));
 else if(service.billing==='hybrid')fixed=price;
 else if(divisor[service.billing])fixed=monthShare(price,divisor[service.billing]);
 const initial=starts===month;
 if(service.renewal&&decimal(service.renewalPrice)>0n&&service.renewal.slice(0,7)<=month&&divisor[service.billing]){
  fixed=monthShare(decimal(service.renewalPrice),divisor[service.billing]);
 }
 let once=initial?decimal(service.setup)+decimal(service.registration):0n;
 if(service.billing==='once'&&initial)once+=price;
 const variable=service.metrics.reduce((sum,metric,index)=>sum+usageCost(metric,usage[index]??metric.current).charge,0n);
 const extras=decimal(service.fees)+percent(fixed+variable,service.feePercent);
 const discount=!service.discountEnd||month<=service.discountEnd.slice(0,7)?decimal(service.discount):0n;
 const recurring=fixed+variable+extras;
 const taxable=recurring+once>discount?recurring+once-discount:0n;
 return {fixed,variable,once,total:taxable+percent(taxable,service.tax)};
}

export function convert(cents,rate){
 return rate==null?(cents===0n?0n:null):round(cents*decimal(rate,8),100000000n);
}
