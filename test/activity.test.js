const {test,afterEach} = require("node:test");
const assert = require("node:assert/strict");
const list = require("../api/activity/list");
const report = require("../api/activity/report");
const {before,cursorFor} = require("../lib/activity_list");
const original = global.fetch, env = {...process.env};
afterEach(() => { global.fetch = original; process.env = {...env}; });
function mock() {
  process.env.ARENA_ACCESS_KEY = "test-access";
  process.env.MIASI_SUPABASE_URL = "https://test.invalid";
  process.env.MIASI_SUPABASE_SECRET_KEY = "test-service";
  return {
    req:{method:"GET",headers:{"x-arena-key":"test-access"},query:{}},
    res:{headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.code=s;return this;},json(body){this.body=body;return this;}}
  };
}
test("private history requires a key and rejects invalid cursors before fetching",async () => {
  const {req,res}=mock();
  global.fetch = () => assert.fail("unexpected request");
  req.headers={};
  await list(req,res);
  assert.equal(res.code,401);
  assert.equal(res.headers["Cache-Control"],"no-store");
  req.headers["x-arena-key"]="test-access";
  req.query.before="x&select=foo";
  await list(req,res);
  assert.equal(res.code,400);
  assert.equal(before(["value"]),null);
});

test("activity history pages without losing timestamp ties or the 201st record",async () => {
  const {req,res}=mock();
  const rows=Array.from({length:201},(_,i)=>({
    id:"00000000-0000-0000-0000-"+String(201-i).padStart(12,"0"),
    created_at:"2026-12-14T18:00:00.111222+00:00"
  }));
  global.fetch=async url => {
    const q=new URL(url).searchParams;
    assert.equal(q.get("order"),"created_at.desc,id.desc");
    assert.equal(q.get("limit"),"201");
    if (req.query.before) {
      assert.equal(q.get("or"),"(created_at.lt."+rows[199].created_at+",and(created_at.eq."+rows[199].created_at+",id.lt."+rows[199].id+"))");
    }
    return new Response(JSON.stringify(req.query.before ? rows.slice(200) : rows));
  };
  await list(req,res);
  assert.equal(res.code,200);
  assert.equal(res.body.activities.length,200);
  assert.equal(res.body.next,cursorFor(rows[199]));
  req.query.before=res.body.next;
  await list(req,res);
  assert.equal(res.body.next,null);
  assert.deepEqual(res.body.activities,[rows[200]]);
});

test("current Hermes ingestion still accepts a minimal empty Supabase response",async () => {
  const {req,res}=mock();
  req.method="POST";
  req.body={agent:"Hermes",status:"Daily report",task:"Infrastructure: no data",executionTimeMs:2,tokenUsage:0,cost:0};
  global.fetch=async (_,opts)=>{
    assert.equal(opts.method,"POST");
    const [row]=JSON.parse(opts.body);
    assert.equal(row.task,req.body.task);
    assert.equal(row.cost,0);
    return new Response(null,{status:201});
  };
  await report(req,res);
  assert.equal(res.code,201);
  assert.deepEqual(res.body,{success:true});
});
