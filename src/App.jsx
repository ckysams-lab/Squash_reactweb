// File: src/App.jsx
// Version 1.19: ⚡ 效能優化：全面導入 useCallback，消除因函式重建導致的無效重繪 (Unnecessary Re-renders)。

import { ACHIEVEMENT_DATA, BADGE_DATA } from './constants/data';
import TacticalBoardModal from './components/TacticalBoardModal';
import UmpirePanelModal from './components/UmpirePanelModal';
import PlayerCardModal from './components/PlayerCardModal';
import BadgeInfoModal from './components/BadgeInfoModal';
import AddPlayerModal from './components/AddPlayerModal';
import EditPlayerModal from './components/EditPlayerModal';
import PosterGenerator from './components/PosterGenerator';
import AddAwardModal from './components/AddAwardModal';
import AddTournamentModal from './components/AddTournamentModal';
import LoginScreen from './components/LoginScreen';
import CreatePostModal from './components/CreatePostModal';
import MonthlyStarsPage from './pages/MonthlyStarsPage';
import DashboardPage from './pages/DashboardPage';
import LeaguePage from './pages/LeaguePage';
import RosterPage from './pages/RosterPage';
import CalendarPage from './pages/CalendarPage';
import AwardsPage from './pages/AwardsPage';
import GalleryPage from './pages/GalleryPage';
import AttendancePage from './pages/AttendancePage';
import AssessmentsPage from './pages/AssessmentsPage';
import SettingsPage from './pages/SettingsPage';
import CompetitionsPage from './pages/CompetitionsPage';
import FinancialPage from './pages/FinancialPage';
import SocialFeedPage from './pages/SocialFeedPage';
import WallOfFamePage from './pages/WallOfFamePage';
import ExternalMatchesPage from './pages/ExternalMatchesPage';
import PlayerDashboard from './components/PlayerDashboard';
import MyDashboardPage from './pages/MyDashboardPage';
import RankingPage from './pages/RankingPage';
import SeasonArchivesPage from './pages/SeasonArchivesPage';

import {
  toDataURL, getAcademicYear, readCSVFile, compressImage, getYouTubeEmbedUrl,
  sanitizeHttpUrl, sanitizeCsvCell, parseCsvRow
} from './utils/helpers';
import { APP_ID, APP_VERSION } from './config';
import { log } from './utils/logger';
import { FeedbackProvider, useFeedback } from './context/FeedbackContext';
import { useFirebaseData } from './hooks/useFirebaseData';
import LiveScoreboardDisplay from './components/LiveScoreboardDisplay';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';

