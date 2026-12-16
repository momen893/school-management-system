import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity } from './_shared.js';

const ALLOWED = ['school_name', 'academic_year', 'principal_name', 'deputy_name'];

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const user = await requireUser(req, res);
    if (!user) return;
    if (req.method === 'GET') {
      const { data, error } = await supabase.from('settings').select('*');
      if (error) throw error;
      const obj = {};
      for (const s of data) obj[s.key] = s.value;
      return res.status(200).json(obj);
    }
    if (req.method === 'PUT') {
      const body = req.body || {};
      const rows = ALLOWED.filter((k) => typeof body[k] === 'string').map((k) => ({ key: k, value: body[k].trim() }));
      if (body.school_name !== undefined && !String(body.school_name).trim()) {
        return res.status(400).json({ error: 'اسم المدرسة مطلوب' });
      }
      if (!rows.length) return res.status(400).json({ error: 'لا توجد بيانات للحفظ' });
      const { error } = await supabase.from('settings').upsert(rows, { onConflict: 'key' });
      if (error) throw error;
      await logActivity('تحديث إعدادات المدرسة', 'system');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
