import supabase from './db-client.js';
import { cors, requireUser, sendError } from './_shared.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const user = await requireUser(req, res);
    if (!user) return;
    const [classes, teachers, subjects, entries, settings, activities] = await Promise.all([
      supabase.from('classes').select('*').order('grade_order', { ascending: true }).order('section', { ascending: true }),
      supabase.from('teachers').select('*').order('created_at', { ascending: true }),
      supabase.from('subjects').select('*').order('sort_order', { ascending: true }),
      supabase.from('schedule_entries').select('*').order('id', { ascending: true }).range(0, 4999),
      supabase.from('settings').select('*'),
      supabase.from('activities').select('*').order('created_at', { ascending: false }).limit(30),
    ]);
    for (const r of [classes, teachers, subjects, entries, settings, activities]) if (r.error) throw r.error;
    const settingsObj = {};
    for (const s of settings.data) settingsObj[s.key] = s.value;
    return res.status(200).json({
      classes: classes.data,
      teachers: teachers.data.map((t) => ({ ...t, classes: Array.isArray(t.classes) ? t.classes : [] })),
      subjects: subjects.data,
      entries: entries.data,
      settings: settingsObj,
      activities: activities.data,
    });
  } catch (err) {
    sendError(res, err);
  }
}
