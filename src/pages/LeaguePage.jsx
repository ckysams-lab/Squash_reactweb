// File: src/pages/LeaguePage.jsx
// Version 9.0: 拆分為 features/league/ 結構（子元件與純函式各自獨立、可測試）

import React, { useRef, useState, useMemo, useEffect, useCallback, lazy, Suspense } from 'react';
import { Target, Activity, Plus, Zap, PlayCircle, Trash2, Download, Loader2, Trophy, ChevronDown, Medal, X, Save, CheckCircle2, Clock, Grid, FastForward, ClipboardList, CalendarDays, Handshake, Layers } from 'lucide-react';
import { collection, doc, updateDoc, writeBatch, increment, serverTimestamp } from 'firebase/firestore';
import { useFeedback } from '../context/FeedbackContext';
import { getHkTodayStr } from '../utils/helpers';

const TournamentBracket = lazy(() => import('../components/TournamentBracket'));
const LeagueStandingsPoster = lazy(() => import('../components/LeagueStandingsPoster'));

// 拆分後的子元件與純函式（見 features/league/）
import { StandingsTable, StatusPill } from '../features/league/components/StandingsTable';
import { GroupSection } from '../features/league/components/GroupSection';
import { HeadToHeadMatrix } from '../features/league/components/HeadToHeadMatrix';
import { TournamentCommandBar } from '../features/league/components/TournamentCommandBar';
import { parseBoxIndex, buildBoxRoundRobinPayloads } from '../features/league/boxLeague';

const TeamLineupModal = lazy(() =>
  import('../features/league/components/TeamLineupModal').then((m) => ({ default: m.TeamLineupModal }))
);
const ProMatchScoreModal = lazy(() =>
  import('../features/league/components/ProMatchScoreModal').then((m) => ({ default: m.ProMatchScoreModal }))
);
const OrderOfPlayBoard = lazy(() =>
  import('../features/league/components/OrderOfPlayBoard').then((m) => ({ default: m.OrderOfPlayBoard }))
);
const InterSchoolFriendlyTab = lazy(() =>
  import('../features/friendly/components/InterSchoolFriendlyTab').then((m) => ({ default: m.InterSchoolFriendlyTab }))
);
const VenueTvBoardModal = lazy(() =>
  import('../features/league/components/VenueTvBoardModal').then((m) => ({ default: m.VenueTvBoardModal }))
);
const BoxLeagueModal = lazy(() =>
  import('../features/league/components/BoxLeagueModal').then((m) => ({ default: m.BoxLeagueModal }))
);
import { calculateMatchEloSettlement } from '../features/league/elo';
import {
  createEmptyRubbers, addMins, getEarliestCourt, getMaxTime,
  groupMatchesBy, computeTournamentStandings, buildSeedOrder, bracketSizeFor,
  buildTournamentExportCsv, autoScheduleMatches, buildTournamentWhatsAppSummary,
  printOrderOfPlaySheet, buildKnockoutSeedsFromPools,
} from '../features/league/model';

