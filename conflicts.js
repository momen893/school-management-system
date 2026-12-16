import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity } from './_shared.js';
import { describePairs, detectConflicts } from './_conflicts.js';

// Full scan of every timetable stored in the database for teacher double-bookings.
export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const user = await requireUser(req, res);
    if (!user) return;
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const [entries, classes, teachers] = await Promise.all([
      supabase.from('schedule_entries').select('*').range(0, 4999),
      supabase.from('classes').select('*'),
      supabase.from('teachers').select('id,name,subject'),
    ]);
    for (const r of [entries, classes, teachers]) if (r.error) throw r.error;

    const conflicts = describePairs(detectConflicts(entries.data), classes.data, teachers.data).sort(
      (a, b) => a.teacher_name.localeCompare(b.teacher_name, 'ar') || a.day_order - b.day_order || a.period - b.period,
    );
    if (req.method === 'POST') {
      await logActivity(`فحص شامل لتعارضات المدرسين: ${conflicts.length ? `${conflicts.length} تعارض` : 'لا توجد تعارضات'}`, 'conflict');
    }
    return res.status(200).json({
      scanned_at: new Date().toISOString(),
      total_entries: entries.data.length,
      conflicts,
    });
  } catch (err) {
    sendError(res, err);
  }
}
