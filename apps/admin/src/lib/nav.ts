import type { Permission } from '@asp/shared';
import {
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  ClipboardList,
  CreditCard,
  FileQuestion,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  ScrollText,
  Shield,
  Tags,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown when the user holds ANY of these permissions. */
  anyOf: Permission[];
  group: string;
}

export const NAV: NavItem[] = [
  { href: '/', label: 'Overview', icon: LayoutDashboard, anyOf: ['analytics:org', 'analytics:platform'], group: 'Insights' },
  { href: '/students', label: 'Students', icon: GraduationCap, anyOf: ['students:read'], group: 'Insights' },
  { href: '/ai-usage', label: 'AI usage', icon: Bot, anyOf: ['ai-usage:read'], group: 'Insights' },
  { href: '/catalog/categories', label: 'Exam catalog', icon: Tags, anyOf: ['catalog:read'], group: 'Content' },
  { href: '/catalog/courses', label: 'Courses', icon: BookOpen, anyOf: ['catalog:read'], group: 'Content' },
  { href: '/questions', label: 'Question bank', icon: FileQuestion, anyOf: ['questions:read'], group: 'Content' },
  { href: '/mock-exams', label: 'Mock exams', icon: ClipboardList, anyOf: ['mock-exams:manage'], group: 'Content' },
  { href: '/users', label: 'Users', icon: Users, anyOf: ['users:read'], group: 'Administration' },
  { href: '/roles', label: 'Roles & permissions', icon: Shield, anyOf: ['roles:read'], group: 'Administration' },
  { href: '/organizations', label: 'Organizations', icon: Building2, anyOf: ['organizations:manage'], group: 'Administration' },
  { href: '/subscriptions', label: 'Subscriptions', icon: CreditCard, anyOf: ['subscriptions:manage'], group: 'Administration' },
  { href: '/announcements', label: 'Announcements', icon: Megaphone, anyOf: ['users:manage'], group: 'Administration' },
  { href: '/audit-logs', label: 'Audit logs', icon: ScrollText, anyOf: ['audit-logs:read'], group: 'Administration' },
];

export const FALLBACK_ICON = BarChart3;
