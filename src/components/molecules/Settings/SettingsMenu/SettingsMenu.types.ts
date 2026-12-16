export interface SettingsMenuItem {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  /** Stable identifier used for React keys and data-cy hooks. */
  id: string;
  path: string;
  /** Listed only in a build with the local index, where its page holds the read source switch. */
  localIndexOnly?: boolean;
}
