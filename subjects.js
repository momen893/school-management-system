import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity } from './_shared.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const user = await requireUser(req, res);
    if (!user) return;

    if (req.method === 'GET') {
      const { data, error } = await supabase.from('subjects').select('*').order('sort_order');
      if (error) throw error;
      return res.status(200).json(data);
    }

    if (req.method === 'POST') {
      const label = String(req.body?.label || '').trim();
      const color = String(req.body?.color || '#10b981').trim();
      if (!label) return res.status(400).json({ error: 'اسم المادة مطلوب' });
      const key = String(req.body?.key || label).trim();
      const { data: existing } = await supabase.from('subjects').select('key,label');
      if ((existing || []).some((s) => s.key === key || s.label === label)) {
        return res.status(400).json({ error: 'هذه المادة موجودة مسبقاً' });
      }
      const sort_order = (existing || []).length + 1;
      const { data, error } = await supabase.from('subjects').insert({ key, label, color, sort_order }).select().single();
      if (error) throw error;
      await logActivity(`إضافة مادة جديدة: ${label}`, 'subject');
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const { key } = req.body || {};
      const label = String(req.body?.label || '').trim();
      const color = String(req.body?.color || '').trim();
      if (!key || !label) return res.status(400).json({ error: 'اسم المادة مطلوب' });
      const { data, error } = await supabase.from('subjects').update({ label, ...(color ? { color } : {}) }).eq('key', key).select().single();
      if (error) throw error;
      await logActivity(`تعديل المادة: ${label}`, 'subject');
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const { key } = req.body || {};
      if (!key) return res.status(400).json({ error: 'المادة غير محددة' });
      const { data: used } = await supabase.from('teachers').select('id').eq('subject', key).limit(1);
      if (used && used.length) {
        return res.status(400).json({ error: 'لا يمكن حذف مادة مرتبطة بمدرسين. غيّر مادة المدرسين أولاً.' });
      }
      const { error } = await supabase.from('subjects').delete().eq('key', key);
      if (error) throw error;
      await logActivity(`حذف المادة: ${key}`, 'subject');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
