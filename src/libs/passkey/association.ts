type PasskeyAssociationEnv = Record<string, string | undefined>;

/**
 * Server-side runtime environment variables controlling the `.well-known` passkey association
 * endpoints (`/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association`):
 *
 * - `PASSKEY_ANDROID_CERT_SHA256`: comma-separated 32-byte colon-delimited SHA-256 APK signing
 *   certificate fingerprints (`XX:XX:...:XX`). Production deployments MUST use Pubky Ring's
 *   release signing fingerprints.
 * - `PASSKEY_ANDROID_PACKAGE`: optional Android application ID (defaults to `to.pubky.ring`).
 * - `PASSKEY_IOS_APP_IDS`: comma-separated Apple App IDs in `<TEAM_ID>.<bundle_id>` format
 *   (10-character uppercase alphanumeric Team ID followed by a reverse-DNS bundle ID).
 *
 * All three variables fail closed: if any entry is malformed, the corresponding association
 * payload returns an empty list rather than serving partial or invalid entries.
 */
const SHA256_FINGERPRINT_RE = /^[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){31}$/;
const ANDROID_PACKAGE_RE = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const IOS_APP_ID_RE =
  /^[A-Z0-9]{10}\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

function parseValidatedList(
  value: string | undefined,
  pattern: RegExp,
  transform: (item: string) => string = (item) => item,
): string[] {
  if (!value || value.trim() === '') return [];
  const entries = value.split(',').map((item) => item.trim());
  const validated: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!pattern.test(entry)) return [];
    const normalized = transform(entry);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      validated.push(normalized);
    }
  }
  return validated;
}

/** Pubky Ring's Android application ID. */
export const DEFAULT_ANDROID_PACKAGE = 'to.pubky.ring';

export function getPasskeyAssetLinks(env: PasskeyAssociationEnv = process.env) {
  const fingerprints = parseValidatedList(env.PASSKEY_ANDROID_CERT_SHA256, SHA256_FINGERPRINT_RE, (fp) =>
    fp.toUpperCase(),
  );
  if (fingerprints.length === 0) return [];
  const rawPackage = env.PASSKEY_ANDROID_PACKAGE?.trim();
  const packageName = rawPackage || DEFAULT_ANDROID_PACKAGE;
  if (!ANDROID_PACKAGE_RE.test(packageName)) return [];
  return [
    {
      relation: ['delegate_permission/common.get_login_creds'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}

export function getAppleAppSiteAssociation(env: PasskeyAssociationEnv = process.env) {
  return { webcredentials: { apps: parseValidatedList(env.PASSKEY_IOS_APP_IDS, IOS_APP_ID_RE) } };
}
