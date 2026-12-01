import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {ExpansionControls,type ExpansionDraft} from '../../components/expansion-controls';
import {ExpansionResult} from '../../components/expansion-result';
const value:ExpansionDraft={targetColumns:['renamed'],filterColumn:'a',operator:'gt',value:'3',joinMode:'left',outputColumn:'total',operation:'multiply',dateColumn:'date',period:'year'};
describe('expansion controls and released results',()=>{
 it('renders persisted explicit rules with labels',()=>{for(const service of ['csv_dedupe','csv_map','csv_filter','csv_join','csv_compute','csv_period'] as const){const html=renderToStaticMarkup(createElement(ExpansionControls,{service,headers:['a','date'],columns:['a'],value,onChange:()=>{}}));expect(html.length).toBeGreaterThan(50);if(service==='csv_compute')expect(html).toContain('total');if(service==='csv_map')expect(html).toContain('renamed');}});
 it('renders actual escaped table cells and bounded preview',()=>{const html=renderToStaticMarkup(createElement(ExpansionResult,{content:JSON.stringify({serviceType:'csv_filter',format:'json',columns:['a'],rows:[['<script>']],rowCount:1})}));expect(html).toContain('&lt;script&gt;');expect(html).toContain('1 output rows');});
 it('renders real calendar totals',()=>{const html=renderToStaticMarkup(createElement(ExpansionResult,{content:JSON.stringify({serviceType:'csv_period',periods:[{period:'2024-01',rowCount:2,totals:[{column:'n',sum:42}]}]})}));expect(html).toContain('2024-01');expect(html).toContain('42');});
});
