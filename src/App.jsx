// File: src/App.jsx
// Version 2.0: 路由與重型元件全面導入 React.lazy 動態載入、抽離 AppShell / useAuthSession / Elo 引擎

import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, useNavigate, Navigate } from 'react-router-dom';
import { Loader2, Trophy as TrophyIcon, X } from 'lucide-react';
import {
  collection, doc, setDoc, onSnapshot, arrayUnion, arrayRemove,
  addDoc, deleteDoc, serverTimestamp, updateDoc, writeBatch, increment
} from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

import { ACHIEVEMENT_DATA, BADGE_DATA } from './constants/data';
import { APP_VERSION } from './config';
import { log } from './utils/logger';
import { db, firebaseConfig, createUserWithEmailAndPassword } from './firebase';
import { FeedbackProvider, useFeedback } from './context/FeedbackContext';
import { useFirebaseData } from './hooks/useFirebaseData';
import { useAuthSession } from './hooks/useAuthSession';
import { calculateMatchEloSettlement } from './features/league/elo';
import {
  getAcademicYear, readCSVFile, compressImage, getYouTubeEmbedUrl,
  sanitizeHttpUrl, parseCsvRow
} from './utils/helpers';

import AppShell from './components/AppShell';
import LoginScreen from './components/LoginScreen';
import LiveScoreboardDisplay from './components/LiveScoreboardDisplay';
import { PageLoader } from './components/ui';

