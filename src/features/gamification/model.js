// src/features/gamification/model.js — 小學壁球學員等級、XP、出席連勝與技能任務純函式模型

const LEVEL_TIERS = [
  { level: 1, title: '壁球小萌新', minXp: 0, icon: '🌱' },
  { level: 2, title: '球場探索家', minXp: 120, icon: '🎾' },
  { level: 3, title: '控球小能手', minXp: 300, icon: '⚡' },
  { level: 4, title: '敏捷閃電俠', minXp: 550, icon: '🚀' },
  { level: 5, title: '校隊主力戰將', minXp: 850, icon: '🔥' },
  { level: 6, title: '正覺壁球大師', minXp: 1250, icon: '👑' },
  { level: 7, title: '傳奇球王', minXp: 1800, icon: '🏆' },
];

/** 計算學員的經驗值、等級、出席連勝與小學技能任務進度 */
export const computeStudentGamification = ({
  student,
  attendanceLogs = [],
  leagueMatches = [],
  achievements = [],
  playerJournals = [],
  assessments = [],
}) => {
  if (!student?.id) {
    return {
      xp: 0,
      level: 1,
      title: LEVEL_TIERS[0].title,
      icon: LEVEL_TIERS[0].icon,
      nextLevelXp: LEVEL_TIERS[1].minXp,
      progressPercent: 0,
      attendanceStreak: 0,
      quests: [],
      completedQuestsCount: 0,
    };
  }

  const myLogs = attendanceLogs.filter((l) => l.studentId === student.id && l.status !== 'excused');
  const uniqueAttendedDates = [...new Set(myLogs.map((l) => l.date).filter(Boolean))].sort();
  const attendedCount = uniqueAttendedDates.length;

  const myCompletedMatches = leagueMatches.filter(
    (m) => m.status === 'completed' && (m.player1Id === student.id || m.player2Id === student.id)
  );
  const myWins = myCompletedMatches.filter((m) => m.winnerId === student.id).length;
  const myBadges = achievements.filter((a) => a.studentId === student.id);
  const myRepliedJournals = playerJournals.filter(
    (j) => j.studentId === student.id && j.studentReply && j.studentReply.trim().length > 0
  );
  const myAssessments = assessments
    .filter((a) => a.studentId === student.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const latestAssessment = myAssessments[0] || null;

  // XP 計算：出席每堂 +25、完賽 +30、勝場額外 +20、每個徽章 +60、每則日誌反思 +20、完成體測 +40
  const xp =
    attendedCount * 25 +
    myCompletedMatches.length * 30 +
    myWins * 20 +
    myBadges.length * 60 +
    myRepliedJournals.length * 20 +
    myAssessments.length * 40;

  let currentTier = LEVEL_TIERS[0];
  let nextTier = LEVEL_TIERS[1];
  for (let i = 0; i < LEVEL_TIERS.length; i++) {
    if (xp >= LEVEL_TIERS[i].minXp) {
      currentTier = LEVEL_TIERS[i];
      nextTier = LEVEL_TIERS[i + 1] || null;
    }
  }

  const progressPercent = nextTier
    ? Math.min(100, Math.round(((xp - currentTier.minXp) / (nextTier.minXp - currentTier.minXp)) * 100))
    : 100;

  // 簡易連續出席次數（計算最近連續有出席的紀錄數，以 14 天內相鄰課堂視為連勝）
  let attendanceStreak = 0;
  if (uniqueAttendedDates.length > 0) {
    attendanceStreak = 1;
    for (let i = uniqueAttendedDates.length - 1; i > 0; i--) {
      const curr = new Date(uniqueAttendedDates[i]);
      const prev = new Date(uniqueAttendedDates[i - 1]);
      const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
      if (!isNaN(diffDays) && diffDays <= 14) {
        attendanceStreak += 1;
      } else {
        break;
      }
    }
  }

  const bestDrive = Math.max(Number(latestAssessment?.fhDrive) || 0, Number(latestAssessment?.bhDrive) || 0);

  const quests = [
    {
      id: 'quest_attendance_5',
      title: '勤奮小鐵人',
      desc: '累積出席 5 堂壁球訓練',
      icon: '🏃',
      current: Math.min(attendedCount, 5),
      target: 5,
      rewardXp: 125,
      completed: attendedCount >= 5,
    },
    {
      id: 'quest_matches_3',
      title: '勇敢挑戰者',
      desc: '完成 3 場校內聯賽或大賽',
      icon: '⚔️',
      current: Math.min(myCompletedMatches.length, 3),
      target: 3,
      rewardXp: 90,
      completed: myCompletedMatches.length >= 3,
    },
    {
      id: 'quest_journal_2',
      title: '反思小達人',
      desc: '回覆 2 篇教練成長日誌',
      icon: '📖',
      current: Math.min(myRepliedJournals.length, 2),
      target: 2,
      rewardXp: 40,
      completed: myRepliedJournals.length >= 2,
    },
    {
      id: 'quest_drive_8',
      title: '直線擊球挑戰',
      desc: '在能力評估中正手或反手直線達 8 球',
      icon: '🎯',
      current: Math.min(bestDrive, 8),
      target: 8,
      rewardXp: 60,
      completed: bestDrive >= 8,
    },
    {
      id: 'quest_goal',
      title: '小小夢想家',
      desc: '寫下你的本季壁球個人目標',
      icon: '🚩',
      current: student.seasonGoal && student.seasonGoal.trim().length > 0 ? 1 : 0,
      target: 1,
      rewardXp: 30,
      completed: Boolean(student.seasonGoal && student.seasonGoal.trim().length > 0),
    },
  ];

  return {
    xp,
    level: currentTier.level,
    title: currentTier.title,
    icon: currentTier.icon,
    nextLevelXp: nextTier ? nextTier.minXp : null,
    xpToNext: nextTier ? Math.max(0, nextTier.minXp - xp) : 0,
    progressPercent,
    attendanceStreak,
    quests,
    completedQuestsCount: quests.filter((q) => q.completed).length,
  };
};
