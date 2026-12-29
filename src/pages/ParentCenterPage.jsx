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
    <div className="space-y-8 animate-in fade-in duration-500 font-bold">
      <PageHeader
        title="家長通告與學員報告"
        subtitle="一鍵產生中英雙語 WhatsApp／通告、追蹤缺席關心名單，並匯出個別家長學期表現 PDF 報告"
        icon={Mail}
      />

      {/* 區塊 1: 家長通告產生器 */}
      <Card className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
          <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <MessageCircle className="text-emerald-600" size={22} /> 一鍵家長通告 / WhatsApp 產生器
          </h3>
          <label className="inline-flex items-center gap-2 text-xs font-black text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={bilingual}
              onChange={(e) => {
                setBilingual(e.target.checked);
                setCustomNoticeText('');
              }}
              className="rounded text-blue-600"
            />
            中英雙語版本 (Bilingual)
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'training', label: '訓練提醒', icon: CalendarIcon },
            { id: 'weather', label: '惡劣天氣取消', icon: CloudRain },
            { id: 'competition', label: '比賽出賽通知', icon: Trophy },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setNoticeType(item.id);
                setCustomNoticeText('');
              }}
              className={`px-4 py-2.5 rounded-2xl text-xs font-black flex items-center gap-2 transition-all ${
                noticeType === item.id
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <item.icon size={15} /> {item.label}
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

        <div className="flex flex-wrap gap-3 justify-end">
          <button
            onClick={() => handleCopyText(activeNoticeText)}
            className="px-5 py-3 bg-slate-900 text-white rounded-2xl text-xs font-black hover:bg-slate-800 flex items-center gap-2"
          >
            <Copy size={15} /> 複製通告文字
          </button>
          <button
            onClick={() => handleShareWhatsApp(activeNoticeText)}
            className="px-5 py-3 bg-emerald-600 text-white rounded-2xl text-xs font-black hover:bg-emerald-700 flex items-center gap-2 shadow-md shadow-emerald-100"
          >
            <Share2 size={15} /> 開啟 WhatsApp 發送
          </button>
        </div>
      </Card>

      {/* 區塊 2: 缺席家長關心跟進名單 */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <AlertTriangle className="text-amber-500" size={22} /> 出席關懷名單（需跟進家長）
          </h3>
          <span className="text-xs font-black px-3 py-1 rounded-full bg-amber-50 text-amber-700">
            {attendanceAlerts.length} 位待關懷
          </span>
        </div>

        {attendanceAlerts.length === 0 ? (
          <div className="py-8 text-center text-emerald-600 text-sm flex flex-col items-center gap-2">
            <CheckCircle2 size={32} />
            <p>太棒了！目前所有已編班學員出席率皆達標，沒有連續缺席紀錄。</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {attendanceAlerts.map((item) => {
              const followUpMsg = `各位家長您好，這裡是正覺壁球校隊教練。留意到 ${item.student.name} (${item.student.class}) 最近已連續缺席 ${item.consecutiveAbsences} 堂訓練，特此致電／訊息關心同學近況。如有任何需要協助或請假安排，歡迎隨時回覆通知我們。謝謝！`;
              return (
                <div
                  key={item.student.id}
                  className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-black text-slate-800">
                      {item.student.name} <span className="text-xs text-slate-500">({item.student.class})</span>
                    </p>
                    <p className="text-xs text-amber-700 mt-0.5">
                      連續缺席 {item.consecutiveAbsences} 堂 · 出席率 {item.rate ?? '-'}%
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopyText(followUpMsg, `${item.student.name} 關懷訊息`)}
                    className="px-3.5 py-2 bg-white border border-amber-300 text-amber-800 rounded-xl text-xs font-black hover:bg-amber-100 shrink-0"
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
          <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <UserCheck className="text-blue-600" size={22} /> 學員家長表現報告 (A4 PDF)
          </h3>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={reportStudent?.id || ''}
              onChange={(e) => setReportStudentId(e.target.value)}
              className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.class} — {s.name}
                </option>
              ))}
            </select>
            <button
              onClick={handleExportParentPdf}
              disabled={!reportStudent || isExportingPdf}
              className="px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-black hover:bg-blue-700 flex items-center gap-2 shadow-md disabled:opacity-50"
            >
              {isExportingPdf ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
              下載家長報告 PDF
            </button>
          </div>
        </div>

        {reportStudent && studentReportSummary && (
          <div
            ref={reportRef}
            className="bg-white border-2 border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6 max-w-3xl mx-auto"
          >
            <div className="flex items-center justify-between border-b-2 border-blue-600 pb-4">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-blue-600 font-black">
                  BCKLAS PRIMARY SCHOOL SQUASH TEAM
                </p>
                <h4 className="text-2xl font-black text-slate-800 mt-1">學生壁球校隊家長表現報告</h4>
              </div>
              <div className="text-right text-xs text-slate-500">
                <p>報告日期：{new Date().toLocaleDateString()}</p>
                <p className="font-black text-slate-800 text-base mt-1">
                  {reportStudent.name} ({reportStudent.class} {reportStudent.classNo})
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-slate-50 border">
                <p className="text-[11px] text-slate-400">所屬訓練班</p>
                <p className="text-sm font-black text-slate-800 mt-1">{reportStudent.squashClass || '未編班'}</p>
              </div>
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-100">
                <p className="text-[11px] text-emerald-700">出席 / 遲到 / 請假</p>
                <p className="text-base font-black text-emerald-800 mt-1">
                  {studentReportSummary.present} / {studentReportSummary.late} / {studentReportSummary.excused}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-blue-50 border border-blue-100">
                <p className="text-[11px] text-blue-700">校內積分 / 章別</p>
                <p className="text-base font-black text-blue-800 mt-1">
                  {reportStudent.points || 0} 分 · {reportStudent.badge || '無'}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-100">
                <p className="text-[11px] text-amber-700">完賽 / 勝場 / 勳章</p>
                <p className="text-base font-black text-amber-800 mt-1">
                  {studentReportSummary.matchesCount}場 · {studentReportSummary.wins}勝 · {studentReportSummary.badgesCount}徽章
                </p>
              </div>
            </div>

            {studentReportSummary.latestAsm && (
              <div className="p-4 rounded-2xl bg-slate-50 border space-y-2">
                <p className="text-xs font-black text-slate-700">
                  最新綜合能力評估（{studentReportSummary.latestAsm.date}）
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-600">
                  <span>折返跑：{studentReportSummary.latestAsm.shuttleRun || '-'}</span>
                  <span>握力：{studentReportSummary.latestAsm.gripStrength || '-'}</span>
                  <span>正手直線：{studentReportSummary.latestAsm.fhDrive || '-'}</span>
                  <span>反手直線：{studentReportSummary.latestAsm.bhDrive || '-'}</span>
                </div>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-blue-50/40 border border-blue-100 space-y-1.5">
              <p className="text-xs font-black text-blue-700">教練評語與成長紀錄</p>
              <p className="text-sm text-slate-700 leading-relaxed">
                {studentReportSummary.latestJournal?.coachContent ||
                  '同學於訓練期間表現積極投入，請繼續保持規律練習與良好體育精神！'}
              </p>
            </div>

            {reportStudent.seasonGoal && (
              <div className="p-4 rounded-2xl bg-emerald-50/40 border border-emerald-100 space-y-1">
                <p className="text-xs font-black text-emerald-700">學員本季個人目標</p>
                <p className="text-sm text-slate-700">{reportStudent.seasonGoal}</p>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
