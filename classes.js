import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, GRADES, SECTION_LABELS, sectionLabel } from './_shared.js';

function clean(body) {
  const grade = String(body?.grade || '').trim();
  const section = String(body?.section || '').trim().toUpperCase();
  const name = String(body?.name || '').trim() || `الصف ${grade} ${sectionLabel(section)}`;
  return { grade, section, name, grade_order: GRADES.indexOf(grade) + 1 };
}

function validate(c, res) {
  if (!GRADES.includes(c.grade)) {
    res.status(400).json({ error: 'يرجى اختيار صف صحيح (من الأول إلى السادس)', field: 'grade' });
    return false;
  }
  if (!SECTION_LABELS[c.section]) {
    res.status(400).json({ error: 'يرجى اختيار شعبة صحيحة', field: 'section' });
    return false;
  }
  return true;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const user = await requireUser(req, res);
    if (!user) return;

    if (req.method === 'GET') {
      const { data, error } = await supabase.from('classes').select('*').order('grade_order').order('section');
      if (error) throw error;
      return res.status(200).json(data);
    }

    if (req.method === 'POST') {
      const c = clean(req.body);
      if (!validate(c, res)) return;
      const { data: dup } = await supabase.from('classes').select('id').eq('grade', c.grade).eq('section', c.section);
      if (dup && dup.length) return res.status(400).json({ error: `الصف ${c.grade} شعبة ${sectionLabel(c.section)} موجود مسبقاً` });
      let id = `${c.grade}_${c.section}`;
      const { data: idTaken } = await supabase.from('classes').select('id').eq('id', id);
      if (idTaken && idTaken.length) id = `${id}_${Date.now()}`;
      const { data, error } = await supabase.from('classes').insert({ id, ...c }).select().single();
      if (error) throw error;
      await logActivity(`إضافة صف جديد: ${c.name}`, 'class');
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'الصف غير محدد' });
      const c = clean(req.body);
      if (!validate(c, res)) return;
      const { data: dup } = await supabase.from('classes').select('id').eq('grade', c.grade).eq('section', c.section).neq('id', id);
      if (dup && dup.length) return res.status(400).json({ error: `الصف ${c.grade} شعبة ${sectionLabel(c.section)} موجود مسبقاً` });
      const { data, error } = await supabase.from('classes').update(c).eq('id', id).select().single();
      if (error) throw error;
      await logActivity(`تعديل بيانات الصف: ${c.name}`, 'class');
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'الصف غير محدد' });
      const { data: before } = await supabase.from('classes').select('name').eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'الصف غير موجود' });
      const { error: e1 } = await supabase.from('schedule_entries').delete().eq('class_id', id);
      if (e1) throw e1;
      const { data: teachers } = await supabase.from('teachers').select('id,classes');
      for (const t of teachers || []) {
        if (Array.isArray(t.classes) && t.classes.includes(id)) {
          await supabase.from('teachers').update({ classes: t.classes.filter((c) => c !== id) }).eq('id', t.id);
        }
      }
      const { error } = await supabase.from('classes').delete().eq('id', id);
      if (error) throw error;
      await logActivity(`حذف الصف: ${before.name} وجدوله`, 'class');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
