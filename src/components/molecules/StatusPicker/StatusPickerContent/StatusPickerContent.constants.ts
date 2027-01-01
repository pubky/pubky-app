import type { StatusKey } from '@/libs/status/status.types';

export const STATUS_OPTIONS = [
  'available',
  'away',
  'vacationing',
  'working',
  'traveling',
  'celebrating',
  'sick',
  'noStatus',
] as const satisfies readonly StatusKey[];
