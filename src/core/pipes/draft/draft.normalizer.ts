import { isEqual } from 'lodash-es';
import {
  buildFile,
  buildPost,
  type BuiltFile,
  type BuiltPost,
  decodeContent,
  decodeObject,
  deletionPaths,
  editPost,
  encodeContent,
  idMicros,
  type NewPost,
  parseUri,
  type Post,
  toPath,
  toUrl,
} from 'pubky-social-specs';
import { ARTICLE_ATTACHMENT_MAX_FILES } from '@/config/posts';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { deserializeArticleBody, serializeArticleBody } from '@/libs/post/articleInlineMedia';
import { getComposerEmbedUrl, getComposerEmbedUrls } from '@/libs/post/postEmbedUrl';
import { stripMarkupTags } from '@/libs/post/stripMarkupTags';
import { DRAFT_AUTOSAVE_ID, type DraftFileSchema, type DraftModelSchema } from '@/models/draft/draft.schema';
import type { Pubky } from '@/models/models.types';
import type { Draft, DraftContent, DraftTarget } from '@/pipes/draft/draft.types';
import { toSpecsValidationError } from '@/pipes/specs.errors';

export class DraftNormalizer {
  private constructor() {}

  static toStoredFile(file: File, bytes: ArrayBuffer): DraftFileSchema {
    return { name: file.name, type: file.type, last_modified: file.lastModified, bytes };
  }

  static fromStoredFile({ name, type, last_modified, bytes }: DraftFileSchema): File {
    return new File([bytes], name, { type, lastModified: last_modified });
  }

  static fromStored(row: DraftModelSchema): Draft {
    return {
      id: row.id,
      isAutosave: row.id === DRAFT_AUTOSAVE_ID,
      updatedAt: row.updated_at,
      content: row.content,
      articleTitle: row.article_title,
      isArticle: row.is_article,
      tags: row.tags,
      attachments: row.attachments.map((file) => this.fromStoredFile(file)),
      inlineMedia: row.inline_media.map(({ uri, file }) => ({ uri, file: this.fromStoredFile(file) })),
      embed: row.embed ?? null,
    };
  }

  /** Whether two drafts hold the same composer. Files compare by name, type, date and size, not byte by byte. */
  static isSameContent(a: DraftContent, b: DraftContent): boolean {
    return isEqual(this.contentKey(a), this.contentKey(b));
  }

  private static contentKey({ content, articleTitle, isArticle, tags, attachments, inlineMedia, embed }: DraftContent) {
    const file = ({ name, type, lastModified, size }: File) => [name, type, lastModified, size];
    return [
      content,
      articleTitle,
      isArticle,
      tags,
      attachments.map(file),
      inlineMedia.map(({ uri, file: media }) => [uri, file(media)]),
      embed?.picked ?? null,
      embed?.removed ?? null,
    ];
  }

  // Markup with no text, such as `<b />`, counts as no text
  static isEmpty({ content, articleTitle, tags, attachments }: DraftContent): boolean {
    return !stripMarkupTags(content).trim() && !articleTitle.trim() && tags.length === 0 && attachments.length === 0;
  }

  /** Whether the data model takes the draft as a post: an article needs a title, a note text or a file. */
  static isPost({ is_article, article_title, content, attachments }: DraftModelSchema): boolean {
    return is_article ? Boolean(article_title.trim()) : Boolean(content.trim()) || attachments.length > 0;
  }

  /** Replies and reposts are plain posts, so an article draft cannot go into them. */
  static canLoad({ isArticle }: Pick<Draft, 'isArticle'>, target: DraftTarget): boolean {
    return target === 'post' || !isArticle;
  }

  /** Where a draft file's copy goes: `files/{hash}.{ext}` under the owner's private tree. */
  static toPrivateFile(owner: Pubky, file: DraftFileSchema, mediaId: string): BuiltFile {
    return this.build(() => buildFile(owner, { id: mediaId, type: file.type, root: 'private' }), 'buildFile', {
      owner,
      type: file.type,
    });
  }

  /**
   * The owner's public media an article body references with no file of its own, such as an image
   * typed in markdown mode: the draft stores a private copy of each, since a private object never
   * references public media (ADR-0027).
   */
  static publicMediaOf(owner: Pubky, row: DraftModelSchema): string[] {
    if (!row.is_article) return [];
    const staged = new Set(row.inline_media.map(({ uri }) => uri));
    return this.serialize(owner, row).inlineUris.filter((uri) => {
      if (staged.has(uri)) return false;
      try {
        const at = parseUri(uri);
        return at.kind === 'file' && at.root === 'public' && at.owner === owner;
      } catch {
        return false;
      }
    });
  }

