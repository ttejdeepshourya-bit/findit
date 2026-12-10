import { useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CreditCard,
  KeyRound,
  Package,
  Shirt,
  Smartphone,
  Wallet,
  Watch,
} from 'lucide-react';
import type { ItemCategory } from '../types/domain';

const CATEGORY_ICON_MAP: Record<ItemCategory, typeof Package> = {
  Electronics: Smartphone,
  'ID Cards': CreditCard,
  Wallets: Wallet,
  Books: BookOpen,
  Bags: Briefcase,
  Clothing: Shirt,
  Accessories: Watch,
  Keys: KeyRound,
  Other: Package,
};

interface ItemThumbnailProps {
  src: string | null | undefined;
  alt: string;
  category: ItemCategory;
  className?: string;
}

export function ItemThumbnail({ src, alt, category, className = 'aspect-[4/3]' }: ItemThumbnailProps) {
  const [failed, setFailed] = useState(false);
  const Icon = CATEGORY_ICON_MAP[category] ?? Package;

  if (!src || failed) {
    return (
      <div
        className={`${className} w-full bg-gradient-to-br from-slate-100 via-slate-50 to-blue-50/60 border border-slate-200 flex flex-col items-center justify-center gap-2 text-slate-500 px-4 text-center`}
      >
        <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700">
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
        <span className="text-xs font-medium text-slate-600 line-clamp-1">{category}</span>
      </div>
    );
  }

  return (
    <div className={`${className} w-full overflow-hidden bg-slate-100 border border-slate-200`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );
}
