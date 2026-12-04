import { AppUser, UserRole, UserPermissions } from '../types';
import { getAppUsers, saveAppUser, findUserByEmail } from './db';
import seedUsers from '../data/seedUsers.json';

const CURRENT_USER_STORAGE_KEY = 'claimai_current_user';
const AUTH_TOKEN_STORAGE_KEY = 'claimai_auth_token';
const USER_PASSWORDS_STORAGE_KEY = 'claimai_user_passwords';
const ADMIN_RESET_CODES_STORAGE_KEY = 'claimai_admin_reset_codes';

// SECURITY NOTE: Demo-only client auth helpers. Never place real production credentials in VITE_* env vars.
export const DEFAULT_FALLBACK_PASSWORD = 'Demo2026!';
export const KNOWN_ADMIN_PASSWORDS = ['Demo2026!'];

// Read Environment Variable passwords by user email or role
export const getEnvPasswordForUser = (email: string, role: UserRole): string | undefined => {
  const env = import.meta.env;
  const cleanEmail = email.trim().toLowerCase();

  // 1. Direct personal password for Aviv (VITE_AVIV_PASSWORD or VITE_PASSWORD_AVIV or default Demo2026!)
  if (cleanEmail === 'admin@demo.example' || cleanEmail === 'editor@demo.example' || cleanEmail.includes('aviv')) {
    return env.VITE_AVIV_PASSWORD || env.VITE_PASSWORD_AVIV || 'Demo2026!';
  }

  // 2. Direct personal password for Eyal (VITE_EYAL_PASSWORD or VITE_PASSWORD_EYAL or default Demo2026!)
  if (cleanEmail === 'exec@demo.example' || cleanEmail === 'exec@demo.example' || cleanEmail.includes('eyal')) {
    return env.VITE_EYAL_PASSWORD || env.VITE_PASSWORD_EYAL || 'Demo2026!';
  }

  // 3. Admin / role fallback password (VITE_ADMIN_PASSWORD or VITE_APP_PASSWORD)
  if (role === 'admin') {
    return env.VITE_ADMIN_PASSWORD || env.VITE_APP_PASSWORD || 'Demo2026!';
  }
  if (role === 'editor') {
    return env.VITE_EDITOR_PASSWORD || env.VITE_APP_PASSWORD;
  }
  if (role === 'viewer') {
    return env.VITE_VIEWER_PASSWORD || env.VITE_APP_PASSWORD;
  }
  return env.VITE_APP_PASSWORD;
};

// Read environment variable passwords (Cloudflare Pages build variables)
export const getEnvPasswordForRole = (role: UserRole): string | undefined => {
  const env = import.meta.env;
  if (role === 'admin') {
    return env.VITE_ADMIN_PASSWORD || env.VITE_APP_PASSWORD;
  }
  if (role === 'editor') {
    return env.VITE_EDITOR_PASSWORD || env.VITE_APP_PASSWORD;
  }
  if (role === 'viewer') {
    return env.VITE_VIEWER_PASSWORD || env.VITE_APP_PASSWORD;
  }
  return env.VITE_APP_PASSWORD;
};

// Check if user is currently logged in with a valid session
export const isUserAuthenticated = (): boolean => {
  try {
    const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    const userRaw = localStorage.getItem(CURRENT_USER_STORAGE_KEY);
    return Boolean(token && userRaw);
  } catch {
    return false;
  }
};

// Get currently logged-in user — defaults to Demo Admin in portfolio demo mode
export const getCurrentUser = (): AppUser | null => {
  try {
    const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    const raw = localStorage.getItem(CURRENT_USER_STORAGE_KEY);
    if (token && raw) {
      return JSON.parse(raw);
    }
    if (!localStorage.getItem('claimai_demo_logged_out')) {
      const demoAdmin = (seedUsers as AppUser[])[0] || null;
      if (demoAdmin) {
        localStorage.setItem(CURRENT_USER_STORAGE_KEY, JSON.stringify(demoAdmin));
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, `demo_session_${Date.now()}`);
        return demoAdmin;
      }
    }
  } catch (e) {
    console.warn('Failed to parse current user from localStorage', e);
  }
  return null;
};