  /**
   * The private post a saved draft is stored as, the next version of `head` when it has one.
   * `media` gives the private copy of each stored file and `copies` the file each public body image
   * is copied from. Tags and the author's choice of embed stay on this device: a post holds no tags,
   * and could not tell a removed embed from one never chosen.
   */
  static toRemotePost({
    owner,
    row,
    media,
    copies,
    head,
  }: {
    owner: Pubky;
    row: DraftModelSchema;
    media: ReadonlyMap<DraftFileSchema, BuiltFile>;
    copies: ReadonlyMap<string, DraftFileSchema>;
    head: { url: string; post: Post } | null;
  }): BuiltPost {
    const urlOf = (file: DraftFileSchema) => {
      const built = media.get(file);
      if (!built) throw this.invalid('toRemotePost', 'A draft file has no private copy', { name: file.name });
      return built.url;
    };
    const attachmentOf = (file: DraftFileSchema) => ({ uri: urlOf(file), name: file.name.trim() || null });

    let input: NewPost;
    if (row.is_article) {
      const serialized = this.serialize(owner, row);
      const cover = row.attachments[0];
      input = {
        kind: 'article',
        title: row.article_title,
        body: serialized.body,
        cover_image: cover ? urlOf(cover) : null,
        // Another user's media, or a private file of the draft that could not be read, stays as referenced
        attachments: serialized.inlineUris.map((uri) => {
          const file = row.inline_media.find((entry) => entry.uri === uri)?.file ?? copies.get(uri);
          return file ? attachmentOf(file) : { uri };
        }),
        root: 'private',
      };
    } else {
      input = { content: row.content, attachments: row.attachments.map(attachmentOf), root: 'private' };
    }

    return this.build(
      () => {
        const built = buildPost(owner, input);
        return head ? editPost(owner, head.url, this.onHead(head.post, built.object)) : built;
      },
      'buildPost',
      { owner, isArticle: row.is_article },
    );
  }

  /**
   * The private files a private post references: its attachments and its cover. A collection another
   * client stored there counts too, so deleting a draft never deletes the cover it shares.
   */
  static mediaOf(post: Post): string[] {
    const cover = decodeContent(post)?.content.cover_image ?? null;
    return [...post.attachments.map(({ uri }) => uri), ...(cover ? [cover] : [])].filter((uri) => {
      try {
        const at = parseUri(uri);
        return at.kind === 'file' && at.root === 'private';
      } catch {
        return false;
      }
    });
  }

  /**
   * A saved draft as the homeserver stores it, or null for a post no composer writes (a collection).
   * `files` holds the private files that could be read and `stagedUris` the composer URI each one
   * is restored under in an article body. Media that could not be read is left out.
   */
  static fromRemotePost({
    id,
    tags,
    embed,
    owner,
    url,
    post,
    files,
    stagedUris,
  }: {
    id: string;
    tags: string[];
    embed: DraftModelSchema['embed'];
    owner: Pubky;
    url: string;
    post: Post;
    files: ReadonlyMap<string, DraftFileSchema>;
    stagedUris: ReadonlyMap<string, string>;
  }): DraftModelSchema | null {
    const envelope = this.build(() => decodeContent(post), 'decodeContent', { url });
    if (envelope?.kind === 'collection') return null;
    const base = {
      id,
      tags,
      embed: null,
      updated_at: this.savedAtOf(url),
      remote_head: url,
      remote_media: this.mediaOf(post),
      unsent: false,
    };
    if (envelope === null) {
      return {
        ...base,
        embed: this.embedInText(embed, post.content),
        content: post.content,
        article_title: '',
        is_article: false,
        attachments: post.attachments.flatMap(({ uri }) => files.get(uri) ?? []),
        inline_media: [],
      };
    }

    const { title, body, cover_image } = envelope.content;
    const cover = cover_image ? files.get(cover_image) : undefined;
    const { body: content } = deserializeArticleBody({
      body,
      slot: (index) => {
        const uri = post.attachments[index]?.uri;
        return uri === undefined ? undefined : (stagedUris.get(uri) ?? uri);
      },
      authorPubky: owner,
    });
    return {
      ...base,
      content,
      article_title: title,
      is_article: true,
      attachments: cover ? [cover] : [],
      inline_media: post.attachments.flatMap(({ uri }) => {
        const file = files.get(uri);
        const staged = stagedUris.get(uri);
        return file && staged ? [{ uri: staged, file }] : [];
      }),
    };
  }

