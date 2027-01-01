// File: src/components/TournamentBracket.jsx
// Version 8.5.1: 🗺️ 升級至官方最新的 @xyflow/react 引擎，徹底解決 useDebugValue 報錯，實現 0 崩潰的無限畫布。

import React, { useMemo, useEffect } from 'react';
import { ReactFlow, MiniMap, Controls, Background, MarkerType, useNodesState, useEdgesState } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { PlayCircle, Clock, MapPin, Trophy, Edit3 } from 'lucide-react';

const NODE_WIDTH = 220;
const NODE_HEIGHT = 110;
const X_OFFSET = 300; 
const Y_OFFSET = 140; 

const MatchNode = ({ data }) => {
    const { match, isBronze, onMatchClick, liveMatches, onStartLiveBroadcast, role } = data;

    const isDone = match.status === 'completed';
    const isBye = match.player2Id === 'BYE' || match.player1Id === 'BYE';
    
    const liveData = liveMatches?.find(l => l.leagueMatchId === match.id && l.status === 'live');
    const isLive = !!liveData;
    
    const displayScore1 = isLive ? liveData.score1 : (isDone ? match.score1 : '-');
    const displayScore2 = isLive ? liveData.score2 : (isDone ? match.score2 : (isBye ? '' : '-'));

    let detailedScores = isDone ? match.gameScoresStr : '';
    if (isLive && liveData.gameScores && liveData.gameScores.length > 0) {
        detailedScores = liveData.gameScores.map(g => `${g.p1}-${g.p2}`).join(', ');
    }

    const renderPlayerName = (name, seed, isWinner) => {
        if (!name) return <span className="text-slate-300 font-medium">TBD (待定)</span>;
        return (
            <div className="flex items-center gap-1.5 overflow-hidden">
                {seed && <span className="text-[9px] font-mono text-slate-400 shrink-0 tabular-nums">[{seed}]</span>}
                <span className={`text-xs truncate ${isLive ? 'text-white font-bold' : (isWinner ? 'text-[#0B1B3A] font-bold' : 'text-slate-600 font-medium')}`}>
                    {name}
                </span>
            </div>
        );
    };

    const showAdminQuickBar = role === 'admin' && !isDone && !isBye && match.player1Id && match.player2Id && !match.isTeamMatch;

    return (
        <div 
            className={`relative w-[228px] border rounded-xl overflow-visible transition-all duration-200 group flex flex-col shadow-xs
            ${isBye ? 'opacity-50 grayscale bg-slate-50 border-slate-200 cursor-not-allowed' : 'cursor-pointer'} 
            ${isLive ? 'border-rose-500 bg-[#0B1B3A] shadow-[0_10px_28px_-8px_rgba(225,29,72,0.45)] scale-[1.03] z-20' : 
              (match.isFinal && !isBronze ? 'border-[#C9A227] bg-white shadow-[0_6px_18px_-6px_rgba(201,162,39,0.28)]' :
              (isDone ? 'border-slate-200 bg-white hover:border-[#0B1B3A]/40' : 'border-slate-200/90 bg-white hover:border-[#0B1B3A]/50'))}
            ${!match.player1Id && !match.player2Id ? 'border-dashed border-slate-300 bg-slate-50/70' : ''}
            ${isBronze ? 'border-amber-300/90 bg-amber-50/20' : ''}`}
            onClick={() => {
                if (!isBye && onMatchClick) onMatchClick(match);
            }}
        >
            {!isBronze && match.isFinal && <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#0B1B3A] text-[#F3D98B] border border-[#C9A227]/60 text-[9px] font-bold px-2.5 py-0.5 rounded-full shadow-xs z-10 whitespace-nowrap flex items-center gap-1"><Trophy size={10}/> 總決賽</div>}
            {isBronze && <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-bold px-2.5 py-0.5 rounded-full shadow-xs z-10 whitespace-nowrap">季軍戰 (3rd Place)</div>}
            {isLive && <div className="absolute -top-3 right-2 bg-rose-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-full animate-pulse flex items-center gap-1 z-30 shadow-xs"><span className="w-1.5 h-1.5 bg-white rounded-full"></span> LIVE</div>}

            {!isBye && (
                <div className={`text-[10px] font-medium px-2.5 py-1.5 flex justify-between items-center border-b rounded-t-xl ${isLive ? 'bg-white/5 text-slate-300 border-white/10' : 'bg-slate-50/80 text-slate-500 border-slate-100'}`}>
                    <span className="flex items-center gap-1 truncate"><MapPin size={10} className={isLive ? 'text-[#F3D98B]' : 'text-slate-400'}/> {match.venue || 'TBD'}</span>
                    <span className="flex items-center gap-1 tabular-nums shrink-0"><Clock size={10} className={isLive ? 'text-[#F3D98B]' : 'text-slate-400'}/> {match.time || 'TBD'}</span>
                </div>
            )}

            <div className={`px-3 py-2 flex justify-between items-center border-b ${isLive ? 'border-white/10' : 'border-slate-100'} ${match.winnerId === match.player1Id && !isLive ? 'bg-emerald-50/60' : ''}`}>
                {renderPlayerName(match.player1Name, match.player1Seed, match.winnerId === match.player1Id)}
                <span className={`text-xs font-mono font-bold shrink-0 tabular-nums ${isLive ? 'text-[#F3D98B] text-sm' : (match.winnerId === match.player1Id ? 'text-[#0B1B3A]' : 'text-slate-400')}`}>{displayScore1}</span>
            </div>
            
            <div className={`px-3 py-2 flex justify-between items-center ${match.winnerId === match.player2Id && !isLive ? 'bg-emerald-50/60' : ''} ${!detailedScores && !showAdminQuickBar ? 'rounded-b-xl' : ''}`}>
                {renderPlayerName(match.player2Name, match.player2Seed, match.winnerId === match.player2Id)}
                <span className={`text-xs font-mono font-bold shrink-0 tabular-nums ${isLive ? 'text-[#F3D98B] text-sm' : (match.winnerId === match.player2Id ? 'text-[#0B1B3A]' : 'text-slate-400')}`}>{displayScore2}</span>
            </div>

            {detailedScores && !isBye && (
                <div className={`py-1 px-2 text-[10px] font-mono text-center tracking-tight border-t tabular-nums ${!showAdminQuickBar ? 'rounded-b-xl' : ''} ${isLive ? 'border-white/10 text-slate-300 bg-black/20' : 'border-slate-100 text-slate-500 bg-slate-50/70'}`}>
                    {detailedScores}
                </div>
            )}

            {showAdminQuickBar && (
                <div className={`p-1.5 border-t flex items-center gap-1.5 rounded-b-xl ${isLive ? 'border-white/10 bg-black/20' : 'border-slate-100 bg-slate-50/70'}`}>
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); if (onMatchClick) onMatchClick(match); }}
                        className="flex-1 py-1 px-2 rounded-lg bg-[#0B1B3A] hover:bg-[#132954] text-white flex items-center justify-center gap-1 transition-colors text-[10px] font-semibold"
                    >
                        <Edit3 size={11} className="text-[#F3D98B]" /> 登錄比數
                    </button>
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); if (onStartLiveBroadcast) onStartLiveBroadcast(match); }}
                        className="py-1 px-2 rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center justify-center gap-1 transition-colors text-[10px] font-semibold"
                        title="開啟裁判直播室"
                    >
                        <PlayCircle size={11} /> 轉播
                    </button>
                </div>
            )}
        </div>
    );
};

