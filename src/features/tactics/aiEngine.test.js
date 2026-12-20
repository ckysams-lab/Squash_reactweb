import { describe, it, expect } from 'vitest';
import {
  AI_ARCHETYPES,
  computeWallTightness,
  computeBalanceState,
  evaluatePlayerShot,
  chooseAiReply,
  gradeDuelPerformance,
} from './aiEngine';

describe('Realistic Squash AI Engine', () => {
  it('provides 3 distinct real-world squash opponent archetypes', () => {
    expect(Object.keys(AI_ARCHETYPES)).toEqual(['retriever', 'hunter', 'trickster']);
    expect(AI_ARCHETYPES.hunter.volleyAggression).toBeGreaterThan(AI_ARCHETYPES.retriever.volleyAggression);
  });

  it('computes realistic off-balance state when sprinting with low stamina', () => {
    const bal = computeBalanceState({ sprintDist: 90, stamina: 35, reactionRatio: 0.7 });
    expect(bal.state).toBe('off_balance');
    expect(bal.scatter).toBeGreaterThan(10);
  });

  it('triggers mid-air volley interception when player spams predictable side against Volley Hunter', () => {
    const res = evaluatePlayerShot({
      from: { x: 16, y: 120 },
      target: { x: 14, y: 132 },
      oppPos: { x: 50, y: 84 },
      shotType: 'drive',
      archetypeId: 'hunter',
      recentPlayerZones: ['L', 'L'],
      rng: () => 0.1, // triggers interception
    });
    expect(res.isIntercepted).toBe(true);
    expect(res.feedback).toContain('空中截擊');
  });

  it('forces realistic loose opportunity ball when AI is off-balance', () => {
    const reply = chooseAiReply({
      aiPos: { x: 12, y: 138 },
      playerPos: { x: 50, y: 84 },
      archetypeId: 'retriever',
      aiBalance: 'off_balance',
      rng: () => 0.2,
    });
    expect(reply.outcome).toBe('continue');
    expect(reply.shotName).toContain('鬆球');
  });

  it('keeps tightness and grading consistent', () => {
    expect(computeWallTightness(50)).toBe(0);
    expect(gradeDuelPerformance({ playerScore: 5, aiScore: 2, winners: 3, looseBalls: 0, errors: 0 }).grade).toBe('S');
  });
});
