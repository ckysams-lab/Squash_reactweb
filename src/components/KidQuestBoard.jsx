// src/components/KidQuestBoard.jsx — 小學壁球學員遊戲化等級、XP 進度條與技能任務板
import React, { useMemo } from 'react';
import { Flame, Sparkles, CheckCircle2, Trophy } from 'lucide-react';
import { computeStudentGamification } from '../features/gamification/model';

export default function KidQuestBoard({
  student,
  attendanceLogs = [],
  leagueMatches = [],
  achievements = [],
  playerJournals = [],
  assessments = [],
}) {
  const stats = useMemo(
    () =>
      computeStudentGamification({
        student,
        attendanceLogs,
        leagueMatches,
        achievements,
        playerJournals,
        assessments,
      }),
    [student, attendanceLogs, leagueMatches, achievements, playerJournals, assessments]
  );

  if (!student?.id) return null;

  return (
    <div className="space-y-4 font-bold">
      {/* 等級與 XP 冒險橫幅 */}
      <div className="bg-gradient-to-r from-indigo-600 via-blue-600 to-sky-500 rounded-3xl p-5 sm:p-7 text-white shadow-xl relative overflow-hidden">
        <div className="absolute -right-8 -top-8 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white/20 backdrop-blur-md rounded-3xl flex items-center justify-center text-4xl sm:text-5xl shadow-inner border border-white/25 shrink-0">
              {stats.icon}
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-[11px] font-black tracking-wider mb-1">
                <Sparkles size={12} /> LV.{stats.level} 小小壁球冒險家
              </div>
              <h3 className="text-2xl sm:text-3xl font-black tracking-tight">{stats.title}</h3>
              <p className="text-xs text-blue-100 mt-1">
                總經驗值 <span className="font-black text-white">{stats.xp} XP</span>
                {stats.nextLevelXp
                  ? ` · 距離下一級還差 ${stats.xpToNext} XP！`
                  : ' · 已達成最高傳奇等級！'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="bg-white/15 backdrop-blur-md px-4 py-3 rounded-2xl border border-white/15 text-center min-w-[96px]">
              <div className="flex items-center justify-center gap-1 text-amber-300 font-black text-xl">
                <Flame size={18} className="fill-amber-300" /> {stats.attendanceStreak}
              </div>
              <p className="text-[10px] text-blue-100 mt-0.5">出席連勝</p>
            </div>
            <div className="bg-white/15 backdrop-blur-md px-4 py-3 rounded-2xl border border-white/15 text-center min-w-[96px]">
              <div className="flex items-center justify-center gap-1 text-emerald-200 font-black text-xl">
                <Trophy size={18} /> {stats.completedQuestsCount}/{stats.quests.length}
              </div>
              <p className="text-[10px] text-blue-100 mt-0.5">完成任務</p>
            </div>
          </div>
        </div>

        {/* XP 進度條 */}
        <div className="relative z-10 mt-5">
          <div className="flex justify-between text-[11px] text-blue-100 mb-1.5 font-black">
            <span>LV.{stats.level} 進度</span>
            <span>{stats.progressPercent}%</span>
          </div>
          <div className="w-full h-3.5 bg-black/20 rounded-full overflow-hidden p-0.5">
            <div
              className="h-full bg-gradient-to-r from-amber-300 via-yellow-300 to-emerald-300 rounded-full transition-all duration-700"
              style={{ width: `${stats.progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* 技能挑戰任務卡 */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-100 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h4 className="text-base sm:text-lg font-black text-slate-800">本季壁球小任務 (Skill Quests)</h4>
            <p className="text-xs text-slate-400">完成訓練、比賽與成長日誌，收集 XP 升級你的壁球稱號！</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {stats.quests.map((q) => {
            const pct = Math.min(100, Math.round((q.current / q.target) * 100));
            return (
              <div
                key={q.id}
                className={`p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-3 ${
                  q.completed
                    ? 'bg-emerald-50/60 border-emerald-200'
                    : 'bg-slate-50/70 border-slate-100 hover:border-blue-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-2xl">{q.icon}</span>
                    {q.completed ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black">
                        <CheckCircle2 size={11} /> 達成
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-black">
                        +{q.rewardXp} XP
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-black text-slate-800">{q.title}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{q.desc}</p>
                </div>

                <div>
                  <div className="flex justify-between text-[10px] font-black text-slate-400 mb-1">
                    <span>進度</span>
                    <span>
                      {q.current} / {q.target}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-200/80 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        q.completed ? 'bg-emerald-500' : 'bg-blue-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
