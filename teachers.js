import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity } from './_shared.js';

function clean(body) {
  return {
    name: String(body?.name || '').trim(),
    subject: String(body?.subject || '').trim(),
    phone: body?.phone ? String(body.phone).trim() : null,
    classes: Array.isArray(body?.classes) ? [...new Set(body.classes.map(String))] : [],
  };
}

async function validate(t, res) {
  if (t.name.length < 3) {
    res.status(400).json({ error: 'اسم المدرس مطلوب (3 أحرف على الأقل)', field: 'name' });
    return false;
  }
  if (!t.subject) {
    res.status(400).json({ error: 'يرجى اختيار المادة', field: 'subject' });
    return false;
  }
  const { data: subj } = await supabase.from('subjects').select('key').eq('key', t.subject).maybeSingle();
  if (!subj) {
    res.status(400).json({ error: 'المادة المختارة غير موجودة', field: 'subject' });
    return false;
  }
  if (t.classes.length) {
    const { data: cls } = await supabase.from('classes').select('id').in('id', t.classes);
    const valid = new Set((cls || []).map((c) => c.id));
    t.classes = t.classes.filter((c) => valid.has(c));
  }
  return true;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const user = await requireUser(req, res);
    if (!user) return;

    if (req.method === 'GET') {
      const { data, error } = await supabase.from('teachers').select('*').order('created_at');
      if (error) throw error;
      return res.status(200).json(data);
    }

    if (req.method === 'POST') {
      const t = clean(req.body);
      if (!(await validate(t, res))) return;
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const { data, error } = await supabase.from('teachers').insert({ id, ...t }).select().single();
      if (error) throw error;
      await logActivity(`إضافة مدرس جديد: ${t.name}`, 'teacher');
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'المدرس غير محدد' });
      const t = clean(req.body);
      if (!(await validate(t, res))) return;
      const { data: before } = await supabase.from('teachers').select('*').eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'المدرس غير موجود' });
      const { data, error } = await supabase.from('teachers').update(t).eq('id', id).select().single();
      if (error) throw error;
      if (before.subject !== t.subject) {
        await supabase.from('schedule_entries').update({ subject: t.subject }).eq('teacher_id', id).eq('subject', before.subject);
      }
      await logActivity(`تعديل بيانات المدرس: ${t.name}`, 'teacher');
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'المدرس غير محدد' });
      const { data: before } = await supabase.from('teachers').select('name').eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'المدرس غير موجود' });
      const { error: e1 } = await supabase.from('schedule_entries').delete().eq('teacher_id', id);
      if (e1) throw e1;
      const { error } = await supabase.from('teachers').delete().eq('id', id);
      if (error) throw error;
      await logActivity(`حذف المدرس: ${before.name} وحصصه من الجداول`, 'teacher');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