export default function LeaguePage({
  role, currentUserInfo, setShowTacticalBoard, setShowUmpirePanel,
  setActiveLeagueMatch, setShowTournamentModal, selectedTournament, 
  setSelectedTournament, tournamentList, leagueMatches, liveMatches = [], myTournamentStats,
  myUpcomingMatches, handleCheerMatch, 
  handleUpdateLeagueMatchScore, handleEditLeagueMatch, deleteItem, schoolLogo,
  students, db, appId 
}) {
  const { toast, confirmDialog, promptDialog } = useFeedback();
  const posterRef = useRef();
  const [isRenderingPoster, setIsRenderingPoster] = useState(false);
  const [isUpdatingMatch, setIsUpdatingMatch] = useState(false);
  
  const [showAddSingleMatch, setShowAddSingleMatch] = useState(false);
  const [newMatch, setNewMatch] = useState({ tournamentName: '', groupName: 'Group A', date: getHkTodayStr(), time: '16:00', player1Id: '', isExternal: false, player2Id: '', extName: '', extElo: '1000' });
  
  const [showAddDailyLeague, setShowAddDailyLeague] = useState(false);
  const [showBoxLeagueModal, setShowBoxLeagueModal] = useState(false);
  const [dailyLeaguePlayers, setDailyLeaguePlayers] = useState([]);
  const [dailyLeagueName, setDailyLeagueName] = useState('');
  const [dailyLeagueGroup, setDailyLeagueGroup] = useState('Group A');

  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [matchToOverride, setMatchToOverride] = useState(null);
  const [overrideScores, setOverrideScores] = useState({ s1: 0, s2: 0, details: '' });

  // 複用 App.jsx 的 liveMatches，避免重複開啟第二條 live_matches onSnapshot 連線
  const liveBracketMatches = liveMatches;

  const [viewMode, setViewMode] = useState('league'); // 'league' | 'bracket' | 'orderOfPlay'
  const [proScoreMatch, setProScoreMatch] = useState(null);
  const [matchSearchQuery, setMatchSearchQuery] = useState('');
  const [matchStatusFilter, setMatchStatusFilter] = useState('ALL');
  const [rrDisplayMode, setRrDisplayMode] = useState('standings'); // 'standings' | 'matrix'
  const [showBracketGenerator, setShowBracketGenerator] = useState(false);
  const [venueTvOpen, setVenueTvOpen] = useState(false);

  const [isTeamEvent, setIsTeamEvent] = useState(false);
  const [teamSize, setTeamSize] = useState(3);
  const [teams, setTeams] = useState([]); 
  const [newTeamName, setNewTeamName] = useState('');
  const [activeTeamId, setActiveTeamId] = useState(null);
  const [activeTeamMatchForLineup, setActiveTeamMatchForLineup] = useState(null); 

  const [bracketPlayers, setBracketPlayers] = useState([]);
  const [bracketEventName, setBracketEventName] = useState('2026 校慶盃'); 
  const [bracketName, setBracketName] = useState('混合組');
  const [selectedBracket, setSelectedBracket] = useState('');

  const [tournFormat, setTournFormat] = useState('knockout'); 
  const [tournPools, setTournPools] = useState(2); 

  const [bracketStartDate, setBracketStartDate] = useState(getHkTodayStr());
  const [bracketStartTime, setBracketStartTime] = useState('09:00');
  const [bracketCourts, setBracketCourts] = useState(2);
  const [bracketMatchDuration, setBracketMatchDuration] = useState(20);

  const [externalBracketPlayers, setExternalBracketPlayers] = useState([]);
  const [extPlayerName, setExtPlayerName] = useState('');

  const togglePlayerInTeam = (teamId, playerId) => {
      setTeams(prevTeams => prevTeams.map(t => {
          if (t.id === teamId) {
              const hasPlayer = t.playerIds.includes(playerId);
              return { ...t, playerIds: hasPlayer ? t.playerIds.filter(id => id !== playerId) : [...t.playerIds, playerId] };
          }
          return { ...t, playerIds: t.playerIds.filter(id => id !== playerId) };
      }));
  };

  const handleSaveTeamLineup = async (updatedMatch) => {
      try {
          const matchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', updatedMatch.id);
          await updateDoc(matchRef, {
              rubbers: updatedMatch.rubbers,
              score1: updatedMatch.score1,
              score2: updatedMatch.score2,
              status: updatedMatch.status,
              winnerId: updatedMatch.winnerId,
              updatedAt: serverTimestamp()
          });
          
          if (updatedMatch.status === 'completed' && updatedMatch.matchType?.includes('bracket')) {
             const batch = writeBatch(db);
             if (updatedMatch.nextMatchId) {
                 const nextMatchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', updatedMatch.nextMatchId);
                 const updateObj = {};
                 if (updatedMatch.nextMatchSlot === 'player1') { 
                     updateObj.player1Id = updatedMatch.winnerId; 
                     updateObj.player1Name = updatedMatch.winnerId === updatedMatch.player1Id ? updatedMatch.player1Name : updatedMatch.player2Name;
                     updateObj.team1Roster = updatedMatch.winnerId === updatedMatch.player1Id ? updatedMatch.team1Roster : updatedMatch.team2Roster;
                 } else { 
                     updateObj.player2Id = updatedMatch.winnerId; 
                     updateObj.player2Name = updatedMatch.winnerId === updatedMatch.player1Id ? updatedMatch.player1Name : updatedMatch.player2Name; 
                     updateObj.team2Roster = updatedMatch.winnerId === updatedMatch.player1Id ? updatedMatch.team1Roster : updatedMatch.team2Roster;
                 }
                 batch.update(nextMatchRef, updateObj);
             }
             if (updatedMatch.nextLoserMatchId) {
                 const nextLoserMatchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', updatedMatch.nextLoserMatchId);
                 const updateLoserObj = {};
                 const loserId = updatedMatch.winnerId === updatedMatch.player1Id ? updatedMatch.player2Id : updatedMatch.player1Id;
                 const loserName = updatedMatch.winnerId === updatedMatch.player1Id ? updatedMatch.player2Name : updatedMatch.player1Name;
                 const loserRoster = updatedMatch.winnerId === updatedMatch.player1Id ? updatedMatch.team2Roster : updatedMatch.team1Roster;
                 if (updatedMatch.nextLoserMatchSlot === 'player1') {
                     updateLoserObj.player1Id = loserId; updateLoserObj.player1Name = loserName; updateLoserObj.team1Roster = loserRoster;
                 } else {
                     updateLoserObj.player2Id = loserId; updateLoserObj.player2Name = loserName; updateLoserObj.team2Roster = loserRoster;
                 }
                 batch.update(nextLoserMatchRef, updateLoserObj);
             }
             await batch.commit();
          }
          
          setActiveTeamMatchForLineup(null);
          toast.success("團體賽排陣與賽果已儲存！");
      } catch (error) {
          console.error(error);
          toast.error("儲存失敗。");
      }
  };

  const handleAddSingleMatch = async () => {
      if (!newMatch.player1Id) return toast.warning("請選擇選手一！");
      if (newMatch.isExternal && !newMatch.extName.trim()) return toast.warning("請輸入外部選手名稱！");
      if (!newMatch.isExternal && !newMatch.player2Id) return toast.warning("請選擇選手二！");
      if (!newMatch.tournamentName?.trim()) return toast.warning("請輸入聯賽名稱！");

      setIsUpdatingMatch(true);
      try {
          const matchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
          const p1 = students.find(s => s.id === newMatch.player1Id);
          let p2Id = newMatch.player2Id;
          let p2Name = '';
          
          if (newMatch.isExternal) {
              p2Id = `ext_${Date.now()}`;
              p2Name = newMatch.extName.trim();
          } else {
              const p2 = students.find(s => s.id === newMatch.player2Id);
              p2Name = p2 ? p2.name : 'Unknown';
          }

          const matchData = {
              id: matchRef.id,
              tournamentName: newMatch.tournamentName.trim(),
              groupName: newMatch.groupName || '日常聯賽',
              matchType: newMatch.isExternal ? 'external' : 'internal',
              player1Id: newMatch.player1Id,
              player1Name: p1 ? p1.name : 'Unknown',
              player2Id: p2Id,
              player2Name: p2Name,
              extElo: newMatch.isExternal ? Number(newMatch.extElo) : null,
              status: 'scheduled',
              score1: 0,
              score2: 0,
              winnerId: null,
              date: newMatch.date,
              time: newMatch.time,
              venue: 'TBD',
              timestamp: serverTimestamp()
          };

          const batch = writeBatch(db);
          batch.set(matchRef, matchData);
          await batch.commit();

          toast.success("已成功新增一場日常聯賽單打對戰！");
          setShowAddSingleMatch(false);
          if (selectedTournament !== newMatch.tournamentName.trim()) {
              setSelectedTournament(newMatch.tournamentName.trim());
          }
      } catch (error) {
          console.error(error);
          toast.error("新增失敗，請檢查網路連線。");
      }
      setIsUpdatingMatch(false);
  };

  const handleCreateDailyLeague = async () => {
      if (dailyLeaguePlayers.length < 2) return toast.warning("至少需要選擇 2 名球員才能組成聯賽！");
      if (!dailyLeagueName.trim() || !dailyLeagueGroup.trim()) return toast.warning("請填寫完整的聯賽名稱與組別！");
      
      setIsUpdatingMatch(true);
      try {
          const batch = writeBatch(db);
          const matchesToCreate = [];
          
          for(let i=0; i<dailyLeaguePlayers.length; i++) {
              for(let j=i+1; j<dailyLeaguePlayers.length; j++) {
                  const p1Id = dailyLeaguePlayers[i];
                  const p2Id = dailyLeaguePlayers[j];
                  const p1 = students.find(s => s.id === p1Id);
                  const p2 = students.find(s => s.id === p2Id);
                  
                  const matchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
                  matchesToCreate.push({
                      ref: matchRef,
                      data: {
                          id: matchRef.id,
                          tournamentName: dailyLeagueName.trim(),
                          groupName: dailyLeagueGroup.trim(),
                          matchType: 'internal',
                          isTeamMatch: false,
                          player1Id: p1.id,
                          player1Name: p1.name,
                          player2Id: p2.id,
                          player2Name: p2.name,
                          status: 'scheduled',
                          score1: 0,
                          score2: 0,
                          winnerId: null,
                          date: 'TBD', 
                          time: 'TBD',
                          venue: 'TBD',
                          timestamp: serverTimestamp()
                      }
                  });
              }
          }
          
          const chunks = [];
          for (let i = 0; i < matchesToCreate.length; i += 400) { chunks.push(matchesToCreate.slice(i, i + 400)); }
          for (const chunk of chunks) {
              const chunkBatch = writeBatch(db);
              chunk.forEach(m => chunkBatch.set(m.ref, m.data));
              await chunkBatch.commit();
          }
          
          toast.success(`已成功建立「${dailyLeagueName}」聯賽！共為 ${dailyLeaguePlayers.length} 名選手生成了 ${matchesToCreate.length} 場對戰紀錄！`);
          setShowAddDailyLeague(false);
          setDailyLeaguePlayers([]);
          if (selectedTournament !== dailyLeagueName.trim()) {
              setSelectedTournament(dailyLeagueName.trim());
          }
      } catch (error) {
          console.error(error);
          toast.error("建立失敗，請檢查資料庫連線。");
      }
      setIsUpdatingMatch(false);
  };

  const handleCreateBoxLeague = async ({ tournamentName, boxes, promoteCount, relegateCount }) => {
      const payloads = buildBoxRoundRobinPayloads(boxes, {
          tournamentName,
          promoteCount,
          relegateCount,
      });
      if (payloads.length === 0) {
          toast.warning('至少需要 1 個包含 2 人以上的 Box 才能建立賽程！');
          return;
      }

      setIsUpdatingMatch(true);
      try {
          const docsToWrite = payloads.map((payload) => {
              const matchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
              return {
                  ref: matchRef,
                  data: {
                      ...payload,
                      id: matchRef.id,
                      timestamp: serverTimestamp(),
                  },
              };
          });

          for (let i = 0; i < docsToWrite.length; i += 400) {
              const chunkBatch = writeBatch(db);
              docsToWrite.slice(i, i + 400).forEach((m) => chunkBatch.set(m.ref, m.data));
              await chunkBatch.commit();
          }

          toast.success(`已建立「${tournamentName}」（共 ${boxes.length} 個 Box、${docsToWrite.length} 場單循環對戰）！`);
          setShowBoxLeagueModal(false);
          setSelectedTournament(tournamentName);
      } catch (err) {
          console.error('Box League creation failed:', err);
          toast.error('建立 Box League 失敗，請檢查網路連線後重試。');
      } finally {
          setIsUpdatingMatch(false);
      }
  };

  const leagueNames = useMemo(() => {
    return [...new Set(leagueMatches.filter(m => !m.matchType?.includes('tournament')).map(m => m.tournamentName).filter(Boolean))].sort();
  }, [leagueMatches]);

  const bracketNames = useMemo(() => {
    return [...new Set(leagueMatches.filter(m => m.matchType?.includes('tournament')).map(m => m.tournamentName).filter(Boolean))].sort();
  }, [leagueMatches]);

  useEffect(() => {
      if (leagueNames.length > 0 && !leagueNames.includes(selectedTournament)) {
          setSelectedTournament(leagueNames[0]);
      }
  }, [leagueNames, selectedTournament, setSelectedTournament]);

  useEffect(() => {
      if (bracketNames.length > 0 && !bracketNames.includes(selectedBracket)) {
          setSelectedBracket(bracketNames[0]);
      }
  }, [bracketNames, selectedBracket]);

  const currentLeagueMatches = useMemo(() => {
    return leagueMatches.filter(m => m.tournamentName === selectedTournament && !m.matchType?.includes('tournament'));
  }, [leagueMatches, selectedTournament]);

  const currentTournamentMatches = useMemo(() => {
    return leagueMatches.filter(m => m.tournamentName === selectedBracket && m.matchType?.includes('tournament'));
  }, [leagueMatches, selectedBracket]);

  const activeMatchesForStandings = useMemo(() => {
    return viewMode === 'league' ? currentLeagueMatches : currentTournamentMatches;
  }, [viewMode, currentLeagueMatches, currentTournamentMatches]);

  const activeScopeMatches = useMemo(() => {
    if (viewMode === 'league') return currentLeagueMatches;
    if (viewMode === 'bracket') return currentTournamentMatches;
    return currentTournamentMatches.length > 0 ? currentTournamentMatches : currentLeagueMatches;
  }, [viewMode, currentLeagueMatches, currentTournamentMatches]);

  const liveMatchIdSet = useMemo(
    () => new Set(liveBracketMatches.map((lm) => lm.leagueMatchId).filter(Boolean)),
    [liveBracketMatches]
  );

  const applyMatchFilters = useCallback(
    (list) => {
      const q = matchSearchQuery.trim().toLowerCase();
      return (list || []).filter((m) => {
        if (matchStatusFilter === 'COMPLETED' && m.status !== 'completed') return false;
        if (matchStatusFilter === 'SCHEDULED' && m.status === 'completed') return false;
        if (matchStatusFilter === 'LIVE' && !liveMatchIdSet.has(m.id)) return false;
        if (!q) return true;
        return (
          (m.player1Name || '').toLowerCase().includes(q) ||
          (m.player2Name || '').toLowerCase().includes(q) ||
          (m.groupName || '').toLowerCase().includes(q) ||
          (m.venue || '').toLowerCase().includes(q)
        );
      });
    },
    [matchSearchQuery, matchStatusFilter, liveMatchIdSet]
  );

  const filteredLeagueMatchesList = useMemo(() => applyMatchFilters(currentLeagueMatches), [applyMatchFilters, currentLeagueMatches]);
  const filteredTournamentMatchesList = useMemo(() => applyMatchFilters(currentTournamentMatches), [applyMatchFilters, currentTournamentMatches]);
  const filteredOrderOfPlayMatches = useMemo(() => applyMatchFilters(activeScopeMatches), [applyMatchFilters, activeScopeMatches]);

  const tournamentStandings = useMemo(
    () => computeTournamentStandings(activeMatchesForStandings),
    [activeMatchesForStandings]
  );

  const currentRRMatches = filteredTournamentMatchesList.filter(m => m.matchType.includes('round_robin'));
  const currentKOMatches = filteredTournamentMatchesList.filter(m => m.matchType.includes('bracket'));

  const groupedRRMatches = useMemo(() => groupMatchesBy(currentRRMatches, 'Pool A'), [currentRRMatches]);
  const groupedKOMatches = useMemo(() => groupMatchesBy(currentKOMatches, '淘汰賽'), [currentKOMatches]);
  const localGroupedLeagueMatches = useMemo(() => groupMatchesBy(filteredLeagueMatchesList, '所有比賽'), [filteredLeagueMatchesList]);

  const handleDeleteCollection = async (level, name, matchType) => {
      let confirmMsg = "";
      let matchesToDelete = [];
      
      if (level === 'tournament') {
          confirmMsg = `🚨 警告：確定要永久刪除大會「${name}」的【所有賽程與紀錄】嗎？\n資料庫空間將會被徹底釋放，此操作無法復原！`;
          matchesToDelete = leagueMatches.filter(m => m.tournamentName === name && (matchType === 'bracket' ? m.matchType?.includes('tournament') : !m.matchType?.includes('tournament')));
      } else if (level === 'group') {
          confirmMsg = `⚠️ 確定要永久刪除組別「${name}」的所有賽程與紀錄嗎？此操作無法復原！`;
          const currentTName = matchType === 'bracket' ? selectedBracket : selectedTournament;
          matchesToDelete = leagueMatches.filter(m => m.tournamentName === currentTName && m.groupName === name && (matchType === 'bracket' ? m.matchType?.includes('tournament') : !m.matchType?.includes('tournament')));
      }

      if (!(await confirmDialog({ title: '確認永久刪除', message: confirmMsg, confirmText: '永久刪除', danger: true }))) return;

      setIsUpdatingMatch(true);
      try {
          const chunks = [];
          for (let i = 0; i < matchesToDelete.length; i += 500) { chunks.push(matchesToDelete.slice(i, i + 500)); }
          for (const chunk of chunks) {
              const chunkBatch = writeBatch(db);
              chunk.forEach(m => { chunkBatch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', m.id)); });
              await chunkBatch.commit();
          }
          toast.success(`已成功刪除！釋放了 ${matchesToDelete.length} 筆賽程空間。`);
          if (level === 'tournament') {
              if (matchType === 'bracket') setSelectedBracket('');
              else setSelectedTournament('');
          }
      } catch (error) { console.error(error); toast.error("刪除失敗，請檢查網路連線。"); }
      setIsUpdatingMatch(false);
  };

  const handleGenerateTournament = async () => {
      const isTeam = isTeamEvent;
      const validParticipants = isTeam ? teams.filter(t => t.playerIds.length > 0) : bracketPlayers;
      
      if(validParticipants.length < 3) return toast.warning(`舉辦賽事至少需要 3 ${isTeam ? '支有效隊伍' : '名選手'}！`);
      if(!bracketEventName.trim()) return toast.warning("請輸入大會名稱！");
      if(!bracketName.trim()) return toast.warning("請輸入組別名稱！");

      let finalPools = tournPools;
      if (tournFormat === 'round_robin' && validParticipants.length < 4 && tournPools > 1) {
          finalPools = 1;
          toast.info("參賽名單少於 4 隊，已自動調整為「單循環 (1 組)」。");
      }

      const allAvailablePlayers = [...students, ...externalBracketPlayers];
      
      const participants = isTeam  
          ? validParticipants.map((t, index) => ({
              id: t.id, name: t.name, seed: index + 1,
              roster: t.playerIds.map(pid => allAvailablePlayers.find(s=>s.id===pid)).filter(Boolean)
            }))
          : [...bracketPlayers]
              .sort((a, b) => (allAvailablePlayers.find(s=>s.id===b)?.points || 0) - (allAvailablePlayers.find(s=>s.id===a)?.points || 0))
              .map((id, index) => ({
              id, name: allAvailablePlayers.find(s=>s.id===id)?.name || 'Unknown', seed: index + 1, roster: null
            }));

      setIsUpdatingMatch(true);
      try {
          const batch = writeBatch(db);
          
          const existingMatches = leagueMatches.filter(m => 
              m.tournamentName === bracketEventName.trim() && 
              m.matchType === (tournFormat === 'round_robin' ? (isTeam ? 'tournament_team_round_robin' : 'tournament_round_robin') : (isTeam ? 'tournament_team_bracket' : 'tournament_bracket')) &&
              (tournFormat === 'round_robin' ? true : m.groupName === bracketName.trim())
          );
          existingMatches.forEach(m => { batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', m.id)); });

          const matchesToCreate = [];
          let matchCounter = 1;
          let courtsAvailable = Array(Number(bracketCourts)).fill(bracketStartTime || "09:00");

          if (tournFormat === 'round_robin') {
              const pools = Array.from({ length: finalPools }, () => []);
              participants.forEach((p, index) => {
                  const isEvenRound = Math.floor(index / finalPools) % 2 === 0;
                  const poolIdx = isEvenRound ? index % finalPools : finalPools - 1 - (index % finalPools);
                  pools[poolIdx].push(p);
              });

              pools.forEach((pool, pIdx) => {
                  const groupName = `Pool ${String.fromCharCode(65 + pIdx)}`; 
                  for(let i=0; i<pool.length; i++) {
                      for(let j=i+1; j<pool.length; j++) {
                          const p1 = pool[i]; const p2 = pool[j];
                          const cIdx = getEarliestCourt(courtsAvailable);
                          const matchTime = courtsAvailable[cIdx];
                          const matchVenue = `Court ${cIdx + 1}`;
                          courtsAvailable[cIdx] = addMins(courtsAvailable[cIdx], Number(bracketMatchDuration));

                          const matchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
                          matchesToCreate.push({
                              ref: matchRef,
                              data: {
                                  id: matchRef.id, tournamentName: bracketEventName.trim(), groupName: groupName,
                                  matchType: isTeam ? 'tournament_team_round_robin' : 'tournament_round_robin', 
                                  isTeamMatch: isTeam, teamSize: isTeam ? teamSize : null,
                                  player1Id: p1.id, player1Name: p1.name, player1Seed: p1.seed, team1Roster: p1.roster,
                                  player2Id: p2.id, player2Name: p2.name, player2Seed: p2.seed, team2Roster: p2.roster,
                                  status: 'scheduled', score1: 0, score2: 0, winnerId: null,
                                  rubbers: isTeam ? createEmptyRubbers(teamSize) : null,
                                  date: bracketStartDate, time: matchTime, venue: matchVenue, timestamp: serverTimestamp()
                              }
                          });
                      }
                  }
              });
          } else {
              const size = bracketSizeFor(participants.length);
              const pl = buildSeedOrder(size);
              const rounds = Math.log2(size);

              const seededParticipants = pl.map(seedNum => {
                  if (seedNum <= participants.length) return participants[seedNum - 1];
                  return { id: 'BYE', name: '[輪空 BYE]', seed: null, roster: null };
              });

              let currentRoundNodes = [];
              let r = rounds;

              for(let i=0; i<size/2; i++){
                  const p1 = seededParticipants[i*2]; const p2 = seededParticipants[i*2 + 1];
                  const isBye = p2.id === 'BYE' || p1.id === 'BYE';
                  const winnerId = isBye ? (p1.id !== 'BYE' ? p1.id : p2.id) : null;
                  
                  let matchTime = 'N/A'; let matchVenue = '';
                  if (!isBye) {
                      const cIdx = getEarliestCourt(courtsAvailable); matchTime = courtsAvailable[cIdx]; matchVenue = `Court ${cIdx + 1}`;
                      courtsAvailable[cIdx] = addMins(courtsAvailable[cIdx], Number(bracketMatchDuration));
                  }

                  const matchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
                  const matchObj = {
                      id: matchRef.id, tournamentName: bracketEventName.trim(), groupName: bracketName.trim(), 
                      matchType: isTeam ? 'tournament_team_bracket' : 'tournament_bracket', isTeamMatch: isTeam, teamSize: isTeam ? teamSize : null,
                      bracketRound: r, bracketMatchNumber: matchCounter++,
                      player1Id: p1.id, player1Name: p1.name, player1Seed: p1.seed, team1Roster: p1.roster,
                      player2Id: p2.id, player2Name: p2.name, player2Seed: p2.seed, team2Roster: p2.roster,
                      status: isBye ? 'completed' : 'scheduled', score1: isBye ? 3 : 0, score2: 0, winnerId,
                      rubbers: isTeam && !isBye ? createEmptyRubbers(teamSize) : null,
                      date: bracketStartDate, time: matchTime, venue: matchVenue, timestamp: serverTimestamp()
                  };
                  currentRoundNodes.push(matchObj); matchesToCreate.push({ ref: matchRef, data: matchObj });
              }

              let currentRoundStartTime = getMaxTime(courtsAvailable);
              let previousRoundNodes = currentRoundNodes;

              for(r = rounds - 1; r >= 1; r--) {
                  let nextRoundNodes = [];
                  courtsAvailable = Array(Number(bracketCourts)).fill(currentRoundStartTime);

                  for(let i=0; i<previousRoundNodes.length; i+=2) {
                      const m1 = previousRoundNodes[i]; const m2 = previousRoundNodes[i+1];
                      const matchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
                      
                      const cIdx = getEarliestCourt(courtsAvailable); const matchTime = courtsAvailable[cIdx]; const matchVenue = `Court ${cIdx + 1}`;
                      courtsAvailable[cIdx] = addMins(courtsAvailable[cIdx], Number(bracketMatchDuration));

                      const matchObj = {
                          id: matchRef.id, tournamentName: bracketEventName.trim(), groupName: bracketName.trim(), 
                          matchType: isTeam ? 'tournament_team_bracket' : 'tournament_bracket', isTeamMatch: isTeam, teamSize: isTeam ? teamSize : null,
                          bracketRound: r, isFinal: r === 1, bracketMatchNumber: matchCounter++,
                          player1Id: m1.winnerId, player1Name: m1.winnerId ? (m1.winnerId===m1.player1Id ? m1.player1Name : m1.player2Name) : null, team1Roster: m1.winnerId ? (m1.winnerId===m1.player1Id ? m1.team1Roster : m1.team2Roster) : null,
                          player2Id: m2.winnerId, player2Name: m2.winnerId ? (m2.winnerId===m2.player1Id ? m1.player1Name : m2.player2Name) : null, team2Roster: m2.winnerId ? (m2.winnerId===m2.player1Id ? m2.team1Roster : m2.team2Roster) : null,
                          status: 'scheduled', score1: 0, score2: 0, winnerId: null,
                          rubbers: isTeam ? createEmptyRubbers(teamSize) : null,
                          date: bracketStartDate, time: matchTime, venue: matchVenue, timestamp: serverTimestamp()
                      };
                      m1.nextMatchId = matchObj.id; m1.nextMatchSlot = 'player1'; m2.nextMatchId = matchObj.id; m2.nextMatchSlot = 'player2';
                      nextRoundNodes.push(matchObj); matchesToCreate.push({ ref: matchRef, data: matchObj });

                      if (r === 1) {
                          const bIdx = getEarliestCourt(courtsAvailable); const bronzeTime = courtsAvailable[bIdx]; const bronzeVenue = `Court ${bIdx + 1}`;
                          courtsAvailable[bIdx] = addMins(courtsAvailable[bIdx], Number(bracketMatchDuration));
                          const bronzeMatchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
                          const bronzeMatchObj = {
                              id: bronzeMatchRef.id, tournamentName: bracketEventName.trim(), groupName: bracketName.trim(), matchType: isTeam ? 'tournament_team_bracket' : 'tournament_bracket',
                              bracketRound: 1, isBronzeFinal: true, bracketMatchNumber: matchCounter++, isTeamMatch: isTeam, teamSize: isTeam ? teamSize : null,
                              player1Id: null, player1Name: null, player1Seed: null, player2Id: null, player2Name: null, player2Seed: null,
                              status: 'scheduled', score1: 0, score2: 0, winnerId: null, rubbers: isTeam ? createEmptyRubbers(teamSize) : null,
                              date: bracketStartDate, time: bronzeTime, venue: bronzeVenue, timestamp: serverTimestamp()
                          };
                          m1.nextLoserMatchId = bronzeMatchRef.id; m1.nextLoserMatchSlot = 'player1'; m2.nextLoserMatchId = bronzeMatchRef.id; m2.nextLoserMatchSlot = 'player2';
                          matchesToCreate.push({ ref: bronzeMatchRef, data: bronzeMatchObj });
                      }
                  }
                  currentRoundStartTime = getMaxTime(courtsAvailable);
                  previousRoundNodes = nextRoundNodes; 
              }
          }

          matchesToCreate.forEach(m => { batch.set(m.ref, m.data); });
          await batch.commit();
          toast.success(`大會「${bracketEventName}」生成成功！`);
          setShowBracketGenerator(false);
          setSelectedBracket(bracketEventName.trim()); 
          setViewMode('bracket'); 
      } catch (e) { console.error(e); toast.error("生成失敗，請檢查網路連線。"); }
      setIsUpdatingMatch(false);
  };

  const handleAdvanceToKnockout = async () => {
      if (!(await confirmDialog({
          title: '結算小組賽並生成淘汰賽',
          message: `確定要結束小組賽階段，並將各組【前 2 名】晉級至淘汰賽嗎？\n（這將自動為 ${selectedBracket} 產生淘汰賽籤表）`,
          confirmText: '生成淘汰賽',
      }))) return;

      const sampleMatch = Object.values(groupedRRMatches)[0]?.[0];
      const isTeam = sampleMatch?.isTeamMatch || false;
      const currentTeamSize = sampleMatch?.teamSize || null;

      let advancingPlayers = [];
      const poolNames = Object.keys(groupedRRMatches).sort();
      
      poolNames.forEach(pool => {
          const standings = tournamentStandings[pool] || [];
          if (standings[0]) advancingPlayers.push({ ...standings[0], pool, seed: 1 });
          if (standings[1]) advancingPlayers.push({ ...standings[1], pool, seed: 2 });
      });

      if (advancingPlayers.length < 2) return toast.warning("晉級人數不足，無法產生淘汰賽！");

      const size = bracketSizeFor(advancingPlayers.length);

      while(advancingPlayers.length < size) {
          advancingPlayers.push({ id: 'BYE', name: '[輪空 BYE]', seed: null });
      }

      const rank1s = advancingPlayers.filter(p => p.seed === 1);
      const rank2s = advancingPlayers.filter(p => p.seed === 2);
      const byes = advancingPlayers.filter(p => p.id === 'BYE');

      let seededPlayers = [];
      for (let i = 0; i < size / 2; i++) {
          seededPlayers.push(rank1s[i] || byes.pop());
          seededPlayers.push(rank2s[rank2s.length - 1 - i] || byes.pop());
      }

      setIsUpdatingMatch(true);
      try {
          const batch = writeBatch(db);
          
          const oldKOs = leagueMatches.filter(m => m.tournamentName === selectedBracket && m.groupName === '淘汰賽 (Knockout Stage)' && m.matchType?.includes('bracket'));
          oldKOs.forEach(m => batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', m.id)));

          const matchesToCreate = [];
          let matchCounter = 1;
          let currentRoundPlayers = seededPlayers;
          let currentRoundNodes = [];
          let rounds = Math.log2(size);
          let r = rounds;
          let courtsAvailable = Array(2).fill("14:00"); 

          const getRoster = (pid) => {
              if (pid === 'BYE') return null;
              for (const pool of Object.values(groupedRRMatches)) {
                  for (const match of pool) {
                      if (match.player1Id === pid) return match.team1Roster;
                      if (match.player2Id === pid) return match.team2Roster;
                  }
              }
              return null;
          };

          for(let i=0; i<size/2; i++){
              const p1 = currentRoundPlayers[i*2];
              const p2 = currentRoundPlayers[i*2 + 1];
              const isBye = p2?.id === 'BYE' || p1?.id === 'BYE';
              const winnerId = isBye ? (p1?.id !== 'BYE' ? p1?.id : p2?.id) : null;

              const cIdx = getEarliestCourt(courtsAvailable);
              const matchTime = courtsAvailable[cIdx];
              const matchVenue = `Court ${cIdx + 1}`;
              if(!isBye) courtsAvailable[cIdx] = addMins(courtsAvailable[cIdx], 20);

              const matchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
              const matchObj = {
                  id: matchRef.id,
                  tournamentName: selectedBracket,
                  groupName: '淘汰賽 (Knockout Stage)',
                  matchType: isTeam ? 'tournament_team_bracket' : 'tournament_bracket',
                  isTeamMatch: isTeam, teamSize: currentTeamSize,
                  bracketRound: r, 
                  bracketMatchNumber: matchCounter++,
                  player1Id: p1?.id, player1Name: p1?.name, player1Seed: p1?.pool ? `${p1.pool.slice(-1)}1` : null, team1Roster: getRoster(p1?.id),
                  player2Id: p2?.id, player2Name: p2?.name, player2Seed: p2?.pool ? `${p2.pool.slice(-1)}2` : null, team2Roster: getRoster(p2?.id),
                  status: isBye ? 'completed' : 'scheduled',
                  score1: isBye ? 3 : 0, score2: 0,
                  winnerId,
                  rubbers: isTeam && !isBye ? createEmptyRubbers(currentTeamSize) : null,
                  date: getHkTodayStr(),
                  time: matchTime, venue: matchVenue, timestamp: serverTimestamp()
              };
              currentRoundNodes.push(matchObj);
              matchesToCreate.push({ ref: matchRef, data: matchObj });
          }

          let currentRoundStartTime = getMaxTime(courtsAvailable);
          let previousRoundNodes = currentRoundNodes;

          for(r = rounds - 1; r >= 1; r--) {
              let nextRoundNodes = [];
              courtsAvailable = Array(2).fill(currentRoundStartTime);

              for(let i=0; i<previousRoundNodes.length; i+=2) {
                  const m1 = previousRoundNodes[i]; const m2 = previousRoundNodes[i+1];
                  const matchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
                  
                  const p1Id = m1.winnerId || null; const p1Name = p1Id ? (m1.winnerId === m1.player1Id ? m1.player1Name : m1.player2Name) : null; const p1Roster = p1Id ? (m1.winnerId === m1.player1Id ? m1.team1Roster : m1.team2Roster) : null;
                  const p2Id = m2.winnerId || null; const p2Name = p2Id ? (m2.winnerId === m2.player1Id ? m2.player1Name : m2.player2Name) : null; const p2Roster = p2Id ? (m2.winnerId === m2.player1Id ? m2.team1Roster : m2.team2Roster) : null;

                  const cIdx = getEarliestCourt(courtsAvailable); const matchTime = courtsAvailable[cIdx]; const matchVenue = `Court ${cIdx + 1}`;
                  courtsAvailable[cIdx] = addMins(courtsAvailable[cIdx], 20);

                  const matchObj = {
                      id: matchRef.id, tournamentName: selectedBracket, groupName: '淘汰賽 (Knockout Stage)', 
                      matchType: isTeam ? 'tournament_team_bracket' : 'tournament_bracket', isTeamMatch: isTeam, teamSize: currentTeamSize,
                      bracketRound: r, isFinal: r === 1, bracketMatchNumber: matchCounter++,
                      player1Id: p1Id, player1Name: p1Name, player1Seed: null, team1Roster: p1Roster,
                      player2Id: p2Id, player2Name: p2Name, player2Seed: null, team2Roster: p2Roster,
                      status: 'scheduled', score1: 0, score2: 0, winnerId: null,
                      rubbers: isTeam ? createEmptyRubbers(currentTeamSize) : null,
                      date: getHkTodayStr(), time: matchTime, venue: matchVenue, timestamp: serverTimestamp()
                  };
                  
                  m1.nextMatchId = matchObj.id; m1.nextMatchSlot = 'player1';
                  m2.nextMatchId = matchObj.id; m2.nextMatchSlot = 'player2';

                  nextRoundNodes.push(matchObj); matchesToCreate.push({ ref: matchRef, data: matchObj });

                  if (r === 1) {
                      const bIdx = getEarliestCourt(courtsAvailable); const bronzeTime = courtsAvailable[bIdx]; const bronzeVenue = `Court ${bIdx + 1}`;
                      const bronzeMatchRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches'));
                      const bronzeMatchObj = {
                          id: bronzeMatchRef.id, tournamentName: selectedBracket, groupName: '淘汰賽 (Knockout Stage)', 
                          matchType: isTeam ? 'tournament_team_bracket' : 'tournament_bracket', isTeamMatch: isTeam, teamSize: currentTeamSize,
                          bracketRound: 1, isBronzeFinal: true, bracketMatchNumber: matchCounter++,
                          player1Id: null, player1Name: null, player2Id: null, player2Name: null,
                          status: 'scheduled', score1: 0, score2: 0, winnerId: null,
                          rubbers: isTeam ? createEmptyRubbers(currentTeamSize) : null,
                          date: getHkTodayStr(), time: bronzeTime, venue: bronzeVenue, timestamp: serverTimestamp()
                      };
                      m1.nextLoserMatchId = bronzeMatchRef.id; m1.nextLoserMatchSlot = 'player1'; m2.nextLoserMatchId = bronzeMatchRef.id; m2.nextLoserMatchSlot = 'player2';
                      matchesToCreate.push({ ref: bronzeMatchRef, data: bronzeMatchObj });
                  }
              }
              currentRoundStartTime = getMaxTime(courtsAvailable);
              previousRoundNodes = nextRoundNodes;
          }

          matchesToCreate.forEach(m => { batch.set(m.ref, m.data); });
          await batch.commit();
          toast.success("已成功根據小組賽成績，生成最終的晉級淘汰賽籤表！");
      } catch (e) { console.error(e); toast.error("生成淘汰賽失敗。"); }
      setIsUpdatingMatch(false);
  };

  const handleScoreUpdateIntercept = useCallback((match) => {
    if (!match) return;
    if (match.isTeamMatch) {
      setActiveTeamMatchForLineup(match);
      return;
    }
    setProScoreMatch(match);
  }, []);

  const handleProScoreSubmit = async ({
    match,
    score1,
    score2,
    totalPoints1,
    totalPoints2,
    gameScoresStr,
    winnerId,
    winnerName,
    winnerSeed,
    loserId,
    loserName,
    loserSeed,
    walkover,
  }) => {
    setIsUpdatingMatch(true);
    try {
      const batch = writeBatch(db);
      const matchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', match.id);
      const wasAlreadyCompleted = match.status === 'completed';

      batch.update(matchRef, {
        score1,
        score2,
        totalPoints1,
        totalPoints2,
        gameScoresStr,
        winnerId,
        walkover: Boolean(walkover),
        status: 'completed',
        updatedAt: serverTimestamp(),
      });

      // 1. 淘汰賽自動晉級下一輪 + 敗方進季軍戰
      if (match.matchType?.includes('bracket')) {
        if (match.nextMatchId) {
          const nextMatchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', match.nextMatchId);
          const updateObj =
            match.nextMatchSlot === 'player1'
              ? { player1Id: winnerId, player1Name: winnerName, player1Seed: winnerSeed ?? null }
              : { player2Id: winnerId, player2Name: winnerName, player2Seed: winnerSeed ?? null };
          batch.update(nextMatchRef, updateObj);
        }
        if (match.nextLoserMatchId) {
          const nextLoserMatchRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', match.nextLoserMatchId);
          const updateLoserObj =
            match.nextLoserMatchSlot === 'player1'
              ? { player1Id: loserId, player1Name: loserName, player1Seed: loserSeed ?? null }
              : { player2Id: loserId, player2Name: loserName, player2Seed: loserSeed ?? null };
          batch.update(nextLoserMatchRef, updateLoserObj);
        }
      }

      // 2. 首次完賽時統一使用標準壁球 Elo 結算（循環賽 / 日常聯賽 / 淘汰賽一致套用；重複修改不重複扣加分）
      let eloNote = '';
      if (!wasAlreadyCompleted) {
        const settlement = calculateMatchEloSettlement({
          match,
          totalP1: totalPoints1 || score1 * 11,
          totalP2: totalPoints2 || score2 * 11,
          score1,
          score2,
          students,
          achievements: [],
        });
        if (!settlement.bothExternal) {
          if (settlement.winner) {
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'students', settlement.winner.id), {
              points: increment(settlement.winnerDelta),
              lastUpdated: serverTimestamp(),
            });
          }
          if (settlement.loser) {
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'students', settlement.loser.id), {
              points: increment(settlement.loserDelta),
              lastUpdated: serverTimestamp(),
            });
          }
          const loserPart = settlement.loser
            ? ` / ${settlement.loser.name} ${settlement.loserDelta}`
            : '';
          eloNote = `（Elo 結算：${winnerName} +${settlement.winnerDelta}${loserPart}）`;
        }
      }

      await batch.commit();
      toast.success(`賽果已儲存：${match.player1Name} ${score1}-${score2} ${match.player2Name}${eloNote}`);
      setProScoreMatch(null);
    } catch (e) {
      console.error('Pro score submit failed:', e);
      toast.error('儲存賽果失敗，請檢查網絡連線。');
    } finally {
      setIsUpdatingMatch(false);
    }
  };

  const handleExportTournamentCsv = useCallback(() => {
    const tName = viewMode === 'league' ? selectedTournament : (selectedBracket || selectedTournament);
    if (!activeScopeMatches || activeScopeMatches.length === 0) {
      toast.info('目前沒有可匯出的賽程資料。');
      return;
    }
    const csv = buildTournamentExportCsv(tName || '壁球聯賽', activeScopeMatches);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tName || '壁球賽事'}_賽果總表_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('完整賽果總表 CSV 已下載！');
  }, [viewMode, selectedTournament, selectedBracket, activeScopeMatches, toast]);

  const handleCopyWhatsAppSummary = useCallback(async () => {
    const tName = viewMode === 'league' ? selectedTournament : (selectedBracket || selectedTournament);
    if (!activeScopeMatches || activeScopeMatches.length === 0) {
      toast.info('目前沒有可複製的賽程資料。');
      return;
    }
    const standings = computeTournamentStandings(activeScopeMatches);
    const text = buildTournamentWhatsAppSummary(tName || '壁球聯賽', activeScopeMatches, standings);
    try {
      await navigator.clipboard.writeText(text);
      toast.success('已複製即時賽況戰報與積分榜，可直接貼到 WhatsApp！');
    } catch {
      toast.error('瀏覽器無法自動複製，請確認權限後重試。');
    }
  }, [viewMode, selectedTournament, selectedBracket, activeScopeMatches, toast]);

  const handlePrintOrderOfPlay = useCallback(() => {
    const tName = viewMode === 'league' ? selectedTournament : (selectedBracket || selectedTournament);
    if (!activeScopeMatches || activeScopeMatches.length === 0) {
      toast.info('目前沒有可列印的賽程資料。');
      return;
    }
    const ok = printOrderOfPlaySheet(tName || '壁球聯賽', activeScopeMatches);
    if (!ok) {
      toast.warning('瀏覽器封鎖了列印視窗，請允許彈出視窗後再試。');
    }
  }, [viewMode, selectedTournament, selectedBracket, activeScopeMatches, toast]);

  const handleAutoScheduleMatches = useCallback(async (opts) => {
    if (!db || !appId || !activeScopeMatches || activeScopeMatches.length === 0) return;
    const updates = autoScheduleMatches(activeScopeMatches, opts);
    if (updates.length === 0) {
      toast.info('目前沒有待賽場次需要自動排場。');
      return;
    }
    setIsUpdatingMatch(true);
    try {
      const batch = writeBatch(db);
      updates.forEach((u) => {
        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', u.id);
        batch.update(ref, {
          date: u.date,
          time: u.time,
          venue: u.venue,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      toast.success(`已完成 ${updates.length} 場無衝突自動排場（共 ${opts.numCourts} 座球場）！`);
    } catch (err) {
      console.error('Auto schedule failed:', err);
      toast.error('自動排場儲存失敗，請檢查網絡連線。');
    } finally {
      setIsUpdatingMatch(false);
    }
  }, [db, appId, activeScopeMatches, toast]);

  // 現場選手報到檢錄切換（p1CheckedIn / p2CheckedIn）
  const handleToggleMatchCheckIn = useCallback(async (match, slot) => {
    if (!db || !appId || !match?.id) return;
    const field = slot === 'player1' ? 'p1CheckedIn' : 'p2CheckedIn';
    const nextVal = !match[field];
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', match.id), {
        [field]: nextVal,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('Check-in toggle failed:', err);
      toast.error('更新報到狀態失敗。');
    }
  }, [db, appId, toast]);

  // WSF 小組前 2 名一鍵交叉晉級淘汰賽籤表
  const handleAdvancePoolsToKnockout = useCallback(async () => {
    if (!db || !appId || !activeScopeMatches || activeScopeMatches.length === 0) return;
    const standings = computeTournamentStandings(activeScopeMatches);
    const qualifiers = buildKnockoutSeedsFromPools(standings, 2);
    if (qualifiers.length < 2) {
      toast.warning('至少需要 2 位已完賽的小組晉級選手才能建立淘汰賽籤表！');
      return;
    }

    const baseName = selectedTournament || selectedBracket || '壁球聯賽';
    const koName = `${baseName} — 決賽淘汰賽`;
    const ok = await confirmDialog({
      title: '小組前 2 名一鍵晉級淘汰賽',
      message: `將依 WSF 交叉種子規則把 ${qualifiers.map((q, i) => `#${i + 1} ${q.name}`).join('、')} 送入「${koName}」，確定建立？`,
      confirmText: '立即生成淘汰賽',
    });
    if (!ok) return;

    setIsUpdatingMatch(true);
    try {
      const size = bracketSizeFor(qualifiers.length);
      const seedOrder = buildSeedOrder(size);
      const totalRounds = Math.log2(size);
      const roundsIds = [];
      for (let r = 1; r <= totalRounds; r += 1) {
        const count = size / Math.pow(2, r);
        roundsIds.push(Array.from({ length: count }, () => doc(collection(db, 'artifacts', appId, 'public', 'data', 'league_matches')).id));
      }

      const today = getHkTodayStr();
      const batch = writeBatch(db);
      for (let r = 1; r <= totalRounds; r += 1) {
        const ids = roundsIds[r - 1];
        const roundLabel =
          r === totalRounds ? '冠軍決賽 (Final)' : r === totalRounds - 1 ? '四強準決賽 (SF)' : r === totalRounds - 2 ? '八強賽 (QF)' : `第 ${r} 輪`;

        ids.forEach((mId, idx) => {
          const nextMatchId = r < totalRounds ? roundsIds[r][Math.floor(idx / 2)] : null;
          const nextMatchSlot = r < totalRounds ? (idx % 2 === 0 ? 'player1' : 'player2') : null;

          let p1 = null;
          let p2 = null;
          let p1Seed = null;
          let p2Seed = null;
          if (r === 1) {
            const s1 = seedOrder[idx * 2];
            const s2 = seedOrder[idx * 2 + 1];
            p1 = qualifiers[s1 - 1] || { id: 'BYE', name: '輪空 (BYE)' };
            p2 = qualifiers[s2 - 1] || { id: 'BYE', name: '輪空 (BYE)' };
            p1Seed = p1.id !== 'BYE' ? s1 : null;
            p2Seed = p2.id !== 'BYE' ? s2 : null;
          }

          const isBye = r === 1 && (p1?.id === 'BYE' || p2?.id === 'BYE');
          const byeWinner = isBye ? (p1?.id !== 'BYE' ? p1 : p2) : null;

          batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', mId), {
            tournamentName: koName,
            groupName: roundLabel,
            matchType: 'bracket',
            round: r,
            bracketMatchNumber: idx + 1,
            date: today,
            time: addMins('14:00', idx * 25),
            venue: `Court ${(idx % 2) + 1}`,
            player1Id: p1?.id || '',
            player1Name: p1?.name || '待定',
            player1Seed: p1Seed,
            player2Id: p2?.id || '',
            player2Name: p2?.name || '待定',
            player2Seed: p2Seed,
            score1: isBye && byeWinner?.id === p1?.id ? 3 : 0,
            score2: isBye && byeWinner?.id === p2?.id ? 3 : 0,
            status: isBye ? 'completed' : 'scheduled',
            winnerId: byeWinner?.id || null,
            nextMatchId,
            nextMatchSlot,
            cheers: [],
            createdAt: serverTimestamp(),
          });

          if (isBye && byeWinner && nextMatchId) {
            const nextRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', nextMatchId);
            batch.set(
              nextRef,
              nextMatchSlot === 'player1'
                ? { player1Id: byeWinner.id, player1Name: byeWinner.name, player1Seed: p1Seed || p2Seed }
                : { player2Id: byeWinner.id, player2Name: byeWinner.name, player2Seed: p1Seed || p2Seed },
              { merge: true }
            );
          }
        });
      }

      await batch.commit();
      setSelectedBracket(koName);
      setViewMode('bracket');
      toast.success(`已成功生成「${koName}」淘汰賽籤表！`);
    } catch (err) {
      console.error('Advance pools to knockout failed:', err);
      toast.error('生成淘汰賽籤表失敗，請檢查網絡連線。');
    } finally {
      setIsUpdatingMatch(false);
    }
  }, [db, appId, activeScopeMatches, selectedTournament, selectedBracket, confirmDialog, toast]);

  const openScoreOverrideModal = (match) => {
      if (!match) return;
      setMatchToOverride(match);
      setOverrideScores({
          s1: Number(match.score1) || 0,
          s2: Number(match.score2) || 0,
          details: match.gameScoresStr || '',
      });
      setOverrideModalOpen(true);
  };

  const handleConfirmOverride = async (e) => {
      if (e) e.preventDefault();
      if (!matchToOverride) return;
      const s1 = parseInt(overrideScores.s1, 10);
      const s2 = parseInt(overrideScores.s2, 10);
      if (Number.isNaN(s1) || Number.isNaN(s2) || s1 < 0 || s2 < 0 || s1 === s2) {
          toast.warning('請輸入有效的非負整數比分，且雙方不可平手。');
          return;
      }
      const winnerId = s1 > s2 ? matchToOverride.player1Id : matchToOverride.player2Id;
      setIsUpdatingMatch(true);
      try {
          await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', matchToOverride.id), {
              score1: s1,
              score2: s2,
              winnerId,
              gameScoresStr: overrideScores.details.trim(),
              status: 'completed',
              updatedAt: serverTimestamp(),
          });
          toast.success('賽果已覆蓋更新！');
          setOverrideModalOpen(false);
          setMatchToOverride(null);
      } catch (err) {
          console.error('Override score failed:', err);
          toast.error('覆蓋比分失敗，請檢查網絡連線。');
      } finally {
          setIsUpdatingMatch(false);
      }
  };

  const studentById = useMemo(() => new Map((students || []).map((s) => [s.id, s])), [students]);

  const posterStandings = useMemo(() => {
      if (!selectedTournament) return [];
      return Object.values(tournamentStandings || {})
          .flat()
          .map((p) => ({ ...p, class: studentById.get(p.id)?.class || p.class || 'EXT' }))
          .sort((a, b) => (b.leaguePoints - a.leaguePoints) || (b.pointsDiff - a.pointsDiff) || (b.pointsFor - a.pointsFor));
  }, [selectedTournament, tournamentStandings, studentById]);

  const handleDownloadPoster = useCallback(async () => {
      if (isRenderingPoster) return;
      if (!selectedTournament) {
          toast.warning('請先選擇一個聯賽。');
          return;
      }
      setIsRenderingPoster(true);
      try {
          const [{ toPng }] = await Promise.all([
              import('html-to-image'),
              import('../components/LeagueStandingsPoster'),
          ]);
          // 等待按需掛載的離屏海報完成 DOM 佈局
          let attempts = 0;
          while (!posterRef.current && attempts < 25) {
              await new Promise((r) => setTimeout(r, 40));
              attempts += 1;
          }
          await new Promise((r) => setTimeout(r, 60));
          if (!posterRef.current) {
              throw new Error('Poster container failed to mount');
          }
          const dataUrl = await toPng(posterRef.current, {
              pixelRatio: 2,
              backgroundColor: '#ffffff',
              cacheBust: true,
          });
          const link = document.createElement('a');
          link.download = `${selectedTournament}_積分榜海報_${new Date().toISOString().split('T')[0]}.png`;
          link.href = dataUrl;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          toast.success('聯賽積分榜海報已下載！');
      } catch (err) {
          console.error('Poster export failed:', err);
          toast.error('海報匯出失敗，請稍後再試。');
      } finally {
          setIsRenderingPoster(false);
      }
  }, [selectedTournament, isRenderingPoster, toast]);

  return (
    <div className="space-y-0 animate-in fade-in duration-300 relative">
      {/* 兩層式商業級聯賽頂欄：上層模式導覽 + 全域工具；下層賽事選擇 + 情境操作 */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(11,27,58,0.04)] overflow-hidden mb-6">
        <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
             <div className="w-10 h-10 bg-slate-100 text-[#0B1B3A] border border-slate-200/80 rounded-xl flex items-center justify-center shrink-0 mt-0.5"><Medal size={18}/></div>
             <div>
               <h3 className="text-xl sm:text-2xl font-bold text-[#0B1B3A] tracking-tight">專業賽事與聯賽中心</h3>
               <p className="text-slate-500 text-xs sm:text-sm mt-0.5 font-normal">積分榜、升降級 Box League、淘汰賽籤表、球場排程與校際友誼賽</p>
             </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70 flex-wrap gap-0.5">
                <button type="button" onClick={() => setViewMode('league')} className={`min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-lg transition-colors ${viewMode === 'league' ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium hover:text-slate-800'}`}>
                    日常聯賽榜
                </button>
                <button type="button" onClick={() => setViewMode('bracket')} className={`min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-lg transition-colors flex items-center gap-1.5 ${viewMode === 'bracket' ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium hover:text-slate-800'}`}>
                    <Trophy size={13}/> 大賽管理
                </button>
                <button type="button" onClick={() => setViewMode('orderOfPlay')} className={`min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-lg transition-colors flex items-center gap-1.5 ${viewMode === 'orderOfPlay' ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium hover:text-slate-800'}`}>
                    <CalendarDays size={13}/> 球場時間表
                </button>
                <button type="button" onClick={() => setViewMode('friendly')} className={`min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-lg transition-colors flex items-center gap-1.5 ${viewMode === 'friendly' ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium hover:text-slate-800'}`}>
                    <Handshake size={13}/> 校際友誼賽
                </button>
            </div>

            {role === 'admin' && (
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => setShowTacticalBoard(true)} className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200/90 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 hover:text-[#0B1B3A] transition-colors">
                  <Target size={13} /> 戰術板
                </button>
                <button type="button" onClick={() => setShowUmpirePanel(true)} className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-semibold hover:bg-rose-700 transition-colors">
                  <Activity size={13} /> 裁判轉播台
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 下層情境工具列：目前賽事切換與建立操作 */}
        {viewMode !== 'friendly' && (
          <div className="px-5 sm:px-6 py-3.5 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:flex-none">
                {viewMode === 'league' ? (
                    <select value={selectedTournament} onChange={e => setSelectedTournament(e.target.value)} className="w-full sm:w-auto appearance-none bg-white border border-slate-200/90 rounded-xl pl-3.5 pr-9 py-2 text-xs sm:text-sm font-semibold text-[#0B1B3A] outline-none cursor-pointer hover:border-slate-300 focus:border-[#0B1B3A] transition-colors min-w-[220px]">
                      {leagueNames.length === 0 ? <option value="">暫無聯賽</option> : leagueNames.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                ) : (
                    <select value={selectedBracket} onChange={e => setSelectedBracket(e.target.value)} className="w-full sm:w-auto appearance-none bg-white border border-slate-200/90 rounded-xl pl-3.5 pr-9 py-2 text-xs sm:text-sm font-semibold text-[#0B1B3A] outline-none cursor-pointer hover:border-slate-300 focus:border-[#0B1B3A] transition-colors min-w-[220px]">
                      {bracketNames.length === 0 ? <option value="">暫無大賽</option> : bracketNames.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                )}
                <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400" />
              </div>

              {role === 'admin' && (viewMode === 'league' ? selectedTournament : selectedBracket) && (
                <button
                  type="button"
                  onClick={() => handleDeleteCollection('tournament', viewMode === 'league' ? selectedTournament : selectedBracket, viewMode)}
                  className="p-2 bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 rounded-xl transition-colors"
                  title="刪除整個聯賽或大會"
                  aria-label="刪除整個聯賽或大會"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>

            {role === 'admin' && (
              <div className="flex flex-wrap items-center gap-2">
                {viewMode === 'league' && (
                  <>
                    {selectedTournament && Object.keys(tournamentStandings).length > 0 && (
                        <button
                            type="button"
                            onClick={handleDownloadPoster}
                            disabled={isRenderingPoster}
                            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors disabled:opacity-50"
                            title="下載積分榜海報"
                        >
                            {isRenderingPoster ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} 積分榜海報
                        </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setNewMatch({ ...newMatch, tournamentName: selectedTournament || '2026 恆常聯賽' });
                        setShowAddSingleMatch(true);
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors"
                    >
                      <Plus size={14} /> 單場友誼賽
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDailyLeagueName(selectedTournament || '2025-2026正覺壁球聯賽');
                        setShowAddDailyLeague(true);
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors"
                    >
                      <Trophy size={14} /> 建立一般聯賽
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBoxLeagueModal(true)}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-[#0B1B3A] text-white rounded-xl text-xs font-semibold hover:bg-[#132954] transition-colors shadow-2xs"
                    >
                      <Layers size={14} className="text-[#F3D98B]" /> 升降級 Box League
                    </button>
                  </>
                )}

                {viewMode === 'bracket' && (
                    <button
                      type="button"
                      onClick={() => setShowBracketGenerator(true)}
                      className="flex items-center gap-1.5 px-4 py-2 bg-[#0B1B3A] text-white rounded-xl text-xs font-semibold hover:bg-[#132954] transition-colors shadow-2xs"
                    >
                      <Trophy size={14} className="text-[#F3D98B]" /> 舉辦新大賽
                    </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 專業賽事進度儀表板與篩選列 */}
      {viewMode !== 'friendly' && activeScopeMatches.length > 0 && (
        <TournamentCommandBar
          matches={activeScopeMatches}
          liveMatches={liveBracketMatches}
          searchQuery={matchSearchQuery}
          setSearchQuery={setMatchSearchQuery}
          statusFilter={matchStatusFilter}
          setStatusFilter={setMatchStatusFilter}
          onExportCsv={handleExportTournamentCsv}
          onCopyWhatsApp={handleCopyWhatsAppSummary}
          onPrintOrderOfPlay={handlePrintOrderOfPlay}
          onOpenVenueTv={() => setVenueTvOpen(true)}
          onAdvancePoolsToKnockout={role === 'admin' && viewMode === 'league' ? handleAdvancePoolsToKnockout : null}
          myPlayerName={role === 'student' ? currentUserInfo?.name || '' : ''}
        />
      )}

      {viewMode === 'friendly' ? (
        <Suspense fallback={<div className="py-16 text-center text-sm text-slate-400 font-medium">載入校際友誼賽專區中...</div>}>
          <InterSchoolFriendlyTab
            db={db}
            appId={appId}
            role={role}
            students={students}
            schoolLogo={schoolLogo}
          />
        </Suspense>
      ) : viewMode === 'orderOfPlay' ? (
        <Suspense fallback={<div className="py-16 text-center text-sm text-slate-400 font-medium">載入球場時間表中...</div>}>
          <OrderOfPlayBoard
            matches={filteredOrderOfPlayMatches}
            allLeagueMatches={leagueMatches}
            liveMatches={liveBracketMatches}
            role={role}
            onScoreMatch={handleScoreUpdateIntercept}
            onStartLive={(match) => {
              setActiveLeagueMatch(match);
              setShowUmpirePanel(true);
            }}
            onEditSchedule={handleEditLeagueMatch}
            onAutoSchedule={handleAutoScheduleMatches}
            onToggleCheckIn={handleToggleMatchCheckIn}
            isScheduling={isUpdatingMatch}
          />
        </Suspense>
      ) : viewMode === 'bracket' ? (
          currentTournamentMatches.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400 bg-white rounded-2xl border border-slate-200/80 shadow-2xs mt-4">
                <div className="p-4 bg-slate-50 rounded-full mb-3"><Trophy size={36} strokeWidth={1.5} className="text-slate-300" /></div>
                <p className="font-semibold text-slate-500 text-base">目前大賽無任何紀錄</p>
              </div>
          ) : (
              <div className="space-y-8 mt-6">
                  {Object.keys(groupedRRMatches).length > 0 && (
                      <div className="mb-10">
                          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                              <div className="flex items-center gap-3">
                                <h3 className="text-xl font-bold text-[#0B1B3A] flex items-center gap-2"><Grid size={18} className="text-[#C9A227]"/> 小組賽 (Group Stage)</h3>
                                <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70">
                                  <button type="button" onClick={() => setRrDisplayMode('standings')} className={`px-3 py-1 rounded-lg text-xs ${rrDisplayMode === 'standings' ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium'}`}>積分榜</button>
                                  <button type="button" onClick={() => setRrDisplayMode('matrix')} className={`px-3 py-1 rounded-lg text-xs ${rrDisplayMode === 'matrix' ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium'}`}>對戰矩陣</button>
                                </div>
                              </div>
                              {role === 'admin' && (
                                  <button type="button" onClick={handleAdvanceToKnockout} disabled={isUpdatingMatch} className="flex items-center gap-2 px-4 py-2.5 bg-[#0B1B3A] hover:bg-[#132954] text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs transition-colors">
                                      {isUpdatingMatch ? <Loader2 className="animate-spin" size={16}/> : <FastForward size={16} className="text-[#F3D98B]"/>} 結算小組賽並生成晉級淘汰賽
                                  </button>
                              )}
                          </div>
                          
                          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                              {Object.keys(groupedRRMatches).map(groupName => (
                                  <div key={groupName} className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6">
                                      <div className="flex justify-between items-center mb-4">
                                          <h4 className="text-base font-bold text-[#0B1B3A] bg-slate-100 px-3.5 py-1 rounded-lg border border-slate-200/80">{groupName}</h4>
                                          {role === 'admin' && (
                                              <button type="button" onClick={() => handleDeleteCollection('group', groupName, 'bracket')} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"><Trash2 size={15}/></button>
                                          )}
                                      </div>
                                      {rrDisplayMode === 'standings' ? (
                                        <StandingsTable players={tournamentStandings?.[groupName] || []} />
                                      ) : (
                                        <HeadToHeadMatrix matches={groupedRRMatches[groupName]} role={role} onSelectMatch={handleScoreUpdateIntercept} />
                                      )}
                                      <div className="mt-4 space-y-2 max-h-60 overflow-y-auto custom-scrollbar border-t border-slate-100 pt-4">
                                          {groupedRRMatches[groupName].map(match => (
                                              <div key={match.id} className="flex justify-between items-center bg-slate-50/80 p-3 rounded-xl border border-slate-200/60">
                                                  <div className="flex flex-col w-1/2 min-w-0">
                                                      <span className="text-[10px] text-slate-400 font-medium">{match.date} {match.time}</span>
                                                      <span className="text-xs font-semibold text-slate-800 truncate">{match.player1Name} vs {match.player2Name}</span>
                                                  </div>
                                                  <div className="flex items-center gap-2">
                                                      {match.status === 'completed' ? (
                                                          <span className="font-mono font-bold text-xs bg-white border border-slate-200 px-2 py-1 rounded tabular-nums">{match.score1}:{match.score2}</span>
                                                      ) : (
                                                          <StatusPill status={match.status} />
                                                      )}
                                                      {role === 'admin' && match.status !== 'completed' && match.isTeamMatch && (
                                                          <button type="button" onClick={(e) => { e.stopPropagation(); setActiveTeamMatchForLineup(match); }} className="text-[#0B1B3A] hover:bg-slate-200/60 p-1 rounded"><ClipboardList size={16}/></button>
                                                      )}
                                                      {role === 'admin' && match.status !== 'completed' && !match.isTeamMatch && (
                                                          <>
                                                            <button type="button" onClick={(e) => { e.stopPropagation(); handleScoreUpdateIntercept(match); }} className="px-2.5 py-1 rounded-lg bg-[#0B1B3A] text-white text-[11px] font-semibold hover:bg-[#132954] transition-colors" title="快速登錄逐局比數">登錄</button>
                                                            <button type="button" onClick={(e) => { e.stopPropagation(); setActiveLeagueMatch(match); setShowUmpirePanel(true); }} className="text-rose-600 hover:bg-rose-50 p-1 rounded transition-colors" title="啟動裁判直播計分板"><PlayCircle size={18}/></button>
                                                          </>
                                                      )}
                                                      {role === 'admin' && match.status === 'completed' && !match.isTeamMatch && (
                                                          <button type="button" onClick={(e) => { e.stopPropagation(); handleScoreUpdateIntercept(match); }} className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[10px] font-semibold hover:bg-slate-100 transition-colors" title="修改比數">修改</button>
                                                      )}
                                                  </div>
                                              </div>
                                          ))}
                                      </div>
                                  </div>
                              ))}
                          </div>
                      </div>
                  )}

                  {Object.keys(groupedKOMatches).map(groupName => (
                      <div key={groupName} className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                          <div className="bg-slate-50/70 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                              <h3 className="text-lg font-bold text-[#0B1B3A] flex items-center gap-2">
                                  <Trophy size={18} className="text-[#C9A227]" /> {groupName} 
                              </h3>
                              {role === 'admin' && (
                                  <button onClick={() => handleDeleteCollection('group', groupName, 'bracket')} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors"><Trash2 size={18}/></button>
                              )}
                          </div>
                          <Suspense
                              fallback={
                                  <div className="p-10 text-center text-sm font-bold text-slate-400">
                                      載入淘汰賽簽表引擎中...
                                  </div>
                              }
                          >
                              <TournamentBracket 
                                  bracketMatches={groupedKOMatches[groupName]} 
                                  students={students} 
                                  role={role} 
                                  onMatchClick={role === 'admin' ? (match => match.isTeamMatch ? setActiveTeamMatchForLineup(match) : handleScoreUpdateIntercept(match)) : null} 
                                  liveMatches={liveBracketMatches} 
                                  onStartLiveBroadcast={(match) => { setActiveLeagueMatch(match); setShowUmpirePanel(true); }}
                              />
                          </Suspense>
                      </div>
                  ))}
              </div>
          )
      ) : (
          Object.keys(localGroupedLeagueMatches).length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 text-slate-300">
                <div className="p-6 bg-slate-50 rounded-full mb-4"><Trophy size={48} strokeWidth={1.5} className="text-slate-300" /></div>
                <p className="font-black text-slate-400 text-lg">{currentLeagueMatches.length > 0 ? '目前賽事無聯賽紀錄' : '暫無聯賽，教練可建立新聯賽'}</p>
              </div>
          ) : (
              (() => {
                const groupKeys = Object.keys(localGroupedLeagueMatches).sort((a, b) => {
                  const ia = parseBoxIndex(a);
                  const ib = parseBoxIndex(b);
                  if (ia >= 0 && ib >= 0) return ia - ib;
                  return a.localeCompare(b);
                });
                const totalBoxesInLeague = groupKeys.filter((g) => parseBoxIndex(g) >= 0).length;
                return groupKeys.map(groupName => (
                  <GroupSection 
                      key={groupName} groupName={groupName} matches={localGroupedLeagueMatches[groupName]} 
                      totalBoxes={totalBoxesInLeague}
                      enrichedStandings={tournamentStandings} tournamentStandings={tournamentStandings} role={role} 
                      currentUserInfo={currentUserInfo} handleCheerMatch={handleCheerMatch} setActiveLeagueMatch={setActiveLeagueMatch} 
                      setShowUmpirePanel={setShowUmpirePanel} handleUpdateLeagueMatchScore={handleScoreUpdateIntercept} 
                      handleEditLeagueMatch={handleEditLeagueMatch} deleteItem={deleteItem} students={students} 
                      openScoreOverrideModal={openScoreOverrideModal} onDeleteGroup={(name) => handleDeleteCollection('group', name, 'league')}
                      onOpenTeamLineup={setActiveTeamMatchForLineup}
                  />
                ));
              })()
          )
      )}

      {/* 專業逐局比數登錄 Modal */}
      {proScoreMatch && (
        <Suspense fallback={null}>
          <ProMatchScoreModal
            match={proScoreMatch}
            isSaving={isUpdatingMatch}
            onClose={() => setProScoreMatch(null)}
            onSubmit={handleProScoreSubmit}
          />
        </Suspense>
      )}

      {/* 單場友誼賽 Modal */}
      {showAddSingleMatch && (
          <div role="dialog" aria-modal="true" className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px] z-[500] flex items-center justify-center p-4 animate-in fade-in duration-150" onClick={() => setShowAddSingleMatch(false)}>
              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 max-w-md w-full shadow-2xl flex flex-col max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-between items-center mb-5 pb-3.5 border-b border-slate-100">
                      <h3 className="text-lg font-bold text-[#0B1B3A] flex items-center gap-2"><Plus size={18} className="text-[#C9A227]"/> 新增單場友誼賽</h3>
                      <button type="button" onClick={() => setShowAddSingleMatch(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18}/></button>
                  </div>
                  <div className="space-y-3.5">
                      <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">賽事所屬聯賽</label>
                          <input type="text" value={newMatch.tournamentName} onChange={e => setNewMatch({...newMatch, tournamentName: e.target.value})} className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 text-sm font-medium outline-none focus:border-[#0B1B3A]" placeholder="例如：2026 恆常聯賽" />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                          <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1">比賽日期</label>
                              <input type="date" value={newMatch.date} onChange={e => setNewMatch({...newMatch, date: e.target.value})} className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 text-sm font-medium outline-none focus:border-[#0B1B3A]" />
                          </div>
                          <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1">時間</label>
                              <input type="time" value={newMatch.time} onChange={e => setNewMatch({...newMatch, time: e.target.value})} className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 text-sm font-medium outline-none focus:border-[#0B1B3A]" />
                          </div>
                      </div>
                      <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">組別 (例: Box A / Group A)</label>
                          <input type="text" value={newMatch.groupName} onChange={e => setNewMatch({...newMatch, groupName: e.target.value})} className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 text-sm font-medium outline-none focus:border-[#0B1B3A]" />
                      </div>
                      
                      <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80">
                          <label className="text-xs font-semibold text-slate-700 block mb-1.5">選手一 (本校隊員)</label>
                          <select value={newMatch.player1Id} onChange={e => setNewMatch({...newMatch, player1Id: e.target.value})} className="w-full px-3 py-2 rounded-lg border border-slate-300/90 text-sm font-medium outline-none bg-white focus:border-[#0B1B3A]">
                              <option value="">-- 請選擇選手 --</option>
                              {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                      </div>
                      
                      <div className="flex items-center gap-2 px-1">
                          <input type="checkbox" id="isExt" checked={newMatch.isExternal} onChange={e => setNewMatch({...newMatch, isExternal: e.target.checked})} className="w-4 h-4 accent-[#0B1B3A] rounded cursor-pointer" />
                          <label htmlFor="isExt" className="text-xs sm:text-sm font-medium text-slate-600 cursor-pointer select-none">對外友誼賽 (邀請外校選手)</label>
                      </div>

                      {newMatch.isExternal ? (
                          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80">
                              <label className="text-xs font-semibold text-slate-700 block mb-1.5">對手 (外校選手名稱)</label>
                              <input type="text" placeholder="輸入外部選手名稱 (例: 男拔-李明)" value={newMatch.extName} onChange={e => setNewMatch({...newMatch, extName: e.target.value})} className="w-full px-3 py-2 rounded-lg border border-slate-300/90 bg-white text-sm font-medium outline-none focus:border-[#0B1B3A]" />
                          </div>
                      ) : (
                          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80">
                              <label className="text-xs font-semibold text-slate-700 block mb-1.5">對手 (本校隊員)</label>
                              <select value={newMatch.player2Id} onChange={e => setNewMatch({...newMatch, player2Id: e.target.value})} className="w-full px-3 py-2 rounded-lg border border-slate-300/90 text-sm font-medium outline-none bg-white focus:border-[#0B1B3A]">
                                  <option value="">-- 請選擇對手 --</option>
                                  {students.filter(s => s.id !== newMatch.player1Id).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                              </select>
                          </div>
                      )}
                  </div>
                  <div className="mt-5 flex justify-end gap-2.5 pt-4 border-t border-slate-100">
                      <button type="button" onClick={() => setShowAddSingleMatch(false)} className="px-4 py-2.5 text-sm font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl transition-colors">取消</button>
                      <button type="button" onClick={handleAddSingleMatch} disabled={isUpdatingMatch} className="px-5 py-2.5 bg-[#0B1B3A] text-white text-sm font-semibold rounded-xl hover:bg-[#132954] shadow-xs flex items-center gap-2 transition-colors disabled:opacity-50">
                          {isUpdatingMatch ? <Loader2 size={15} className="animate-spin"/> : <Save size={15} className="text-[#F3D98B]"/>} 建立賽事
                      </button>
                  </div>
              </div>
          </div>
      )}

      {showAddDailyLeague && (
          <div role="dialog" aria-modal="true" className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px] z-[500] flex items-center justify-center p-4 animate-in fade-in duration-150" onClick={() => setShowAddDailyLeague(false)}>
              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-7 max-w-3xl w-full shadow-2xl flex flex-col max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-between items-center mb-5 border-b border-slate-100 pb-4">
                      <div>
                          <h3 className="text-lg sm:text-xl font-bold text-[#0B1B3A] flex items-center gap-2"><Trophy size={18} className="text-[#C9A227]"/> 建立一般單組循環聯賽</h3>
                          <p className="text-xs text-slate-500 mt-1">選取多名隊員，自動生成同組互相對戰的單循環賽程（如需多組自動升降班請用 Box League）。</p>
                      </div>
                      <button type="button" onClick={() => setShowAddDailyLeague(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18}/></button>
                  </div>
                  
                  <div className="flex-1 overflow-y-auto space-y-5 custom-scrollbar pr-1">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1.5">聯賽名稱</label>
                              <input type="text" placeholder="例如：2025-2026正覺壁球聯賽" value={dailyLeagueName} onChange={e=>setDailyLeagueName(e.target.value)} className="w-full px-3.5 py-2.5 bg-white border border-slate-300/90 rounded-xl font-medium text-sm outline-none focus:border-[#0B1B3A]" />
                          </div>
                          <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1.5">組別名稱</label>
                              <input type="text" placeholder="例如：Group A" value={dailyLeagueGroup} onChange={e=>setDailyLeagueGroup(e.target.value)} className="w-full px-3.5 py-2.5 bg-white border border-slate-300/90 rounded-xl font-medium text-sm outline-none focus:border-[#0B1B3A]" />
                          </div>
                      </div>

                      <div>
                          <div className="flex justify-between items-center mb-2.5">
                              <label className="text-xs font-semibold text-slate-700">勾選參賽隊員</label>
                              <span className="text-xs font-semibold bg-slate-100 text-[#0B1B3A] px-2.5 py-1 rounded-full tabular-nums">已選 {dailyLeaguePlayers.length} 人</span>
                          </div>
                          <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-64 overflow-y-auto custom-scrollbar">
                              {students.map(s => {
                                  const isSelected = dailyLeaguePlayers.includes(s.id);
                                  return (
                                      <button type="button" key={s.id} onClick={() => setDailyLeaguePlayers(prev => isSelected ? prev.filter(id => id !== s.id) : [...prev, s.id])}
                                          className={`p-2.5 rounded-lg border text-left transition-colors flex items-center gap-2 font-medium text-xs ${isSelected ? 'border-[#0B1B3A] bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'border-slate-200/80 bg-white/80 text-slate-600 hover:bg-white'}`}>
                                          {isSelected ? <CheckCircle2 size={15} className="text-[#0B1B3A] shrink-0" /> : <div className="w-[15px] h-[15px] rounded-full border border-slate-300 shrink-0"></div>}
                                          <span className="truncate">{s.name}</span>
                                      </button>
                                  );
                              })}
                          </div>
                      </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap justify-between items-center gap-3">
                      <p className="text-xs font-medium text-slate-500 flex items-center gap-1">
                          <Zap size={13} className="text-[#C9A227]"/>
                          預計生成 <span className="text-[#0B1B3A] font-bold px-1 tabular-nums">{dailyLeaguePlayers.length > 1 ? (dailyLeaguePlayers.length * (dailyLeaguePlayers.length - 1)) / 2 : 0}</span> 場單循環賽事
                      </p>
                      <div className="flex gap-2.5">
                          <button type="button" onClick={() => setDailyLeaguePlayers([])} className="px-4 py-2.5 text-sm font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl transition-colors">清空</button>
                          <button type="button" onClick={handleCreateDailyLeague} disabled={isUpdatingMatch} className="px-5 py-2.5 bg-[#0B1B3A] text-white text-sm font-semibold rounded-xl hover:bg-[#132954] shadow-xs flex items-center gap-2 transition-colors disabled:opacity-50">
                              {isUpdatingMatch ? <Loader2 size={15} className="animate-spin"/> : <Trophy size={15} className="text-[#F3D98B]"/>} 立即生成聯賽
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {showBracketGenerator && (
          <div role="dialog" aria-modal="true" className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px] z-[500] flex items-center justify-center p-4 animate-in fade-in duration-150" onClick={() => setShowBracketGenerator(false)}>
              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-7 max-w-3xl w-full shadow-2xl flex flex-col max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-between items-center mb-5 pb-4 border-b border-slate-100">
                      <h3 className="text-lg sm:text-xl font-bold text-[#0B1B3A] flex items-center gap-2"><Trophy size={18} className="text-[#C9A227]"/> 舉辦全新大賽</h3>
                      <button type="button" onClick={() => setShowBracketGenerator(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18}/></button>
                  </div>
                  
                  <div className="flex-1 overflow-y-auto space-y-5 custom-scrollbar pr-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                         <div>
                            <label className="text-xs font-semibold text-slate-700 block mb-1.5">1. 賽事類型</label>
                            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70">
                               <button type="button" onClick={() => setIsTeamEvent(false)} className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${!isTeamEvent ? 'bg-white text-[#0B1B3A] shadow-2xs' : 'text-slate-500'}`}>個人賽</button>
                               <button type="button" onClick={() => setIsTeamEvent(true)} className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${isTeamEvent ? 'bg-white text-[#0B1B3A] shadow-2xs' : 'text-slate-500'}`}>團體對抗賽</button>
                            </div>
                         </div>
                         <div>
                            <label className="text-xs font-semibold text-slate-700 block mb-1.5">賽制</label>
                            <select value={tournFormat} onChange={e=>setTournFormat(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-white text-sm font-medium outline-none border border-slate-300/90 focus:border-[#0B1B3A]">
                               <option value="knockout">單敗淘汰賽</option>
                               <option value="round_robin">小組循環賽</option>
                            </select>
                         </div>
                      </div>

                      {tournFormat === 'round_robin' && (
                          <div>
                              <label className="text-xs font-semibold text-slate-700 mb-1.5 block">分組數量 (自動蛇形排陣)</label>
                              <select value={tournPools} onChange={e=>setTournPools(parseInt(e.target.value))} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300/90 text-sm font-medium outline-none text-slate-800 bg-white focus:border-[#0B1B3A]">
                                  <option value={1}>1 組 (單循環)</option>
                                  <option value={2}>2 組 (Pool A, Pool B)</option>
                                  <option value={4}>4 組 (Pool A ~ D)</option>
                                  <option value={8}>8 組 (Pool A ~ H)</option>
                              </select>
                          </div>
                      )}

                      <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl">
                          <h4 className="text-xs font-bold text-[#0B1B3A] mb-3 flex items-center gap-1.5"><Clock size={14} className="text-[#C9A227]"/> 智能賽程排程</h4>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                              <div>
                                  <label className="text-[11px] font-medium text-slate-500">比賽日期</label>
                                  <input type="date" value={bracketStartDate} onChange={e=>setBracketStartDate(e.target.value)} className="w-full px-2.5 py-2 mt-1 rounded-lg border border-slate-300/90 bg-white text-xs font-medium outline-none focus:border-[#0B1B3A]" />
                              </div>
                              <div>
                                  <label className="text-[11px] font-medium text-slate-500">首場時間</label>
                                  <input type="time" value={bracketStartTime} onChange={e=>setBracketStartTime(e.target.value)} className="w-full px-2.5 py-2 mt-1 rounded-lg border border-slate-300/90 bg-white text-xs font-medium outline-none focus:border-[#0B1B3A]" />
                              </div>
                              <div>
                                  <label className="text-[11px] font-medium text-slate-500">可用場地</label>
                                  <input type="number" min="1" max="10" value={bracketCourts} onChange={e=>setBracketCourts(e.target.value)} className="w-full px-2.5 py-2 mt-1 rounded-lg border border-slate-300/90 bg-white text-xs font-medium outline-none focus:border-[#0B1B3A]" />
                              </div>
                              <div>
                                  <label className="text-[11px] font-medium text-slate-500">預估耗時 (分)</label>
                                  <input type="number" min="5" step="5" value={bracketMatchDuration} onChange={e=>setBracketMatchDuration(e.target.value)} className="w-full px-2.5 py-2 mt-1 rounded-lg border border-slate-300/90 bg-white text-xs font-medium outline-none focus:border-[#0B1B3A]" />
                              </div>
                          </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          <input type="text" placeholder="大會名稱 (例: 2026 拔萃邀請賽)" value={bracketEventName} onChange={e=>setBracketEventName(e.target.value)} className="w-full px-3.5 py-2.5 bg-white border border-slate-300/90 rounded-xl font-medium text-sm outline-none focus:border-[#0B1B3A]" />
                          <input type="text" placeholder="組別名稱 (例: 混合校隊組)" value={bracketName} onChange={e=>setBracketName(e.target.value)} className="w-full px-3.5 py-2.5 bg-white border border-slate-300/90 rounded-xl font-medium text-sm outline-none focus:border-[#0B1B3A]" />
                      </div>

                      <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl flex flex-wrap gap-2.5 items-center">
                          <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">邀請外校選手</span>
                          <input type="text" placeholder="選手名稱 (例: 男拔-李明)" value={extPlayerName} onChange={e=>setExtPlayerName(e.target.value)} className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-slate-300/90 bg-white text-xs font-medium outline-none focus:border-[#0B1B3A]" />
                          <button type="button" onClick={() => {
                              if(!extPlayerName.trim()) return;
                              const newExt = { id: `ext_${Date.now()}`, name: extPlayerName.trim(), points: 1000, isExternal: true };
                              setExternalBracketPlayers([...externalBracketPlayers, newExt]);
                              setExtPlayerName('');
                          }} className="px-3.5 py-2 bg-white border border-slate-300 text-slate-700 font-semibold text-xs rounded-lg hover:bg-slate-100">加入選手池</button>
                      </div>

                      {isTeamEvent ? (
                          <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl">
                              <div className="flex justify-between items-center mb-3.5">
                                  <label className="text-xs font-bold text-[#0B1B3A]">建立參賽隊伍與排陣</label>
                                  <div className="flex items-center gap-2">
                                      <span className="text-xs font-medium text-slate-600">每隊單打人數:</span>
                                      <input type="number" min="1" max="7" value={teamSize} onChange={e=>setTeamSize(Number(e.target.value))} className="w-14 p-1 text-center text-xs font-semibold rounded-lg border border-slate-300 bg-white" />
                                  </div>
                              </div>
                              
                              <div className="flex gap-2 mb-3.5">
                                  <input value={newTeamName} onChange={e=>setNewTeamName(e.target.value)} placeholder="輸入新隊伍名稱 (例: 協恩A隊)" className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium outline-none" />
                                  <button type="button" onClick={() => {
                                      if(!newTeamName.trim()) return;
                                      const newT = { id: `team_${Date.now()}`, name: newTeamName.trim(), playerIds: [] };
                                      setTeams([...teams, newT]); setActiveTeamId(newT.id); setNewTeamName('');
                                  }} className="px-4 py-2 bg-[#0B1B3A] text-white text-xs font-semibold rounded-xl hover:bg-[#132954]">建立隊伍</button>
                              </div>

                              {teams.length > 0 && (
                                  <div className="flex gap-2 overflow-x-auto pb-2">
                                      {teams.map(t => (
                                          <button type="button" key={t.id} onClick={() => setActiveTeamId(t.id)} className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${activeTeamId === t.id ? 'bg-[#0B1B3A] text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
                                              {t.name} <span className="ml-1 bg-white/20 px-1.5 py-0.5 rounded-full text-[10px]">{t.playerIds.length} 人</span>
                                          </button>
                                      ))}
                                  </div>
                              )}

                              {activeTeamId && (
                                  <div className="mt-3 p-3.5 bg-white rounded-xl border border-slate-200/80">
                                      <p className="text-[11px] font-medium text-slate-500 mb-2.5">點擊下方球員加入 {teams.find(t=>t.id===activeTeamId)?.name}</p>
                                      <div className="grid grid-cols-3 md:grid-cols-4 gap-2">
                                          {[...students, ...externalBracketPlayers].map(s => {
                                              const currentTeam = teams.find(t => t.playerIds.includes(s.id));
                                              const isHere = currentTeam?.id === activeTeamId;
                                              const disabled = currentTeam && currentTeam.id !== activeTeamId;
                                              return (
                                                  <button type="button" key={s.id} disabled={disabled} onClick={() => togglePlayerInTeam(activeTeamId, s.id)} className={`p-2 rounded-lg text-xs font-medium text-left truncate transition-colors border ${isHere ? 'bg-slate-100 text-[#0B1B3A] font-semibold border-[#0B1B3A]' : disabled ? 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                                                      {s.name}
                                                  </button>
                                              );
                                          })}
                                      </div>
                                  </div>
                              )}
                          </div>
                      ) : (
                          <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 grid grid-cols-2 sm:grid-cols-3 gap-2">
                             {[...students, ...externalBracketPlayers].map(s => {
                                 const isSelected = bracketPlayers.includes(s.id);
                                 return (
                                     <button type="button" key={s.id} onClick={() => setBracketPlayers(prev => isSelected ? prev.filter(id => id !== s.id) : [...prev, s.id])}
                                         className={`p-2.5 rounded-lg border text-left transition-colors flex items-center gap-2 font-medium text-xs ${isSelected ? 'border-[#0B1B3A] bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'border-slate-200/80 bg-white/80 text-slate-600 hover:bg-white'}`}>
                                         {isSelected ? <CheckCircle2 size={15} className="text-[#0B1B3A] shrink-0" /> : <div className="w-[15px] h-[15px] rounded-full border border-slate-300 shrink-0"></div>}
                                         <span className="truncate">{s.name}</span>
                                     </button>
                                 );
                             })}
                         </div>
                      )}
                  </div>
                  
                  <div className="mt-5 flex justify-end gap-2.5 pt-4 border-t border-slate-100">
                      <button type="button" onClick={() => setShowBracketGenerator(false)} className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50">取消</button>
                      <button type="button" onClick={handleGenerateTournament} disabled={isUpdatingMatch} className="px-5 py-2.5 bg-[#0B1B3A] hover:bg-[#132954] text-white text-sm font-semibold rounded-xl transition-colors shadow-xs flex items-center gap-2 disabled:opacity-50">
                          {isUpdatingMatch ? <Loader2 size={16} className="animate-spin"/> : <Zap size={16} className="text-[#F3D98B]"/>} 開始生成專業大會
                      </button>
                  </div>
              </div>
          </div>
      )}

      {activeTeamMatchForLineup && (
          <Suspense fallback={null}>
            <TeamLineupModal 
                match={activeTeamMatchForLineup} 
                onClose={() => setActiveTeamMatchForLineup(null)} 
                onSave={handleSaveTeamLineup} 
            />
          </Suspense>
      )}

      {overrideModalOpen && matchToOverride && (
          <div role="dialog" aria-modal="true" className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px] z-[550] flex items-center justify-center p-4" onClick={() => setOverrideModalOpen(false)}>
              <form onSubmit={handleConfirmOverride} className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-7 w-full max-w-md shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3.5">
                      <h3 className="text-lg font-bold text-[#0B1B3A]">手動修正賽果</h3>
                      <button type="button" onClick={() => setOverrideModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100">
                          <X size={18} />
                      </button>
                  </div>
                  <p className="text-sm font-semibold text-slate-700">
                      {matchToOverride.player1Name} vs {matchToOverride.player2Name}
                  </p>
                  <div className="grid grid-cols-2 gap-3.5">
                      <div>
                          <label className="text-xs font-semibold text-slate-600 block mb-1">{matchToOverride.player1Name} 局數</label>
                          <input
                              type="number"
                              min="0"
                              required
                              value={overrideScores.s1}
                              onChange={(e) => setOverrideScores((prev) => ({ ...prev, s1: e.target.value }))}
                              className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold text-center text-lg tabular-nums outline-none focus:border-[#0B1B3A]"
                          />
                      </div>
                      <div>
                          <label className="text-xs font-semibold text-slate-600 block mb-1">{matchToOverride.player2Name} 局數</label>
                          <input
                              type="number"
                              min="0"
                              required
                              value={overrideScores.s2}
                              onChange={(e) => setOverrideScores((prev) => ({ ...prev, s2: e.target.value }))}
                              className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold text-center text-lg tabular-nums outline-none focus:border-[#0B1B3A]"
                          />
                      </div>
                  </div>
                  <div>
                      <label className="text-xs font-semibold text-slate-600 block mb-1">詳細各局比分 (可選)</label>
                      <input
                          type="text"
                          value={overrideScores.details}
                          onChange={(e) => setOverrideScores((prev) => ({ ...prev, details: e.target.value }))}
                          placeholder="例如：11-5, 9-11, 11-8"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-medium outline-none focus:border-[#0B1B3A]"
                      />
                  </div>
                  <div className="flex justify-end gap-2.5 pt-2">
                      <button type="button" onClick={() => setOverrideModalOpen(false)} className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50">
                          取消
                      </button>
                      <button type="submit" disabled={isUpdatingMatch} className="px-5 py-2.5 rounded-xl bg-[#0B1B3A] text-white text-sm font-semibold hover:bg-[#132954] shadow-xs disabled:opacity-50">
                          {isUpdatingMatch ? '儲存中...' : '確認修正'}
                      </button>
                  </div>
              </form>
          </div>
      )}

      {/* 按需掛載的離屏海報渲染區（僅點擊下載海報時才渲染，免除常駐 DOM 負擔） */}
      {isRenderingPoster && selectedTournament && (
          <Suspense fallback={null}>
            <div style={{ position: 'fixed', left: '-9999px', top: 0, zIndex: -100, pointerEvents: 'none' }}>
                <LeagueStandingsPoster
                    ref={posterRef}
                    tournamentName={selectedTournament}
                    standings={posterStandings}
                    upcomingMatches={currentLeagueMatches.filter((m) => m.status === 'scheduled').slice(0, 6)}
                    schoolLogo={schoolLogo}
                />
            </div>
          </Suspense>
      )}
      {showBoxLeagueModal && (
        <Suspense fallback={null}>
          <BoxLeagueModal
            open={showBoxLeagueModal}
            onClose={() => setShowBoxLeagueModal(false)}
            students={students}
            selectedTournament={selectedTournament}
            tournamentStandings={tournamentStandings}
            isSaving={isUpdatingMatch}
            onCreateBoxLeague={handleCreateBoxLeague}
          />
        </Suspense>
      )}
      {venueTvOpen && (
        <Suspense fallback={null}>
          <VenueTvBoardModal
            open={venueTvOpen}
            onClose={() => setVenueTvOpen(false)}
            tournamentName={viewMode === 'league' ? selectedTournament : (selectedBracket || selectedTournament || '壁球聯賽')}
            matches={activeScopeMatches}
            liveMatches={liveBracketMatches}
          />
        </Suspense>
      )}
    </div>
  );
}
