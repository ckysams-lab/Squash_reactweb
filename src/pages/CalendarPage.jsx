// src/pages/CalendarPage.jsx (Version 4.0 - Training RSVP / Leave Application & Live Detail Modal)

import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Calendar as CalendarIcon, CalendarPlus, Clock, MapPin, Upload, Filter, ChevronDown,
    Trash2, User, CheckCircle2, AlertCircle, X, Copy
} from 'lucide-react';
import { Calendar, dayjsLocalizer } from 'react-big-calendar';
import dayjs from 'dayjs';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import { doc, updateDoc } from 'firebase/firestore';

import { PageHeader, Card } from '../components/ui.jsx';
import TemplateDownloader from '../components/TemplateDownloader.jsx';
import { db, auth } from '../firebase';
import { APP_ID } from '../config';
import { useFeedback } from '../context/FeedbackContext';
import { isStudentInTrainingClass } from '../features/classes/model';
import { getHkTodayStr } from '../utils/helpers';
import { buildSchedulesIcs, downloadIcsFile } from '../utils/ical';
import { findUnrespondedStudents, buildRsvpReminderWhatsApp } from '../features/fitness/benchmarks';

const localizer = dayjsLocalizer(dayjs);

export default function CalendarPage({
    role,
    currentUserInfo,
    students = [],
    schedules = [],
    uniqueTrainingClasses,
    handleCSVImportSchedules,
    deleteItem,
    appId = APP_ID
}) {
    const navigate = useNavigate();
    const { toast, promptDialog } = useFeedback();
    const [selectedScheduleId, setSelectedScheduleId] = useState(null);
    const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');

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

    // 始終由即時 schedules 陣列取得最新資料（讓學員點擊報名/請假後立即反映於畫面）
    const activeSchedule = useMemo(
        () => schedules.find((s) => s.id === selectedScheduleId) || null,
        [schedules, selectedScheduleId]
    );

    const handleStudentTrainingRsvp = async (schedule, status) => {
        const uid = auth.currentUser?.uid;
        if (!uid || role !== 'student') return;

        let reason = '';
        if (status === 'excused') {
            const inputReason = await promptDialog({
                title: '申請訓練請假',
                message: `請輸入 ${schedule.date}（${schedule.trainingClass}）的請假原因：`,
                placeholder: '例如：身體不適 / 補習 / 校內測驗',
                required: true,
            });
            if (inputReason === null) return;
            reason = inputReason.trim();
        }

        try {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'schedules', schedule.id), {
                [`rsvps.${uid}`]: {
                    studentId: currentUserInfo?.id || uid,
                    name: currentUserInfo?.name || '學員',
                    class: currentUserInfo?.class || '',
                    status, // 'attending' | 'excused'
                    reason,
                    updatedAt: new Date().toISOString(),
                },
            });
            toast.success(status === 'attending' ? '已登記出席此堂訓練！' : '已送出請假通知予教練！');
        } catch (err) {
            console.error('Training RSVP update failed:', err);
            toast.error('更新狀態失敗，請檢查網路連線。');
        }
    };

    const CustomToolbar = (toolbar) => {
        const goToBack = () => toolbar.onNavigate('PREV');
        const goToNext = () => toolbar.onNavigate('NEXT');
        const goToCurrent = () => toolbar.onNavigate('TODAY');

        return (
            <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4 p-2 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="flex gap-2">
                    <button onClick={goToBack} className="p-2 hover:bg-white hover:shadow-sm rounded-xl transition-all text-slate-500 font-bold">&lt;</button>
                    <button onClick={goToCurrent} className="px-4 py-2 hover:bg-white hover:shadow-sm rounded-xl transition-all text-blue-600 font-black">今天</button>
                    <button onClick={goToNext} className="p-2 hover:bg-white hover:shadow-sm rounded-xl transition-all text-slate-500 font-bold">&gt;</button>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-slate-800">{toolbar.label}</h3>
                <div className="flex gap-2">
                    {['month', 'week', 'agenda'].map(view => (
                        <button 
                            key={view} 
                            onClick={() => toolbar.onView(view)} 
                            className={`px-4 py-2 rounded-xl transition-all font-bold text-xs sm:text-sm ${toolbar.view === view ? 'bg-blue-600 text-white shadow-md' : 'text-slate-500 hover:bg-white hover:shadow-sm'}`}
                        >
                            {view === 'month' ? '月' : view === 'week' ? '週' : '列表'}
                        </button>
                    ))}
                </div>
            </div>
        );
    };

    const currentUid = auth.currentUser?.uid;
    const myRsvp = activeSchedule && currentUid ? activeSchedule.rsvps?.[currentUid] : null;
    const activeRsvpEntries = activeSchedule ? Object.values(activeSchedule.rsvps || {}) : [];
    const attendingList = activeRsvpEntries.filter((r) => r.status === 'attending');
    const excusedList = activeRsvpEntries.filter((r) => r.status === 'excused');
    const unrespondedList = useMemo(() => {
        if (!activeSchedule || role !== 'admin') return [];
        const classRoster = activeSchedule.trainingClass
            ? students.filter((s) => isStudentInTrainingClass(s, activeSchedule.trainingClass))
            : students;
        const targetPool = classRoster.length > 0 ? classRoster : students;
        return findUnrespondedStudents(targetPool, activeSchedule.rsvps || {});
    }, [activeSchedule, role, students]);

    const WEEKDAY_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
    const formatWeekday = (dateStr) => {
        if (!dateStr) return '';
        const d = new Date(`${dateStr}T00:00:00`);
        return Number.isNaN(d.getTime()) ? '' : WEEKDAY_ZH[d.getDay()];
    };

    const copyTextToClipboard = async (text, successMsg) => {
        try {
            await navigator.clipboard.writeText(text);
            toast.success(successMsg);
        } catch {
            toast.error('瀏覽器無法自動複製，請確認網站權限後重試。');
        }
    };

    const handleCopyWeeklyWhatsApp = () => {
        const now = new Date();
        const startStr = getHkTodayStr(now);
        const endStr = getHkTodayStr(new Date(now.getTime() + 7 * 86400000));

        const upcoming = schedules
            .filter((s) => {
                if (!s.date || s.date < startStr || s.date > endStr) return false;
                if (selectedClassFilter && selectedClassFilter !== 'ALL') {
                    return s.trainingClass === selectedClassFilter;
                }
                return true;
            })
            .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));

        if (upcoming.length === 0) {
            toast.info('未來 7 天內暫無符合條件的訓練日程。');
            return;
        }

        const scopeLabel = selectedClassFilter && selectedClassFilter !== 'ALL' ? `（${selectedClassFilter}）` : '';
        const lines = [
            `📅 壁球隊訓練時間表${scopeLabel}`,
            `（${startStr} 至 ${endStr}）`,
            '',
            ...upcoming.map((s) => {
                const wd = formatWeekday(s.date);
                return `• ${s.date} (${wd}) ${s.time || '時間待定'}｜${s.trainingClass || '壁球訓練'}\n  📍 ${s.location || '學校壁球場'}`;
            }),
            '',
            '提醒：請準時出席，自備壁球拍、護目鏡、無痕運動鞋及足夠飲用水。如需請假請提前於系統通知教練。',
        ];
        copyTextToClipboard(lines.join('\n'), `已複製未來 7 天課表（共 ${upcoming.length} 堂），可直接貼到 WhatsApp！`);
    };

    const handleCopySingleScheduleWhatsApp = (s) => {
        if (!s) return;
        const wd = formatWeekday(s.date);
        const lines = [
            `📣 壁球訓練提醒：${s.trainingClass || '壁球訓練'}`,
            `🗓 日期：${s.date} (${wd})`,
            `⏰ 時間：${s.time || '時間待定'}`,
            `📍 地點：${s.location || '學校壁球場'}`,
            '',
            '請準時出席並帶齊裝備，如需請假請提前於系統申請。',
        ];
        copyTextToClipboard(lines.join('\n'), '已複製此堂訓練通知，可直接貼到 WhatsApp 群組！');
    };

    const handleExportUpcomingIcs = () => {
        const todayStr = getHkTodayStr();
        const upcoming = schedules
            .filter((s) => {
                if (!s.date || s.date < todayStr) return false;
                if (selectedClassFilter && selectedClassFilter !== 'ALL') {
                    return s.trainingClass === selectedClassFilter;
                }
                if (role === 'student' && currentUserInfo?.squashClass) {
                    return isStudentInTrainingClass(currentUserInfo, s.trainingClass);
                }
                return true;
            })
            .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));

        if (upcoming.length === 0) {
            toast.info('目前篩選範圍內暫無未來的訓練課堂可匯出。');
            return;
        }

        const label =
            selectedClassFilter && selectedClassFilter !== 'ALL'
                ? selectedClassFilter
                : role === 'student' && currentUserInfo?.name
                ? `${currentUserInfo.name}專屬課表`
                : '全隊訓練課表';
        const ics = buildSchedulesIcs(upcoming, { calendarName: `正覺壁球 — ${label}` });
        downloadIcsFile(ics, `正覺壁球_${label}_${todayStr}.ics`);
        toast.success(`已匯出 ${upcoming.length} 堂訓練至日曆檔（.ics）！開啟即可一鍵加入 iPhone / Google 日曆並開啟自動提醒。`);
    };

    const handleExportSingleScheduleIcs = (s) => {
        if (!s) return;
        const ics = buildSchedulesIcs([s], { calendarName: `正覺壁球 — ${s.trainingClass || '壁球訓練'}` });
        downloadIcsFile(ics, `壁球訓練_${s.date}_${s.trainingClass || '校隊'}.ics`);
        toast.success('已下載此堂日曆檔（.ics），點擊開啟即可加入手機日曆！');
    };

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            <PageHeader 
                title="訓練日程表" 
                subtitle="點擊日曆課程可查看詳情、報名出席或預先向教練請假" 
                icon={CalendarIcon} 
            />

            <Card className="flex flex-col lg:flex-row items-center justify-between gap-4 sm:gap-6 overflow-visible">
                <div className="flex-1 w-full flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1 sm:flex-none sm:w-64">
                        <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16}/>
                        <select 
                            value={selectedClassFilter} 
                            onChange={(e) => setSelectedClassFilter(e.target.value)} 
                            className="w-full pl-10 pr-9 py-2.5 sm:py-3 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-700 appearance-none cursor-pointer hover:bg-slate-50 focus:border-[#0B1B3A] outline-none transition-colors"
                        >
                            {uniqueTrainingClasses.map(cls => (
                                <option key={cls} value={cls}>{cls === 'ALL' ? '顯示所有班別' : cls}</option>
                            ))}
                        </select>
                        <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15}/>
                    </div>
                    <button
                        type="button"
                        onClick={handleExportUpcomingIcs}
                        className="bg-[#0B1B3A] text-white px-4 py-2.5 sm:py-3 rounded-xl hover:bg-[#132954] shadow-xs flex items-center justify-center gap-2 transition-colors font-semibold text-xs sm:text-sm active:scale-[0.99]"
                        title="下載 .ics 日曆檔，一鍵將未來訓練匯入家長或學員的 iPhone / Google 日曆（含自動提醒）"
                    >
                        <CalendarPlus size={16} className="text-[#F3D98B]" /> 匯入家長手機日曆 (.ics)
                    </button>
                </div>

                {role === 'admin' && (
                    <div className="flex w-full lg:w-auto flex-col sm:flex-row gap-3 sm:gap-3">
                        <button
                            type="button"
                            onClick={handleCopyWeeklyWhatsApp}
                            className="bg-emerald-600 text-white px-5 py-3.5 sm:py-4 rounded-2xl hover:bg-emerald-700 shadow-sm flex items-center justify-center gap-2 transition-all font-bold text-sm active:scale-95"
                            title="一鍵複製未來 7 天課表文字，直接貼到 WhatsApp 家長群"
                        >
                            <Copy size={16}/> 複製本週 WhatsApp 課表
                        </button>
                        <TemplateDownloader type="schedule" />
                        <label className="bg-slate-800 text-white px-6 sm:px-7 py-3.5 sm:py-4 rounded-2xl cursor-pointer hover:bg-slate-700 shadow-lg flex items-center justify-center gap-2 transition-all font-bold text-sm active:scale-95">
                            <Upload size={18}/> 批量匯入日程
                            <input type="file" className="hidden" accept=".csv" onChange={handleCSVImportSchedules}/>
                        </label>
                    </div>
                )}
            </Card>

            <Card className="h-[650px] sm:h-[780px] flex flex-col" noPadding>
                <div className="flex-1 p-3 sm:p-6">
                    <Calendar
                        localizer={localizer}
                        events={calendarEvents}
                        startAccessor="start"
                        endAccessor="end"
                        style={{ height: '100%' }}
                        views={['month', 'week', 'agenda']}
                        components={{ toolbar: CustomToolbar }}
                        onSelectEvent={(event) => setSelectedScheduleId(event.resource?.id)}
                        eventPropGetter={(event) => {
                            let bgColor = '#3b82f6'; 
                            if (event.resource.trainingClass?.includes('精英') || event.resource.trainingClass?.includes('校隊')) bgColor = '#f59e0b'; 
                            if (event.resource.trainingClass?.includes('興趣') || event.resource.trainingClass?.includes('初班')) bgColor = '#10b981'; 
                            
                            return {
                                style: {
                                    backgroundColor: bgColor, borderRadius: '8px', opacity: 0.92, color: 'white', border: 'none',
                                    display: 'block', fontWeight: 'bold', fontSize: '12px', padding: '2px 6px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                                }
                            };
                        }}
                        messages={{ next: "下一個", previous: "上一個", today: "今天", month: "月", week: "週", day: "日", agenda: "列表", date: "日期", time: "時間", event: "訓練班" }}
                    />
                </div>
            </Card>

            {/* 訓練詳情與出席報名 / 請假 Modal */}
            {activeSchedule && (
                <div className="fixed inset-0 z-[300] bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in" onClick={() => setSelectedScheduleId(null)}>
                    <div className="bg-white rounded-3xl sm:rounded-[2.5rem] w-full max-w-lg p-6 sm:p-9 shadow-2xl relative max-h-[90vh] overflow-y-auto space-y-6" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-start justify-between gap-4">
                            <h3 className="text-xl sm:text-2xl font-black text-slate-800 flex items-center gap-3">
                                <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0"></span>
                                {activeSchedule.trainingClass} 訓練詳情
                            </h3>
                            <button onClick={() => setSelectedScheduleId(null)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="space-y-3 text-sm sm:text-base bg-slate-50 p-5 rounded-2xl border border-slate-100">
                            <div className="flex items-center gap-3"><CalendarIcon size={18} className="text-slate-400"/><span className="font-bold">{activeSchedule.date}</span></div>
                            <div className="flex items-center gap-3"><Clock size={18} className="text-slate-400"/><span className="font-bold">{activeSchedule.time || '16:00'}</span></div>
                            <div className="flex items-center gap-3"><MapPin size={18} className="text-slate-400"/><span className="font-bold">{activeSchedule.location}</span></div>
                            {activeSchedule.coach && (
                                <div className="flex items-center gap-3"><User size={18} className="text-slate-400"/><span className="font-bold">{activeSchedule.coach}</span></div>
                            )}
                            {activeSchedule.notes && (
                                <div className="pt-3 border-t border-slate-200/70 text-xs sm:text-sm text-slate-600">{activeSchedule.notes}</div>
                            )}
                            <div className="pt-3 border-t border-slate-200/70">
                                <button
                                    type="button"
                                    onClick={() => handleExportSingleScheduleIcs(activeSchedule)}
                                    className="w-full py-2.5 px-3.5 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-100 text-[#0B1B3A] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                                >
                                    <CalendarPlus size={14} className="text-[#B8901E]" /> 加入手機日曆（含課前提醒）
                                </button>
                            </div>
                        </div>

                        {/* 學員專屬：報名出席 / 申請請假 */}
                        {role === 'student' && (
                            <div className="space-y-3">
                                <p className="text-xs font-black text-slate-400 uppercase tracking-widest">我的出席狀態回報</p>
                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => handleStudentTrainingRsvp(activeSchedule, 'attending')}
                                        className={`py-3.5 px-4 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-all ${
                                            myRsvp?.status === 'attending'
                                                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-200'
                                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                                        }`}
                                    >
                                        <CheckCircle2 size={17} /> 準時出席
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleStudentTrainingRsvp(activeSchedule, 'excused')}
                                        className={`py-3.5 px-4 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-all ${
                                            myRsvp?.status === 'excused'
                                                ? 'bg-purple-600 text-white shadow-lg shadow-purple-200'
                                                : 'bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200'
                                        }`}
                                    >
                                        <AlertCircle size={17} /> 申請請假
                                    </button>
                                </div>
                                {myRsvp?.status === 'excused' && myRsvp.reason && (
                                    <p className="text-xs text-purple-700 bg-purple-50 px-3.5 py-2 rounded-xl">
                                        已登記請假原因：{myRsvp.reason}
                                    </p>
                                )}
                            </div>
                        )}

                        {/* 出席與請假名單摘要（僅教練可見具體名單，避免學員得知其他同學所屬班別） */}
                        {role === 'admin' && (
                            <div className="space-y-3 pt-2 border-t border-slate-100">
                                <div className="flex items-center justify-between text-xs font-black text-slate-500">
                                    <span>已回報出席：{attendingList.length} 人</span>
                                    <span>請假：{excusedList.length} 人</span>
                                </div>
                                {attendingList.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {attendingList.map((r, i) => (
                                            <span key={i} className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-full text-xs font-bold">
                                                {r.name} {r.class ? `(${r.class})` : ''}
                                            </span>
                                        ))}
                                    </div>
                                )}
                                {excusedList.length > 0 && (
                                    <div className="space-y-1.5 bg-purple-50/70 p-3.5 rounded-2xl border border-purple-100">
                                        <p className="text-[11px] font-black text-purple-800">請假名單與原因：</p>
                                        {excusedList.map((r, i) => (
                                            <p key={i} className="text-xs text-purple-700">
                                                • {r.name} ({r.class})：{r.reason || '未填寫原因'}
                                            </p>
                                        ))}
                                    </div>
                                )}
                                {unrespondedList.length > 0 && (
                                    <div className="space-y-2 bg-amber-50/80 p-3.5 rounded-2xl border border-amber-200">
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-[11px] font-black text-amber-900">
                                                ⏳ 尚未回覆 ({unrespondedList.length} 人)
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    copyTextToClipboard(
                                                        buildRsvpReminderWhatsApp({
                                                            title: activeSchedule.trainingClass || '壁球訓練',
                                                            date: activeSchedule.date,
                                                            time: activeSchedule.time,
                                                            location: activeSchedule.location,
                                                            unrespondedStudents: unrespondedList,
                                                        }),
                                                        `已複製 ${unrespondedList.length} 位未回覆名單催促訊息，可直接貼到 WhatsApp！`
                                                    )
                                                }
                                                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black flex items-center gap-1"
                                            >
                                                <Copy size={11} /> 複製催促名單
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                            {unrespondedList.map((s) => (
                                                <span key={s.id} className="px-2 py-0.5 bg-white text-amber-900 border border-amber-200 rounded-full text-[11px] font-bold">
                                                    {s.name}{s.class ? `(${s.class})` : ''}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {role === 'admin' && (
                            <div className="pt-4 border-t border-slate-100 flex flex-wrap gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => handleCopySingleScheduleWhatsApp(activeSchedule)}
                                    className="flex-1 py-3 bg-emerald-50 text-emerald-700 font-black rounded-2xl hover:bg-emerald-600 hover:text-white transition-all text-xs sm:text-sm flex items-center justify-center gap-1.5"
                                >
                                    <Copy size={15}/> 複製通知
                                </button>
                                <button
                                    onClick={() => {
                                        deleteItem('schedules', activeSchedule.id);
                                        setSelectedScheduleId(null);
                                    }}
                                    className="py-3 px-4 bg-rose-50 text-rose-600 font-black rounded-2xl hover:bg-rose-500 hover:text-white transition-all text-xs sm:text-sm flex items-center justify-center gap-1.5"
                                >
                                    <Trash2 size={15}/> 刪除
                                </button>
                                <button
                                    onClick={() => {
                                        setSelectedScheduleId(null);
                                        navigate('/admin/attendance');
                                    }}
                                    className="flex-1 py-3 bg-blue-600 text-white font-black rounded-2xl hover:bg-blue-700 transition-all shadow-md text-xs sm:text-sm"
                                >
                                    前往點名
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
