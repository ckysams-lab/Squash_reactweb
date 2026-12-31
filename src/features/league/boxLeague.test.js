import { describe, it, expect } from 'vitest';
import {
  MAX_BOX_SIZE,
  formatBoxName,
  parseBoxIndex,
  computeBalancedBoxSizes,
  seedInitialBoxes,
  computeNextCycleBoxes,
  resolveBoxZone,
  buildBoxRoundRobinPayloads,
  suggestNextBoxCycleName,
} from './boxLeague';

describe('Box League auto-seeding and promotion/relegation engine', () => {
  it('formats and parses Box group names accurately', () => {
    expect(formatBoxName(0)).toBe('Box A');
    expect(formatBoxName(1)).toBe('Box B');
    expect(formatBoxName(25)).toBe('Box Z');
    expect(parseBoxIndex('Box A')).toBe(0);
    expect(parseBoxIndex('Box C (挑戰組)')).toBe(2);
    expect(parseBoxIndex('Group A')).toBe(-1);
  });

  it('balances tail box sizes up to MAX_BOX_SIZE (10) so no 1-2 player orphan or >10 player boxes occur', () => {
    expect(MAX_BOX_SIZE).toBe(10);
    expect(computeBalancedBoxSizes(8, 4)).toEqual([4, 4]);
    expect(computeBalancedBoxSizes(9, 4)).toEqual([4, 5]);
    expect(computeBalancedBoxSizes(10, 4)).toEqual([4, 3, 3]);
    expect(computeBalancedBoxSizes(5, 4)).toEqual([5]);
    expect(computeBalancedBoxSizes(10, 10)).toEqual([10]);
    expect(computeBalancedBoxSizes(11, 10)).toEqual([6, 5]);
    expect(computeBalancedBoxSizes(12, 10)).toEqual([9, 3]);
    expect(computeBalancedBoxSizes(20, 10)).toEqual([10, 10]);
    expect(computeBalancedBoxSizes(15, 12)).toEqual([10, 5]);
  });

  it('seeds players by Elo descending into balanced boxes', () => {
    const roster = [
      { id: 'p3', name: 'C同學', points: 1020 },
      { id: 'p1', name: 'A同學', points: 1300 },
      { id: 'p2', name: 'B同學', points: 1200 },
      { id: 'p4', name: 'D同學', points: 980 },
      { id: 'p5', name: 'E同學', points: 950 },
      { id: 'p6', name: 'F同學', points: 900 },
    ];
    const boxes = seedInitialBoxes(roster, { boxSize: 3 });
    expect(boxes).toHaveLength(2);
    expect(boxes[0].groupName).toBe('Box A');
    expect(boxes[0].players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(boxes[1].groupName).toBe('Box B');
    expect(boxes[1].players.map((p) => p.id)).toEqual(['p4', 'p5', 'p6']);
  });

  it('promotes top N and relegates bottom N across adjacent boxes', () => {
    const prev = [
      {
        groupName: 'Box A',
        standings: [
          { id: 'a1', name: 'A1' },
          { id: 'a2', name: 'A2' },
          { id: 'a3', name: 'A3' },
          { id: 'a4', name: 'A4' },
        ],
      },
      {
        groupName: 'Box B',
        standings: [
          { id: 'b1', name: 'B1' },
          { id: 'b2', name: 'B2' },
          { id: 'b3', name: 'B3' },
          { id: 'b4', name: 'B4' },
        ],
      },
      {
        groupName: 'Box C',
        standings: [
          { id: 'c1', name: 'C1' },
          { id: 'c2', name: 'C2' },
          { id: 'c3', name: 'C3' },
          { id: 'c4', name: 'C4' },
        ],
      },
    ];

    const next = computeNextCycleBoxes(prev, { promoteCount: 1, relegateCount: 1 });
    expect(next[0].players.map((p) => p.id)).toEqual(['a1', 'a2', 'a3', 'b1']);
    expect(next[0].players.find((p) => p.id === 'b1')?.movement).toBe('promoted');

    // Box B receives a4 (relegated from A), keeps b2 & b3, and receives c1 (promoted from C)
    expect(next[1].players.map((p) => p.id)).toEqual(['a4', 'b2', 'b3', 'c1']);
    expect(next[1].players.find((p) => p.id === 'a4')?.movement).toBe('relegated');
    expect(next[1].players.find((p) => p.id === 'c1')?.movement).toBe('promoted');

    // Box C receives b4 (relegated from B) and keeps c2, c3, c4
    expect(next[2].players.map((p) => p.id)).toEqual(['b4', 'c2', 'c3', 'c4']);
  });

  it('resolves promotion and relegation zones accurately for standings rows', () => {
    // Box A (top box): no promotion zone, rank 4 is relegation
    expect(resolveBoxZone(1, 4, { boxIndex: 0, totalBoxes: 3, promoteCount: 1, relegateCount: 1 })).toBeNull();
    expect(resolveBoxZone(4, 4, { boxIndex: 0, totalBoxes: 3, promoteCount: 1, relegateCount: 1 })).toBe('relegation');

    // Box B (middle box): rank 1 is promotion, rank 4 is relegation
    expect(resolveBoxZone(1, 4, { boxIndex: 1, totalBoxes: 3, promoteCount: 1, relegateCount: 1 })).toBe('promotion');
    expect(resolveBoxZone(2, 4, { boxIndex: 1, totalBoxes: 3, promoteCount: 1, relegateCount: 1 })).toBeNull();
    expect(resolveBoxZone(4, 4, { boxIndex: 1, totalBoxes: 3, promoteCount: 1, relegateCount: 1 })).toBe('relegation');

    // Box C (bottom box): rank 1 is promotion, no relegation
    expect(resolveBoxZone(1, 4, { boxIndex: 2, totalBoxes: 3, promoteCount: 1, relegateCount: 1 })).toBe('promotion');
    expect(resolveBoxZone(4, 4, { boxIndex: 2, totalBoxes: 3, promoteCount: 1, relegateCount: 1 })).toBeNull();
  });

  it('generates round-robin match payloads and suggests next monthly cycle name', () => {
    const boxes = [
      { groupName: 'Box A', players: [{ id: '1', name: '甲' }, { id: '2', name: '乙' }, { id: '3', name: '丙' }] },
      { groupName: 'Box B', players: [{ id: '4', name: '丁' }, { id: '5', name: '戊' }, { id: '6', name: '己' }] },
    ];
    const payloads = buildBoxRoundRobinPayloads(boxes, { tournamentName: '2026年12月 Box League' });
    expect(payloads).toHaveLength(6); // 3 + 3 matches
    expect(payloads[0].isBoxLeague).toBe(true);
    expect(payloads[0].totalBoxes).toBe(2);

    expect(suggestNextBoxCycleName('2026年12月 校隊 Box League')).toBe('2027年1月 校隊 Box League');
    expect(suggestNextBoxCycleName('正覺壁球 第 2 期 Box League')).toBe('正覺壁球 第 3 期 Box League');
  });
});
