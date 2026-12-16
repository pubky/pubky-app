// The library imports no app code, so it carries its own error classes; callers branch on `instanceof`.

/** A thrown value as an `Error`, whatever was thrown. */
export const asError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

export class IndexerError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'IndexerError';
  }
}

/** Malformed or contradictory input: a bad cursor, an invalid run, runs of different scopes. */
export class InvalidIndexInputError extends IndexerError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'InvalidIndexInputError';
  }
}

export class HomeserverUnreachableError extends IndexerError {
  readonly homeserver: string;

  constructor(homeserver: string, options?: ErrorOptions) {
    super(`homeserver ${homeserver} is unreachable`, options);
    this.name = 'HomeserverUnreachableError';
    this.homeserver = homeserver;
  }
}

/**
 * The user's storage refused the session its index files are read and written with (401, 403): nothing was read or
 * written. Unanswered as any failure is, so the saved index tries again later, never at once.
 */
export class StorageRefusedError extends HomeserverUnreachableError {
  readonly status: number;

  constructor(homeserver: string, status: number, options?: ErrorOptions) {
    super(homeserver, options);
    this.name = 'StorageRefusedError';
    this.message = `your storage refused this session (${status})`;
    this.status = status;
  }
}

/**
 * The user's storage is full (507): the write was refused and nothing landed. No retry fixes it until the user frees
 * space, so the saved index stops writing until the indexer starts again.
 */
export class StorageFullError extends IndexerError {
  readonly homeserver: string;

  constructor(homeserver: string, options?: ErrorOptions) {
    super(`the storage on ${homeserver} is full`, options);
    this.name = 'StorageFullError';
    this.homeserver = homeserver;
  }
}

export class RateLimitedError extends IndexerError {
  readonly homeserver: string;
  /** How long the homeserver asked us to wait, when it said. */
  readonly retryAfterMs?: number;

  constructor(homeserver: string, retryAfterMs?: number, options?: ErrorOptions) {
    super(`homeserver ${homeserver} rate limited the request`, options);
    this.name = 'RateLimitedError';
    this.homeserver = homeserver;
    this.retryAfterMs = retryAfterMs;
  }
}

/** A transport call did not settle within its deadline; its signal was aborted. */
export class RequestTimeoutError extends IndexerError {
  readonly timeoutMs: number;

  constructor(timeoutMs: number, options?: ErrorOptions) {
    super(`request did not settle within ${timeoutMs} ms`, options);
    this.name = 'RequestTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

/** The caller's `AbortSignal` fired. Everything committed before it stays valid. */
export class IndexerAbortedError extends IndexerError {
  constructor(options?: ErrorOptions) {
    super('indexer operation aborted', options);
    this.name = 'IndexerAbortedError';
  }
}

/** A call that needs a running indexer, made before `start` or after `stop`. */
export class IndexerNotStartedError extends IndexerError {
  constructor(options?: ErrorOptions) {
    super('the indexer is not started', options);
    this.name = 'IndexerNotStartedError';
  }
}

/** Another holder has the index file locked (423): a fold that meets it leaves the file to that holder. */
export class IndexFileLockedError extends IndexerError {
  readonly path: string;

  constructor(path: string, options?: ErrorOptions) {
    super(`index file ${path} is locked by another writer`, options);
    this.name = 'IndexFileLockedError';
    this.path = path;
  }
}

/** A write or refresh presented a lock that expired or was released (412): the homeserver refused the write. */
export class IndexFileLockLostError extends IndexerError {
  readonly path: string;

  constructor(path: string, options?: ErrorOptions) {
    super(`the lock on index file ${path} was lost`, options);
    this.name = 'IndexFileLockLostError';
    this.path = path;
  }
}