// --- 動態載入頁面（Code-Splitting 大幅縮減首屏載入體積）---
const CompetitionsPage = lazy(() => import('./pages/CompetitionsPage'));
const SocialFeedPage = lazy(() => import('./pages/SocialFeedPage'));
const WallOfFamePage = lazy(() => import('./pages/WallOfFamePage'));
const MonthlyStarsPage = lazy(() => import('./pages/MonthlyStarsPage'));
const MonthlyStarsAdminPage = lazy(() => import('./pages/MonthlyStarsAdminPage'));
const RankingPage = lazy(() => import('./pages/RankingPage'));
const LeaguePage = lazy(() => import('./pages/LeaguePage'));
const GalleryPage = lazy(() => import('./pages/GalleryPage'));
const AwardsPage = lazy(() => import('./pages/AwardsPage'));
const SeasonArchivesPage = lazy(() => import('./pages/SeasonArchivesPage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AssessmentsPage = lazy(() => import('./pages/AssessmentsPage'));
const RosterPage = lazy(() => import('./pages/RosterPage'));
const AttendancePage = lazy(() => import('./pages/AttendancePage'));
const FinancialPage = lazy(() => import('./pages/FinancialPage'));
const ExternalMatchesPage = lazy(() => import('./pages/ExternalMatchesPage'));
const TrainingClassesPage = lazy(() => import('./pages/TrainingClassesPage'));
const ParentCenterPage = lazy(() => import('./pages/ParentCenterPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const MyDashboardPage = lazy(() => import('./pages/MyDashboardPage'));

// --- 動態載入互動彈窗與重型圖表/PDF 元件 ---
const PlayerDashboard = lazy(() => import('./components/PlayerDashboard'));
const TacticalBoardModal = lazy(() => import('./components/TacticalBoardModal'));
const UmpirePanelModal = lazy(() => import('./components/UmpirePanelModal'));
const PlayerCardModal = lazy(() => import('./components/PlayerCardModal'));
const BadgeInfoModal = lazy(() => import('./components/BadgeInfoModal'));
const AddPlayerModal = lazy(() => import('./components/AddPlayerModal'));
const EditPlayerModal = lazy(() => import('./components/EditPlayerModal'));
const AddAwardModal = lazy(() => import('./components/AddAwardModal'));
const AddTournamentModal = lazy(() => import('./components/AddTournamentModal'));
const CreatePostModal = lazy(() => import('./components/CreatePostModal'));

const CURRENT_VERSION = APP_VERSION;

function MainApp() {
  const { toast, confirmDialog, promptDialog } = useFeedback();
  const navigate = useNavigate();

  const {
    students, competitions, monthlyStars, leagueMatches, attendanceLogs,
    schedules, galleryItems, awards, achievements, externalTournaments,
    assessments, tacticalShots, playerJournals, feedPosts, trophies, alumni,
    trainingClasses, schoolStudents
  } = useFirebaseData();

  const {
    user, role, appId, currentUserInfo, setCurrentUserInfo,
    loading, showLoginModal, handleLogin, handleLogout
  } = useAuthSession({ students, toast, navigate });

  const [liveMatches, setLiveMatches] = useState([]);
  const [seasonArchives, setSeasonArchives] = useState([]);
  const [systemConfig, setSystemConfig] = useState({ announcements: [], theme: 'default', schoolLogo: null });
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  // Modals & UI states
  const [showUmpirePanel, setShowUmpirePanel] = useState(false);
  const [showTacticalBoard, setShowTacticalBoard] = useState(false);
  const [showAddPlayerModal, setShowAddPlayerModal] = useState(false);
  const [showCreatePostModal, setShowCreatePostModal] = useState(false);
  const [showAddAwardModal, setShowAddAwardModal] = useState(false);
  const [showTournamentModal, setShowTournamentModal] = useState(false);
  const [showAwardModal, setShowAwardModal] = useState(false);
  const [showcaseEditorOpen, setShowcaseEditorOpen] = useState(false);

  const [editingStudent, setEditingStudent] = useState(null);
  const [viewingStudent, setViewingStudent] = useState(null);
  const [showPlayerCard, setShowPlayerCard] = useState(null);
  const [viewingBadge, setViewingBadge] = useState(null);
  const [studentToAward, setStudentToAward] = useState(null);
  const [activeLeagueMatch, setActiveLeagueMatch] = useState(null);
  const [selectedFeaturedBadges, setSelectedFeaturedBadges] = useState([]);

  const [selectedTournament, setSelectedTournament] = useState('');
  const [awardsViewMode, setAwardsViewMode] = useState('grid');
  const [viewingImage, setViewingImage] = useState(null);
  const [currentAlbum, setCurrentAlbum] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);

  const [importEncoding, setImportEncoding] = useState('AUTO');
  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');
  const [attendanceClassFilter, setAttendanceClassFilter] = useState('ALL');
  const [selectedYearFilter, setSelectedYearFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const galleryInputRef = useRef(null);

  const [newAssessment, setNewAssessment] = useState({
    studentId: '', date: new Date().toISOString().split('T')[0], situps: '', shuttleRun: '', enduranceRun: '',
    gripStrength: '', flexibility: '', fhDrive: '', bhDrive: '', fhVolley: '', bhVolley: '', notes: ''
  });

  useEffect(() => {
    const storedVersion = localStorage.getItem('app_version');
    if (storedVersion !== CURRENT_VERSION) {
      log(`[System] Detected new version: ${CURRENT_VERSION}. Updating version marker...`);
      localStorage.setItem('app_version', CURRENT_VERSION);
      if ('caches' in window) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    const theme = systemConfig?.theme || 'default';
    document.body.className = `theme-${theme}`;
  }, [systemConfig?.theme]);

  useEffect(() => {
    const defaultLogoUrl = 'https://cdn.jsdelivr.net/gh/ckysams-lab/Squash_reactweb@56552b6e92b3e5d025c5971640eeb4e5b1973e13/image%20(1).png';
    const logoUrl = systemConfig?.schoolLogo || defaultLogoUrl;
    try {
      const link = document.querySelector("link[rel~='icon']") || document.createElement('link');
      link.type = 'image/png';
      link.rel = 'icon';
      link.href = logoUrl;
      document.getElementsByTagName('head')[0].appendChild(link);
      document.title = 'BCKLAS 壁球校隊系統';
    } catch (e) {
      console.error('Favicon error', e);
    }
  }, [systemConfig?.schoolLogo]);

  useEffect(() => {
    if (!user) return;
    try {
      const listeners = [];
      const systemConfigRef = doc(db, 'artifacts', appId, 'public', 'data', 'config', 'system');

      listeners.push(
        onSnapshot(
          systemConfigRef,
          (docSnap) => {
            if (docSnap.exists()) {
              setSystemConfig(docSnap.data());
            } else if (role === 'admin') {
              setDoc(systemConfigRef, { announcements: [], theme: 'default', schoolLogo: null });
            }
          },
          (e) => console.error('Config err', e)
        )
      );

      const liveMatchesRef = collection(db, 'artifacts', appId, 'public', 'data', 'live_matches');
      listeners.push(
        onSnapshot(
          liveMatchesRef,
          (snap) => setLiveMatches(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
          (e) => console.error('Live matches err', e)
        )
      );

      const archivesRef = collection(db, 'artifacts', appId, 'public', 'data', 'season_archives');
      listeners.push(
        onSnapshot(
          archivesRef,
          (snap) => setSeasonArchives(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
          (e) => console.error('Archives err', e)
        )
      );

      return () => listeners.forEach((unsub) => unsub());
    } catch (e) {
      console.error('Firestore Init Error:', e);
    }
  }, [user, appId, role]);

  const syncGoogleDriveGallery = useCallback(async () => {
    setIsSyncingDrive(true);
    try {
      const gasUrl = 'https://script.google.com/macros/s/AKfycby_ynudWf8U11QIpm5SdVJgFvFoOM4yVZzw_b-VrT5f6t2BnVavzYjdDBUMP3JIg91zfw/exec';
      const response = await fetch(gasUrl);
      const result = await response.json();

      if (result.status === 'success' && Array.isArray(result.data)) {
        const batch = writeBatch(db);
        const galleryColRef = collection(db, 'artifacts', appId, 'public', 'data', 'gallery');
        let itemsToSyncCount = 0;
        const existingDriveImageUrls = new Set(galleryItems.filter((item) => item.isDrive).map((item) => item.url));

        result.data.forEach((album) => {
          if (album.photos && Array.isArray(album.photos)) {
            album.photos.forEach((photo) => {
              const safeUrl = sanitizeHttpUrl(photo?.url);
              if (safeUrl && !existingDriveImageUrls.has(safeUrl)) {
                const newDocRef = doc(galleryColRef);
                batch.set(newDocRef, {
                  type: 'image',
                  url: safeUrl,
                  title: album.album || 'Drive 相冊',
                  description: photo.name || `來自 ${album.album}`,
                  isDrive: true,
                  timestamp: serverTimestamp(),
                });
                itemsToSyncCount++;
              }
            });
          }
        });

        if (itemsToSyncCount > 0) {
          await batch.commit();
          toast.success(`成功從 Google Drive 同步並儲存了 ${itemsToSyncCount} 個新項目！`);
        } else {
          toast.info('Google Drive 中沒有找到新的照片可以同步，所有項目皆為最新。');
        }
      } else {
        toast.error('同步失敗：' + (result.message || '無法解析來自 Google Drive 的資料。'));
      }
    } catch (error) {
      console.error('Drive sync error:', error);
      toast.error('網路錯誤，無法連接 Google Drive。');
    }
    setIsSyncingDrive(false);
  }, [galleryItems, appId, toast]);

  const handleSaveFeaturedBadges = useCallback(async () => {
    if (!currentUserInfo) return;
    const studentData = students.find((s) => s.authEmail === currentUserInfo.authEmail || s.id === currentUserInfo.id);
    if (!studentData || !studentData.id) {
      toast.error('找不到你的帳號資料，請嘗試重新登入再試一次！');
      return;
    }

    setIsUpdating(true);
    try {
      const studentRef = doc(db, 'artifacts', appId, 'public', 'data', 'students', studentData.id);
      await updateDoc(studentRef, { featuredBadges: selectedFeaturedBadges, lastUpdated: serverTimestamp() });
      setCurrentUserInfo((prev) => ({ ...prev, featuredBadges: selectedFeaturedBadges }));
      toast.success('你的勳章展示牆已成功更新！');
      setShowcaseEditorOpen(false);
    } catch (e) {
      console.error('Failed to save featured badges:', e);
      toast.error(`儲存失敗 (${e.code || '未知錯誤'})，請聯絡教練或檢查網路。`);
    }
    setIsUpdating(false);
  }, [currentUserInfo, students, selectedFeaturedBadges, appId, setCurrentUserInfo, toast]);

  const awardAchievement = useCallback(async (badgeId, studentId, level = 1) => {
    if (!badgeId || !studentId) return;
    const existingBadge = achievements.find((ach) => ach.studentId === studentId && ach.badgeId === badgeId);
    try {
      if (existingBadge) {
        if (existingBadge.level !== level) {
          const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'achievements', existingBadge.id);
          await updateDoc(docRef, { level, timestamp: serverTimestamp() });
          const badgeName = ACHIEVEMENT_DATA[badgeId].levels[level].name;
          toast.success(`成功將學員徽章更新為「${badgeName}」！`);
        } else {
          toast.info('該學員已擁有此等級的徽章，無需重複授予。');
        }
        return;
      }
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'achievements'), {
        studentId,
        badgeId,
        level,
        timestamp: serverTimestamp(),
      });
      const badgeName = ACHIEVEMENT_DATA[badgeId].levels[level].name;
      toast.success(`成功授予學員「${badgeName}」徽章！`);
    } catch (e) {
      console.error('Failed to award achievement:', e);
      toast.error('授予失敗，請檢查網絡連線。');
    }
  }, [achievements, appId, toast]);

  const handleManualAward = useCallback((student) => {
    setStudentToAward(student);
    setShowAwardModal(true);
  }, []);

  const dashboardStats = useMemo(() => {
    const now = new Date();
    const todayZero = new Date(now.setHours(0, 0, 0, 0));
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const currentAcademicYear = getAcademicYear(now);
    const safeSchedules = Array.isArray(schedules) ? schedules : [];
    const safeCompetitions = Array.isArray(competitions) ? competitions : [];
    const safeAwards = Array.isArray(awards) ? awards : [];

    const thisMonthTrainings = safeSchedules.filter((s) => {
      if (!s.date) return false;
      const d = new Date(s.date);
      return !isNaN(d) && d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    }).length;

    const futureCompetitions = safeCompetitions
      .filter((c) => c.date && new Date(c.date) >= todayZero)
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    let daysToNextMatch = '-';
    if (futureCompetitions.length > 0) {
      const nextMatchDate = new Date(futureCompetitions[0].date);
      if (!isNaN(nextMatchDate)) {
        const diffDays = Math.ceil(Math.abs(nextMatchDate - todayZero) / (1000 * 60 * 60 * 24));
        daysToNextMatch = diffDays === 0 ? 'Today!' : `${diffDays}`;
      }
    }

    const awardsThisYear = safeAwards.filter((a) => {
      if (!a.date) return false;
      const d = new Date(a.date);
      return !isNaN(d) && getAcademicYear(d) === currentAcademicYear;
    }).length;

    return { thisMonthTrainings, daysToNextMatch, awardsThisYear };
  }, [schedules, competitions, awards]);

  const galleryAlbums = useMemo(() => {
    const albums = {};
    const safeGallery = Array.isArray(galleryItems) ? galleryItems : [];
    safeGallery.forEach((item) => {
      const title = item.title || '未分類相冊';
      if (!albums[title]) {
        albums[title] = {
          title,
          cover: item.url,
          count: 0,
          items: [],
          type: item.type,
          lastUpdated: item.timestamp?.seconds || 0,
          isDrive: item.isDrive || false,
        };
      }
      albums[title].count += 1;
      albums[title].items.push(item);
      if (item.timestamp?.seconds && item.timestamp.seconds > albums[title].lastUpdated) {
        albums[title].cover = item.url;
        albums[title].lastUpdated = item.timestamp.seconds;
      }
    });
    return Object.values(albums).sort((a, b) => b.lastUpdated - a.lastUpdated);
  }, [galleryItems]);

  const handleSaveAssessment = useCallback(async () => {
    const {
      studentId, date, notes = '', situps = 0, shuttleRun = 0, enduranceRun = 0,
      gripStrength = 0, flexibility = 0, fhDrive = 0, bhDrive = 0, fhVolley = 0, bhVolley = 0,
      rankT1 = '', rankT2 = '', rankT3 = '', hoursT1 = '', hoursT2 = '', hoursT3 = ''
    } = newAssessment;
    if (!studentId || !date) {
      toast.warning('請選擇學員並填寫評估日期！');
      return;
    }
    setIsUpdating(true);
    try {
      const cleanDataToSave = {
        studentId,
        date,
        notes: notes || '',
        situps: Number(situps) || 0,
        shuttleRun: Number(shuttleRun) || 0,
        enduranceRun: Number(enduranceRun) || 0,
        gripStrength: Number(gripStrength) || 0,
        flexibility: Number(flexibility) || 0,
        fhDrive: Number(fhDrive) || 0,
        bhDrive: Number(bhDrive) || 0,
        fhVolley: Number(fhVolley) || 0,
        bhVolley: Number(bhVolley) || 0,
        rankT1: String(rankT1 || ''),
        rankT2: String(rankT2 || ''),
        rankT3: String(rankT3 || ''),
        hoursT1: String(hoursT1 || ''),
        hoursT2: String(hoursT2 || ''),
        hoursT3: String(hoursT3 || ''),
        timestamp: serverTimestamp(),
      };
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'assessments'), cleanDataToSave);
      toast.success('綜合能力評估儲存成功！');
      setNewAssessment({
        studentId: '', date: new Date().toISOString().split('T')[0], situps: '', shuttleRun: '', enduranceRun: '',
        gripStrength: '', flexibility: '', fhDrive: '', bhDrive: '', fhVolley: '', bhVolley: '', notes: '',
        rankT1: '', rankT2: '', rankT3: '', hoursT1: '', hoursT2: '', hoursT3: ''
      });
    } catch (e) {
      console.error('Failed to save assessment:', e);
      toast.error(`儲存失敗：${e.message}`);
    }
    setIsUpdating(false);
  }, [newAssessment, appId, toast]);

  const handleAddJournalEntry = useCallback(async (studentId, content) => {
    if (!content.trim()) return;
    setIsUpdating(true);
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'player_journals'), {
        studentId,
        coachContent: content,
        coachId: currentUserInfo?.id || 'admin',
        coachName: currentUserInfo?.name || '教練',
        studentReply: null,
        createdAt: serverTimestamp(),
      });
      toast.success('成長日誌已發佈！');
    } catch (e) {
      console.error('Failed to add journal entry:', e);
      toast.error('新增日誌失敗，請檢查網路。');
    }
    setIsUpdating(false);
  }, [currentUserInfo, appId, toast]);

  const handleReplyJournalEntry = useCallback(async (journalId, replyContent) => {
    if (!replyContent.trim()) return;
    setIsUpdating(true);
    try {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'player_journals', journalId);
      await updateDoc(docRef, { studentReply: replyContent, repliedAt: serverTimestamp() });
      toast.success('已儲存你的賽後反思！');
    } catch (e) {
      console.error('Failed to reply journal entry:', e);
      toast.error('回覆失敗，請檢查網路。');
    }
    setIsUpdating(false);
  }, [appId, toast]);

  const handleLikePost = useCallback(async (postId) => {
    const actorId = role === 'admin' ? 'admin' : currentUserInfo?.id;
    if (!actorId) return;
    const post = feedPosts.find((p) => p.id === postId);
    if (!post) return;
    const postRef = doc(db, 'artifacts', appId, 'public', 'data', 'feed_posts', postId);
    const hasLiked = post.likes?.includes(actorId);
    try {
      await updateDoc(postRef, { likes: hasLiked ? arrayRemove(actorId) : arrayUnion(actorId) });
    } catch (e) {
      console.error('Like post failed:', e);
      toast.error('操作失敗，請稍後再試。');
    }
  }, [role, currentUserInfo, feedPosts, appId, toast]);

  const handleAddComment = useCallback(async (postId, text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const postRef = doc(db, 'artifacts', appId, 'public', 'data', 'feed_posts', postId);
    const newComment = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      authorId: role === 'admin' ? 'admin' : (currentUserInfo?.id || user?.uid || 'student'),
      authorName: role === 'admin' ? '校隊教練' : (currentUserInfo?.name || '隊員'),
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    try {
      await updateDoc(postRef, { comments: arrayUnion(newComment) });
    } catch (e) {
      console.error('Add comment failed:', e);
      toast.error('留言失敗，請稍後再試。');
    }
  }, [role, currentUserInfo, user, appId, toast]);

  const deleteItem = useCallback(async (col, id) => {
    if (role !== 'admin') return;
    const confirmed = await confirmDialog({
      title: '確認永久刪除',
      message: '確定要永久刪除這個項目嗎？此操作無法復原。',
      confirmText: '刪除',
      danger: true,
    });
    if (confirmed) {
      try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', col, id));
        toast.success('已刪除項目。');
      } catch (e) {
        console.error('Delete item failed:', e);
        toast.error('刪除失敗，請檢查權限或網路連線。');
      }
    }
  }, [role, appId, confirmDialog, toast]);

  const handleSetupStudentAuth = useCallback(async (student, password) => {
    if (!password || password.length < 6) {
      toast.warning('密碼無效或太短 (Firebase 規定最少 6 位數)！');
      return;
    }
    const studentAuthEmail = `${student.class.toLowerCase().trim()}${student.classNo.trim()}@bcklas.squash`;
    setIsUpdating(true);
    try {
      const tempApp = initializeApp(firebaseConfig, 'TempApp');
      const tempAuth = getAuth(tempApp);
      await createUserWithEmailAndPassword(tempAuth, studentAuthEmail, password);
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', student.id), {
        authEmail: studentAuthEmail,
        lastUpdated: serverTimestamp(),
      });
      await deleteApp(tempApp);
      toast.success(`已為 ${student.name} 建立登入帳號 (${student.class} ${student.classNo})！`);
    } catch (error) {
      console.error('建立學生帳號失敗:', error);
      if (error.code === 'auth/email-already-in-use') {
        toast.error(`帳號 (${studentAuthEmail}) 已被註冊過！如需重設密碼，請由學員於「我的表現」自行修改或於 Firebase 後台重設。`);
      } else {
        toast.error(`建立帳號發生錯誤: ${error.message}`);
      }
    }
    setIsUpdating(false);
  }, [appId, toast]);

  const rankedStudents = useMemo(() => {
    if (!Array.isArray(students)) return [];
    const uniqueMap = new Map();
    students.forEach((s) => {
      const currentPoints = Number(s.points) || 0;
      if (!uniqueMap.has(s.id) || currentPoints > uniqueMap.get(s.id).totalPoints) {
        uniqueMap.set(s.id, { ...s, totalPoints: currentPoints });
      }
    });

    return Array.from(uniqueMap.values()).sort((a, b) => {
      const pointsA = Number(a.totalPoints) || 0;
      const pointsB = Number(b.totalPoints) || 0;
      if (pointsB !== pointsA) return pointsB - pointsA;
      const timeA = a.lastUpdated?.seconds || 0;
      const timeB = b.lastUpdated?.seconds || 0;
      if (timeB !== timeA) return timeB - timeA;
      const classCompare = (a.class || '').localeCompare(b.class || '');
      if (classCompare !== 0) return classCompare;
      return (a.classNo || '').localeCompare(b.classNo || '');
    });
  }, [students]);

  const handleArchiveSeason = useCallback(async () => {
    if (role !== 'admin') return;
    const seasonName = await promptDialog({
      title: '封存本賽季數據',
      message: '請輸入要封存的賽季名稱：',
      placeholder: '例如：2025/26 學年度',
      required: true,
    });
    if (!seasonName) return;

    setIsUpdating(true);
    try {
      const topPlayers = rankedStudents.slice(0, 10).map((s, idx) => ({
        rank: idx + 1,
        name: s.name,
        class: s.class,
        points: s.totalPoints || s.points,
        badge: s.badge || '無',
      }));
      const totalMatches = leagueMatches.filter((m) => m.status === 'completed').length;
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'season_archives'), {
        seasonName: seasonName.trim(),
        topPlayers,
        totalMatches,
        createdAt: serverTimestamp(),
      });
      toast.success(`成功封存「${seasonName.trim()}」賽季的排行榜與數據！`);

      const resetConfirmed = await confirmDialog({
        title: '是否一併重置學員積分？',
        message: '封存完成！是否要重置所有學員目前的積分以開啟新賽季？\n（金章 200 分、銀章 100 分、銅章 30 分、其他 0 分）',
        confirmText: '重置積分',
        danger: true,
      });
      if (resetConfirmed) {
        const batch = writeBatch(db);
        students.forEach((s) => {
          const ref = doc(db, 'artifacts', appId, 'public', 'data', 'students', s.id);
          batch.update(ref, { points: BADGE_DATA[s.badge]?.basePoints || 0, lastUpdated: serverTimestamp() });
        });
        await batch.commit();
        toast.success('新賽季已開啟！所有積分已重置。');
      }
    } catch (error) {
      console.error(error);
      toast.error('封存失敗，請檢查網絡連線。');
    }
    setIsUpdating(false);
  }, [role, rankedStudents, leagueMatches, students, appId, promptDialog, confirmDialog, toast]);

  const birthYearStats = useMemo(() => {
    const stats = {};
    rankedStudents.forEach((s) => {
      const year = s.dob ? s.dob.split('-')[0] : '';
      const key = year || '未知';
      stats[key] = (stats[key] || 0) + 1;
    });
    return stats;
  }, [rankedStudents]);

  const filteredStudents = useMemo(() => {
    return rankedStudents.filter((s) => {
      const matchSearch =
        searchTerm === '' ||
        (s.name || '').includes(searchTerm) ||
        (s.class || '').includes(searchTerm.toUpperCase());
      const matchYear =
        selectedYearFilter === 'ALL' ||
        (s.dob && s.dob.startsWith(selectedYearFilter)) ||
        (selectedYearFilter === '未知' && !s.dob);
      return matchSearch && matchYear;
    });
  }, [rankedStudents, searchTerm, selectedYearFilter]);

  const adjustPoints = useCallback(async (id, amount) => {
    if (role !== 'admin' || !user) return;
    setIsUpdating(true);
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', id), {
        points: increment(amount),
        lastUpdated: serverTimestamp(),
      });
    } catch (e) {
      console.error(e);
      toast.error('更新積分失敗');
    }
    setIsUpdating(false);
  }, [role, user, appId, toast]);

  const handleUpdateSquashClass = useCallback(async (student) => {
    const newClass = await promptDialog({
      title: `設定壁球班別 — ${student.name}`,
      message: '請輸入壁球班別（例如：A班、B班、進階班；若要清除請留空並按確定）：',
      defaultValue: student.squashClass || '',
      placeholder: '例如：進階A班',
    });
    if (newClass !== null) {
      setIsUpdating(true);
      try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', student.id), {
          squashClass: newClass.trim(),
          lastUpdated: serverTimestamp(),
        });
        toast.success(`已將 ${student.name} 的班別更新為「${newClass.trim() || '無'}」！`);
      } catch (e) {
        console.error('Update Squash Class failed', e);
        toast.error('更新失敗，請檢查網絡連線。');
      }
      setIsUpdating(false);
    }
  }, [appId, promptDialog, toast]);

  const handleSeasonReset = useCallback(async () => {
    const confirmText = await promptDialog({
      title: '警告：重置新賽季積分',
      message: "系統將根據學員的「章別」重新賦予底分（金章 200、銀章 100、銅章 30、無章 0）。\n請輸入 RESET 確認執行：",
      placeholder: 'RESET',
      required: true,
      validate: (v) => (v.trim() === 'RESET' ? null : '請輸入大寫 RESET 以確認重置'),
    });
    if (confirmText === null || confirmText.trim() !== 'RESET') return;
    setIsUpdating(true);
    try {
      const batch = writeBatch(db);
      students.forEach((s) => {
        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'students', s.id);
        batch.update(ref, { points: BADGE_DATA[s.badge]?.basePoints || 0, lastUpdated: serverTimestamp() });
      });
      await batch.commit();
      toast.success('新賽季已開啟！所有積分已重置。');
    } catch (e) {
      console.error(e);
      toast.error('重置失敗');
    }
    setIsUpdating(false);
  }, [students, appId, promptDialog, toast]);

  const generateCompetitionRoster = useCallback(() => {
    const topStudents = rankedStudents.slice(0, 5);
    if (topStudents.length === 0) {
      toast.warning('目前沒有學員資料可生成名單。');
      return;
    }
    let rosterText = '🏆 BCKLAS 壁球校隊 - 推薦出賽名單 🏆\n\n';
    topStudents.forEach((s, i) => {
      rosterText += `${i + 1}. ${s.name} (${s.class} ${s.classNo}) - 積分: ${s.totalPoints}\n`;
    });
    rosterText += '\n(由系統自動依據積分生成)';
    navigator.clipboard
      .writeText(rosterText)
      .then(() => toast.success('推薦名單已生成並複製到剪貼簿！可直接貼上至 Word 或 WhatsApp。'))
      .catch((err) => {
        console.error('複製失敗', err);
        toast.error('剪貼簿權限受阻，請重試。');
      });
  }, [rankedStudents, toast]);

  const handleAddMedia = useCallback(async () => {
    const uploadPhotos = await confirmDialog({
      title: '新增精彩花絮媒體',
      message: '請選擇要新增的媒體類型：',
      confirmText: '上傳照片相冊',
      cancelText: '新增 YouTube 影片',
    });
    if (uploadPhotos) {
      if (galleryInputRef.current) {
        galleryInputRef.current.value = '';
        galleryInputRef.current.click();
      }
    } else {
      const url = await promptDialog({
        title: '新增 YouTube 影片',
        message: '請輸入 YouTube 影片網址：',
        placeholder: 'https://www.youtube.com/watch?v=...',
        required: true,
        validate: (v) => (getYouTubeEmbedUrl(v) ? null : '請輸入有效的 YouTube 影片連結'),
      });
      if (!url) return;
      const title = await promptDialog({
        title: '影片相冊標題',
        message: '請輸入影片標題（將作為相冊名稱）：',
        defaultValue: '訓練與賽事影片',
        required: true,
      });
      if (!title) return;
      const desc = (await promptDialog({ title: '影片描述（可選）', message: '輸入影片描述（可留空）：' })) || '';
      try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'gallery'), {
          type: 'video',
          url: url.trim(),
          title: title.trim() || '未命名影片',
          description: desc.trim(),
          timestamp: serverTimestamp(),
        });
        toast.success('影片新增成功！');
      } catch (e) {
        console.error(e);
        toast.error('新增失敗');
      }
    }
  }, [appId, confirmDialog, promptDialog, toast]);

  const handleGalleryImageUpload = useCallback(async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const title = await promptDialog({
      title: `建立照片相冊 (${files.length} 張)`,
      message: '請輸入這些照片的「相冊名稱」：',
      placeholder: '例如：校際比賽花絮',
      required: true,
    });
    if (!title) return;
    const desc = (await promptDialog({ title: '統一描述（可選）', message: '請輸入相冊照片描述（可留空）：' })) || '';
    setIsUploading(true);
    let successCount = 0;
    for (let i = 0; i < files.length; i++) {
      try {
        const compressedBase64 = await compressImage(files[i]);
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'gallery'), {
          type: 'image',
          url: compressedBase64,
          title: title.trim(),
          description: desc.trim(),
          timestamp: serverTimestamp(),
        });
        successCount++;
      } catch (err) {
        console.error('Upload failed for one image', err);
      }
    }
    setIsUploading(false);
    toast.success(`成功上傳 ${successCount} 張照片至「${title.trim()}」相冊！`);
    setCurrentAlbum(null);
  }, [appId, promptDialog, toast]);

  const handleCSVImportSchedules = useCallback(async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setIsUpdating(true);
    try {
      const text = await readCSVFile(file, importEncoding);
      const lines = text.split(/\r?\n/).filter((r) => r.trim() !== '');
      if (lines.length <= 1) {
        toast.warning('CSV 檔案內沒有可匯入的資料列。');
        setIsUpdating(false);
        e.target.value = null;
        return;
      }
      const headerCols = parseCsvRow(lines[0]);
      const hasTimeCol = headerCols.length >= 6 || headerCols.some((h) => h.includes('時間') || h.toLowerCase() === 'time');
      const batch = writeBatch(db);
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'schedules');
      let imported = 0;
      lines.slice(1).forEach((row) => {
        const cols = parseCsvRow(row);
        const [className, date, time, location, coach, notes] = hasTimeCol
          ? cols
          : [cols[0], cols[1], '16:00', cols[2], cols[3], cols[4]];
        if (date && date !== '日期') {
          batch.set(doc(colRef), {
            trainingClass: className || '通用訓練班',
            date,
            time: time || '16:00',
            location: location || '學校壁球場',
            coach: coach || '待定',
            notes: notes || '',
            createdAt: serverTimestamp(),
          });
          imported++;
        }
      });
      await batch.commit();
      toast.success(`訓練班日程匯入成功（共 ${imported} 筆）！`);
    } catch (err) {
      console.error(err);
      toast.error('匯入失敗，請確認 CSV 格式');
    }
    setIsUpdating(false);
    e.target.value = null;
  }, [importEncoding, appId, toast]);

  const handleCSVImportStudents = useCallback(async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setIsUpdating(true);
    try {
      const text = await readCSVFile(file, importEncoding);
      const rows = text.split(/\r?\n/).filter((r) => r.trim() !== '').slice(1);
      const batch = writeBatch(db);
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'students');
      let imported = 0;
      rows.forEach((row) => {
        const [name, cls, no, badge, initPoints, squashClass, phone] = parseCsvRow(row);
        if (name && name !== '姓名') {
          batch.set(doc(colRef), {
            name,
            class: (cls || '1A').toUpperCase(),
            classNo: no || '0',
            badge: badge || '無',
            points: Number(initPoints) || 100,
            squashClass: squashClass || '',
            phone: phone || '',
            createdAt: serverTimestamp(),
          });
          imported++;
        }
      });
      await batch.commit();
      toast.success(`隊員名單匯入成功（共 ${imported} 名）！`);
    } catch (err) {
      console.error(err);
      toast.error('匯入失敗，請確認 CSV 格式');
    }
    setIsUpdating(false);
    e.target.value = null;
  }, [importEncoding, appId, toast]);

  const uniqueTrainingClasses = useMemo(() => {
    const fromConfigured = trainingClasses.map((tc) => tc.name).filter(Boolean);
    const fromSchedules = schedules.map((s) => s.trainingClass).filter(Boolean);
    return ['ALL', ...new Set([...fromConfigured, ...fromSchedules])];
  }, [trainingClasses, schedules]);

  const calendarEvents = useMemo(() => {
    const filtered = selectedClassFilter === 'ALL' ? schedules : schedules.filter((s) => s.trainingClass === selectedClassFilter);
    return filtered.map((s) => {
      const [year, month, day] = s.date.split('-').map(Number);
      const startTime = s.time ? s.time.split(':').map(Number) : [16, 0];
      const endTime = [startTime[0] + 2, startTime[1] || 0];
      return {
        title: `[${s.trainingClass}] ${s.time || ''}`,
        start: new Date(year, month - 1, day, startTime[0], startTime[1] || 0),
        end: new Date(year, month - 1, day, endTime[0], endTime[1]),
        resource: s,
      };
    });
  }, [schedules, selectedClassFilter]);

  const tournamentList = useMemo(() => {
    if (leagueMatches.length === 0) return [];
    const uniqueNames = [...new Set(leagueMatches.map((m) => m.tournamentName).filter(Boolean))];
    return uniqueNames.sort((a, b) => b.localeCompare(a));
  }, [leagueMatches]);

  const filteredMatches = useMemo(() => {
    if (!selectedTournament) return [];
    return leagueMatches.filter((m) => m.tournamentName === selectedTournament);
  }, [leagueMatches, selectedTournament]);

  useEffect(() => {
    if (tournamentList.length > 0 && !selectedTournament) {
      setSelectedTournament(tournamentList[0]);
    }
  }, [tournamentList, selectedTournament]);

  const groupedMatches = useMemo(() => {
    const groups = {};
    filteredMatches.forEach((match) => {
      const groupKey = match.groupName || '所有比賽';
      if (!groups[groupKey]) groups[groupKey] = [];
      groups[groupKey].push(match);
    });
    const sortedGroupKeys = Object.keys(groups).sort((a, b) => {
      if (a === '所有比賽') return -1;
      if (b === '所有比賽') return 1;
      return a.localeCompare(b);
    });
    const result = {};
    sortedGroupKeys.forEach((key) => {
      result[key] = groups[key];
    });
    return result;
  }, [filteredMatches]);

  const handleCheerMatch = useCallback(async (matchId, e) => {
    e.stopPropagation();
    if (!currentUserInfo && role !== 'admin') {
      toast.info('請先登入才能為隊友打氣喔！');
      return;
    }
    const userId = currentUserInfo?.id || 'admin';
    const matchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', matchId);
    try {
      const currentMatch = leagueMatches.find((m) => m.id === matchId);
      if (!currentMatch) return;
      const currentCheers = currentMatch.cheers || [];
      await updateDoc(matchRef, {
        cheers: currentCheers.includes(userId) ? arrayRemove(userId) : arrayUnion(userId),
      });
    } catch (error) {
      console.error('Cheer failed:', error);
    }
  }, [currentUserInfo, role, leagueMatches, appId, toast]);

  const handleUpdateLeagueMatchScore = useCallback(async (match) => {
    const p1Raw = await promptDialog({
      title: `登錄總得分 — ${match.player1Name}`,
      message: `請輸入 ${match.player1Name} 該場「總得分」（例如直落三贏 11-5, 11-5, 11-5 則輸入 33）：`,
      inputType: 'number',
      required: true,
      validate: (v) => (Number.isNaN(parseInt(v, 10)) || parseInt(v, 10) < 0 ? '總得分必須是非負整數' : null),
    });
    if (p1Raw === null) return;
    const p2Raw = await promptDialog({
      title: `登錄總得分 — ${match.player2Name || '對手'}`,
      message: `請輸入 ${match.player2Name || '對手'} 該場「總得分」：`,
      inputType: 'number',
      required: true,
      validate: (v) => (Number.isNaN(parseInt(v, 10)) || parseInt(v, 10) < 0 ? '總得分必須是非負整數' : null),
    });
    if (p2Raw === null) return;

    const totalP1 = parseInt(p1Raw, 10);
    const totalP2 = parseInt(p2Raw, 10);
    if (isNaN(totalP1) || isNaN(totalP2)) return toast.warning('總得分必須是數字！');
    if (totalP1 === totalP2) return toast.warning('總得分不能相同，壁球比賽必須分出勝負。');

    const gamesScoreString = await promptDialog({
      title: '登錄大局比分',
      message: '請輸入大局比分（例如 3-0, 3-1, 3-2）：',
      defaultValue: totalP1 > totalP2 ? '3-0' : '0-3',
      required: true,
      validate: (v) => (/^\d+-\d+$/.test(v.trim()) ? null : '請使用「數字-數字」格式，例如 3-1'),
    });
    if (!gamesScoreString) return;
    const [g1, g2] = gamesScoreString.trim().split('-');
    const score1 = parseInt(g1, 10);
    const score2 = parseInt(g2, 10);

    const settlement = calculateMatchEloSettlement({
      match,
      totalP1,
      totalP2,
      score1,
      score2,
      students: rankedStudents,
      achievements,
    });

    if (settlement.bothExternal) {
      toast.info('雙方皆為外校選手，不進行本校結算。');
      return;
    }

    const { winnerId, loserId, winner, loser, winnerDelta, loserDelta, hybridDominance, gradeMsg, badgeMsg, autoBadgesToAward } = settlement;
    const winnerName = winner ? winner.name : (winnerId === match.player1Id ? match.player1Name : match.player2Name);
    const loserName = loser ? loser.name : (loserId === match.player1Id ? match.player1Name : match.player2Name);

    const confirmMsg =
      `對戰: ${match.player1Name} vs ${match.player2Name}\n` +
      `大局數: ${score1} - ${score2}\n` +
      `統治力係數: ${hybridDominance.toFixed(2)}x` +
      `${gradeMsg}${badgeMsg}\n\n` +
      `【積分變動】\n` +
      `${winner ? `${winnerName}: ${winnerDelta > 0 ? '+' + winnerDelta : winnerDelta} 分\n` : `(${winnerName} 為外校選手)\n`}` +
      `${loser ? `${loserName}: ${loserDelta > 0 ? '+' + loserDelta : loserDelta} 分` : `(${loserName} 為外校選手)`}`;

    if (await confirmDialog({ title: '確認賽果與 Elo 結算', message: confirmMsg, confirmText: '確認結算' })) {
      setIsUpdating(true);
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', match.id), {
          score1,
          score2,
          totalPoints1: totalP1,
          totalPoints2: totalP2,
          winnerId,
          status: 'completed',
          updatedAt: serverTimestamp(),
        });

        if (winner) {
          batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'students', winner.id), {
            points: increment(winnerDelta),
            lastUpdated: serverTimestamp(),
          });
        }
        if (loser) {
          batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'students', loser.id), {
            points: increment(loserDelta),
            lastUpdated: serverTimestamp(),
          });
        }

        autoBadgesToAward.forEach((badge) => {
          batch.set(doc(collection(db, 'artifacts', appId, 'public', 'data', 'achievements')), {
            studentId: winner.id,
            badgeId: badge.badgeId,
            level: badge.level,
            timestamp: serverTimestamp(),
          });
        });

        await batch.commit();
        toast.success('賽果已成功儲存！積分與成就已自動派發。');
      } catch (e) {
        console.error('Update match score failed', e);
        toast.error('儲存失敗，請檢查網絡連線。');
      }
      setIsUpdating(false);
    }
  }, [rankedStudents, achievements, appId, promptDialog, confirmDialog, toast]);

  const handleEditLeagueMatch = useCallback(async (match) => {
    const newDate = await promptDialog({
      title: '修改比賽日期',
      message: '請輸入新的比賽日期 (YYYY-MM-DD)：',
      defaultValue: match.date === 'TBD' ? new Date().toISOString().split('T')[0] : match.date,
      required: true,
      validate: (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? null : '日期格式錯誤！請使用 YYYY-MM-DD 格式。'),
    });
    if (newDate === null) return;

    const newTime = await promptDialog({
      title: '修改比賽時間',
      message: '請輸入新的比賽時間 (HH:MM 或 N/A)：',
      defaultValue: match.time === 'TBD' ? '16:00' : match.time,
      required: true,
      validate: (v) => (/^\d{2}:\d{2}$/.test(v.trim()) || v.trim() === 'N/A' ? null : '時間格式錯誤！請使用 HH:MM 格式。'),
    });
    if (newTime === null) return;

    setIsUpdating(true);
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', match.id), {
        date: newDate.trim(),
        time: newTime.trim(),
      });
      toast.success('比賽時間已更新！');
    } catch (e) {
      console.error('Failed to update match time:', e);
      toast.error('更新失敗，請稍後再試。');
    }
    setIsUpdating(false);
  }, [appId, promptDialog, toast]);

  const tournamentStandings = useMemo(() => {
    if (!filteredMatches || filteredMatches.length === 0) return {};
    const standingsData = {};

    const getOrCreateStanding = (playerId, playerName, groupKey) => {
      if (!standingsData[groupKey]) standingsData[groupKey] = {};
      if (!standingsData[groupKey][playerId]) {
        const student = students?.find((s) => s.id === playerId);
        standingsData[groupKey][playerId] = {
          id: playerId,
          name: student ? student.name : (playerName || '外部選手'),
          class: student ? student.class : 'EXT',
          classNo: student ? student.classNo : '-',
          played: 0,
          wins: 0,
          losses: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          pointsDiff: 0,
          leaguePoints: 0,
          isExternal: !student,
        };
      }
      return standingsData[groupKey][playerId];
    };

    filteredMatches.forEach((match) => {
      if (match.status !== 'completed') return;
      const { player1Id, player2Id, groupName, player1Name, player2Name } = match;
      const groupKey = groupName || '所有比賽';
      const p1Score = parseInt(match.score1, 10) || 0;
      const p2Score = parseInt(match.score2, 10) || 0;

      const p1Standing = getOrCreateStanding(player1Id, player1Name, groupKey);
      p1Standing.played += 1;

      if (player2Id || player2Name) {
        const p2IdToUse = player2Id || `ext_${player2Name}`;
        const p2Standing = getOrCreateStanding(p2IdToUse, player2Name, groupKey);
        if (player1Id !== p2IdToUse) p2Standing.played += 1;

        p1Standing.pointsFor += p1Score;
        p1Standing.pointsAgainst += p2Score;
        p2Standing.pointsFor += p2Score;
        p2Standing.pointsAgainst += p1Score;

        if (p1Score > p2Score) {
          p1Standing.wins += 1;
          p1Standing.leaguePoints += 3;
          p2Standing.losses += 1;
        } else if (p2Score > p1Score) {
          p2Standing.wins += 1;
          p2Standing.leaguePoints += 3;
          p1Standing.losses += 1;
        } else {
          p1Standing.leaguePoints += 1;
          p2Standing.leaguePoints += 1;
        }
      } else {
        p1Standing.wins += 1;
        p1Standing.leaguePoints += 3;
      }
    });

    const finalSortedResult = {};
    Object.keys(standingsData).forEach((groupKey) => {
      finalSortedResult[groupKey] = Object.values(standingsData[groupKey])
        .map((player) => ({ ...player, pointsDiff: player.pointsFor - player.pointsAgainst }))
        .sort((a, b) => (b.leaguePoints - a.leaguePoints) || (b.pointsDiff - a.pointsDiff) || (b.pointsFor - a.pointsFor));
    });
    return finalSortedResult;
  }, [filteredMatches, students]);

  const myUpcomingMatches = useMemo(() => {
    if (role !== 'student' || !currentUserInfo) return [];
    return filteredMatches
      .filter((m) => m.status === 'scheduled' && (m.player1Id === currentUserInfo.id || m.player2Id === currentUserInfo.id))
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));
  }, [filteredMatches, currentUserInfo, role]);

  const myTournamentStats = useMemo(() => {
    if (role !== 'student' || !currentUserInfo || !selectedTournament) return null;
    for (const group in tournamentStandings) {
      const stat = tournamentStandings[group].find((p) => p.id === currentUserInfo.id);
      if (stat) return stat;
    }
    return { played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, pointsDiff: 0, leaguePoints: 0 };
  }, [tournamentStandings, currentUserInfo, role, selectedTournament]);

  const playerDashboardData = useMemo(() => {
    const targetStudentInfo = viewingStudent || (role === 'student' ? currentUserInfo : null);
    if (!targetStudentInfo) return null;

    const studentData = rankedStudents.find((s) => s.id === targetStudentInfo.id) || targetStudentInfo;
    if (!studentData || !studentData.id) return null;

    const studentMatches = leagueMatches.filter((m) => m.player1Id === studentData.id || m.player2Id === studentData.id);
    const completedMatches = studentMatches.filter((m) => m.status === 'completed');
    // 僅統計出席與遲到場次（排除請假 excused）
    const studentAttendance = attendanceLogs.filter((l) => l.studentId === studentData.id && l.status !== 'excused');
    const studentAchievements = achievements.filter((ach) => ach.studentId === studentData.id);

    const wins = completedMatches.filter((m) => m.winnerId === studentData.id).length;
    const totalPlayed = completedMatches.length;
    const winRate = totalPlayed > 0 ? Math.round((wins / totalPlayed) * 100) : 0;

    const totalScheduledSessions = schedules.filter((s) => studentData.squashClass && s.trainingClass === studentData.squashClass).length;
    const attendedSessions = new Set(studentAttendance.map((l) => l.date)).size;
    const attendanceRate = totalScheduledSessions > 0 ? Math.round((attendedSessions / totalScheduledSessions) * 100) : 0;

    const dynamicPointsHistory = [
      { date: '初始積分', points: BADGE_DATA[studentData.badge]?.basePoints || 0 },
      { date: '目前', points: studentData.totalPoints || studentData.points || 0 },
    ];
    const studentAssessments = (assessments || []).filter((a) => a.studentId === studentData.id);
    let latestAssessment = null;
    if (studentAssessments.length > 0) {
      latestAssessment = studentAssessments.reduce((latest, current) => {
        const tLatest = latest.timestamp?.seconds || new Date(latest.date).getTime() / 1000;
        const tCurrent = current.timestamp?.seconds || new Date(current.date).getTime() / 1000;
        return tCurrent > tLatest ? current : latest;
      });
    }

    let radarData = [];
    if (latestAssessment) {
      const calcScore = (val, max) => Math.min(10, Math.max(1, Math.round((val / max) * 10)));
      const calcShotScore = (driveRaw, volleyRaw) => {
        const d = Math.min(10, Number(driveRaw) || 0);
        const v = Math.min(7, Number(volleyRaw) || 0);
        return Math.floor(d * 4 + v * (60 / 7));
      };
      const fhScore = calcShotScore(latestAssessment.fhDrive, latestAssessment.fhVolley);
      const bhScore = calcShotScore(latestAssessment.bhDrive, latestAssessment.bhVolley);
      radarData = [
        { subject: '體能 (折返跑)', A: calcScore(latestAssessment.shuttleRun, 25), fullMark: 10 },
        { subject: '力量 (握力)', A: calcScore(latestAssessment.gripStrength, 70), fullMark: 10 },
        { subject: '柔軟度', A: calcScore(latestAssessment.flexibility, 30), fullMark: 10 },
        { subject: '正手技術', A: Math.max(1, Math.round(fhScore / 10)), fullMark: 10 },
        { subject: '反手技術', A: Math.max(1, Math.round(bhScore / 10)), fullMark: 10 },
      ];
    }

    const recentMatches = [...studentMatches].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);

    return {
      winRate,
      wins,
      totalPlayed,
      attendanceRate,
      attendedSessions,
      totalScheduledSessions,
      pointsHistory: dynamicPointsHistory,
      recentMatches,
      latestAssessment,
      radarData,
      achievements: studentAchievements.map((ach) => ({ badgeId: ach.badgeId, level: ach.level || 1 })),
    };
  }, [viewingStudent, currentUserInfo, role, rankedStudents, leagueMatches, attendanceLogs, schedules, achievements, assessments]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-white gap-4">
        <Loader2 size={40} className="animate-spin text-blue-500" />
        <p className="text-xs font-black uppercase tracking-widest text-slate-400">驗證身份與載入系統中...</p>
      </div>
    );
  }

  return (
    <>
      <input type="file" ref={galleryInputRef} className="hidden" accept="image/*" multiple onChange={handleGalleryImageUpload} />

      {showLoginModal && <LoginScreen onLogin={handleLogin} systemConfig={systemConfig} />}

      {viewingImage && (
        <div className="fixed inset-0 z-[200] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300" onClick={() => setViewingImage(null)}>
          <button onClick={() => setViewingImage(null)} className="absolute top-6 right-6 p-2 bg-white/10 rounded-full text-white/70 hover:bg-white/20 hover:text-white transition-all z-50"><X size={32} /></button>
          <div className="relative max-w-full max-h-full flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <img src={viewingImage.url} alt={viewingImage.title} className="max-w-[90vw] max-h-[80vh] object-contain rounded-lg shadow-2xl" />
            <div className="mt-6 text-center text-white">
              <h3 className="text-2xl font-bold">{viewingImage.title}</h3>
              {viewingImage.description && <p className="text-sm text-white/70 mt-2 max-w-2xl mx-auto">{viewingImage.description}</p>}
            </div>
          </div>
        </div>
      )}

      {showAwardModal && studentToAward && (
        <div className="fixed inset-0 z-[400] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-300" onClick={() => setShowAwardModal(false)}>
          <div className="bg-white rounded-3xl sm:rounded-[2rem] w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl relative" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 sm:p-6 border-b flex justify-between items-center bg-slate-50 rounded-t-3xl sm:rounded-t-[2rem]">
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-slate-800">授予徽章</h3>
                <p className="text-xs sm:text-sm font-bold text-slate-500 mt-1">
                  目前選擇學員：<span className="text-blue-600">{studentToAward.name} ({studentToAward.class})</span>
                </p>
              </div>
              <button onClick={() => setShowAwardModal(false)} className="p-2 bg-white rounded-full text-slate-400 hover:text-slate-800 shadow-sm"><X size={20} /></button>
            </div>
            <div className="p-5 sm:p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(ACHIEVEMENT_DATA).map(([badgeId, badgeData]) => (
                <div key={badgeId} className="bg-white border rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                  <div className="flex items-center gap-3 mb-3 border-b pb-3">
                    <div className="w-12 h-12 bg-slate-50 rounded-xl flex items-center justify-center border shadow-inner">{badgeData.icon}</div>
                    <div>
                      <h4 className="font-black text-slate-800 text-sm">{badgeData.baseName}</h4>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">{badgeData.rarity}</span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {Object.entries(badgeData.levels).map(([levelStr, levelData]) => {
                      const level = parseInt(levelStr, 10);
                      return (
                        <button
                          key={level}
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: '授予學員徽章',
                              message: `確定要授予 ${studentToAward.name}「${levelData.name}」嗎？`,
                              confirmText: '授予徽章',
                            });
                            if (ok) {
                              awardAchievement(badgeId, studentToAward.id, level);
                              setShowAwardModal(false);
                            }
                          }}
                          className="w-full text-left p-2 rounded-xl text-xs hover:bg-blue-50 hover:text-blue-700 transition-colors group flex flex-col gap-1 border border-transparent hover:border-blue-100"
                        >
                          <span className="font-bold text-slate-700 group-hover:text-blue-700">{levelData.name}</span>
                          <span className="text-[10px] text-slate-400 line-clamp-1">{levelData.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <AppShell
        role={role}
        currentUserInfo={currentUserInfo}
        systemConfig={systemConfig}
        version={CURRENT_VERSION}
        isSidebarOpen={isSidebarOpen}
        setSidebarOpen={setSidebarOpen}
        handleLogout={async () => {
          setSidebarOpen(false);
          await handleLogout();
        }}
        viewingStudent={viewingStudent}
        isUpdating={role === 'admin' && isUpdating}
      >
        <LiveScoreboardDisplay liveMatches={liveMatches} TrophyIcon={TrophyIcon} rankedStudents={rankedStudents} />

        <Suspense fallback={<PageLoader />}>
          {showTacticalBoard && <TacticalBoardModal onClose={() => setShowTacticalBoard(false)} db={db} appId={appId} />}
          {showAddAwardModal && <AddAwardModal onClose={() => setShowAddAwardModal(false)} db={db} appId={appId} compressImage={compressImage} />}
          {showTournamentModal && <AddTournamentModal onClose={() => setShowTournamentModal(false)} db={db} appId={appId} students={students} setSelectedTournament={setSelectedTournament} />}
          {showCreatePostModal && <CreatePostModal onClose={() => setShowCreatePostModal(false)} currentUserInfo={currentUserInfo} role={role} appId={appId} />}
          {showUmpirePanel && (
            <UmpirePanelModal
              onClose={() => { setShowUmpirePanel(false); setActiveLeagueMatch(null); }}
              activeLeagueMatch={activeLeagueMatch}
              setActiveLeagueMatch={setActiveLeagueMatch}
              liveMatches={liveMatches}
              leagueMatches={leagueMatches}
              students={students}
              rankedStudents={rankedStudents}
              BADGE_DATA={BADGE_DATA}
              db={db}
              appId={appId}
            />
          )}
          {showPlayerCard && (
            <PlayerCardModal
              student={showPlayerCard}
              onClose={() => setShowPlayerCard(null)}
              rankedStudents={rankedStudents}
              setShowPlayerCard={setShowPlayerCard}
              leagueMatches={leagueMatches}
              achievements={achievements}
              systemConfig={systemConfig}
              ACHIEVEMENT_DATA={ACHIEVEMENT_DATA}
              assessments={assessments}
              attendanceLogs={attendanceLogs}
            />
          )}
          {viewingBadge && <BadgeInfoModal badge={viewingBadge} onClose={() => setViewingBadge(null)} ACHIEVEMENT_DATA={ACHIEVEMENT_DATA} />}
          {showAddPlayerModal && <AddPlayerModal onClose={() => setShowAddPlayerModal(false)} db={db} appId={appId} compressImage={compressImage} />}
          {editingStudent && <EditPlayerModal student={editingStudent} onClose={() => setEditingStudent(null)} db={db} appId={appId} compressImage={compressImage} handleSetupStudentAuth={handleSetupStudentAuth} />}

          {viewingStudent && (
            <PlayerDashboard
              student={viewingStudent}
              data={playerDashboardData}
              onClose={() => setViewingStudent(null)}
              onBadgeClick={setViewingBadge}
              tacticalShots={tacticalShots}
              currentUserInfo={currentUserInfo}
              role={role}
              handleCheerMatch={handleCheerMatch}
              playerJournals={playerJournals}
              handleAddJournalEntry={handleAddJournalEntry}
              handleReplyJournalEntry={handleReplyJournalEntry}
            />
          )}

          {!viewingStudent && role && (
            <Routes>
              <Route path="/" element={<Navigate to="/competitions" replace />} />
              <Route
                path="/my-dashboard"
                element={
                  role === 'student' ? (
                    <MyDashboardPage
                      currentUserInfo={currentUserInfo}
                      rankedStudents={rankedStudents}
                      playerDashboardData={playerDashboardData}
                      setViewingBadge={setViewingBadge}
                      tacticalShots={tacticalShots}
                      role={role}
                      handleCheerMatch={handleCheerMatch}
                      showcaseEditorOpen={showcaseEditorOpen}
                      setShowcaseEditorOpen={setShowcaseEditorOpen}
                      selectedFeaturedBadges={selectedFeaturedBadges}
                      setSelectedFeaturedBadges={setSelectedFeaturedBadges}
                      handleSaveFeaturedBadges={handleSaveFeaturedBadges}
                      isUpdating={isUpdating}
                      playerJournals={playerJournals}
                      handleAddJournalEntry={handleAddJournalEntry}
                      handleReplyJournalEntry={handleReplyJournalEntry}
                      attendanceLogs={attendanceLogs}
                      leagueMatches={leagueMatches}
                      achievements={achievements}
                      assessments={assessments}
                      appId={appId}
                    />
                  ) : (
                    <Navigate to="/" />
                  )
                }
              />
              <Route path="/feed" element={<SocialFeedPage role={role} currentUserInfo={currentUserInfo} feedPosts={feedPosts} setShowCreatePostModal={setShowCreatePostModal} handleLikePost={handleLikePost} handleAddComment={handleAddComment} />} />
              <Route path="/wall-of-fame" element={<WallOfFamePage trophies={trophies} alumni={alumni} />} />
              <Route path="/monthly-stars" element={<MonthlyStarsPage monthlyStarsData={monthlyStars} />} />
              <Route path="/rankings" element={<RankingPage role={role} rankedStudents={rankedStudents} filteredStudents={filteredStudents} searchTerm={searchTerm} setSearchTerm={setSearchTerm} setShowPlayerCard={setShowPlayerCard} adjustPoints={adjustPoints} deleteItem={deleteItem} leagueMatches={leagueMatches} />} />
              <Route path="/league" element={<LeaguePage role={role} currentUserInfo={currentUserInfo} setShowTacticalBoard={setShowTacticalBoard} setShowUmpirePanel={setShowUmpirePanel} setActiveLeagueMatch={setActiveLeagueMatch} setShowTournamentModal={setShowTournamentModal} selectedTournament={selectedTournament} setSelectedTournament={setSelectedTournament} tournamentList={tournamentList} leagueMatches={leagueMatches} myTournamentStats={myTournamentStats} myUpcomingMatches={myUpcomingMatches} groupedMatches={groupedMatches} tournamentStandings={tournamentStandings} handleCheerMatch={handleCheerMatch} handleUpdateLeagueMatchScore={handleUpdateLeagueMatchScore} handleEditLeagueMatch={handleEditLeagueMatch} deleteItem={deleteItem} schoolLogo={systemConfig.schoolLogo} students={students} db={db} appId={appId} />} />
              <Route path="/gallery" element={<GalleryPage role={role} currentAlbum={currentAlbum} setCurrentAlbum={setCurrentAlbum} isUploading={isUploading} isSyncingDrive={isSyncingDrive} syncGoogleDriveGallery={syncGoogleDriveGallery} handleAddMedia={handleAddMedia} galleryAlbums={galleryAlbums} setViewingImage={setViewingImage} getYouTubeEmbedUrl={getYouTubeEmbedUrl} deleteItem={deleteItem} />} />
              <Route path="/awards" element={<AwardsPage role={role} awards={awards} students={students} awardsViewMode={awardsViewMode} setAwardsViewMode={setAwardsViewMode} setShowAddAwardModal={setShowAddAwardModal} deleteItem={deleteItem} setShowPlayerCard={setShowPlayerCard} />} />
              <Route path="/season-archives" element={<SeasonArchivesPage archives={seasonArchives} handleArchiveSeason={handleArchiveSeason} role={role} deleteItem={deleteItem} />} />
              <Route path="/schedules" element={<CalendarPage role={role} currentUserInfo={currentUserInfo} schedules={schedules} uniqueTrainingClasses={uniqueTrainingClasses} selectedClassFilter={selectedClassFilter} setSelectedClassFilter={setSelectedClassFilter} calendarEvents={calendarEvents} handleCSVImportSchedules={handleCSVImportSchedules} deleteItem={deleteItem} appId={appId} />} />
              <Route path="/competitions" element={<CompetitionsPage role={role} currentUserInfo={currentUserInfo} competitions={competitions} generateCompetitionRoster={generateCompetitionRoster} deleteItem={deleteItem} db={db} appId={appId} />} />

              <Route path="/dashboard" element={role === 'admin' ? <DashboardPage dashboardStats={dashboardStats} assessments={assessments} students={students} competitions={competitions} schedules={schedules} /> : <Navigate to="/" />} />
              <Route path="/assessments" element={role === 'admin' ? <AssessmentsPage students={students} assessments={assessments} newAssessment={newAssessment} setNewAssessment={setNewAssessment} handleSaveAssessment={handleSaveAssessment} isUpdating={isUpdating} /> : <Navigate to="/" />} />
              <Route path="/admin/external-matches" element={role === 'admin' ? <ExternalMatchesPage externalTournaments={externalTournaments} students={students} appId={appId} /> : <Navigate to="/" />} />
              <Route path="/admin/monthly-stars" element={role === 'admin' ? <MonthlyStarsAdminPage students={students} monthlyStars={monthlyStars} systemConfig={systemConfig} db={db} appId={appId} /> : <Navigate to="/" />} />
              <Route path="/admin/students" element={role === 'admin' ? <RosterPage students={students} filteredStudents={filteredStudents} birthYearStats={birthYearStats} selectedYearFilter={selectedYearFilter} setSelectedYearFilter={setSelectedYearFilter} handleCSVImportStudents={handleCSVImportStudents} setViewingStudent={setViewingStudent} handleManualAward={handleManualAward} handleUpdateSquashClass={handleUpdateSquashClass} setEditingStudent={setEditingStudent} deleteItem={deleteItem} setShowAddPlayerModal={setShowAddPlayerModal} db={db} appId={appId} /> : <Navigate to="/" />} />
              <Route path="/admin/training-classes" element={role === 'admin' ? <TrainingClassesPage students={students} schoolStudents={schoolStudents} trainingClasses={trainingClasses} importEncoding={importEncoding} db={db} appId={appId} /> : <Navigate to="/" />} />
              <Route path="/admin/parent-center" element={role === 'admin' ? <ParentCenterPage students={students} schedules={schedules} competitions={competitions} attendanceLogs={attendanceLogs} leagueMatches={leagueMatches} achievements={achievements} playerJournals={playerJournals} assessments={assessments} /> : <Navigate to="/" />} />
              <Route path="/admin/attendance" element={role === 'admin' ? <AttendancePage students={students} schedules={schedules} attendanceLogs={attendanceLogs} uniqueTrainingClasses={uniqueTrainingClasses} attendanceClassFilter={attendanceClassFilter} setAttendanceClassFilter={setAttendanceClassFilter} db={db} appId={appId} /> : <Navigate to="/" />} />
              <Route path="/admin/financial" element={role === 'admin' ? <FinancialPage appId={appId} /> : <Navigate to="/" />} />
              <Route path="/admin/settings" element={role === 'admin' ? <SettingsPage systemConfig={systemConfig} setSystemConfig={setSystemConfig} importEncoding={importEncoding} setImportEncoding={setImportEncoding} externalTournaments={externalTournaments} deleteItem={deleteItem} handleSeasonReset={handleSeasonReset} setIsUpdating={setIsUpdating} db={db} appId={appId} students={students} /> : <Navigate to="/" />} />
            </Routes>
          )}
        </Suspense>
      </AppShell>
    </>
  );
}

export default function AppWrapper() {
  return (
    <Router>
      <FeedbackProvider>
        <MainApp />
      </FeedbackProvider>
    </Router>
  );
}
