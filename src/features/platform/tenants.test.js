import { describe, it, expect } from 'vitest';
import {
  normalizeClubSlug,
  getTenantStudentDomain,
  isSuperAdminEmail,
  resolveInitialTenantId,
  DEFAULT_TENANT_ID,
} from './tenants';

describe('Multi-Tenant SaaS Platform Helpers', () => {
  it('normalizes valid club slugs and rejects reserved or too-short slugs', () => {
    expect(normalizeClubSlug('  DBS Squash!  ')).toBe('dbs-squash');
    expect(normalizeClubSlug('HKSC_2026')).toBe('hksc-2026');
    expect(normalizeClubSlug('ab')).toBe('');
    expect(normalizeClubSlug('admin')).toBe('');
    expect(normalizeClubSlug('platform')).toBe('');
  });

  it('isolates student email domains per club while preserving default school domain', () => {
    expect(getTenantStudentDomain(DEFAULT_TENANT_ID)).toBe('bcklas.squash');
    expect(getTenantStudentDomain('dbs-squash')).toBe('dbs-squash.squash');
    expect(getTenantStudentDomain('hksc-club')).toBe('hksc-club.squash');
  });

  it('identifies platform super admin emails accurately', () => {
    expect(isSuperAdminEmail('CKYSAMS@bcklas.edu.hk')).toBe(true);
    expect(isSuperAdminEmail('other@club.hk')).toBe(false);
  });

  it('resolves tenant ID from URL query string', () => {
    expect(resolveInitialTenantId('?club=hksc-club')).toBe('hksc-club');
    expect(resolveInitialTenantId('')).toBe(DEFAULT_TENANT_ID);
  });
});
