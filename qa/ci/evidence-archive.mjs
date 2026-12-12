import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const maxArchiveBytes=64*1024*1024;
const maxEntryBytes=12*1024*1024;
const script=`
import io,stat,sys,zipfile
path,limit=sys.argv[1],int(sys.argv[2])
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as archive:
    assert len(archive.infolist())<=512
    matches=[entry for entry in archive.infolist() if entry.filename==path or entry.filename.endswith("/"+path)]
    assert len(matches)==1
    entry=matches[0]
    assert not entry.is_dir() and not stat.S_ISLNK((entry.external_attr>>16)&0xffff)
    assert not entry.filename.startswith("/") and "\\\\" not in entry.filename and all(part not in ("",".","..") for part in entry.filename.split("/"))
    assert 0<entry.file_size<=limit
    with archive.open(entry) as stream:
        payload=stream.read(limit+1)
        assert len(payload)==entry.file_size
        assert not stream.read(1)
    sys.stdout.buffer.write(payload)
`;

// Never extract the archive to disk or interpret supplied entry names as
// shell arguments. Read one independently selected bounded member.
export function readBoundedEvidenceEntry(archive,path,limit){
  assert.ok(Buffer.isBuffer(archive)&&archive.length<=maxArchiveBytes,'invalid evidence archive');
  assert.match(path,/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.[A-Za-z0-9]{2,5}$/,'invalid evidence archive path');
  assert.ok(Number.isInteger(limit)&&limit>0&&limit<=maxEntryBytes,'invalid evidence archive member limit');
  const result=spawnSync('python3',['-c',script,path,String(limit)],{
    input:archive,maxBuffer:limit+4096,timeout:6000,stdio:['pipe','pipe','ignore'],
  });
  assert.equal(result.status,0,'evidence archive member is missing, ambiguous or invalid');
  return result.stdout;
}
