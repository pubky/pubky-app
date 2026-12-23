import { Button } from '@/atoms/Button/Button';
import { Typography } from '@/atoms/Typography/Typography';

/** The panel is narrow, so its action goes beside the text. Settings has room for it below. */
const LAYOUTS = {
  row: {
    box: 'flex flex-wrap items-center gap-2 rounded-lg border p-3',
    text: 'min-w-0 flex-1 basis-48',
    button: 'sm',
  },
  column: {
    box: 'flex flex-col items-start gap-3 rounded-md border border-border p-4',
    text: undefined,
    button: undefined,
  },
} as const;

type PubchiNoticeProps = {
  text: string;
  layout?: keyof typeof LAYOUTS;
  role?: 'status' | 'alert';
  testId?: string;
  action?: string;
  actionTestId?: string;
  disabled?: boolean;
  onAction?: () => void;
};

/** One thing the user should know or do before Pubchi works as expected. */
export function PubchiNotice({
  text,
  layout = 'row',
  role,
  testId,
  action,
  actionTestId,
  disabled,
  onAction,
}: PubchiNoticeProps) {
  const styles = LAYOUTS[layout];
  return (
    <div data-testid={testId} className={styles.box}>
      <Typography role={role} size="sm" className={styles.text}>
        {text}
      </Typography>
      {action ? (
        <Button
          type="button"
          variant="outline"
          size={styles.button}
          data-testid={actionTestId}
          disabled={disabled}
          onClick={onAction}
        >
          {action}
        </Button>
      ) : null}
    </div>
  );
}
