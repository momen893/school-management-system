import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { School } from 'lucide-react';
import supabase from '../lib/supabase';
import { signInWithGoogle } from '../lib/googleAuth';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

export default function Login() {
  const { user, loading } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const u = username.trim();
    if (!u || !password) return setError('يرجى إدخال اسم المستخدم وكلمة المرور');
    if (password.length < 6) return setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
    const email = u.includes('@') ? u : `${u}@school.com`;
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setError('بيانات الدخول غير صحيحة');
      toast('بيانات الدخول غير صحيحة', 'error');
      return;
    }
    toast('تم تسجيل الدخول بنجاح', 'success');
    nav('/');
  };

  return (
    <div className="login-container">
      <div className="login-box">
        <div className="text-center mb-8">
          <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
            <School className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-1">نظام إدارة المدرسة</h1>
          <p className="text-xs tracking-widest text-emerald-400/80 mb-2" dir="ltr">SCHOOL MANAGEMENT SYSTEM</p>
          <p className="text-slate-400">تسجيل دخول المدير للمتابعة</p>
        </div>
        <form onSubmit={submit} className="space-y-5" autoComplete="on">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="u">اسم المستخدم أو البريد</label>
            <input id="u" className="form-input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder="أدخل اسم المستخدم" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="p">كلمة المرور</label>
            <input id="p" type="password" className="form-input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="أدخل كلمة المرور" />
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full py-3 rounded-xl text-white font-semibold disabled:opacity-60">
            {busy ? 'جارٍ الدخول...' : 'تسجيل الدخول'}
          </button>
        </form>
        <div className="flex items-center gap-3 my-5 text-slate-500 text-sm"><span className="flex-1 h-px bg-slate-600" />أو<span className="flex-1 h-px bg-slate-600" /></div>
        <button
          type="button"
          onClick={() => { if (!signInWithGoogle('نظام إدارة المدرسة')) toast('تسجيل الدخول عبر Google غير متاح حالياً', 'warning'); }}
          className="w-full py-3 rounded-xl bg-white text-slate-800 font-semibold flex items-center justify-center gap-3 hover:bg-slate-100 transition"
        >
          <svg className="w-5 h-5" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          الدخول باستخدام Google
        </button>
        <p className="text-center text-slate-500 text-sm mt-6">بيانات المدير التجريبية: admin / admin123</p>
      </div>
    </div>
  );
}
