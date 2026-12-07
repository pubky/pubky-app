export const POST_INPUT_VARIANT = {
  REPLY: 'reply',
  POST: 'post',
  REPOST: 'repost',
  EDIT: 'edit',
} as const;

export const POST_INPUT_BUTTON_LABEL = {
  [POST_INPUT_VARIANT.REPLY]: 'submitReply',
  [POST_INPUT_VARIANT.POST]: 'submitPost',
  [POST_INPUT_VARIANT.REPOST]: 'submitRepost',
  [POST_INPUT_VARIANT.EDIT]: 'submitEdit',
} as const;

export const POST_INPUT_PLACEHOLDER = {
  [POST_INPUT_VARIANT.REPLY]: 'replyPlaceholder',
  [POST_INPUT_VARIANT.POST]: 'postPlaceholder',
  [POST_INPUT_VARIANT.REPOST]: 'repostPlaceholder',
  [POST_INPUT_VARIANT.EDIT]: 'editPlaceholder',
} as const;
