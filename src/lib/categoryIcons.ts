import {
  Briefcase,
  Car,
  Coffee,
  CreditCard,
  Dumbbell,
  Gift,
  GraduationCap,
  Heart,
  Home,
  Laptop,
  Pill,
  Plane,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UtensilsCrossed,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICONS: { name: string; icon: LucideIcon }[] = [
  { name: 'shopping-cart', icon: ShoppingCart },
  { name: 'shopping-bag', icon: ShoppingBag },
  { name: 'food', icon: UtensilsCrossed },
  { name: 'coffee', icon: Coffee },
  { name: 'car', icon: Car },
  { name: 'home', icon: Home },
  { name: 'health', icon: Heart },
  { name: 'medicine', icon: Pill },
  { name: 'education', icon: GraduationCap },
  { name: 'work', icon: Briefcase },
  { name: 'fitness', icon: Dumbbell },
  { name: 'travel', icon: Plane },
  { name: 'gift', icon: Gift },
  { name: 'tech', icon: Laptop },
  { name: 'phone', icon: Smartphone },
  { name: 'bills', icon: Zap },
  { name: 'card', icon: CreditCard },
  { name: 'income', icon: TrendingUp },
  { name: 'expense', icon: TrendingDown },
  { name: 'other', icon: Sparkles },
];

export function getCategoryIcon(name: string | null | undefined): LucideIcon {
  return CATEGORY_ICONS.find((entry) => entry.name === name)?.icon ?? Sparkles;
}

export const CATEGORY_COLORS: string[] = [
  '#059669',
  '#0d9488',
  '#0284c7',
  '#2563eb',
  '#d97706',
  '#ea580c',
  '#dc2626',
  '#db2777',
  '#65a30d',
  '#525252',
];
