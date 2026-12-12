import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

// Fixed local fixture endpoints are intentionally retained. Linux's ephemeral
// port range commonly overlaps 55420–55425; reserve them before package pulls.
export const fixturePorts=[4300,4301,4310,55420,55421,55422,55424,55425];
const validPort=p=>Number.isInteger(p)&&p>=1&&p<=65535;
export function reservedPortList(value,ports){
  const existing=value.trim();
  const entries=existing?existing.split(','):[];
  const ranges=entries.map(entry=>{
    const match=/^(\d+)(?:-(\d+))?$/.exec(entry);
    if(!match)throw new Error('Invalid kernel port reservation');
    const low=Number(match[1]),high=Number(match[2]??match[1]);
    if(!validPort(low)||!validPort(high)||high<low)throw new Error('Invalid kernel port reservation');
    return [low,high];
  });
  for(const port of [...new Set(ports)]){
    if(!validPort(port))throw new Error('Invalid fixture port');
    if(!ranges.some(([low,high])=>port>=low&&port<=high))entries.push(String(port));
  }
  return entries.join(',');
}
export function conflictPorts(log){
  const ports=new Set();
  for(const line of log.split(/\r?\n/)){
    if(!/address already in use|port is already allocated/i.test(line))continue;
    for(const match of line.matchAll(/(?:\b(?:\d{1,3}\.){3}\d{1,3}|\[[\da-f:]+\]):(\d{1,5})(?=\D|$)/gi)){
      const port=Number(match[1]);if(validPort(port))ports.add(port);
    }
  }
  return [...ports].sort((a,b)=>a-b);
}
export const hostedRunner=env=>env.GITHUB_ACTIONS==='true'&&env.RUNNER_ENVIRONMENT==='github-hosted'&&env.RUNNER_OS==='Linux'&&Boolean(env.RUNNER_TEMP)&&env.LOCALAPPDATA===env.RUNNER_TEMP;
const run=(file,args)=>execFileSync(file,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const socketRows=()=>run('sudo',['ss','-Htanp']);
export function lingeringFixturePorts(output,ports=fixturePorts){
  const rows=output.split('\n').map(row=>row.trim().split(/\s+/));
  return ports.filter(port=>{
    const matching=rows.filter(fields=>fields[3]?.endsWith(':'+port));
    return matching.length>0&&matching.every(fields=>fields[0]==='TIME-WAIT');
  });
}
export function awaitFixturePortDrain({read=socketRows,wait=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms),maxWaitMs=65000}={}){
  const seen=new Set();
  for(let elapsed=0;;elapsed+=1000){
    const ports=lingeringFixturePorts(read());
    if(!ports.length)return [...seen];
    if(elapsed>=maxWaitMs)throw new Error('Fixture port still in TIME-WAIT: '+ports.join(','));
    for(const port of ports)seen.add(port);
    wait(1000);
  }
}
function diagnose(ports){
  // Only print the local socket state, port, PID and short process name. No
  // command arguments, remote endpoints, Docker environment or raw CLI logs.
  const rows=socketRows().split('\n');
  for(const port of ports){
    const found=rows.flatMap(row=>{
      const fields=row.trim().split(/\s+/);
      if(!fields[3]?.endsWith(':'+port))return [];
      const state=/^[A-Z-]+$/.test(fields[0])?fields[0]:'UNKNOWN';
      const owners=[...row.matchAll(/\("([\w.\/-]{1,60})",pid=(\d+)/g)].map(m=>({process:m[1],pid:Number(m[2])}));
      return [{state,owners}];
    });
    if(found.length)console.log(JSON.stringify({port,sockets:found}));
  }
  // Docker's published mappings can exist without a userspace listener.
  const containers=run('docker',['ps','--format','{{.Names}}\t{{.Ports}}']);
  for(const row of containers.split('\n')){
    const [name,mappings='']=row.split('\t');
    if(!/^[\w.-]+$/.test(name))continue;
    const bound=ports.filter(port=>new RegExp(':'+port+'->').test(mappings));
    if(bound.length)console.log(JSON.stringify({container:name,publishedPorts:bound}));
  }
}
function main(){
  if(!hostedRunner(process.env))throw new Error('Requires disposable hosted Linux runner');
  const mode=process.argv[2];
  if(mode==='reserve'){
    const key='net.ipv4.ip_local_reserved_ports';
    const existing=run('sysctl',['-n',key]);
    const requested=reservedPortList(existing,fixturePorts);
    if(requested!==existing)run('sudo',['sysctl','-w',key+'='+requested]);
    const actual=run('sysctl',['-n',key]);
    if(reservedPortList(actual,fixturePorts)!==actual)throw new Error('Fixture port reservation not effective');
    console.log('Reserved isolated QA ports: '+fixturePorts.join(','));
    diagnose(fixturePorts);
    const drained=awaitFixturePortDrain();
    if(drained.length)console.log('Waited for existing local fixture TIME-WAIT sockets: '+drained.join(','));
  }else if(mode==='diagnose'){
    const ports=process.argv[3]?conflictPorts(readFileSync(process.argv[3],'utf8')):[];
    console.log('Reported bind conflict ports: '+(ports.join(',')||'not present in CLI output'));
    diagnose([...new Set([...fixturePorts,...ports])]);
  }else throw new Error('Expected reserve or diagnose');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main();
