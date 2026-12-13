import { describe, it, expect } from 'vitest';
import {
  resolveBranding,
  resolveCoachAccess,
  getPermissionsForRole,
} from './model';

describe('RBAC & White-Label model', () => {
  it('resolves custom branding and safely falls back to defaults', () => {
    const def = resolveBranding({});
    expect(def.clubName).toBe('正覺壁球');
    expect(def.accentColor).toBe('#2563eb');

    const custom = resolveBranding({
      clubName: '香港壁球精英學院',
      clubSubtitle: 'HK SQUASH ACADEMY',
      accentColor: '#059669',
    });
    expect(custom.clubName).toBe('香港壁球精英學院');
    expect(custom.systemTitle).toBe('香港壁球精英學院管理系統');
    expect(custom.accentColor).toBe('#059669');

    const badColor = resolveBranding({ accentColor: 'not-a-hex' });
    expect(badColor.accentColor).toBe('#2563eb');
  });

  it('grants full permissions to whitelisted owner and restricts assistant coaches', () => {
    const staffDirectory = [
      { email: 'assist@club.hk', name: '張助教', role: 'assistant', active: true },
    ];

    const owner = resolveCoachAccess({
      role: 'admin',
      userEmail: 'ckysams@bcklas.edu.hk',
      staffDirectory,
    });
    expect(owner.coachRole).toBe('owner');
    expect(owner.permissions.canViewFinance).toBe(true);
    expect(owner.permissions.canManageSettings).toBe(true);
    expect(owner.permissions.canDeleteStudents).toBe(true);

    const assistant = resolveCoachAccess({
      role: 'admin',
      userEmail: 'assist@club.hk',
      staffDirectory,
    });
    expect(assistant.coachRole).toBe('assistant');
    expect(assistant.permissions.canViewFinance).toBe(false);
    expect(assistant.permissions.canManageSettings).toBe(false);
    expect(assistant.permissions.canDeleteStudents).toBe(false);
    expect(assistant.permissions.canManageAttendance).toBe(true);
    expect(assistant.permissions.canManageUmpire).toBe(true);
  });

  it('always treats @bcklas.squash accounts as students', () => {
    const res = resolveCoachAccess({
      role: 'student',
      userEmail: '6a1@bcklas.squash',
    });
    expect(res.coachRole).toBe('student');
    expect(res.permissions.isStaff).toBe(false);
    expect(getPermissionsForRole('student').canManageAttendance).toBe(false);
  });
});
