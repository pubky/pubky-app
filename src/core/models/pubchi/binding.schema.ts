import type { OwnerBindingV1 } from '@/libs/pubchi/schemas/tenant';

export type PubchiBindingRecord = OwnerBindingV1 & {
  id: string;
};

export const pubchiBindingTableSchema = '&id, owner';

export function bindingRecordId(owner: string, bot: string): string {
  return `${owner}:${bot}`;
}
