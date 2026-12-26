// src/hooks/useAuthSession.js — 集中管理 Firebase Auth 狀態、Custom Claims 角色驗證與登入/登出流程
import { useState, useEffect, useCallback } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, signInWithEmailAndPassword, signOut, onAuthStateChanged } from '../firebase';
import { APP_ID } from '../config';
import { getCandidateStudentAuthEmails, buildLoginDirectoryKey } from '../features/accounts/utils';

export function useAuthSession({ students = [], toast, navigate }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [appId, setAppId] = useState(APP_ID);
  const [currentUserInfo, setCurrentUserInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showLoginModal, setShowLoginModal] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) {
        setUser(null);
        setRole(null);
        setCurrentUserInfo(null);
        setShowLoginModal(true);
        setLoading(false);
        return;
      }

      try {
        const tokenResult = await u.getIdTokenResult();
        const claims = tokenResult?.claims || {};
        if (claims.tenantId) setAppId(claims.tenantId);

        const resolvedRole =
          claims.role === 'admin' || claims.role === 'student'
            ? claims.role
            : u.email?.toLowerCase().endsWith('@bcklas.squash')
            ? 'student'
            : 'admin';

        setUser(u);
        setRole(resolvedRole);
        setShowLoginModal(false);
      } catch (err) {
        console.error('Failed to resolve auth token claims:', err);
        setUser(u);
        setRole(u.email?.toLowerCase().endsWith('@bcklas.squash') ? 'student' : 'admin');
        setShowLoginModal(false);
      } finally {
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (role === 'student' && user?.email) {
      const normalized = user.email.toLowerCase();
      const matched = students.find((s) => s.authEmail?.toLowerCase() === normalized);
      if (matched) {
        setCurrentUserInfo(matched);
      } else {
        setCurrentUserInfo((prev) => prev || { name: '同學', authEmail: normalized });
      }
    } else if (role === 'admin') {
      setCurrentUserInfo(null);
    }
  }, [role, user, students]);

  const handleLogin = useCallback(
    async (type, credentials) => {
      if (type === 'admin') {
        const { email, password } = credentials;
        if (!email || !password) {
          toast.warning('請輸入教練電郵和密碼');
          return;
        }
        try {
          const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
          const tokenResult = await cred.user.getIdTokenResult();
          const claimRole = tokenResult?.claims?.role;
          const isStudentAccount =
            claimRole === 'student' || cred.user.email?.toLowerCase().endsWith('@bcklas.squash');

          if (isStudentAccount) {
            await signOut(auth);
            toast.error('此帳號為學員帳號，請切換至「學員入口」登入。');
            return;
          }
          if (tokenResult?.claims?.tenantId) setAppId(tokenResult.claims.tenantId);
          setRole('admin');
          setShowLoginModal(false);
          navigate('/competitions');
          toast.success('歡迎回來，教練！');
        } catch (error) {
          console.error('Admin Login failed', error);
          toast.error('登入失敗：請確認教練帳號密碼是否正確');
        }
      } else {
        const { classStr, classNo, password } = credentials;
        if (!classStr || !classNo || !password) {
          toast.warning('請輸入班別、班號和密碼');
          return;
        }
        const candidates = getCandidateStudentAuthEmails(classStr, classNo);
        if (candidates.length === 0) {
          toast.warning('請輸入有效的班別與班號');
          return;
        }
        // 查詢升班／重新分班對照表（login_directory）：若該新班別學號對應舊 Auth 電郵，排在第一位嘗試
        const dirKey = buildLoginDirectoryKey(classStr, classNo);
        if (dirKey && db) {
          try {
            const dirSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'login_directory', dirKey));
            const mappedEmail = dirSnap.exists() ? String(dirSnap.data()?.authEmail || '').trim().toLowerCase() : '';
            if (mappedEmail && !candidates.includes(mappedEmail)) {
              candidates.unshift(mappedEmail);
            } else if (mappedEmail) {
              candidates.splice(candidates.indexOf(mappedEmail), 1);
              candidates.unshift(mappedEmail);
            }
          } catch {
            // 若規則尚未部署或網路離線，靜默降級使用候選清單
          }
        }
        try {
          let cred = null;
          let matchedEmail = candidates[0];
          let lastError = null;

          for (const candidateEmail of candidates) {
            try {
              cred = await signInWithEmailAndPassword(auth, candidateEmail, password);
              matchedEmail = candidateEmail;
              break;
            } catch (err) {
              lastError = err;
            }
          }

          if (!cred) {
            throw lastError || new Error('Student login failed');
          }

          const tokenResult = await cred.user.getIdTokenResult();
          if (tokenResult?.claims?.tenantId) setAppId(tokenResult.claims.tenantId);
          const matchedStudent = students.find((s) => s.authEmail?.toLowerCase() === matchedEmail);
          if (matchedStudent) {
            setCurrentUserInfo(matchedStudent);
          } else {
            setCurrentUserInfo({ name: '同學', authEmail: matchedEmail });
          }
          setRole('student');
          setShowLoginModal(false);
          navigate('/my-dashboard');
          toast.success(
            matchedStudent?.mustChangePassword
              ? '登入成功！建議立即修改初始 6 位數密碼。'
              : '登入成功！歡迎回到你的專屬主頁。'
          );
        } catch (error) {
          console.error('Student Login failed', error);
          toast.error('登入失敗：請確認班別、班號和密碼是否正確');
        }
      }
    },
    [students, toast, navigate]
  );

  const handleLogout = useCallback(async () => {
    try {
      await signOut(auth);
      setRole(null);
      setCurrentUserInfo(null);
      setShowLoginModal(true);
      navigate('/');
    } catch (e) {
      console.error('Logout error', e);
    }
  }, [navigate]);

  return {
    user,
    role,
    appId,
    currentUserInfo,
    setCurrentUserInfo,
    loading,
    showLoginModal,
    handleLogin,
    handleLogout,
  };
}
