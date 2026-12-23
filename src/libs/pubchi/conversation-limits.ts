/**
 * Conversation limits of the Pubchi request contract. They live apart from the schemas because the store needs them,
 * and the store is in the root layout: importing a schema there loads the whole Pubky SDK on every page.
 */
export const MAX_CONVERSATION_TURNS = 8;
export const MAX_CONVERSATION_TURN_CODE_POINTS = 600;
export const MAX_CONVERSATION_CODE_POINTS = 4_800;
