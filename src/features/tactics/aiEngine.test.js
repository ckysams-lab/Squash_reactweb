import { describe, it, expect } from 'vitest';
import {
  computeWallTightness,
  evaluatePlayerShot,
  chooseAiReply,
  gradeDuelPerformance,
} from './aiEngine';

describe('AI Squash Brain Engine', () => {
  it('measures wall tightness accurately (center = 0, wall = 1)', () => {
    expect(computeWallTightness(50)).toBe(0);
    expect(computeWallTightness(8)).toBe(1);
    expect(computeWallTightness(92)).toBe(1);
  });

  it('awards clean winner when hitting tight open front corner while AI is deep', () => {
    const res = evaluatePlayerShot({
      from: { x: 46, y: 78 },
      target: { x: 10, y: 24 },
      oppPos: { x: 86, y: 138 },
      shotType: 'drop',
      difficulty: 'club',
      rng: () => 0.9, // no tin error
    });
    expect(res.outcome).toBe('player_winner');
    expect(res.quality).toBeGreaterThanOrEqual(90);
  });

  it('flags loose middle balls and allows PSA AI to punish them', () => {
    const evalRes = evaluatePlayerShot({
      from: { x: 16, y: 120 },
      target: { x: 50, y: 80 },
      oppPos: { x: 52, y: 82 },
      shotType: 'drive',
      difficulty: 'psa',
      rng: () => 0.9,
    });
    expect(evalRes.isLooseMiddle).toBe(true);

    const aiRes = chooseAiReply({
      aiPos: { x: 50, y: 80 },
      playerPos: { x: 18, y: 122 },
      incomingQuality: evalRes.quality,
      isLooseIncoming: true,
      difficulty: 'psa',
      rng: () => 0.1,
    });
    expect(aiRes.outcome).toBe('ai_winner');
  });

  it('grades duel performance cleanly', () => {
    expect(gradeDuelPerformance({ playerScore: 5, aiScore: 2, winners: 4, looseBalls: 0, errors: 0 }).grade).toBe('S');
    expect(gradeDuelPerformance({ playerScore: 2, aiScore: 5, winners: 2, looseBalls: 3, errors: 1 }).grade).toBe('B');
  });
});
