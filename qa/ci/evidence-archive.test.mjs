import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';

const makeZip=(items)=>{
  const result=spawnSync('python3',['-c',[
    'import io,json,sys,zipfile',
    'buffer=io.BytesIO()',
    'with zipfile.ZipFile(buffer,"w",compression=zipfile.ZIP_DEFLATED) as z:',
    ' for name,value in json.load(sys.stdin): z.writestr(name,value)',
    'sys.stdout.buffer.write(buffer.getvalue())',
  ].join('\n')],{input:JSON.stringify(items)});
  assert.equal(result.status,0,result.stderr?.toString());
  return result.stdout;
};
const canonical='v3-web-output/guardian-scope-webkit/evidence.json';

test('bounded archive reader accepts one approved suffix and rejects escapes, ambiguity or oversized entries',()=>{
  const valid=makeZip([['_temp/'+canonical,'{"candidate":"exact"}'],['other.txt','do not read']]);
  assert.equal(readBoundedEvidenceEntry(valid,canonical,1024).toString(),'{"candidate":"exact"}');
  for(const [archive,path,max] of [
    [makeZip([['../'+canonical,'wrong']]),canonical,1024],
    [makeZip([['x/'+canonical,'first'],['y/'+canonical,'second']]),canonical,1024],
    [valid,'../other.txt',1024],
    [valid,canonical,1],
    [valid,'/etc/passwd',1024],
  ])assert.throws(()=>readBoundedEvidenceEntry(archive,path,max),/evidence archive/i);
});
