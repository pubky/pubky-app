'use client';

import { useEffect, useReducer, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { Image } from '@/atoms/Image/Image';
import { Typography } from '@/atoms/Typography/Typography';
import { CONTENT_GUTTER_CLASS } from '@/config/layoutClasses';
import { cn } from '@/libs/utils/utils';
import { LANDING_FREEDOM_SECTION_ID } from './Landing.constants';

const SLIDE_DURATION_MS = 6000;
// A 2304 × 800 slide fills the 320px-tall mobile crop at 922 CSS pixels wide.
const ARTWORK_SIZES = '(max-width: 767px) 922px, (max-width: 1200px) 100vw, 1200px';

const FEATURES: Array<{ key: string; backgroundImage: string; title: string; description: string }> = [
  {
    key: 'creation',
    backgroundImage: '/images/landing-experience1.png',
    title: 'createWithoutLimits',
    description: 'postAnythingThoughtsArticlesPhotosVid',
  },
  {
    key: 'browsing',
    backgroundImage: '/images/landing-experience2.png',
    title: 'browseYourWay',
    description: 'switchBetweenLayoutsOrChangeYourReac',
  },
  {
    key: 'feeds',
    backgroundImage: '/images/landing-experience3.png',
    title: 'shapePerspectives',
    description: 'buildDynamicFeedsThatUpdateInRealTi',
  },
  {
    key: 'tagging',
    backgroundImage: '/images/landing-experience4.webp',
    title: 'tagEverything',
    description: 'tagPostsMediaAndProfilesToAddContex',
  },
  {
    key: 'collections',
    backgroundImage: '/images/landing-experience5.png',
    title: 'collectWhatMatters',
    description: 'savePostsWorthKeepingCurateYourOwnI',
  },
  {
    key: 'locks',
    backgroundImage: '/images/landing-experience6.webp',
    title: 'sellYourContent',
    description: 'putAPriceOnYourContentWithPubkyLoc',
  },
  {
    key: 'market',
    backgroundImage: '/images/landing-experience7.webp',
    title: 'makeALiving',
    description: 'sellProductsOnPubkyMarketTurnYourKe',
  },
];

interface Slides {
  active: number;
  artwork: number | null;
  loaded: number[];
  failed: number | null;
}

type SlideAction = { type: 'select' | 'loaded' | 'failed'; index: number } | { type: 'next' };

function updateSlides(slides: Slides, action: SlideAction): Slides {
  if (action.type === 'failed') {
    // Show the selected slide's copy on the plain card if its artwork fails.
    return {
      ...slides,
      failed: action.index === slides.active ? action.index : slides.failed,
      artwork: action.index === slides.active || action.index === slides.artwork ? null : slides.artwork,
      loaded: slides.loaded.filter((index) => index !== action.index),
    };
  }
  if (action.type === 'loaded') {
    if (slides.loaded.includes(action.index)) return slides;
    return {
      ...slides,
      artwork: action.index === slides.active ? action.index : slides.artwork,
      loaded: [...slides.loaded, action.index],
    };
  }

  const active = action.type === 'next' ? (slides.active + 1) % FEATURES.length : action.index;
  // Keep the outgoing artwork painted until the browser has decoded the incoming slide.
  return { ...slides, active, failed: null, artwork: slides.loaded.includes(active) ? active : slides.artwork };
}

export function LandingFreedomSection() {
  const ui = useTranslations('LandingFreedomSection');
  const sectionRef = useRef<HTMLElement>(null);
  const [slides, dispatch] = useReducer(updateSlides, { active: 0, artwork: null, loaded: [], failed: null });
  const activeSlide = slides.active;
  const [isSectionVisible, setIsSectionVisible] = useState(false);
  const [carouselRun, setCarouselRun] = useState(0);
  const canAdvance = isSectionVisible && (slides.artwork === activeSlide || slides.failed === activeSlide);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        const isVisible = entry.isIntersecting;
        setIsSectionVisible(isVisible);

        if (isVisible) {
          dispatch({ type: 'select', index: 0 });
          setCarouselRun((currentRun) => currentRun + 1);
        }
      },
      { threshold: 0.35 },
    );

    observer.observe(section);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!canAdvance) return;

    const timeoutId = window.setTimeout(() => dispatch({ type: 'next' }), SLIDE_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [activeSlide, carouselRun, canAdvance]);

  const slideNumber = String(activeSlide + 1).padStart(2, '0');

  return (
    <section
      ref={sectionRef}
      id={LANDING_FREEDOM_SECTION_ID}
      className="relative z-0 min-h-svh scroll-mt-[48px] py-10 sm:py-24"
    >
      <Container size="container" className={cn('gap-10', CONTENT_GUTTER_CLASS)}>
        <Container className="mx-0 max-w-[760px] gap-5">
          <Typography as="span" size="xs" className="text-brand tracking-[1.2px] uppercase">
            {ui('builtForFreedom')}
          </Typography>
          <Heading level={2} size="xl" className="max-w-[680px] text-4xl sm:text-6xl lg:max-w-none lg:whitespace-nowrap">
            {ui('youAre') + ' '}
            <br className="sm:hidden" />
            <span className="text-brand">{ui('theAlgorithm')}</span>
            {'.'}
          </Heading>
          <Typography size="md" className="max-w-[680px] text-muted-foreground sm:text-xl">
            {ui('nobodyFeedsYouCreateShapeAndExperienceThe')}
          </Typography>
        </Container>
        <article className="relative min-h-[560px] overflow-hidden rounded-md bg-card/80 p-12 pb-80 shadow-sm backdrop-blur-sm md:min-h-[368px] md:pb-24">
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-80 md:inset-0 md:h-auto">
            {FEATURES.map(({ key, backgroundImage }, index) => {
              if (slides.failed === index) return null;
              if (!(isSectionVisible && activeSlide === index) && !slides.loaded.includes(index)) return null;
              return (
                <Image
                  key={key}
                  src={backgroundImage}
                  alt=""
                  fill
                  unoptimized={false}
                  sizes={ARTWORK_SIZES}
                  loading="eager"
                  onLoad={() => dispatch({ type: 'loaded', index })}
                  onError={() => dispatch({ type: 'failed', index })}
                  className={cn(
                    'object-cover object-[calc(50%+100px)_100%] transition-opacity duration-500 ease-in-out md:object-center',
                    slides.artwork === index ? 'opacity-100' : 'opacity-0',
                  )}
                />
              );
            })}
          </div>
          <div className="relative z-10 flex items-start gap-5 md:ml-auto md:w-3/10 md:min-w-80">
            <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-brand/15 text-brand">
              {canAdvance && (
                <div
                  key={`${carouselRun}-${activeSlide}`}
                  className="absolute inset-0 origin-bottom animate-[landing-carousel-progress-fill_6000ms_linear_forwards] bg-brand/32"
                  aria-hidden
                />
              )}
              <Typography as="span" overrideDefaults className="text-xl font-semibold leading-none">
                {slideNumber}
              </Typography>
            </div>
            <div className="grid min-w-0 flex-1">
              {FEATURES.map(({ key, title, description }, index) => (
                <div
                  key={key}
                  className={cn('col-start-1 row-start-1', activeSlide !== index && 'invisible')}
                  aria-hidden={activeSlide !== index}
                >
                  <Typography as="h3" size="lg" className="text-xl">
                    {ui(title)}
                  </Typography>
                  <Typography size="sm" className="mt-1 text-muted-foreground sm:text-base">
                    {ui(description)}
                  </Typography>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 md:absolute md:inset-x-12 md:bottom-10 md:z-10 md:mt-0">
            <div className="pl-12 md:ml-auto md:w-3/10 md:min-w-80">
              <div className="-mr-4 ml-5 flex items-center md:-mr-2">
                <div role="group" aria-label={ui('slideNavigation')} className="relative z-10 -ml-2.25 flex w-42 shrink-0">
                  {FEATURES.map(({ key, title }, index) => (
                    <Button
                      key={key}
                      overrideDefaults
                      type="button"
                      className="group/dot flex h-12 w-6 shrink-0 cursor-pointer items-center justify-center rounded-sm focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
                      aria-label={ui('goToSlideValue1Title', { value1: String(index + 1), title: ui(title) })}
                      aria-current={activeSlide === index ? 'true' : undefined}
                      onClick={() => {
                        dispatch({ type: 'select', index });
                        setCarouselRun((currentRun) => currentRun + 1);
                      }}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'size-1.5 shrink-0 rounded-full bg-brand transition-all duration-200 group-hover/dot:scale-125',
                          activeSlide === index ? 'opacity-100' : 'opacity-30 group-hover/dot:opacity-50',
                        )}
                      />
                    </Button>
                  ))}
                </div>
                <Button
                  overrideDefaults
                  type="button"
                  className="absolute right-8 bottom-8 z-10 ml-auto flex size-12 shrink-0 cursor-pointer items-center justify-center text-brand transition-all duration-200 hover:scale-110 hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none md:static"
                  onClick={() => dispatch({ type: 'next' })}
                  aria-label={ui('nextSlide')}
                >
                  <ChevronRight className="size-10" strokeWidth={2.5} />
                </Button>
              </div>
            </div>
          </div>
        </article>
      </Container>
    </section>
  );
}
