/**
 * Storage abstraction supporting Supabase and LocalStorage Demo Mode.
 */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const CONFIG_KEY = 'big3_supabase_config';
const ACTIVE_USER_KEY = 'big3_active_user_id';
const LOCAL_PROFILES_KEY = 'big3_local_profiles';
const LOCAL_LOGS_KEY = 'big3_local_logs';
const LOCAL_ADMIN_KEY = 'big3_local_admin_session';

let supabaseClient = null;
let lastConfigSignature = '';

export function getSupabaseConfig() {
  if (window.SUPABASE_CONFIG?.url && window.SUPABASE_CONFIG?.anonKey) {
    return window.SUPABASE_CONFIG;
  }
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { url: '', anonKey: '' };
    const parsed = JSON.parse(raw);
    return {
      url: (parsed.url || '').trim(),
      anonKey: (parsed.anonKey || '').trim(),
    };
  } catch {
    return { url: '', anonKey: '' };
  }
}

export function saveSupabaseConfig(url, anonKey) {
  const clean = { url: url.trim(), anonKey: anonKey.trim() };
  if (!clean.url || !clean.anonKey) {
    localStorage.removeItem(CONFIG_KEY);
    supabaseClient = null;
    lastConfigSignature = '';
    return;
  }
  localStorage.setItem(CONFIG_KEY, JSON.stringify(clean));
  supabaseClient = null;
  lastConfigSignature = '';
}

function getClient() {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) return null;
  const sig = `${url}|${anonKey}`;
  if (!supabaseClient || sig !== lastConfigSignature) {
    supabaseClient = createClient(url, anonKey);
    lastConfigSignature = sig;
  }
  return supabaseClient;
}

export function isSupabaseMode() {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url && anonKey);
}

export function getActiveUserId() {
  return localStorage.getItem(ACTIVE_USER_KEY) || '';
}

export function setActiveUserId(userId) {
  if (userId) {
    localStorage.setItem(ACTIVE_USER_KEY, userId);
  } else {
    localStorage.removeItem(ACTIVE_USER_KEY);
  }
}

// --- LocalStorage helpers ---
function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

// --- Profiles ---
export async function getProfile(userId) {
  const client = getClient();
  if (client) {
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
  const profiles = readLocal(LOCAL_PROFILES_KEY, {});
  return profiles[userId] || null;
}

export async function upsertProfile({ user_id, sex, default_bodyweight }) {
  const client = getClient();
  if (client) {
    const { data, error } = await client
      .from('profiles')
      .upsert(
        { user_id, sex, default_bodyweight: Number(default_bodyweight) },
        { onConflict: 'user_id' }
      )
      .select()
      .single();
    if (error) throw error;
    return data;
  }
  const profiles = readLocal(LOCAL_PROFILES_KEY, {});
  const existing = profiles[user_id];
  const record = {
    user_id,
    sex,
    default_bodyweight: Number(default_bodyweight),
    created_at: existing?.created_at || new Date().toISOString(),
  };
  profiles[user_id] = record;
  writeLocal(LOCAL_PROFILES_KEY, profiles);
  return record;
}

// --- Workout Logs ---
export async function listLogsForUser(userId) {
  const client = getClient();
  if (client) {
    const { data, error } = await client
      .from('workout_logs')
      .select('*')
      .eq('user_id', userId)
      .order('workout_date', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const logs = readLocal(LOCAL_LOGS_KEY, []);
  return logs
    .filter((l) => l.user_id === userId)
    .sort((a, b) => a.workout_date.localeCompare(b.workout_date) || a.created_at.localeCompare(b.created_at));
}

export async function insertLog(log) {
  const client = getClient();
  if (client) {
    const { data, error } = await client
      .from('workout_logs')
      .insert(log)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
  const logs = readLocal(LOCAL_LOGS_KEY, []);
  const record = {
    ...log,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  };
  logs.push(record);
  writeLocal(LOCAL_LOGS_KEY, logs);
  return record;
}

export async function deleteLog(logId) {
  const client = getClient();
  if (client) {
    const { error } = await client.from('workout_logs').delete().eq('id', logId);
    if (error) throw error;
    return;
  }
  const logs = readLocal(LOCAL_LOGS_KEY, []);
  writeLocal(
    LOCAL_LOGS_KEY,
    logs.filter((l) => l.id !== logId)
  );
}

// --- Admin Auth & Queries ---
export async function getAdminSession() {
  const client = getClient();
  if (client) {
    const { data, error } = await client.auth.getSession();
    if (error || !data.session) return null;
    const { data: adminRow } = await client
      .from('admin_users')
      .select('auth_uid, email')
      .eq('auth_uid', data.session.user.id)
      .maybeSingle();
    if (!adminRow) return null;
    return { email: data.session.user.email, uid: data.session.user.id };
  }
  return readLocal(LOCAL_ADMIN_KEY, null);
}

export async function adminSignIn(email, password) {
  const client = getClient();
  if (client) {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    const { data: adminRow, error: adminErr } = await client
      .from('admin_users')
      .select('auth_uid, email')
      .eq('auth_uid', data.user.id)
      .maybeSingle();
    if (adminErr || !adminRow) {
      await client.auth.signOut();
      throw new Error('このアカウントは管理者テーブル (admin_users) に登録されていません。');
    }
    return { email: data.user.email, uid: data.user.id };
  }
  // Local demo admin login
  if (email === 'admin@demo.local' && password === 'admin1234') {
    const session = { email, uid: 'local-admin' };
    writeLocal(LOCAL_ADMIN_KEY, session);
    return session;
  }
  throw new Error('ローカルデモモードの管理者アカウントは admin@demo.local / admin1234 です。');
}

export async function adminSignOut() {
  const client = getClient();
  if (client) {
    await client.auth.signOut();
    return;
  }
  localStorage.removeItem(LOCAL_ADMIN_KEY);
}

export async function adminListAllProfiles() {
  const client = getClient();
  if (client) {
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  const profiles = readLocal(LOCAL_PROFILES_KEY, {});
  return Object.values(profiles);
}

export async function adminListAllLogs() {
  const client = getClient();
  if (client) {
    const { data, error } = await client
      .from('workout_logs')
      .select('*')
      .order('workout_date', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  return readLocal(LOCAL_LOGS_KEY, []);
}
