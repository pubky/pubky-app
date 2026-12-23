'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode, Ref } from 'react';
import { Button } from '@/atoms/Button/Button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/atoms/Collapsible/Collapsible';
import { Typography } from '@/atoms/Typography/Typography';
import { pubchiBasisKey } from '@/libs/pubchi/basis-copy';
import { pubchiQuestionKey } from '@/libs/pubchi/questions';
import type { StoredConversationTurn } from '@/stores/pubchi/pubchi.store';
import { PubchiAnswerText } from '../PubchiAnswerText/PubchiAnswerText';
import { PubchiReceivedTags } from '../PubchiReceivedTags/PubchiReceivedTags';

type PubchiConversationProps = {
  turns: StoredConversationTurn[];
  /** Changes when a new conversation starts, so an opened exchange does not stay open in the next one. */
  generation: number;
  /** The newest answer with its proposal and evidence. Without it the saved text is shown. */
  latestAnswer?: ReactNode;
  latestRef?: Ref<HTMLElement>;
  currentUserPubky?: string | null;
  onNew: () => void;
};

export function PubchiConversation({
  turns,
  generation,
  latestAnswer,
  latestRef,
  currentUserPubky,
  onNew,
}: PubchiConversationProps) {
  const ui = useTranslations('PubchiConversation');
  const questionText = useTranslations('PubchiQuestions');
  // Fixed questions are sent in English. Show them in the language of the button the user pressed.
  const displayQuestion = (text: string) => {
    const key = pubchiQuestionKey(text);
    return key ? questionText(key) : text;
  };

  const exchanges: { question?: StoredConversationTurn; answers: StoredConversationTurn[] }[] = [];
  for (const turn of turns) {
    const current = exchanges.at(-1);
    if (turn.role === 'user') exchanges.push({ question: turn, answers: [] });
    else if (current && current.answers.length === 0) current.answers.push(turn);
    else exchanges.push({ answers: [turn] });
  }
  const latest = exchanges.pop();

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="pubchi-conversation">
      <div className="flex items-center justify-between gap-2">
        <Typography as="h2" size="sm" className="font-semibold">
          {ui('title')}
        </Typography>
        <Button type="button" variant="ghost" size="sm" onClick={onNew}>
          {ui('new')}
        </Button>
      </div>
      {exchanges.map(({ question, answers }, index) => (
        <Collapsible
          key={`${generation}-${index}-${question?.text ?? answers[0]?.text}`}
          className="min-w-0 rounded-lg border"
        >
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="group h-auto w-full justify-between rounded-lg p-3 text-left whitespace-normal"
            >
              <span className="min-w-0 wrap-anywhere">
                {question ? displayQuestion(question.text) : ui('earlierAnswer')}
              </span>
              <ChevronDown aria-hidden="true" className="transition-transform group-data-[state=open]:rotate-180" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="flex min-w-0 flex-col gap-3 px-3 pb-3">
            {answers.map((turn) => (
              <SavedAnswer key={turn.text} turn={turn} currentUserPubky={currentUserPubky} />
            ))}
            {answers.length === 0 ? <Typography size="sm">{ui('noAnswer')}</Typography> : null}
          </CollapsibleContent>
        </Collapsible>
      ))}
      <section
        ref={latestRef}
        key={`latest-${generation}`}
        className="flex min-w-0 flex-col gap-3 rounded-lg border p-3"
      >
        {latest?.question ? (
          <div className="min-w-0">
            <Typography size="xs" className="text-muted-foreground">
              {ui('you')}
            </Typography>
            <Typography size="sm" className="wrap-anywhere whitespace-pre-wrap">
              {displayQuestion(latest.question.text)}
            </Typography>
          </div>
        ) : null}
        {latestAnswer && (!latest || latest.answers.length > 0)
          ? latestAnswer
          : latest?.answers.map((turn) => (
              <SavedAnswer key={turn.text} turn={turn} currentUserPubky={currentUserPubky} />
            ))}
      </section>
    </div>
  );
}

function SavedAnswer({ turn, currentUserPubky }: { turn: StoredConversationTurn; currentUserPubky?: string | null }) {
  const basisText = useTranslations('PubchiBasis');
  return (
    <div className="min-w-0">
      <Typography size="xs" className="text-muted-foreground">
        {basisText(pubchiBasisKey(turn.basis))}
      </Typography>
      {turn.receivedTags ? (
        // The saved text is English, and as Markdown it would turn a tag such as "www.example.org" into a link.
        <PubchiReceivedTags result={turn.receivedTags} currentUserPubky={currentUserPubky} showSources={false} />
      ) : (
        <PubchiAnswerText text={turn.text} currentUserPubky={currentUserPubky} />
      )}
    </div>
  );
}
