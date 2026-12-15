import { describe, it, expect } from 'vitest';
import {
  PSA_PRO_PATTERNS,
  buildAutoBallWaypoints,
  samplePolyline,
  interpolateRallyFrame,
} from './patterns';

describe('PSA Tactics Pattern Engine', () => {
  it('provides 6+ authentic PSA pro patterns with valid steps', () => {
    expect(PSA_PRO_PATTERNS.length).toBeGreaterThanOrEqual(6);
    PSA_PRO_PATTERNS.forEach((p) => {
      expect(p.steps.length).toBeGreaterThanOrEqual(2);
      p.steps.forEach((s) => {
        expect(s.ballPath.length).toBeGreaterThanOrEqual(3);
      });
    });
  });

  it('builds 2-wall bounce waypoints for boast and front-wall bounce for drive', () => {
    const boastPath = buildAutoBallWaypoints({ x: 14, y: 135 }, { x: 80, y: 35 }, 'boast');
    expect(boastPath).toHaveLength(4);
    expect(boastPath[1].x).toBe(2); // hits left side wall
    expect(boastPath[2].y).toBe(2); // then hits front wall

    const drivePath = buildAutoBallWaypoints({ x: 15, y: 120 }, { x: 12, y: 140 }, 'drive');
    expect(drivePath).toHaveLength(3);
    expect(drivePath[1].y).toBe(2);
  });

  it('samples polyline and interpolates ball & players smoothly at t=0, 0.5, 1', () => {
    const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    expect(samplePolyline(line, 0.5).x).toBeCloseTo(50);

    const pattern = PSA_PRO_PATTERNS[0];
    const startFrame = interpolateRallyFrame(pattern, 0, 0);
    const midFrame = interpolateRallyFrame(pattern, 0, 0.5);
    const endFrame = interpolateRallyFrame(pattern, 0, 1);

    expect(startFrame.p1).toEqual(pattern.initialP1);
    expect(endFrame.p1).toEqual(pattern.steps[0].p1End);
    expect(midFrame.ball.scale).toBeGreaterThan(1);
  });
});
