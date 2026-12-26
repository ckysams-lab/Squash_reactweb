// src/hooks/useFirebaseData.js (Version 3.0 - Verified Claim Tenant + Route-Aware Lazy Subscriptions)
// 核心資料表登入即訂閱；非首頁資料表（如校友、獎盃、動態牆、評估、全校名冊等）僅於進入對應頁面時才啟用監聽，大幅節省手機流量與 Firestore 讀取額度。

import { useState, useEffect, useRef } from 'react';
import { db, auth } from '../firebase';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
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
    if (path.startsWith('/awards') || path.startsWith('/dashboard') || path.startsWith('/admin/parent-center')) {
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

    const [authContext, setAuthContext] = useState(null); // { appId, isAdmin } | null
    const activeUnsubsRef = useRef(new Map()); // key -> unsub

    const clearAllListeners = () => {
        activeUnsubsRef.current.forEach((unsub) => {
            try { unsub(); } catch { /* ignore */ }
        });
        activeUnsubsRef.current.clear();
    };

    // 1. 登入狀態與核心資料表訂閱（登入後立即訂閱必要集合）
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
                log('✅ Hook: Auth confirmed, binding core listeners (lazy mode enabled).');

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

                // 核心必要集合（首頁、點名、聯賽、賽程共用）
                bind('students', getCol('students'), setStudents);
                bind('competitions', query(getCol('competitions'), orderBy('date', 'desc')), setCompetitions);
                bind('league_matches', getCol('league_matches'), setLeagueMatches);
                bind('attendance_logs', getCol('attendance_logs'), setAttendanceLogs);
                bind('schedules', getCol('schedules'), setSchedules);
                bind('achievements', query(getCol('achievements'), orderBy('timestamp', 'desc')), setAchievements);
                bind('training_classes', getCol('training_classes'), setTrainingClasses);

                setAuthContext({ appId: currentAppId, isAdmin });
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

    // 2. 路由按需延遲訂閱（進入對應頁面時才開啟監聽，節省讀取配額）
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
            assessments: { ref: query(getCol('assessments'), orderBy('date', 'desc')), setter: setAssessments },
            player_journals: { ref: query(getCol('player_journals'), orderBy('createdAt', 'asc')), setter: setPlayerJournals },
            tactical_shots: { ref: getCol('tactical_shots'), setter: setTacticalShots },
            school_students: { ref: getCol('school_students'), setter: setSchoolStudents },
        };

        needed.forEach((key) => {
            if (activeUnsubsRef.current.has(key) || !lazyDefs[key]) return;
            const { ref, setter } = lazyDefs[key];
            const unsub = onSnapshot(
                ref,
                (snap) => setter(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
                (error) => console.error(`Error fetching ${key}:`, error)
            );
            activeUnsubsRef.current.set(key, unsub);
        });
    }, [authContext, pathname]);

    return {
        students, competitions, monthlyStars, leagueMatches,
        attendanceLogs, schedules,
        awards, achievements, assessments, tacticalShots,
        feedPosts, trophies, alumni, playerJournals, trainingClasses, schoolStudents
    };
};
