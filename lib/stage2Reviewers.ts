import { CONTEST_OFFICES } from './types';

export const STAGE2_REVIEWERS = CONTEST_OFFICES.map(({ division, office }, index) => ({
  id: `stage2-${index + 1}`,
  division,
  office,
  title: `${office}장`,
  passwordKey: `stage2:${office}`,
}));

export function isStage2PasswordKey(key: string) {
  return STAGE2_REVIEWERS.some(reviewer => reviewer.passwordKey === key);
}

export function validStage2Password(value: unknown) {
  return typeof value === 'string' && (value === '' || /^\d{4}$/.test(value));
}
