// A local copy/restore drill with fixtures only. No HTTP listener, Postfix or operating data.
import {mkdtemp, mkdir, cp, readFile, readdir, rm, writeFile, realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createOrderServer} from '../../../server/orders.mjs';

const temp = await realpath(await mkdtemp(join(tmpdir(),'merch-restore-drill-')));
const live = join(temp,'source');
const snapshot = join(temp,'snapshot');
const recovered = join(temp,'restored');
const day = 86400000;
const now = Date.now();
const directory = (from,to,id)=>from+'-'+to+'-'+id;
const valid = directory(now-60000,now+6*day,'10000000-0000-4000-8000-000000000001');
const expired = directory(now-9*day,now-day,'10000000-0000-4000-8000-000000000002');
const contents = {'order.json':'{"synthetic":true}', 'attachment-1.txt':'synthetic attachment', '.sent':'a'.repeat(64)};
const digest = async file=>createHash('sha256').update(await readFile(file)).digest('hex');
try {
  for (const name of [valid, expired, '.pending-test']) await mkdir(join(live,name),{mode:0o700,recursive:true});
  for (const [name,value] of Object.entries(contents)) await writeFile(join(live,valid,name),value,{mode:0o600});
  await cp(live,snapshot,{recursive:true});
  await cp(snapshot,recovered,{recursive:true});
  let mailCalls = 0;
  const server = await createOrderServer({origin:'http://127.0.0.1',dataDir:recovered,retentionDays:7,
    mailer:{isReady:async()=>true, send:async()=>{mailCalls++}}});
  server.close();
  assert.deepEqual(await readdir(recovered),[valid]);
  for (const name of Object.keys(contents)) assert.equal(await digest(join(live,valid,name)),await digest(join(recovered,valid,name)));
  assert.equal(mailCalls,0);
  console.log('PASS: fixture file/directory copy restored; 3 file hashes match; 1 current record retained; expired and pending removed on service initialization; no mail and no HTTP listener.');
} finally {
  await rm(temp,{recursive:true,force:true});
}
