const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../pilot");

const record = (status, task, hour=12, date="2026-12-14") => ({
  id: date + status + hour, agent:"Hermes", status, task,
  created_at: date + "T" + String(hour).padStart(2,'0') + ":03:00-05:00"
});
const now = P.eastern("2026-12-14T19:00:00-05:00");
const proposal = "Improve cache handling. Approval required.";
const data = [
  record("Daily report", "MIASI daily report for 2026-12-14 || Infrastructure: n8n: not checked || Websites: Main: HTTP 200 | App: HTTP 503 || Noon: 18 passed, 0 failed || 3 PM: " + proposal + " || This summary used no AI credits",18),
  record("Improvement proposal",proposal,15),
  record("Code checks passed","Arena 123abcd | 18 passed, 0 failed | API and mission tests"),
  record("Website check","Main: HTTP 200 | App: HTTP 503",9),
  record("Infrastructure check","Vercel success | n8n: not checked",6)
];

test("maps the actual status names, independent of words in a daily summary", () => {
  assert.deepEqual(data.map(P.jobId),["daily","proposal","code","web","infra"]);
  assert.equal(P.jobId({...data[3],agent:"Another agent"}),"other");
  assert.equal(P.jobId(record("Completed","Arena abc123 | 18 passed, 0 failed | API and mission tests")),"code");
});

test("reads the double-pipe daily format without losing nested single-pipe results or notes", () => {
  const groups = P.reportSections(data[0].task);
  assert.deepEqual(groups.map(g => g.id),["infra","web","code","proposal","notes"]);
  assert.deepEqual(groups[1].items,["Main: HTTP 200","App: HTTP 503"]);
  assert.equal(groups[4].items[0],"This summary used no AI credits");
  assert.equal(P.reportSections("Unstructured message")[0].items[0],"Unstructured message");
  assert.equal(P.reportSections("Noon: ")[0].items[0],"No data reported");
});

test("flags genuine failures, gaps and approvals once, including the source on missing costs", () => {
  const d = P.dashboard(data,now,{});
  assert.deepEqual(d.alerts.map(a => [a.kind,a.text]), [
    ["failed","App: HTTP 503"],["missing","n8n: not checked"],["approval",proposal]
  ]);
  assert.equal(P.issues(record("Daily report","Costs: Not available"))[0].text,"Costs: Not available");
  assert.equal(P.severity("no successful report available today"),"missing");
  assert.equal(P.severity("No proposal today. A verified noon test result is required."),"missing");
  assert.equal(P.severity("Human verification required"),"review");
  assert.equal(P.severity("Site: connection failed"),"failed");
  assert.equal(P.result(data[2]),"passed");
  assert.equal(P.result(record("Code checks failed","18 passed, 1 failed")),"failed");
  assert.equal(P.result(record("Website check","Site: HTTP 200")),"passed");
  assert.equal(P.severity("0 errors, no issues, 0 failed"),"reported");
  assert.equal(P.result(record("Infrastructure check",null)),"missing");
});

test("newer checks supersede yesterday’s findings and a local decision closes the quoted proposal", () => {
  const checked = record("Website check","App: HTTP 200",9,"2026-12-15");
  const {alerts} = P.dashboard([checked,...data],P.eastern(checked.created_at),{[data[1].id]:{choice:"Approved"}});
  assert.equal(alerts.some(a => ["failed","approval"].includes(a.kind)),false);
  assert.equal(P.dashboard([],now,{}).alerts.filter(a=>a.kind === 'missing').length,5);
});

test("a distinct older outstanding proposal remains discoverable", () => {
  const old = record("Improvement proposal","Add a test. Approval required.",15,"2026-12-13");
  const {alerts} = P.dashboard([...data,old],now,{});
  assert.equal(alerts.filter(a=>a.kind === 'approval').length,2);
});

test("a report of no new proposal is not an approval request", () => {
  const none = record("Improvement proposal","No new proposal. The Activity Report test coverage improvement was already reported for this code snapshot.",15);
  assert.deepEqual(P.issues(none),[]);
  assert.equal(P.result(none),"reported");
  assert.equal(P.issues(record("Improvement proposal","No proposals today.",15)).length,0);
  assert.equal(P.issues(record("Improvement proposal","Add a new proposal flow for retries.",15))[0].kind,"approval");
});

test("a job becomes late after the grace period and next runs follow Miami time across DST", () => {
  const job = P.jobs[0];
  const yesterday = record("Infrastructure check","ok",6,"2026-12-13");
  assert.equal(P.overdue(job,yesterday,P.eastern("2026-12-14T11:14:00Z")),false);
  assert.equal(P.overdue(job,yesterday,P.eastern("2026-12-14T11:15:00Z")),true);
  assert.equal(P.nextRun(job,P.eastern("2026-03-08T09:59:00Z")),"Today · 6:00 AM");
  assert.equal(P.nextRun(job,P.eastern("2026-03-08T10:00:00Z")),"Tomorrow · 6:00 AM");
  assert.equal(P.nextRun(job,P.eastern("2026-11-01T10:59:00Z")),"Today · 6:00 AM");
  assert.equal(P.eastern("2026-12-14T05:01:00Z").minutes,1);
});
