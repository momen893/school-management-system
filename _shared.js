import supabase from './db-client.js';

export const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
export const PERIOD_COUNT = 6;
export const GRADES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];
export const SECTION_LABELS = { A: 'أ', B: 'ب', C: 'ج', D: 'د', E: 'هـ' };

export function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export async function requireUser(req, res) {
  const token = (req.headers.authorization || '').replace('Bearer ', '').trim();
  if (!token || token === 'undefined' || token === 'null') {
    res.status(401).json({ error: 'يجب تسجيل الدخول أولاً' });
    return null;
  }
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    res.status(401).json({ error: 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً' });
    return null;
  }
  return data.user;
}

export async function logActivity(text, type = 'system') {
  try {
    await supabase.from('activities').insert({ text, type });
  } catch (e) {
    console.error('activity log failed', e);
  }
}

export function sectionLabel(section) {
  return SECTION_LABELS[section] || section;
}

export function className(cls) {
  if (!cls) return 'صف محذوف';
  return cls.name || `الصف ${cls.grade} ${sectionLabel(cls.section)}`;
}

export function classFullLabel(cls) {
  if (!cls) return 'صف محذوف';
  return `الصف ${cls.grade} – الشعبة ${sectionLabel(cls.section)}`;
}

export function sendError(res, err) {
  console.error('API error:', err);
  res.status(500).json({ error: err?.message || 'حدث خطأ غير متوقع في الخادم' });
}
