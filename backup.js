import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, DAYS, GRADES, sectionLabel } from './_shared.js';
import { checkProposed } from './_conflicts.js';

const OLD_SUBJECTS = {
  'عربي': ['اللغة العربية', '#ef4444'],
  'رياضيات': ['الرياضيات', '#3b82f6'],
  'علوم': ['العلوم', '#10b981'],
  'إنجليزي': ['اللغة الإنجليزية', '#a855f7'],
  'تربية إسلامية': ['التربية الإسلامية', '#f59e0b'],
  'اجتماعيات': ['الدراسات الاجتماعية', '#ec4899'],
  'ريادة': ['التربية الرياضية', '#14b8a6'],
  'فنون': ['التربية الفنية', '#8b5cf6'],
  'حاسوب': ['الحاسب الآلي', '#06b6d4'],
};

/** Accept both the new v2 backup format and the legacy localStorage format of the previous version */
function normalize(input) {
  if (!input || typeof input !== 'object') throw new Error('ملف النسخة الاحتياطية غير صالح');
  if (input.version === 2 || Array.isArray(input.schedule_entries)) {
    return {
      settings: input.settings || {},
      subjects: Array.isArray(input.subjects) ? input.subjects : [],
      classes: Array.isArray(input.classes) ? input.classes : [],
      teachers: Array.isArray(input.teachers) ? input.teachers : [],
      entries: Array.isArray(input.schedule_entries) ? input.schedule_entries : [],
      activities: Array.isArray(input.activities) ? input.activities : [],
    };
  }
  if (Array.isArray(input.teachers) || input.schedules) {
    const classes = (input.classes || []).filter((c) => c && c.id && c.grade && c.section);
    const teachers = (input.teachers || []).filter((t) => t && t.name && t.subject).map((t) => ({
      id: String(t.id || `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      name: String(t.name).trim(),
      subject: String(t.subject).trim(),
      classes: Array.isArray(t.classes) ? t.classes.map(String) : [],
    }));
    const tMap = new Map(teachers.map((t) => [t.id, t]));
    const entries = [];
    const schedules = input.schedules && typeof input.schedules === 'object' ? input.schedules : {};
    for (const classId of Object.keys(schedules)) {
      for (const day of DAYS) {
        const dayObj = schedules[classId]?.[day] || {};
        for (const p of Object.keys(dayObj)) {
          const s = dayObj[p];
          if (s && s.teacherId && tMap.has(String(s.teacherId))) {
            entries.push({ class_id: classId, teacher_id: String(s.teacherId), day, period: Number(p), subject: tMap.get(String(s.teacherId)).subject });
          }
        }
      }
    }
    const subjects = [...new Set(teachers.map((t) => t.subject))].map((k, i) => ({
      key: k,
      label: OLD_SUBJECTS[k]?.[0] || k,
      color: OLD_SUBJECTS[k]?.[1] || '#64748b',
      sort_order: 100 + i,
    }));
    const activities = (input.activities || []).filter((a) => a && a.text).map((a) => ({ text: a.text, type: 'system', created_at: a.date }));
    return { settings: {}, subjects, classes, teachers, entries, activities, legacy: true };
  }
  throw new Error('صيغة الملف غير معروفة');
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const user = await requireUser(req, res);
    if (!user) return;

    if (req.method === 'GET') {
      const [settings, subjects, classes, teachers, entries, activities] = await Promise.all([
        supabase.from('settings').select('*'),
        supabase.from('subjects').select('*').order('sort_order'),
        supabase.from('classes').select('*').order('grade_order'),
        supabase.from('teachers').select('*').order('created_at'),
        supabase.from('schedule_entries').select('*').order('id').range(0, 4999),
        supabase.from('activities').select('*').order('created_at', { ascending: false }).limit(200),
      ]);
      for (const r of [settings, subjects, classes, teachers, entries, activities]) if (r.error) throw r.error;
      const s = {};
      for (const row of settings.data) s[row.key] = row.value;
      await logActivity('إنشاء نسخة احتياطية من البيانات', 'system');
      return res.status(200).json({
        app: 'school-management-system',
        version: 2,
        exported_at: new Date().toISOString(),
        settings: s,
        subjects: subjects.data,
        classes: classes.data,
        teachers: teachers.data,
        schedule_entries: entries.data,
        activities: activities.data,
      });
    }

    if (req.method === 'POST') {
      const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
      const incoming = normalize(req.body?.data);

      // Clean classes
      const classes = incoming.classes
        .filter((c) => c && c.id && GRADES.includes(c.grade) && c.section)
        .map((c) => ({
          id: String(c.id),
          grade: c.grade,
          section: String(c.section).toUpperCase(),
          name: c.name || `الصف ${c.grade} ${sectionLabel(String(c.section).toUpperCase())}`,
          grade_order: GRADES.indexOf(c.grade) + 1,
        }));
      const subjects = incoming.subjects
        .filter((s) => s && s.key && s.label)
        .map((s, i) => ({ key: String(s.key), label: String(s.label), color: s.color || '#64748b', sort_order: Number(s.sort_order) || i + 1 }));

      if (mode === 'replace') {
        await supabase.from('schedule_entries').delete().gt('id', 0);
        await supabase.from('teachers').delete().neq('id', '__none__');
        await supabase.from('classes').delete().neq('id', '__none__');
        if (subjects.length) await supabase.from('subjects').delete().neq('key', '__none__');
      }

      if (subjects.length) {
        const { data: existingSubj } = await supabase.from('subjects').select('key');
        const have = new Set((existingSubj || []).map((s) => s.key));
        const toUpsert = mode === 'replace' ? subjects : subjects.filter((s) => !have.has(s.key) || !incoming.legacy);
        if (toUpsert.length) {
          const { error } = await supabase.from('subjects').upsert(toUpsert, { onConflict: 'key' });
          if (error) throw error;
        }
      }
      if (classes.length) {
        const { error } = await supabase.from('classes').upsert(classes, { onConflict: 'id' });
        if (error) throw error;
      }
      const { data: allClasses } = await supabase.from('classes').select('*');
      const classIds = new Set((allClasses || []).map((c) => c.id));
      const { data: allSubjects } = await supabase.from('subjects').select('key');
      const subjKeys = new Set((allSubjects || []).map((s) => s.key));

      const teachers = incoming.teachers
        .filter((t) => t && t.id && t.name && subjKeys.has(String(t.subject)))
        .map((t) => ({
          id: String(t.id),
          name: String(t.name),
          subject: String(t.subject),
          phone: t.phone || null,
          classes: (Array.isArray(t.classes) ? t.classes : []).map(String).filter((c) => classIds.has(c)),
        }));
      if (teachers.length) {
        const { error } = await supabase.from('teachers').upsert(teachers, { onConflict: 'id' });
        if (error) throw error;
      }
      const { data: allTeachers } = await supabase.from('teachers').select('id,name,subject');
      const teacherIds = new Set((allTeachers || []).map((t) => t.id));

      // Entries — validated + conflict-checked; conflicting ones are rejected and reported
      const { data: existing } = await supabase.from('schedule_entries').select('*').range(0, 4999);
      let current = existing || [];
      const skipped = [];
      const accepted = [];
      let tmpId = -1;
      for (const e of incoming.entries) {
        const period = Number(e.period);
        if (!classIds.has(String(e.class_id)) || !teacherIds.has(String(e.teacher_id)) || !DAYS.includes(e.day) || !(period >= 1 && period <= 6)) continue;
        const row = { id: tmpId--, class_id: String(e.class_id), teacher_id: String(e.teacher_id), day: e.day, period, subject: e.subject || null };
        const slotTaken = [...current, ...accepted].filter((x) => x.class_id === row.class_id && x.day === row.day && Number(x.period) === period);
        const removed = new Set(slotTaken.map((x) => x.id));
        const pairs = checkProposed([...current, ...accepted], [row], removed);
        if (pairs.length) {
          const t = (allTeachers || []).find((x) => x.id === row.teacher_id);
          skipped.push(`${t?.name || 'مدرس'} – ${row.day} الحصة ${row.period}`);
          continue;
        }
        current = current.filter((x) => !removed.has(x.id));
        for (let i = accepted.length - 1; i >= 0; i--) if (removed.has(accepted[i].id)) accepted.splice(i, 1);
        accepted.push(row);
      }
      const replacedIds = (existing || []).filter((x) => !current.some((c) => c.id === x.id)).map((x) => x.id);
      if (replacedIds.length) await supabase.from('schedule_entries').delete().in('id', replacedIds);
      if (accepted.length) {
        const rows = accepted.map(({ id: _i, ...r }) => r);
        for (let i = 0; i < rows.length; i += 500) {
          const { error } = await supabase.from('schedule_entries').insert(rows.slice(i, i + 500));
          if (error) throw error;
        }
      }
      const settingsRows = Object.entries(incoming.settings || {}).filter(([, v]) => typeof v === 'string').map(([key, value]) => ({ key, value }));
      if (settingsRows.length) await supabase.from('settings').upsert(settingsRows, { onConflict: 'key' });
      if (mode === 'replace' && incoming.activities.length) {
        await supabase.from('activities').insert(
          incoming.activities.slice(0, 100).map((a) => ({ text: a.text, type: a.type || 'system', ...(a.created_at ? { created_at: a.created_at } : {}) })),
        );
      }
      await logActivity(
        `استعادة البيانات (${mode === 'replace' ? 'استبدال كامل' : 'دمج'}${incoming.legacy ? ' من النسخة المحلية السابقة' : ''}): ${teachers.length} مدرس، ${classes.length} شعبة، ${accepted.length} حصة${skipped.length ? `، رُفضت ${skipped.length} حصة متعارضة` : ''}`,
        'system',
      );
      return res.status(200).json({ ok: true, mode, teachers: teachers.length, classes: classes.length, entries: accepted.length, skipped });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
