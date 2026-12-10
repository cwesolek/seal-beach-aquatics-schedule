import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { updateShiftTime } from "../lib/update-shift-time";
import { applyRecurringAssignments } from "../lib/recurring-assignments";
import type { database } from "../lib/db";
test("whole-shift time edits update all employees on one date, survive refresh, and preserve future recurrence and actual work",async()=>{
 const db=new PGlite();
 try{
 await db.exec((await readFile(new URL('../db/schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;',''));
 const staff=(await db.query<{id:string}>("INSERT INTO staff(name,email,approval_status) VALUES ('One','one@example.test','approved'),('Two','two@example.test','approved') RETURNING id")).rows;
 const template=(await db.query<{id:string}>("INSERT INTO recurring_shift_templates(title,day_of_week,starts_at,ends_at,required_staff) VALUES ('Morning',1,'06:00','10:00',2) RETURNING id")).rows[0];
 for(const s of staff)await db.query("INSERT INTO recurring_staff_assignments(template_id,staff_id,starts_on,scheduled_starts_at,scheduled_ends_at) VALUES ($1,$2,'2026-12-07','06:30','09:30')",[template.id,s.id]);
 const sql=((parts:TemplateStringsArray,...values:unknown[])=>db.query(parts.reduce((out,part,i)=>out+(i?`$${i}`:'')+part,''),values).then(r=>r.rows)) as unknown as ReturnType<typeof database>;
 await applyRecurringAssignments(sql,'2026-12-07','2026-12-14');
 const shifts=(await db.query<{id:string;shift_date:Date}>("SELECT id,shift_date FROM shifts ORDER BY shift_date")).rows;
 await db.query("UPDATE shift_assignments SET actual_starts_at='06:45',actual_ends_at='09:15' WHERE shift_id=$1 AND staff_id=$2",[shifts[0].id,staff[0].id]);
 const beforeFuture=(await db.query("SELECT s.*,a.* FROM shifts s JOIN shift_assignments a ON a.shift_id=s.id WHERE s.id=$1 ORDER BY a.staff_id",[shifts[1].id])).rows;
 const beforeTemplates=(await db.query("SELECT * FROM recurring_shift_templates")).rows;
 const beforeRecurrence=(await db.query("SELECT * FROM recurring_staff_assignments ORDER BY staff_id")).rows;
 assert.equal((await updateShiftTime(sql,shifts[0].id,'07:00','11:00')).length,1);
 await applyRecurringAssignments(sql,'2026-12-07','2026-12-21');
 const employees=(await db.query<{start:string;end:string;actual:string|null}>("SELECT scheduled_starts_at::text AS start,scheduled_ends_at::text AS end,actual_starts_at::text AS actual FROM shift_assignments WHERE shift_id=$1",[shifts[0].id])).rows;
 assert.equal(employees.length,2);for(const e of employees){assert.equal(e.start,'07:00:00');assert.equal(e.end,'11:00:00');}assert.equal(employees.some(e=>e.actual==='06:45:00'),true);
 assert.deepEqual((await db.query("SELECT s.*,a.* FROM shifts s JOIN shift_assignments a ON a.shift_id=s.id WHERE s.id=$1 ORDER BY a.staff_id",[shifts[1].id])).rows,beforeFuture);
 assert.deepEqual((await db.query("SELECT * FROM recurring_shift_templates")).rows,beforeTemplates);assert.deepEqual((await db.query("SELECT * FROM recurring_staff_assignments ORDER BY staff_id")).rows,beforeRecurrence);
 const newFuture=(await db.query<{start:string}>("SELECT a.scheduled_starts_at::text AS start FROM shift_assignments a JOIN shifts s ON s.id=a.shift_id WHERE s.shift_date='2026-12-21'")).rows;assert.equal(newFuture.length,2);for(const e of newFuture)assert.equal(e.start,'06:30:00');
 assert.equal((await updateShiftTime(sql,'00000000-0000-0000-0000-000000000000','08:00','12:00')).length,0);
 }finally{await db.close();}
});
