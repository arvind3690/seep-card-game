'use client';

import { EMOTES } from '@seep/shared';
import { MessageCircle, Send, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { act, useGame } from '@/stores/game-store';

const EMOTE_LABEL: Record<string, string> = {
  wave: '👋',
  laugh: '😂',
  wow: '😮',
  clap: '👏',
  think: '🤔',
  angry: '😠',
  gg: 'GG',
  seep: '🧹',
};

/** Collapsible room chat with quick emotes. Messages render as plain text (never HTML). */
export function ChatPanel({ className }: { className?: string }) {
  const chat = useGame((s) => s.chat);
  const send = useGame((s) => s.send);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [seen, setSeen] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const textCount = chat.filter((m) => m.kind === 'text').length;
  const unread = open ? 0 : textCount - seen;

  useEffect(() => {
    if (open) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [open, chat]);

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (await act(send('chat:send', { text: t }))) setText('');
  }

  return (
    <div className={cn('fixed right-3 bottom-3 z-50 flex flex-col items-end gap-2', className)}>
      {open && (
        <div className="panel flex h-80 w-72 flex-col p-2" aria-label="Chat">
          <div className="mb-1 flex items-center justify-between px-1">
            <span className="font-display text-sm text-gold">Table chat</span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setSeen(textCount);
              }}
              aria-label="Close chat"
            >
              <X className="size-4" />
            </button>
          </div>
          <div
            ref={listRef}
            className="flex-1 space-y-1 overflow-y-auto px-1 text-sm"
            aria-live="polite"
          >
            {chat.length === 0 && (
              <p className="text-xs text-foreground/40">Say hi to the table.</p>
            )}
            {chat.map((m) => (
              <p key={m.id} className="break-words">
                <span className="font-semibold text-gold-light">{m.username}: </span>
                {m.kind === 'emote' ? (
                  <span className="text-lg">{EMOTE_LABEL[m.text] ?? m.text}</span>
                ) : (
                  m.text
                )}
              </p>
            ))}
          </div>
          <div className="my-1 flex flex-wrap gap-1">
            {EMOTES.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => void act(send('emote:send', { emote: e }))}
                className="rounded bg-white/5 px-1.5 py-0.5 text-base hover:bg-white/15"
                aria-label={`Emote ${e}`}
              >
                {EMOTE_LABEL[e]}
              </button>
            ))}
          </div>
          <form onSubmit={(e) => void submit(e)} className="flex gap-1">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={200}
              placeholder="Message"
              aria-label="Chat message"
              className="h-9 flex-1 rounded border border-gold/30 bg-black/40 px-2 text-sm"
            />
            <Button type="submit" size="sm" aria-label="Send">
              <Send className="size-4" />
            </Button>
          </form>
        </div>
      )}
      {!open && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setOpen(true);
            setSeen(textCount);
          }}
          className="relative bg-black/70"
        >
          <MessageCircle className="size-4" /> Chat
          {unread > 0 && (
            <span className="absolute -top-2 -right-2 rounded-full bg-red-600 px-1.5 text-[10px] text-white">
              {unread}
            </span>
          )}
        </Button>
      )}
    </div>
  );
}