  /**
   * The author's choice of embed for the links `content` holds, as the composer keeps it: a text another
   * device changed may no longer have them. An article embeds nothing.
   */
  private static embedInText(embed: DraftModelSchema['embed'], content: string): DraftModelSchema['embed'] {
    const options = { quotesAppPosts: true };
    const links = embed && getComposerEmbedUrl(content, options) ? getComposerEmbedUrls(content, options) : [];
    const keep = (link: string | null | undefined) => (link && links.includes(link) ? link : null);
    const picked = keep(embed?.picked);
    const removed = keep(embed?.removed);
    return picked || removed ? { picked, removed } : null;
  }

  /** A private collection is no composer's draft: it is neither listed, counted nor deleted. */
  static isCollection(url: string, post: Post): boolean {
    return this.build(() => decodeContent(post), 'decodeContent', { url })?.kind === 'collection';
  }

  static decodePost(url: string, bytes: Uint8Array): Post {
    return this.build(() => decodeObject(url, bytes, 'post'), 'decodeObject', { url });
  }

  /** When a stored version was written, in milliseconds: its edit id is a time. */
  static savedAtOf(versionUrl: string): number {
    return Math.floor(idMicros(this.editIdOf(versionUrl)) / 1000);
  }

  static editIdOf(versionUrl: string): string {
    const at = this.build(() => parseUri(versionUrl), 'parseUri', { url: versionUrl });
    if (at.kind !== 'post' || at.editId === undefined) {
      throw this.invalid('editIdOf', 'Not a post version', { url: versionUrl });
    }
    return at.editId;
  }

  /** The id of the post a stored version belongs to. */
  static postIdOf(versionUrl: string): string {
    const at = this.build(() => parseUri(versionUrl), 'parseUri', { url: versionUrl });
    if (at.kind !== 'post') throw this.invalid('postIdOf', 'Not a post version', { url: versionUrl });
    return at.id;
  }

  /** The URLs to DELETE for a draft, given the versions a LIST of its directory found. */
  static deletionUrls(owner: Pubky, postId: string, versionUrls: string[]): string[] {
    return this.build(
      () =>
        deletionPaths({ kind: 'post', id: postId, listings: versionUrls.map((url) => toPath(url)) }).map((path) =>
          toUrl(owner, path),
        ),
      'deletionPaths',
      { postId },
    );
  }

  private static serialize(owner: Pubky, row: DraftModelSchema) {
    const serialized = serializeArticleBody({
      body: row.content,
      slotOffset: 0,
      authorPubky: owner,
      maxInlineMedia: ARTICLE_ATTACHMENT_MAX_FILES,
    });
    if (serialized.errors.length > 0) {
      throw this.invalid('toRemotePost', 'A draft article body cannot be stored', {
        codes: serialized.errors.map(({ code }) => code),
      });
    }
    return serialized;
  }

  /**
   * `next` written over the head: what a draft does not model (a reply's parent, an embed, the
   * alt text of a kept file, members another client added) stays as the head has it.
   */
  private static onHead(head: Post, next: Post): Post {
    const headEnvelope = decodeContent(head);
    const nextEnvelope = decodeContent(next);
    return {
      ...head,
      kind: next.kind,
      content:
        headEnvelope?.kind === 'article' && nextEnvelope?.kind === 'article'
          ? encodeContent({ ...headEnvelope.content, ...nextEnvelope.content })
          : next.content,
      // Spread from the head's, so what another client stored on an attachment stays
      attachments: next.attachments.map((attachment) => {
        const previous = head.attachments.find(({ uri }) => uri === attachment.uri);
        return {
          ...previous,
          ...attachment,
          alt: attachment.alt ?? previous?.alt ?? null,
          name: attachment.name ?? previous?.name ?? null,
        };
      }),
    };
  }

  private static invalid(operation: string, message: string, context: Record<string, unknown>) {
    return Err.validation(ValidationErrorCode.INVALID_INPUT, message, {
      service: ErrorService.Local,
      operation,
      context,
    });
  }

  private static build<T>(run: () => T, operation: string, context: Record<string, unknown>): T {
    try {
      return run();
    } catch (error) {
      throw toSpecsValidationError(error, operation, context);
    }
  }
}
