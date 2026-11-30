'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Smile, Search, X } from 'lucide-react';

interface Props {
  onSelectEmoji: (emoji: string) => void;
  onClose: () => void;
}

const EMOJI_CATEGORIES = [
  {
    name: 'Smileys',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇',
      '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😋', '😜', '🤪',
      '🤑', '🤗', '🤔', '🤫', '🤐', '🤨', '😐', '😏', '😒', '🙄',
      '😬', '😌', '😔', '😷', '🤒', '🤕', '🤢', '🤠', '🥳', '😎',
      '🤓', '🧐', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '💔',
      '✨', '🔥', '💯', '👏', '🙌',
    ],
  },
  {
    name: 'Gestures',
    emojis: [
      '👋', '🤚', '✋', '👌', '🤏', '✌️', '🤞', '🤟', '🤘', '🤙',
      '👈', '👉', '👆', '👇', '☝️', '👍', '👎', '✊', '👊', '🤛',
      '🤜', '👏', '🙌', '👐', '🤲', '🤝', '🙏', '💪', '👀', '🎯',
      '🚀', '⭐', '🌟', '💥', '💫',
    ],
  },
  {
    name: 'Business & Shopping',
    emojis: [
      '📦', '🛍️', '🛒', '🎁', '🏷️', '💳', '💵', '💰', '✉️', '📩',
      '📨', '📧', '📤', '📥', '📱', '📲', '💻', '🖥️', '🖨️', '📁',
      '📂', '📄', '📋', '📌', '📍', '📎', '🔒', '🔑', '🔔', '🔕',
      '💡', '⏰', '📅', '⏱️', '💎',
    ],
  },
  {
    name: 'Symbols & Indicators',
    emojis: [
      '✅', '❌', '⚠️', '⛔', '🛑', '📢', '💬', '💭', '🗯️', '🔴',
      '🟢', '🔵', '🟡', '⭐', '🌟', '⚡', '❓', '❗', 'ℹ️', '➕',
      '➖', '➡️', '⬅️', '⬆️', '⬇️', '🎉', '🎊', '🎈', '🏆', '🥇',
      '🚚', '✈️', '🏪', '☕', '🥤',
    ],
  },
];

export default function EmojiPicker({ onSelectEmoji, onClose }: Props) {
  const [activeCategory, setActiveCategory] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [onClose]);

  const allFiltered = searchTerm
    ? EMOJI_CATEGORIES.flatMap((c) => c.emojis).filter((emoji) => emoji.includes(searchTerm))
    : null;

  return (
    <div
      ref={popoverRef}
      className="absolute z-50 bottom-full mb-2 left-0 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Header with Search and Close */}
      <div className="p-2.5 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search emoji..."
            className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            autoFocus
          />
        </div>
        <button
          onClick={onClose}
          type="button"
          className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Categories Tabs */}
      {!searchTerm && (
        <div className="flex border-b border-slate-100 bg-white overflow-x-auto text-[11px] font-semibold text-slate-500 px-1">
          {EMOJI_CATEGORIES.map((cat, idx) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => setActiveCategory(idx)}
              className={`px-2.5 py-1.5 whitespace-nowrap border-b-2 transition ${
                activeCategory === idx
                  ? 'border-emerald-600 text-emerald-700 font-bold'
                  : 'border-transparent hover:text-slate-800'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* Emoji Grid */}
      <div className="p-3 max-h-56 overflow-y-auto grid grid-cols-7 gap-1">
        {(allFiltered || EMOJI_CATEGORIES[activeCategory].emojis).map((emoji, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              onSelectEmoji(emoji);
            }}
            className="w-8 h-8 flex items-center justify-center text-lg rounded-lg hover:bg-slate-100 hover:scale-110 active:scale-95 transition"
            title={emoji}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
