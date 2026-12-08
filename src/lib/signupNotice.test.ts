import { describe, it, expect } from 'vitest';
import { signupNoticeText } from './signupNotice';

describe('signupNoticeText', () => {
  it('names the member and their email', () => {
    expect(signupNoticeText({ displayName: ' Ana Pop ', email: 'ana@example.com' })).toEqual({ title: 'New sign-up', body: 'Ana Pop (ana@example.com) just created an account.' });
  });
  it('copes with missing fields', () => {
    expect(signupNoticeText({}).body).toBe('Someone just created an account.');
    expect(signupNoticeText({ displayName: 42, email: null }).body).toBe('Someone just created an account.');
  });
});