const nodeTypes = { matchNode: MatchNode };

export default function TournamentBracket({ bracketMatches, students, role, onMatchClick, liveMatches = [], onStartLiveBroadcast }) {
    
    const { initialNodes, initialEdges } = useMemo(() => {
        if (!bracketMatches || bracketMatches.length === 0) return { initialNodes: [], initialEdges: [] };
        
        const nodes = [];
        const edges = [];
        const bMatch = bracketMatches.find(m => m.isBronzeFinal);
        const mainMatches = bracketMatches.filter(m => !m.isBronzeFinal);

        let maxRound = 1;
        mainMatches.forEach(m => { if (m.bracketRound && m.bracketRound > maxRound) maxRound = m.bracketRound; });

        const matchCoordinates = {}; 
        
        const roundNMatches = mainMatches.filter(m => m.bracketRound === maxRound).sort((a, b) => a.bracketMatchNumber - b.bracketMatchNumber);
        roundNMatches.forEach((match, index) => {
            const x = 0; 
            const y = index * Y_OFFSET;
            matchCoordinates[match.id] = { x, y };
        });

        for (let r = maxRound - 1; r >= 1; r--) {
            const currentRoundMatches = mainMatches.filter(m => m.bracketRound === r);
            
            currentRoundMatches.forEach(match => {
                const x = (maxRound - r) * X_OFFSET;
                
                const sourceMatches = mainMatches.filter(m => m.nextMatchId === match.id);
                
                let y = 0;
                if (sourceMatches.length === 2) {
                    const y1 = matchCoordinates[sourceMatches[0].id]?.y || 0;
                    const y2 = matchCoordinates[sourceMatches[1].id]?.y || 0;
                    y = (y1 + y2) / 2;
                } else if (sourceMatches.length === 1) {
                    y = matchCoordinates[sourceMatches[0].id]?.y || 0;
                }
                
                matchCoordinates[match.id] = { x, y };
            });
        }

        mainMatches.forEach(match => {
            const coord = matchCoordinates[match.id] || { x: 0, y: 0 };
            
            nodes.push({
                id: match.id,
                type: 'matchNode',
                position: coord,
                data: { match, isBronze: false, onMatchClick, liveMatches, onStartLiveBroadcast, role }
            });

            if (match.nextMatchId) {
                edges.push({
                    id: `e-${match.id}-${match.nextMatchId}`,
                    source: match.id,
                    target: match.nextMatchId,
                    type: 'step', 
                    style: { stroke: '#CBD5E1', strokeWidth: 2 },
                    animated: liveMatches?.some(l => l.leagueMatchId === match.id && l.status === 'live'), 
                    markerEnd: { type: MarkerType.ArrowClosed, color: '#94A3B8' },
                });
            }
        });

        if (bMatch) {
            const finalMatch = mainMatches.find(m => m.isFinal);
            const finalCoord = finalMatch ? matchCoordinates[finalMatch.id] : { x: 0, y: 0 };
            
            nodes.push({
                id: bMatch.id,
                type: 'matchNode',
                position: { x: finalCoord.x, y: finalCoord.y + (Y_OFFSET * 1.5) },
                data: { match: bMatch, isBronze: true, onMatchClick, liveMatches, onStartLiveBroadcast, role }
            });

            const semiFinals = mainMatches.filter(m => m.bracketRound === 2);
            semiFinals.forEach(semi => {
                edges.push({
                    id: `e-${semi.id}-${bMatch.id}`,
                    source: semi.id,
                    target: bMatch.id,
                    type: 'step',
                    style: { stroke: '#FDBA74', strokeWidth: 2, strokeDasharray: '5,5' }, 
                    markerEnd: { type: MarkerType.ArrowClosed, color: '#FDBA74' },
                });
            });
        }

        return { initialNodes: nodes, initialEdges: edges };
    }, [bracketMatches, liveMatches, onMatchClick, onStartLiveBroadcast, role]);

    const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
    const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

    useEffect(() => {
        setNodes(initialNodes);
        setEdges(initialEdges);
    }, [initialNodes, initialEdges, setNodes, setEdges]);

    if (nodes.length === 0) {
        return <div className="text-center p-10 text-slate-400 font-bold">目前無大賽賽程資料</div>;
    }

    return (
        <div className="w-full h-[600px] border border-slate-100 rounded-2xl overflow-hidden bg-slate-50/50">
            <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                fitView 
                minZoom={0.2} 
                maxZoom={1.5}
                attributionPosition="bottom-right"
            >
                <Background color="#CBD5E1" gap={16} size={1} /> 
                <Controls /> 
                <MiniMap 
                    nodeColor={(n) => {
                        if (n.data.isBronze) return '#FFEDD5';
                        if (n.data.match.status === 'completed') return '#D1FAE5';
                        return '#F1F5F9';
                    }}
                    nodeStrokeWidth={3}
                    zoomable
                    pannable
                    className="border-2 border-slate-200 rounded-xl shadow-lg"
                /> 
            </ReactFlow>
        </div>
    );
}
