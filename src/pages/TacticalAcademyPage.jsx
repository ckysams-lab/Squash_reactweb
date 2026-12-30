// src/pages/TacticalAcademyPage.jsx — PSA 動態戰術動畫學院 ＋ 教練自訂戰術動畫編排室

import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import {
  Sparkles, PlayCircle, Plus, Save, Undo2, Trash2, BookOpen, Wand2, Loader2,
  Scale, CheckCircle2, XCircle, Trophy, RotateCcw, Flame, Bot, ClipboardCheck, Send, Activity, Radar
} from 'lucide-react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, query, orderBy, limit } from 'firebase/firestore';
import { auth } from '../firebase';
import { PageHeader, Card } from '../components/ui.jsx';
import SquashTacticsSimulator from '../components/SquashTacticsSimulator';

const SquashAiDuelArena = lazy(() => import('../components/SquashAiDuelArena'));
const SquashSwingAnalyzer = lazy(() => import('../components/SquashSwingAnalyzer'));
const MatchHawkEyeAnalyzer = lazy(() => import('../components/MatchHawkEyeAnalyzer'));
import { useFeedback } from '../context/FeedbackContext';
import {
  PSA_PRO_PATTERNS,
  WSF_REFEREE_SCENARIOS,
  SHOT_STYLE_META,
  T_POINT,
  buildAutoBallWaypoints,
} from '../features/tactics/patterns';
import { buildPlayerHeatmap } from '../features/tactics/projection3d';

const MASTERY_STORAGE_KEY = 'squash_pro_tactics_mastered_v1';

