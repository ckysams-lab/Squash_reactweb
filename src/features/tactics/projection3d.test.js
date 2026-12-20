import { describe, it, expect } from 'vitest';
import {
  projectCourt3D,
  computeBallZ,
  buildPlayerHeatmap,
} from './projection3d';

describe('3D Glass Court Projection & Heatmap', () => {
  it('projects back wall wider and lower than front wall, and elevates z upward', () => {
    const frontLeft = projectCourt3D(0, 0, 0);
    const backLeft = projectCourt3D(0, 152, 0);
    const frontTop = projectCourt3D(50, 0, 68);
    const frontFloor = projectCourt3D(50, 0, 0);

    expect(backLeft.x).toBeLessThan(frontLeft.x); // wider at bottom (closer to camera)
    expect(backLeft.y).toBeGreaterThan(frontLeft.y);
    expect(frontTop.y).toBeLessThan(frontFloor.y); // higher z goes upward
  });

  it('computes higher ball elevation for lob than drop', () => {
    expect(computeBallZ('lob', 0.5)).toBeGreaterThan(computeBallZ('drop', 0.5));
  });

  it('aggregates tactical_shots into player heatmap zones', () => {
    const shots = [
      { player: '陳小明', zone: 'Front-Left', shotResult: 'winner' },
      { player: '陳小明', zone: 'Front-Left', shotResult: 'winner' },
      { player: '陳小明', zone: 'Back-Right', shotResult: 'error' },
      { player: '李大文', zone: 'Front-Left', shotResult: 'winner' },
    ];
    const heat = buildPlayerHeatmap(shots, '陳小明');
    expect(heat).toHaveLength(2);
    expect(heat[0].zone).toBe('Front-Left');
    expect(heat[0].winners).toBe(2);
    expect(heat[1].errors).toBe(1);
  });
});
