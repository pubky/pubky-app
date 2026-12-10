export interface SignInState {
  /** Auth URL callback successfully resolved (20%) */
  authUrlResolved: boolean;
  /** Profile check completed */
  profileChecked: boolean;
  /** Settings synced with the homeserver */
  homeserverSynced: boolean;
  /** The account's data read from the homeserver: last read, mutes, feeds, bookmarks */
  bootstrapFetched: boolean;
}

export interface SignInActions {
  setAuthUrlResolved: (value: boolean) => void;
  setProfileChecked: (value: boolean) => void;
  setBootstrapFetched: (value: boolean) => void;
  setHomeserverSynced: (value: boolean) => void;
  reset: () => void;
}

export type SignInStore = SignInState & SignInActions;

export const signInInitialState: SignInState = {
  authUrlResolved: false,
  profileChecked: false,
  bootstrapFetched: false,
  homeserverSynced: false,
};

export enum SignInActionTypes {
  SET_AUTH_URL_RESOLVED = 'SET_AUTH_URL_RESOLVED',
  SET_PROFILE_CHECKED = 'SET_PROFILE_CHECKED',
  SET_BOOTSTRAP_FETCHED = 'SET_BOOTSTRAP_FETCHED',
  SET_HOMESERVER_SYNCED = 'SET_HOMESERVER_SYNCED',
  RESET = 'RESET',
}
