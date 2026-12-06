import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reservedPortList, conflictPorts, hostedRunner} from './runner-ports.mjs';

test('adds fixture ports without dropping pre-existing reservations or duplicating ranges',()=>{
  assert.equal(reservedPortList('100-110,55420-55422,60000',[4300,55420,55421,55424,55425]),'100-110,55420-55422,60000,4300,55424,55425');
  assert.equal(reservedPortList('',[55421,55421,55422]),'55421,55422');
});
test('rejects invalid reservation syntax rather than overwriting kernel configuration',()=>{
  for(const value of ['1-0','65536','123,x','0','1-2-3'])assert.throws(()=>reservedPortList(value,[55421]));
});
test('reports only numeric host ports from bind failures, never raw credential-bearing lines',()=>{
  const log='postgresql://user:secret@127.0.0.1:1234/db\nBind for 0.0.0.0:55422 failed: port is already allocated\nlisten tcp [::]:55424: bind: address already in use\nfailed to bind host port 127.0.0.1:55421/tcp: address already in use\n';
  assert.deepEqual(conflictPorts(log),[55421,55422,55424]);
});
test('host mutation is restricted to the disposable hosted Linux environment',()=>{
  const valid={GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',RUNNER_OS:'Linux',RUNNER_TEMP:'/tmp/runner',LOCALAPPDATA:'/tmp/runner'};
  assert.equal(hostedRunner(valid),true);
  for(const env of [{...valid,RUNNER_ENVIRONMENT:'self-hosted'},{...valid,LOCALAPPDATA:'/home/user'},{}])assert.equal(hostedRunner(env),false);
});
