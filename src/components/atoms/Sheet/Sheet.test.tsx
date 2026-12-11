import { Profiler } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from './Sheet';

describe('Sheet', () => {
  it('renders Sheet root correctly', () => {
    render(
      <Sheet>
        <div>Sheet Content</div>
      </Sheet>,
    );
    expect(screen.getByText('Sheet Content')).toBeInTheDocument();
  });

  // A post card holds closed sheets on mobile, and a feed mounts cards by the dozen
  it('mounts a closed sheet in one commit and its content on the first opening', () => {
    const commits = vi.fn();
    render(
      <Profiler id="sheet" onRender={commits}>
        <Sheet>
          <SheetTrigger>Open Sheet</SheetTrigger>
          <SheetContent>
            <SheetTitle>Sheet Title</SheetTitle>
            Sheet Body
          </SheetContent>
        </Sheet>
      </Profiler>,
    );
    expect(commits).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Open Sheet'));
    expect(screen.getByText('Sheet Body')).toBeInTheDocument();
  });

  it('renders SheetTrigger correctly', () => {
    render(
      <Sheet>
        <SheetTrigger>Open Sheet</SheetTrigger>
      </Sheet>,
    );
    expect(screen.getByText('Open Sheet')).toBeInTheDocument();
  });

  it('renders SheetTrigger with asChild', () => {
    render(
      <Sheet>
        <SheetTrigger asChild>
          <button>Open Sheet</button>
        </SheetTrigger>
      </Sheet>,
    );
    expect(screen.getByText('Open Sheet')).toBeInTheDocument();
  });

  it('renders SheetContent with default side', () => {
    render(
      <Sheet open={true}>
        <SheetContent>
          <div>Sheet Content</div>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByText('Sheet Content')).toBeInTheDocument();
  });

  it('renders SheetContent with different sides', () => {
    const { rerender } = render(
      <Sheet open={true}>
        <SheetContent side="top">
          <div>Top Sheet</div>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByText('Top Sheet')).toBeInTheDocument();

    rerender(
      <Sheet open={true}>
        <SheetContent side="bottom">
          <div>Bottom Sheet</div>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByText('Bottom Sheet')).toBeInTheDocument();

    rerender(
      <Sheet open={true}>
        <SheetContent side="left">
          <div>Left Sheet</div>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByText('Left Sheet')).toBeInTheDocument();

    rerender(
      <Sheet open={true}>
        <SheetContent side="right">
          <div>Right Sheet</div>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByText('Right Sheet')).toBeInTheDocument();
  });

  it('renders SheetHeader correctly', () => {
    render(
      <Sheet open={true}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Sheet Title</SheetTitle>
          </SheetHeader>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByText('Sheet Title')).toBeInTheDocument();
  });

  it('renders SheetTitle correctly', () => {
    render(
      <Sheet open={true}>
        <SheetContent>
          <SheetTitle>My Sheet Title</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    const title = screen.getByText('My Sheet Title');
    expect(title).toBeInTheDocument();
  });

  it('renders SheetDescription correctly', () => {
    render(
      <Sheet open={true}>
        <SheetContent>
          <SheetDescription>My Sheet Description</SheetDescription>
        </SheetContent>
      </Sheet>,
    );
    const description = screen.getByText('My Sheet Description');
    expect(description).toBeInTheDocument();
  });

  it('renders SheetHeader with Title and Description', () => {
    render(
      <Sheet open={true}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Sheet Title</SheetTitle>
            <SheetDescription>Sheet Description</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByText('Sheet Title')).toBeInTheDocument();
    expect(screen.getByText('Sheet Description')).toBeInTheDocument();
  });

  it('renders close button in SheetContent', () => {
    render(
      <Sheet open={true}>
        <SheetContent>
          <div>Sheet Content</div>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByText('Sheet Content')).toBeInTheDocument();
    expect(screen.getByText('Close')).toBeInTheDocument();
  });
});
