import { Button } from '@/atoms/Button/Button';
import { Typography } from '@/atoms/Typography/Typography';

type PubchiNoticeProps = {
  text: string;
  testId?: string;
  action?: string;
  actionTestId?: string;
  disabled?: boolean;
  onAction?: () => void;
};

/** One thing the user should know or do before Pubchi works as expected. */
export function PubchiNotice({ text, testId, action, actionTestId, disabled, onAction }: PubchiNoticeProps) {
  return (
    <div data-testid={testId} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
      <Typography role="status" size="sm" className="min-w-0 flex-1 basis-48">
        {text}
      </Typography>
      {action ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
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
