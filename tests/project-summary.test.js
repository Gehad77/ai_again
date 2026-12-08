import assert from 'node:assert/strict';
import test from 'node:test';
import {figures} from '../public/project-expenses-view.js';

test('project forecasts reuse current exchange rates without changing confirmed payments',()=>{
 const config={billing:'annual',price:'11.17',setup:'0',registration:'0',fees:'0',feePercent:'0',tax:'0',discount:'0',metrics:[],currency:'USD'};
 const month='2026-12';
 const services=[{id:1,config}];
 const rate={month,source:'USD',rate:'50'};
 const details={project:{currency:'EGP'},rates:[rate],records:[
  {month,service_id:1,paid:true,snapshot:{config,actual:'10',paymentCurrency:'USD',converted:'45000'}}
 ]};
 const summary=figures(details,month,services);
 assert.equal(summary.estimate,4650n);
 assert.equal(summary.forecastMissing,11);
 assert.equal(summary.paid,45000n);
 assert.equal(figures(details,month,services,true).forecast,55850n);
 rate.rate='54';
 assert.equal(figures(details,month,services,true).forecast,60318n);
 assert.equal(figures(details,month,services,true).paid,45000n);
});
