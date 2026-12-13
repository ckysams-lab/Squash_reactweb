import { describe, it, expect } from 'vitest';
import {
  ALERT_PRESETS,
  isAlertActive,
  shouldShowAlertToUser,
  formatAlertWhatsAppText,
} from './model';

describe('alerts model', () => {
  it('contains rainstorm, typhoon, and reschedule presets', () => {
    const ids = ALERT_PRESETS.map((p) => p.id);
    expect(ids).toContain('black_rain');
    expect(ids).toContain('typhoon_t8');
    expect(ids).toContain('reschedule');
  });

  it('filters expired and inactive alerts properly', () => {
    const now = 1_700_000_000_000;
    expect(isAlertActive({ active: true, expiresAt: now + 60_000 }, now)).toBe(true);
    expect(isAlertActive({ active: true, expiresAt: now - 1000 }, now)).toBe(false);
    expect(isAlertActive({ active: false, expiresAt: now + 60_000 }, now)).toBe(false);
  });

  it('targets specific training classes for students while admins see all', () => {
    const now = Date.now();
    const alert = { active: true, targetClass: '校隊A班', expiresAt: now + 3600_000 };
    expect(shouldShowAlertToUser(alert, { role: 'admin' }, now)).toBe(true);
    expect(
      shouldShowAlertToUser(alert, { role: 'student', currentUserInfo: { squashClass: '校隊A班, 星期六班' } }, now)
    ).toBe(true);
    expect(
      shouldShowAlertToUser(alert, { role: 'student', currentUserInfo: { squashClass: '初階興趣班' } }, now)
    ).toBe(false);
  });

  it('formats WhatsApp broadcast text cleanly', () => {
    const txt = formatAlertWhatsAppText({
      severity: 'critical',
      title: '黑雨停課',
      targetClass: 'ALL',
      message: '今日暫停一次',
    });
    expect(txt).toContain('黑雨停課');
    expect(txt).toContain('全體壁球校隊隊員及家長');
  });
});
