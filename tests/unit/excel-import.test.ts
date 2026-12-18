import {it,expect} from 'vitest';
import {zipSync,strToU8} from 'fflate';
import {unpackWorkbook} from '../../lib/excel-import';
it('bounds actual expansion even when a ZIP advertises a forged tiny size',()=>{
 const bytes=zipSync({'xl/workbook.xml':strToU8('x'.repeat(600000))});
 // Forge local and central advertised uncompressed lengths. Streaming must count real output.
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let i=0;i+46<bytes.length;i++){const sig=view.getUint32(i,true);if(sig===0x04034b50)view.setUint32(i+22,1,true);if(sig===0x02014b50)view.setUint32(i+24,1,true);}
 expect(()=>unpackWorkbook(bytes)).toThrow(/actual decompressed|size does not match/);
});
it('rejects traversal and macros before parsing any worksheet',()=>{
 for(const name of ['xl/../evil.xml','xl/vbaProject.bin'])expect(()=>unpackWorkbook(zipSync({[name]:strToU8('unsafe')}))).toThrow();
});
it('reads complete XML part bytes without altering their values',()=>{
 const text='<workbook><sheet name=" exact "/></workbook>';
 expect(new TextDecoder().decode(unpackWorkbook(zipSync({'xl/workbook.xml':strToU8(text)}))['xl/workbook.xml'])).toBe(text);
});
