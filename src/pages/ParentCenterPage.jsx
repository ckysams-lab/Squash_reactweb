// src/pages/ParentCenterPage.jsx — 家長通告、缺席跟進與學員家長學期報告中心
import React, { useState, useMemo, useRef } from 'react';
import {
  Mail, Copy, Share2, CloudRain, Calendar as CalendarIcon, Trophy,
  AlertTriangle, FileDown, Loader2, CheckCircle2, UserCheck, MessageCircle
} from 'lucide-react';
import { PageHeader, Card } from '../components/ui';
import { useFeedback } from '../context/FeedbackContext';
import {
  buildTrainingNotice,
  buildWeatherCancelNotice,
  buildCompetitionNotice,
  computeAttendanceAlerts,
} from '../features/parents/notices';

export default function ParentCenterPage({
  students = [],
  schedules = [],
  competitions = [],
  attendanceLogs = [],
  leagueMatches = [],
  achievements = [],
  playerJournals = [],
  assessments = [],
}) {
  const { toast } = useFeedback();
  const reportRef = useRef(null);

  const [noticeType, setNoticeType] = useState('training'); // 'training' | 'weather' | 'competition'
  const [bilingual, setBilingual] = useState(true);
  const [selectedScheduleId, setSelectedScheduleId] = useState(schedules[0]?.id || '');
  const [selectedCompId, setSelectedCompId] = useState(competitions[0]?.id || '');
  const [weatherSignal, setWeatherSignal] = useState('八號熱帶氣旋警告訊號 / 黑色暴雨警告');
  const [customNoticeText, setCustomNoticeText] = useState('');

  // 家長學期報告
  const [reportStudentId, setReportStudentId] = useState(students[0]?.id || '');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const sortedSchedules = useMemo(
    () => [...schedules].sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [schedules]
  );

  const selectedSchedule = useMemo(
    () => sortedSchedules.find((s) => s.id === selectedScheduleId) || sortedSchedules[0] || null,
    [sortedSchedules, selectedScheduleId]
  );

  const selectedCompetition = useMemo(
    () => competitions.find((c) => c.id === selectedCompId) || competitions[0] || null,
    [competitions, selectedCompId]
  );

  const generatedNotice = useMemo(() => {
    if (noticeType === 'training') {
      return buildTrainingNotice({ schedule: selectedSchedule, bilingual });
    }
    if (noticeType === 'weather') {
      return buildWeatherCancelNotice({ schedule: selectedSchedule, weatherSignal, bilingual });
    }
    const rosterNames = selectedCompetition?.rsvps
      ? Object.values(selectedCompetition.rsvps).map((r) => `${r.name}${r.class ? `(${r.class})` : ''}`)
      : [];
    return buildCompetitionNotice({ competition: selectedCompetition, rosterNames, bilingual });
  }, [noticeType, selectedSchedule, selectedCompetition, weatherSignal, bilingual]);

  const activeNoticeText = customNoticeText || generatedNotice;

  const attendanceAlerts = useMemo(
    () => computeAttendanceAlerts({ students, schedules, attendanceLogs }),
    [students, schedules, attendanceLogs]
  );

  const reportStudent = useMemo(
    () => students.find((s) => s.id === reportStudentId) || students[0] || null,
    [students, reportStudentId]
  );

  const studentReportSummary = useMemo(() => {
    if (!reportStudent) return null;
    const logs = attendanceLogs.filter((l) => l.studentId === reportStudent.id);
    const present = logs.filter((l) => !l.status || l.status === 'present').length;
    const late = logs.filter((l) => l.status === 'late').length;
    const excused = logs.filter((l) => l.status === 'excused').length;

    const matches = leagueMatches.filter(
      (m) => m.status === 'completed' && (m.player1Id === reportStudent.id || m.player2Id === reportStudent.id)
    );
    const wins = matches.filter((m) => m.winnerId === reportStudent.id).length;
    const myBadges = achievements.filter((a) => a.studentId === reportStudent.id);
    const latestJournal = [...playerJournals]
      .filter((j) => j.studentId === reportStudent.id)
      .slice(-1)[0] || null;
    const latestAsm = [...assessments]
      .filter((a) => a.studentId === reportStudent.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0] || null;

    return { present, late, excused, totalLogs: logs.length, matchesCount: matches.length, wins, badgesCount: myBadges.length, latestJournal, latestAsm };
  }, [reportStudent, attendanceLogs, leagueMatches, achievements, playerJournals, assessments]);

  const handleCopyText = async (text, label = '通告內容') => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`已複製${label}至剪貼簿！可直接貼上至 WhatsApp 或學校通告。`);
    } catch {
      toast.error('剪貼簿權限受阻，請手動全選複製。');
    }
  };

  const handleShareWhatsApp = (text) => {
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleExportParentPdf = async () => {
    if (!reportRef.current || !reportStudent) return;
    setIsExportingPdf(true);
    try {
      const [{ toJpeg }, { default: jsPDF }] = await Promise.all([
        import('html-to-image'),
        import('jspdf'),
      ]);
      const dataUrl = await toJpeg(reportRef.current, {
        quality: 0.95,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
      });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pdfWidth = 210;
      const imgProps = pdf.getImageProperties(dataUrl);
      const pdfHeight = Math.min(297, (imgProps.height * pdfWidth) / imgProps.width);
      pdf.addImage(dataUrl, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`${reportStudent.name}_家長壁球表現報告_${new Date().toISOString().split('T')[0]}.pdf`);
      toast.success(`已匯出 ${reportStudent.name} 的家長表現報告 PDF！`);
    } catch (err) {
      console.error('Parent PDF export failed:', err);
      toast.error('匯出 PDF 失敗，請稍後再試。');
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 max-w-6xl mx-auto">
      <PageHeader
        title="家長通告與學員報告"
        subtitle="一鍵產生中英雙語 WhatsApp／通告、追蹤缺席關心名單，並匯出個別家長學期表現 PDF 報告"
        icon={Mail}
      />

      {/* 區塊 1: 家長通告產生器 */}
      <Card className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <h3 className="text-base sm:text-lg font-bold text-[#0B1B3A] flex items-center gap-2">
            <MessageCircle className="text-emerald-600" size={18} /> 一鍵家長通告 / WhatsApp 產生器
          </h3>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={bilingual}
              onChange={(e) => {
                setBilingual(e.target.checked);
                setCustomNoticeText('');
              }}
              className="rounded accent-[#0B1B3A]"
            />
            中英雙語版本 (Bilingual)
          </label>
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200/70 flex-wrap gap-0.5">
          {[
            { id: 'training', label: '訓練提醒', icon: CalendarIcon },
            { id: 'weather', label: '惡劣天氣取消', icon: CloudRain },
            { id: 'competition', label: '比賽出賽通知', icon: Trophy },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setNoticeType(item.id);
                setCustomNoticeText('');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
                noticeType === item.id
                  ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs'
                  : 'text-slate-500 font-medium hover:text-slate-800'
              }`}
            >
              <item.icon size={14} /> {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(noticeType === 'training' || noticeType === 'weather') && (
            <div>
              <label className="text-xs text-slate-400 uppercase block mb-1.5">選擇訓練課堂</label>
              <select
                value={selectedSchedule?.id || ''}
                onChange={(e) => {
                  setSelectedScheduleId(e.target.value);
                  setCustomNoticeText('');
                }}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
              >
                {sortedSchedules.length === 0 && <option value="">尚無日程資料</option>}
                {sortedSchedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.date} — {s.trainingClass} ({s.time || '16:00'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {noticeType === 'weather' && (
            <div>
              <label className="text-xs text-slate-400 uppercase block mb-1.5">天文台警告訊號</label>
              <input
                type="text"
                value={weatherSignal}
                onChange={(e) => {
                  setWeatherSignal(e.target.value);
                  setCustomNoticeText('');
                }}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
              />
            </div>
          )}

          {noticeType === 'competition' && (
            <div className="md:col-span-2">
              <label className="text-xs text-slate-400 uppercase block mb-1.5">選擇賽事公告</label>
              <select
                value={selectedCompetition?.id || ''}
                onChange={(e) => {
                  setSelectedCompId(e.target.value);
                  setCustomNoticeText('');
                }}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
              >
                {competitions.length === 0 && <option value="">尚無比賽公告</option>}
                {competitions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.date} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <textarea
          rows={9}
          value={activeNoticeText}
          onChange={(e) => setCustomNoticeText(e.target.value)}
          className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium text-slate-700 leading-relaxed outline-none focus:border-blue-500"
        />

        <div className="flex flex-wrap gap-2.5 justify-end">
          <button
            type="button"
            onClick={() => handleCopyText(activeNoticeText)}
            className="px-4 py-2.5 bg-white border border-slate-200/90 text-[#0B1B3A] rounded-xl text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
          >
            <Copy size={14} /> 複製通告文字
          </button>
          <button
            type="button"
            onClick={() => handleShareWhatsApp(activeNoticeText)}
            className="px-4 py-2.5 bg-[#0B1B3A] text-white rounded-xl text-xs font-semibold hover:bg-[#132954] flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Share2 size={14} className="text-[#F3D98B]" /> 開啟 WhatsApp 發送
          </button>
        </div>
      </Card>

      {/* 區塊 2: 缺席家長關心跟進名單 */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base sm:text-lg font-bold text-[#0B1B3A] flex items-center gap-2">
            <AlertTriangle className="text-amber-500" size={18} /> 出席關懷名單（需跟進家長）
          </h3>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 tabular-nums">
            {attendanceAlerts.length} 位待關懷
          </span>
        </div>

        {attendanceAlerts.length === 0 ? (
          <div className="py-8 text-center text-emerald-700 text-sm font-medium flex flex-col items-center gap-2">
            <CheckCircle2 size={28} />
            <p>目前所有已編班學員出席率皆達標，沒有連續缺席紀錄。</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {attendanceAlerts.map((item) => {
              const followUpMsg = `各位家長您好，這裡是正覺壁球校隊教練。留意到 ${item.student.name} (${item.student.class}) 最近已連續缺席 ${item.consecutiveAbsences} 堂訓練，特此致電／訊息關心同學近況。如有任何需要協助或請假安排，歡迎隨時回覆通知我們。謝謝！`;
              return (
                <div
                  key={item.student.id}
                  className="p-4 rounded-xl bg-amber-50/40 border border-amber-200/80 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-[#0B1B3A] text-sm">
                      {item.student.name} <span className="text-xs font-normal text-slate-500">({item.student.class})</span>
                    </p>
                    <p className="text-xs text-amber-800 mt-0.5 tabular-nums">
                      連續缺席 {item.consecutiveAbsences} 堂 · 出席率 {item.rate ?? '-'}%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(followUpMsg, `${item.student.name} 關懷訊息`)}
                    className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 shrink-0 transition-colors"
                  >
                    複製關懷訊息
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* 區塊 3: 家長學期表現報告 PDF */}
      <Card className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <h3 className="text-base sm:text-lg font-bold text-[#0B1B3A] flex items-center gap-2">
            <UserCheck className="text-[#C9A227]" size={18} /> 學員家長表現報告 (A4 PDF)
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportStudent?.id || ''}
              onChange={(e) => setReportStudentId(e.target.value)}
              className="px-3.5 py-2 bg-white border border-slate-300/90 rounded-xl text-xs sm:text-sm font-semibold text-[#0B1B3A] outline-none focus:border-[#0B1B3A]"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.class} — {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleExportParentPdf}
              disabled={!reportStudent || isExportingPdf}
              className="px-4 py-2 bg-[#0B1B3A] text-white rounded-xl text-xs font-semibold hover:bg-[#132954] flex items-center gap-1.5 shadow-xs disabled:opacity-50 transition-colors"
            >
              {isExportingPdf ? <Loader2 size={14} className="animate-spin text-[#F3D98B]" /> : <FileDown size={14} className="text-[#F3D98B]" />}
              下載家長報告 PDF
            </button>
          </div>
        </div>

        {reportStudent && studentReportSummary && (
          <div
            ref={reportRef}
            className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 max-w-3xl mx-auto"
          >
            <div className="flex items-center justify-between border-b-2 border-[#0B1B3A] pb-4">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-[#B8901E] font-bold">
                  BCKLAS PRIMARY SCHOOL SQUASH TEAM
                </p>
                <h4 className="text-xl sm:text-2xl font-bold text-[#0B1B3A] mt-1">學生壁球校隊家長表現報告</h4>
              </div>
              <div className="text-right text-xs text-slate-500">
                <p>報告日期：{new Date().toLocaleDateString()}</p>
                <p className="font-bold text-[#0B1B3A] text-base mt-1">
                  {reportStudent.name} ({reportStudent.class} {reportStudent.classNo})
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-[11px] text-slate-500 font-medium">所屬訓練班</p>
                <p className="text-sm font-bold text-[#0B1B3A] mt-1">{reportStudent.squashClass || '未編班'}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                <p className="text-[11px] text-emerald-700 font-medium">出席 / 遲到 / 請假</p>
                <p className="text-base font-bold text-emerald-900 mt-1 tabular-nums">
                  {studentReportSummary.present} / {studentReportSummary.late} / {studentReportSummary.excused}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-[11px] text-slate-500 font-medium">校內積分 / 章別</p>
                <p className="text-base font-bold text-[#0B1B3A] mt-1 tabular-nums">
                  {reportStudent.points || 0} 分 · {reportStudent.badge || '無'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
                <p className="text-[11px] text-amber-800 font-medium">完賽 / 勝場 / 勳章</p>
                <p className="text-base font-bold text-amber-900 mt-1 tabular-nums">
                  {studentReportSummary.matchesCount}場 · {studentReportSummary.wins}勝 · {studentReportSummary.badgesCount}徽章
                </p>
              </div>
            </div>

            {studentReportSummary.latestAsm && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                <p className="text-xs font-bold text-[#0B1B3A]">
                  最新綜合能力評估（{studentReportSummary.latestAsm.date}）
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-600 tabular-nums">
                  <span>折返跑：{studentReportSummary.latestAsm.shuttleRun || '-'}</span>
                  <span>握力：{studentReportSummary.latestAsm.gripStrength || '-'}</span>
                  <span>正手直線：{studentReportSummary.latestAsm.fhDrive || '-'}</span>
                  <span>反手直線：{studentReportSummary.latestAsm.bhDrive || '-'}</span>
                </div>
              </div>
            )}

            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
              <p className="text-xs font-bold text-[#0B1B3A]">教練評語與成長紀錄</p>
              <p className="text-sm text-slate-700 leading-relaxed">
                {studentReportSummary.latestJournal?.coachContent ||
                  '同學於訓練期間表現積極投入，請繼續保持規律練習與良好體育精神！'}
              </p>
            </div>

            {reportStudent.seasonGoal && (
              <div className="p-4 rounded-xl bg-emerald-50/40 border border-emerald-200/70 space-y-1">
                <p className="text-xs font-bold text-emerald-800">學員本季個人目標</p>
                <p className="text-sm text-slate-700">{reportStudent.seasonGoal}</p>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