import { BrowserRouter as Router, Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';

import {
  Activity, Award, BookMarked, Calendar as CalendarIcon, Camera,
  ClipboardCheck, Clock, Crown, DollarSign, Image as ImageIcon,
  LayoutDashboard, Loader2, LogOut, MapPin, Megaphone, Menu, MessageSquare,
  Printer, Save, Settings2, ShieldCheck, Star, Swords, Trash2, Trophy, Trophy as TrophyIcon,
  User, UserCheck, Users, X, Archive
} from 'lucide-react';

import { 
  collection, doc, setDoc, onSnapshot, arrayUnion, arrayRemove, 
  addDoc, deleteDoc, serverTimestamp, updateDoc, writeBatch, increment
} from 'firebase/firestore';
import html2canvas from 'html2canvas';
import moment from 'moment';
import { db, auth, firebaseConfig, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword } from './firebase';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

// 設定值單一來源（src/config.js），不再於此重複寫死
const CURRENT_VERSION = APP_VERSION;
const DEFAULT_APP_ID = APP_ID;

const getGradeLevel = (classStr) => {
    if (!classStr) return 0;
    const match = classStr.match(/\d+/);
    return match ? parseInt(match[0], 10) : 0;
};

const SchoolLogo = ({ size = 48, className = "", systemConfig }) => {
  const [error, setError] = useState(false);
  const defaultLogoUrl = "https://cdn.jsdelivr.net/gh/ckysams-lab/Squash_reactweb@56552b6e92b3e5d025c5971640eeb4e5b1973e13/image%20(1).png";
  const logoUrl = systemConfig?.schoolLogo || defaultLogoUrl;

  if (error) { return <ShieldCheck className={`${className}`} size={size} />; }
  return (
    <img src={logoUrl} alt="BCKLAS Logo" className={`object-contain ${className}`} style={{ width: size * 2, height: size * 2 }} loading="eager" crossOrigin="anonymous" onError={(e) => { setError(true); }} />
  );
};

const NavButton = ({ to, setSidebarOpen, icon, children }) => {
    const [isHovered, setIsHovered] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    
    const isActive = location.pathname === to;
    
    const activeStyle = { backgroundColor: 'var(--theme-sidebar-active-bg)', color: 'var(--theme-sidebar-active-text)', boxShadow: '0 10px 15px -3px rgba(var(--theme-accent-rgb, 59, 130, 246), 0.2)' };
    const inactiveStyle = { color: 'var(--theme-sidebar-text)', backgroundColor: 'transparent' };
    const hoverStyle = { backgroundColor: 'rgba(128, 128, 128, 0.05)' };
    let style = isActive ? activeStyle : inactiveStyle;
    if (!isActive && isHovered) style = {...style, ...hoverStyle};
    
    return (
        <button 
            onClick={() => { navigate(to); setSidebarOpen(false); }} 
            className="w-full flex items-center gap-4 px-6 py-4 rounded-2xl transition-all text-left font-bold" 
            style={style} 
            onMouseEnter={() => setIsHovered(true)} 
            onMouseLeave={() => setIsHovered(false)}
        >
          {icon} {children}
        </button>
    );
};

function MainApp() {
  const { toast, confirmDialog, promptDialog } = useFeedback();
  const [user, setUser] = useState(null);
  const [appId, setAppId] = useState(DEFAULT_APP_ID);

  const { 
    students, competitions, monthlyStars, leagueMatches, attendanceLogs, schedules, galleryItems, awards, achievements, externalTournaments, assessments, tacticalShots, playerJournals, feedPosts, trophies, alumni
  } = useFirebaseData();

  const [role, setRole] = useState(null);
  const [currentUserInfo, setCurrentUserInfo] = useState(null);
  const [liveMatches, setLiveMatches] = useState([]);
  const [showUmpirePanel, setShowUmpirePanel] = useState(false);
  const [showAddPlayerModal, setShowAddPlayerModal] = useState(false);
  const [showCreatePostModal, setShowCreatePostModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [activeLeagueMatch, setActiveLeagueMatch] = useState(null);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [seasonArchives, setSeasonArchives] = useState([]);
  const [isUpdating, setIsUpdating] = useState(false);
  
  const location = useLocation();
  const navigate = useNavigate();

  const syncGoogleDriveGallery = useCallback(async () => {
    setIsSyncingDrive(true);
    try {
        const gasUrl = "https://script.google.com/macros/s/AKfycby_ynudWf8U11QIpm5SdVJgFvFoOM4yVZzw_b-VrT5f6t2BnVavzYjdDBUMP3JIg91zfw/exec"; 
        const response = await fetch(gasUrl);
        const result = await response.json();
        
        if (result.status === 'success' && Array.isArray(result.data)) {
            const batch = writeBatch(db);
            const galleryColRef = collection(db, 'artifacts', appId, 'public', 'data', 'gallery');
            let itemsToSyncCount = 0;
            const existingDriveImageUrls = new Set(galleryItems.filter(item => item.isDrive).map(item => item.url));

            result.data.forEach(album => {
                if (album.photos && Array.isArray(album.photos)) {
                    album.photos.forEach(photo => {
                        const safeUrl = sanitizeHttpUrl(photo?.url);
                        if (safeUrl && !existingDriveImageUrls.has(safeUrl)) {
                            const newDocRef = doc(galleryColRef);
                            batch.set(newDocRef, { type: 'image', url: safeUrl, title: album.album || 'Drive 相冊', description: photo.name || `來自 ${album.album}`, isDrive: true, timestamp: serverTimestamp() });
                            itemsToSyncCount++;
                        }
                    });
                }
            });

            if (itemsToSyncCount > 0) { await batch.commit(); toast.success(`成功從 Google Drive 同步並儲存了 ${itemsToSyncCount} 個新項目！`); } 
            else { toast.info("Google Drive 中沒有找到新的照片可以同步，所有項目皆為最新。"); }
        } else { toast.error("同步失敗：" + (result.message || '無法解析來自 Google Drive 的資料。')); }
    } catch (error) { console.error("Drive sync error:", error); toast.error("網路錯誤，無法連接 Google Drive。"); }
    setIsSyncingDrive(false);
  }, [galleryItems, appId, toast]);

  const [newAssessment, setNewAssessment] = useState({
    studentId: '', date: new Date().toISOString().split('T')[0], situps: '', shuttleRun: '', enduranceRun: '', 
    gripStrength: '', flexibility: '', fhDrive: '', bhDrive: '', fhVolley: '', bhVolley: '', notes: ''
  });

  const [pendingAttendance, setPendingAttendance] = useState([]);
  const [viewingStudent, setViewingStudent] = useState(null); 
  const [showPlayerCard, setShowPlayerCard] = useState(null);
  const [selectedTournament, setSelectedTournament] = useState('');
  const [showTournamentModal, setShowTournamentModal] = useState(false);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [awardsViewMode, setAwardsViewMode] = useState('grid'); 
  const [showcaseEditorOpen, setShowcaseEditorOpen] = useState(false);
  const [selectedFeaturedBadges, setSelectedFeaturedBadges] = useState([]);
  const [viewingBadge, setViewingBadge] = useState(null); 
  const [showAwardModal, setShowAwardModal] = useState(false);
  const [studentToAward, setStudentToAward] = useState(null);

  const handleSaveFeaturedBadges = useCallback(async () => {
    if (!currentUserInfo) return;
    const studentData = students.find(s => s.authEmail === currentUserInfo.authEmail || s.id === currentUserInfo.id);
    if (!studentData || !studentData.id) { toast.error("找不到你的帳號資料，請嘗試重新登入再試一次！"); return; }

    setIsUpdating(true);
    try {
        const studentRef = doc(db, 'artifacts', appId, 'public', 'data', 'students', studentData.id);
        await updateDoc(studentRef, { featuredBadges: selectedFeaturedBadges, lastUpdated: serverTimestamp() });
        setCurrentUserInfo(prev => ({ ...prev, featuredBadges: selectedFeaturedBadges }));
        toast.success('你的勳章展示牆已成功更新！');
        setShowcaseEditorOpen(false);
    } catch (e) {
        console.error("Failed to save featured badges:", e);
        toast.error(`儲存失敗 (${e.code || '未知錯誤'})，請聯絡教練或檢查網路。`);
    }
    setIsUpdating(false);
  }, [currentUserInfo, students, selectedFeaturedBadges, appId, toast]);

  const [showTacticalBoard, setShowTacticalBoard] = useState(false);
  const [systemConfig, setSystemConfig] = useState({ announcements: [], theme: 'default', schoolLogo: null });
  const [loading, setLoading] = useState(true);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(true);
  const [viewingImage, setViewingImage] = useState(null);
  const [currentAlbum, setCurrentAlbum] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [importEncoding, setImportEncoding] = useState('AUTO');
  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');
  const [attendanceClassFilter, setAttendanceClassFilter] = useState('ALL');
  const [selectedYearFilter, setSelectedYearFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const galleryInputRef = useRef(null);

  const [selectedMonthForAdmin, setSelectedMonthForAdmin] = useState(new Date().toISOString().slice(0, 7));
  const [monthlyStarEditData, setMonthlyStarEditData] = useState({
      month: new Date().toISOString().slice(0, 7),
      maleWinner: { studentId: '', studentName: '', studentClass: '', reason: '', goals: '', fullBodyPhotoUrl: null },
      femaleWinner: { studentId: '', studentName: '', studentClass: '', reason: '', goals: '', fullBodyPhotoUrl: null },
  });
  const [malePhotoPreview, setMalePhotoPreview] = useState(null);
  const [femalePhotoPreview, setFemalePhotoPreview] = useState(null);
  const posterRef = useRef(null);
  const [isGeneratingPoster, setIsGeneratingPoster] = useState(false);
  const [posterData, setPosterData] = useState(null);
  const [showAddAwardModal, setShowAddAwardModal] = useState(false);
  
  useEffect(() => {
    const storedVersion = localStorage.getItem('app_version');
    if (storedVersion !== CURRENT_VERSION) {
      log(`[System] Detected new version: ${CURRENT_VERSION}. Updating version marker...`);
      localStorage.setItem('app_version', CURRENT_VERSION);
      if ('caches' in window) {
        caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
      }
    }
  }, []);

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

        const resolvedRole = (claims.role === 'admin' || claims.role === 'student')
          ? claims.role
          : (u.email?.toLowerCase().endsWith('@bcklas.squash') ? 'student' : 'admin');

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
      const matched = students.find(s => s.authEmail?.toLowerCase() === normalized);
      if (matched) {
        setCurrentUserInfo(matched);
      } else {
        setCurrentUserInfo(prev => prev || { name: '同學', authEmail: normalized });
      }
    } else if (role === 'admin') {
      setCurrentUserInfo(null);
    }
  }, [role, user, students]);

  useEffect(() => {
    const theme = systemConfig?.theme || 'default';
    document.body.className = `theme-${theme}`;
  }, [systemConfig?.theme]);
  
  useEffect(() => {
    if (!user) return;
    try {
      const listeners = [];
      const systemConfigRef = doc(db, 'artifacts', appId, 'public', 'data', 'config', 'system');

      listeners.push(onSnapshot(systemConfigRef, (docSnap) => {
        if (docSnap.exists()) {
          setSystemConfig(docSnap.data());
        } else if (role === 'admin') {
          setDoc(systemConfigRef, { announcements: [], theme: 'default', schoolLogo: null });
        }
      }, (e) => console.error("Config err", e)));

      const liveMatchesRef = collection(db, 'artifacts', appId, 'public', 'data', 'live_matches');
      listeners.push(onSnapshot(liveMatchesRef, (snap) => {
        setLiveMatches(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, (e) => console.error("Live matches err", e)));

      const archivesRef = collection(db, 'artifacts', appId, 'public', 'data', 'season_archives');
      listeners.push(onSnapshot(archivesRef, (snap) => {
        setSeasonArchives(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, (e) => console.error("Archives err", e)));

      return () => listeners.forEach(unsub => unsub());
    } catch (e) { console.error("Firestore Init Error:", e); }
  }, [user, appId, role]);

  const awardAchievement = useCallback(async (badgeId, studentId, level = 1) => {
    if (!badgeId || !studentId) return;
    const existingBadge = achievements.find(ach => ach.studentId === studentId && ach.badgeId === badgeId);
    try {
        if (existingBadge) {
            if (existingBadge.level !== level) {
                const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'achievements', existingBadge.id);
                await updateDoc(docRef, { level: level, timestamp: serverTimestamp() });
                const badgeName = ACHIEVEMENT_DATA[badgeId].levels[level].name;
                toast.success(`成功將學員徽章更新為「${badgeName}」！`);
            } else { toast.info("該學員已擁有此等級的徽章，無需重複授予。"); }
            return;
        }
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'achievements'), { studentId, badgeId, level: level, timestamp: serverTimestamp() });
        const badgeName = ACHIEVEMENT_DATA[badgeId].levels[level].name;
        toast.success(`成功授予學員「${badgeName}」徽章！`);
    } catch (e) { console.error("Failed to award achievement:", e); toast.error("授予失敗，請檢查網絡連線。"); }
  }, [achievements, appId, toast]);

  const handleManualAward = useCallback((student) => { 
      setStudentToAward(student); 
      setShowAwardModal(true); 
  }, []);

  const togglePendingAttendance = useCallback((studentId) => { 
      setPendingAttendance(prev => prev.includes(studentId) ? prev.filter(id => id !== studentId) : [...prev, studentId] );
  }, []);

  const todaySchedule = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    return schedules.find(s => s.date === today);
  }, [schedules]);

  const savePendingAttendance = useCallback(async () => {
    if (pendingAttendance.length === 0) { toast.warning('沒有需要儲存的點名記錄。'); return; }
    let scheduleToUse = todaySchedule;
    if (!scheduleToUse) { scheduleToUse = { trainingClass: '一般練習', date: new Date().toISOString().split('T')[0], location: '學校壁球場' }; }

    setIsUpdating(true);
    try {
      const batch = writeBatch(db);
      const attendanceCollection = collection(db, 'artifacts', appId, 'public', 'data', 'attendance_logs');
      
      pendingAttendance.forEach(studentId => {
        const student = students.find(s => s.id === studentId);
        if (student) {
          const newLogRef = doc(attendanceCollection);
          batch.set(newLogRef, {
            studentId: student.id, name: student.name, class: student.class, classNo: student.classNo,
            trainingClass: scheduleToUse.trainingClass, date: scheduleToUse.date, location: scheduleToUse.location, timestamp: serverTimestamp()
          });
        }
      });
      await batch.commit();
      toast.success(`成功儲存 ${pendingAttendance.length} 筆點名記錄！`);
      setPendingAttendance([]);
    } catch (e) { console.error("Batch attendance save failed:", e); toast.error("儲存失敗，請檢查網絡或聯絡管理員。"); }
    setIsUpdating(false);
  }, [pendingAttendance, todaySchedule, students, appId, toast]);

  const dashboardStats = useMemo(() => {
    const now = new Date(); const todayZero = new Date(now.setHours(0,0,0,0)); const currentMonth = now.getMonth(); const currentYear = now.getFullYear(); const currentAcademicYear = getAcademicYear(now); 
    const safeSchedules = Array.isArray(schedules) ? schedules : []; const safeCompetitions = Array.isArray(competitions) ? competitions : []; const safeAwards = Array.isArray(awards) ? awards : [];
    const thisMonthTrainings = safeSchedules.filter(s => {
      if (!s.date) return false; const d = new Date(s.date); return !isNaN(d) && d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    }).length;
    const futureCompetitions = safeCompetitions.filter(c => c.date && new Date(c.date) >= todayZero).sort((a,b) => new Date(a.date) - new Date(b.date));
    let daysToNextMatch = "-";
    if (futureCompetitions.length > 0) {
      const nextMatchDate = new Date(futureCompetitions[0].date);
      if (!isNaN(nextMatchDate)) { const diffTime = Math.abs(nextMatchDate - todayZero); const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); daysToNextMatch = diffDays === 0 ? "Today!" : `${diffDays}`; }
    }
    const awardsThisYear = safeAwards.filter(a => {
      if (!a.date) return false; const d = new Date(a.date); if (isNaN(d)) return false; return getAcademicYear(d) === currentAcademicYear;
    }).length;
    return { thisMonthTrainings, daysToNextMatch, awardsThisYear };
  }, [schedules, competitions, awards]);

  const galleryAlbums = useMemo(() => {
    const albums = {}; const safeGallery = Array.isArray(galleryItems) ? galleryItems : [];
    safeGallery.forEach(item => {
      const title = item.title || "未分類相冊"; 
      if (!albums[title]) { albums[title] = { title, cover: item.url, count: 0, items: [], type: item.type, lastUpdated: item.timestamp?.seconds || 0, isDrive: item.isDrive || false }; }
      albums[title].count += 1; albums[title].items.push(item);
      if (item.timestamp?.seconds && item.timestamp.seconds > albums[title].lastUpdated) { albums[title].cover = item.url; albums[title].lastUpdated = item.timestamp.seconds; }
    });
    return Object.values(albums).sort((a,b) => b.lastUpdated - a.lastUpdated);
  }, [galleryItems]);

  useEffect(() => {
    const defaultLogoUrl = "https://cdn.jsdelivr.net/gh/ckysams-lab/Squash_reactweb@56552b6e92b3e5d025c5971640eeb4e5b1973e13/image%20(1).png";
    const logoUrl = systemConfig?.schoolLogo || defaultLogoUrl;
    try {
      const link = document.querySelector("link[rel~='icon']") || document.createElement('link');
      link.type = 'image/png'; link.rel = 'icon'; link.href = logoUrl; document.getElementsByTagName('head')[0].appendChild(link); document.title = "BCKLAS 壁球校隊系統";
    } catch(e) { console.error("Favicon error", e); }
  }, [systemConfig?.schoolLogo]);

  const handleSaveAssessment = useCallback(async () => {
    const { studentId, date, notes = '', situps = 0, shuttleRun = 0, enduranceRun = 0, gripStrength = 0, flexibility = 0, fhDrive = 0, bhDrive = 0, fhVolley = 0, bhVolley = 0, rankT1 = '', rankT2 = '', rankT3 = '', hoursT1 = '', hoursT2 = '', hoursT3 = '' } = newAssessment;
    if (!studentId || !date) { toast.warning("請選擇學員並填寫評估日期！"); return; }
    setIsUpdating(true);
    try {
      const cleanDataToSave = {
        studentId, date, notes: notes || '', situps: Number(situps) || 0, shuttleRun: Number(shuttleRun) || 0, enduranceRun: Number(enduranceRun) || 0, gripStrength: Number(gripStrength) || 0, flexibility: Number(flexibility) || 0, fhDrive: Number(fhDrive) || 0, bhDrive: Number(bhDrive) || 0, fhVolley: Number(fhVolley) || 0, bhVolley: Number(bhVolley) || 0, rankT1: String(rankT1 || ''), rankT2: String(rankT2 || ''), rankT3: String(rankT3 || ''), hoursT1: String(hoursT1 || ''), hoursT2: String(hoursT2 || ''), hoursT3: String(hoursT3 || ''), timestamp: serverTimestamp()
      };
      const assessmentsColRef = collection(db, 'artifacts', appId, 'public', 'data', 'assessments');
      await addDoc(assessmentsColRef, cleanDataToSave);
      toast.success('綜合能力評估儲存成功！');
      setNewAssessment({ studentId: '', date: new Date().toISOString().split('T')[0], situps: '', shuttleRun: '', enduranceRun: '', gripStrength: '', flexibility: '', fhDrive: '', bhDrive: '', fhVolley: '', bhVolley: '', notes: '', rankT1: '', rankT2: '', rankT3: '', hoursT1: '', hoursT2: '', hoursT3: '' });
    } catch (e) { console.error("Failed to save assessment:", e); toast.error(`儲存失敗：${e.message}`); }
    setIsUpdating(false);
  }, [newAssessment, appId, toast]);

  const handleAddJournalEntry = useCallback(async (studentId, content) => {
      if (!content.trim()) return; setIsUpdating(true);
      try { await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'player_journals'), { studentId, coachContent: content, coachId: currentUserInfo?.id || 'admin', coachName: currentUserInfo?.name || '教練', studentReply: null, createdAt: serverTimestamp() }); toast.success('成長日誌已發佈！'); } 
      catch (e) { console.error("Failed to add journal entry:", e); toast.error("新增日誌失敗，請檢查網路。"); }
      setIsUpdating(false);
  }, [currentUserInfo, appId, toast]);

  const handleReplyJournalEntry = useCallback(async (journalId, replyContent) => {
      if (!replyContent.trim()) return; setIsUpdating(true);
      try { const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'player_journals', journalId); await updateDoc(docRef, { studentReply: replyContent, repliedAt: serverTimestamp() }); toast.success('已儲存你的賽後反思！'); } 
      catch (e) { console.error("Failed to reply journal entry:", e); toast.error("回覆失敗，請檢查網路。"); }
      setIsUpdating(false);
  }, [appId, toast]);

  const handleLikePost = useCallback(async (postId) => {
    const actorId = role === 'admin' ? 'admin' : currentUserInfo?.id;
    if (!actorId) return;
    const post = feedPosts.find(p => p.id === postId);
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
    if (!password || password.length < 6) { toast.warning("密碼無效或太短 (Firebase 規定最少 6 位數)！"); return; }
    const studentAuthEmail = `${student.class.toLowerCase().trim()}${student.classNo.trim()}@bcklas.squash`;
    setIsUpdating(true);
    try {
        const tempApp = initializeApp(firebaseConfig, "TempApp");
        const tempAuth = getAuth(tempApp);
        await createUserWithEmailAndPassword(tempAuth, studentAuthEmail, password);
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', student.id), { authEmail: studentAuthEmail, lastUpdated: serverTimestamp() });
        await deleteApp(tempApp);
        toast.success(`已為 ${student.name} 建立登入帳號 (${student.class} ${student.classNo})！`);
    } catch (error) {
        console.error("建立學生帳號失敗:", error);
        if (error.code === 'auth/email-already-in-use') { toast.error(`帳號 (${studentAuthEmail}) 已被註冊過！如需重設密碼，請透過 Firebase 後台操作。`); } 
        else { toast.error(`建立帳號發生錯誤: ${error.message}`); }
    }
    setIsUpdating(false);
  }, [appId, toast]);

  const handleLogin = async (type, credentials) => {
    if (type === 'admin') {
      const { email, password } = credentials;
      if (!email || !password) { toast.warning('請輸入教練電郵和密碼'); return; }
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const tokenResult = await cred.user.getIdTokenResult();
        const claimRole = tokenResult?.claims?.role;
        const isStudentAccount = claimRole === 'student' || cred.user.email?.toLowerCase().endsWith('@bcklas.squash');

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
      } catch (error) { console.error("Admin Login failed", error); toast.error('登入失敗：請確認教練帳號密碼是否正確'); }
    } else {
      const { classStr, classNo, password } = credentials;
      if (!classStr || !classNo || !password) { toast.warning('請輸入班別、班號和密碼'); return; }
      const studentAuthEmail = `${classStr.toLowerCase().trim()}${classNo.trim()}@bcklas.squash`;
      try {
        const cred = await signInWithEmailAndPassword(auth, studentAuthEmail, password);
        const tokenResult = await cred.user.getIdTokenResult();
        if (tokenResult?.claims?.tenantId) setAppId(tokenResult.claims.tenantId);
        const matchedStudent = students.find(s => s.authEmail?.toLowerCase() === studentAuthEmail);
        if (matchedStudent) { setCurrentUserInfo(matchedStudent); } 
        else { setCurrentUserInfo({ name: '同學', authEmail: studentAuthEmail }); }
        setRole('student');
        setShowLoginModal(false);
        navigate('/competitions');
        toast.success('登入成功！');
      } catch (error) { console.error("Student Login failed", error); toast.error('登入失敗：請確認班別、班號和密碼是否正確'); }
    }
  };

  const handleLogout = async () => { 
    try { await signOut(auth); setRole(null); setCurrentUserInfo(null); setShowLoginModal(true); setSidebarOpen(false); navigate('/'); } 
    catch (e) { console.error("Logout error", e); }
  };

  const rankedStudents = useMemo(() => {
    if (!Array.isArray(students)) return [];
    const uniqueMap = new Map();
    students.forEach(s => {
      const key = s.id; 
      const currentPoints = Number(s.points) || 0; 
      if (!uniqueMap.has(key)) { uniqueMap.set(key, { ...s, totalPoints: currentPoints }); } 
      else {
        const existing = uniqueMap.get(key);
        if (currentPoints > existing.totalPoints) { uniqueMap.set(key, { ...s, totalPoints: currentPoints }); }
      }
    });

    return Array.from(uniqueMap.values()).sort((a, b) => {
      const pointsA = Number(a.totalPoints) || 0; const pointsB = Number(b.totalPoints) || 0;
      if (pointsB !== pointsA) return pointsB - pointsA; 
      const timeA = a.lastUpdated?.seconds || 0; const timeB = b.lastUpdated?.seconds || 0;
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
              rank: idx + 1, name: s.name, class: s.class, points: s.totalPoints || s.points, badge: s.badge || '無'
          }));
          const totalMatches = leagueMatches.filter(m => m.status === 'completed').length;
          const archiveData = { seasonName: seasonName.trim(), topPlayers, totalMatches, createdAt: serverTimestamp() };

          await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'season_archives'), archiveData);
          toast.success(`成功封存「${seasonName.trim()}」賽季的排行榜與數據！`);

          const resetConfirmed = await confirmDialog({
              title: '是否一併重置學員積分？',
              message: '封存完成！是否要重置所有學員目前的積分以開啟新賽季？\n（金章 200 分、銀章 100 分、銅章 30 分、其他 0 分）',
              confirmText: '重置積分',
              danger: true,
          });
          if (resetConfirmed) {
              const batch = writeBatch(db);
              students.forEach(s => {
                  const ref = doc(db, 'artifacts', appId, 'public', 'data', 'students', s.id);
                  const basePoints = BADGE_DATA[s.badge]?.basePoints || 0;
                  batch.update(ref, { points: basePoints, lastUpdated: serverTimestamp() });
              });
              await batch.commit();
              toast.success("新賽季已開啟！所有積分已重置。");
          }
      } catch (error) { console.error(error); toast.error("封存失敗，請檢查網絡連線。"); }
      setIsUpdating(false);
  }, [role, rankedStudents, leagueMatches, students, appId, promptDialog, confirmDialog, toast]);

  const birthYearStats = useMemo(() => {
    const stats = {};
    if (Array.isArray(rankedStudents)) {
        rankedStudents.forEach(s => {
            if (s.dob) {
                const year = s.dob.split('-')[0];
                if (year) { stats[year] = (stats[year] || 0) + 1; } else { stats['未知'] = (stats['未知'] || 0) + 1; }
            } else { stats['未知'] = (stats['未知'] || 0) + 1; }
        });
    }
    return stats;
  }, [rankedStudents]);

  const filteredStudents = useMemo(() => {
    return rankedStudents.filter(s => {
        const matchSearch = searchTerm === '' || s.name.includes(searchTerm) || s.class.includes(searchTerm.toUpperCase());
        const matchYear = selectedYearFilter === 'ALL' || (s.dob && s.dob.startsWith(selectedYearFilter)) || (selectedYearFilter === '未知' && !s.dob);
        return matchSearch && matchYear;
      }).sort((a, b) => {
        const rankA = rankedStudents.findIndex(rs => rs.id === a.id);
        const rankB = rankedStudents.findIndex(rs => rs.id === b.id);
        return rankA - rankB;
      });
  }, [rankedStudents, searchTerm, selectedYearFilter]);

  const adjustPoints = useCallback(async (id, amount) => { 
    if (role !== 'admin' || !user) return; setIsUpdating(true);
    try { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', id), { points: increment(amount), lastUpdated: serverTimestamp() }); } 
    catch (e) { console.error(e); toast.error('更新積分失敗'); }
    setIsUpdating(false);
  }, [role, user, appId, toast]);

  const handleUpdateSquashClass = useCallback(async (student) => {
    const currentClass = student.squashClass || "";
    const newClass = await promptDialog({
        title: `設定壁球班別 — ${student.name}`,
        message: '請輸入壁球班別（例如：A班、B班、進階班；若要清除請留空並按確定）：',
        defaultValue: currentClass,
        placeholder: '例如：進階A班',
    });
    if (newClass !== null) { 
        setIsUpdating(true);
        try {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', student.id), { squashClass: newClass.trim(), lastUpdated: serverTimestamp() });
            toast.success(`已將 ${student.name} 的班別更新為「${newClass.trim() || '無'}」！`);
        } catch (e) { console.error("Update Squash Class failed", e); toast.error("更新失敗，請檢查網絡連線。"); }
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
        students.forEach(s => {
            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'students', s.id);
            const basePoints = BADGE_DATA[s.badge]?.basePoints || 0;
            batch.update(ref, { points: basePoints, lastUpdated: serverTimestamp() });
        });
        await batch.commit(); toast.success("新賽季已開啟！所有積分已重置。");
    } catch(e) { console.error(e); toast.error("重置失敗"); }
    setIsUpdating(false);
  }, [students, appId, promptDialog, toast]);

  const generateCompetitionRoster = useCallback(() => {
    const topStudents = rankedStudents.slice(0, 5);
    if (topStudents.length === 0) { toast.warning('目前沒有學員資料可生成名單。'); return; }
    let rosterText = "🏆 BCKLAS 壁球校隊 - 推薦出賽名單 🏆\n\n";
    topStudents.forEach((s, i) => { rosterText += `${i+1}. ${s.name} (${s.class} ${s.classNo}) - 積分: ${s.totalPoints}\n`; });
    rosterText += "\n(由系統自動依據積分生成)";
    navigator.clipboard.writeText(rosterText).then(() => { toast.success('推薦名單已生成並複製到剪貼簿！可直接貼上至 Word 或 WhatsApp。'); })
    .catch(err => { console.error('複製失敗', err); toast.error('剪貼簿權限受阻，請重試。'); });
  }, [rankedStudents, toast]);

  const exportMatrixAttendanceCSV = useCallback((targetClass) => {
      if (!targetClass || targetClass === 'ALL') { toast.warning('請先從篩選器選擇一個特定的班別以匯出報表。'); return; }
      const classStudents = students.filter(s => s.squashClass && s.squashClass.includes(targetClass));
      if (classStudents.length === 0) { toast.info(`「${targetClass}」沒有找到任何學員。`); return; }
      const classLogs = attendanceLogs.filter(l => l.trainingClass === targetClass);
      const uniqueDates = [...new Set(classLogs.map(l => l.date))].sort((a, b) => a.localeCompare(b));
      if (uniqueDates.length === 0) { toast.info(`「${targetClass}」沒有任何點名記錄可供匯出。`); return; }

      const scheduleInfo = schedules.find(s => s.trainingClass === targetClass) || {};
      let csvContent = "\uFEFF"; 
      csvContent += `${sanitizeCsvCell(targetClass)},,${sanitizeCsvCell(scheduleInfo.day || ' ')},${sanitizeCsvCell(scheduleInfo.time || ' ')}${','.repeat(uniqueDates.length)}\n`;
      csvContent += `${sanitizeCsvCell(scheduleInfo.location || ' ')},,,,${uniqueDates.map(sanitizeCsvCell).join(',')}\n`;

      [...classStudents].sort((a,b) => a.class.localeCompare(b.class) || a.classNo.localeCompare(b.classNo)).forEach(student => {
          const cells = [
              sanitizeCsvCell(student.class),
              sanitizeCsvCell(student.classNo),
              sanitizeCsvCell(student.name),
              sanitizeCsvCell(student.phone || ''),
              ...uniqueDates.map(date => classLogs.some(l => l.studentId === student.id && l.date === date) ? 'v' : ''),
          ];
          csvContent += cells.join(',') + '\n';
      });

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${targetClass}_點名總表_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`已匯出「${targetClass}」點名總表！`);
  }, [students, attendanceLogs, schedules, toast]);

  const handleAddMedia = useCallback(async () => {
      const uploadPhotos = await confirmDialog({
          title: '新增精彩花絮媒體',
          message: '請選擇要新增的媒體類型：',
          confirmText: '上傳照片相冊',
          cancelText: '新增 YouTube 影片',
      });
      if (uploadPhotos) {
        if (galleryInputRef.current) { galleryInputRef.current.value = ""; galleryInputRef.current.click(); }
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
        const desc = (await promptDialog({
            title: '影片描述（可選）',
            message: '輸入影片描述（可留空）：',
        })) || "";
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'gallery'), { type: 'video', url: url.trim(), title: title.trim() || '未命名影片', description: desc.trim(), timestamp: serverTimestamp() });
            toast.success('影片新增成功！');
        } catch (e) { console.error(e); toast.error('新增失敗'); }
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
    const desc = (await promptDialog({
        title: '統一描述（可選）',
        message: '請輸入相冊照片描述（可留空）：',
    })) || "";
    setIsUploading(true); let successCount = 0;
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        try {
            const compressedBase64 = await compressImage(file);
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'gallery'), { type: 'image', url: compressedBase64, title: title.trim(), description: desc.trim(), timestamp: serverTimestamp() });
            successCount++;
        } catch (err) { console.error("Upload failed for one image", err); }
    }
    setIsUploading(false); toast.success(`成功上傳 ${successCount} 張照片至「${title.trim()}」相冊！`); setCurrentAlbum(null);
  }, [appId, promptDialog, toast]);

  const handleCSVImportSchedules = useCallback(async (e) => {
    const file = e.target.files[0]; if (!file) return; setIsUpdating(true);
    try {
      const text = await readCSVFile(file, importEncoding);
      const lines = text.split(/\r?\n/).filter(r => r.trim() !== '');
      if (lines.length <= 1) { toast.warning('CSV 檔案內沒有可匯入的資料列。'); setIsUpdating(false); e.target.value = null; return; }
      const headerCols = parseCsvRow(lines[0]);
      const hasTimeCol = headerCols.length >= 6 || headerCols.some(h => h.includes('時間') || h.toLowerCase() === 'time');
      const rows = lines.slice(1);
      const batch = writeBatch(db); const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'schedules');
      let imported = 0;
      rows.forEach(row => {
        const cols = parseCsvRow(row);
        const [className, date, time, location, coach, notes] = hasTimeCol
          ? cols
          : [cols[0], cols[1], '16:00', cols[2], cols[3], cols[4]];
        if (date && date !== "日期") {
          batch.set(doc(colRef), {
            trainingClass: className || '通用訓練班',
            date,
            time: time || '16:00',
            location: location || '學校壁球場',
            coach: coach || '待定',
            notes: notes || '',
            createdAt: serverTimestamp()
          });
          imported++;
        }
      });
      await batch.commit(); toast.success(`訓練班日程匯入成功（共 ${imported} 筆）！`);
    } catch (err) { console.error(err); toast.error('匯入失敗，請確認 CSV 格式'); }
    setIsUpdating(false); e.target.value = null;
  }, [importEncoding, appId, toast]);

  const handleCSVImportStudents = useCallback(async (e) => {
    const file = e.target.files[0]; if (!file) return; setIsUpdating(true);
    try {
      const text = await readCSVFile(file, importEncoding);
      const rows = text.split(/\r?\n/).filter(r => r.trim() !== '').slice(1);
      const batch = writeBatch(db); const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'students');
      let imported = 0;
      rows.forEach(row => {
        const [name, cls, no, badge, initPoints, squashClass, phone] = parseCsvRow(row);
        if (name && name !== "姓名") {
          batch.set(doc(colRef), { name, class: (cls || '1A').toUpperCase(), classNo: no || '0', badge: badge || '無', points: Number(initPoints) || 100, squashClass: squashClass || '', phone: phone || '', createdAt: serverTimestamp() });
          imported++;
        }
      });
      await batch.commit(); toast.success(`隊員名單匯入成功（共 ${imported} 名）！`);
    } catch (err) { console.error(err); toast.error('匯入失敗，請確認 CSV 格式'); }
    setIsUpdating(false); e.target.value = null;
  }, [importEncoding, appId, toast]);

  const uniqueTrainingClasses = useMemo(() => {
    const classes = schedules.map(s => s.trainingClass).filter(Boolean);
    return ['ALL', ...new Set(classes)];
  }, [schedules]);

  const calendarEvents = useMemo(() => {
    const filtered = selectedClassFilter === 'ALL' ? schedules : schedules.filter(s => s.trainingClass === selectedClassFilter);
    return filtered.map(s => {
      const [year, month, day] = s.date.split('-').map(Number);
      const startTime = s.time ? s.time.split(':').map(Number) : [16, 0];
      const endTime = s.time ? [startTime[0] + 2, startTime[1]] : [18, 0];
      return {
        title: `[${s.trainingClass}] ${s.time || ''}`, start: new Date(year, month - 1, day, startTime[0], startTime[1]), end: new Date(year, month - 1, day, endTime[0], endTime[1]), resource: s,
      };
    });
  }, [schedules, selectedClassFilter]);

  const studentsInSelectedAttendanceClass = useMemo(() => {
    const sorted = [...students].sort((a,b) => a.class.localeCompare(b.class) || a.classNo.localeCompare(b.classNo));
    if (attendanceClassFilter === 'ALL') return sorted;
    return sorted.filter(s => { if (!s.squashClass) return false; return s.squashClass.includes(attendanceClassFilter); });
  }, [students, attendanceClassFilter]);

  const tournamentList = useMemo(() => {
    if (leagueMatches.length === 0) return [];
    const uniqueNames = [...new Set(leagueMatches.map(m => m.tournamentName).filter(Boolean))];
    return uniqueNames.sort((a, b) => b.localeCompare(a));
  }, [leagueMatches]);

  const filteredMatches = useMemo(() => {
    if (!selectedTournament) return [];
    return leagueMatches.filter(m => m.tournamentName === selectedTournament);
  }, [leagueMatches, selectedTournament]);

  useEffect(() => {
    if (tournamentList.length > 0 && !selectedTournament) { setSelectedTournament(tournamentList[0]); }
  }, [tournamentList, selectedTournament]);

  const groupedMatches = useMemo(() => {
    const groups = {};
    if (filteredMatches.length > 0) {
        filteredMatches.forEach(match => {
            const groupKey = match.groupName || '所有比賽';
            if (!groups[groupKey]) groups[groupKey] = [];
            groups[groupKey].push(match);
        });
    }
    const sortedGroupKeys = Object.keys(groups).sort((a, b) => {
        if (a === '所有比賽') return -1; if (b === '所有比賽') return 1; return a.localeCompare(b);
    });
    const result = {}; sortedGroupKeys.forEach(key => { result[key] = groups[key]; });
    return result;
  }, [filteredMatches]);

  const handleCheerMatch = useCallback(async (matchId, e) => {
      e.stopPropagation();
      if (!currentUserInfo && role !== 'admin') { toast.info("請先登入才能為隊友打氣喔！"); return; }
      const userId = currentUserInfo?.id || 'admin';
      const matchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', matchId);

      try {
          const currentMatch = leagueMatches.find(m => m.id === matchId);
          if (!currentMatch) return;
          const currentCheers = currentMatch.cheers || [];

          if (currentCheers.includes(userId)) { await updateDoc(matchRef, { cheers: arrayRemove(userId) }); } 
          else { await updateDoc(matchRef, { cheers: arrayUnion(userId) }); }
      } catch (error) { console.error("Cheer failed:", error); }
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
      
      const totalP1 = parseInt(p1Raw, 10); const totalP2 = parseInt(p2Raw, 10);
      if (isNaN(totalP1) || isNaN(totalP2)) { toast.warning("總得分必須是數字！"); return; }
      if (totalP1 === totalP2) { toast.warning("總得分不能相同，壁球比賽必須分出勝負。"); return; }

      const gamesScoreString = await promptDialog({
          title: '登錄大局比分',
          message: '請輸入大局比分（例如 3-0, 3-1, 3-2）：',
          defaultValue: totalP1 > totalP2 ? "3-0" : "0-3",
          required: true,
          validate: (v) => (/^\d+-\d+$/.test(v.trim()) ? null : '請使用「數字-數字」格式，例如 3-1'),
      });
      if (!gamesScoreString) return;
      const [g1, g2] = gamesScoreString.trim().split('-'); const score1 = parseInt(g1, 10); const score2 = parseInt(g2, 10);

      const isP1Winner = totalP1 > totalP2;
      const winnerId = isP1Winner ? match.player1Id : match.player2Id;
      const loserId = isP1Winner ? match.player2Id : match.player1Id;

      const isP1Internal = students.some(s => s.id === match.player1Id);
      const isP2Internal = match.player2Id ? students.some(s => s.id === match.player2Id) : false;

      if (!isP1Internal && !isP2Internal) { toast.info("雙方皆為外校選手，不進行本校結算。"); return; }

      const winner = students.find(s => s.id === winnerId);
      const loser = students.find(s => s.id === loserId);

      const p1Elo = isP1Internal ? (students.find(s=>s.id === match.player1Id)?.totalPoints || 1000) : (match.extElo || 1000);
      const p2Elo = isP2Internal ? (students.find(s=>s.id === match.player2Id)?.totalPoints || 1000) : (match.extElo || 1000);
      const winnerElo = isP1Winner ? p1Elo : p2Elo;
      const loserElo = isP1Winner ? p2Elo : p1Elo;

      const expectedWinnerScore = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));

      const winnerGames = isP1Winner ? score1 : score2;
      const loserGames = isP1Winner ? score2 : score1;
      const gameDiff = winnerGames - loserGames;

      let gameFactor = 1.0;
      if (gameDiff >= 3) gameFactor = 1.2;      
      else if (gameDiff === 2) gameFactor = 1.0; 
      else if (gameDiff <= 1) gameFactor = 0.8;  

      const winnerPoints = isP1Winner ? totalP1 : totalP2;
      const totalPointsMatch = totalP1 + totalP2;
      const pointRatio = totalPointsMatch > 0 ? winnerPoints / totalPointsMatch : 0.5;

      let pointFactor = 1.0;
      if (pointRatio > 0.6) pointFactor = 1.2;      
      else if (pointRatio < 0.55) pointFactor = 0.8; 

      const hybridDominance = gameFactor * pointFactor; 

      let gradeBonus = 1.0;
      let gradeMsg = "";
      if (winner && loser) {
          const winnerGrade = getGradeLevel(winner.class);
          const loserGrade = getGradeLevel(loser.class);
          if (winnerGrade > 0 && loserGrade > 0 && winnerGrade < loserGrade) {
              const diff = loserGrade - winnerGrade;
              gradeBonus = 1.0 + (diff * 0.1); 
              gradeMsg = `\n👦 越級挑戰成功！(+${diff * 10}% 額外加成)`;
          }
      }

      const K = 30; 
      const baseDelta = K * (1 - expectedWinnerScore);
      const winnerDelta = Math.round(baseDelta * hybridDominance * gradeBonus);
      const loserDelta = -Math.round(baseDelta * hybridDominance);

      let autoBadgesToAward = [];
      let badgeMsg = "";
      
      if (winner) {
          if (winnerGames === 3 && loserGames === 0 && (totalPointsMatch - winnerPoints) <= 10) {
              autoBadgesToAward.push({ badgeId: 'flawless_victory', level: 1, name: '完美壓制' });
          }
          if (loserElo - winnerElo >= 100) {
              autoBadgesToAward.push({ badgeId: 'giant_killer', level: 1, name: '越級打怪' });
          }
          if (winnerGames === 3 && loserGames === 2) {
              autoBadgesToAward.push({ badgeId: 'clutch_master', level: 1, name: '極限反殺' });
          }

          const studentExistingBadges = achievements.filter(ach => ach.studentId === winner.id).map(ach => ach.badgeId);
          autoBadgesToAward = autoBadgesToAward.filter(b => !studentExistingBadges.includes(b.badgeId));

          if (autoBadgesToAward.length > 0) {
              badgeMsg = `\n🏅 系統自動解鎖成就：${autoBadgesToAward.map(b => `「${b.name}」`).join(', ')}`;
          }
      }

      const winnerName = winner ? winner.name : (winnerId === match.player1Id ? match.player1Name : match.player2Name);
      const loserName = loser ? loser.name : (loserId === match.player1Id ? match.player1Name : match.player2Name);

      const confirmMsg = `對戰: ${match.player1Name} vs ${match.player2Name}\n` +
                         `大局數: ${score1} - ${score2}\n` +
                         `統治力係數: ${hybridDominance.toFixed(2)}x` +
                         `${gradeMsg}` + 
                         `${badgeMsg}\n\n` +
                         `【積分變動】\n` +
                         `${winner ? `${winnerName}: ${winnerDelta > 0 ? '+'+winnerDelta : winnerDelta} 分\n` : `(${winnerName} 為外校選手)\n`}` +
                         `${loser ? `${loserName}: ${loserDelta > 0 ? '+'+loserDelta : loserDelta} 分` : `(${loserName} 為外校選手)`}`;

      if (await confirmDialog({ title: '確認賽果與 Elo 結算', message: confirmMsg, confirmText: '確認結算' })) {
          setIsUpdating(true);
          try {
              const batch = writeBatch(db);
              
              const matchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', match.id);
              batch.update(matchRef, { 
                  score1, score2, totalPoints1: totalP1, totalPoints2: totalP2, winnerId, status: 'completed', updatedAt: serverTimestamp() 
              });

              if (winner) {
                  const winnerRef = doc(db, 'artifacts', appId, 'public', 'data', 'students', winner.id);
                  batch.update(winnerRef, { points: increment(winnerDelta), lastUpdated: serverTimestamp() });
              }
              if (loser) {
                  const loserRef = doc(db, 'artifacts', appId, 'public', 'data', 'students', loser.id);
                  batch.update(loserRef, { points: increment(loserDelta), lastUpdated: serverTimestamp() });
              }

              autoBadgesToAward.forEach(badge => {
                  const newBadgeRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'achievements'));
                  batch.set(newBadgeRef, {
                      studentId: winner.id,
                      badgeId: badge.badgeId,
                      level: badge.level,
                      timestamp: serverTimestamp()
                  });
              });
              
              await batch.commit();
              toast.success("賽果已成功儲存！積分與成就已自動派發。");
          } catch (e) { console.error("Update match score failed", e); toast.error("儲存失敗，請檢查網絡連線。"); }
          setIsUpdating(false);
      }
  }, [students, achievements, appId, promptDialog, confirmDialog, toast]);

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
          const matchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', match.id);
          await updateDoc(matchRef, { date: newDate.trim(), time: newTime.trim() });
          toast.success('比賽時間已更新！');
      } catch (e) { console.error("Failed to update match time:", e); toast.error("更新失敗，請稍後再試。"); }
      setIsUpdating(false);
  }, [appId, promptDialog, toast]);

  const trulyFilteredMatches = useMemo(() => {
    if (!selectedTournament) return [];
    return leagueMatches.filter(match => match.tournamentName === selectedTournament);
  }, [leagueMatches, selectedTournament]);

  const tournamentStandings = useMemo(() => {
    if (!trulyFilteredMatches || trulyFilteredMatches.length === 0) return {};
    const standingsData = {};

    const getOrCreateStanding = (playerId, playerName, groupKey) => {
        if (!standingsData[groupKey]) standingsData[groupKey] = {};
        if (!standingsData[groupKey][playerId]) {
            const student = students?.find(s => s.id === playerId);
            standingsData[groupKey][playerId] = {
                id: playerId, name: student ? student.name : (playerName || '外部選手'), class: student ? student.class : 'EXT', classNo: student ? student.classNo : '-',
                played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, pointsDiff: 0, leaguePoints: 0, isExternal: !student
            };
        }
        return standingsData[groupKey][playerId];
    };

    trulyFilteredMatches.forEach(match => {
        if (match.status !== 'completed') return;
        const { player1Id, player2Id, groupName, player1Name, player2Name } = match;
        const groupKey = groupName || '所有比賽';
        const p1Score = parseInt(match.score1, 10) || 0; const p2Score = parseInt(match.score2, 10) || 0;

        const player1Standing = getOrCreateStanding(player1Id, player1Name, groupKey);
        player1Standing.played += 1;

        if (player2Id || player2Name) {
            const p2IdToUse = player2Id || `ext_${player2Name}`; 
            const player2Standing = getOrCreateStanding(p2IdToUse, player2Name, groupKey);
            if (player1Id !== p2IdToUse) player2Standing.played += 1;

            player1Standing.pointsFor += p1Score; player1Standing.pointsAgainst += p2Score;
            player2Standing.pointsFor += p2Score; player2Standing.pointsAgainst += p1Score;

            if (p1Score > p2Score) { player1Standing.wins += 1; player1Standing.leaguePoints += 3; player2Standing.losses += 1; } 
            else if (p2Score > p1Score) { player2Standing.wins += 1; player2Standing.leaguePoints += 3; player1Standing.losses += 1; } 
            else { player1Standing.leaguePoints += 1; player2Standing.leaguePoints += 1; }
        } else { player1Standing.wins += 1; player1Standing.leaguePoints += 3; }
    });

    const finalSortedResult = {};
    Object.keys(standingsData).forEach(groupKey => {
        finalSortedResult[groupKey] = Object.values(standingsData[groupKey]).map(player => {
            player.pointsDiff = player.pointsFor - player.pointsAgainst; return player;
        }).sort((a, b) => {
            if (b.leaguePoints !== a.leaguePoints) return b.leaguePoints - a.leaguePoints;
            if (b.pointsDiff !== a.pointsDiff) return b.pointsDiff - a.pointsDiff;
            return b.pointsFor - a.pointsFor;
        });
    });

    return finalSortedResult;
  }, [trulyFilteredMatches, students]);

  const myUpcomingMatches = useMemo(() => {
    if (role !== 'student' || !currentUserInfo) return [];
    return filteredMatches.filter(m => m.status === 'scheduled' && (m.player1Id === currentUserInfo.id || m.player2Id === currentUserInfo.id))
      .sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  }, [filteredMatches, currentUserInfo, role]);

  const myTournamentStats = useMemo(() => {
    if (role !== 'student' || !currentUserInfo || !selectedTournament) return null;
    for(const group in tournamentStandings){
      const playerStat = tournamentStandings[group].find(p => p.id === currentUserInfo.id);
      if(playerStat) return playerStat;
    }
    return { played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, pointsDiff: 0, leaguePoints: 0 };
  }, [tournamentStandings, currentUserInfo, role, selectedTournament]);

  const playerDashboardData = useMemo(() => {
    const targetStudentInfo = viewingStudent || (role === 'student' ? currentUserInfo : null);
    if (!targetStudentInfo) return null;

    const studentData = rankedStudents.find(s => s.id === targetStudentInfo.id) || targetStudentInfo;
    if (!studentData || !studentData.id) return null;

    const studentMatches = leagueMatches.filter(m => m.player1Id === studentData.id || m.player2Id === studentData.id);
    const completedMatches = studentMatches.filter(m => m.status === 'completed');
    const studentAttendance = attendanceLogs.filter(log => log.studentId === studentData.id);
    const studentAchievements = achievements.filter(ach => ach.studentId === studentData.id);

    const wins = completedMatches.filter(m => m.winnerId === studentData.id).length;
    const totalPlayed = completedMatches.length;
    const winRate = totalPlayed > 0 ? Math.round((wins / totalPlayed) * 100) : 0;

    const totalScheduledSessions = schedules.filter(s => studentData.squashClass && s.trainingClass === studentData.squashClass).length;
    const attendedSessions = new Set(studentAttendance.map(log => log.date)).size;
    const attendanceRate = totalScheduledSessions > 0 ? Math.round((attendedSessions / totalScheduledSessions) * 100) : 0;

    const dynamicPointsHistory = [
        { date: '初始積分', points: BADGE_DATA[studentData.badge]?.basePoints || 0 },
        { date: '目前', points: studentData.totalPoints || studentData.points || 0 }
    ];
    const studentAssessments = (assessments || []).filter(a => a.studentId === studentData.id);
    let latestAssessment = null;
    if (studentAssessments.length > 0) {
        latestAssessment = studentAssessments.reduce((latest, current) => {
            const timeLatest = latest.timestamp?.seconds || new Date(latest.date).getTime() / 1000;
            const timeCurrent = current.timestamp?.seconds || new Date(current.date).getTime() / 1000;
            return (timeCurrent > timeLatest) ? current : latest;
        });
    }
    
    let radarData = [];
    if (latestAssessment) {
        const calcScore = (val, max) => Math.min(10, Math.max(1, Math.round((val / max) * 10)));
        const calculateShotScore = (driveHitsRaw, volleyHitsRaw) => {
            const driveHits = Math.min(10, Number(driveHitsRaw) || 0);
            const volleyHits = Math.min(7, Number(volleyHitsRaw) || 0);
            return Math.floor((driveHits * 4) + (volleyHits * (60 / 7)));
        };
        const fhTotalScore = calculateShotScore(latestAssessment.fhDrive, latestAssessment.fhVolley);
        const bhTotalScore = calculateShotScore(latestAssessment.bhDrive, latestAssessment.bhVolley);
        radarData = [
            { subject: '體能 (折返跑)', A: calcScore(latestAssessment.shuttleRun, 25), fullMark: 10 },
            { subject: '力量 (握力)', A: calcScore(latestAssessment.gripStrength, 70), fullMark: 10 },
            { subject: '柔軟度', A: calcScore(latestAssessment.flexibility, 30), fullMark: 10 },
            { subject: '正手技術', A: Math.max(1, Math.round(fhTotalScore / 10)), fullMark: 10 },
            { subject: '反手技術', A: Math.max(1, Math.round(bhTotalScore / 10)), fullMark: 10 },
        ];
    }

    const recentMatches = studentMatches.sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);

    return {
        winRate, wins, totalPlayed, attendanceRate, attendedSessions, totalScheduledSessions,
        pointsHistory: dynamicPointsHistory, recentMatches, latestAssessment, radarData,
        achievements: studentAchievements.map(ach => ({ badgeId: ach.badgeId, level: ach.level || 1 }))
    };
  }, [viewingStudent, currentUserInfo, role, rankedStudents, leagueMatches, attendanceLogs, schedules, achievements, assessments]);

  const handleMonthlyStarFieldChange = useCallback((gender, field, value) => {
    setMonthlyStarEditData(prev => ({ ...prev, [gender]: { ...prev[gender], [field]: value } }));
  }, []);

  const handleMonthlyStarStudentSelect = useCallback((gender, studentId) => {
    const student = students.find(s => s.id === studentId);
    if (student) {
        setMonthlyStarEditData(prev => ({
            ...prev, [gender]: { ...prev[gender], studentId: student.id, studentName: student.name, studentClass: student.class }
        }));
    }
  }, [students]);
  
  const handleMonthlyStarPhotoUpload = useCallback(async (gender, file) => {
    if (!file) return;
    setIsUpdating(true);
    try {
        const compressedUrl = await compressImage(file, 0.8);
        handleMonthlyStarFieldChange(gender, 'fullBodyPhotoUrl', compressedUrl);
        if (gender === 'maleWinner') setMalePhotoPreview(compressedUrl);
        if (gender === 'femaleWinner') setFemalePhotoPreview(compressedUrl);
    } catch (e) { console.error("Photo upload failed:", e); toast.error("照片上傳失敗。"); }
    setIsUpdating(false);
  }, [handleMonthlyStarFieldChange, toast]);

  const handleSaveMonthlyStar = useCallback(async () => {
      if (!monthlyStarEditData.maleWinner.studentId || !monthlyStarEditData.femaleWinner.studentId) { toast.warning("請同時選擇一位男生和一位女生作為每月之星。"); return; }
      setIsUpdating(true);
      try {
          const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'monthly_stars', selectedMonthForAdmin);
          await setDoc(docRef, { ...monthlyStarEditData, month: selectedMonthForAdmin, publishedAt: serverTimestamp() });
          toast.success(`成功發佈/更新 ${selectedMonthForAdmin} 的每月之星！`);
      } catch (e) { console.error("Failed to save monthly star:", e); toast.error("儲存失敗，請檢查網絡連線。"); }
      setIsUpdating(false);
  }, [monthlyStarEditData, selectedMonthForAdmin, appId, toast]);

  useEffect(() => {
    if(location.pathname === '/admin/monthly-stars') {
      const dataForMonth = monthlyStars.find(ms => ms.id === selectedMonthForAdmin);
      const emptyData = {
          month: selectedMonthForAdmin,
          maleWinner: { studentId: '', studentName: '', studentClass: '', reason: '', goals: '', fullBodyPhotoUrl: null },
          femaleWinner: { studentId: '', studentName: '', studentClass: '', reason: '', goals: '', fullBodyPhotoUrl: null },
      };
      setMonthlyStarEditData(dataForMonth || emptyData);
      setMalePhotoPreview(dataForMonth?.maleWinner?.fullBodyPhotoUrl || null);
      setFemalePhotoPreview(dataForMonth?.femaleWinner?.fullBodyPhotoUrl || null);
    }
  }, [selectedMonthForAdmin, monthlyStars, location.pathname]);

  const handleGeneratePoster = useCallback(async () => {
    setIsGeneratingPoster(true);
    const dataToRender = JSON.parse(JSON.stringify(monthlyStarEditData));

    try {
        const [malePhotoData, femalePhotoData, logoData] = await Promise.all([
            toDataURL(dataToRender.maleWinner.fullBodyPhotoUrl),
            toDataURL(dataToRender.femaleWinner.fullBodyPhotoUrl),
            toDataURL(systemConfig.schoolLogo)
        ]);
        
        setPosterData({ 
            ...dataToRender, 
            maleWinner: { ...dataToRender.maleWinner, fullBodyPhotoUrl: malePhotoData },
            femaleWinner: { ...dataToRender.femaleWinner, fullBodyPhotoUrl: femalePhotoData },
            schoolLogo: logoData
        });
        
        setTimeout(async () => {
            const posterElement = posterRef.current;
            if (!posterElement) { toast.error("海報模板加載失敗。"); setIsGeneratingPoster(false); return; }
            try {
                const canvas = await html2canvas(posterElement, { scale: 2, useCORS: true });
                const image = canvas.toDataURL('image/png', 1.0);
                const link = document.createElement('a');
                link.href = image; link.download = `Monthly_Star_Poster_${selectedMonthForAdmin}.png`;
                document.body.appendChild(link); link.click(); document.body.removeChild(link);
            } catch (canvasError) {
                console.error('海報生成失敗 (html2canvas stage):', canvasError);
                toast.error('海報生成失敗，可能是由於網路或圖片格式問題。');
            } finally { setIsGeneratingPoster(false); setPosterData(null); }
        }, 500);
    } catch (preloadError) { console.error('海報圖片預加載或轉換失敗:', preloadError); toast.error('海報圖片處理失敗，請檢查網路連線。'); setIsGeneratingPoster(false); }
  }, [monthlyStarEditData, systemConfig.schoolLogo, selectedMonthForAdmin, toast]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-white gap-4">
        <Loader2 size={40} className="animate-spin text-blue-500" />
        <p className="text-xs font-black uppercase tracking-widest text-slate-400">驗證身份與載入系統中...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex font-sans overflow-hidden" style={{ backgroundColor: 'var(--theme-bg)', color: 'var(--theme-text-primary)' }}>
      
      <div style={{ position: 'fixed', left: '-9999px', top: 0, zIndex: -100}}>
          <PosterGenerator ref={posterRef} data={posterData} schoolLogo={posterData?.schoolLogo} />
      </div>

      <input type="file" ref={galleryInputRef} className="hidden" accept="image/*" multiple onChange={handleGalleryImageUpload} />

      {showTacticalBoard && (
        <TacticalBoardModal onClose={() => setShowTacticalBoard(false)} db={db} appId={appId} />
      )}

      {showAddAwardModal && (
        <AddAwardModal onClose={() => setShowAddAwardModal(false)} db={db} appId={appId} compressImage={compressImage} />
      )}

      {showTournamentModal && (
          <AddTournamentModal onClose={() => setShowTournamentModal(false)} db={db} appId={appId} students={students} setSelectedTournament={setSelectedTournament} />
      )}

      {showCreatePostModal && (
          <CreatePostModal onClose={() => setShowCreatePostModal(false)} currentUserInfo={currentUserInfo} role={role} appId={appId} />
      )}

      {viewingImage && (
        <div className="fixed inset-0 z-[200] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300" onClick={() => setViewingImage(null)}>
          <button onClick={() => setViewingImage(null)} className="absolute top-6 right-6 p-2 bg-white/10 rounded-full text-white/70 hover:bg-white/20 hover:text-white transition-all z-50"><X size={32} /></button>
          <div className="relative max-w-full max-h-full flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
             <img src={viewingImage.url} alt={viewingImage.title} className="max-w-[90vw] max-h-[80vh] object-contain rounded-lg shadow-2xl"/>
             <div className="mt-6 text-center text-white">
                 <h3 className="text-2xl font-bold">{viewingImage.title}</h3>
                 {viewingImage.description && <p className="text-sm text-white/70 mt-2 max-w-2xl mx-auto">{viewingImage.description}</p>}
             </div>
          </div>
        </div>
      )}

      {showLoginModal && (
        <LoginScreen onLogin={handleLogin} systemConfig={systemConfig} />
      )}

      <aside 
        className={`fixed md:static inset-y-0 left-0 z-[60] w-80 border-r transition-transform duration-300 ease-in-out ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}
        style={{ backgroundColor: 'var(--theme-sidebar-bg)' }}
      >
        <div className="p-10 h-full flex flex-col font-bold">
          <div className="flex items-center gap-4 mb-14 px-2">
            <div className="flex items-center justify-center"><SchoolLogo size={32} systemConfig={systemConfig} /></div>
            <div>
              <h2 className="text-2xl font-black tracking-tighter">正覺壁球</h2>
              <p className="text-[10px] text-slate-300 uppercase tracking-[0.2em] -mt-1">BCKLAS SYSTEM v{CURRENT_VERSION}</p>
            </div>
          </div>
          
          <nav className="space-y-2 flex-1 overflow-y-auto">
              <>
                {(role === 'admin' || role === 'student') && (
                  <>
                    <div className="text-[10px] uppercase tracking-widest mb-4 px-6" style={{ color: 'var(--theme-text-faint)' }}>主選單</div>
                    {role === 'student' && (
                      <NavButton to="/my-dashboard" icon={<UserCheck size={20} />} setSidebarOpen={setSidebarOpen}>我的表現</NavButton>
                    )}
                    <NavButton to="/competitions" icon={<Megaphone size={20} />} setSidebarOpen={setSidebarOpen}>比賽與公告</NavButton>
                    <NavButton to="/feed" icon={<MessageSquare size={20} />} setSidebarOpen={setSidebarOpen}>球隊動態牆</NavButton>
                    <NavButton to="/monthly-stars" icon={<Star size={20} />} setSidebarOpen={setSidebarOpen}>每月之星</NavButton>
                    <NavButton to="/rankings" icon={<Trophy size={20} />} setSidebarOpen={setSidebarOpen}>積分排行</NavButton>
                    <NavButton to="/league" icon={<Swords size={20} />} setSidebarOpen={setSidebarOpen}>聯賽專區</NavButton>
                    <NavButton to="/schedules" icon={<CalendarIcon size={20} />} setSidebarOpen={setSidebarOpen}>訓練日程</NavButton>
                    <NavButton to="/gallery" icon={<ImageIcon size={20} />} setSidebarOpen={setSidebarOpen}>精彩花絮</NavButton>
                    <NavButton to="/awards" icon={<Award size={20} />} setSidebarOpen={setSidebarOpen}>獎項成就</NavButton>
                    <NavButton to="/wall-of-fame" icon={<Crown size={20} />} setSidebarOpen={setSidebarOpen}>榮譽殿堂</NavButton>
                    <NavButton to="/season-archives" icon={<Archive size={20} />} setSidebarOpen={setSidebarOpen}>歷年賽季</NavButton>
                  </>
                )}
                {role === 'admin' && (
                  <>
                    <div className="text-[10px] uppercase tracking-widest my-6 px-6 pt-6 border-t" style={{ color: 'var(--theme-text-faint)', borderColor: 'var(--theme-border)' }}>教練工具</div>
                    <NavButton to="/dashboard" icon={<LayoutDashboard size={20} />} setSidebarOpen={setSidebarOpen}>管理概況</NavButton>
                    <NavButton to="/admin/attendance" icon={<ClipboardCheck size={20} />} setSidebarOpen={setSidebarOpen}>快速點名</NavButton>
                    <NavButton to="/admin/students" icon={<Users size={20} />} setSidebarOpen={setSidebarOpen}>隊員管理</NavButton>
                    <NavButton to="/assessments" icon={<Activity size={20} />} setSidebarOpen={setSidebarOpen}>綜合能力評估</NavButton>
                    <NavButton to="/admin/external-matches" icon={<BookMarked size={20} />} setSidebarOpen={setSidebarOpen}>校外賽批量紀錄</NavButton>
                    <NavButton to="/admin/monthly-stars" icon={<Crown size={20} />} setSidebarOpen={setSidebarOpen}>每月之星管理</NavButton>
                    <NavButton to="/admin/financial" icon={<DollarSign size={20} />} setSidebarOpen={setSidebarOpen}>財務收支</NavButton>
                    <NavButton to="/admin/settings" icon={<Settings2 size={20} />} setSidebarOpen={setSidebarOpen}>系統設定</NavButton>
                  </>
                )}
              </>
          </nav>
          
          <div className="pt-10 border-t" style={{ borderColor: 'var(--theme-border)' }}>
            <div className="bg-slate-50 rounded-3xl p-6 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-blue-600 shadow-sm">
                  {role === 'admin' ? <ShieldCheck size={20}/> : <User size={20}/>}
                </div>
                <div>
                  <p className="text-xs text-slate-400">登入身份</p>
                  <p className="text-sm font-black text-slate-800">{role === 'admin' ? '校隊教練' : currentUserInfo?.name || '學員'}</p>
                </div>
              </div>
            </div>
            <button onClick={handleLogout} className="w-full py-4 bg-white border border-slate-100 rounded-2xl text-xs font-black text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all flex items-center justify-center gap-2">
              <LogOut size={14}/> 登出系統
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 h-screen overflow-y-auto relative" style={{ backgroundColor: 'var(--theme-bg)' }}>
        <header className="px-10 py-8 sticky top-0 backdrop-blur-xl z-40 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--theme-header-bg)', borderColor: 'var(--theme-border)' }}>
          <div className="flex items-center gap-6">
            <button onClick={()=>setSidebarOpen(true)} className="md:hidden p-3 bg-white rounded-2xl shadow-sm text-slate-400 hover:text-blue-600 transition-all"><Menu size={24}/></button>
            <div>
              <h1 className="text-3xl font-black tracking-tight text-slate-800">
                {viewingStudent ? "👨‍🎓 球員儀表板" :
                 location.pathname === '/my-dashboard' ? "📊 我的儀表板" :
                 location.pathname === '/feed' ? "💬 球隊動態牆" :
                 location.pathname === '/wall-of-fame' ? "🏛️ 榮譽殿堂" :
                 location.pathname === '/rankings' ? "🏆 積分排行榜" :
                 location.pathname === '/dashboard' ? "📊 管理總結" :
                 location.pathname === '/admin/students' ? "👥 隊員檔案庫" :
                 location.pathname === '/admin/attendance' ? "✅ 日程連動點名" :
                 location.pathname === '/admin/external-matches' ? "🌐 校外賽批量紀錄" :
                 location.pathname === '/competitions' ? "🏸 比賽資訊公告" :
                 location.pathname === '/schedules' ? "📅 訓練班日程表" :
                 location.pathname === '/gallery' ? "📸 精彩花絮" :
                 location.pathname === '/awards' ? "🏆 獎項成就" :
                 location.pathname === '/league' ? "🗓️ 聯賽專區" :
                 location.pathname === '/season-archives' ? "🏛️ 歷年賽季" : 
                 location.pathname === '/admin/financial' ? "💰 財務收支管理" :
                 location.pathname === '/admin/settings' ? "⚙️ 系統核心設定" :
                 location.pathname === '/admin/monthly-stars' ? "🌟 每月之星管理" :
                 location.pathname === '/monthly-stars' ? "🌟 每月之星" :
                 location.pathname === '/assessments' ? "📋 綜合能力評估" : ""}
              </h1>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">
                BCKLAS SQUASH TEAM MANAGEMENT SYSTEM
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {role === 'admin' && isUpdating && (
              <div className="flex items-center gap-2 text-blue-600 text-xs font-black bg-blue-50 px-4 py-2 rounded-full animate-pulse">
                <Loader2 size={14} className="animate-spin"/> 同步中...
              </div>
            )}
            <div className="hidden md:flex bg-slate-100 p-1.5 rounded-2xl items-center gap-2 font-black">
              <div className="px-4 py-1.5 bg-white rounded-xl shadow-sm text-xs text-blue-600 flex items-center gap-2">
                <Clock size={14}/> {new Date().toLocaleDateString()}
              </div>
            </div>
          </div>
        </header>

        <div className="p-10 max-w-7xl mx-auto pb-40">

          <LiveScoreboardDisplay liveMatches={liveMatches} TrophyIcon={TrophyIcon} rankedStudents={rankedStudents} />
        
          {showUmpirePanel && (
            <UmpirePanelModal 
                onClose={() => { setShowUmpirePanel(false); setActiveLeagueMatch(null); }} 
                activeLeagueMatch={activeLeagueMatch} setActiveLeagueMatch={setActiveLeagueMatch}
                liveMatches={liveMatches} leagueMatches={leagueMatches} students={students}
                rankedStudents={rankedStudents} BADGE_DATA={BADGE_DATA} db={db} appId={appId}
            />
          )}

          {showPlayerCard && ( 
              <PlayerCardModal 
                  student={showPlayerCard} onClose={() => setShowPlayerCard(null)} rankedStudents={rankedStudents}
                  setShowPlayerCard={setShowPlayerCard} leagueMatches={leagueMatches} achievements={achievements}
                  systemConfig={systemConfig} ACHIEVEMENT_DATA={ACHIEVEMENT_DATA} assessments={assessments} attendanceLogs={attendanceLogs}
              /> 
          )}  

          {selectedSchedule && (
            <div className="fixed inset-0 z-[250] bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in" onClick={() => setSelectedSchedule(null)}>
              <div className="bg-white rounded-[2.5rem] w-full max-w-lg p-10 shadow-2xl relative" onClick={(e) => e.stopPropagation()}>
                <h3 className="text-2xl font-black text-slate-800 mb-6 flex items-center gap-3">
                    <div className="w-3 h-3 rounded-full bg-blue-500"></div>{selectedSchedule.trainingClass} 訓練詳情
                </h3>
                <div className="space-y-4 text-lg">
                  <div className="flex items-center gap-4"><CalendarIcon size={20} className="text-slate-400"/><span className="font-bold">{selectedSchedule.date}</span></div>
                  <div className="flex items-center gap-4"><Clock size={20} className="text-slate-400"/><span className="font-bold">{selectedSchedule.time || 'N/A'}</span></div>
                  <div className="flex items-center gap-4"><MapPin size={20} className="text-slate-400"/><span className="font-bold">{selectedSchedule.location}</span></div>
                  {selectedSchedule.coach && (<div className="flex items-center gap-4"><User size={20} className="text-slate-400"/><span className="font-bold">{selectedSchedule.coach}</span></div>)}
                  {selectedSchedule.notes && (<div className="flex items-center gap-4 mt-4 pt-4 border-t border-slate-100"><span className="text-sm font-medium text-slate-600 bg-slate-50 p-3 rounded-xl w-full">{selectedSchedule.notes}</span></div>)}
                </div>
                {role === 'admin' && (
                  <div className="mt-8 pt-6 border-t border-slate-100 flex gap-4">
                    <button onClick={() => { deleteItem('schedules', selectedSchedule.id); setSelectedSchedule(null); }} className="flex-1 text-center py-4 bg-rose-50 text-rose-600 font-black rounded-2xl hover:bg-rose-500 hover:text-white transition-all shadow-sm flex items-center justify-center gap-2">
                        <Trash2 size={18}/> 刪除此課程
                    </button>
                    {moment(selectedSchedule.date).isSame(new Date(), 'day') && (
                        <button onClick={() => { navigate('/admin/attendance'); setSelectedSchedule(null); }} className="flex-1 text-center py-4 bg-blue-600 text-white font-black rounded-2xl hover:bg-blue-700 transition-all shadow-md">前往點名</button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {viewingBadge && ( <BadgeInfoModal badge={viewingBadge} onClose={() => setViewingBadge(null)} ACHIEVEMENT_DATA={ACHIEVEMENT_DATA} /> )}

          {showAwardModal && studentToAward && (
              <div className="fixed inset-0 z-[400] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-300" onClick={() => setShowAwardModal(false)}>
                  <div className="bg-white rounded-[2rem] w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl relative" onClick={(e) => e.stopPropagation()}>
                      <div className="p-6 border-b flex justify-between items-center bg-slate-50 rounded-t-[2rem]">
                          <div><h3 className="text-2xl font-black text-slate-800">授予徽章</h3><p className="text-sm font-bold text-slate-500 mt-1">目前選擇學員：<span className="text-blue-600">{studentToAward.name} ({studentToAward.class})</span></p></div>
                          <button onClick={() => setShowAwardModal(false)} className="p-2 bg-white rounded-full text-slate-400 hover:text-slate-800 shadow-sm transition-colors"><X size={20} /></button>
                      </div>
                      <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {Object.entries(ACHIEVEMENT_DATA).map(([badgeId, badgeData]) => (
                              <div key={badgeId} className="bg-white border rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                                  <div className="flex items-center gap-3 mb-3 border-b pb-3">
                                      <div className="w-12 h-12 bg-slate-50 rounded-xl flex items-center justify-center border shadow-inner">{badgeData.icon}</div>
                                      <div><h4 className="font-black text-slate-800 text-sm">{badgeData.baseName}</h4><span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">{badgeData.rarity}</span></div>
                                  </div>
                                  <div className="space-y-2">
                                      {Object.entries(badgeData.levels).map(([levelStr, levelData]) => {
                                          const level = parseInt(levelStr);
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
                                                  <span className="font-bold text-slate-700 group-hover:text-blue-700">{levelData.name}</span><span className="text-[10px] text-slate-400 line-clamp-1">{levelData.desc}</span>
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

          {viewingStudent && (
              <PlayerDashboard student={viewingStudent} data={playerDashboardData} onClose={() => setViewingStudent(null)} onBadgeClick={setViewingBadge} tacticalShots={tacticalShots} currentUserInfo={currentUserInfo} role={role} handleCheerMatch={handleCheerMatch} playerJournals={playerJournals} handleAddJournalEntry={handleAddJournalEntry} handleReplyJournalEntry={handleReplyJournalEntry} />
          )}

          {!viewingStudent && role && (
            <Routes>
                <Route path="/" element={<Navigate to="/competitions" replace />} />
                
                <Route path="/my-dashboard" element={role === 'student' ? <MyDashboardPage currentUserInfo={currentUserInfo} rankedStudents={rankedStudents} playerDashboardData={playerDashboardData} setViewingBadge={setViewingBadge} tacticalShots={tacticalShots} role={role} handleCheerMatch={handleCheerMatch} showcaseEditorOpen={showcaseEditorOpen} setShowcaseEditorOpen={setShowcaseEditorOpen} selectedFeaturedBadges={selectedFeaturedBadges} setSelectedFeaturedBadges={setSelectedFeaturedBadges} handleSaveFeaturedBadges={handleSaveFeaturedBadges} isUpdating={isUpdating} playerJournals={playerJournals} handleAddJournalEntry={handleAddJournalEntry} handleReplyJournalEntry={handleReplyJournalEntry} /> : <Navigate to="/" />} />
                <Route path="/feed" element={<SocialFeedPage role={role} currentUserInfo={currentUserInfo} feedPosts={feedPosts} setShowCreatePostModal={setShowCreatePostModal} handleLikePost={handleLikePost} handleAddComment={handleAddComment} />} />
                <Route path="/wall-of-fame" element={<WallOfFamePage trophies={trophies} alumni={alumni} />} />
                <Route path="/monthly-stars" element={<MonthlyStarsPage monthlyStarsData={monthlyStars} />} />
                <Route path="/rankings" element={<RankingPage role={role} rankedStudents={rankedStudents} filteredStudents={filteredStudents} searchTerm={searchTerm} setSearchTerm={setSearchTerm} setShowPlayerCard={setShowPlayerCard} adjustPoints={adjustPoints} deleteItem={deleteItem} leagueMatches={leagueMatches} />} />
                <Route path="/league" element={<LeaguePage role={role} currentUserInfo={currentUserInfo} setShowTacticalBoard={setShowTacticalBoard} setShowUmpirePanel={setShowUmpirePanel} setActiveLeagueMatch={setActiveLeagueMatch} setShowTournamentModal={setShowTournamentModal} selectedTournament={selectedTournament} setSelectedTournament={setSelectedTournament} tournamentList={tournamentList} leagueMatches={leagueMatches} myTournamentStats={myTournamentStats} myUpcomingMatches={myUpcomingMatches} groupedMatches={groupedMatches} tournamentStandings={tournamentStandings} handleCheerMatch={handleCheerMatch} handleUpdateLeagueMatchScore={handleUpdateLeagueMatchScore} handleEditLeagueMatch={handleEditLeagueMatch} deleteItem={deleteItem} schoolLogo={systemConfig.schoolLogo} students={students} db={db} appId={appId} />} />
                <Route path="/gallery" element={<GalleryPage role={role} currentAlbum={currentAlbum} setCurrentAlbum={setCurrentAlbum} isUploading={isUploading} isSyncingDrive={isSyncingDrive} syncGoogleDriveGallery={syncGoogleDriveGallery} handleAddMedia={handleAddMedia} galleryAlbums={galleryAlbums} setViewingImage={setViewingImage} getYouTubeEmbedUrl={getYouTubeEmbedUrl} deleteItem={deleteItem} />} />
                <Route path="/awards" element={<AwardsPage role={role} awards={awards} students={students} awardsViewMode={awardsViewMode} setAwardsViewMode={setAwardsViewMode} setShowAddAwardModal={setShowAddAwardModal} deleteItem={deleteItem} setShowPlayerCard={setShowPlayerCard} />} />
                <Route path="/season-archives" element={<SeasonArchivesPage archives={seasonArchives} handleArchiveSeason={handleArchiveSeason} role={role} deleteItem={deleteItem} />} />
                <Route path="/schedules" element={<CalendarPage role={role} uniqueTrainingClasses={uniqueTrainingClasses} selectedClassFilter={selectedClassFilter} setSelectedClassFilter={setSelectedClassFilter} calendarEvents={calendarEvents} setSelectedSchedule={setSelectedSchedule} handleCSVImportSchedules={handleCSVImportSchedules} deleteItem={deleteItem} />} />
                <Route path="/competitions" element={<CompetitionsPage role={role} competitions={competitions} generateCompetitionRoster={generateCompetitionRoster} deleteItem={deleteItem} db={db} appId={appId} />} />

                <Route path="/dashboard" element={role === 'admin' ? <DashboardPage dashboardStats={dashboardStats} assessments={assessments} students={students} competitions={competitions} schedules={schedules} /> : <Navigate to="/" />} />
                <Route path="/assessments" element={role === 'admin' ? <AssessmentsPage students={students} assessments={assessments} newAssessment={newAssessment} setNewAssessment={setNewAssessment} handleSaveAssessment={handleSaveAssessment} isUpdating={isUpdating} /> : <Navigate to="/" />} />
                <Route path="/admin/external-matches" element={role === 'admin' ? <ExternalMatchesPage externalTournaments={externalTournaments} students={students} appId={appId} /> : <Navigate to="/" />} />
                
                <Route path="/admin/monthly-stars" element={role === 'admin' ? (
                  <div className="animate-in fade-in duration-500 font-bold">
                    <div className="bg-white p-10 rounded-[3rem] border shadow-sm mb-8">
                      <div className="flex flex-col md:flex-row justify-between items-center mb-8 gap-4">
                          <h3 className="text-3xl font-black">每月之星內容管理</h3>
                          <input type="month" value={selectedMonthForAdmin} onChange={e => setSelectedMonthForAdmin(e.target.value)} className="bg-slate-50 border-2 border-transparent focus:border-blue-600 focus:bg-white transition-all rounded-2xl p-4 outline-none text-lg font-bold"/>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        <div className="bg-slate-50/70 p-8 rounded-3xl border space-y-4">
                          <h4 className="text-xl font-black text-blue-600">每月之星 (男)</h4>
                          <div>
                            <label className="text-xs font-bold text-slate-400 mb-2 block">選擇學員</label>
                             <select value={monthlyStarEditData.maleWinner?.studentId || ''} onChange={e => handleMonthlyStarStudentSelect('maleWinner', e.target.value)} className="w-full bg-white p-4 rounded-xl shadow-sm outline-none">
                               <option value="" disabled>請選擇一位男同學...</option>
                               {students.sort((a,b) => a.class.localeCompare(b.class)).map(s => <option key={s.id} value={s.id}>{s.name} ({s.class})</option>)}
                             </select>
                          </div>
                          <div><label className="text-xs font-bold text-slate-400 mb-2 block">獲選原因</label><textarea value={monthlyStarEditData.maleWinner?.reason || ''} onChange={e => handleMonthlyStarFieldChange('maleWinner', 'reason', e.target.value)} className="w-full bg-white p-4 rounded-xl shadow-sm h-24 outline-none"></textarea></div>
                          <div><label className="text-xs font-bold text-slate-400 mb-2 block">本年度目標</label><textarea value={monthlyStarEditData.maleWinner?.goals || ''} onChange={e => handleMonthlyStarFieldChange('maleWinner', 'goals', e.target.value)} className="w-full bg-white p-4 rounded-xl shadow-sm h-24 outline-none"></textarea></div>
                          <div>
                            <label className="text-xs font-bold text-slate-400 mb-2 block">上傳全身照</label>
                            <div className="w-full aspect-[3/4] bg-white rounded-xl shadow-sm flex items-center justify-center overflow-hidden">
                               {malePhotoPreview ? <img src={malePhotoPreview} alt="Preview" className="w-full h-full object-cover"/> : <span className="text-slate-300"><ImageIcon size={48}/></span>}
                            </div>
                            <input type="file" accept="image/*" onChange={e => handleMonthlyStarPhotoUpload('maleWinner', e.target.files[0])} className="mt-2 text-xs"/>
                          </div>
                        </div>
                        <div className="bg-slate-50/70 p-8 rounded-3xl border space-y-4">
                          <h4 className="text-xl font-black text-pink-500">每月之星 (女)</h4>
                          <div>
                            <label className="text-xs font-bold text-slate-400 mb-2 block">選擇學員</label>
                             <select value={monthlyStarEditData.femaleWinner?.studentId || ''} onChange={e => handleMonthlyStarStudentSelect('femaleWinner', e.target.value)} className="w-full bg-white p-4 rounded-xl shadow-sm outline-none">
                               <option value="" disabled>請選擇一位女同學...</option>
                               {students.sort((a,b) => a.class.localeCompare(b.class)).map(s => <option key={s.id} value={s.id}>{s.name} ({s.class})</option>)}
                             </select>
                          </div>
                          <div><label className="text-xs font-bold text-slate-400 mb-2 block">獲選原因</label><textarea value={monthlyStarEditData.femaleWinner?.reason || ''} onChange={e => handleMonthlyStarFieldChange('femaleWinner', 'reason', e.target.value)} className="w-full bg-white p-4 rounded-xl shadow-sm h-24 outline-none"></textarea></div>
                          <div><label className="text-xs font-bold text-slate-400 mb-2 block">本年度目標</label><textarea value={monthlyStarEditData.femaleWinner?.goals || ''} onChange={e => handleMonthlyStarFieldChange('femaleWinner', 'goals', e.target.value)} className="w-full bg-white p-4 rounded-xl shadow-sm h-24 outline-none"></textarea></div>
                          <div>
                            <label className="text-xs font-bold text-slate-400 mb-2 block">上傳全身照</label>
                            <div className="w-full aspect-[3/4] bg-white rounded-xl shadow-sm flex items-center justify-center overflow-hidden">
                               {femalePhotoPreview ? <img src={femalePhotoPreview} alt="Preview" className="w-full h-full object-cover"/> : <span className="text-slate-300"><ImageIcon size={48}/></span>}
                            </div>
                            <input type="file" accept="image/*" onChange={e => handleMonthlyStarPhotoUpload('femaleWinner', e.target.files[0])} className="mt-2 text-xs"/>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end gap-4">
                       <button onClick={handleGeneratePoster} disabled={isGeneratingPoster || !monthlyStarEditData.maleWinner.studentId || !monthlyStarEditData.femaleWinner.studentId} className="flex items-center gap-3 px-8 py-4 bg-emerald-500 text-white rounded-2xl shadow-xl shadow-emerald-100 hover:bg-emerald-600 transition-all font-black disabled:opacity-50 disabled:cursor-not-allowed">
                          {isGeneratingPoster ? <Loader2 className="animate-spin" /> : <Printer />} 下載本月海報
                      </button>
                      <button onClick={handleSaveMonthlyStar} disabled={isUpdating} className="flex items-center gap-3 px-8 py-4 bg-blue-600 text-white rounded-2xl shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all font-black disabled:opacity-50">
                          {isUpdating ? <Loader2 className="animate-spin" /> : <Save />} 發佈 / 更新
                      </button>
                    </div>
                  </div>
                ) : <Navigate to="/" />} />
                
                <Route path="/admin/students" element={role === 'admin' ? <RosterPage students={students} filteredStudents={filteredStudents} birthYearStats={birthYearStats} selectedYearFilter={selectedYearFilter} setSelectedYearFilter={setSelectedYearFilter} handleCSVImportStudents={handleCSVImportStudents} setViewingStudent={setViewingStudent} handleManualAward={handleManualAward} handleUpdateSquashClass={handleUpdateSquashClass} setEditingStudent={setEditingStudent} deleteItem={deleteItem} setShowAddPlayerModal={setShowAddPlayerModal} db={db} appId={appId} /> : <Navigate to="/" />} />
                <Route path="/admin/attendance" element={role === 'admin' ? <AttendancePage todaySchedule={todaySchedule} pendingAttendance={pendingAttendance} savePendingAttendance={savePendingAttendance} isUpdating={isUpdating} attendanceClassFilter={attendanceClassFilter} setAttendanceClassFilter={setAttendanceClassFilter} exportMatrixAttendanceCSV={exportMatrixAttendanceCSV} uniqueTrainingClasses={uniqueTrainingClasses} studentsInSelectedAttendanceClass={studentsInSelectedAttendanceClass} attendanceLogs={attendanceLogs} togglePendingAttendance={togglePendingAttendance} /> : <Navigate to="/" />} />
                <Route path="/admin/financial" element={role === 'admin' ? <FinancialPage appId={appId} /> : <Navigate to="/" />} />
                <Route path="/admin/settings" element={role === 'admin' ? <SettingsPage systemConfig={systemConfig} setSystemConfig={setSystemConfig} importEncoding={importEncoding} setImportEncoding={setImportEncoding} externalTournaments={externalTournaments} deleteItem={deleteItem} handleSeasonReset={handleSeasonReset} setIsUpdating={setIsUpdating} db={db} appId={appId} /> : <Navigate to="/" />} />
            </Routes>
          )}

          {showAddPlayerModal && (<AddPlayerModal onClose={() => setShowAddPlayerModal(false)} db={db} appId={appId} compressImage={compressImage} />)}
          {editingStudent && (<EditPlayerModal student={editingStudent} onClose={() => setEditingStudent(null)} db={db} appId={appId} compressImage={compressImage} handleSetupStudentAuth={handleSetupStudentAuth} />)}        
        </div>
      </main>
    </div>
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