function loadMasteredIds() {
  try {
    const raw = localStorage.getItem(MASTERY_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function TacticalAcademyPage({ role, currentUserInfo = null, db, appId, students = [], tacticalShots = [] }) {
  const { toast, confirmDialog } = useFeedback();

  const [customPatterns, setCustomPatterns] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [assignBoxOpen, setAssignBoxOpen] = useState(false);
  const [assignTargetClass, setAssignTargetClass] = useState('ALL');
  const [assignNote, setAssignNote] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [academyMode, setAcademyMode] = useState('library'); // 'library' | 'referee' | 'builder'
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [activePatternId, setActivePatternId] = useState('psa-top10-farag-vs-coll');
  const [masteredIds, setMasteredIds] = useState(() => loadMasteredIds());
  const [heatmapPlayer, setHeatmapPlayer] = useState('');

  // 有真實落點紀錄的學員名單（供疊加 2D/3D 實戰熱區）
  const heatmapPlayerNames = useMemo(() => {
    const names = new Set();
    (tacticalShots || []).forEach((s) => {
      if (s?.player) names.add(String(s.player).trim());
    });
    (students || []).forEach((st) => {
      if (st?.name && names.has(st.name)) return;
    });
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [tacticalShots, students]);

  const activeHeatmapZones = useMemo(
    () => (heatmapPlayer ? buildPlayerHeatmap(tacticalShots, heatmapPlayer) : []),
    [tacticalShots, heatmapPlayer]
  );

  // WSF 裁判判罰模擬器狀態
  const [refIdx, setRefIdx] = useState(0);
  const [refAnswers, setRefAnswers] = useState({}); // { [scenarioId]: 'yes_let' | 'stroke' | 'no_let' }

  const activeRefScenario = WSF_REFEREE_SCENARIOS[refIdx] || WSF_REFEREE_SCENARIOS[0];
  const refCorrectCount = WSF_REFEREE_SCENARIOS.filter((sc) => refAnswers[sc.id] === sc.correctCall).length;
  const refAnsweredCount = Object.keys(refAnswers).length;

  const handleQuizSolved = (patternId, isCorrect) => {
    if (!isCorrect) return;
    setMasteredIds((prev) => {
      if (prev.includes(patternId)) return prev;
      const next = [...prev, patternId];
      try {
        localStorage.setItem(MASTERY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // 教練自訂動畫編排狀態
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftInitialP1, setDraftInitialP1] = useState({ x: 20, y: 118 });
  const [draftInitialP2, setDraftInitialP2] = useState({ x: 52, y: 84 });
  const [clickTool, setClickTool] = useState('shot'); // 'shot' | 'p1_start' | 'p2_start' | 'draw_p1' | 'draw_p2'
  const [draftP1Path, setDraftP1Path] = useState([]);
  const [draftP2Path, setDraftP2Path] = useState([]);
  const [draftHitter, setDraftHitter] = useState(1);
  const [draftShotType, setDraftShotType] = useState('drive');
  const [draftOutcome, setDraftOutcome] = useState('normal'); // 'normal' | 'loose' | 'error' | 'winner'
  const [draftTip, setDraftTip] = useState('');
  const [draftSteps, setDraftSteps] = useState([]);
  const [editingStepIdx, setEditingStepIdx] = useState(null); // 正在同步微調「後續跑位」的拍數索引（null = 最新一拍）
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  // 訂閱球隊自訂戰術庫
  useEffect(() => {
    if (!db || !appId) return undefined;
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'tactical_patterns');
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, isCustom: true, ...d.data() }))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setCustomPatterns(list);
      },
      (err) => console.warn('tactical_patterns listener error:', err?.message || err)
    );
    return () => unsub();
  }, [db, appId]);

  // 訂閱教練指派的戰術功課清單
  useEffect(() => {
    if (!db || !appId) return undefined;
    const colRef = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'tactical_assignments'),
      orderBy('createdAtMs', 'desc'),
      limit(40)
    );
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setAssignments(list);
      },
      (err) => console.warn('tactical_assignments listener error:', err?.message || err)
    );
    return () => unsub();
  }, [db, appId]);

  // 可指派的班別清單
  const availableClasses = useMemo(() => {
    const set = new Set();
    (students || []).forEach((s) => {
      const list = Array.isArray(s.trainingClasses) ? s.trainingClasses : s.trainingClass ? [s.trainingClass] : [];
      list.forEach((c) => { if (c) set.add(String(c).trim()); });
    });
    return [...set].sort();
  }, [students]);

  const currentUid = auth.currentUser?.uid || '';
  const myStudentClasses = useMemo(() => {
    if (!currentUserInfo) return [];
    const list = Array.isArray(currentUserInfo.trainingClasses)
      ? currentUserInfo.trainingClasses
      : currentUserInfo.trainingClass
      ? [currentUserInfo.trainingClass]
      : [];
    return list.map((c) => String(c).trim());
  }, [currentUserInfo]);

  // 篩選屬於目前學員（或教練全部）的戰術功課
  const visibleAssignments = useMemo(() => {
    if (role === 'admin') return assignments;
    return assignments.filter(
      (a) => a.targetType === 'all' || (a.targetClass && myStudentClasses.includes(a.targetClass))
    );
  }, [assignments, role, myStudentClasses]);

  const handleAssignCurrentPattern = async () => {
    if (!db || !appId || !activePattern) return;
    setIsAssigning(true);
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'tactical_assignments'), {
        patternId: activePattern.id,
        patternTitle: activePattern.title,
        targetType: assignTargetClass === 'ALL' ? 'all' : 'class',
        targetClass: assignTargetClass === 'ALL' ? '' : assignTargetClass,
        note: assignNote.trim() || '請觀看 3D 動畫並記住跑位節奏，下次練球實際演練。',
        completions: {},
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      toast.success(`已指派「${activePattern.title}」給${assignTargetClass === 'ALL' ? '全體隊員' : assignTargetClass}！`);
      setAssignNote('');
      setAssignBoxOpen(false);
    } catch (err) {
      console.error('Assign tactical homework failed:', err);
      toast.error('指派失敗，請檢查網絡連線。');
    } finally {
      setIsAssigning(false);
    }
  };

  const handleToggleLearned = async (assignment) => {
    if (!db || !appId || !currentUid) return;
    const alreadyDone = Boolean(assignment.completions?.[currentUid]);
    try {
      const ref = doc(db, 'artifacts', appId, 'public', 'data', 'tactical_assignments', assignment.id);
      await updateDoc(ref, {
        [`completions.${currentUid}`]: alreadyDone
          ? null
          : {
              studentId: currentUserInfo?.id || '',
              studentName: currentUserInfo?.name || '學員',
              completedAtMs: Date.now(),
            },
      });
      if (!alreadyDone) {
        toast.success('太棒了！已回報教練「學會這套戰術」！');
      }
    } catch (err) {
      console.error('Toggle learned failed:', err);
      toast.error('更新學習狀態失敗，請稍後再試。');
    }
  };

  const handleDeleteAssignment = async (assignment) => {
    const ok = await confirmDialog({
      title: '移除戰術功課',
      message: `確定要移除「${assignment.patternTitle}」的指派功課嗎？`,
      confirmText: '確定移除',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'tactical_assignments', assignment.id));
      toast.success('已移除該項功課。');
    } catch {
      toast.error('移除失敗。');
    }
  };

  const allPatterns = useMemo(
    () => [...customPatterns, ...PSA_PRO_PATTERNS],
    [customPatterns]
  );

  const categories = useMemo(() => {
    const rawCats = [...new Set(PSA_PRO_PATTERNS.map((p) => p.category))];
    const ordered = rawCats.includes('PSA 前十實戰')
      ? ['PSA 前十實戰', ...rawCats.filter((c) => c !== 'PSA 前十實戰')]
      : rawCats;
    const base = ['ALL', ...ordered];
    if (customPatterns.length > 0) base.splice(1, 0, '教練自訂');
    return base;
  }, [customPatterns.length]);

  const visiblePatterns = useMemo(() => {
    if (selectedCategory === 'ALL') return allPatterns;
    if (selectedCategory === '教練自訂') return customPatterns;
    return allPatterns.filter((p) => p.category === selectedCategory);
  }, [allPatterns, customPatterns, selectedCategory]);

  const activePattern = useMemo(
    () => allPatterns.find((p) => p.id === activePatternId) || PSA_PRO_PATTERNS[0],
    [allPatterns, activePatternId]
  );

  // 編排中的預覽 Pattern
  const builderPreviewPattern = useMemo(
    () => ({
      id: 'draft-preview',
      title: draftTitle || '自訂戰術預覽',
      initialP1: draftInitialP1,
      initialP2: draftInitialP2,
      steps: draftSteps,
    }),
    [draftTitle, draftInitialP1, draftInitialP2, draftSteps]
  );

  // 教練點擊球場：可自由設定藍/紅初始站位，或新增一拍球路（自動計算牆面反彈與回 T 跑位）
  const handleBuilderCourtClick = (targetPt) => {
    if (clickTool === 'p1_start') {
      setDraftInitialP1(targetPt);
      setClickTool('shot');
      toast.info('已更新藍方 A 初始站位！');
      return;
    }
    if (clickTool === 'p2_start') {
      setDraftInitialP2(targetPt);
      setClickTool('shot');
      toast.info('已更新紅方 B 初始站位！');
      return;
    }

    const prevStep = draftSteps.length > 0 ? draftSteps[draftSteps.length - 1] : null;
    const p1Pos = prevStep ? prevStep.p1End : draftInitialP1;
    const p2Pos = prevStep ? prevStep.p2End : draftInitialP2;
    const fromPt = draftHitter === 1 ? p1Pos : p2Pos;
    const oppPos = draftHitter === 1 ? p2Pos : p1Pos;

    // 依本拍結果計算真實球路與擬真球員跑位（失誤卡位／下網停球／致勝球對手撲救不及）
    let ballPath = buildAutoBallWaypoints(fromPt, targetPt, draftShotType);
    let hitterEnd = { x: T_POINT.x + (draftHitter === 1 ? -2 : 2), y: T_POINT.y };
    let oppEnd = { x: targetPt.x, y: targetPt.y };

    if (draftOutcome === 'error') {
      const tinX = Math.max(8, Math.min(92, Math.round((fromPt.x + targetPt.x) / 2)));
      ballPath = [fromPt, { x: tinX, y: 2 }, { x: tinX, y: 12 }];
      hitterEnd = { ...fromPt };
      oppEnd = { ...oppPos };
    } else if (draftOutcome === 'loose') {
      // 失誤鬆球：擊球方重心失衡無法回 T（僅回位 35%），對手立刻搶到落點準備截擊懲罰
      hitterEnd = {
        x: Math.round(fromPt.x + (T_POINT.x - fromPt.x) * 0.35),
        y: Math.round(fromPt.y + (T_POINT.y - fromPt.y) * 0.35),
      };
      oppEnd = { x: targetPt.x, y: targetPt.y };
    } else if (draftOutcome === 'winner') {
      // 致勝得分：對手絕不瞬移到球上！全力撲救只移動 35% 即定格撲空，完整呈現一拍絕殺
      hitterEnd = { x: T_POINT.x + (draftHitter === 1 ? -2 : 2), y: T_POINT.y - 4 };
      oppEnd = {
        x: Math.round(oppPos.x + (targetPt.x - oppPos.x) * 0.35),
        y: Math.round(oppPos.y + (targetPt.y - oppPos.y) * 0.35),
      };
    }

    const nextP1End = draftP1Path.length >= 2
      ? draftP1Path[draftP1Path.length - 1]
      : (draftHitter === 1 ? hitterEnd : oppEnd);
    const nextP2End = draftP2Path.length >= 2
      ? draftP2Path[draftP2Path.length - 1]
      : (draftHitter === 2 ? hitterEnd : oppEnd);

    const meta = SHOT_STYLE_META[draftShotType] || SHOT_STYLE_META.drive;
    const whoLabel = draftHitter === 1 ? '藍方' : '紅方';
    const outcomeSuffix =
      draftOutcome === 'loose'
        ? '（⚠️ 鬆球失誤）'
        : draftOutcome === 'error'
        ? '（❌ 下網 Tin 失誤）'
        : draftOutcome === 'winner'
        ? '（🏆 致勝得分）'
        : '';
    const defaultTip =
      draftOutcome === 'loose'
        ? `${whoLabel}受壓打出偏鬆的${meta.label}且重心失衡無法回 T，直接暴露空檔給對手截擊！`
        : draftOutcome === 'error'
        ? `${whoLabel}擊球過低直接撞擊紅色 Tin 板失誤，對手直接得分！`
        : draftOutcome === 'winner'
        ? `${whoLabel}一記致命${meta.label}打穿空檔，對手撲救不及直接得分 WINNER！`
        : `${whoLabel}打出${meta.label}，擊球後迅速回搶 T 點！`;

    const newStep = {
      hitter: draftHitter,
      shotType: draftShotType,
      outcome: draftOutcome,
      shotName: `${meta.label}${outcomeSuffix}`,
      ballPath,
      p1End: nextP1End,
      p2End: nextP2End,
      ...(draftP1Path.length >= 2 ? { p1Path: draftP1Path } : {}),
      ...(draftP2Path.length >= 2 ? { p2Path: draftP2Path } : {}),
      tip: draftTip.trim() || defaultTip,
    };

    setDraftSteps((prev) => {
      const next = [...prev, newStep];
      setEditingStepIdx(next.length - 1);
      return next;
    });
    setDraftHitter((h) => (h === 1 ? 2 : 1));
    setDraftOutcome('normal');
    setDraftP1Path([]);
    setDraftP2Path([]);
    setDraftTip('');
    toast.success(`已新增第 ${draftSteps.length + 1} 拍！可直接手繪藍／紅方「後續跑位」同步綁定到此拍，或繼續點球場設下一拍。`);
  };

  // 教練直接於 3D/2D 球場手繪完藍方 A 或紅方 B 的跑動路線：
  // 若已有拍數，直接「同步綁定」至目前選取拍（預設最新一拍），讓擊球與後續跑位融為同一拍流暢播放！
  const handlePlayerPathDrawn = (who, pts) => {
    const label = who === 'p1' ? '藍方 A' : '紅方 B';
    if (draftSteps.length > 0) {
      const targetIdx =
        editingStepIdx !== null && editingStepIdx >= 0 && editingStepIdx < draftSteps.length
          ? editingStepIdx
          : draftSteps.length - 1;
      const newEnd = pts[pts.length - 1];

      setDraftSteps((prev) => {
        const next = prev.map((step, i) => {
          if (i !== targetIdx) return step;
          return who === 'p1'
            ? { ...step, p1Path: pts, p1End: newEnd }
            : { ...step, p2Path: pts, p2End: newEnd };
        });

        // 若後面還有下一拍，且下一拍的擊球方正好是剛改完終點的球員，自動銜接下一拍球路起點避免瞬移
        if (targetIdx + 1 < next.length) {
          const following = next[targetIdx + 1];
          const movedHitter = (who === 'p1' && following.hitter === 1) || (who === 'p2' && following.hitter === 2);
          if (movedHitter && Array.isArray(following.ballPath) && following.ballPath.length >= 2) {
            const targetPt = following.ballPath[following.ballPath.length - 1];
            next[targetIdx + 1] = {
              ...following,
              ballPath:
                following.outcome === 'error'
                  ? [newEnd, following.ballPath[1], following.ballPath[2] || targetPt]
                  : buildAutoBallWaypoints(newEnd, targetPt, following.shotType),
            };
          }
        }
        return next;
      });
      setEditingStepIdx(targetIdx);
      setClickTool('shot');
      toast.success(`已將${label}後續跑位同步綁定至第 ${targetIdx + 1} 拍（擊球與跑位將同步流暢播放）！`);
      return;
    }

    if (who === 'p1') {
      setDraftP1Path(pts);
      toast.success(`已預繪藍方 A 跑動路線（${pts.length} 點），點球場設第 1 拍落點時會自動套用！`);
    } else if (who === 'p2') {
      setDraftP2Path(pts);
      toast.success(`已預繪紅方 B 跑動路線（${pts.length} 點），點球場設第 1 拍落點時會自動套用！`);
    }
    setClickTool('shot');
  };

  // 將已畫好的雙人跑動路線直接加入一拍（純步法移動演練，不需點球）
  const handleAddFootworkStep = () => {
    if (draftP1Path.length < 2 && draftP2Path.length < 2) {
      toast.warning('請先按「畫藍方路線」或「畫紅方路線」在球場拖曳畫出跑動路徑！');
      return;
    }
    const prevStep = draftSteps.length > 0 ? draftSteps[draftSteps.length - 1] : null;
    const curP1 = prevStep ? prevStep.p1End : draftInitialP1;
    const curP2 = prevStep ? prevStep.p2End : draftInitialP2;
    const nextP1End = draftP1Path.length >= 2 ? draftP1Path[draftP1Path.length - 1] : curP1;
    const nextP2End = draftP2Path.length >= 2 ? draftP2Path[draftP2Path.length - 1] : curP2;
    const ballPos = prevStep?.ballPath?.[prevStep.ballPath.length - 1] || T_POINT;

    const newStep = {
      hitter: draftHitter,
      shotType: 'drive',
      outcome: 'normal',
      shotName: '自訂雙人跑動路線演練',
      ballPath: [ballPos, ballPos],
      p1End: nextP1End,
      p2End: nextP2End,
      ...(draftP1Path.length >= 2 ? { p1Path: draftP1Path } : {}),
      ...(draftP2Path.length >= 2 ? { p2Path: draftP2Path } : {}),
      tip: draftTip.trim() || '依教練手繪的真實移動弧線走位與回 T！',
    };
    setDraftSteps((prev) => [...prev, newStep]);
    setDraftP1Path([]);
    setDraftP2Path([]);
    setDraftTip('');
    toast.success('已將手繪雙人跑動路線加入動畫拍數！按播放即可看球員照路線跑動。');
  };

  const handleSaveCustomPattern = async () => {
    if (!draftTitle.trim()) {
      toast.warning('請輸入戰術名稱！');
      return;
    }
    if (draftSteps.length === 0) {
      toast.warning('請先點擊球場至少編排 1 拍球路！');
      return;
    }
    setIsSavingDraft(true);
    try {
      const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'tactical_patterns'), {
        title: draftTitle.trim(),
        enTitle: 'Club Custom Play',
        category: '教練自訂',
        level: '校隊專屬',
        summary: draftSummary.trim() || '教練自訂專屬戰術動畫，全隊學員可隨時於手機重播學習。',
        initialP1: draftInitialP1,
        initialP2: draftInitialP2,
        steps: draftSteps,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      toast.success('已儲存並發布至球隊戰術庫！全隊學員皆可立即觀看動畫。');
      setDraftTitle('');
      setDraftSummary('');
      setDraftSteps([]);
      setAcademyMode('library');
      setActivePatternId(ref.id);
    } catch (err) {
      console.error('Save custom pattern failed:', err);
      toast.error('儲存失敗，請檢查網絡連線。');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleDeleteCustomPattern = async (pattern) => {
    const ok = await confirmDialog({
      title: '刪除自訂戰術',
      message: `確定要刪除「${pattern.title}」嗎？`,
      confirmText: '確定刪除',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'tactical_patterns', pattern.id));
      toast.success('已刪除自訂戰術。');
      if (activePatternId === pattern.id) {
        setActivePatternId(PSA_PRO_PATTERNS[0].id);
      }
    } catch {
      toast.error('刪除失敗。');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <PageHeader
        title="戰術動畫學院"
        subtitle="3D 職業球路動畫教學、教練指派戰術功課與 WSF 規則練習"
        icon={PlayCircle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setAcademyMode('library')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                  academyMode === 'library' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen size={14} /> 職業球路庫 ({allPatterns.length})
              </button>
              <button
                type="button"
                onClick={() => setAcademyMode('ai_duel')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                  academyMode === 'ai_duel' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Bot size={14} /> 人機戰術對弈
              </button>
              <button
                type="button"
                onClick={() => setAcademyMode('referee')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                  academyMode === 'referee' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Scale size={14} /> WSF 裁判模擬器
              </button>
              <button
                type="button"
                onClick={() => setAcademyMode('swing')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                  academyMode === 'swing' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Activity size={14} /> AI 揮拍分析
              </button>
              <button
                type="button"
                onClick={() => setAcademyMode('hawkeye')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                  academyMode === 'hawkeye' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Radar size={14} /> 鷹眼比賽分析
              </button>
            </div>
            {role === 'admin' && (
              <button
                type="button"
                onClick={() => setAcademyMode((m) => (m === 'builder' ? 'library' : 'builder'))}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black shadow-xs transition-all active:scale-95 ${
                  academyMode === 'builder' ? 'bg-slate-900 text-white' : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                <Plus size={14} />
                {academyMode === 'builder' ? '返回球路庫' : '自訂戰術'}
              </button>
            )}
          </div>
        }
      />

      {/* ===== 實用教學核心：教練指派的戰術功課卡片（學員可一鍵觀看並標記「已學會」，教練即時看完成人數） ===== */}
      {academyMode === 'library' && visibleAssignments.length > 0 && (
        <div className="bg-white rounded-2xl border border-blue-200/80 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <ClipboardCheck size={16} className="text-blue-600" />
              {role === 'admin' ? `已指派戰術功課 (${visibleAssignments.length})` : `教練指派的戰術功課 (${visibleAssignments.length})`}
            </h3>
            <span className="text-[11px] font-bold text-slate-400">
              {role === 'admin' ? '即時追蹤學員完成進度' : '看完動畫後點「已學會」回報教練'}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {visibleAssignments.slice(0, 4).map((a) => {
              const completedList = Object.values(a.completions || {}).filter(Boolean);
              const isLearnedByMe = Boolean(currentUid && a.completions?.[currentUid]);
              const targetStudentsCount =
                a.targetType === 'all'
                  ? students.length
                  : students.filter((s) => {
                      const cls = Array.isArray(s.trainingClasses) ? s.trainingClasses : s.trainingClass ? [s.trainingClass] : [];
                      return cls.includes(a.targetClass);
                    }).length;
              return (
                <div
                  key={a.id}
                  className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition-all ${
                    isLearnedByMe
                      ? 'bg-emerald-50/60 border-emerald-200'
                      : 'bg-slate-50/70 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                          {a.targetType === 'all' ? '全體隊員' : a.targetClass}
                        </span>
                        {role === 'admin' && (
                          <span className="text-[10px] font-bold text-emerald-700">
                            已完成 {completedList.length} / {Math.max(targetStudentsCount, completedList.length)} 人
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-black text-slate-900 truncate">{a.patternTitle}</div>
                      {a.note && <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{a.note}</p>}
                      {role === 'admin' && completedList.length > 0 && (
                        <p className="text-[10px] text-emerald-700 font-semibold mt-1 truncate">
                          已學會：{completedList.map((c) => c.studentName).join('、')}
                        </p>
                      )}
                    </div>
                    {role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAssignment(a)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded-lg shrink-0"
                        title="移除此功課"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('ALL');
                        setActivePatternId(a.patternId);
                      }}
                      className="flex-1 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-black text-slate-700 transition-colors"
                    >
                      觀看動畫
                    </button>
                    {role === 'student' && (
                      <button
                        type="button"
                        onClick={() => handleToggleLearned(a)}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] font-black flex items-center justify-center gap-1 transition-all ${
                          isLearnedByMe
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 hover:bg-blue-700 text-white'
                        }`}
                      >
                        <CheckCircle2 size={13} />
                        {isLearnedByMe ? '已學會' : '標記已學會'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {academyMode === 'hawkeye' ? (
        <Suspense
          fallback={
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500 text-xs font-bold flex flex-col items-center gap-2">
              <Loader2 size={22} className="animate-spin text-indigo-600" />
              正在載入手機版 PSA 鷹眼比賽分析室...
            </div>
          }
        >
          <MatchHawkEyeAnalyzer />
        </Suspense>
      ) : academyMode === 'swing' ? (
        <Suspense
          fallback={
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500 text-xs font-bold flex flex-col items-center gap-2">
              <Loader2 size={22} className="animate-spin text-blue-600" />
              正在載入 AI 揮拍動作分析室...
            </div>
          }
        >
          <SquashSwingAnalyzer
            role={role}
            currentUserInfo={currentUserInfo}
            students={students}
            db={db}
            appId={appId}
          />
        </Suspense>
      ) : academyMode === 'ai_duel' ? (
        <Suspense
          fallback={
            <div className="p-10 text-center text-sm font-bold text-slate-400">
              載入 AI 實戰對弈場中...
            </div>
          }
        >
          <SquashAiDuelArena />
        </Suspense>
      ) : academyMode === 'referee' ? (
        /* ===== WSF 裁判判罰動畫模擬器（Let / Stroke / No Let 大挑戰） ===== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <span className="text-[11px] font-black text-amber-600 uppercase tracking-wider">
                  {activeRefScenario.ruleRef} · 第 {refIdx + 1} / {WSF_REFEREE_SCENARIOS.length} 題
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-0.5">{activeRefScenario.title}</h3>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-black flex items-center gap-1.5">
                <Trophy size={14} className="text-amber-400" />
                裁判 IQ：{refCorrectCount} / {WSF_REFEREE_SCENARIOS.length}
              </div>
            </div>

            <SquashTacticsSimulator
              pattern={activeRefScenario}
              conflictPoint={activeRefScenario.conflictPoint}
            />
          </Card>

          <Card className="lg:col-span-5 space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-black text-slate-500 uppercase tracking-wider">實戰衝突情境描述</div>
              <p className="text-sm font-bold text-slate-800 leading-relaxed bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                {activeRefScenario.question}
              </p>
            </div>

            {/* 三大官方判決按鈕 */}
            <div className="space-y-2.5">
              <div className="text-xs font-black text-slate-500 uppercase tracking-wider">你是主裁判，請下達判決：</div>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: 'yes_let', label: 'Yes Let', sub: '重打', style: 'hover:border-blue-500 hover:bg-blue-50' },
                  { id: 'stroke', label: 'Stroke', sub: '判藍方得分', style: 'hover:border-emerald-500 hover:bg-emerald-50' },
                  { id: 'no_let', label: 'No Let', sub: '不重打', style: 'hover:border-rose-500 hover:bg-rose-50' },
                ].map((choice) => {
                  const picked = refAnswers[activeRefScenario.id];
                  const isSelected = picked === choice.id;
                  const isRightChoice = activeRefScenario.correctCall === choice.id;
                  let btnClass = `bg-white border-slate-200 text-slate-800 ${choice.style}`;
                  if (picked) {
                    if (isRightChoice) btnClass = 'bg-emerald-600 border-emerald-600 text-white shadow-sm';
                    else if (isSelected) btnClass = 'bg-rose-600 border-rose-600 text-white';
                    else btnClass = 'bg-slate-50 border-slate-200 text-slate-400 opacity-60';
                  }
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      disabled={Boolean(picked)}
                      onClick={() => setRefAnswers((prev) => ({ ...prev, [activeRefScenario.id]: choice.id }))}
                      className={`p-3.5 rounded-2xl border-2 text-center transition-all active:scale-95 ${btnClass}`}
                    >
                      <div className="text-sm font-black">{choice.label}</div>
                      <div className="text-[10px] font-bold opacity-80 mt-0.5">{choice.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 判決揭曉與 WSF Rule 8 條文解說 */}
            {refAnswers[activeRefScenario.id] && (
              <div
                className={`p-4 rounded-2xl border-2 space-y-2 animate-in fade-in ${
                  refAnswers[activeRefScenario.id] === activeRefScenario.correctCall
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-rose-50 border-rose-300 text-rose-950'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-black">
                  {refAnswers[activeRefScenario.id] === activeRefScenario.correctCall ? (
                    <>
                      <CheckCircle2 size={18} className="text-emerald-600" /> 判罰精準！符合 {activeRefScenario.ruleRef}
                    </>
                  ) : (
                    <>
                      <XCircle size={18} className="text-rose-600" />
                      正確判決：{activeRefScenario.correctCall === 'yes_let' ? 'Yes Let' : activeRefScenario.correctCall === 'stroke' ? 'Stroke' : 'No Let'}
                    </>
                  )}
                </div>
                <p className="text-xs font-medium leading-relaxed">{activeRefScenario.explanation}</p>
              </div>
            )}

            {/* 題目切換與完賽稱號 */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {WSF_REFEREE_SCENARIOS.map((sc, i) => {
                    const ans = refAnswers[sc.id];
                    const ok = ans && ans === sc.correctCall;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setRefIdx(i)}
                        className={`w-8 h-8 rounded-lg text-xs font-black border transition-all ${
                          i === refIdx
                            ? 'bg-slate-900 text-white border-slate-900'
                            : ok
                            ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
                            : ans
                            ? 'bg-rose-100 text-rose-700 border-rose-300'
                            : 'bg-white text-slate-500 border-slate-200'
                        }`}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRefAnswers({});
                    setRefIdx(0);
                  }}
                  className="text-xs font-bold text-slate-400 hover:text-slate-700 flex items-center gap-1"
                >
                  <RotateCcw size={13} /> 重測
                </button>
              </div>

              {refAnsweredCount === WSF_REFEREE_SCENARIOS.length && (
                <div className="p-4 rounded-2xl bg-slate-900 text-white text-center space-y-1">
                  <div className="text-[10px] font-mono uppercase tracking-widest text-amber-400">WSF REFEREE CERTIFICATION</div>
                  <div className="text-base font-black">
                    {refCorrectCount >= 5
                      ? '🏅 獲得稱號：WSF 國際金章小裁判！'
                      : refCorrectCount >= 3
                      ? '🎖️ 獲得稱號：校隊認證執法裁判'
                      : '📘 建議重播衝突動畫，再挑戰一次！'}
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      ) : academyMode === 'builder' && role === 'admin' ? (
        /* ===== 教練自訂戰術動畫編排室 ===== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-6">
            <SquashTacticsSimulator
              pattern={builderPreviewPattern}
              interactive
              pathDrawMode={clickTool === 'draw_p1' ? 'p1' : clickTool === 'draw_p2' ? 'p2' : null}
              onPlayerPathDrawn={handlePlayerPathDrawn}
              previewP1Path={draftP1Path}
              previewP2Path={draftP2Path}
              focusStepIdx={editingStepIdx}
              interactiveHint={
                clickTool === 'draw_p1'
                  ? draftSteps.length > 0
                    ? `✏️ 按住拖曳球場，畫出第 ${(editingStepIdx ?? draftSteps.length - 1) + 1} 拍「藍方 A」擊球後的同步跑位！`
                    : '✏️ 按住並拖曳球場，預繪第 1 拍「藍方 A」跑動路線！'
                  : clickTool === 'draw_p2'
                  ? draftSteps.length > 0
                    ? `✏️ 按住拖曳球場，畫出第 ${(editingStepIdx ?? draftSteps.length - 1) + 1} 拍「紅方 B」擊球後的同步跑位！`
                    : '✏️ 按住並拖曳球場，預繪第 1 拍「紅方 B」跑動路線！'
                  : clickTool === 'p1_start'
                  ? '點擊球場設定「藍方 A」初始站位'
                  : clickTool === 'p2_start'
                  ? '點擊球場設定「紅方 B」初始站位'
                  : '點擊球場任意位置新增下一拍「目標落點」，再畫藍／紅方後續跑位即可同步流暢播放！'
              }
              onCourtClick={handleBuilderCourtClick}
            />
          </Card>

          <Card className="lg:col-span-6 space-y-5">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Wand2 size={18} />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">編排專屬戰術動畫</h3>
                <p className="text-xs text-slate-500">選擇球路類型後，直接點擊左側球場設定落點即可自動產生牆面反彈動畫！</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">戰術名稱 *</label>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="例如：校隊必修 — 反手壓底接前右放短"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">戰術重點簡介</label>
                <input
                  type="text"
                  value={draftSummary}
                  onChange={(e) => setDraftSummary(e.target.value)}
                  placeholder="簡述這套戰術的使用時機與核心觀念..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-700">
                  {clickTool === 'draw_p1' || clickTool === 'draw_p2'
                    ? draftSteps.length > 0
                      ? `同步綁定後續跑位 → 第 ${(editingStepIdx ?? draftSteps.length - 1) + 1} 拍`
                      : '預繪第 1 拍跑位路線'
                    : `點擊球場模式（下一拍：第 ${draftSteps.length + 1} 拍）`}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setClickTool('p1_start')}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black border ${
                      clickTool === 'p1_start' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    藍起點
                  </button>
                  <button
                    type="button"
                    onClick={() => setClickTool('p2_start')}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black border ${
                      clickTool === 'p2_start' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    紅起點
                  </button>
                  <button
                    type="button"
                    onClick={() => setClickTool('draw_p1')}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black border ${
                      clickTool === 'draw_p1' ? 'bg-blue-600 text-white border-blue-600' : 'bg-blue-50 text-blue-700 border-blue-200'
                    }`}
                  >
                    ✏️ 畫藍方路線
                  </button>
                  <button
                    type="button"
                    onClick={() => setClickTool('draw_p2')}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black border ${
                      clickTool === 'draw_p2' ? 'bg-rose-600 text-white border-rose-600' : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    ✏️ 畫紅方路線
                  </button>
                  <button
                    type="button"
                    onClick={() => setClickTool('shot')}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black border ${
                      clickTool === 'shot' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    設落點
                  </button>
                </div>
              </div>

              {/* 已手繪球員跑動路線預覽狀態條 */}
              {(draftP1Path.length >= 2 || draftP2Path.length >= 2) && (
                <div className="p-2.5 rounded-xl bg-white border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 font-black">
                    {draftP1Path.length >= 2 && <span className="text-blue-600">✓ 藍方路線 ({draftP1Path.length}點)</span>}
                    {draftP2Path.length >= 2 && <span className="text-rose-600">✓ 紅方路線 ({draftP2Path.length}點)</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleAddFootworkStep}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black"
                    >
                      直接加入此跑動拍
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftP1Path([]);
                        setDraftP2Path([]);
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 text-[10px] font-bold"
                    >
                      清除路線
                    </button>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDraftHitter(1)}
                  className={`py-2 rounded-xl text-xs font-black border transition-all ${
                    draftHitter === 1 ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  藍方主攻 (A) 擊球
                </button>
                <button
                  type="button"
                  onClick={() => setDraftHitter(2)}
                  className={`py-2 rounded-xl text-xs font-black border transition-all ${
                    draftHitter === 2 ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  紅方對手 (B) 擊球
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Object.entries(SHOT_STYLE_META).map(([key, meta]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDraftShotType(key)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                      draftShotType === key
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {meta.label}
                  </button>
                ))}
              </div>

              {/* 本拍結果／失誤／致勝球模式 */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-black text-slate-600 block">本拍結果（呈現失誤卡位、下網或致勝絕殺）</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[
                    { id: 'normal', label: '一般回合', active: 'bg-slate-900 text-white border-slate-900', idle: 'bg-white text-slate-600 border-slate-200' },
                    { id: 'loose', label: '⚠️ 鬆球失誤', active: 'bg-amber-500 text-white border-amber-500', idle: 'bg-amber-50 text-amber-800 border-amber-200' },
                    { id: 'error', label: '❌ 下網 Tin', active: 'bg-rose-600 text-white border-rose-600', idle: 'bg-rose-50 text-rose-700 border-rose-200' },
                    { id: 'winner', label: '🏆 致勝得分', active: 'bg-emerald-600 text-white border-emerald-600', idle: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                  ].map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setDraftOutcome(o.id)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-black border transition-all ${
                        draftOutcome === o.id ? o.active : o.idle
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={draftTip}
                onChange={(e) => setDraftTip(e.target.value)}
                placeholder="此拍教練解說（選填，留空將自動生成）"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-blue-500"
              />
            </div>

            {/* 已編排拍數清單 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-slate-500">
                <span>已編排拍數：{draftSteps.length} 拍</span>
                {draftSteps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSteps((prev) => {
                        const next = prev.slice(0, -1);
                        setEditingStepIdx(next.length > 0 ? next.length - 1 : null);
                        return next;
                      });
                    }}
                    className="text-amber-600 hover:text-amber-700 flex items-center gap-1"
                  >
                    <Undo2 size={13} /> 撤銷最後一拍
                  </button>
                )}
              </div>
              {draftSteps.length > 0 && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {draftSteps.map((s, idx) => {
                    const isSelected = (editingStepIdx ?? draftSteps.length - 1) === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setEditingStepIdx(idx)}
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-all ${
                          isSelected
                            ? 'bg-blue-50/90 border-blue-400 ring-1 ring-blue-200'
                            : 'bg-slate-50 border-slate-200/80 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-slate-800 truncate">
                            #{idx + 1} {s.hitter === 1 ? '藍方 A' : '紅方 B'} · {s.shotName}
                          </span>
                          {Array.isArray(s.p1Path) && s.p1Path.length >= 2 && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[9px] font-black shrink-0">
                              藍跑位
                            </span>
                          )}
                          {Array.isArray(s.p2Path) && s.p2Path.length >= 2 && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-black shrink-0">
                              紅跑位
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {isSelected ? '編輯跑位中' : '點選改跑位'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAcademyMode('library')}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold hover:bg-slate-200"
              >
                取消
              </button>
              <button
                type="button"
                disabled={isSavingDraft || draftSteps.length === 0}
                onClick={handleSaveCustomPattern}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSavingDraft ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                發布至球隊戰術庫
              </button>
            </div>
          </Card>
        </div>
      ) : (
        /* ===== PSA 職業經典球路庫 + 動態播放器 ===== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* 左側：通關進度條 + 球路清單 */}
          <div className="lg:col-span-5 space-y-4">
            {/* 戰術測驗通關進度條 */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-2 shadow-xs">
              <div className="flex items-center justify-between text-xs font-black">
                <span className="text-slate-700 flex items-center gap-1.5">
                  <Trophy size={14} className="text-amber-500" /> 職業戰術決策通關進度
                </span>
                <span className="text-blue-600 tabular-nums">
                  {masteredIds.filter((id) => PSA_PRO_PATTERNS.some((p) => p.id === id)).length} / {PSA_PRO_PATTERNS.length} 套
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-all duration-500"
                  style={{
                    width: `${Math.round(
                      (masteredIds.filter((id) => PSA_PRO_PATTERNS.some((p) => p.id === id)).length /
                        PSA_PRO_PATTERNS.length) *
                        100
                    )}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat === 'ALL' ? `全部 (${allPatterns.length})` : cat}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
              {visiblePatterns.map((p) => {
                const selected = activePattern?.id === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => setActivePatternId(p.id)}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                        : 'bg-white text-slate-800 border-slate-200/80 hover:border-blue-400 hover:shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                              selected
                                ? 'bg-blue-500/30 text-blue-200'
                                : p.isCustom
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {p.category}
                          </span>
                          <span className={`text-[10px] font-bold ${selected ? 'text-slate-400' : 'text-slate-400'}`}>
                            {p.steps?.length || 0} 拍 · {p.level}
                          </span>
                          {masteredIds.includes(p.id) && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-500">
                              ✓ 已通關
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm sm:text-base font-black truncate">{p.title}</h4>
                        <p className={`text-[11px] font-mono mt-0.5 ${selected ? 'text-slate-400' : 'text-slate-400'}`}>
                          {p.enTitle}
                        </p>
                      </div>
                      {p.isCustom && role === 'admin' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCustomPattern(p);
                          }}
                          className={`p-1.5 rounded-lg transition-colors ${
                            selected ? 'text-slate-400 hover:text-rose-400' : 'text-slate-400 hover:text-rose-600'
                          }`}
                          title="刪除此自訂戰術"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                    <p className={`text-xs mt-2 leading-relaxed line-clamp-2 ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                      {p.summary}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 右側：60fps 動態戰術播放器 */}
          <Card className="lg:col-span-7 space-y-4">
            <div className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Sparkles size={15} className="text-blue-600" />
                  <span className="text-xs font-black text-blue-600 uppercase tracking-wider">
                    {activePattern.category} · {activePattern.enTitle}
                  </span>
                </div>
                <h3 className="text-xl font-black text-slate-900">{activePattern.title}</h3>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  {activePattern.summary}
                </p>
              </div>

              {/* 教練一鍵指派功課 ＋ 熱區疊加 */}
              <div className="shrink-0 flex flex-wrap items-center gap-2">
                {role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => setAssignBoxOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border transition-all ${
                      assignBoxOpen
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                    }`}
                  >
                    <Send size={13} /> 指派為功課
                  </button>
                )}
                {heatmapPlayerNames.length > 0 && (
                  <select
                    value={heatmapPlayer}
                    onChange={(e) => setHeatmapPlayer(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
                    title="疊加學員真實比賽落點熱區"
                  >
                    <option value="">不疊加熱區</option>
                    {heatmapPlayerNames.map((name) => (
                      <option key={name} value={name}>{name} 落點熱區</option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* 教練 3 秒指派戰術功課面板 */}
            {role === 'admin' && assignBoxOpen && (
              <div className="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200 space-y-2.5 animate-in fade-in">
                <div className="text-xs font-black text-blue-900">指派「{activePattern.title}」給學員自學</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={assignTargetClass}
                    onChange={(e) => setAssignTargetClass(e.target.value)}
                    className="px-3 py-2 bg-white border border-blue-200 rounded-xl text-xs font-bold text-slate-700 outline-none"
                  >
                    <option value="ALL">全體隊員</option>
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>僅限：{cls}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={assignNote}
                    onChange={(e) => setAssignNote(e.target.value)}
                    placeholder="給學員的一句話重點（選填）"
                    className="flex-1 px-3 py-2 bg-white border border-blue-200 rounded-xl text-xs font-medium outline-none"
                  />
                  <button
                    type="button"
                    disabled={isAssigning}
                    onClick={handleAssignCurrentPattern}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
                  >
                    {isAssigning ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    立即指派
                  </button>
                </div>
              </div>
            )}

            <SquashTacticsSimulator
              pattern={activePattern}
              onQuizSolved={handleQuizSolved}
              heatmapZones={activeHeatmapZones}
            />
          </Card>
        </div>
      )}
    </div>
  );
}
