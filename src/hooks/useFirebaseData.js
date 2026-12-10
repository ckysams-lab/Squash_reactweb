// src/hooks/useFirebaseData.js (Version 2.1 - Verified Claim Tenant + Safe Subscriptions)

import { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { APP_ID } from '../config';
import { log } from '../utils/logger';

export const useFirebaseData = () => {
    const [students, setStudents] = useState([]);
    const [competitions, setCompetitions] = useState([]);
    const [monthlyStars, setMonthlyStars] = useState([]);
    const [leagueMatches, setLeagueMatches] = useState([]);
    const [feedPosts, setFeedPosts] = useState([]);

    const [attendanceLogs, setAttendanceLogs] = useState([]);
    const [schedules, setSchedules] = useState([]);
    const [downloadFiles, setDownloadFiles] = useState([]);
    const [galleryItems, setGalleryItems] = useState([]);
    const [awards, setAwards] = useState([]);
    const [trophies, setTrophies] = useState([]);
    const [alumni, setAlumni] = useState([]);
    const [playerJournals, setPlayerJournals] = useState([]);
    const [achievements, setAchievements] = useState([]);
    const [externalTournaments, setExternalTournaments] = useState([]);
    const [assessments, setAssessments] = useState([]);
    const [tacticalShots, setTacticalShots] = useState([]);
    const [trainingClasses, setTrainingClasses] = useState([]);
    const [schoolStudents, setSchoolStudents] = useState([]);

    useEffect(() => {
        let unsubscribes = [];
        let active = true;

        const clearSubscriptions = () => {
            unsubscribes.forEach(unsub => unsub());
            unsubscribes = [];
        };

        const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
            clearSubscriptions();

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
                log('✅ Hook: Auth confirmed, fetching data.');

                const getCollectionPath = (collectionName) =>
                    collection(db, 'artifacts', currentAppId, 'public', 'data', collectionName);

                const bindListener = (collectionRef, setFunction, name) => {
                    const unsub = onSnapshot(
                        collectionRef,
                        (snap) => {
                            setFunction(snap.docs.map(d => ({ id: d.id, ...d.data() })));
                        },
                        (error) => console.error(`Error fetching ${name}:`, error)
                    );
                    unsubscribes.push(unsub);
                };

                bindListener(getCollectionPath('students'), setStudents, 'students');
                bindListener(query(getCollectionPath('competitions'), orderBy('date', 'desc')), setCompetitions, 'competitions');
                bindListener(getCollectionPath('monthly_stars'), setMonthlyStars, 'monthlyStars');
                bindListener(getCollectionPath('league_matches'), setLeagueMatches, 'leagueMatches');
                bindListener(getCollectionPath('attendance_logs'), setAttendanceLogs, 'attendanceLogs');
                bindListener(getCollectionPath('schedules'), setSchedules, 'schedules');
                bindListener(getCollectionPath('downloadFiles'), setDownloadFiles, 'downloadFiles');
                bindListener(getCollectionPath('gallery'), setGalleryItems, 'galleryItems');
                bindListener(query(getCollectionPath('trophies'), orderBy('year', 'desc')), setTrophies, 'trophies');
                bindListener(query(getCollectionPath('alumni'), orderBy('graduationYear', 'desc')), setAlumni, 'alumni');
                bindListener(query(getCollectionPath('player_journals'), orderBy('createdAt', 'asc')), setPlayerJournals, 'playerJournals');
                bindListener(query(getCollectionPath('awards'), orderBy('date', 'desc')), setAwards, 'awards');
                bindListener(query(getCollectionPath('achievements'), orderBy('timestamp', 'desc')), setAchievements, 'achievements');
                bindListener(query(getCollectionPath('external_tournaments'), orderBy('name', 'asc')), setExternalTournaments, 'externalTournaments');
                bindListener(query(getCollectionPath('assessments'), orderBy('date', 'desc')), setAssessments, 'assessments');
                bindListener(getCollectionPath('tactical_shots'), setTacticalShots, 'tacticalShots');
                bindListener(query(getCollectionPath('feed_posts'), orderBy('timestamp', 'desc')), setFeedPosts, 'feedPosts');
                bindListener(getCollectionPath('training_classes'), setTrainingClasses, 'trainingClasses');
                if (isAdmin) {
                    bindListener(getCollectionPath('school_students'), setSchoolStudents, 'schoolStudents');
                } else {
                    setSchoolStudents([]);
                }
            } else {
                log('❌ Hook: Auth logged out, clearing ALL data.');
                setStudents([]); setCompetitions([]); setMonthlyStars([]); setLeagueMatches([]);
                setAttendanceLogs([]); setSchedules([]); setDownloadFiles([]); setGalleryItems([]);
                setAwards([]); setAchievements([]); setExternalTournaments([]); setAssessments([]); setTacticalShots([]);
                setTrophies([]); setAlumni([]); setPlayerJournals([]); setFeedPosts([]);
                setTrainingClasses([]); setSchoolStudents([]);
            }
        });

        return () => {
            active = false;
            unsubscribeAuth();
            clearSubscriptions();
        };
    }, []);

    return {
        students, competitions, monthlyStars, leagueMatches,
        attendanceLogs, schedules, downloadFiles, galleryItems,
        awards, achievements, externalTournaments, assessments, tacticalShots,
        feedPosts, trophies, alumni, playerJournals, trainingClasses, schoolStudents
    };
};
