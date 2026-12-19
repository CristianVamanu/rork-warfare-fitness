import { describe, it, expect } from 'vitest';
import { cleanTrainerApplication, mayApply } from './trainerApplication';

const good = { experience: 'Five years coaching in a commercial gym.', qualifications: 'Level 3 PT', specialties: 'Strength', why: 'I want to coach online with a real system.' };

describe('cleanTrainerApplication', () => {
  it('accepts a complete form and tidies the link', () => {
    expect(cleanTrainerApplication({ ...good, link: 'instagram.com/coach' })).toEqual({ ...good, link: 'https://instagram.com/coach' });
    expect(cleanTrainerApplication(good)).toEqual(good);
  });
  it('asks for more when an answer is too thin', () => {
    expect(cleanTrainerApplication({ ...good, experience: 'some' })).toMatch(/experience/);
    expect(cleanTrainerApplication({ ...good, qualifications: '' })).toMatch(/qualifications/);
    expect(cleanTrainerApplication({ ...good, why: 'money' })).toMatch(/why/);
  });
  it('rejects a link that is not a web address, and caps long text', () => {
    expect(cleanTrainerApplication({ ...good, link: 'javascript:alert(1)' })).toMatch(/link/);
    const r = cleanTrainerApplication({ ...good, why: 'x'.repeat(5000) });
    expect(typeof r === 'object' && r.why.length).toBe(1500);
  });
});

describe('mayApply', () => {
  it('lets a member apply, and apply again after being turned down', () => {
    expect(mayApply('user', null)).toBe(true);
    expect(mayApply(undefined, 'rejected')).toBe(true);
  });
  it('stops staff, and anyone with an application waiting or approved', () => {
    expect(mayApply('trainer', null)).toMatch(/already/);
    expect(mayApply('admin', null)).toMatch(/already/);
    expect(mayApply('user', 'pending')).toMatch(/already with us/);
    expect(mayApply('user', 'approved')).toMatch(/approved/);
  });
});
