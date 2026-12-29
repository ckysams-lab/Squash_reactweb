// src/hooks/useFirebaseData.js (Version 3.1 - Verified Claim Tenant + Route-Aware Lazy Subscriptions + Student-Scoped Private Queries)
// 核心資料表登入即訂閱；非首頁資料表按需延遲載入；學員對私隱集合（attendance_logs / assessments / player_journals）嚴格僅查詢屬於自己 studentId 的紀錄。

import { useState, useEffect, useRef, useMemo } from 'react';
import { db, auth } from '../firebase';
import { collection, onSnapshot, query, orderBy, where } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { APP_ID } from '../config';
import { log } from '../utils/logger';

/** 依目前路由決定需要啟用的延遲資料表群組 */
export function resolveLazyCollectionsForPath(pathname = '', isAdmin = false) {
    const path = String(pathname || '').toLowerCase();
    const needed = new Set();

    if (path.startsWith('/monthly-stars') || path.startsWith('/admin/monthly-stars')) {
        needed.add('monthly_stars');
    }
    if (path.startsWith('/wall-of-fame') || path.startsWith('/admin/settings')) {
        needed.add('trophies');
        needed.add('alumni');
    }
    if (path.startsWith('/feed')) {
        needed.add('feed_posts');
    }
    if (
        path.startsWith('/awards') ||
        path.startsWith('/dashboard') ||
        path.startsWith('/admin/parent-center') ||
        path.startsWith('/season-archives')
    ) {
        needed.add('awards');
    }
    if (
        path.startsWith('/assessments') ||
        path.startsWith('/dashboard') ||
        path.startsWith('/my-dashboard') ||
        path.startsWith('/admin/parent-center') ||
        path.startsWith('/admin/students') ||
        path.startsWith('/rankings')
    ) {
        needed.add('assessments');
    }
    if (path.startsWith('/my-dashboard') || path.startsWith('/admin/parent-center') || path.startsWith('/admin/students')) {
        needed.add('player_journals');
    }
    if (path.startsWith('/tactics') || path.startsWith('/my-dashboard') || path.startsWith('/admin/students')) {
        needed.add('tactical_shots');
    }
    if (isAdmin && (path.startsWith('/admin/training-classes') || path.startsWith('/admin/students'))) {
        needed.add('school_students');
    }

    return needed;
}