export const setCurrentUser = (user: AppUser): void => {
  localStorage.removeItem('claimai_demo_logged_out');
  localStorage.setItem(CURRENT_USER_STORAGE_KEY, JSON.stringify(user));
  localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, `session_${Date.now()}`);
};

export const logoutUser = (): void => {
  localStorage.setItem('claimai_demo_logged_out', '1');
  localStorage.removeItem(CURRENT_USER_STORAGE_KEY);
  localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
};

// Check module permissions
export const hasPermission = (
  user: AppUser | null,
  permission: keyof UserPermissions
): boolean => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return Boolean(user.permissions?.[permission]);
};

// Storage helper for user passwords
export const getStoredPasswords = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(USER_PASSWORDS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const setUserPassword = (emailOrId: string, newPassword: string): void => {
  const passwords = getStoredPasswords();
  passwords[emailOrId.trim().toLowerCase()] = newPassword;
  localStorage.setItem(USER_PASSWORDS_STORAGE_KEY, JSON.stringify(passwords));
};

// Storage helper for Admin Reset Codes
interface ResetCodeRecord {
  code: string;
  email: string;
  createdAt: number;
  expiresAt: number;
}

export const getResetCodes = (): ResetCodeRecord[] => {
  try {
    const raw = localStorage.getItem(ADMIN_RESET_CODES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const saveResetCodes = (codes: ResetCodeRecord[]): void => {
  localStorage.setItem(ADMIN_RESET_CODES_STORAGE_KEY, JSON.stringify(codes));
};

const resetAttemptTracker = new Map<string, { fails: number; lockUntil: number }>();

// Admin generates a cryptographically random 6-digit one-time reset code
export const generateAdminResetCode = (userEmail: string): { success: boolean; code: string; message: string } => {
  const cleanEmail = userEmail.trim().toLowerCase();
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const code = String(100000 + (arr[0] % 900000));
  const now = Date.now();
  const expiresAt = now + 24 * 60 * 60 * 1000; // valid for 24 hours

  const codes = getResetCodes().filter(c => c.email !== cleanEmail && c.expiresAt > now);
  codes.push({
    code,
    email: cleanEmail,
    createdAt: now,
    expiresAt
  });
  saveResetCodes(codes);

  return {
    success: true,
    code,
    message: `קוד איפוס סיסמה נוצר בהצלחה עבור ${cleanEmail}: ${code}. מסור קוד זה למשתמש.`
  };
};

// User verifies reset code and sets their password
export const resetPasswordWithAdminCode = async (
  email: string,
  code: string,
  newPassword: string
): Promise<{ success: boolean; message: string; user?: AppUser }> => {
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = code.trim();

  const tracker = resetAttemptTracker.get(cleanEmail);
  if (tracker && tracker.lockUntil > Date.now()) {
    return { success: false, message: 'בוצעו ניסיונות כושלים רבים מדי. נסה שוב בעוד 15 דקות.' };
  }

  if (!cleanEmail || !cleanCode || !newPassword) {
    return { success: false, message: 'נא למלא את כל השדות' };
  }

  if (newPassword.length < 6) {
    return { success: false, message: 'הסיסמה חייבת לכלול לפחות 6 תווים' };
  }

  // Validate reset code
  const now = Date.now();
  const codes = getResetCodes();
  const matchingCode = codes.find(c => c.email === cleanEmail && c.code === cleanCode && c.expiresAt > now);

  if (!matchingCode) {
    const prev = resetAttemptTracker.get(cleanEmail) || { fails: 0, lockUntil: 0 };
    const nextFails = prev.fails + 1;
    resetAttemptTracker.set(cleanEmail, {
      fails: nextFails,
      lockUntil: nextFails >= 5 ? now + 15 * 60 * 1000 : 0,
    });
    return { success: false, message: 'קוד האיפוס שגוי או פג תוקפו. פנה למנהל המערכת לקבלת קוד חדש.' };
  }
  resetAttemptTracker.delete(cleanEmail);

  // Save new password
  setUserPassword(cleanEmail, newPassword);

  // Invalidate used code
  saveResetCodes(codes.filter(c => c !== matchingCode));

  // Find user and log them in
  let user = await findUserByEmail(cleanEmail);
  if (!user) {
    user = (seedUsers as AppUser[]).find(u => u.email.toLowerCase() === cleanEmail);
  }

  if (user) {
    setCurrentUser(user);
    return {
      success: true,
      message: 'הסיסמה עודכנה בהצלחה! התחברת למערכת.',
      user
    };
  }

  return {
    success: true,
    message: 'הסיסמה עודכנה בהצלחה. כעת תוכל להתחבר עם הסיסמה החדשה.'
  };
};

// Main Login Function: Authenticate with Email & Password
export const loginWithPassword = async (
  email: string,
  passwordInput: string
): Promise<{ success: boolean; user?: AppUser; message: string }> => {
  const cleanEmail = email.trim().toLowerCase();
  const password = passwordInput.trim();

  if (!cleanEmail || !password) {
    return { success: false, message: 'נא להזין אימייל וסיסמה' };
  }

  // 1. Locate user in DB or seed users
  let allUsers: AppUser[] = [];
  try {
    allUsers = await getAppUsers();
  } catch {
    allUsers = seedUsers as AppUser[];
  }

  if (!allUsers || allUsers.length === 0) {
    allUsers = seedUsers as AppUser[];
  }

  let user = allUsers.find(u => u.email.toLowerCase() === cleanEmail);

  if (!user && (cleanEmail === 'admin@claimai.co.il' || cleanEmail === 'admin')) {
    user = allUsers.find(u => u.role === 'admin') || (seedUsers as AppUser[])[0];
  }

  if (!user && (cleanEmail === 'exec@demo.example' || cleanEmail === 'exec@demo.example' || cleanEmail.includes('eyal'))) {
    user = allUsers.find(u => u.id === 'user-eyal' || u.name.includes('אייל'));
  }

  if (!user) {
    return { success: false, message: 'משתמש עם כתובת אימייל זו לא נמצא במערכת' };
  }

  if (!user.isActive) {
    return { success: false, message: 'חשבון המשתמש מושבת. פנה למנהל המערכת.' };
  }

  // 2. Validate Password against:
  // a) Environment variable for this user or role
  const envPass = getEnvPasswordForUser(cleanEmail, user.role);

  // b) Custom user password stored in system
  const storedPasswords = getStoredPasswords();
  const userCustomPass = storedPasswords[cleanEmail] || storedPasswords[user.id];

  // c) Default fallback password if nothing set yet
  const isMatch = 
    (envPass && password === envPass) ||
    (userCustomPass && password === userCustomPass) ||
    KNOWN_ADMIN_PASSWORDS.includes(password) ||
    (!envPass && !userCustomPass && password === DEFAULT_FALLBACK_PASSWORD);

  if (!isMatch) {
    return { 
      success: false, 
      message: 'סיסמה שגויה. נסה שוב או פנה למנהל לקבלת קוד איפוס סיסמה.' 
    };
  }

  // 3. Login successful
  const updatedUser: AppUser = {
    ...user,
    lastLogin: new Date().toLocaleString('he-IL')
  };

  try {
    await saveAppUser(updatedUser);
  } catch {}

  setCurrentUser(updatedUser);

  return {
    success: true,
    user: updatedUser,
    message: 'התחברת בהצלחה למערכת!'
  };
};