export const useFirebaseData = (pathname = '') => {
    const [students, setStudents] = useState([]);
    const [competitions, setCompetitions] = useState([]);
    const [monthlyStars, setMonthlyStars] = useState([]);
    const [leagueMatches, setLeagueMatches] = useState([]);
    const [feedPosts, setFeedPosts] = useState([]);

    const [attendanceLogs, setAttendanceLogs] = useState([]);
    const [schedules, setSchedules] = useState([]);
    const [awards, setAwards] = useState([]);
    const [trophies, setTrophies] = useState([]);
    const [alumni, setAlumni] = useState([]);
    const [playerJournals, setPlayerJournals] = useState([]);
    const [achievements, setAchievements] = useState([]);
    const [assessments, setAssessments] = useState([]);
    const [tacticalShots, setTacticalShots] = useState([]);
    const [trainingClasses, setTrainingClasses] = useState([]);
    const [schoolStudents, setSchoolStudents] = useState([]);

    const [authContext, setAuthContext] = useState(null); // { appId, isAdmin, email } | null
    const activeUnsubsRef = useRef(new Map()); // key -> unsub

    const clearAllListeners = () => {
        activeUnsubsRef.current.forEach((unsub) => {
            try { unsub(); } catch { /* ignore */ }
        });
        activeUnsubsRef.current.clear();
    };

    // 學員登入時從 students 對應出本人 studentId（供私隱集合嚴格只查自己紀錄）
    const myStudentId = useMemo(() => {
        if (!authContext || authContext.isAdmin || !authContext.email) return null;
        const emailLower = authContext.email.toLowerCase();
        const found = students.find((s) => String(s.authEmail || '').toLowerCase() === emailLower);
        return found?.id || null;
    }, [authContext, students]);

    // 1. 登入狀態與核心資料表訂閱
    useEffect(() => {
        let active = true;

        const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
            clearAllListeners();

            if (currentUser) {
                let currentAppId = APP_ID;
                let isAdmin = !currentUser.email?.toLowerCase().endsWith('@bcklas.squash');
                try {
                    const tokenResult = await currentUser.getIdTokenResult();
                    if (tokenResult?.claims?.tenantId) {
                        currentAppId = tokenResult.claims.tenantId;
                    }
                    if (tokenResult?.claims?.role) {
                        isAdmin = tokenResult.claims.role === 'admin';
                    }
                } catch (err) {
                    console.error('Failed to read token claims:', err);
                }

                if (!active) return;
                log('✅ Hook: Auth confirmed, binding core listeners (lazy + privacy scoped).');

                const getCol = (name) =>
                    collection(db, 'artifacts', currentAppId, 'public', 'data', name);

                const bind = (key, ref, setter) => {
                    if (activeUnsubsRef.current.has(key)) return;
                    const unsub = onSnapshot(
                        ref,
                        (snap) => setter(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
                        (error) => console.error(`Error fetching ${key}:`, error)
                    );
                    activeUnsubsRef.current.set(key, unsub);
                };

                // 核心共用集合
                bind('students', getCol('students'), setStudents);
                bind('competitions', query(getCol('competitions'), orderBy('date', 'desc')), setCompetitions);
                bind('league_matches', getCol('league_matches'), setLeagueMatches);
                bind('schedules', getCol('schedules'), setSchedules);
                bind('achievements', query(getCol('achievements'), orderBy('timestamp', 'desc')), setAchievements);
                bind('training_classes', getCol('training_classes'), setTrainingClasses);

                // 教練可直接訂閱全隊點名；學員則於下方 effect 依 myStudentId 嚴格只查自己點名
                if (isAdmin) {
                    bind('attendance_logs', getCol('attendance_logs'), setAttendanceLogs);
                }

                setAuthContext({ appId: currentAppId, isAdmin, email: currentUser.email || '' });
            } else {
                log('❌ Hook: Auth logged out, clearing ALL data.');
                setAuthContext(null);
                setStudents([]); setCompetitions([]); setMonthlyStars([]); setLeagueMatches([]);
                setAttendanceLogs([]); setSchedules([]);
                setAwards([]); setAchievements([]); setAssessments([]); setTacticalShots([]);
                setTrophies([]); setAlumni([]); setPlayerJournals([]); setFeedPosts([]);
                setTrainingClasses([]); setSchoolStudents([]);
            }
        });

        return () => {
            active = false;
            unsubscribeAuth();
            clearAllListeners();
        };
    }, []);

    // 2. 學員專屬：等 myStudentId 解析完成後，嚴格以 where('studentId', '==', myStudentId) 訂閱自己的點名紀錄
    useEffect(() => {
        if (!authContext || authContext.isAdmin || !myStudentId) return;
        const key = `attendance_logs_${myStudentId}`;
        if (activeUnsubsRef.current.has(key)) return;
        const ref = query(
            collection(db, 'artifacts', authContext.appId, 'public', 'data', 'attendance_logs'),
            where('studentId', '==', myStudentId)
        );
        const unsub = onSnapshot(
            ref,
            (snap) => setAttendanceLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
            (error) => console.error('Error fetching own attendance_logs:', error)
        );
        activeUnsubsRef.current.set(key, unsub);
    }, [authContext, myStudentId]);

    // 3. 路由按需延遲訂閱（學員對 assessments / player_journals 嚴格只查自己 studentId，免建複合索引並於前端排序）
    useEffect(() => {
        if (!authContext) return;
        const { appId: currentAppId, isAdmin } = authContext;
        const needed = resolveLazyCollectionsForPath(pathname, isAdmin);
        if (needed.size === 0) return;

        const getCol = (name) =>
            collection(db, 'artifacts', currentAppId, 'public', 'data', name);

        const lazyDefs = {
            monthly_stars: { ref: getCol('monthly_stars'), setter: setMonthlyStars },
            trophies: { ref: query(getCol('trophies'), orderBy('year', 'desc')), setter: setTrophies },
            alumni: { ref: query(getCol('alumni'), orderBy('graduationYear', 'desc')), setter: setAlumni },
            feed_posts: { ref: query(getCol('feed_posts'), orderBy('timestamp', 'desc')), setter: setFeedPosts },
            awards: { ref: query(getCol('awards'), orderBy('date', 'desc')), setter: setAwards },
            tactical_shots: { ref: getCol('tactical_shots'), setter: setTacticalShots },
            school_students: { ref: getCol('school_students'), setter: setSchoolStudents },
        };

        needed.forEach((key) => {
            if (key === 'assessments') {
                const subKey = isAdmin ? 'assessments' : myStudentId ? `assessments_${myStudentId}` : null;
                if (!subKey || activeUnsubsRef.current.has(subKey)) return;
                const ref = isAdmin
                    ? query(getCol('assessments'), orderBy('date', 'desc'))
                    : query(getCol('assessments'), where('studentId', '==', myStudentId));
                const unsub = onSnapshot(
                    ref,
                    (snap) => {
                        const rows = snap.docs
                            .map((d) => ({ id: d.id, ...d.data() }))
                            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
                        setAssessments(rows);
                    },
                    (error) => console.error('Error fetching assessments:', error)
                );
                activeUnsubsRef.current.set(subKey, unsub);
                return;
            }

            if (key === 'player_journals') {
                const subKey = isAdmin ? 'player_journals' : myStudentId ? `player_journals_${myStudentId}` : null;
                if (!subKey || activeUnsubsRef.current.has(subKey)) return;
                const ref = isAdmin
                    ? query(getCol('player_journals'), orderBy('createdAt', 'asc'))
                    : query(getCol('player_journals'), where('studentId', '==', myStudentId));
                const unsub = onSnapshot(
                    ref,
                    (snap) => {
                        const rows = snap.docs
                            .map((d) => ({ id: d.id, ...d.data() }))
                            .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
                        setPlayerJournals(rows);
                    },
                    (error) => console.error('Error fetching player_journals:', error)
                );
                activeUnsubsRef.current.set(subKey, unsub);
                return;
            }

            if (activeUnsubsRef.current.has(key) || !lazyDefs[key]) return;
            const { ref, setter } = lazyDefs[key];
            const unsub = onSnapshot(
                ref,
                (snap) => setter(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
                (error) => console.error(`Error fetching ${key}:`, error)
            );
            activeUnsubsRef.current.set(key, unsub);
        });
    }, [authContext, pathname, myStudentId]);

    return {
        students, competitions, monthlyStars, leagueMatches,
        attendanceLogs, schedules,
        awards, achievements, assessments, tacticalShots,
        feedPosts, trophies, alumni, playerJournals, trainingClasses, schoolStudents
    };
};
